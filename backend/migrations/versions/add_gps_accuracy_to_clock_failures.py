"""add gps_accuracy_m to clock_failures

Revision ID: c3d9e1a4b7f5
Revises: a7b8c9d0e1f2
Create Date: 2026-12-31

"""
from typing import Sequence, Union
from alembic import op

revision: str = 'c3d9e1a4b7f5'
down_revision: Union[str, None] = 'a7b8c9d0e1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE clock_failures ADD COLUMN IF NOT EXISTS gps_accuracy_m DOUBLE PRECISION")


def downgrade() -> None:
    op.execute("ALTER TABLE clock_failures DROP COLUMN IF EXISTS gps_accuracy_m")
