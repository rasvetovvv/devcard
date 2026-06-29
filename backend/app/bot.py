import asyncio
import logging
from datetime import datetime, timedelta
from html import escape
from io import BytesIO

from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import Command, CommandObject
from aiogram.types import BufferedInputFile, CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo
from aiogram.types.bot_command import BotCommand
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db import SessionLocal
from app.models import CardEvent, ClientLead, DevCard, User
from app.services import (
    card_popularity_score,
    card_public_url,
    create_default_devcard,
    get_or_create_primary_devcard,
    issue_web_credentials,
)


settings = get_settings()
router = Router()
logger = logging.getLogger(__name__)


def public_url_for(card: DevCard) -> str:
    return card_public_url(card, settings.public_base_url, settings.root_domain)


def catalog_url() -> str:
    return f"{settings.public_base_url.rstrip('/')}/catalog"


def login_url() -> str:
    return f"{settings.public_base_url.rstrip('/')}/login"


def editor_button(text: str = "Open editor") -> InlineKeyboardButton:
    return InlineKeyboardButton(text=f"✏️ {text}", web_app=WebAppInfo(url=settings.bot_webapp_url))


def notifications_label(user: User) -> str:
    return "On" if user.telegram_activity_notifications_enabled else "Off"


def main_menu_keyboard(card: DevCard, user: User) -> InlineKeyboardMarkup:
    public_url = public_url_for(card)
    notify_text = "🔔 Alerts: On" if user.telegram_activity_notifications_enabled else "🔕 Alerts: Off"
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [editor_button("Edit DevCard")],
            [
                InlineKeyboardButton(text="👀 Public card", url=public_url),
                InlineKeyboardButton(text="🔎 Catalog", url=catalog_url()),
            ],
            [
                InlineKeyboardButton(text="📊 Stats", callback_data="menu:stats"),
                InlineKeyboardButton(text="🎯 Improve", callback_data="menu:tips"),
            ],
            [
                InlineKeyboardButton(text="🔳 QR", callback_data="menu:qr"),
                InlineKeyboardButton(text="📣 Share copy", callback_data="menu:share"),
            ],
            [
                InlineKeyboardButton(text="💼 Availability", callback_data="menu:available"),
                InlineKeyboardButton(text="🚦 Publish", callback_data="menu:publish"),
            ],
            [
                InlineKeyboardButton(text="📩 Leads", callback_data="menu:leads"),
                InlineKeyboardButton(text=notify_text, callback_data="menu:notifications"),
            ],
        ]
    )


def simple_web_keyboard(extra_rows: list[list[InlineKeyboardButton]] | None = None) -> InlineKeyboardMarkup:
    rows = [[editor_button()], [InlineKeyboardButton(text="🔎 Developer catalog", url=catalog_url())]]
    if extra_rows:
        rows.extend(extra_rows)
    return InlineKeyboardMarkup(inline_keyboard=rows)


def display_name_from_telegram(tg_user) -> str:
    names = [tg_user.first_name, tg_user.last_name]
    full_name = " ".join(name for name in names if name).strip()
    return full_name or tg_user.username or f"Telegram user {tg_user.id}"


def ensure_telegram_user(db: Session, update: Message | CallbackQuery) -> User:
    tg_user = update.from_user
    if tg_user is None:
        raise ValueError("Telegram user is missing")

    user = db.scalar(select(User).where(User.telegram_id == tg_user.id))
    role = "admin" if tg_user.id in settings.admin_telegram_id_set else "user"
    if user is None:
        user = User(
            telegram_id=tg_user.id,
            telegram_username=tg_user.username,
            name=display_name_from_telegram(tg_user),
            role=role,
        )
        db.add(user)
        db.flush()
        create_default_devcard(db, user, preferred_slug=tg_user.username or user.name)
    else:
        user.telegram_username = tg_user.username
        user.name = display_name_from_telegram(tg_user)
        if role == "admin":
            user.role = "admin"

    if user.is_banned:
        raise PermissionError("User is banned")

    db.commit()
    db.refresh(user)
    return user


