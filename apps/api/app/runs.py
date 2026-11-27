from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import select

from .ai_gateway import AiGateway
from .config import Settings
from .models import CreditLedger, Run, StoredFile
from .processing import process
from .registry import get_manifest
from .storage import Storage


def execute_run(run_id: str, sessions, settings: Settings) -> None:
    began = time.monotonic()
    with sessions() as db:
        run = db.get(Run, run_id)
        if run is None or run.status not in {"queued", "running"}:
            return
        run.status = "running"
        run.progress = 10
        db.commit()
        manifest = get_manifest(run.tool)
        if manifest is None:
            _fail(db, run, "Tool manifest no longer exists", began)
            return
        request = run.request or {}
        inputs = request.get("inputs", {})
        options = request.get("options", {})
        storage = Storage(settings, sessions)
        file_inputs = {}
        try:
            if run.tool == "website-audit" and not settings.website_audit_enabled:
                raise ValueError("Website Audit is unavailable in this environment")
            if run.tool == "invoice-maker" and "document_number" not in inputs:
                from .invoice import parse_invoice, reserve_document_number

                invoice = parse_invoice(inputs["details"])
                inputs["document_number"] = reserve_document_number(db, invoice.kind)
                run.request = {**request, "inputs": inputs}
                db.commit()
            for field in manifest.inputs:
                if field.kind != "file":
                    continue
                value = inputs.get(field.id)
                ids = value if isinstance(value, list) else [value]
                found = []
                for file_id in ids:
                    record = db.get(StoredFile, file_id)
                    if record is None or not record.ready or record.user_id != run.user_id or record.anon_id != run.anon_id:
                        raise ValueError("Input file is unavailable")
                    if record.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
                        raise ValueError("Input file has expired")
                    found.append((record.name, storage.get(record.storage_key)))
                file_inputs[field.id] = found if field.multiple else found[0]
            result = process(manifest, inputs, options, file_inputs, AiGateway(settings))
            payload = result.result
            if result.output:
                output = result.output
                file_id = str(uuid4())
                storage.put(file_id, output.data, output.kind)
                db.add(StoredFile(id=file_id, user_id=run.user_id, anon_id=run.anon_id,
                    run_id=run.id, storage_key=file_id, name=output.name, size=len(output.data),
                    kind=output.kind, expires_at=datetime.now(timezone.utc) + timedelta(hours=24)))
                payload = {**payload, "file_id": file_id, "file_name": output.name, "file_size": len(output.data)}
            usage = result.ai_usage or {}
            input_tokens = usage.get("prompt_tokens", 0)
            output_tokens = usage.get("completion_tokens", 0)
            run.ai_model = settings.ai_model if result.ai_usage else None
            run.ai_tokens = input_tokens + output_tokens if result.ai_usage else None
            run.ai_cost_usd = round((input_tokens * settings.ai_input_usd_per_million + output_tokens * settings.ai_output_usd_per_million) / 1_000_000, 8) if result.ai_usage else 0.0
            run.result = payload
            if run.tool in {"invoice-maker", "email-writer", "rewrite-proofread-translate", "meeting-notes", "report-writer"}:
                run.request = {}
            run.status = "done"
            run.progress = 100
            run.duration_ms = round((time.monotonic() - began) * 1000)
            db.commit()
        except Exception as exc:
            _fail(db, run, str(exc), began)


def _fail(db, run: Run, message: str, began: float) -> None:
    if run.tool in {"invoice-maker", "email-writer", "rewrite-proofread-translate", "meeting-notes", "report-writer"}:
        run.request = {}
    run.status = "failed"
    run.progress = 100
    run.error = message[:500]
    run.duration_ms = round((time.monotonic() - began) * 1000)
    if run.user_id and run.credits_charged:
        db.add(CreditLedger(id=str(uuid4()), user_id=run.user_id, delta=run.credits_charged,
                            reason="failed_run_refund", run_id=run.id))
    db.commit()


def rq_execute_run(run_id: str) -> None:
    from . import create_app
    app = create_app()
    with app.app_context():
        execute_run(run_id, app.extensions["db_sessions"], app.extensions["settings"])
