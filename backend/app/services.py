import re
import secrets
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import DevCard, User


PROJECT_CATEGORIES = {"bot", "frontend", "backend", "AI", "automation"}

# Section ids that can be reordered / toggled on a public card.
LAYOUT_SECTIONS = ["about", "availability", "links", "skills", "projects", "pricing", "testimonials", "lead", "qr"]

RESERVED_SUBDOMAINS = {
    "www", "api", "app", "admin", "mini", "catalog", "static", "assets", "cdn", "mail",
    "blog", "docs", "help", "support", "status", "dev", "staging", "test", "vexory", "u",
    "bot",
}

_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "creator"


def normalize_subdomain(value: str | None) -> str | None:
    if not value:
        return None
    label = re.sub(r"[^a-z0-9-]+", "-", value.strip().lower()).strip("-")
    label = re.sub(r"-{2,}", "-", label)[:63].strip("-")
    if len(label) < 3 or label in RESERVED_SUBDOMAINS:
        return None
    return label or None


def subdomain_available(db: Session, label: str, current_card_id: int | None = None) -> bool:
    query = select(DevCard).where(DevCard.subdomain == label)
    if current_card_id is not None:
        query = query.where(DevCard.id != current_card_id)
    return db.scalar(query) is None


def default_layout() -> list[dict[str, Any]]:
    return [{"id": section, "visible": True} for section in LAYOUT_SECTIONS]


def normalize_layout(value: Any) -> list[dict[str, Any]]:
    seen: set[str] = set()
    layout: list[dict[str, Any]] = []
    if isinstance(value, list):
        for raw in value:
            if isinstance(raw, dict):
                section = str(raw.get("id") or "").strip()
                visible = bool(raw.get("visible", True))
            else:
                section = str(raw).strip()
                visible = True
            if section in LAYOUT_SECTIONS and section not in seen:
                seen.add(section)
                layout.append({"id": section, "visible": visible})
    for section in LAYOUT_SECTIONS:
        if section not in seen:
            layout.append({"id": section, "visible": True})
    return layout


def unique_username(db: Session, base: str, current_user_id: int | None = None) -> str:
    candidate = re.sub(r"[^a-z0-9_]+", "", (base or "user").lower()).strip("_") or "user"
    candidate = candidate[:110]
    username = candidate
    index = 1
    while True:
        query = select(User).where(User.username == username)
        if current_user_id is not None:
            query = query.where(User.id != current_user_id)
        if db.scalar(query) is None:
            return username
        index += 1
        username = f"{candidate[:108]}{index}"


def generate_password(length: int = 14) -> str:
    return "".join(secrets.choice(_PASSWORD_ALPHABET) for _ in range(length))


def issue_web_credentials(db: Session, user: User) -> tuple[str, str]:
    """Assign a web username + fresh password so a Telegram user can sign in on the site."""
    base = user.username or user.telegram_username or user.name or f"user{user.id}"
    if not user.username:
        user.username = unique_username(db, base, current_user_id=user.id)
    password = generate_password()
    user.password_hash = hash_password(password)
    db.flush()
    return user.username, password


def random_public_slug(db: Session, length: int = 8) -> str:
    alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
    while True:
        slug = "".join(secrets.choice(alphabet) for _ in range(length))
        if db.scalar(select(DevCard).where(DevCard.slug == slug)) is None:
            return slug


def unique_slug(db: Session, base: str, current_card_id: int | None = None) -> str:
    candidate = slugify(base)[:70].strip("-") or "creator"
    slug = candidate
    index = 2
    while True:
        query = select(DevCard).where(DevCard.slug == slug)
        if current_card_id is not None:
            query = query.where(DevCard.id != current_card_id)
        if db.scalar(query) is None:
            return slug
        suffix = f"-{index}"
        slug = f"{candidate[: 80 - len(suffix)]}{suffix}"
        index += 1


