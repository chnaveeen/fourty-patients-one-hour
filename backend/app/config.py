from functools import lru_cache
import os
from pathlib import Path
from typing import List
from dotenv import dotenv_values
from pydantic import field_validator, model_validator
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
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:4173,http://127.0.0.1:4173,"
        "http://localhost:3000,http://127.0.0.1:3000"
    )

    # Security settings (override via environment variables in deployment)
    secret_key: str = "dev-only-change-before-deployment"
    jwt_secret_key: str | None = None
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # Optional institutionally approved clinical triage protocol identifier
    approved_protocol_name: str | None = None

    @field_validator("access_token_expire_minutes")
    @classmethod
    def validate_token_expiry(cls, value: int) -> int:
        if value < 5 or value > 480:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES must be between 5 and 480 minutes.")
        return value

    # Gemini AI settings (strictly backend-only; never exposed to frontend)
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash-lite"

    @model_validator(mode="after")
    def normalize_env_and_paths(self):
        # Resolve relative SQLite paths against PROJECT_ROOT so launching from backend/ still uses the project DB.
        if self.database_url.startswith("sqlite:///./"):
            rel_path = self.database_url[len("sqlite:///./"):]
            abs_path = (PROJECT_ROOT / rel_path).resolve()
            self.database_url = f"sqlite:///{abs_path.as_posix()}"

        # If GEMINI_API_KEY was not explicitly overridden in process env, ensure an empty value in one
        # .env file does not shadow a valid key configured in the other .env file.
        if "GEMINI_API_KEY" not in os.environ and (
            not self.gemini_api_key or not self.gemini_api_key.strip()
        ):
            for candidate_file in (BACKEND_DIR / ".env", PROJECT_ROOT / ".env"):
                if candidate_file.exists():
                    vals = dotenv_values(candidate_file)
                    candidate_key = (vals.get("GEMINI_API_KEY") or "").strip()
                    if candidate_key:
                        self.gemini_api_key = candidate_key
                        break

        if self.gemini_api_key is not None:
            self.gemini_api_key = self.gemini_api_key.strip() or None

        return self

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.strip())

    @property
    def approved_protocol_configured(self) -> bool:
        return bool(self.approved_protocol_name and self.approved_protocol_name.strip())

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
