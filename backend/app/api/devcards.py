import json
import secrets
from datetime import datetime, timedelta
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import HTMLResponse, RedirectResponse, Response as FastAPIResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_user
from app.core.config import get_settings
from app.db import get_db
from app.models import CardEvent, CardFavorite, ClientLead, DevCard, DevCardHistory, ProfileReport, User
from app.schemas import (
    ClientLeadCreate,
    ClientLeadOut,
    DevCardBase,
    DevCardCreateRequest,
    DevCardHistoryOut,
    HostedSiteFilePayload,
    HostedSiteSettingsPayload,
    DevCardOut,
    ProfileReportCreate,
    PublicDevCardOut,
)
from app.services import (
    card_snapshot,
    card_public_url,
    card_popularity_score,
    create_default_devcard,
    get_or_create_primary_devcard,
    normalize_json_list,
    normalize_layout,
    normalize_project_category,
    normalize_projects,
    normalize_subdomain,
    qr_tracking_url,
    random_public_slug,
    subdomain_available,
    unique_slug,
    visible_projects,
)
from app.telegram_notify import html_text, mini_app_keyboard, send_telegram_message


router = APIRouter(prefix="/devcards", tags=["devcards"])
settings = get_settings()


def resolve_card_public_url(card: DevCard) -> str:
    return card_public_url(card, settings.public_base_url, settings.root_domain)


def favorite_counts(db: Session, card_ids: list[int]) -> dict[int, int]:
    if not card_ids:
        return {}
    rows = db.execute(
        select(CardFavorite.card_id, func.count(CardFavorite.id)).where(CardFavorite.card_id.in_(card_ids)).group_by(CardFavorite.card_id)
    ).all()
    return {int(card_id): int(count) for card_id, count in rows}


def user_favorite_ids(db: Session, user: User | None, card_ids: list[int]) -> set[int]:
    if user is None or not card_ids:
        return set()
    rows = db.scalars(select(CardFavorite.card_id).where(CardFavorite.user_id == user.id, CardFavorite.card_id.in_(card_ids))).all()
    return {int(card_id) for card_id in rows}


def weekly_scores(db: Session, card_ids: list[int]) -> dict[int, int]:
    if not card_ids:
        return {}
    since = datetime.utcnow() - timedelta(days=7)
    rows = db.execute(
        select(CardEvent.card_id, CardEvent.event_type, func.count(CardEvent.id))
        .where(CardEvent.card_id.in_(card_ids), CardEvent.created_at >= since)
        .group_by(CardEvent.card_id, CardEvent.event_type)
    ).all()
    weights = {"view": 1, "click": 3, "qr": 4}
    scores: dict[int, int] = {}
    for card_id, event_type, count in rows:
        scores[int(card_id)] = scores.get(int(card_id), 0) + int(count) * weights.get(str(event_type), 1)
    return scores


def to_public(
    card: DevCard,
    url: str | None = None,
    project_key: str | None = None,
    favorite_count: int = 0,
    is_favorited: bool = False,
    weekly_score: int = 0,
) -> PublicDevCardOut:
    data = DevCardOut.model_validate(card).model_dump()
    data["projects"] = visible_projects(card.projects, project_key)
    return PublicDevCardOut(
        **data,
        public_url=url or resolve_card_public_url(card),
        qr_url=qr_tracking_url(card.slug, settings.public_base_url),
        verified_profile=bool(card.user and card.user.is_verified),
        favorite_count=favorite_count,
        is_favorited=is_favorited,
        weekly_score=weekly_score,
    )


def public_many(db: Session, cards: list[DevCard], user: User | None = None) -> list[PublicDevCardOut]:
    card_ids = [card.id for card in cards]
    counts = favorite_counts(db, card_ids)
    favored = user_favorite_ids(db, user, card_ids)
    scores = weekly_scores(db, card_ids)
    return [
        to_public(
            card,
            favorite_count=counts.get(card.id, 0),
            is_favorited=card.id in favored,
            weekly_score=scores.get(card.id, 0),
        )
        for card in cards
    ]


