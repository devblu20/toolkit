from datetime import datetime, timezone
from sqlalchemy import select

from .models import StoredFile
from .storage import Storage


def cleanup_expired(sessions, settings):
    storage = Storage(settings)
    count = 0
    with sessions() as db:
        for file in db.scalars(select(StoredFile).where(StoredFile.expires_at <= datetime.now(timezone.utc))):
            storage.delete(file.storage_key)
            db.delete(file)
            count += 1
        db.commit()
    return count
