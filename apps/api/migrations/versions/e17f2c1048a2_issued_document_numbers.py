"""Track issued document numbers, including numbers already recorded in run history."""

from alembic import op
import sqlalchemy as sa

revision = "e17f2c1048a2"
down_revision = "a8362e81dc19"
branch_labels = None
depends_on = None


def upgrade():
    numbers = op.create_table(
        "issued_document_numbers", sa.Column("number", sa.String(40), primary_key=True),
    )
    runs = sa.table("runs", sa.column("tool", sa.String), sa.column("result", sa.JSON),
                    sa.column("request", sa.JSON))
    if op.get_context().as_sql:
        return
    connection = op.get_bind()
    used = set()
    for result, request in connection.execute(sa.select(runs.c.result, runs.c.request).where(runs.c.tool == "invoice-maker")):
        number = (result or {}).get("number") or ((request or {}).get("inputs") or {}).get("document_number")
        if isinstance(number, str) and 0 < len(number) <= 40:
            used.add(number)
    if used:
        connection.execute(numbers.insert(), [{"number": number} for number in sorted(used)])


def downgrade():
    op.drop_table("issued_document_numbers")
