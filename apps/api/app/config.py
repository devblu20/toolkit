from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[3]


def number_env(name: str, default: str, convert=float):
    try:
        return convert(os.getenv(name, default))
    except ValueError:
        raise ValueError(f"{name} must be numeric") from None


@dataclass(frozen=True)
class Settings:
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///toolkit-dev.sqlite3")
    redis_url: str = os.getenv("REDIS_URL", "" if os.getenv("APP_ENV") in {"staging", "production"} else "redis://localhost:6379/0")
    secret_key: str = os.getenv("SECRET_KEY", "dev-only-change-before-deployment")
    storage_backend: str = os.getenv("STORAGE_BACKEND", "local")
    storage_dir: Path = Path(os.getenv("STORAGE_DIR", str(REPO_ROOT / "apps" / "api" / ".storage")))
    storage_key: str = os.getenv("STORAGE_KEY", "")
    database_storage_max_mb: int = number_env("DATABASE_STORAGE_MAX_MB", "200", int)
    s3_bucket: str = os.getenv("S3_BUCKET", "" if os.getenv("APP_ENV") in {"staging", "production"} else "toolkit-private")
    s3_endpoint: str | None = os.getenv("S3_ENDPOINT") or None
    s3_region: str = os.getenv("S3_REGION", "us-east-1")
    ai_base_url: str = os.getenv("AI_BASE_URL", "")
    ai_api_key: str = os.getenv("AI_API_KEY", "")
    ai_model: str = os.getenv("AI_MODEL", "")
    ai_input_usd_per_million: float = number_env("AI_INPUT_USD_PER_MILLION", "0")
    ai_output_usd_per_million: float = number_env("AI_OUTPUT_USD_PER_MILLION", "0")
    queue_enabled: bool = os.getenv("QUEUE_ENABLED", "0") == "1"
    in_process_jobs: bool = os.getenv("IN_PROCESS_JOBS", "0") == "1"
    in_process_cleanup: bool = os.getenv("IN_PROCESS_CLEANUP", "0") == "1"
    cleanup_trigger_token: str = os.getenv("CLEANUP_TRIGGER_TOKEN", "")
    proxy_secret: str = os.getenv("TOOLKIT_PROXY_SECRET", "")
    environment: str = os.getenv("APP_ENV", "development")
    enforce_usage_limits: bool = os.getenv("ENFORCE_USAGE_LIMITS", "0") == "1"
    guest_testing: bool = os.getenv("TOOLKIT_GUEST_TESTING", "0") == "1"
    allow_hosted_guest_testing: bool = os.getenv("ALLOW_HOSTED_GUEST_TESTING", "0") == "1"
    website_audit: bool | None = None if os.getenv("WEBSITE_AUDIT_ENABLED") is None else os.getenv("WEBSITE_AUDIT_ENABLED") == "1"
    ai_enabled: bool = os.getenv("AI_ENABLED", "0" if os.getenv("APP_ENV") in {"staging", "production"} else "1") == "1"
    public_web_url: str = os.getenv("PUBLIC_WEB_URL", "http://localhost:3000")
    smtp_host: str = os.getenv("SMTP_HOST", "")
    smtp_port: int = number_env("SMTP_PORT", "587", int)
    smtp_user: str = os.getenv("SMTP_USER", "")
    smtp_password: str = os.getenv("SMTP_PASSWORD", "")
    smtp_from: str = os.getenv("SMTP_FROM", "")
    google_client_id: str = os.getenv("GOOGLE_CLIENT_ID", "")
    google_client_secret: str = os.getenv("GOOGLE_CLIENT_SECRET", "")

    def __post_init__(self):
        # Render supplies PostgreSQL URLs without a driver; this project uses psycopg 3.
        for prefix in ("postgres://", "postgresql://"):
            if self.database_url.startswith(prefix):
                object.__setattr__(self, "database_url", "postgresql+psycopg://" + self.database_url[len(prefix):])
                break

    @property
    def usage_limits_enabled(self) -> bool:
        return self.enforce_usage_limits or self.hosted_environment

    @property
    def hosted_environment(self) -> bool:
        return self.environment in {"staging", "production"}

    @property
    def website_audit_enabled(self) -> bool:
        return self.website_audit if self.website_audit is not None else not self.hosted_environment

    @property
    def guest_testing_enabled(self) -> bool:
        return self.guest_testing and (not self.hosted_environment or self.allow_hosted_guest_testing)

    def validate(self) -> None:
        if self.storage_backend not in {"local", "s3", "database"}:
            raise ValueError("STORAGE_BACKEND must be local, s3, or database")
        if self.database_storage_max_mb <= 0:
            raise ValueError("DATABASE_STORAGE_MAX_MB must be a positive integer")
        if self.storage_key and self.storage_backend in {"local", "database"}:
            from cryptography.fernet import Fernet
            try:
                Fernet(self.storage_key)
            except (ValueError, TypeError):
                raise ValueError("STORAGE_KEY must be a valid Fernet key or left unset") from None
        if self.in_process_jobs and self.queue_enabled:
            raise ValueError("IN_PROCESS_JOBS=1 requires QUEUE_ENABLED=0")
        if self.cleanup_trigger_token and len(self.cleanup_trigger_token) < 32:
            raise ValueError("CLEANUP_TRIGGER_TOKEN must be at least 32 characters")
        if self.environment not in {"development", "test", "staging", "production"}:
            raise ValueError("APP_ENV must be development, test, staging, or production")
        if self.hosted_environment:
            environment = self.environment.capitalize()
            if len(self.proxy_secret) < 32:
                raise ValueError("TOOLKIT_PROXY_SECRET must be at least 32 characters in hosted environments")
            if self.guest_testing and not self.allow_hosted_guest_testing:
                raise ValueError("TOOLKIT_GUEST_TESTING requires ALLOW_HOSTED_GUEST_TESTING=1 in hosted environments")
            if self.secret_key == "dev-only-change-before-deployment" or len(self.secret_key) < 32:
                raise ValueError(f"{environment} SECRET_KEY must be at least 32 characters")
            if not self.database_url.startswith("postgresql"):
                raise ValueError(f"{environment} DATABASE_URL must use PostgreSQL")
            if self.storage_backend not in {"s3", "database"}:
                raise ValueError(f"{environment} STORAGE_BACKEND must be database or s3")
            if self.storage_backend == "s3" and not self.s3_bucket:
                raise ValueError("S3_BUCKET is required")
            if not self.public_web_url.startswith("https://"):
                raise ValueError("PUBLIC_WEB_URL must be an HTTPS URL in hosted environments")
            if not self.guest_testing_enabled and (not self.smtp_host or not self.smtp_from):
                raise ValueError("SMTP_HOST and SMTP_FROM are required for hosted email links")
            if self.queue_enabled and not self.redis_url:
                raise ValueError("REDIS_URL is required when QUEUE_ENABLED=1")
            if self.ai_enabled:
                for name, value in (("AI_BASE_URL", self.ai_base_url), ("AI_API_KEY", self.ai_api_key), ("AI_MODEL", self.ai_model)):
                    if not value:
                        raise ValueError(f"{name} is required when AI_ENABLED=1")
                if self.ai_input_usd_per_million <= 0 or self.ai_output_usd_per_million <= 0:
                    raise ValueError("AI_INPUT_USD_PER_MILLION and AI_OUTPUT_USD_PER_MILLION must be positive when AI_ENABLED=1")
            if bool(self.google_client_id) != bool(self.google_client_secret):
                raise ValueError("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured together")