def default_projects() -> list[dict[str, Any]]:
    return [
        {
            "title": "Telegram automation kit",
            "category": "bot",
            "description": "Bots, parsers, dashboards, and integrations that save manual work.",
            "url": "https://github.com/",
            "github_url": "https://github.com/",
            "demo_url": "https://github.com/",
            "video_url": None,
            "image_url": "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=900&q=80",
            "tech_tags": ["Python", "Telegram", "FastAPI"],
            "changelog": ["Mini App auth", "Admin metrics", "QR tracking"],
            "featured": True,
            "is_private": False,
        },
        {
            "title": "Client launch stack",
            "category": "frontend",
            "description": "Landing page, API, payments, and admin panel for a new digital service.",
            "url": "https://vexory.xyz",
            "github_url": None,
            "demo_url": "https://vexory.xyz",
            "video_url": None,
            "image_url": "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=900&q=80",
            "tech_tags": ["React", "PostgreSQL", "Docker"],
            "changelog": ["Public landing", "Editor workflow"],
            "featured": False,
            "is_private": False,
        },
    ]


def default_pricing() -> list[dict[str, str]]:
    return [
        {"title": "Consultation", "price": "$49", "description": "Scope review, tech plan, and launch estimate."},
        {"title": "Mini product", "price": "$499+", "description": "Bot, parser, mini app, or automation flow."},
    ]


def default_testimonials() -> list[dict[str, str]]:
    return [
        {
            "name": "Nikita, SaaS founder",
            "role": "Product client",
            "quote": "The first working version shipped faster than our internal team expected.",
        },
        {
            "name": "Anna, agency lead",
            "role": "Automation client",
            "quote": "Clear scope, clean admin panel, and a bot our operators actually use.",
        },
    ]


def create_default_devcard(db: Session, user: User, preferred_slug: str | None = None) -> DevCard:
    base_slug = preferred_slug or user.telegram_username or user.name or user.email or f"user-{user.id}"
    card = DevCard(
        user_id=user.id,
        slug=unique_slug(db, base_slug),
        display_name=user.name,
        headline="I build useful digital products",
        bio="Share what you build, what you know, and how clients can work with you.",
        avatar_url=user.avatar_url,
        cover_url="https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=1400&q=80",
        github_url="https://github.com/",
        telegram_url=f"https://t.me/{user.telegram_username}" if user.telegram_username else None,
        website_url="https://vexory.xyz",
        contact_email=user.email,
        linkedin_url="https://www.linkedin.com/",
        whatsapp_url="https://wa.me/10000000000",
        theme="creator",
        page_template="stack",
        font="inter",
        card_style="soft",
        primary_color="#2563eb",
        accent_color="#16a34a",
        background_color="#ffffff",
        qr_color="#0f172a",
        available_for_work=True,
        availability_note="Available for selected projects",
        skills=["Python", "JavaScript", "Telegram Bots", "API", "Frontend", "Automation"],
        projects=default_projects(),
        pricing=default_pricing(),
        testimonials=default_testimonials(),
        layout=default_layout(),
        is_public=True,
        hosted_site_enabled=False,
        hosted_site_files=[],
    )
    db.add(card)
    db.flush()
    return card


def get_or_create_primary_devcard(db: Session, user: User) -> DevCard:
    card = db.scalar(select(DevCard).where(DevCard.user_id == user.id).order_by(DevCard.created_at.asc()))
    if card is None:
        card = create_default_devcard(db, user)
        db.flush()
    return card


def public_url(slug: str, base_url: str) -> str:
    return f"{base_url.rstrip('/')}/u/{slug}"


def qr_tracking_url(slug: str, base_url: str) -> str:
    return f"{base_url.rstrip('/')}/api/devcards/public/{slug}/qr"


def card_public_url(card: DevCard, base_url: str, root_domain: str | None = None) -> str:
    if card.custom_domain:
        return f"https://{card.custom_domain}"
    if card.subdomain and root_domain:
        return f"https://{card.subdomain}.{root_domain}"
    return public_url(card.slug, base_url)


