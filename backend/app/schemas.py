from datetime import datetime
from typing import Any

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=2, max_length=160)


class LoginRequest(BaseModel):
    # Accepts either an email or a username (Telegram-issued web login).
    login: str = Field(min_length=2, max_length=255)
    password: str


class TelegramAuthRequest(BaseModel):
    init_data: str = Field(min_length=1)


class UserOut(BaseModel):
    id: int
    email: str | None = None
    username: str | None = None
    telegram_id: int | None = None
    telegram_username: str | None = None
    name: str
    avatar_url: str | None = None
    role: str
    is_banned: bool
    is_verified: bool
    telegram_activity_notifications_enabled: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class WebCredentialsOut(BaseModel):
    username: str
    password: str
    login_url: str


class UserPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    avatar_url: str | None = Field(default=None, max_length=600)
    telegram_activity_notifications_enabled: bool | None = None


class DevCardBase(BaseModel):
    slug: str | None = Field(default=None, min_length=3, max_length=80, pattern=r"^[a-z0-9][a-z0-9-]*[a-z0-9]$")
    subdomain: str | None = Field(default=None, max_length=63)
    custom_domain: str | None = Field(
        default=None,
        max_length=255,
        pattern=r"^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$",
    )
    display_name: str = Field(min_length=2, max_length=160)
    headline: str = Field(min_length=2, max_length=220)
    bio: str = Field(default="", max_length=1400)
    location: str | None = Field(default=None, max_length=160)
    avatar_url: str | None = Field(default=None, max_length=600)
    cover_url: str | None = Field(default=None, max_length=600)
    github_url: str | None = Field(default=None, max_length=600)
    telegram_url: str | None = Field(default=None, max_length=600)
    website_url: str | None = Field(default=None, max_length=600)
    contact_email: EmailStr | None = None
    whatsapp_url: str | None = Field(default=None, max_length=600)
    linkedin_url: str | None = Field(default=None, max_length=600)
    theme: str = Field(default="creator", max_length=40)
    page_template: str = Field(default="stack", max_length=24)
    font: str = Field(default="inter", max_length=40)
    card_style: str = Field(default="soft", max_length=20)
    primary_color: str = Field(default="#2563eb", max_length=40)
    accent_color: str = Field(default="#16a34a", max_length=40)
    background_color: str = Field(default="#ffffff", max_length=40)
    surface_color: str | None = Field(default=None, max_length=40)
    text_color: str | None = Field(default=None, max_length=40)
    qr_color: str = Field(default="#0f172a", max_length=40)
    qr_logo_url: str | None = Field(default=None, max_length=600)
    available_for_work: bool = True
    availability_note: str = Field(default="Available for selected projects", max_length=180)
    skills: list[Any] = Field(default_factory=list)
    projects: list[Any] = Field(default_factory=list)
    pricing: list[Any] = Field(default_factory=list)
    testimonials: list[Any] = Field(default_factory=list)
    layout: list[Any] = Field(default_factory=list)
    is_public: bool = True
    hosted_site_enabled: bool = False
    hosted_site_files: list[Any] = Field(default_factory=list)


class DevCardOut(DevCardBase):
    id: int
    user_id: int
    slug: str
    view_count: int
    click_count: int
    qr_scan_count: int
    completion_percent: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class PublicDevCardOut(DevCardOut):
    public_url: str
    qr_url: str
    verified_profile: bool = False
    favorite_count: int = 0
    is_favorited: bool = False
    weekly_score: int = 0


class DevCardCreateRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=160)
    theme: str = Field(default="creator", max_length=40)


class HostedSiteFilePayload(BaseModel):
    path: str = Field(min_length=1, max_length=160)
    content: str = Field(default="", max_length=200_000)


class HostedSiteSettingsPayload(BaseModel):
    enabled: bool


class DevCardHistoryOut(BaseModel):
    id: int
    card_id: int
    user_id: int
    event: str
    snapshot: dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}


class ClientLeadCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    contact: str = Field(min_length=2, max_length=255)
    message: str = Field(default="", max_length=1200)
    source: str = Field(default="public", max_length=40)


class ClientLeadOut(BaseModel):
    id: int
    card_id: int
    user_id: int
    name: str
    contact: str
    message: str
    source: str
    is_read: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class ProfileReportCreate(BaseModel):
    reason: str = Field(default="other", max_length=80)
    details: str = Field(default="", max_length=1200)
    contact: str | None = Field(default=None, max_length=255)


class ProfileReportOut(BaseModel):
    id: int
    card_id: int
    reporter_user_id: int | None = None
    reason: str
    details: str
    contact: str | None = None
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AdminUserPatch(BaseModel):
    role: str | None = Field(default=None, pattern=r"^(user|admin)$")
    is_banned: bool | None = None
    is_verified: bool | None = None


class AdminDevCardPatch(BaseModel):
    is_public: bool | None = None
