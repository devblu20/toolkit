from __future__ import annotations

import hashlib
import base64
import io
import re
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from urllib.parse import urlparse
from uuid import uuid4

from flask import Blueprint, current_app, jsonify, redirect, request, send_file, session, url_for
from pydantic import BaseModel, Field, ValidationError
from redis import Redis
from rq import Queue
from sqlalchemy import delete, func, or_, select
from werkzeug.utils import secure_filename

from .limits import LimitError, check_run, credits_left, plan_for
from .models import CreditLedger, Favourite, LoginToken, Run, ShortLink, StoredFile, ToolFlag, User
from .registry import all_manifests, get_manifest
from .runs import execute_run
from .security import anonymous_id, current_user, ip_hash, issue_email_token, read_email_token
from .storage import Storage


api = Blueprint("api", __name__)


def services():
    return current_app.extensions["db_sessions"], current_app.extensions["settings"]


def problem(message: str, status: int):
    return jsonify(error=message), status


@api.before_request
def check_origin():
    _, settings = services()
    if settings.guest_testing_enabled and request.path in {
        "/api/auth/request-link", "/api/auth/verify", "/api/auth/google", "/api/auth/google/callback",
    }:
        return problem("Guest testing is active", 404)
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("Origin")
        allowed = {settings.public_web_url.rstrip("/"), request.host_url.rstrip("/")}
        public = urlparse(settings.public_web_url)
        if settings.environment in {"development", "test"} and public.hostname in {"localhost", "127.0.0.1"}:
            other_host = "127.0.0.1" if public.hostname == "localhost" else "localhost"
            port = f":{public.port}" if public.port else ""
            allowed.add(f"{public.scheme}://{other_host}{port}")
        if origin and origin.rstrip("/") not in allowed:
            return problem("Origin not allowed", 403)


@api.get("/tools")
def tools():
    return jsonify([manifest.model_dump() for manifest in all_manifests()])


@api.get("/r/<code>")
def follow_short_link(code: str):
    sessions, _ = services()
    with sessions() as db:
        link = db.get(ShortLink, code)
        if not link:
            return problem("Link not found", 404)
        response = redirect(link.destination, code=302)
        response.headers["Cache-Control"] = "no-store"
        return response


@api.get("/tools/invoice-maker/next-numbers")
def invoice_next_numbers():
    from .invoice import next_document_numbers

    sessions, _ = services()
    with sessions() as db:
        try:
            response = jsonify(next_document_numbers(db, request.args.get("prefix", "")))
        except ValueError as exc:
            return problem(str(exc), 400)
    response.headers["Cache-Control"] = "no-store"
    return response


@api.post("/tools/invoice-maker/preview")
def invoice_preview():
    from .invoice import parse_invoice, render_invoice

    body = request.get_json(silent=True)
    details = body.get("details") if isinstance(body, dict) else None
    if not isinstance(details, str) or len(details) > 4200000:
        return problem("Invalid document details", 400)
    try:
        invoice = parse_invoice(details)
        _, data = render_invoice(invoice, invoice.manual_number or "DRAFT")
    except ValueError as exc:
        return problem(str(exc), 400)
    response = send_file(io.BytesIO(data), mimetype="application/pdf")
    response.headers["Cache-Control"] = "no-store"
    return response


@api.get("/tools/<slug>")
def tool(slug: str):
    manifest = get_manifest(slug)
    return jsonify(manifest.model_dump()) if manifest else problem("Tool not found", 404)


class EmailRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)


@api.post("/auth/request-link")
def request_link():
    try:
        email = EmailRequest.model_validate(request.get_json() or {}).email.lower().strip()
    except ValidationError:
        return problem("Enter a valid email address", 400)
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        return problem("Enter a valid email address", 400)
    sessions, settings = services()
    caller = ip_hash()
    token = issue_email_token(email)
    digest = hashlib.sha256(token.encode()).hexdigest()
    with sessions() as db:
        hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
        attempts = db.scalar(select(func.count()).select_from(LoginToken).where(
            or_(LoginToken.ip_hash == caller, LoginToken.email == email), LoginToken.expires_at >= hour_ago)) or 0
        if attempts >= 5:
            return problem("Too many sign-in requests. Try again later.", 429)
        db.add(LoginToken(digest=digest, email=email, ip_hash=caller,
                          expires_at=datetime.now(timezone.utc) + timedelta(minutes=15)))
        db.commit()
    link = f"{settings.public_web_url.rstrip('/')}/login?token={token}"
    if settings.smtp_host:
        message = EmailMessage()
        message["From"] = settings.smtp_from
        message["To"] = email
        message["Subject"] = "Sign in to Toolkit"
        message.set_content(f"Open this one-time link within 15 minutes:\n{link}\n")
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            smtp.starttls()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(message)
    response = {"message": "If this address can receive mail, a sign-in link has been sent."}
    if settings.environment in {"development", "test"} and not settings.smtp_host:
        response["development_token"] = token
    return jsonify(response), 202


