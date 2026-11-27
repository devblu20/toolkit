from __future__ import annotations

import hmac
from threading import Lock
from flask import Flask, jsonify, request
from authlib.integrations.flask_client import OAuth

from .config import Settings
from .database import make_session_factory
from .readiness import word_converter_executable
from .routes import api


def create_app(settings: Settings | None = None, *, start_background: bool = True) -> Flask:
    settings = settings or Settings()
    settings.validate()
    app = Flask(__name__)
    app.config.update(SECRET_KEY=settings.secret_key, SESSION_COOKIE_HTTPONLY=True,
                      SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=settings.hosted_environment,
                      MAX_CONTENT_LENGTH=110 * 1024 * 1024)
    engine, sessions = make_session_factory(settings)
    app.extensions["settings"] = settings
    app.extensions["db_engine"] = engine
    app.extensions["db_sessions"] = sessions
    @app.before_request
    def require_web_proxy():
        if request.path == "/health":
            return None
        if settings.proxy_secret and not hmac.compare_digest(
            request.headers.get("X-Toolkit-Proxy-Secret", "").encode(), settings.proxy_secret.encode()
        ):
            return jsonify(error="Unauthorized"), 401

    app.extensions["word_to_pdf_available"] = word_converter_executable() is not None
    if not app.extensions["word_to_pdf_available"]:
        app.logger.warning("Word to PDF is unavailable in this environment: LibreOffice was not detected.")
    if settings.google_client_id and settings.google_client_secret:
        oauth = OAuth(app)
        oauth.register("google", client_id=settings.google_client_id,
                       client_secret=settings.google_client_secret,
                       server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
                       client_kwargs={"scope": "openid email profile"})
        app.extensions["google_oauth"] = oauth.google
    app.register_blueprint(api, url_prefix="/api")
    from .storage import StorageFullError
    @app.errorhandler(StorageFullError)
    def storage_full(error):
        return jsonify(error=str(error)), 413

    from .maintenance import cleanup_expired
    cleanup_lock = Lock()
    def run_cleanup():
        with cleanup_lock:
            return cleanup_expired(sessions, settings)

    @app.post("/internal/cleanup")
    def trigger_cleanup():
        if not settings.cleanup_trigger_token:
            return jsonify(error="Cleanup trigger is disabled"), 404
        if not hmac.compare_digest(request.headers.get("X-Toolkit-Cleanup-Token", "").encode(), settings.cleanup_trigger_token.encode()):
            return jsonify(error="Unauthorized"), 401
        try:
            return jsonify(deleted=run_cleanup())
        except Exception:
            app.logger.warning("Manual cleanup failed")
            return jsonify(error="Cleanup failed; retry later"), 503

    if settings.in_process_jobs or settings.in_process_cleanup:
        from .background import BackgroundServices
        background = BackgroundServices(app.logger, cleanup=run_cleanup if settings.in_process_cleanup else None)
        app.extensions["background_services"] = background
        if start_background:
            background.start_cleanup()

    @app.get("/health")
    def health():
        from .health import check_dependencies
        healthy = check_dependencies(app)
        return jsonify(status="ok" if healthy else "error"), 200 if healthy else 503

    return app
