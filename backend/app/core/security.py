from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import User
from app.db.session import get_db

RoleName = Literal["viewer", "analyst", "admin"]
ROLE_RANK: dict[str, int] = {"viewer": 1, "analyst": 2, "admin": 3}

ACCESS_COOKIE_NAME = "obscura_access_token"
_password_hasher = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=2)
_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthPrincipal:
    user_id: int | None
    username: str
    email: str
    full_name: str
    role: RoleName
    is_demo_readonly: bool


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_access_token(
    *,
    subject: str,
    role: RoleName,
    settings: Settings,
    expires_minutes: int | None = None,
) -> str:
    now = datetime.now(UTC)
    expire = now + timedelta(minutes=expires_minutes or settings.jwt_access_token_expire_minutes)
    payload = {
        "sub": subject,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "iss": "obscura-api",
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str, settings: Settings) -> dict[str, str | int]:
    try:
        return jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            issuer="obscura-api",
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
        ) from exc


def get_current_principal(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthPrincipal:
    token: str | None = None
    if credentials and credentials.credentials:
        token = credentials.credentials
    elif ACCESS_COOKIE_NAME in request.cookies:
        token = request.cookies.get(ACCESS_COOKIE_NAME)

    if token:
        payload = decode_access_token(token, settings)
        username = str(payload.get("sub", ""))
        user = db.scalar(select(User).where(User.username == username, User.is_active.is_(True)))
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authenticated account is inactive or no longer exists.",
            )
        return AuthPrincipal(
            user_id=user.id,
            username=user.username,
            email=user.email,
            full_name=user.full_name,
            role=user.role,  # type: ignore[arg-type]
            is_demo_readonly=False,
        )

    if settings.demo_read_only_enabled:
        return AuthPrincipal(
            user_id=None,
            username="demo-viewer",
            email="viewer@obscura.local",
            full_name="Read-Only Demo Visitor",
            role="viewer",
            is_demo_readonly=True,
        )

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required.",
    )


def require_role(minimum_role: RoleName):
    """Dependency enforcing minimum RBAC role hierarchy."""

    def _dependency(principal: AuthPrincipal = Depends(get_current_principal)) -> AuthPrincipal:
        if ROLE_RANK.get(principal.role, 0) < ROLE_RANK[minimum_role]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Action requires '{minimum_role}' role. "
                    f"Current session is '{principal.role}'."
                ),
            )
        return principal

    return _dependency
