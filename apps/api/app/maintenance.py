from datetime import datetime, timezone
from sqlalchemy import delete, select, text

from .models import FileBlob, StoredFile
from .storage import Storage


def cleanup_expired(sessions, settings):
    storage = Storage(settings, sessions)
    count = 0
    with sessions() as db:
        if db.bind.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(731992602)"))
        now = datetime.now(timezone.utc)
        if settings.storage_backend == "database":
            expired_keys = select(StoredFile.storage_key).where(StoredFile.expires_at <= now)
            db.execute(delete(FileBlob).where((FileBlob.expires_at <= now) | FileBlob.storage_key.in_(expired_keys)))
            count = db.execute(delete(StoredFile).where(StoredFile.expires_at <= now)).rowcount
            db.commit()
            return count
        for file in db.scalars(select(StoredFile).where(StoredFile.expires_at <= now)):
            storage.delete(file.storage_key)
            db.delete(file)
            count += 1
        db.commit()
    return count
