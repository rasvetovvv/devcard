from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from sqlalchemy import func, or_

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.security import create_access_token, hash_password, verify_password
from app.db import get_db
from app.models import User
from app.schemas import LoginRequest, RegisterRequest, TelegramAuthRequest, TokenResponse, UserOut, WebCredentialsOut
from app.services import create_default_devcard, issue_web_credentials
from app.telegram_auth import validate_telegram_init_data


router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()


def token_for_user(user: User) -> TokenResponse:
    return TokenResponse(access_token=create_access_token(user.id, {"role": user.role}), user=UserOut.model_validate(user))


@router.post("/register", response_model=TokenResponse)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email = payload.email.lower()
    if db.scalar(select(User).where(User.email == email)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    role = "admin" if email == settings.admin_email.lower() else "user"
    user = User(email=email, password_hash=hash_password(payload.password), name=payload.name, role=role)
    db.add(user)
    db.flush()
    create_default_devcard(db, user, preferred_slug=payload.name)
    db.commit()
    db.refresh(user)
    return token_for_user(user)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    identifier = payload.login.strip().lstrip("@")
    user = db.scalar(
        select(User).where(
            or_(
                func.lower(User.email) == identifier.lower(),
                func.lower(User.username) == identifier.lower(),
            )
        )
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect login or password")
    if user.is_banned:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is banned")
    return token_for_user(user)


@router.post("/telegram", response_model=TokenResponse)
def telegram_login(payload: TelegramAuthRequest, db: Session = Depends(get_db)) -> TokenResponse:
    if not settings.telegram_bot_token:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Telegram bot token is not configured")

    telegram_user = validate_telegram_init_data(payload.init_data, settings.telegram_bot_token)
    telegram_id = int(telegram_user["id"])
    user = db.scalar(select(User).where(User.telegram_id == telegram_id))

    username = telegram_user.get("username")
    full_name = " ".join(filter(None, [telegram_user.get("first_name"), telegram_user.get("last_name")])).strip()
    role = "admin" if telegram_id in settings.admin_telegram_id_set else "user"

    if user is None:
        user = User(
            telegram_id=telegram_id,
            telegram_username=username,
            name=full_name or username or f"Telegram user {telegram_id}",
            avatar_url=telegram_user.get("photo_url"),
            role=role,
        )
        db.add(user)
        db.flush()
        create_default_devcard(db, user, preferred_slug=username or user.name)
    else:
        if user.is_banned:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is banned")
        user.telegram_username = username
        user.avatar_url = telegram_user.get("photo_url") or user.avatar_url
        if full_name:
            user.name = full_name
        if role == "admin":
            user.role = "admin"

    db.commit()
    db.refresh(user)
    return token_for_user(user)


@router.post("/web-credentials", response_model=WebCredentialsOut)
def create_web_credentials(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> WebCredentialsOut:
    """Issue (or rotate) a username + password so a Telegram-only user can log in on the website."""
    username, password = issue_web_credentials(db, user)
    db.commit()
    return WebCredentialsOut(
        username=username,
        password=password,
        login_url=f"{settings.public_base_url.rstrip('/')}/login",
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> User:
    return user