def require_admin_user(user: User) -> None:
    if user.role != "admin" and (not user.telegram_id or user.telegram_id not in settings.admin_telegram_id_set):
        raise PermissionError("Admin only")


def primary_card_for_update(db: Session, update: Message | CallbackQuery) -> tuple[User, DevCard]:
    user = ensure_telegram_user(db, update)
    card = get_or_create_primary_devcard(db, user)
    db.commit()
    db.refresh(card)
    return user, card


def progress_bar(percent: int, width: int = 10) -> str:
    filled = max(0, min(width, round(percent / 100 * width)))
    return "▰" * filled + "▱" * (width - filled)


def first_price(card: DevCard) -> str:
    for item in card.pricing or []:
        if isinstance(item, dict) and (item.get("title") or item.get("price")):
            title = str(item.get("title") or "Service")
            price = str(item.get("price") or "by agreement")
            return f"{title}: {price}"
    return "Pricing is empty"


def lead_count(db: Session, card: DevCard) -> int:
    return db.scalar(select(func.count(ClientLead.id)).where(ClientLead.card_id == card.id)) or 0


def weekly_score_map(db: Session, cards: list[DevCard]) -> dict[int, int]:
    card_ids = [card.id for card in cards]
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


def weekly_score_for_card(db: Session, card: DevCard) -> int:
    return weekly_score_map(db, [card]).get(card.id, 0)


def missing_tips(card: DevCard) -> list[str]:
    tips: list[str] = []
    if not card.avatar_url:
        tips.append("Add an avatar or logo so the card feels more trustworthy.")
    if not card.bio or len(card.bio.strip()) < 80:
        tips.append("Expand the bio with 2-3 lines about outcomes, stack, and the clients you help.")
    if not card.telegram_url:
        tips.append("Add a Telegram URL so leads can reach you in one tap.")
    if len(card.skills or []) < 4:
        tips.append("Add at least 4 skills: stack, specialty, tools, and delivery style.")
    if not card.projects:
        tips.append("Add at least one project with a demo/GitHub link and a clear result.")
    if not card.pricing:
        tips.append("Add services and pricing: consultation, MVP, bot, automation, audit, or retainer.")
    if not card.available_for_work:
        tips.append("If you accept client work, enable the available-for-work block.")
    if not card.is_public:
        tips.append("Publish the card when the core sections are ready.")
    return tips[:6]


def format_menu_text(card: DevCard, user: User, leads: int, weekly_score: int) -> str:
    status = "published" if card.is_public else "draft"
    work = "open for work" if card.available_for_work else "not accepting requests"
    return "\n".join(
        [
            "🚀 <b>DevCard Control Center</b>",
            "",
            f"<b>{escape(card.display_name)}</b>",
            escape(card.headline),
            "",
            f"{progress_bar(card.completion_percent)} <b>{card.completion_percent}%</b> complete",
            f"Status: <b>{status}</b> · {work}",
            f"Week score: <b>{weekly_score}</b> · Leads: <b>{leads}</b>",
            f"Activity alerts: <b>{notifications_label(user)}</b>",
            "",
            "Pick an action below. Fast path: open the editor, add proof projects, publish, then share the QR or ready-made post copy.",
        ]
    )


def format_stats(card: DevCard, leads: int, weekly_score: int) -> str:
    conversion = round((card.click_count / card.view_count) * 100, 1) if card.view_count else 0
    return "\n".join(
        [
            f"📊 <b>Stats for {escape(card.display_name)}</b>",
            "",
            f"👀 Views: <b>{card.view_count}</b>",
            f"🖱 Contact clicks: <b>{card.click_count}</b>",
            f"🔳 QR scans: <b>{card.qr_scan_count}</b>",
            f"📩 Client leads: <b>{leads}</b>",
            f"🔥 Weekly score: <b>{weekly_score}</b>",
            f"📈 Click conversion: <b>{conversion}%</b>",
            "",
            f"{progress_bar(card.completion_percent)} {card.completion_percent}% complete",
            public_url_for(card),
        ]
    )


