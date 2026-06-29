from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    project_name: str = "DevCard"
    public_base_url: str = "http://localhost:5173"
    # Root domain used for user subdomains, e.g. "vexory.xyz" → name.vexory.xyz
    root_domain: str = "vexory.xyz"
    # Where uploaded avatars/covers are stored (served at /api/uploads/<name>)
    upload_dir: str = "uploads"
    max_upload_mb: int = 6

    database_url: str = "postgresql+psycopg://devcard:devcard_password_change_me@localhost:5432/devcard"

    jwt_secret: str = Field(default="devcard-local-secret-change-me")
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 14

    telegram_bot_token: str | None = None
    bot_webapp_url: str = "https://vexory.xyz/mini"
    admin_telegram_ids: str = ""
    telegram_notify_views: bool = True
    telegram_notify_view_every: int = 1
    telegram_notify_clicks: bool = True
    telegram_notify_click_every: int = 1

    admin_email: str = "admin@vexory.xyz"
    admin_password: str = "devcard-admin"
    cors_origins: str = "http://localhost:5173,http://localhost:3000,https://vexory.xyz,https://www.vexory.xyz"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def admin_telegram_id_set(self) -> set[int]:
        ids: set[int] = set()
        for raw_id in self.admin_telegram_ids.split(","):
            raw_id = raw_id.strip()
            if raw_id.isdigit():
                ids.add(int(raw_id))
        return ids


@lru_cache
def get_settings() -> Settings:
    return Settings()
