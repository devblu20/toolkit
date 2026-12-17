from __future__ import annotations

import os
import sys

from app.config import Settings
from app.database import make_session_factory
from app.maintenance import cleanup_expired


def cleanup_once() -> int:
    settings = Settings()
    engine, sessions = make_session_factory(settings)
    try:
        return cleanup_expired(sessions, settings)
    finally:
        engine.dispose()


if __name__ == "__main__":
    if "--hosted" in sys.argv:
        required = ("DATABASE_URL", "S3_BUCKET", "S3_ENDPOINT",
                    "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY")
        missing = [name for name in required if not os.getenv(name, "").strip()]
        if missing:
            sys.exit("Missing cleanup settings: " + ", ".join(missing))
        if not Settings().database_url.startswith("postgresql+psycopg://") or os.getenv("STORAGE_BACKEND") != "s3":
            sys.exit("Hosted cleanup requires PostgreSQL and STORAGE_BACKEND=s3")
    try:
        print(f"Deleted {cleanup_once()} expired files")
    except Exception as error:
        sys.exit(f"Cleanup failed ({type(error).__name__}). Check database access and storage delete permissions.")
