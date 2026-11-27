from __future__ import annotations

from app import create_app
from app.maintenance import cleanup_expired


def cleanup_once() -> int:
    app = create_app(start_background=False)
    settings = app.extensions["settings"]
    sessions = app.extensions["db_sessions"]
    return cleanup_expired(sessions, settings)


if __name__ == "__main__":
    print(f"Deleted {cleanup_once()} expired files")
