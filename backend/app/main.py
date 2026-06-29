from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select, text

from app.api import admin, auth, devcards, users
from app.core.config import get_settings
from app.core.security import hash_password
from app.db import Base, SessionLocal, engine
from app.models import DevCard, User
from app.services import create_default_devcard


settings = get_settings()


def ensure_devcard_columns() -> None:
    statements = [
        "ALTER TABLE devcards DROP CONSTRAINT IF EXISTS devcards_user_id_key",
        "DROP INDEX IF EXISTS ix_devcards_user_id",
        "CREATE INDEX IF NOT EXISTS ix_devcards_user_id ON devcards(user_id)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS subdomain VARCHAR(80)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS custom_domain VARCHAR(255)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS page_template VARCHAR(24) NOT NULL DEFAULT 'stack'",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS font VARCHAR(40) NOT NULL DEFAULT 'inter'",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS card_style VARCHAR(20) NOT NULL DEFAULT 'soft'",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS surface_color VARCHAR(40)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS text_color VARCHAR(40)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS layout JSON NOT NULL DEFAULT '[]'::json",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(600)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS cover_url VARCHAR(600)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS contact_email VARCHAR(255)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS whatsapp_url VARCHAR(600)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS linkedin_url VARCHAR(600)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS primary_color VARCHAR(40) NOT NULL DEFAULT '#2563eb'",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS accent_color VARCHAR(40) NOT NULL DEFAULT '#16a34a'",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS background_color VARCHAR(40) NOT NULL DEFAULT '#ffffff'",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS qr_color VARCHAR(40) NOT NULL DEFAULT '#0f172a'",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS qr_logo_url VARCHAR(600)",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS available_for_work BOOLEAN NOT NULL DEFAULT TRUE",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS availability_note VARCHAR(180) NOT NULL DEFAULT 'Available for selected projects'",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS testimonials JSON NOT NULL DEFAULT '[]'::json",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS click_count INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS qr_scan_count INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS hosted_site_enabled BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE devcards ADD COLUMN IF NOT EXISTS hosted_site_files JSON NOT NULL DEFAULT '[]'::json",
        "CREATE UNIQUE INDEX IF NOT EXISTS ix_devcards_custom_domain ON devcards(custom_domain) WHERE custom_domain IS NOT NULL",
        "CREATE UNIQUE INDEX IF NOT EXISTS ix_devcards_subdomain ON devcards(subdomain) WHERE subdomain IS NOT NULL",
        "ALTER TABLE users ALTER COLUMN telegram_id TYPE BIGINT",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_activity_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(120)",
        "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users(username) WHERE username IS NOT NULL",
        "CREATE INDEX IF NOT EXISTS ix_client_leads_card_id ON client_leads(card_id)",
        "CREATE INDEX IF NOT EXISTS ix_client_leads_user_id ON client_leads(user_id)",
        "CREATE INDEX IF NOT EXISTS ix_card_events_card_id ON card_events(card_id)",
        "CREATE INDEX IF NOT EXISTS ix_card_events_event_type ON card_events(event_type)",
        "CREATE INDEX IF NOT EXISTS ix_card_events_created_at ON card_events(created_at)",
        "CREATE INDEX IF NOT EXISTS ix_card_favorites_user_id ON card_favorites(user_id)",
        "CREATE INDEX IF NOT EXISTS ix_card_favorites_card_id ON card_favorites(card_id)",
        "CREATE UNIQUE INDEX IF NOT EXISTS ix_card_favorites_user_card ON card_favorites(user_id, card_id)",
        "CREATE INDEX IF NOT EXISTS ix_profile_reports_card_id ON profile_reports(card_id)",
        "CREATE INDEX IF NOT EXISTS ix_profile_reports_reporter_user_id ON profile_reports(reporter_user_id)",
        "CREATE INDEX IF NOT EXISTS ix_profile_reports_status ON profile_reports(status)",
    ]
    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))


def ensure_admin_user() -> None:
    with SessionLocal() as db:
        admin = db.scalar(select(User).where(User.email == settings.admin_email.lower()))
        if admin is None:
            admin = User(
                email=settings.admin_email.lower(),
                password_hash=hash_password(settings.admin_password),
                name="DevCard Admin",
                role="admin",
            )
            db.add(admin)
            db.flush()
            create_default_devcard(db, admin, preferred_slug="admin")
            db.commit()
        elif admin.role != "admin":
            admin.role = "admin"
            db.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_devcard_columns()
    ensure_admin_user()
    yield


app = FastAPI(title=settings.project_name, version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(devcards.router, prefix="/api")
app.include_router(admin.router, prefix="/api")

# Serve uploaded avatars/covers through the same /api proxy the web container uses.
_upload_path = Path(settings.upload_dir)
_upload_path.mkdir(parents=True, exist_ok=True)
app.mount("/api/uploads", StaticFiles(directory=str(_upload_path)), name="uploads")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": settings.project_name}


@app.get("/api/internal/tls-check")
def tls_check(domain: str = "") -> Response:
    """Caddy on-demand TLS guard for DevCard subdomains.

    Allows certificate issuance only for public cards with a saved
    one-level platform subdomain, e.g. alex.vexory.xyz.
    """
    normalized_domain = domain.strip().lower().strip(".")
    root = settings.root_domain.lower().strip(".")
    suffix = f".{root}"
    if not normalized_domain.endswith(suffix):
        return Response(status_code=status.HTTP_404_NOT_FOUND)

    label = normalized_domain[: -len(suffix)].strip(".")
    reserved = {"", "www", "app", "api", "bot"}
    if label in reserved or "." in label:
        return Response(status_code=status.HTTP_404_NOT_FOUND)

    with SessionLocal() as db:
        exists = db.scalar(
            select(DevCard.id).where(
                DevCard.subdomain == label,
                DevCard.is_public.is_(True),
            )
        )
    return Response(status_code=status.HTTP_200_OK if exists else status.HTTP_404_NOT_FOUND)