def card_popularity_score(card: DevCard) -> int:
    return int(card.view_count or 0) + int(card.click_count or 0) * 3 + int(card.qr_scan_count or 0) * 4


def card_share_text(card: DevCard, base_url: str) -> str:
    url = card_public_url(card, base_url)
    skills = ", ".join(str(skill) for skill in (card.skills or [])[:5])
    lines = [
        f"{card.display_name} — {card.headline}",
        card.bio[:220].strip(),
    ]
    if skills:
        lines.append(f"Skills: {skills}")
    if card.available_for_work:
        lines.append(f"Available: {card.availability_note}")
    lines.append(url)
    return "\n".join(line for line in lines if line)


def card_snapshot(card: DevCard) -> dict[str, Any]:
    return {
        "slug": card.slug,
        "subdomain": card.subdomain,
        "custom_domain": card.custom_domain,
        "display_name": card.display_name,
        "headline": card.headline,
        "bio": card.bio,
        "theme": card.theme,
        "is_public": card.is_public,
        "hosted_site_enabled": card.hosted_site_enabled,
        "hosted_site_files": card.hosted_site_files,
        "completion_percent": card.completion_percent,
        "view_count": card.view_count,
        "click_count": card.click_count,
        "qr_scan_count": card.qr_scan_count,
    }


def normalize_json_list(value: list[Any], limit: int = 24) -> list[Any]:
    return value[:limit] if isinstance(value, list) else []


def normalize_string_list(value: Any, limit: int = 12) -> list[str]:
    if isinstance(value, str):
        items = re.split(r"[\n,]+", value)
    elif isinstance(value, list):
        items = value
    else:
        items = []
    cleaned: list[str] = []
    for item in items:
        text = str(item).strip()
        if text and text not in cleaned:
            cleaned.append(text[:80])
        if len(cleaned) >= limit:
            break
    return cleaned


def normalize_project_category(value: Any) -> str:
    category = str(value or "").strip()
    normalized = category.lower()
    if normalized == "ai":
        return "AI"
    if normalized in {"bot", "frontend", "backend", "automation"}:
        return normalized
    return "frontend"


def normalize_projects(value: list[Any], limit: int = 12) -> list[dict[str, Any]]:
    projects: list[dict[str, Any]] = []
    for raw in normalize_json_list(value, limit=limit):
        if not isinstance(raw, dict):
            continue
        title = str(raw.get("title") or "").strip()
        if not title:
            continue
        demo_url = raw.get("demo_url") or raw.get("url")
        is_private = bool(raw.get("is_private"))
        private_key = str(raw.get("private_key") or "").strip()
        if is_private and not private_key:
            private_key = secrets.token_urlsafe(12)
        projects.append(
            {
                "title": title[:140],
                "category": normalize_project_category(raw.get("category")),
                "description": str(raw.get("description") or "").strip()[:900],
                "url": str(demo_url or raw.get("github_url") or "https://").strip(),
                "github_url": str(raw.get("github_url") or "").strip() or None,
                "demo_url": str(demo_url or "").strip() or None,
                "video_url": str(raw.get("video_url") or "").strip() or None,
                "image_url": str(raw.get("image_url") or "").strip() or None,
                "tech_tags": normalize_string_list(raw.get("tech_tags"), limit=12),
                "changelog": normalize_string_list(raw.get("changelog"), limit=8),
                "featured": bool(raw.get("featured")),
                "is_private": is_private,
                "private_key": private_key or None,
            }
        )
    return projects


def visible_projects(projects: list[Any], project_key: str | None = None) -> list[Any]:
    visible: list[Any] = []
    for raw in normalize_projects(projects):
        if raw.get("is_private") and raw.get("private_key") != project_key:
            continue
        public_project = dict(raw)
        if raw.get("is_private"):
            public_project["private_unlocked"] = True
        public_project.pop("private_key", None)
        visible.append(public_project)
    return visible
