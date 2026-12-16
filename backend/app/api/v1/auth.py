from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import (
    ACCESS_COOKIE_NAME,
    AuthPrincipal,
    create_access_token,
    get_current_principal,
    verify_password,
)
from app.db.bootstrap import record_audit_event
from app.db.models import User
from app.db.session import get_db
from app.schemas.common import LoginRequest, LoginResponse, PrincipalResponse

router = APIRouter(prefix="/auth", tags=["Authentication & RBAC"])


@router.get("/me", response_model=PrincipalResponse, summary="Get active session or demo viewer")
def get_me(principal: AuthPrincipal = Depends(get_current_principal)) -> PrincipalResponse:
    return PrincipalResponse(
        username=principal.username,
        email=principal.email,
        full_name=principal.full_name,
        role=principal.role,
        is_demo_readonly=principal.is_demo_readonly,
    )


@router.post("/login", response_model=LoginResponse, summary="Authenticate with Argon2id + JWT")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> LoginResponse:
    user = db.scalar(
        select(User).where(
            User.username == payload.username.strip().lower(),
            User.is_active.is_(True),
        )
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        record_audit_event(
            db,
            actor_username=payload.username.strip().lower(),
            actor_role="anonymous",
            event_type="auth.login_failed",
            entity_type="user",
            summary="Failed authentication attempt.",
            ip_address=request.client.host if request.client else None,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    user.last_login_at = datetime.now(UTC)
    token = create_access_token(
        subject=user.username,
        role=user.role,  # type: ignore[arg-type]
        settings=settings,
    )

    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,  # type: ignore[arg-type]
        max_age=settings.jwt_access_token_expire_minutes * 60,
        path="/",
    )

    record_audit_event(
        db,
        actor_username=user.username,
        actor_role=user.role,
        event_type="auth.login_success",
        entity_type="user",
        entity_id=str(user.id),
        summary=f"User '{user.username}' signed in with role '{user.role}'.",
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    return LoginResponse(
        access_token=token,
        principal=PrincipalResponse(
            username=user.username,
            email=user.email,
            full_name=user.full_name,
            role=user.role,  # type: ignore[arg-type]
            is_demo_readonly=False,
        ),
    )


@router.post("/logout", summary="Clear authenticated session cookie and return to demo mode")
def logout(
    request: Request,
    response: Response,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    response.delete_cookie(key=ACCESS_COOKIE_NAME, path="/")
    if not principal.is_demo_readonly:
        record_audit_event(
            db,
            actor_username=principal.username,
            actor_role=principal.role,
            event_type="auth.logout",
            entity_type="user",
            summary=f"User '{principal.username}' signed out.",
            ip_address=request.client.host if request.client else None,
        )
        db.commit()
    return {"status": "signed_out"}
