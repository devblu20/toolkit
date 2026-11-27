"""Encrypted, capped staging file storage in the application database."""
from alembic import op
import sqlalchemy as sa

revision = "f27112026db1"
down_revision = "bc18cf8a6280"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("file_blobs",
        sa.Column("storage_key", sa.String(200), primary_key=True),
        sa.Column("ciphertext", sa.LargeBinary(), nullable=False),
        sa.Column("encrypted_size", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False))
    op.create_index("ix_file_blobs_expires_at", "file_blobs", ["expires_at"])


def downgrade():
    op.drop_index("ix_file_blobs_expires_at", table_name="file_blobs")
    op.drop_table("file_blobs")