def record_card_event(db: Session, card: DevCard, event_type: str) -> None:
    db.add(CardEvent(card_id=card.id, event_type=event_type))


def catalog_text(card: DevCard) -> str:
    chunks: list[str] = [
        card.display_name,
        card.headline,
        card.bio,
        card.location or "",
        card.user.telegram_username if card.user and card.user.telegram_username else "",
    ]
    chunks.extend(str(skill) for skill in card.skills or [])
    for project in visible_projects(card.projects):
        if isinstance(project, dict):
            chunks.extend(
                [
                    str(project.get("title") or ""),
                    str(project.get("category") or ""),
                    str(project.get("description") or ""),
                    " ".join(str(tag) for tag in project.get("tech_tags") or []),
                ]
            )
    for item in card.pricing or []:
        if isinstance(item, dict):
            chunks.extend([str(item.get("title") or ""), str(item.get("price") or ""), str(item.get("description") or "")])
    return " ".join(chunks).lower()


def card_matches(card: DevCard, query: str, filters: list[str], telegram: str, price: str, language: str) -> bool:
    text = catalog_text(card)
    if query and query.lower() not in text:
        return False
    if telegram:
        username = (card.user.telegram_username if card.user and card.user.telegram_username else "").lower()
        if telegram.lower().lstrip("@") not in username:
            return False
    if price and price.lower() not in text:
        return False
    if language and language.lower() not in text:
        return False
    for item in filters:
        normalized = item.strip().lower()
        if not normalized:
            continue
        aliases = {
            "js": ["js", "javascript", "typescript", "node", "react"],
            "bot": ["bot", "telegram bot", "bot developer"],
            "bot developer": ["bot", "telegram bot", "bot developer"],
            "ai": ["ai", "llm", "openai", "automation"],
            "frontend": ["frontend", "react", "vue", "next"],
            "python": ["python", "fastapi", "django"],
        }.get(normalized, [normalized])
        if not any(alias in text for alias in aliases):
            return False
    return True


def should_notify_view(card: DevCard) -> bool:
    every = max(settings.telegram_notify_view_every, 1)
    return settings.telegram_notify_views and card.view_count > 0 and card.view_count % every == 0


def should_notify_click(card: DevCard) -> bool:
    every = max(settings.telegram_notify_click_every, 1)
    return settings.telegram_notify_clicks and card.click_count > 0 and card.click_count % every == 0


def notify_card_view(db: Session, card: DevCard) -> None:
    if not should_notify_view(card):
        return
    owner = db.get(User, card.user_id)
    if owner is None or not owner.telegram_id or not owner.telegram_activity_notifications_enabled:
        return
    public = resolve_card_public_url(card)
    send_telegram_message(
        owner.telegram_id,
        "\n".join(
            [
                "👀 <b>New DevCard view</b>",
                f"<b>{html_text(card.display_name, 160)}</b>",
                f"Views: <b>{card.view_count}</b>",
                public,
            ]
        ),
        mini_app_keyboard(public),
    )


def notify_card_click(db: Session, card: DevCard) -> None:
    owner = db.get(User, card.user_id)
    if owner is None or not owner.telegram_id or not owner.telegram_activity_notifications_enabled:
        return
    if not should_notify_click(card):
        return
    public = resolve_card_public_url(card)
    send_telegram_message(
        owner.telegram_id,
        "\n".join(
            [
                "🖱 <b>New contact click</b>",
                f"<b>{html_text(card.display_name, 160)}</b>",
                f"Contact clicks: <b>{card.click_count}</b>",
                public,
            ]
        ),
        mini_app_keyboard(public),
    )


def notify_client_lead(db: Session, card: DevCard, lead: ClientLead) -> None:
    owner = db.get(User, card.user_id)
    if owner is None or not owner.telegram_id:
        return
    public = resolve_card_public_url(card)
    send_telegram_message(
        owner.telegram_id,
        "\n".join(
            [
                "📩 <b>New client request</b>",
                f"Card: <b>{html_text(card.display_name, 160)}</b>",
                f"Name: {html_text(lead.name, 140)}",
                f"Contact: {html_text(lead.contact, 255)}",
                f"Message: {html_text(lead.message or 'No message', 900)}",
            ]
        ),
        mini_app_keyboard(public),
    )


