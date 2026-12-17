"""Render free service entrypoint: migrate, then serve one process with threads."""
import os
import subprocess
import sys
import re


def main():
    try:
        from app.config import Settings
        Settings().validate()
        port = os.getenv("PORT", "10000")
        if not port.isdigit() or not 1 <= int(port) <= 65535:
            raise ValueError("PORT must be an integer from 1 to 65535")
    except (ValueError, TypeError) as error:
        names = re.findall(r"\b[A-Z][A-Z0-9_]{2,}\b", str(error))
        name = names[0] if names else "the required settings"
        print(f"Set {name} correctly in Render > toolkit-api > Environment, then redeploy.", file=sys.stderr)
        return 1
    if "--check" in sys.argv:
        print("API startup configuration: OK")
        return 0
    migration = subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], capture_output=True, text=True)
    if migration.returncode:
        print("Database migration failed. Check MIGRATION_DATABASE_URL (or DATABASE_URL) and the database revision before retrying.", file=sys.stderr)
        return 1
    print("Database migrations: OK", flush=True)
    # No preload: background threads must start inside the one worker process.
    os.execvp("gunicorn", ["gunicorn", "--bind", f"0.0.0.0:{port}", "--workers", "1",
                          "--threads", "4", "--timeout", "120", "app:create_app()"])


if __name__ == "__main__":
    sys.exit(main())
