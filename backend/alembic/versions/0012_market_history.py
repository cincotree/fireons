from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0012'
down_revision: Union[str, Sequence[str], None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'market_history',
        sa.Column('year', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('sensex_close', sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column('ppf_rate_pct', sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column('inflation_pct', sa.Numeric(precision=5, scale=2), nullable=False),
        sa.PrimaryKeyConstraint('year'),
    )


def downgrade() -> None:
    op.drop_table('market_history')