def owned_card_or_404(db: Session, user: User, card_id: int) -> DevCard:
    card = db.scalar(select(DevCard).where(DevCard.id == card_id, DevCard.user_id == user.id))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    return card


def ensure_custom_domain_available(db: Session, custom_domain: str | None, card_id: int) -> None:
    if not custom_domain:
        return
    existing = db.scalar(select(DevCard).where(DevCard.custom_domain == custom_domain, DevCard.id != card_id))
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Custom domain is already connected")


def ensure_subdomain_available(db: Session, subdomain: str | None, card_id: int) -> None:
    if not subdomain:
        return
    if not subdomain_available(db, subdomain, current_card_id=card_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This subdomain is already taken")


def normalize_domain(value: str | None) -> str | None:
    if not value:
        return None
    domain = value.strip().lower().removeprefix("https://").removeprefix("http://")
    domain = domain.split("/", 1)[0].split(":", 1)[0].strip(".")
    return domain or None



SAFE_SITE_EXTENSIONS = {".html", ".htm", ".css", ".js", ".txt", ".json", ".svg"}
MAX_HOSTED_FILES = 24
MAX_HOSTED_FILE_BYTES = 200_000


def normalize_site_path(value: str) -> str:
    raw = value.strip().replace("\\", "/").lstrip("/")
    parts = [part for part in raw.split("/") if part not in {"", "."}]
    if not parts or any(part == ".." for part in parts):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid file path")
    clean = "/".join(parts)[:160]
    suffix = Path(clean).suffix.lower()
    if suffix not in SAFE_SITE_EXTENSIONS:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Allowed: html, css, js, txt, json, svg")
    return clean


def normalize_site_files(value: object) -> list[dict[str, str]]:
    if not isinstance(value, list):
        return []
    files: list[dict[str, str]] = []
    seen: set[str] = set()
    for raw in value[:MAX_HOSTED_FILES]:
        if not isinstance(raw, dict):
            continue
        try:
            path = normalize_site_path(str(raw.get("path") or ""))
        except HTTPException:
            continue
        if path in seen:
            continue
        content = str(raw.get("content") or "")[:MAX_HOSTED_FILE_BYTES]
        files.append({"path": path, "content": content})
        seen.add(path)
    return files


def upsert_site_file(card: DevCard, path: str, content: str) -> None:
    files = normalize_site_files(card.hosted_site_files)
    if len(content.encode("utf-8")) > MAX_HOSTED_FILE_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="File is too large")
    updated = False
    for item in files:
        if item["path"] == path:
            item["content"] = content
            updated = True
            break
    if not updated:
        if len(files) >= MAX_HOSTED_FILES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File limit reached")
        files.append({"path": path, "content": content})
    card.hosted_site_files = files


def site_file_content(card: DevCard, requested_path: str = "") -> tuple[str, str]:
    files = normalize_site_files(card.hosted_site_files)
    lookup = {item["path"]: item["content"] for item in files}
    path = requested_path.strip("/") or "index.html"
    if path in lookup:
        return path, lookup[path]
    index = lookup.get("index.html")
    if index is not None:
        return "index.html", index
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hosted site has no index.html")


def site_media_type(path: str) -> str:
    suffix = Path(path).suffix.lower()
    return {
        ".html": "text/html; charset=utf-8",
        ".htm": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
    }.get(suffix, "text/plain; charset=utf-8")

