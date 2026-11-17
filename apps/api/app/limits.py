from __future__ import annotations

from datetime import datetime, time, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .models import CreditLedger, Run, User
from .registry import Manifest


PLAN = {"free": {"utility_runs": 5, "credits": 10, "file_mb": 10},
        "pro": {"utility_runs": 1000, "credits": 1000, "file_mb": 100}}


class LimitError(Exception):
    pass


def plan_for(user: User | None) -> dict:
    return PLAN["pro" if user and user.plan == "pro" else "free"]


def credits_left(db: Session, user: User) -> int:
    month_start = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    used = db.scalar(select(func.coalesce(func.sum(CreditLedger.delta), 0)).where(
        CreditLedger.user_id == user.id, CreditLedger.created_at >= month_start)) or 0
    return max(0, plan_for(user)["credits"] + used)


def check_run(db: Session, manifest: Manifest, user: User | None, anon_id: str, ip_id: str,
              *, usage_limits_enabled: bool, guest_testing: bool = False, local: bool = False) -> None:
    uses_ai = manifest.type == "ai" and not local
    if uses_ai and not user and not manifest.free and not guest_testing:
        raise LimitError("Sign in before running this AI tool")
    if not usage_limits_enabled:
        return
    today = datetime.combine(datetime.now(timezone.utc).date(), time(), timezone.utc)
    if uses_ai:
        if user and credits_left(db, user) < manifest.credits:
            raise LimitError("Not enough AI credits")
        if not user:
            count = db.scalar(select(func.count()).select_from(Run).where(
                or_(Run.anon_id == anon_id, Run.ip_hash == ip_id), Run.tool == manifest.slug, Run.started_at >= today)) or 0
            if count >= 2:
                raise LimitError("Anonymous preview limit reached today")
    else:
        owner_condition = Run.user_id == user.id if user else or_(Run.anon_id == anon_id, Run.ip_hash == ip_id)
        count = db.scalar(select(func.count()).select_from(Run).where(
            owner_condition, Run.started_at >= today, Run.status != "failed")) or 0
        limit = plan_for(user)["utility_runs"] if user else 2
        if count >= limit:
            raise LimitError("Daily utility limit reached")
