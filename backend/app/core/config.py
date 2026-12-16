from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DEV_JWT_SECRET = "obscura-local-dev-ephemeral-secret-override-via-env-32b"
DEFAULT_DEV_ANALYST_PASSWORD = "Obscura-Analyst-Demo-2026!"
DEFAULT_DEV_ADMIN_PASSWORD = "Obscura-Admin-Demo-2026!"
INSECURE_SECRET_MARKERS = ("local-dev", "change-me", "replace-with", "example", "placeholder")


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    obscura_env: str = Field(default="development", alias="OBSCURA_ENV")
    app_name: str = Field(default="OBSCURA", alias="OBSCURA_APP_NAME")
    app_version: str = "0.8.0-phase8"
    debug: bool = Field(default=False, alias="OBSCURA_DEBUG")
    public_demo_mode: bool = Field(default=False, alias="OBSCURA_PUBLIC_DEMO_MODE")
    log_level: str = Field(default="INFO", alias="OBSCURA_LOG_LEVEL")

    database_url: str = Field(
        default="sqlite:///./data/obscura.db",
        alias="DATABASE_URL",
    )

    jwt_secret_key: str = Field(
        default=DEFAULT_DEV_JWT_SECRET,
        alias="JWT_SECRET_KEY",
    )
    jwt_algorithm: str = Field(default="HS256", alias="JWT_ALGORITHM")
    jwt_access_token_expire_minutes: int = Field(
        default=60,
        alias="JWT_ACCESS_TOKEN_EXPIRE_MINUTES",
    )
    cookie_secure: bool = Field(default=False, alias="COOKIE_SECURE")
    cookie_samesite: str = Field(default="lax", alias="COOKIE_SAMESITE")

    demo_read_only_enabled: bool = Field(default=True, alias="DEMO_READ_ONLY_ENABLED")
    seed_demo_accounts: bool = Field(default=True, alias="SEED_DEMO_ACCOUNTS")
    demo_analyst_password: str = Field(
        default=DEFAULT_DEV_ANALYST_PASSWORD,
        alias="DEMO_ANALYST_PASSWORD",
    )
    demo_admin_password: str = Field(
        default=DEFAULT_DEV_ADMIN_PASSWORD,
        alias="DEMO_ADMIN_PASSWORD",
    )

    cors_origins_raw: str = Field(
        default=(
            "http://localhost:5174,http://127.0.0.1:5174,"
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
        ),
        alias="CORS_ORIGINS",
    )
    rate_limit_requests_per_minute: int = Field(
        default=240,
        alias="RATE_LIMIT_REQUESTS_PER_MINUTE",
    )

    default_scenario_slug: str = Field(default="enterprise", alias="DEFAULT_SCENARIO_SLUG")
    default_random_seed: int = Field(default=42, alias="DEFAULT_RANDOM_SEED")
    static_dir: str | None = Field(default=None, alias="STATIC_DIR")

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_secret_length(cls, value: str) -> str:
        if len(value) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters long.")
        return value

    @model_validator(mode="after")
    def enforce_production_security_defaults(self) -> Settings:
        """Reject dev fallback secrets, default demo passwords, and debug mode in production."""
        env_norm = self.obscura_env.strip().lower()
        if env_norm not in {"production", "prod", "staging"}:
            return self

        if self.debug:
            raise ValueError("OBSCURA_DEBUG must be false when OBSCURA_ENV is production/staging.")

        secret_lower = self.jwt_secret_key.lower()
        if self.jwt_secret_key == DEFAULT_DEV_JWT_SECRET or any(
            marker in secret_lower for marker in INSECURE_SECRET_MARKERS
        ):
            raise ValueError(
                "Production mode rejects default or placeholder JWT_SECRET_KEY values. "
                "Generate a strong random 32+ character secret via environment variables."
            )

        if self.seed_demo_accounts:
            for field_name, pwd, default_pwd in (
                ("DEMO_ANALYST_PASSWORD", self.demo_analyst_password, DEFAULT_DEV_ANALYST_PASSWORD),
                ("DEMO_ADMIN_PASSWORD", self.demo_admin_password, DEFAULT_DEV_ADMIN_PASSWORD),
            ):
                if (
                    pwd == default_pwd
                    or len(pwd) < 12
                    or any(m in pwd.lower() for m in INSECURE_SECRET_MARKERS)
                ):
                    raise ValueError(
                        f"Production mode rejects default or weak {field_name}. "
                        "Override via environment variables or set SEED_DEMO_ACCOUNTS=false."
                    )
        return self

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins_raw.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    def ensure_sqlite_dir(self) -> None:
        if self.is_sqlite and ":memory:" not in self.database_url:
            path_part = self.database_url.replace("sqlite:///", "", 1)
            db_path = Path(path_part)
            db_path.parent.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    return Settings()