def apply_card_update(db: Session, card: DevCard, user: User, payload: DevCardBase) -> DevCard:
    data = payload.model_dump()
    if payload.slug and payload.slug != card.slug:
        card.slug = unique_slug(db, payload.slug, current_card_id=card.id)

    custom_domain = normalize_domain(data.get("custom_domain"))
    data["custom_domain"] = custom_domain
    ensure_custom_domain_available(db, custom_domain, card.id)

    subdomain = normalize_subdomain(data.get("subdomain"))
    data["subdomain"] = subdomain
    ensure_subdomain_available(db, subdomain, card.id)

    for field in [
        "subdomain",
        "custom_domain",
        "display_name",
        "headline",
        "bio",
        "location",
        "avatar_url",
        "cover_url",
        "github_url",
        "telegram_url",
        "website_url",
        "contact_email",
        "whatsapp_url",
        "linkedin_url",
        "theme",
        "page_template",
        "font",
        "card_style",
        "primary_color",
        "accent_color",
        "background_color",
        "surface_color",
        "text_color",
        "qr_color",
        "qr_logo_url",
        "available_for_work",
        "availability_note",
        "is_public",
        "hosted_site_enabled",
    ]:
        value = data.get(field)
        setattr(card, field, str(value) if field.endswith("_url") and value is not None else value)

    card.skills = normalize_json_list(data.get("skills", []), limit=32)
    card.projects = normalize_projects(data.get("projects", []), limit=12)
    card.pricing = normalize_json_list(data.get("pricing", []), limit=8)
    card.testimonials = normalize_json_list(data.get("testimonials", []), limit=12)
    card.layout = normalize_layout(data.get("layout", []))
    card.hosted_site_files = normalize_site_files(data.get("hosted_site_files", []))
    user.name = card.display_name
    user.avatar_url = card.avatar_url or user.avatar_url
    db.add(DevCardHistory(card_id=card.id, user_id=user.id, event="updated", snapshot=card_snapshot(card)))
    return card


