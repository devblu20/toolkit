from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[3]


@dataclass(frozen=True)
class Settings:
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///toolkit-dev.sqlite3")
    redis_url: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    secret_key: str = os.getenv("SECRET_KEY", "dev-only-change-before-deployment")
    storage_backend: str = os.getenv("STORAGE_BACKEND", "local")
    storage_dir: Path = Path(os.getenv("STORAGE_DIR", str(REPO_ROOT / "apps" / "api" / ".storage")))
    storage_key: str = os.getenv("STORAGE_KEY", "")
    s3_bucket: str = os.getenv("S3_BUCKET", "toolkit-private")
    s3_endpoint: str | None = os.getenv("S3_ENDPOINT")
    s3_region: str = os.getenv("S3_REGION", "us-east-1")
    ai_base_url: str = os.getenv("AI_BASE_URL", "")
    ai_api_key: str = os.getenv("AI_API_KEY", "")
    ai_model: str = os.getenv("AI_MODEL", "")
    ai_input_usd_per_million: float = float(os.getenv("AI_INPUT_USD_PER_MILLION", "0"))
    ai_output_usd_per_million: float = float(os.getenv("AI_OUTPUT_USD_PER_MILLION", "0"))
    queue_enabled: bool = os.getenv("QUEUE_ENABLED", "0") == "1"
    environment: str = os.getenv("APP_ENV", "development")
    enforce_usage_limits: bool = os.getenv("ENFORCE_USAGE_LIMITS", "0") == "1"
    guest_testing: bool = os.getenv("TOOLKIT_GUEST_TESTING", "0") == "1"
    public_web_url: str = os.getenv("PUBLIC_WEB_URL", "http://localhost:3000")
    smtp_host: str = os.getenv("SMTP_HOST", "")
    smtp_port: int = int(os.getenv("SMTP_PORT", "587"))
    smtp_user: str = os.getenv("SMTP_USER", "")
    smtp_password: str = os.getenv("SMTP_PASSWORD", "")
    smtp_from: str = os.getenv("SMTP_FROM", "")
    google_client_id: str = os.getenv("GOOGLE_CLIENT_ID", "")
    google_client_secret: str = os.getenv("GOOGLE_CLIENT_SECRET", "")

    @property
    def usage_limits_enabled(self) -> bool:
        return self.enforce_usage_limits or self.environment not in {"development", "test", "staging"}

    @property
    def hosted_environment(self) -> bool:
        return self.environment in {"staging", "production"}

    @property
    def guest_testing_enabled(self) -> bool:
        return self.guest_testing and self.environment in {"development", "test"}

    def validate(self) -> None:
        if self.hosted_environment:
            environment = self.environment.capitalize()
            if self.secret_key == "dev-only-change-before-deployment" or len(self.secret_key) < 32:
                raise ValueError(f"{environment} SECRET_KEY must be at least 32 characters")
            if not self.database_url.startswith("postgresql"):
                raise ValueError(f"{environment} requires PostgreSQL")
            if self.storage_backend != "s3":
                raise ValueError(f"{environment} requires private S3 storage")
            if not self.smtp_host or not self.smtp_from:
                raise ValueError(f"{environment} requires SMTP for email links")
            if self.ai_api_key and (self.ai_input_usd_per_million <= 0 or self.ai_output_usd_per_million <= 0):
                raise ValueError(f"{environment} AI needs model cost settings")
