from uuid import uuid4

import boto3
from botocore.config import Config
from sqlalchemy import text

from .storage import Storage


def check_dependencies(app) -> bool:
    """Keep /health's status-only JSON; log only the failed component name."""
    try:
        with app.extensions["db_engine"].connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception:
        app.logger.warning("Health check failed: database")
        return False
    settings = app.extensions["settings"]
    try:
        if settings.storage_backend == "database":
            # Full capacity must not make the process unhealthy and restart it.
            from .models import FileBlob
            from sqlalchemy import select
            with app.extensions["db_sessions"]() as db:
                db.execute(select(FileBlob.storage_key).limit(1))
        elif settings.storage_backend == "s3":
            client = boto3.client("s3", endpoint_url=settings.s3_endpoint, region_name=settings.s3_region,
                                  config=Config(connect_timeout=3, read_timeout=3, retries={"max_attempts": 0}))
            client.head_bucket(Bucket=settings.s3_bucket)
        else:
            storage = Storage(settings, app.extensions["db_sessions"])
            key = f"health-{uuid4()}"
            try:
                storage.put(key, b"health", "application/octet-stream")
                if storage.get(key) != b"health":
                    raise RuntimeError("Storage read failed")
            finally:
                storage.delete(key)
    except Exception:
        app.logger.warning("Health check failed: storage")
        return False
    return True
