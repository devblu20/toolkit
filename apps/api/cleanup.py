from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import select

from app import create_app
from app.models import StoredFile
from app.storage import Storage


def cleanup_once() -> int:
    app = create_app()
    settings = app.extensions["settings"]
    sessions = app.extensions["db_sessions"]
    storage = Storage(settings)
    count = 0
    with sessions() as db:
        for file in db.scalars(select(StoredFile).where(StoredFile.expires_at <= datetime.now(timezone.utc))):
            storage.delete(file.storage_key)
            db.delete(file)
            count += 1
        db.commit()
    return count


if __name__ == "__main__":
    print(f"Deleted {cleanup_once()} expired files")
