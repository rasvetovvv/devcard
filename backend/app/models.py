from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, JSON, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, index=True, nullable=True)
    username: Mapped[str | None] = mapped_column(String(120), unique=True, index=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    telegram_id: Mapped[int | None] = mapped_column(BigInteger, unique=True, index=True, nullable=True)
    telegram_username: Mapped[str | None] = mapped_column(String(120), nullable=True)
    name: Mapped[str] = mapped_column(String(160), default="New creator")
    avatar_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    role: Mapped[str] = mapped_column(String(30), default="user")
    is_banned: Mapped[bool] = mapped_column(Boolean, default=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    telegram_activity_notifications_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now(), onupdate=func.now())

    devcards: Mapped[list["DevCard"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    leads: Mapped[list["ClientLead"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    favorites: Mapped[list["CardFavorite"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    reports: Mapped[list["ProfileReport"]] = relationship(back_populates="reporter", foreign_keys="ProfileReport.reporter_user_id")


class DevCard(Base):
    __tablename__ = "devcards"
    __table_args__ = (UniqueConstraint("slug", name="uq_devcards_slug"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    subdomain: Mapped[str | None] = mapped_column(String(80), unique=True, index=True, nullable=True)
    custom_domain: Mapped[str | None] = mapped_column(String(255), unique=True, index=True, nullable=True)
    display_name: Mapped[str] = mapped_column(String(160), default="New creator")
    headline: Mapped[str] = mapped_column(String(220), default="I build useful digital products")
    bio: Mapped[str] = mapped_column(Text, default="")
    location: Mapped[str | None] = mapped_column(String(160), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    cover_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    github_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    telegram_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    website_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    contact_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    whatsapp_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    linkedin_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    theme: Mapped[str] = mapped_column(String(40), default="creator")
    page_template: Mapped[str] = mapped_column(String(24), default="stack")
    font: Mapped[str] = mapped_column(String(40), default="inter")
    card_style: Mapped[str] = mapped_column(String(20), default="soft")
    primary_color: Mapped[str] = mapped_column(String(40), default="#2563eb")
    accent_color: Mapped[str] = mapped_column(String(40), default="#16a34a")
    background_color: Mapped[str] = mapped_column(String(40), default="#ffffff")
    surface_color: Mapped[str | None] = mapped_column(String(40), nullable=True)
    text_color: Mapped[str | None] = mapped_column(String(40), nullable=True)
    qr_color: Mapped[str] = mapped_column(String(40), default="#0f172a")
    qr_logo_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    available_for_work: Mapped[bool] = mapped_column(Boolean, default=True)
    availability_note: Mapped[str] = mapped_column(String(180), default="Available for selected projects")
    skills: Mapped[list[Any]] = mapped_column(JSON, default=list)
    projects: Mapped[list[Any]] = mapped_column(JSON, default=list)
    pricing: Mapped[list[Any]] = mapped_column(JSON, default=list)
    testimonials: Mapped[list[Any]] = mapped_column(JSON, default=list)
    layout: Mapped[list[Any]] = mapped_column(JSON, default=list)
    is_public: Mapped[bool] = mapped_column(Boolean, default=True)
    view_count: Mapped[int] = mapped_column(Integer, default=0)
    click_count: Mapped[int] = mapped_column(Integer, default=0)
    qr_scan_count: Mapped[int] = mapped_column(Integer, default=0)
    hosted_site_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    hosted_site_files: Mapped[list[Any]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now(), onupdate=func.now())

    user: Mapped[User] = relationship(back_populates="devcards")
    history: Mapped[list["DevCardHistory"]] = relationship(back_populates="card", cascade="all, delete-orphan")
    leads: Mapped[list["ClientLead"]] = relationship(back_populates="card", cascade="all, delete-orphan")
    events: Mapped[list["CardEvent"]] = relationship(back_populates="card", cascade="all, delete-orphan")
    favorites: Mapped[list["CardFavorite"]] = relationship(back_populates="card", cascade="all, delete-orphan")
    reports: Mapped[list["ProfileReport"]] = relationship(back_populates="card", cascade="all, delete-orphan")

    @property
    def completion_percent(self) -> int:
        checks = [
            bool(self.display_name),
            bool(self.headline),
            bool(self.bio),
            bool(self.avatar_url),
            bool(self.cover_url),
            bool(self.github_url or self.telegram_url or self.website_url or self.contact_email),
            bool(self.skills),
            bool(self.projects),
            bool(self.pricing),
            bool(self.testimonials),
        ]
        return round(sum(checks) / len(checks) * 100)


class DevCardHistory(Base):
    __tablename__ = "devcard_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("devcards.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    event: Mapped[str] = mapped_column(String(80), default="updated")
    snapshot: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now())

    card: Mapped[DevCard] = relationship(back_populates="history")


class ClientLead(Base):
    __tablename__ = "client_leads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("devcards.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(140))
    contact: Mapped[str] = mapped_column(String(255))
    message: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(40), default="public")
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now())

    card: Mapped[DevCard] = relationship(back_populates="leads")
    user: Mapped[User] = relationship(back_populates="leads")


class CardEvent(Base):
    __tablename__ = "card_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("devcards.id", ondelete="CASCADE"), index=True)
    event_type: Mapped[str] = mapped_column(String(30), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now(), index=True)

    card: Mapped[DevCard] = relationship(back_populates="events")


class CardFavorite(Base):
    __tablename__ = "card_favorites"
    __table_args__ = (UniqueConstraint("user_id", "card_id", name="uq_card_favorites_user_card"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("devcards.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="favorites")
    card: Mapped[DevCard] = relationship(back_populates="favorites")


class ProfileReport(Base):
    __tablename__ = "profile_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("devcards.id", ondelete="CASCADE"), index=True)
    reporter_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    reason: Mapped[str] = mapped_column(String(80), default="other")
    details: Mapped[str] = mapped_column(Text, default="")
    contact: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="new", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now())

    card: Mapped[DevCard] = relationship(back_populates="reports")
    reporter: Mapped[User | None] = relationship(foreign_keys=[reporter_user_id], back_populates="reports")