def format_preview(card: DevCard, leads: int) -> str:
    skills = ", ".join(str(skill) for skill in (card.skills or [])[:6]) or "skills are not filled yet"
    projects = len(card.projects or [])
    return "\n".join(
        [
            "🪪 <b>Quick preview</b>",
            "",
            f"<b>{escape(card.display_name)}</b>",
            escape(card.headline),
            escape(card.bio[:280] or "Bio is empty for now."),
            "",
            f"Skills: {escape(skills)}",
            f"Projects: <b>{projects}</b>",
            f"Pricing: {escape(first_price(card))}",
            f"Leads: <b>{leads}</b>",
            "",
            public_url_for(card),
        ]
    )


def format_tips(card: DevCard) -> str:
    tips = missing_tips(card)
    if not tips:
        return "\n".join(
            [
                "🎯 <b>Your card already looks solid</b>",
                "",
                "The core sections are filled. Next, strengthen it with sharper case studies, testimonials, and more specific pricing.",
                "Best next move: add a featured project or ask a client for a short testimonial.",
            ]
        )
    lines = ["🎯 <b>What to improve next</b>", ""]
    lines.extend(f"{index}. {escape(tip)}" for index, tip in enumerate(tips, start=1))
    lines.extend(["", "Open the editor and finish 1-2 items. Small improvements make the card feel much more ready to share."])
    return "\n".join(lines)


def format_share_text(card: DevCard) -> str:
    lines = [
        f"I just updated my DevCard: {card.display_name}",
        card.headline,
        "",
        public_url_for(card),
    ]
    skills = ", ".join(str(skill) for skill in (card.skills or [])[:5])
    if skills:
        lines.append(f"Stack: {skills}")
    if card.available_for_work:
        lines.append(f"Open to work: {card.availability_note}")
    return "\n".join(line for line in lines if line)


def recent_leads_text(leads: list[ClientLead]) -> str:
    if not leads:
        return "\n".join(
            [
                "📩 <b>No leads yet</b>",
                "",
                "Make sure the card is published, has a Telegram button, and includes a clear services/pricing section.",
            ]
        )
    lines = ["📩 <b>Latest leads</b>", ""]
    for lead in leads[:5]:
        message = (lead.message or "No message").strip()
        if len(message) > 160:
            message = message[:157] + "..."
        lines.extend(
            [
                f"<b>{escape(lead.name)}</b> · {escape(lead.contact)}",
                escape(message),
                "",
            ]
        )
    return "\n".join(lines).strip()


def format_notifications(user: User) -> str:
    state = "enabled" if user.telegram_activity_notifications_enabled else "disabled"
    return "\n".join(
        [
            "🔔 <b>Activity alerts</b>",
            "",
            f"View and contact-click alerts are now <b>{state}</b>.",
            "Client lead alerts stay enabled so you do not miss real requests.",
        ]
    )


def build_qr_png(url: str) -> bytes:
    import qrcode

    image = qrcode.make(url)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def resolve_user(db: Session, value: str) -> User | None:
    target = value.strip().lstrip("@")
    if not target:
        return None
    if target.isdigit():
        numeric = int(target)
        return db.scalar(select(User).where(or_(User.id == numeric, User.telegram_id == numeric)))
    return db.scalar(
        select(User).where(
            or_(
                func.lower(User.telegram_username) == target.lower(),
                func.lower(User.email) == target.lower(),
                func.lower(User.username) == target.lower(),
            )
        )
    )


async def send_menu(message: Message) -> None:
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            text = format_menu_text(card, user, lead_count(db, card), weekly_score_for_card(db, card))
    except PermissionError:
        await message.answer("Your DevCard account is blocked. If this is a mistake, contact support.")
        return
    await message.answer(text, parse_mode="HTML", reply_markup=main_menu_keyboard(card, user))


@router.message(Command("start"))
@router.message(Command("menu"))
async def start(message: Message) -> None:
    await send_menu(message)


