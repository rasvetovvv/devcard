from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.config import get_settings
from app.db import get_db
from app.models import DevCard, User
from app.schemas import AdminDevCardPatch, AdminUserPatch, DevCardOut, PublicDevCardOut, UserOut
from app.services import public_url, qr_tracking_url


router = APIRouter(prefix="/admin", tags=["admin"])
settings = get_settings()


@router.get("/overview")
def overview(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict[str, int]:
    return {
        "users": db.scalar(select(func.count(User.id))) or 0,
        "public_cards": db.scalar(select(func.count(DevCard.id)).where(DevCard.is_public.is_(True))) or 0,
        "draft_cards": db.scalar(select(func.count(DevCard.id)).where(DevCard.is_public.is_(False))) or 0,
        "views": db.scalar(select(func.coalesce(func.sum(DevCard.view_count), 0))) or 0,
        "clicks": db.scalar(select(func.coalesce(func.sum(DevCard.click_count), 0))) or 0,
        "qr_scans": db.scalar(select(func.coalesce(func.sum(DevCard.qr_scan_count), 0))) or 0,
    }


@router.get("/users", response_model=list[UserOut])
def users(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> list[User]:
    return list(db.scalars(select(User).order_by(User.created_at.desc()).limit(100)).all())


@router.patch("/users/{user_id}", response_model=UserOut)
def patch_user(
    user_id: int,
    payload: AdminUserPatch,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return user


@router.get("/devcards", response_model=list[PublicDevCardOut])
def cards(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> list[PublicDevCardOut]:
    rows = db.scalars(select(DevCard).order_by(DevCard.updated_at.desc()).limit(100)).all()
    return [
        PublicDevCardOut(
            **DevCardOut.model_validate(card).model_dump(),
            public_url=public_url(card.slug, settings.public_base_url),
            qr_url=qr_tracking_url(card.slug, settings.public_base_url),
        )
        for card in rows
    ]


@router.patch("/devcards/{card_id}", response_model=PublicDevCardOut)
def patch_card(
    card_id: int,
    payload: AdminDevCardPatch,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PublicDevCardOut:
    card = db.get(DevCard, card_id)
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(card, field, value)
    db.commit()
    db.refresh(card)
    return PublicDevCardOut(
        **DevCardOut.model_validate(card).model_dump(),
        public_url=public_url(card.slug, settings.public_base_url),
        qr_url=qr_tracking_url(card.slug, settings.public_base_url),
    )
