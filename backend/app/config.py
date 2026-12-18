from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    """Application settings loaded from environment variables and optional .env files."""

    model_config = SettingsConfigDict(
        env_file=(str(PROJECT_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "Forty Patients, One Hour API"
    app_version: str = "0.1.0"
    app_env: str = "development"
    debug: bool = True
    api_v1_prefix: str = "/api/v1"

    # SQLite default for development; PostgreSQL URLs supported cleanly
    database_url: str = "sqlite:///./forty_patients.db"

    # Comma-separated or JSON list of allowed frontend origins
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://localhost:3000"
    )

    # Security settings (override via environment variables in deployment)
    secret_key: str = "dev-only-change-before-deployment"
    jwt_secret_key: str | None = None
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    @field_validator("access_token_expire_minutes")
    @classmethod
    def validate_token_expiry(cls, value: int) -> int:
        if value < 5 or value > 480:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES must be between 5 and 480 minutes.")
        return value

    # Gemini AI settings (strictly backend-only; never exposed to frontend)
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash-lite"

    @property
    def effective_jwt_secret(self) -> str:
        """Return JWT signing key from JWT_SECRET_KEY or fallback SECRET_KEY."""
        return (self.jwt_secret_key or self.secret_key).strip()

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("DATABASE_URL must not be empty.")
        return value.strip()

    @property
    def cors_origin_list(self) -> List[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.lower().startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
