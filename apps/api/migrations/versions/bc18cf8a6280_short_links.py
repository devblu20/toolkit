"""Persist QR tool redirects."""

from alembic import op
import sqlalchemy as sa

revision = "bc18cf8a6280"
down_revision = "e17f2c1048a2"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "short_links",
        sa.Column("code", sa.String(12), primary_key=True),
        sa.Column("destination", sa.String(2048), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("short_links")
