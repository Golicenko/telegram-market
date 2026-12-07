"""Durable, source-preserving payment/history for approved local game utilities."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = "0059_game_services"
down_revision = "0058_withdrawal_methods_vip"
branch_labels = None
depends_on = None


def upgrade():
    settings = op.create_table("game_service_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("default_price_af", sa.Numeric(18, 2), nullable=False, server_default="10"),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.CheckConstraint("id = 1 AND default_price_af > 0 AND version > 0", name="ck_game_service_settings"))
    op.bulk_insert(settings, [{"id": 1, "enabled": True, "default_price_af": 10, "version": 1}])
    definitions = op.create_table("game_service_definitions",
        sa.Column("code", sa.String(64), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("price_override_af", sa.Numeric(18, 2)),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.CheckConstraint("(price_override_af IS NULL OR price_override_af > 0) AND version > 0", name="ck_game_service_definition"))
    op.bulk_insert(definitions, [{"code": code, "enabled": True, "price_override_af": None, "version": 1}
                                 for code in ("garage_inspect", "garage_compare")])
    op.create_table("game_service_operations",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("request_id", UUID(as_uuid=True), nullable=False),
        sa.Column("service_code", sa.String(64), sa.ForeignKey("game_service_definitions.code", ondelete="RESTRICT"), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("parameters", JSONB(), nullable=False),
        sa.Column("parameter_digest", sa.String(64), nullable=False),
        sa.Column("quote_fingerprint", sa.String(64), nullable=False),
        sa.Column("price_af", sa.Numeric(18, 2), nullable=False),
        sa.Column("admin_free", sa.Boolean(), nullable=False),
        sa.Column("funding_purchased", sa.Numeric(18, 2), nullable=False, server_default="0"),
        sa.Column("funding_earned", sa.Numeric(18, 2), nullable=False, server_default="0"),
        sa.Column("funding_bonus", sa.Numeric(18, 2), nullable=False, server_default="0"),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("stage", sa.String(40), nullable=False),
        sa.Column("result", JSONB()),
        sa.Column("error_code", sa.String(64)),
        sa.Column("error_message", sa.String(300)),
        sa.Column("claim_token", UUID(as_uuid=True)),
        sa.Column("claimed_at", sa.DateTime(timezone=True)),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("reserved_ledger_id", UUID(as_uuid=True), sa.ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), unique=True),
        sa.Column("completed_ledger_id", UUID(as_uuid=True), sa.ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), unique=True),
        sa.Column("released_ledger_id", UUID(as_uuid=True), sa.ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("user_id", "request_id", name="uq_game_service_operation_request"),
        sa.CheckConstraint("status IN ('queued','running','succeeded','failed_released','review_required')", name="ck_game_service_operation_status"),
        sa.CheckConstraint("price_af >= 0 AND funding_purchased >= 0 AND funding_earned >= 0 AND funding_bonus >= 0 AND price_af = funding_purchased + funding_earned + funding_bonus", name="ck_game_service_funding"),
        sa.CheckConstraint("(admin_free AND price_af = 0 AND reserved_ledger_id IS NULL AND completed_ledger_id IS NULL AND released_ledger_id IS NULL) OR (NOT admin_free AND price_af > 0 AND reserved_ledger_id IS NOT NULL)", name="ck_game_service_payment_mode"),
        sa.CheckConstraint("status != 'succeeded' OR admin_free OR completed_ledger_id IS NOT NULL", name="ck_game_service_completed_ledger"),
        sa.CheckConstraint("status != 'failed_released' OR admin_free OR released_ledger_id IS NOT NULL", name="ck_game_service_released_ledger"),
        sa.CheckConstraint("attempts >= 0", name="ck_game_service_attempts"))
    op.create_index("ix_game_service_operations_user_id", "game_service_operations", ["user_id"])
    op.create_index("ix_game_service_operations_status", "game_service_operations", ["status"])
    op.create_index("ix_game_service_user_created", "game_service_operations", ["user_id", "created_at"])
    op.create_index("ix_game_service_worker", "game_service_operations", ["status", "claimed_at"])
    op.create_table("game_service_admin_commands",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("admin_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("request_id", UUID(as_uuid=True), nullable=False),
        sa.Column("parameters", JSONB(), nullable=False),
        sa.Column("result", JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("admin_id", "request_id", name="uq_game_service_admin_request"))


def downgrade():
    if op.get_bind().execute(sa.text("SELECT 1 FROM game_service_operations LIMIT 1")).first() or op.get_bind().execute(sa.text("SELECT 1 FROM game_service_admin_commands LIMIT 1")).first():
        raise RuntimeError("Keep operation/payment history. Roll back application code, not game-service financial tables.")
    op.drop_table("game_service_admin_commands")
    op.drop_table("game_service_operations")
    op.drop_table("game_service_definitions")
    op.drop_table("game_service_settings")
