from __future__ import annotations

from flask import Flask, jsonify
from authlib.integrations.flask_client import OAuth

from .config import Settings
from .database import make_session_factory
from .readiness import word_converter_executable
from .routes import api


def create_app(settings: Settings | None = None) -> Flask:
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

    @app.get("/health")
    def health():
        from .health import check_dependencies
        healthy = check_dependencies(app)
        return jsonify(status="ok" if healthy else "error"), 200 if healthy else 503

    return app