@router.get("/public", response_model=list[PublicDevCardOut])
def list_public_cards(
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> list[PublicDevCardOut]:
    cards = db.scalars(select(DevCard).where(DevCard.is_public.is_(True)).order_by(DevCard.updated_at.desc()).limit(24)).all()
    return public_many(db, list(cards), user)


@router.get("/public/top", response_model=list[PublicDevCardOut])
def list_top_public_cards(
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> list[PublicDevCardOut]:
    cards = list(db.scalars(select(DevCard).where(DevCard.is_public.is_(True)).limit(100)).all())
    scores = weekly_scores(db, [card.id for card in cards])
    cards.sort(key=lambda card: scores.get(card.id, 0) or card_popularity_score(card), reverse=True)
    return public_many(db, cards[:10], user)


@router.get("/public/catalog", response_model=list[PublicDevCardOut])
def public_catalog(
    q: str = Query(default="", max_length=120),
    filter: list[str] = Query(default=[]),
    skill: str = Query(default="", max_length=80),
    price: str = Query(default="", max_length=80),
    language: str = Query(default="", max_length=80),
    telegram: str = Query(default="", max_length=80),
    verified: bool = Query(default=False),
    favorites: bool = Query(default=False),
    sort: str = Query(default="top_week", pattern=r"^(top_week|updated|favorites)$"),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> list[PublicDevCardOut]:
    cards = list(db.scalars(select(DevCard).where(DevCard.is_public.is_(True)).order_by(DevCard.updated_at.desc()).limit(240)).all())
    filters = list(filter)
    if skill:
        filters.append(skill)
    if verified:
        cards = [card for card in cards if card.user and card.user.is_verified]
    if favorites and user is not None:
        favored = user_favorite_ids(db, user, [card.id for card in cards])
        cards = [card for card in cards if card.id in favored]
    elif favorites:
        cards = []
    cards = [card for card in cards if card_matches(card, q.strip(), filters, telegram.strip(), price.strip(), language.strip())]
    scores = weekly_scores(db, [card.id for card in cards])
    counts = favorite_counts(db, [card.id for card in cards])
    if sort == "favorites":
        cards.sort(key=lambda card: counts.get(card.id, 0), reverse=True)
    elif sort == "updated":
        cards.sort(key=lambda card: card.updated_at, reverse=True)
    else:
        cards.sort(key=lambda card: scores.get(card.id, 0) or card_popularity_score(card), reverse=True)
    return public_many(db, cards[:60], user)


@router.get("/public-domain", response_model=PublicDevCardOut)
def get_public_card_by_domain(
    response: Response,
    host: str = Query(..., min_length=3, max_length=255),
    project_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> PublicDevCardOut:
    domain = normalize_domain(host)
    if domain is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid domain")

    domains = [domain, domain[4:] if domain.startswith("www.") else f"www.{domain}"]
    card = db.scalar(select(DevCard).where(DevCard.custom_domain.in_(domains), DevCard.is_public.is_(True)))

    # Fall back to platform subdomains: <label>.vexory.xyz
    if card is None:
        root = settings.root_domain.lower().strip(".")
        if domain.endswith(f".{root}"):
            label = domain[: -len(f".{root}")].strip(".")
            if label and label not in {"www"} and "." not in label:
                card = db.scalar(select(DevCard).where(DevCard.subdomain == label, DevCard.is_public.is_(True)))

    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    card.view_count += 1
    record_card_event(db, card, "view")
    db.commit()
    db.refresh(card)
    notify_card_view(db, card)
    response.headers["Cache-Control"] = "no-store"
    counts = favorite_counts(db, [card.id])
    favored = user_favorite_ids(db, user, [card.id])
    scores = weekly_scores(db, [card.id])
    return to_public(
        card,
        f"https://{domain}",
        project_key,
        favorite_count=counts.get(card.id, 0),
        is_favorited=card.id in favored,
        weekly_score=scores.get(card.id, 0),
    )


@router.get("/public/{slug}", response_model=PublicDevCardOut)
def get_public_card(
    slug: str,
    response: Response,
    project_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> PublicDevCardOut:
    card = db.scalar(select(DevCard).where(DevCard.slug == slug, DevCard.is_public.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    card.view_count += 1
    record_card_event(db, card, "view")
    db.commit()
    db.refresh(card)
    notify_card_view(db, card)
    response.headers["Cache-Control"] = "no-store"
    counts = favorite_counts(db, [card.id])
    favored = user_favorite_ids(db, user, [card.id])
    scores = weekly_scores(db, [card.id])
    return to_public(
        card,
        project_key=project_key,
        favorite_count=counts.get(card.id, 0),
        is_favorited=card.id in favored,
        weekly_score=scores.get(card.id, 0),
    )


@router.get("/public/{slug}/qr")
def track_qr_scan(slug: str, db: Session = Depends(get_db)) -> RedirectResponse:
    card = db.scalar(select(DevCard).where(DevCard.slug == slug, DevCard.is_public.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    card.qr_scan_count += 1
    record_card_event(db, card, "qr")
    db.commit()
    return RedirectResponse(resolve_card_public_url(card), status_code=status.HTTP_307_TEMPORARY_REDIRECT)


@router.post("/public/{slug}/click")
def track_public_click(slug: str, db: Session = Depends(get_db)) -> dict[str, bool]:
    card = db.scalar(select(DevCard).where(DevCard.slug == slug, DevCard.is_public.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    card.click_count += 1
    record_card_event(db, card, "click")
    db.commit()
    db.refresh(card)
    notify_card_click(db, card)
    return {"ok": True}


@router.post("/public/{slug}/favorite")
def add_public_favorite(slug: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict[str, bool]:
    card = db.scalar(select(DevCard).where(DevCard.slug == slug, DevCard.is_public.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    existing = db.scalar(select(CardFavorite).where(CardFavorite.card_id == card.id, CardFavorite.user_id == user.id))
    if existing is None:
        db.add(CardFavorite(card_id=card.id, user_id=user.id))
        db.commit()
    return {"ok": True, "is_favorited": True}


@router.delete("/public/{slug}/favorite")
def remove_public_favorite(slug: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict[str, bool]:
    card = db.scalar(select(DevCard).where(DevCard.slug == slug, DevCard.is_public.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    existing = db.scalar(select(CardFavorite).where(CardFavorite.card_id == card.id, CardFavorite.user_id == user.id))
    if existing is not None:
        db.delete(existing)
        db.commit()
    return {"ok": True, "is_favorited": False}


@router.post("/public/{slug}/report")
def report_public_profile(
    slug: str,
    payload: ProfileReportCreate,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> dict[str, bool]:
    card = db.scalar(select(DevCard).where(DevCard.slug == slug, DevCard.is_public.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    db.add(
        ProfileReport(
            card_id=card.id,
            reporter_user_id=user.id if user else None,
            reason=payload.reason.strip() or "other",
            details=payload.details.strip(),
            contact=payload.contact.strip() if payload.contact else None,
        )
    )
    db.commit()
    return {"ok": True}


@router.post("/public/{slug}/lead")
def create_public_lead(slug: str, payload: ClientLeadCreate, db: Session = Depends(get_db)) -> dict[str, bool]:
    card = db.scalar(select(DevCard).where(DevCard.slug == slug, DevCard.is_public.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    lead = ClientLead(
        card_id=card.id,
        user_id=card.user_id,
        name=payload.name.strip(),
        contact=payload.contact.strip(),
        message=payload.message.strip(),
        source=payload.source.strip() or "public",
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)
    notify_client_lead(db, card, lead)
    return {"ok": True}


@router.get("/me", response_model=DevCardOut)
def get_my_card(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> DevCard:
    card = get_or_create_primary_devcard(db, user)
    db.commit()
    db.refresh(card)
    return card


@router.put("/me", response_model=DevCardOut)
def update_my_card(payload: DevCardBase, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> DevCard:
    card = get_or_create_primary_devcard(db, user)
    apply_card_update(db, card, user, payload)
    db.commit()
    db.refresh(card)
    return card


@router.get("/me/history", response_model=list[DevCardHistoryOut])
def get_my_card_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[DevCardHistory]:
    card = get_or_create_primary_devcard(db, user)
    return list(
        db.scalars(
            select(DevCardHistory).where(DevCardHistory.card_id == card.id).order_by(DevCardHistory.created_at.desc()).limit(20)
        ).all()
    )


@router.get("/me/leads", response_model=list[ClientLeadOut])
def get_my_leads(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[ClientLead]:
    card_ids = select(DevCard.id).where(DevCard.user_id == user.id)
    return list(
        db.scalars(
            select(ClientLead).where(ClientLead.card_id.in_(card_ids)).order_by(ClientLead.created_at.desc()).limit(50)
        ).all()
    )


@router.get("/mine", response_model=list[DevCardOut])
def list_my_cards(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[DevCard]:
    cards = list(db.scalars(select(DevCard).where(DevCard.user_id == user.id).order_by(DevCard.created_at.asc())).all())
    if not cards:
        cards = [create_default_devcard(db, user)]
        db.commit()
    return cards


@router.post("", response_model=DevCardOut)
def create_card(
    payload: DevCardCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DevCard:
    card = create_default_devcard(db, user, preferred_slug=random_public_slug(db))
    if payload.display_name:
        card.display_name = payload.display_name
    card.slug = random_public_slug(db)
    card.theme = payload.theme
    db.add(DevCardHistory(card_id=card.id, user_id=user.id, event="created", snapshot=card_snapshot(card)))
    db.commit()
    db.refresh(card)
    return card


@router.get("/github/projects")
def import_github_projects(
    username: str = Query(..., min_length=1, max_length=80, pattern=r"^[A-Za-z0-9-]+$"),
    user: User = Depends(get_current_user),
) -> list[dict[str, object]]:
    del user
    api_url = f"https://api.github.com/users/{quote(username)}/repos?sort=updated&per_page=12&type=owner"
    request = Request(
        api_url,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "DevCard-project-import",
        },
    )
    try:
        with urlopen(request, timeout=10) as response:
            repos = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        if exc.code == 404:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="GitHub user not found") from exc
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="GitHub import failed") from exc
    except (TimeoutError, URLError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="GitHub import unavailable") from exc

    projects: list[dict[str, object]] = []
    for repo in repos:
        if repo.get("fork"):
            continue
        topics = [str(topic) for topic in repo.get("topics") or [] if topic]
        language = repo.get("language")
        tech_tags = ([str(language)] if language else []) + [topic for topic in topics if topic != language]
        homepage = str(repo.get("homepage") or "").strip() or None
        updated_at = str(repo.get("updated_at") or "")
        try:
            updated_label = datetime.fromisoformat(updated_at.replace("Z", "+00:00")).strftime("Updated %b %Y")
        except ValueError:
            updated_label = "Imported from GitHub"
        project_text = " ".join([str(repo.get("name") or ""), str(repo.get("description") or ""), " ".join(topics)]).lower()
        category = "backend"
        if any(token in project_text for token in ["bot", "telegram", "discord"]):
            category = "bot"
        elif any(token in project_text for token in ["ai", "llm", "openai", "agent"]):
            category = "AI"
        elif any(token in project_text for token in ["automation", "workflow", "parser", "scraper"]):
            category = "automation"
        elif any(token in project_text for token in ["frontend", "react", "vue", "next", "ui"]):
            category = "frontend"
        projects.append(
            {
                "title": repo.get("name"),
                "category": normalize_project_category(category),
                "description": repo.get("description") or "Imported GitHub project.",
                "url": homepage or repo.get("html_url"),
                "github_url": repo.get("html_url"),
                "demo_url": homepage,
                "video_url": None,
                "image_url": None,
                "tech_tags": tech_tags[:8],
                "changelog": [updated_label],
                "featured": int(repo.get("stargazers_count") or 0) >= 10,
                "is_private": False,
                "private_key": None,
            }
        )
    return projects


ALLOWED_IMAGE_TYPES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


@router.post("/upload")
async def upload_image(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
) -> dict[str, str]:
    del user
    extension = ALLOWED_IMAGE_TYPES.get((file.content_type or "").lower())
    if extension is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PNG, JPG, WEBP or GIF images are allowed")
    contents = await file.read()
    limit = settings.max_upload_mb * 1024 * 1024
    if len(contents) > limit:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail=f"Image is larger than {settings.max_upload_mb} MB")
    if not contents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file")
    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_urlsafe(16)}{extension}"
    (upload_dir / name).write_bytes(contents)
    return {"url": f"{settings.public_base_url.rstrip('/')}/api/uploads/{name}"}


@router.get("/subdomain/check")
def check_subdomain(
    value: str = Query(..., min_length=1, max_length=63),
    card_id: int | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    del user
    normalized = normalize_subdomain(value)
    if normalized is None:
        return {"available": False, "value": None, "reason": "invalid"}
    available = subdomain_available(db, normalized, current_card_id=card_id)
    host = f"{normalized}.{settings.root_domain}"
    return {"available": available, "value": normalized, "host": host}


@router.put("/{card_id}/subdomain", response_model=DevCardOut)
def set_card_subdomain(
    card_id: int,
    payload: dict[str, str | None],
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DevCard:
    card = owned_card_or_404(db, user, card_id)
    raw_value = payload.get("subdomain")

    if raw_value is None or not str(raw_value).strip():
        card.subdomain = None
    else:
        subdomain = normalize_subdomain(str(raw_value))
        if subdomain is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Use 3–63 chars: a–z, 0–9, hyphen. This name may be reserved.",
            )
        ensure_subdomain_available(db, subdomain, card.id)
        card.subdomain = subdomain

    db.add(DevCardHistory(card_id=card.id, user_id=user.id, event="subdomain_updated", snapshot=card_snapshot(card)))
    db.commit()
    db.refresh(card)
    return card



@router.get("/{card_id}/site", response_model=list[dict[str, str]])
def get_card_site_files(card_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[dict[str, str]]:
    card = owned_card_or_404(db, user, card_id)
    return normalize_site_files(card.hosted_site_files)


@router.patch("/{card_id}/site/settings", response_model=DevCardOut)
def update_card_site_settings(
    card_id: int,
    payload: HostedSiteSettingsPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DevCard:
    card = owned_card_or_404(db, user, card_id)
    card.hosted_site_enabled = payload.enabled
    db.add(DevCardHistory(card_id=card.id, user_id=user.id, event="hosted_site_settings", snapshot=card_snapshot(card)))
    db.commit()
    db.refresh(card)
    return card


@router.put("/{card_id}/site/file", response_model=DevCardOut)
def save_card_site_file(
    card_id: int,
    payload: HostedSiteFilePayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DevCard:
    card = owned_card_or_404(db, user, card_id)
    path = normalize_site_path(payload.path)
    upsert_site_file(card, path, payload.content)
    if not any(item.get("path") == "index.html" for item in normalize_site_files(card.hosted_site_files)):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Add index.html before publishing")
    db.add(DevCardHistory(card_id=card.id, user_id=user.id, event="hosted_site_file_saved", snapshot=card_snapshot(card)))
    db.commit()
    db.refresh(card)
    return card


@router.delete("/{card_id}/site/file", response_model=DevCardOut)
def delete_card_site_file(
    card_id: int,
    path: str = Query(..., min_length=1, max_length=160),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DevCard:
    card = owned_card_or_404(db, user, card_id)
    clean = normalize_site_path(path)
    card.hosted_site_files = [item for item in normalize_site_files(card.hosted_site_files) if item["path"] != clean]
    if not any(item.get("path") == "index.html" for item in normalize_site_files(card.hosted_site_files)):
        card.hosted_site_enabled = False
    db.add(DevCardHistory(card_id=card.id, user_id=user.id, event="hosted_site_file_deleted", snapshot=card_snapshot(card)))
    db.commit()
    db.refresh(card)
    return card


def public_hosted_site_response(card: DevCard, path: str = "index.html") -> FastAPIResponse:
    clean = normalize_site_path(path or "index.html")
    actual_path, content = site_file_content(card, clean)
    return FastAPIResponse(content=content, media_type=site_media_type(actual_path), headers={"Cache-Control": "no-store"})


@router.get("/public/{slug}/site", response_class=HTMLResponse)
@router.get("/public/{slug}/site/{path:path}", response_class=HTMLResponse)
def get_public_hosted_site_by_slug(
    slug: str,
    path: str = "index.html",
    db: Session = Depends(get_db),
) -> FastAPIResponse:
    card = db.scalar(select(DevCard).where(DevCard.slug == slug, DevCard.is_public.is_(True), DevCard.hosted_site_enabled.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hosted site not found")
    return public_hosted_site_response(card, path)


@router.get("/public-domain-site", response_class=HTMLResponse)
@router.get("/public-domain-site/{path:path}", response_class=HTMLResponse)
def get_public_hosted_site_by_domain(
    host: str = Query(default="", max_length=255),
    path: str = "index.html",
    db: Session = Depends(get_db),
    request_host: str | None = Header(default=None, alias="Host"),
) -> FastAPIResponse:
    domain = normalize_domain(host or request_host)
    if domain is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid domain")
    root = settings.root_domain.lower().strip(".")
    card = None
    if domain.endswith(f".{root}"):
        label = domain[: -len(f".{root}")].strip(".")
        if label and label not in {"www"} and "." not in label:
            card = db.scalar(select(DevCard).where(DevCard.subdomain == label, DevCard.is_public.is_(True), DevCard.hosted_site_enabled.is_(True)))
    if card is None:
        card = db.scalar(select(DevCard).where(DevCard.custom_domain == domain, DevCard.is_public.is_(True), DevCard.hosted_site_enabled.is_(True)))
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hosted site not found")
    return public_hosted_site_response(card, path)


@router.get("/{card_id}", response_model=DevCardOut)
def get_card(card_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> DevCard:
    return owned_card_or_404(db, user, card_id)


@router.put("/{card_id}", response_model=DevCardOut)
def update_card(
    card_id: int,
    payload: DevCardBase,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DevCard:
    card = owned_card_or_404(db, user, card_id)
    apply_card_update(db, card, user, payload)
    db.commit()
    db.refresh(card)
    return card


@router.get("/{card_id}/history", response_model=list[DevCardHistoryOut])
def get_card_history(
    card_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[DevCardHistory]:
    card = owned_card_or_404(db, user, card_id)
    return list(
        db.scalars(
            select(DevCardHistory).where(DevCardHistory.card_id == card.id).order_by(DevCardHistory.created_at.desc()).limit(20)
        ).all()
    )