@router.message(Command("help"))
async def help_command(message: Message) -> None:
    await message.answer(
        "\n".join(
            [
                "🧭 <b>DevCard Bot commands</b>",
                "",
                "/menu - open the control center",
                "/profile - open the Mini App editor",
                "/preview - quick public-card preview",
                "/tips - personalized profile improvements",
                "/stats - views, clicks, QR scans, and leads",
                "/leads - latest client requests",
                "/available on|off - toggle availability",
                "/notifications on|off - toggle view/click alerts",
                "/qr - get the card QR as PNG",
                "/share - ready-to-post copy",
                "/catalog - open developer catalog",
                "/login - website username and one-time password",
                "/top - top cards this week",
            ]
        ),
        parse_mode="HTML",
        reply_markup=simple_web_keyboard(),
    )


@router.message(Command("profile"))
async def profile(message: Message) -> None:
    with SessionLocal() as db:
        try:
            primary_card_for_update(db, message)
        except PermissionError:
            await message.answer("Your DevCard account is blocked.")
            return
    await message.answer(
        "✏️ <b>Editor opened</b>\n\nFill in your name, headline, Telegram, skills, projects, and pricing. A strong card can be built in under a minute.",
        parse_mode="HTML",
        reply_markup=simple_web_keyboard([[InlineKeyboardButton(text="👀 Preview my card", callback_data="menu:preview")]]),
    )


@router.message(Command("catalog"))
async def catalog(message: Message) -> None:
    await message.answer(
        "🔎 <b>Developer catalog</b>\n\nSearch by skills, price, language, Telegram username, verified profiles, favorites, and weekly top score.",
        parse_mode="HTML",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="Open catalog", url=catalog_url())]]),
    )


@router.message(Command("preview"))
async def preview(message: Message) -> None:
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            text = format_preview(card, lead_count(db, card))
    except PermissionError:
        await message.answer("Your DevCard account is blocked.")
        return
    await message.answer(text, parse_mode="HTML", reply_markup=main_menu_keyboard(card, user))


@router.message(Command("tips"))
async def tips(message: Message) -> None:
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            text = format_tips(card)
    except PermissionError:
        await message.answer("Your DevCard account is blocked.")
        return
    await message.answer(text, parse_mode="HTML", reply_markup=main_menu_keyboard(card, user))


@router.message(Command("stats"))
async def stats(message: Message) -> None:
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            text = format_stats(card, lead_count(db, card), weekly_score_for_card(db, card))
    except PermissionError:
        await message.answer("Your DevCard account is blocked.")
        return
    await message.answer(text, parse_mode="HTML", reply_markup=main_menu_keyboard(card, user))


@router.message(Command("leads"))
async def leads(message: Message) -> None:
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            latest = list(
                db.scalars(
                    select(ClientLead)
                    .where(ClientLead.card_id == card.id)
                    .order_by(ClientLead.created_at.desc())
                    .limit(5)
                ).all()
            )
            text = recent_leads_text(latest)
    except PermissionError:
        await message.answer("Your DevCard account is blocked.")
        return
    await message.answer(text, parse_mode="HTML", reply_markup=main_menu_keyboard(card, user))


@router.message(Command("available"))
async def available(message: Message, command: CommandObject) -> None:
    arg = (command.args or "").strip().lower()
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            if arg in {"on", "yes", "1", "enable", "enabled"}:
                card.available_for_work = True
            elif arg in {"off", "no", "0", "disable", "disabled"}:
                card.available_for_work = False
            elif not arg:
                card.available_for_work = not card.available_for_work
            else:
                await message.answer("Use /available on or /available off.")
                return
            db.commit()
            db.refresh(card)
            state = "enabled" if card.available_for_work else "disabled"
            text = f"💼 Availability is now <b>{state}</b>."
    except PermissionError:
        await message.answer("Your DevCard account is blocked.")
        return
    await message.answer(text, parse_mode="HTML", reply_markup=main_menu_keyboard(card, user))


