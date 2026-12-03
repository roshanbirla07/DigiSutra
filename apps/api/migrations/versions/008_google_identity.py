"""Separate Google identities from public user IDs and support full emails."""
from alembic import op
import sqlalchemy as sa


revision = "008_google_identity"
down_revision = "007_seller_payout_destination"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("user", sa.Column("google_sub", sa.String(255), nullable=True))
    op.create_unique_constraint("uq_user_google_sub", "user", ["google_sub"])
    op.alter_column("user", "email", existing_type=sa.String(50), type_=sa.String(254))
    # Preserve legacy public UUIDs and any tokens/references that use them.
    op.execute(sa.text('UPDATE "user" SET google_sub = substr(uuid, 9) '
                       "WHERE uuid LIKE 'google::%'"))


def downgrade():
    # Refuse to truncate addresses written after the upgrade.
    op.execute(sa.text("DO $$ BEGIN IF EXISTS (SELECT 1 FROM \"user\" "
                       "WHERE length(email) > 50) THEN RAISE EXCEPTION "
                       "'Cannot downgrade: user emails exceed 50 characters'; END IF; END $$"))
    op.alter_column("user", "email", existing_type=sa.String(254), type_=sa.String(50))
    op.drop_constraint("uq_user_google_sub", "user", type_="unique")
    op.drop_column("user", "google_sub")
