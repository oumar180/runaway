"""History of versions, geocoder cache and cost of the model calls.

Only adds: existing trips keep their content. Their history starts with the
first change made after this migration.
"""
from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("trips", sa.Column("generator_model", sa.String(100), nullable=True))
    op.create_table(
        "trip_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("trip_id", sa.String(36), sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("kind", sa.String(30), nullable=False),
        sa.Column("label", sa.String(300), nullable=False),
        sa.Column("preferences", sa.JSON(), nullable=False),
        sa.Column("itinerary", sa.JSON(), nullable=False),
        sa.Column("budget_inputs", sa.JSON(), nullable=True),
        sa.UniqueConstraint("trip_id", "revision", name="uq_trip_versions_revision"),
    )
    op.create_index("ix_trip_versions_trip_id", "trip_versions", ["trip_id"])
    op.create_table(
        "place_searches",
        sa.Column("query", sa.String(200), primary_key=True),
        sa.Column("source", sa.String(30), nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("results", sa.JSON(), nullable=False),
    )
    op.create_table(
        "llm_calls",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("model", sa.String(100), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("cost_usd", sa.Float(), nullable=False),
        sa.Column("tokens", sa.Integer(), nullable=True),
        sa.Column("latency_ms", sa.Integer(), nullable=True),
    )
    op.create_index("ix_llm_calls_created_at", "llm_calls", ["created_at"])


def downgrade():
    op.drop_index("ix_llm_calls_created_at", table_name="llm_calls")
    op.drop_table("llm_calls")
    op.drop_table("place_searches")
    op.drop_index("ix_trip_versions_trip_id", table_name="trip_versions")
    op.drop_table("trip_versions")
    with op.batch_alter_table("trips") as batch:
        batch.drop_column("generator_model")
