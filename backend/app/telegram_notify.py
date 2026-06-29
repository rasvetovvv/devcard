import json
import logging
from html import escape
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.core.config import get_settings


settings = get_settings()
logger = logging.getLogger(__name__)


def html_text(value: object, limit: int = 800) -> str:
    return escape(str(value or "").strip()[:limit])


def send_telegram_message(
    telegram_id: int | None,
    text: str,
    reply_markup: dict[str, object] | None = None,
) -> bool:
    if not settings.telegram_bot_token or not telegram_id:
        return False

    payload: dict[str, str] = {
        "chat_id": str(telegram_id),
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": "true",
    }
    if reply_markup:
        payload["reply_markup"] = json.dumps(reply_markup)

    request = Request(
        f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage",
        data=urlencode(payload).encode("utf-8"),
        method="POST",
    )
    try:
        with urlopen(request, timeout=2) as response:
            return 200 <= response.status < 300
    except Exception as exc:  # pragma: no cover - network best effort
        logger.warning("Telegram notification failed: %s", exc)
        return False


def mini_app_keyboard(public_url: str) -> dict[str, object]:
    return {
        "inline_keyboard": [
            [{"text": "Open Mini App", "web_app": {"url": settings.bot_webapp_url}}],
            [{"text": "Public card", "url": public_url}],
        ]
    }
