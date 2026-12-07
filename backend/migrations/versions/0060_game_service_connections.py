"""Private short-lived CPM1 connections and non-replayable remote jobs."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "0060_game_service_connections"
down_revision = "0059_game_services"
branch_labels = None
depends_on = None

NETWORK_CODES = (
    "account_change_email",
    "account_change_password",
    "account_change_id",
    "account_fix",
    "account_refresh",
    "economy_money",
    "economy_coins",
    "economy_rank",
    "unlock_w16",
    "unlock_horns",
    "unlock_fuel",
    "unlock_damage",
    "unlock_animations",
    "unlock_wheels",
    "unlock_houses",
    "unlock_levels",
    "unlock_male_clothes",
    "unlock_female_clothes",
    "unlock_all",
    "garage_cloud_inspect",
    "garage_cloud_export",
)


def upgrade():
    op.create_table(
        "game_service_connections",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("request_id", UUID(as_uuid=True), nullable=False),
        sa.Column("state", sa.String(24), nullable=False),
        sa.Column("auth_digest", sa.String(64), nullable=False),
        sa.Column("label", sa.String(160)),
        sa.Column("account_key", sa.String(64)),
        sa.Column("secret_key_id", sa.String(64)),
        sa.Column("secret_ciphertext", sa.LargeBinary()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "user_id", "request_id", name="uq_game_service_connection_request"
        ),
        sa.CheckConstraint(
            "state IN ('connecting','active','failed','revoked','expired')",
            name="ck_game_service_connection_state",
        ),
    )
    op.create_index(
        "ix_game_service_connections_user_id", "game_service_connections", ["user_id"]
    )
    op.create_index(
        "ix_game_service_connections_account_key",
        "game_service_connections",
        ["account_key"],
    )
    op.add_column(
        "game_service_operations", sa.Column("connection_id", UUID(as_uuid=True))
    )
    op.create_foreign_key(
        "fk_game_service_operation_connection",
        "game_service_operations",
        "game_service_connections",
        ["connection_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.add_column(
        "game_service_operations", sa.Column("provider_account_key", sa.String(64))
    )
    op.create_index(
        "ix_game_service_operations_provider_account_key",
        "game_service_operations",
        ["provider_account_key"],
    )
    op.add_column(
        "game_service_operations",
        sa.Column(
            "provider_write_started",
            sa.Boolean(),
            nullable=False,
            server_default="false",
        ),
    )
    op.add_column("game_service_operations", sa.Column("private_key_id", sa.String(64)))
    op.add_column(
        "game_service_operations", sa.Column("private_ciphertext", sa.LargeBinary())
    )
    for code in NETWORK_CODES:
        op.execute(
            sa.text(
                "INSERT INTO game_service_definitions(code,enabled,price_override_af,version) VALUES(:code,true,NULL,1) ON CONFLICT(code) DO NOTHING"
            ).bindparams(code=code)
        )


def downgrade():
    if (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT 1 FROM game_service_operations WHERE connection_id IS NOT NULL LIMIT 1"
            )
        )
        .first()
    ):
        raise RuntimeError(
            "Keep remote operation history and holds; roll back the application, not these tables."
        )
    for code in NETWORK_CODES:
        op.execute(
            sa.text("DELETE FROM game_service_definitions WHERE code=:code").bindparams(
                code=code
            )
        )
    op.drop_column("game_service_operations", "private_ciphertext")
    op.drop_column("game_service_operations", "private_key_id")
    op.drop_column("game_service_operations", "provider_write_started")
    op.drop_index(
        "ix_game_service_operations_provider_account_key", "game_service_operations"
    )
    op.drop_column("game_service_operations", "provider_account_key")
    op.drop_constraint(
        "fk_game_service_operation_connection",
        "game_service_operations",
        type_="foreignkey",
    )
    op.drop_column("game_service_operations", "connection_id")
    op.drop_table("game_service_connections")
