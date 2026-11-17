"""Store independent invoice and quote counters."""
from alembic import op
import sqlalchemy as sa

revision = "a8362e81dc19"
down_revision = "5c5dc0c129a3"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "document_sequences",
        sa.Column("kind", sa.String(10), primary_key=True),
        sa.Column("last_number", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("document_sequences")