@router.message(Command("notifications"))
async def notifications(message: Message, command: CommandObject) -> None:
    arg = (command.args or "").strip().lower()
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            if arg in {"on", "yes", "1", "enable", "enabled"}:
                user.telegram_activity_notifications_enabled = True
            elif arg in {"off", "no", "0", "disable", "disabled"}:
                user.telegram_activity_notifications_enabled = False
            elif arg in {"status", "state"}:
                pass
            elif not arg:
                user.telegram_activity_notifications_enabled = not user.telegram_activity_notifications_enabled
            else:
                await message.answer("Use /notifications on or /notifications off.")
                return
            db.commit()
            db.refresh(user)
            text = format_notifications(user)
    except PermissionError:
        await message.answer("Your DevCard account is blocked.")
        return
    await message.answer(text, parse_mode="HTML", reply_markup=main_menu_keyboard(card, user))


@router.message(Command("login"))
async def web_login(message: Message) -> None:
    keyboard = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🔐 Generate website password", callback_data="webcreds:gen")],
            [InlineKeyboardButton(text="Open login page", url=login_url())],
        ]
    )
    await message.answer(
        "\n".join(
            [
                "🔐 <b>Website login without Telegram</b>",
                "",
                "I can issue a username and a new website password for this account.",
                "The password is shown once and replaces the previous website password.",
            ]
        ),
        parse_mode="HTML",
        reply_markup=keyboard,
    )


@router.callback_query(F.data == "webcreds:gen")
async def web_login_generate(callback: CallbackQuery) -> None:
    try:
        with SessionLocal() as db:
            user = ensure_telegram_user(db, callback)
            username, password = issue_web_credentials(db, user)
            db.commit()
    except PermissionError:
        await callback.answer("Your account is blocked.", show_alert=True)
        return
    if isinstance(callback.message, Message):
        await callback.message.answer(
            "\n".join(
                [
                    "🔐 <b>Website credentials</b>",
                    "",
                    "Login:",
                    f"<code>{escape(username)}</code>",
                    "",
                    "Password:",
                    f"<code>{escape(password)}</code>",
                    "",
                    "Save this password now. For security, I cannot show it again.",
                    login_url(),
                ]
            ),
            parse_mode="HTML",
        )
    await callback.answer("Password generated")


@router.message(Command("qr"))
async def qr(message: Message) -> None:
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            public_url = public_url_for(card)
            png = build_qr_png(public_url)
            caption = "\n".join(
                [
                    f"🔳 QR code for <b>{escape(card.display_name)}</b>",
                    "Send it to clients or place it in a resume, pitch deck, or Telegram post.",
                    public_url,
                ]
            )
    except PermissionError:
        await message.answer("Your DevCard account is blocked.")
        return
    except Exception:
        logger.exception("Could not build QR")
        await message.answer("I could not build a QR code right now. Card link:\n" + public_url)
        return
    await message.answer_photo(
        BufferedInputFile(png, filename=f"{card.slug}-devcard-qr.png"),
        caption=caption,
        parse_mode="HTML",
        reply_markup=main_menu_keyboard(card, user),
    )


@router.message(Command("share"))
async def share(message: Message) -> None:
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, message)
            text = format_share_text(card)
    except PermissionError:
        await message.answer("Your DevCard account is blocked.")
        return
    await message.answer(
        "📣 <b>Ready-to-post copy</b>\n\n" + f"<code>{escape(text)}</code>",
        parse_mode="HTML",
        reply_markup=simple_web_keyboard([[InlineKeyboardButton(text="Share in Telegram", url=f"https://t.me/share/url?url={public_url_for(card)}")]]),
    )