@api.post("/auth/verify")
def verify_link():
    token = str((request.get_json() or {}).get("token", ""))
    email = read_email_token(token)
    if not email:
        return problem("Link is invalid or expired", 400)
    digest = hashlib.sha256(token.encode()).hexdigest()
    sessions, _ = services()
    with sessions() as db:
        record = db.get(LoginToken, digest)
        if not record or record.used or record.email != email or record.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
            return problem("Link is invalid or already used", 400)
        record.used = True
        user = db.scalar(select(User).where(User.email == email))
        if not user:
            user = User(id=str(uuid4()), email=email, plan="free", status="active")
            db.add(user)
        db.commit()
        session.clear()
        session["user_id"] = user.id
        session.permanent = True
        return jsonify(id=user.id, email=user.email, plan=user.plan)


@api.post("/auth/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


@api.get("/auth/google")
def google_login():
    oauth = current_app.extensions.get("google_oauth")
    if not oauth:
        return problem("Google sign-in is not configured", 501)
    _, settings = services()
    callback = (settings.public_web_url.rstrip("/") + url_for("api.google_callback")
                if settings.hosted_environment else url_for("api.google_callback", _external=True))
    return oauth.authorize_redirect(callback)


@api.get("/auth/google/callback")
def google_callback():
    oauth = current_app.extensions.get("google_oauth")
    if not oauth:
        return problem("Google sign-in is not configured", 501)
    token = oauth.authorize_access_token()
    profile = token.get("userinfo") or {}
    email = str(profile.get("email", "")).lower().strip()
    if not email or not profile.get("email_verified"):
        return problem("Google did not verify an email address", 403)
    sessions, settings = services()
    with sessions() as db:
        user = db.scalar(select(User).where(User.email == email))
        if not user:
            user = User(id=str(uuid4()), email=email, plan="free", status="active")
            db.add(user)
        db.commit()
        session.clear()
        session["user_id"] = user.id
        session.permanent = True
    return redirect(settings.public_web_url.rstrip("/") + "/dashboard", 302)


def _owner(db):
    user = current_user(db)
    return user, None if user else anonymous_id()


def _check_file_owner(record: StoredFile | None, user: User | None, anon: str | None) -> bool:
    return bool(record and record.ready and record.user_id == (user.id if user else None) and record.anon_id == anon)


def _upload_limit_reached(db, caller: str) -> bool:
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    uploads = db.scalar(select(func.count()).select_from(StoredFile).where(
        StoredFile.ip_hash == caller, StoredFile.expires_at >= today)) or 0
    return uploads >= 10


@api.post("/files")
def upload_file():
    sessions, settings = services()
    incoming = request.files.get("file")
    if not incoming or not incoming.filename:
        return problem("Choose a file", 400)
    name = secure_filename(incoming.filename)[:255]
    with sessions() as db:
        user, anon = _owner(db)
        limit = plan_for(user)["file_mb"] * 1024 * 1024
        caller = ip_hash()
        if settings.usage_limits_enabled and not user and _upload_limit_reached(db, caller):
            return problem("Anonymous upload limit reached today", 429)
        data = incoming.stream.read(limit + 1)
        if len(data) > limit:
            return problem("File exceeds your plan limit", 413)
        if not data:
            return problem("File is empty", 400)
        file_id = str(uuid4())
        kind = incoming.mimetype or "application/octet-stream"
        Storage(settings, sessions).put(file_id, data, kind)
        db.add(StoredFile(id=file_id, user_id=user.id if user else None, anon_id=anon, ip_hash=caller,
            storage_key=file_id, name=name, size=len(data), kind=kind,
            expires_at=datetime.now(timezone.utc) + timedelta(hours=24)))
        db.commit()
        return jsonify(id=file_id, name=name, size=len(data), expires_in_hours=24), 201


class SignRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    size: int = Field(gt=0)
    kind: str = Field(min_length=1, max_length=100)


@api.post("/files/sign")
def sign_upload():
    try:
        payload = SignRequest.model_validate(request.get_json() or {})
    except ValidationError as exc:
        return problem("Invalid file details", 400)
    sessions, settings = services()
    if settings.storage_backend != "s3":
        return problem("Signed uploads require S3 storage", 501)
    with sessions() as db:
        user, anon = _owner(db)
        caller = ip_hash()
        if settings.usage_limits_enabled and not user and _upload_limit_reached(db, caller):
            return problem("Anonymous upload limit reached today", 429)
        if payload.size > plan_for(user)["file_mb"] * 1024 * 1024:
            return problem("File exceeds your plan limit", 413)
        file_id = str(uuid4())
        storage = Storage(settings, sessions)
        url = storage.presigned_upload(file_id, payload.kind)
        db.add(StoredFile(id=file_id, user_id=user.id if user else None, anon_id=anon, ip_hash=caller,
            storage_key=file_id, name=secure_filename(payload.name), size=payload.size, kind=payload.kind,
            expires_at=datetime.now(timezone.utc) + timedelta(hours=24), ready=False))
        db.commit()
        return jsonify(id=file_id, upload_url=url,
            required_headers=storage.upload_headers(payload.kind)), 201


@api.post("/files/<file_id>/complete")
def complete_upload(file_id: str):
    sessions, settings = services()
    if settings.storage_backend != "s3":
        return problem("Signed uploads require S3 storage", 501)
    with sessions() as db:
        user, anon = _owner(db)
        record = db.get(StoredFile, file_id)
        if not record or record.user_id != (user.id if user else None) or record.anon_id != anon:
            return problem("File not found", 404)
        storage = Storage(settings, sessions)
        head = storage.client.head_object(Bucket=settings.s3_bucket, Key=record.storage_key)
        if head["ContentLength"] != record.size:
            storage.delete(record.storage_key)
            db.delete(record)
            db.commit()
            return problem("Uploaded file size does not match", 400)
        record.ready = True
        db.commit()
        return jsonify(id=file_id, ready=True)


@api.get("/files/<file_id>/download")
def download_file(file_id: str):
    sessions, settings = services()
    with sessions() as db:
        user, anon = _owner(db)
        record = db.get(StoredFile, file_id)
        if not _check_file_owner(record, user, anon):
            return problem("File not found", 404)
        if record.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
            return problem("File has expired", 410)
        storage = Storage(settings, sessions)
        url = storage.presigned_download(record.storage_key, record.name)
        if url:
            return redirect(url, 302)
        return send_file(io.BytesIO(storage.get(record.storage_key)), mimetype=record.kind,
                         as_attachment=True, download_name=record.name)


@api.get("/files/<file_id>/pages")
def file_pages(file_id: str):
    sessions, settings = services()
    with sessions() as db:
        user, anon = _owner(db)
        record = db.get(StoredFile, file_id)
        if not _check_file_owner(record, user, anon) or not record.name.lower().endswith(".pdf"):
            return problem("PDF not found", 404)
        if record.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
            return problem("File has expired", 410)
        data = Storage(settings, sessions).get(record.storage_key)
        if not data.startswith(b"%PDF-"):
            return problem("Invalid PDF", 400)
        import pypdfium2 as pdfium
        try:
            document = pdfium.PdfDocument(data)
        except pdfium.PdfiumError:
            return problem("Invalid PDF", 400)
        count = len(document)
        if count > 60:
            return problem("Page preview supports up to 60 pages", 413)
        thumbnails = []
        for index in range(count):
            image = document[index].render(scale=0.5).to_pil()
            image.thumbnail((150, 200))
            output = io.BytesIO()
            image.save(output, format="PNG")
            thumbnails.append({"page": index + 1, "image": "data:image/png;base64," + base64.b64encode(output.getvalue()).decode()})
        return jsonify(page_count=count, thumbnails=thumbnails)


class RunRequest(BaseModel):
    inputs: dict = Field(default_factory=dict)
    options: dict = Field(default_factory=dict)


@api.get("/tools/spreadsheet-analyst/preview/<file_id>")
def spreadsheet_preview(file_id: str):
    from .spreadsheets import load_workbook, preview_workbook

    sessions, settings = services()
    with sessions() as db:
        user, anon = _owner(db)
        record = db.get(StoredFile, file_id)
        if not _check_file_owner(record, user, anon):
            return problem("Input file not found", 404)
        if record.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
            return problem("Upload the spreadsheet again. The file has expired.", 410)
        raw = Storage(settings, sessions).get(record.storage_key)
        try:
            preview = preview_workbook(load_workbook(record.name, raw), request.args.get("sheet"), request.args.get("comparison_sheet"))
        except ValueError as exc:
            return problem(str(exc), 422)
    response = jsonify(preview)
    response.headers["Cache-Control"] = "no-store"
    return response


def _validate_inputs(manifest, payload: RunRequest) -> str | None:
    from .email_writer import PROJECT_UPDATE

    project_update = (manifest.slug == "email-writer" and payload.options.get("mode") == "New"
                      and not payload.options.get("refinement") and payload.inputs.get("purpose") == PROJECT_UPDATE)
    for field in manifest.inputs:
        value = payload.inputs.get(field.id)
        if project_update and field.id == "context" and (value is None or value == ""):
            continue
        if value is None or value == "" or value == []:
            return f"{field.label} is required"
        if field.kind == "file":
            if field.multiple and not isinstance(value, list):
                return f"{field.label} needs multiple files"
            if not field.multiple and not isinstance(value, str):
                return f"{field.label} needs one file"
        elif not isinstance(value, str):
            return f"{field.label} must be text"
        elif manifest.slug in {"meeting-notes", "report-writer"} and field.kind == "text" and not value.strip():
            return f"{field.label} is required"
        elif field.max_chars and len(value) > field.max_chars:
            return f"{field.label} is too long"
        elif field.kind == "url" and urlparse(value).scheme not in {"http", "https"}:
            return "Enter a valid HTTP or HTTPS URL"
    for option in manifest.options:
        value = payload.options.get(option.id)
        if value is not None and (not isinstance(value, str) or value not in option.values):
            return f"Invalid {option.label} option"
    return None


@api.post("/tools/<slug>/run")
def start_run(slug: str):
    manifest = get_manifest(slug)
    if not manifest:
        return problem("Tool not found", 404)
    _, settings = services()
    if slug == "website-audit" and not settings.website_audit_enabled:
        return problem("Website Audit is unavailable in this environment", 503)
    if slug not in {"merge-pdf", "split-pdf", "compress-pdf", "reorder-pdf", "pdf-to-word", "word-to-pdf", "pdf-to-images", "email-writer", "chat-with-document", "spreadsheet-analyst", "invoice-maker", "data-extractor", "rewrite-proofread-translate", "image-toolkit", "meeting-notes", "qr-and-short-link", "report-writer", "website-audit"}:
        return problem("Tool handler is not available", 501)
    try:
        payload = RunRequest.model_validate(request.get_json() or {})
    except ValidationError:
        return problem("Invalid run request", 400)
    issue = _validate_inputs(manifest, payload)
    if issue:
        return problem(issue, 400)
    if slug in {"qr-and-short-link", "website-audit"}:
        from .web_urls import validate_web_url

        try:
            payload.inputs["url"] = validate_web_url(payload.inputs["url"])
        except ValueError as exc:
            return problem(str(exc), 400)
    invoice = None
    if slug == "invoice-maker":
        from .invoice import claim_document_number, parse_invoice, reserve_document_number

        try:
            invoice = parse_invoice(payload.inputs["details"])
        except ValueError as exc:
            return problem(str(exc), 400)
    sessions, settings = services()
    from .ai_gateway import AiGateway

    email_workflow = slug == "email-writer" and ("mode" in payload.options or "refinement" in payload.options)
    local = ((slug == "spreadsheet-analyst" and payload.options.get("analysis_mode") == "Suggested")
             or (email_workflow and not AiGateway(settings).enabled))
    with sessions() as db:
        user, anon = _owner(db)
        ip_id = ip_hash()
        if user and settings.usage_limits_enabled:
            db.refresh(user, with_for_update=True)
        try:
            check_run(db, manifest, user, anon or "", ip_id,
                      usage_limits_enabled=settings.usage_limits_enabled,
                      guest_testing=settings.guest_testing_enabled, local=local)
        except LimitError as exc:
            return problem(str(exc), 429)
        for field in manifest.inputs:
            if field.kind != "file":
                continue
            ids = payload.inputs[field.id] if field.multiple else [payload.inputs[field.id]]
            for file_id in ids:
                record = db.get(StoredFile, file_id)
                if not _check_file_owner(record, user, anon):
                    return problem("Input file not found", 404)
                if field.accept:
                    allowed = [part for part in field.accept.split(",") if part.startswith(".")]
                    if allowed and not any(record.name.lower().endswith(ext.lower()) for ext in allowed):
                        return problem("File type is not supported by this tool", 400)
        flag = db.get(ToolFlag, slug)
        if flag and not flag.enabled:
            return problem("Tool is temporarily unavailable", 503)
        credits = flag.credit_cost if flag and flag.credit_cost is not None else manifest.credits
        charged = credits if settings.usage_limits_enabled and user and manifest.type == "ai" and not local else 0
        if charged and charged > credits_left(db, user):
            return problem("Not enough AI credits", 429)
        run_id = str(uuid4())
        if slug == "qr-and-short-link":
            for _ in range(5):
                code = secrets.token_urlsafe(6)
                if not db.get(ShortLink, code):
                    break
            else:
                return problem("Could not reserve a short link. Please try again.", 503)
            db.add(ShortLink(code=code, destination=payload.inputs["url"]))
            payload.inputs["short_url"] = settings.public_web_url.rstrip("/") + "/r/" + code
        if invoice is not None:
            if invoice.numbering == "Manual" and not claim_document_number(db, invoice.manual_number):
                return problem("This document number has already been used", 409)
            payload.inputs["document_number"] = (
                invoice.manual_number if invoice.numbering == "Manual"
                else reserve_document_number(db, invoice.kind, invoice.prefix)
            )
        run = Run(id=run_id, user_id=user.id if user else None, anon_id=anon, ip_hash=ip_id,
                  tool=slug, status="queued", credits_charged=charged,
                  request=payload.model_dump())
        db.add(run)
        if charged:
            db.add(CreditLedger(id=str(uuid4()), user_id=user.id, delta=-charged, reason="run_reservation", run_id=run_id))
        db.commit()
    if settings.in_process_jobs:
        background = current_app.extensions.get("background_services")
        if background and background.submit(execute_run, run_id, sessions, settings):
            return jsonify(id=run_id, status="queued"), 202
        with sessions() as db:
            from .runs import _fail
            import time
            _fail(db, db.get(Run, run_id), "Server is busy. Try again shortly.", time.monotonic())
        return problem("Server is busy. Try again shortly.", 503)
    if settings.queue_enabled:
        try:
            Queue("toolkit", connection=Redis.from_url(settings.redis_url)).enqueue("app.runs.rq_execute_run", run_id, job_timeout=300)
        except Exception:
            with sessions() as db:
                failed = db.get(Run, run_id)
                from .runs import _fail
                import time
                _fail(db, failed, "Job queue is unavailable", time.monotonic())
            return problem("Job queue is unavailable", 503)
        return jsonify(id=run_id, status="queued"), 202
    execute_run(run_id, sessions, settings)
    with sessions() as db:
        finished = db.get(Run, run_id)
        return jsonify(id=run_id, status=finished.status, result=finished.result, error=finished.error), 200 if finished.status == "done" else 422


@api.get("/runs/<run_id>")
def get_run(run_id: str):
    sessions, _ = services()
    with sessions() as db:
        user, anon = _owner(db)
        run = db.get(Run, run_id)
        if not run or run.user_id != (user.id if user else None) or run.anon_id != anon:
            return problem("Run not found", 404)
        return jsonify(id=run.id, tool=run.tool, status=run.status, progress=run.progress, duration_ms=run.duration_ms,
                       credits_charged=run.credits_charged, result=run.result, error=run.error)


@api.get("/me")
def me():
    sessions, settings = services()
    with sessions() as db:
        user = current_user(db)
        return jsonify(authenticated=bool(user), user={"id": user.id, "email": user.email} if user else None,
                       plan=user.plan if user else "free", limits=plan_for(user),
                       usage_limits_enabled=settings.usage_limits_enabled,
                       guest_testing=settings.guest_testing_enabled,
                       credits_left=credits_left(db, user) if user else None)


@api.route("/me/favourites", methods=["GET", "POST", "DELETE"])
def favourites():
    sessions, _ = services()
    with sessions() as db:
        user = current_user(db)
        if not user:
            return problem("Sign in required", 401)
        if request.method == "GET":
            return jsonify([row.tool for row in db.scalars(select(Favourite).where(Favourite.user_id == user.id))])
        slug = str((request.get_json() or {}).get("tool", ""))
        if not get_manifest(slug):
            return problem("Tool not found", 404)
        if request.method == "DELETE":
            saved = db.get(Favourite, (user.id, slug))
            if saved:
                db.delete(saved)
                db.commit()
            return jsonify(tool=slug, saved=False)
        if not db.get(Favourite, (user.id, slug)):
            db.add(Favourite(user_id=user.id, tool=slug))
            db.commit()
        return jsonify(tool=slug), 201


@api.get("/me/history")
def history():
    sessions, settings = services()
    with sessions() as db:
        user = current_user(db)
        if not user and not settings.guest_testing_enabled:
            return problem("Sign in required", 401)
        owner = Run.user_id == user.id if user else (Run.user_id.is_(None) & (Run.anon_id == anonymous_id()))
        rows = db.scalars(select(Run).where(owner).order_by(Run.started_at.desc()).limit(30))
        return jsonify([{"id": row.id, "tool": row.tool, "status": row.status,
                         "started_at": row.started_at.isoformat(), "result": row.result} for row in rows])
