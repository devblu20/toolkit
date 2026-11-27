from datetime import datetime, timezone
from sqlalchemy import delete, select

from .models import FileBlob, StoredFile
from .storage import Storage


def cleanup_expired(sessions, settings):
    storage = Storage(settings, sessions)
    count = 0
    with sessions() as db:
        if settings.storage_backend == "database":
            now = datetime.now(timezone.utc)
            expired_keys = select(StoredFile.storage_key).where(StoredFile.expires_at <= now)
            db.execute(delete(FileBlob).where((FileBlob.expires_at <= now) | FileBlob.storage_key.in_(expired_keys)))
            count = db.execute(delete(StoredFile).where(StoredFile.expires_at <= now)).rowcount
            db.commit()
            return count
        for file in db.scalars(select(StoredFile).where(StoredFile.expires_at <= datetime.now(timezone.utc))):
            storage.delete(file.storage_key)
            db.delete(file)
            count += 1
        db.commit()
    return count