@router.message(Command("top"))
async def top_cards(message: Message) -> None:
    with SessionLocal() as db:
        cards = list(db.scalars(select(DevCard).where(DevCard.is_public.is_(True)).limit(100)).all())
        scores = weekly_score_map(db, cards)
        cards.sort(key=lambda card: scores.get(card.id, 0) or card_popularity_score(card), reverse=True)
        lines = ["🏆 <b>Top DevCards this week</b>", ""]
        for index, card in enumerate(cards[:10], start=1):
            score = scores.get(card.id, 0) or card_popularity_score(card)
            verified = " ✅" if card.user and card.user.is_verified else ""
            lines.append(f"{index}. <a href=\"{public_url_for(card)}\">{escape(card.display_name)}</a>{verified} — <b>{score}</b> pts")
    if len(lines) == 2:
        await message.answer("There are no public cards in the catalog yet.")
        return
    await message.answer("\n".join(lines), parse_mode="HTML", disable_web_page_preview=True, reply_markup=simple_web_keyboard())


@router.callback_query(F.data.startswith("menu:"))
async def menu_callback(callback: CallbackQuery) -> None:
    action = (callback.data or "").split(":", 1)[1]
    try:
        with SessionLocal() as db:
            user, card = primary_card_for_update(db, callback)
            if action == "stats":
                text = format_stats(card, lead_count(db, card), weekly_score_for_card(db, card))
            elif action == "tips":
                text = format_tips(card)
            elif action == "preview":
                text = format_preview(card, lead_count(db, card))
            elif action == "available":
                card.available_for_work = not card.available_for_work
                db.commit()
                db.refresh(card)
                state = "enabled" if card.available_for_work else "disabled"
                text = f"💼 Availability is now <b>{state}</b>."
            elif action == "notifications":
                user.telegram_activity_notifications_enabled = not user.telegram_activity_notifications_enabled
                db.commit()
                db.refresh(user)
                text = format_notifications(user)
            elif action == "publish":
                card.is_public = not card.is_public
                db.commit()
                db.refresh(card)
                state = "published" if card.is_public else "moved back to draft"
                text = f"🚦 Card is now <b>{state}</b>."
            elif action == "leads":
                latest = list(
                    db.scalars(
                        select(ClientLead)
                        .where(ClientLead.card_id == card.id)
                        .order_by(ClientLead.created_at.desc())
                        .limit(5)
                    ).all()
                )
                text = recent_leads_text(latest)
            elif action == "share":
                text = "📣 <b>Ready-to-post copy</b>\n\n" + f"<code>{escape(format_share_text(card))}</code>"
            elif action == "qr":
                public_url = public_url_for(card)
                png = build_qr_png(public_url)
                if isinstance(callback.message, Message):
                    await callback.message.answer_photo(
                        BufferedInputFile(png, filename=f"{card.slug}-devcard-qr.png"),
                        caption=f"🔳 QR code for <b>{escape(card.display_name)}</b>\n{public_url}",
                        parse_mode="HTML",
                    )
                await callback.answer("QR sent")
                return
            else:
                text = format_menu_text(card, user, lead_count(db, card), weekly_score_for_card(db, card))
    except PermissionError:
        await callback.answer("Your account is blocked.", show_alert=True)
        return
    if isinstance(callback.message, Message):
        await callback.message.answer(text, parse_mode="HTML", reply_markup=main_menu_keyboard(card, user))
    await callback.answer()


@router.message(Command("broadcast"))
async def broadcast(message: Message, command: CommandObject) -> None:
    text = (command.args or "").strip()
    if not text:
        await message.answer("Format: /broadcast your message")
        return
    try:
        with SessionLocal() as db:
            admin = ensure_telegram_user(db, message)
            require_admin_user(admin)
            users = list(db.scalars(select(User).where(User.telegram_id.is_not(None), User.is_banned.is_(False))).all())
    except PermissionError:
        await message.answer("Admin only.")
        return
    sent = 0
    failed = 0
    for user in users:
        try:
            await message.bot.send_message(user.telegram_id, text)
            sent += 1
        except Exception:
            failed += 1
    await message.answer(f"Broadcast complete. Sent: {sent}. Failed: {failed}.")


@router.message(Command("ban"))
async def ban(message: Message, command: CommandObject) -> None:
    await set_ban_state(message, command, True)


