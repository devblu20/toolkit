from __future__ import annotations

import hashlib
import hmac
import secrets
from uuid import uuid4

from flask import current_app, request, session
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from sqlalchemy.orm import Session

from .models import User


def current_user(db: Session) -> User | None:
    user_id = session.get("user_id")
    return db.get(User, user_id) if user_id else None


def anonymous_id() -> str:
    if "anon_id" not in session:
        session["anon_id"] = uuid4().hex
    return session["anon_id"]


def ip_hash() -> str:
    secret = current_app.config["SECRET_KEY"].encode()
    return hmac.new(secret, (request.remote_addr or "unknown").encode(), hashlib.sha256).hexdigest()


def issue_email_token(email: str) -> str:
    signer = URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="email-login")
    return signer.dumps({"email": email.lower().strip(), "nonce": secrets.token_hex(8)})


def read_email_token(token: str) -> str | None:
    signer = URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="email-login")
    try:
        return signer.loads(token, max_age=15 * 60)["email"]
    except (BadSignature, SignatureExpired, KeyError):
        return None
