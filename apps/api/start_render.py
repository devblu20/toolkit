"""Render free service entrypoint: migrate, then serve one process with threads."""
import os
import subprocess
import sys

from app.config import Settings


if __name__ == "__main__":
    Settings().validate()
    port = os.getenv("PORT", "10000")
    if not port.isdigit() or not 1 <= int(port) <= 65535:
        raise ValueError("PORT must be an integer from 1 to 65535")
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
    # No preload: background threads must start inside the one worker process.
    os.execvp("gunicorn", ["gunicorn", "--bind", f"0.0.0.0:{port}", "--workers", "1",
                          "--threads", "4", "--timeout", "120", "app:create_app()"])