@router.message(Command("unban"))
async def unban(message: Message, command: CommandObject) -> None:
    await set_ban_state(message, command, False)


async def set_ban_state(message: Message, command: CommandObject, banned: bool) -> None:
    value = (command.args or "").strip()
    if not value:
        await message.answer("Format: /ban @username or /unban @username")
        return
    try:
        with SessionLocal() as db:
            admin = ensure_telegram_user(db, message)
            require_admin_user(admin)
            user = resolve_user(db, value)
            if user is None:
                await message.answer("User not found.")
                return
            user.is_banned = banned
            db.commit()
            label = user.email or user.telegram_username or user.username or str(user.id)
    except PermissionError:
        await message.answer("Admin only.")
        return
    await message.answer(f"{label}: {'banned' if banned else 'unbanned'}.")


@router.message(Command("moderation"))
async def moderation(message: Message) -> None:
    try:
        with SessionLocal() as db:
            admin = ensure_telegram_user(db, message)
            require_admin_user(admin)
            cards = list(db.scalars(select(DevCard).order_by(DevCard.updated_at.desc()).limit(10)).all())
    except PermissionError:
        await message.answer("Admin only.")
        return
    if not cards:
        await message.answer("There are no cards to moderate yet.")
        return
    rows = []
    lines = ["🛡 <b>Latest cards</b>", ""]
    for card in cards:
        action = "hide" if card.is_public else "show"
        state = "public" if card.is_public else "hidden"
        lines.append(f"{card.id}. {escape(card.display_name)} /{escape(card.slug)} — {state}")
        rows.append([InlineKeyboardButton(text=f"{'Hide' if action == 'hide' else 'Show'} #{card.id}", callback_data=f"mod:{action}:{card.id}")])
    await message.answer("\n".join(lines), parse_mode="HTML", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))


@router.callback_query(F.data.startswith("mod:"))
async def moderation_callback(callback: CallbackQuery) -> None:
    try:
        _, action, raw_id = (callback.data or "").split(":", 2)
        card_id = int(raw_id)
    except ValueError:
        await callback.answer("Invalid action", show_alert=True)
        return
    try:
        with SessionLocal() as db:
            admin = ensure_telegram_user(db, callback)
            require_admin_user(admin)
            card = db.get(DevCard, card_id)
            if card is None:
                await callback.answer("Card not found", show_alert=True)
                return
            card.is_public = action == "show"
            db.commit()
    except PermissionError:
        await callback.answer("Admin only", show_alert=True)
        return
    await callback.answer(f"Card #{card_id}: {'public' if action == 'show' else 'hidden'}.")


async def setup_bot_commands(bot: Bot) -> None:
    await bot.set_my_commands(
        [
            BotCommand(command="start", description="Start DevCard"),
            BotCommand(command="menu", description="Control center"),
            BotCommand(command="profile", description="Open editor"),
            BotCommand(command="preview", description="Preview card"),
            BotCommand(command="tips", description="Improve card"),
            BotCommand(command="stats", description="Views, clicks, leads"),
            BotCommand(command="leads", description="Latest leads"),
            BotCommand(command="available", description="Toggle availability"),
            BotCommand(command="notifications", description="Toggle view/click alerts"),
            BotCommand(command="qr", description="Card QR code"),
            BotCommand(command="share", description="Share copy"),
            BotCommand(command="catalog", description="Developer catalog"),
            BotCommand(command="login", description="Website login"),
            BotCommand(command="top", description="Weekly top"),
            BotCommand(command="help", description="All commands"),
        ]
    )


async def main() -> None:
    if not settings.telegram_bot_token:
        logging.warning("TELEGRAM_BOT_TOKEN is empty; bot process is idle.")
        while True:
            await asyncio.sleep(3600)
    bot = Bot(token=settings.telegram_bot_token)
    await setup_bot_commands(bot)
    dispatcher = Dispatcher()
    dispatcher.include_router(router)
    await dispatcher.start_polling(bot)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
