import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Identity, Index, Integer, LargeBinary, Numeric, String, Text, UniqueConstraint, func, text as sql_text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class GameServiceSettings(Base):
    __tablename__ = "game_service_settings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    default_price_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=10, server_default="10")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    __table_args__ = (CheckConstraint("id = 1 AND default_price_af > 0 AND version > 0", name="ck_game_service_settings"),)


class GameServiceDefinition(Base):
    __tablename__ = "game_service_definitions"
    code: Mapped[str] = mapped_column(String(64), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    price_override_af: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    __table_args__ = (CheckConstraint("(price_override_af IS NULL OR price_override_af > 0) AND version > 0", name="ck_game_service_definition"),)


class GameServiceConnection(Base):
    __tablename__ = "game_service_connections"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="connecting")
    auth_digest: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str | None] = mapped_column(String(160))
    account_key: Mapped[str | None] = mapped_column(String(64), index=True)
    secret_key_id: Mapped[str | None] = mapped_column(String(64))
    secret_ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    __table_args__ = (UniqueConstraint("user_id", "request_id", name="uq_game_service_connection_request"),
                     CheckConstraint("state IN ('connecting','active','failed','revoked','expired')", name="ck_game_service_connection_state"))


class GameServiceOperation(Base):
    __tablename__ = "game_service_operations"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    service_code: Mapped[str] = mapped_column(ForeignKey("game_service_definitions.code", ondelete="RESTRICT"), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    parameters: Mapped[dict] = mapped_column(JSONB, nullable=False)
    parameter_digest: Mapped[str] = mapped_column(String(64), nullable=False)
    connection_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("game_service_connections.id", ondelete="RESTRICT"))
    provider_account_key: Mapped[str | None] = mapped_column(String(64), index=True)
    provider_write_started: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    private_key_id: Mapped[str | None] = mapped_column(String(64))
    private_ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary)
    quote_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    price_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    admin_free: Mapped[bool] = mapped_column(Boolean, nullable=False)
    funding_purchased: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0, server_default="0")
    funding_earned: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0, server_default="0")
    funding_bonus: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0, server_default="0")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="queued", index=True)
    stage: Mapped[str] = mapped_column(String(40), nullable=False, default="queued")
    result: Mapped[dict | None] = mapped_column(JSONB)
    error_code: Mapped[str | None] = mapped_column(String(64))
    error_message: Mapped[str | None] = mapped_column(String(300))
    claim_token: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    reserved_ledger_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), unique=True)
    completed_ledger_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), unique=True)
    released_ledger_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_game_service_operation_request"),
        CheckConstraint("status IN ('queued','running','succeeded','failed_released','review_required')", name="ck_game_service_operation_status"),
        CheckConstraint("price_af >= 0 AND funding_purchased >= 0 AND funding_earned >= 0 AND funding_bonus >= 0 AND price_af = funding_purchased + funding_earned + funding_bonus", name="ck_game_service_funding"),
        CheckConstraint("(admin_free AND price_af = 0 AND reserved_ledger_id IS NULL AND completed_ledger_id IS NULL AND released_ledger_id IS NULL) OR (NOT admin_free AND price_af > 0 AND reserved_ledger_id IS NOT NULL)", name="ck_game_service_payment_mode"),
        CheckConstraint("status != 'succeeded' OR admin_free OR completed_ledger_id IS NOT NULL", name="ck_game_service_completed_ledger"),
        CheckConstraint("status != 'failed_released' OR admin_free OR released_ledger_id IS NOT NULL", name="ck_game_service_released_ledger"),
        CheckConstraint("attempts >= 0", name="ck_game_service_attempts"),
        Index("ix_game_service_user_created", "user_id", "created_at"),
        Index("ix_game_service_worker", "status", "claimed_at"),
    )


class GameServiceAdminCommand(Base):
    __tablename__ = "game_service_admin_commands"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    parameters: Mapped[dict] = mapped_column(JSONB, nullable=False)
    result: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    __table_args__ = (UniqueConstraint("admin_id", "request_id", name="uq_game_service_admin_request"),)


class SellerVipPlan(Base):
    __tablename__ = "seller_vip_plans"
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False)
    price_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    pins_72h: Mapped[int] = mapped_column(Integer, nullable=False)
    pins_24h: Mapped[int] = mapped_column(Integer, nullable=False)
    car_limit: Mapped[int] = mapped_column(Integer, nullable=False)
    account_limit: Mapped[int] = mapped_column(Integer, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    __table_args__ = (CheckConstraint("duration_days > 0 AND price_af > 0 AND pins_72h >= 0 AND pins_24h >= 0 AND car_limit > 0 AND account_limit >= 0", name="ck_seller_vip_plan_values"),)


class SellerVipSubscription(Base):
    __tablename__ = "seller_vip_subscriptions"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    plan_code: Mapped[str] = mapped_column(ForeignKey("seller_vip_plans.code", ondelete="RESTRICT"), nullable=False)
    quote_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, default="", server_default="")
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active")
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    price_paid: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    purchased_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    earned_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    bonus_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    transaction_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), unique=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    pins_72h_total: Mapped[int] = mapped_column(Integer, nullable=False)
    pins_72h_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    pins_24h_total: Mapped[int] = mapped_column(Integer, nullable=False)
    pins_24h_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    car_limit: Mapped[int] = mapped_column(Integer, nullable=False)
    account_limit: Mapped[int] = mapped_column(Integer, nullable=False)
    warning_notification_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("notifications.id", ondelete="RESTRICT"))
    expiry_notification_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("notifications.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_seller_vip_purchase_request"),
        CheckConstraint("status IN ('active','expired','disabled') AND source IN ('purchase','admin')", name="ck_seller_vip_subscription_status"),
        CheckConstraint("expires_at > starts_at AND price_paid >= 0 AND purchased_af >= 0 AND earned_af >= 0 AND bonus_af >= 0 AND price_paid = purchased_af + earned_af + bonus_af", name="ck_seller_vip_subscription_funding"),
        CheckConstraint("pins_72h_remaining BETWEEN 0 AND pins_72h_total AND pins_24h_remaining BETWEEN 0 AND pins_24h_total AND car_limit > 0 AND account_limit >= 0", name="ck_seller_vip_subscription_allowance"),
        Index("uq_seller_vip_active_user", "user_id", unique=True, postgresql_where=sql_text("status = 'active'"), sqlite_where=sql_text("status = 'active'")),
    )


class SellerVipPinUsage(Base):
    __tablename__ = "seller_vip_pin_usages"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    subscription_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("seller_vip_subscriptions.id", ondelete="RESTRICT"), nullable=False, index=True)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), nullable=False)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    duration_hours: Mapped[int] = mapped_column(Integer, nullable=False)
    pinned_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_seller_vip_pin_request"),
        CheckConstraint("duration_hours IN (24,72)", name="ck_seller_vip_pin_hours"),
    )


class SellerVipAdminCommand(Base):
    __tablename__ = "seller_vip_admin_commands"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    parameters: Mapped[dict] = mapped_column(JSONB, nullable=False)
    subscription_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("seller_vip_subscriptions.id", ondelete="RESTRICT"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    __table_args__ = (UniqueConstraint("admin_id", "request_id", name="uq_seller_vip_admin_request"),)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AnalyticsState(Base):
    __tablename__ = "analytics_state"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    retained_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class AnalyticsEvent(Base):
    """Authenticated, non-financial UI observations, without free-text payloads."""
    __tablename__ = "analytics_events"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    event_name: Mapped[str] = mapped_column(String(40), nullable=False)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    dedup_key: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    platform: Mapped[str] = mapped_column(String(16), nullable=False)
    source: Mapped[str] = mapped_column(String(24), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(24))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    __table_args__ = (
        UniqueConstraint("user_id", "dedup_key", name="uq_analytics_event_dedup"),
        Index("ix_analytics_user_time", "user_id", "created_at"),
        Index("ix_analytics_name_time", "event_name", "created_at"),
        Index("ix_analytics_time", "created_at"),
    )


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    telegram_id: Mapped[int] = mapped_column(BigInteger, unique=True, nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="user")
    first_name: Mapped[str] = mapped_column(String(128), nullable=False)
    last_name: Mapped[str | None] = mapped_column(String(128))
    username: Mapped[str | None] = mapped_column(String(64))
    photo_url: Mapped[str | None] = mapped_column(Text)
    mini_app_last_active_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    viewing_conversation_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    chat_presence_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    bot_started: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    referral_code: Mapped[str | None] = mapped_column(String(8), unique=True)
    pending_referral_code: Mapped[str | None] = mapped_column(String(8))
    referral_candidate_at_registration: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    referral_registration_processed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    is_blocked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    publication_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    __table_args__ = (CheckConstraint("role IN ('user','admin')", name="ck_users_role"),)


class Referral(Base):
    __tablename__ = "referrals"
    referred_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True)
    referrer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    slot: Mapped[int] = mapped_column(Integer, nullable=False)
    qualified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (
        UniqueConstraint("referrer_id", "slot", name="uq_referral_slot"),
        CheckConstraint("slot BETWEEN 1 AND 20", name="ck_referral_slot"),
        CheckConstraint("referrer_id != referred_user_id", name="ck_referral_not_self"),
    )


class ReferralReward(Base):
    __tablename__ = "referral_rewards"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    milestone: Mapped[int | None] = mapped_column(Integer)
    payment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("star_payments.id", ondelete="RESTRICT"), unique=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    transaction_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (
        UniqueConstraint("user_id", "milestone", name="uq_referral_milestone"),
        CheckConstraint("(milestone IS NOT NULL AND milestone IN (3,10,20) AND payment_id IS NULL) OR (milestone IS NULL AND payment_id IS NOT NULL)", name="ck_referral_reward_source"),
        CheckConstraint("amount > 0", name="ck_referral_reward_positive"),
    )


class ReferralShare(Base):
    __tablename__ = "referral_shares"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True)
    prepared_message_id: Mapped[str | None] = mapped_column(String(255))
    content_hash: Mapped[str | None] = mapped_column(String(64))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class Listing(Base, TimestampMixin):
    __tablename__ = "listings"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    seller_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    client_request_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    listing_type: Mapped[str] = mapped_column(String(16), nullable=False)
    product_kind: Mapped[str] = mapped_column(String(16), nullable=False, default="car", server_default="car", index=True)
    video_asset_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("account_videos.id", ondelete="RESTRICT"))
    game_version: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active", index=True)
    brand: Mapped[str] = mapped_column(Text, nullable=False)
    model: Mapped[str] = mapped_column(Text, nullable=False)
    power_hp: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    max_speed_kph: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    price_af_coins: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    delivery_time_estimate: Mapped[str] = mapped_column(String(24), nullable=False, default="up_to_1h")
    views_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    content_revision: Mapped[int | None] = mapped_column(BigInteger, index=True)
    pinned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    pinned_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    reserved_by_deal_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    sold_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint("listing_type IN ('regular','unique')", name="ck_listings_type"),
        CheckConstraint("game_version IN ('car_parking_1','car_parking_2')", name="ck_listings_game_version"),
        CheckConstraint("status IN ('active','paused','reserved','sold','deleted')", name="ck_listings_status"),
        CheckConstraint("price_af_coins >= 1", name="ck_listings_min_price"),
        CheckConstraint("(product_kind = 'car' AND power_hp IS NOT NULL AND max_speed_kph IS NOT NULL AND power_hp > 0 AND max_speed_kph > 0) OR (product_kind = 'account' AND listing_type = 'regular' AND power_hp IS NULL AND max_speed_kph IS NULL)", name="ck_listings_positive_stats"),
        CheckConstraint("product_kind IN ('car','account')", name="ck_listings_product_kind"),
        CheckConstraint(
            "delivery_time_estimate IN ('up_to_15m','up_to_30m','up_to_1h','up_to_3h','up_to_6h','up_to_12h','up_to_24h')",
            name="ck_listings_delivery_time",
        ),
        CheckConstraint("views_count >= 0", name="ck_listings_views_nonnegative"),
        UniqueConstraint("seller_id", "client_request_id", name="uq_listing_seller_client_request"),
        Index("ix_listings_type_status_created", "listing_type", "status", "created_at"),
    )


class AccountVideo(Base):
    __tablename__ = "account_videos"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    object_key: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    content_type: Mapped[str] = mapped_column(String(64), nullable=False)
    size_bytes: Mapped[int | None] = mapped_column(BigInteger)
    ready: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    processing_status: Mapped[str | None] = mapped_column(String(24), index=True)
    processing_meta: Mapped[dict | None] = mapped_column(JSONB)
    processed_key: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AccountSecret(Base):
    __tablename__ = "account_secrets"
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), primary_key=True)
    key_id: Mapped[str] = mapped_column(String(64), nullable=False)
    ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AccountGrant(Base):
    __tablename__ = "account_grants"
    deal_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("deals.id", ondelete="RESTRICT"), primary_key=True)
    key_id: Mapped[str] = mapped_column(String(64), nullable=False)
    ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    first_opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    open_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AccountPin(Base):
    __tablename__ = "account_pins"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    invoice_url: Mapped[str | None] = mapped_column(Text)
    checkout_query_id: Mapped[str | None] = mapped_column(String(255))
    checkout_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    payment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("star_payments.id", ondelete="RESTRICT"), unique=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending", server_default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (UniqueConstraint("user_id", "request_id", name="uq_account_pin_request"),)


class ListingImage(Base):
    __tablename__ = "listing_images"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (UniqueConstraint("listing_id", "position", name="uq_listing_image_position"),)


class ListingView(Base):
    __tablename__ = "listing_views"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    viewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), index=True)
    __table_args__ = (UniqueConstraint("listing_id", "user_id", name="uq_listing_view_listing_user"),)


class ListingLike(Base):
    __tablename__ = "listing_likes"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    __table_args__ = (UniqueConstraint("listing_id", "user_id", name="uq_listing_like_listing_user"),)


class ContentSeenState(Base, TimestampMixin):
    __tablename__ = "content_seen_states"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    section: Mapped[str] = mapped_column(String(24), nullable=False)
    last_seen_revision: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    __table_args__ = (
        CheckConstraint("section IN ('training','unique')", name="ck_content_seen_section"),
        CheckConstraint("last_seen_revision >= 0", name="ck_content_seen_revision"),
        UniqueConstraint("user_id", "section", name="uq_content_seen_user_section"),
    )


class UploadedImage(Base):
    """A normalized image kept in PostgreSQL so Railway restarts cannot lose it."""

    __tablename__ = "uploaded_images"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    support_private: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    content_type: Mapped[str] = mapped_column(String(64), nullable=False)
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    original_filename: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (CheckConstraint("size_bytes > 0", name="ck_uploaded_images_size_positive"),)


class AccountListing(Base, TimestampMixin):
    __tablename__ = "account_listings"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    seller_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active", index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    level: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cars_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    game_currency: Mapped[str] = mapped_column(String(160), nullable=False)
    extra_currency: Mapped[str | None] = mapped_column(String(160))
    game_assets: Mapped[str | None] = mapped_column(Text)
    email_binding: Mapped[str] = mapped_column(String(32), nullable=False)
    auto_delivery: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    price_af_coins: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    image_url: Mapped[str | None] = mapped_column(Text)
    __table_args__ = (
        CheckConstraint("status IN ('active','paused','deleted')", name="ck_account_listings_status"),
        CheckConstraint("price_af_coins >= 100", name="ck_account_listings_min_price"),
        CheckConstraint("cars_count >= 0", name="ck_account_listings_cars_count"),
        CheckConstraint("level >= 0", name="ck_account_listings_level"),
    )


class TrainingProduct(Base, TimestampMixin):
    __tablename__ = "training_products"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    client_request_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(Text, nullable=False)
    short_description: Mapped[str] = mapped_column(Text, nullable=False)
    full_description: Mapped[str] = mapped_column(Text, nullable=False)
    cover_url: Mapped[str] = mapped_column(Text, nullable=False)
    promo_video_url: Mapped[str | None] = mapped_column(Text)
    product_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    price_af_coins: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    availability: Mapped[str] = mapped_column(String(24), nullable=False, default="available")
    published: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    pinned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    views_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    content_revision: Mapped[int | None] = mapped_column(BigInteger, index=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    __table_args__ = (
        CheckConstraint("product_type IN ('personal','automatic')", name="ck_training_products_type"),
        CheckConstraint("availability IN ('available','unavailable','coming_soon')", name="ck_training_products_availability"),
        CheckConstraint("price_af_coins >= 0", name="ck_training_products_price"),
        CheckConstraint("views_count >= 0", name="ck_training_products_views_nonnegative"),
        UniqueConstraint("admin_id", "client_request_id", name="uq_training_product_admin_request"),
        Index("ix_training_products_public_order", "published", "pinned", "created_at"),
    )


class TrainingView(Base):
    __tablename__ = "training_views"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("training_products.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    viewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), index=True)
    __table_args__ = (UniqueConstraint("product_id", "user_id", name="uq_training_view_product_user"),)


class TrainingMaterial(Base, TimestampMixin):
    __tablename__ = "training_materials"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("training_products.id", ondelete="RESTRICT"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    material_type: Mapped[str] = mapped_column(String(24), nullable=False)
    delivery_reference: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str | None] = mapped_column(String(160))
    file_size: Mapped[int | None] = mapped_column(BigInteger)
    metadata_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    __table_args__ = (
        CheckConstraint("material_type IN ('text','link','photo','video','document')", name="ck_training_materials_type"),
        CheckConstraint("position >= 0", name="ck_training_materials_position"),
        CheckConstraint("file_size IS NULL OR file_size >= 0", name="ck_training_materials_file_size"),
        Index("ix_training_materials_product_order", "product_id", "is_active", "position"),
    )


class TrainingInboxUpload(Base, TimestampMixin):
    """Telegram-hosted training file sent to the bot by an administrator."""

    __tablename__ = "training_inbox_uploads"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    telegram_update_id: Mapped[int] = mapped_column(BigInteger, nullable=False, unique=True)
    telegram_file_id: Mapped[str] = mapped_column(Text, nullable=False)
    telegram_file_unique_id: Mapped[str | None] = mapped_column(Text, index=True)
    file_name: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(160), nullable=False)
    file_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer)
    material_type: Mapped[str] = mapped_column(String(24), nullable=False)
    metadata_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="available", index=True)
    material_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("training_materials.id", ondelete="SET NULL"), index=True)
    __table_args__ = (
        CheckConstraint("material_type IN ('video','document')", name="ck_training_inbox_type"),
        CheckConstraint("status IN ('available','attached')", name="ck_training_inbox_status"),
        CheckConstraint("file_size > 0 AND file_size <= 2147483648", name="ck_training_inbox_size"),
        CheckConstraint("duration_seconds IS NULL OR duration_seconds >= 0", name="ck_training_inbox_duration"),
        Index("ix_training_inbox_admin_status_created", "admin_id", "status", "created_at"),
    )


class TrainingPurchase(Base, TimestampMixin):
    __tablename__ = "training_purchases"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("training_products.id", ondelete="RESTRICT"), nullable=False, index=True)
    buyer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    seller_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    buyer_telegram_id: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)
    buyer_display_name: Mapped[str] = mapped_column(String(256), nullable=False)
    buyer_username: Mapped[str | None] = mapped_column(String(64))
    telegram_payment_charge_id: Mapped[str | None] = mapped_column(String(255), unique=True, index=True)
    payment_status: Mapped[str] = mapped_column(String(16), nullable=False, default="paid", index=True)
    admin_notification_status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending", index=True)
    admin_notification_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    admin_notification_error: Mapped[str | None] = mapped_column(Text)
    admin_notification_last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    admin_notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    product_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    title_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    cover_url_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    price_af_coins: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    seller_payout: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    platform_commission: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    delivery_status: Mapped[str] = mapped_column(String(24), nullable=False, default="not_applicable", index=True)
    purchased_frozen_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    earned_frozen_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    bonus_frozen_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0, server_default="0")
    delivery_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_delivery_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivery_lock_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        UniqueConstraint("product_id", "buyer_id", name="uq_training_purchase_product_buyer"),
        CheckConstraint("product_type IN ('personal','automatic')", name="ck_training_purchases_type"),
        CheckConstraint("payment_status = 'paid'", name="ck_training_purchases_payment_status"),
        CheckConstraint("admin_notification_status IN ('pending','sending','sent','failed','not_required')", name="ck_training_purchases_admin_notification_status"),
        CheckConstraint("admin_notification_attempts >= 0", name="ck_training_purchases_admin_notification_attempts"),
        CheckConstraint("status IN ('awaiting_start','in_progress','completed')", name="ck_training_purchases_status"),
        CheckConstraint("delivery_status IN ('not_applicable','pending','sending','delivered','failed')", name="ck_training_purchases_delivery_status"),
        CheckConstraint("price_af_coins >= 0 AND seller_payout >= 0 AND platform_commission >= 0", name="ck_training_purchases_amounts"),
        CheckConstraint("purchased_frozen_amount >= 0 AND earned_frozen_amount >= 0", name="ck_training_purchases_frozen"),
        CheckConstraint("bonus_frozen_amount >= 0", name="ck_training_purchases_bonus_nonnegative"),
        CheckConstraint("delivery_attempts >= 0", name="ck_training_purchases_delivery_attempts"),
        Index("ix_training_purchases_buyer_created", "buyer_id", "created_at"),
        Index("ix_training_purchases_product_status", "product_id", "status"),
    )


class TrainingMaterialDelivery(Base, TimestampMixin):
    """Persistent idempotency record for one purchased material delivery."""

    __tablename__ = "training_material_deliveries"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    purchase_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("training_purchases.id", ondelete="CASCADE"), nullable=False, index=True)
    material_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("training_materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending", index=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_error: Mapped[str | None] = mapped_column(Text)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        UniqueConstraint("purchase_id", "material_id", name="uq_training_material_delivery_pair"),
        CheckConstraint("status IN ('pending','sending','delivered','failed')", name="ck_training_material_delivery_status"),
        CheckConstraint("attempts >= 0", name="ck_training_material_delivery_attempts"),
    )


class Favorite(Base):
    __tablename__ = "favorites"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (UniqueConstraint("user_id", "listing_id", name="uq_favorite_user_listing"),)


class CartItem(Base):
    __tablename__ = "cart_items"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (UniqueConstraint("user_id", "listing_id", name="uq_cart_user_listing"),)


class Deal(Base, TimestampMixin):
    __tablename__ = "deals"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), nullable=False)
    product_kind: Mapped[str] = mapped_column(String(16), nullable=False, default="car", server_default="car")
    conversation_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("conversations.id", ondelete="SET NULL"), index=True)
    buyer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    seller_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending_payment", index=True)
    price_af_coins: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    frozen_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    purchased_frozen_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    earned_frozen_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    bonus_frozen_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0, server_default="0")
    seller_payout: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    platform_commission: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    buyer_game_id: Mapped[str | None] = mapped_column(String(128))
    buyer_server: Mapped[str | None] = mapped_column(String(128))
    preferred_delivery_time: Mapped[str | None] = mapped_column(String(64))
    delivery_timezone: Mapped[str | None] = mapped_column(String(64))
    delivery_details_submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_response_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    seller_delivery_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    cancellation_reason: Mapped[str | None] = mapped_column(String(48))
    seller_responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_reminder_stage: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    seller_timeout_processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_timeout_notification_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="not_required", server_default="not_required", index=True
    )
    seller_timeout_notification_claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_timeout_notification_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_timeout_notification_next_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    seller_timeout_notification_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    seller_timeout_notification_error: Mapped[str | None] = mapped_column(Text)
    seller_purchase_notification_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending", server_default="pending", index=True
    )
    seller_purchase_notification_claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_purchase_notification_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_purchase_notification_next_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    seller_purchase_notification_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    seller_purchase_notification_error: Mapped[str | None] = mapped_column(Text)
    buyer_transfer_reminder_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="not_scheduled", server_default="not_scheduled", index=True
    )
    buyer_transfer_reminder_scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    buyer_transfer_reminder_claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    buyer_transfer_reminder_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    buyer_transfer_reminder_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    buyer_transfer_reminder_error: Mapped[str | None] = mapped_column(Text)
    buyer_reminder_round: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    needs_admin_review_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    transfer_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    buyer_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint("status IN ('pending_payment','paid','seller_contacted','transfer_in_progress','buyer_confirmed','completed','disputed','cancelled')", name="ck_deals_status"),
        CheckConstraint("bonus_frozen_amount >= 0", name="ck_deals_bonus_nonnegative"),
        CheckConstraint(
            "seller_purchase_notification_status IN ('pending','sending','sent','failed','outbox')",
            name="ck_deals_seller_purchase_notification_status",
        ),
        CheckConstraint(
            "buyer_transfer_reminder_status IN ('not_scheduled','pending','sending','sent','skipped','failed')",
            name="ck_deals_buyer_transfer_reminder_status",
        ),
        CheckConstraint(
            "buyer_transfer_reminder_attempts >= 0",
            name="ck_deals_buyer_transfer_reminder_attempts",
        ),
        CheckConstraint(
            "seller_timeout_notification_status IN ('not_required','pending','sending','sent','failed')",
            name="ck_deals_seller_timeout_notification_status",
        ),
        CheckConstraint(
            "seller_timeout_notification_attempts >= 0 AND seller_purchase_notification_attempts >= 0",
            name="ck_deals_notification_attempts_nonnegative",
        ),
        Index(
            "uq_deals_open_listing",
            "listing_id",
            unique=True,
            postgresql_where=sql_text("status NOT IN ('completed','cancelled')"),
        ),
    )


class Conversation(Base, TimestampMixin):
    __tablename__ = "conversations"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), nullable=False, index=True)
    buyer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    seller_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    conversation_type: Mapped[str] = mapped_column(String(16), nullable=False, default="dialog", server_default="dialog", index=True)
    deal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("deals.id", ondelete="SET NULL"), unique=True)
    accepted_price_af_coins: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    buyer_hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seller_hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    response_required_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    inactivity_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    inactivity_status: Mapped[str] = mapped_column(String(24), nullable=False, default="not_required", server_default="not_required")
    inactivity_processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        Index(
            "uq_conversations_dialog_participant_pair",
            sql_text("LEAST(buyer_id, seller_id)"),
            sql_text("GREATEST(buyer_id, seller_id)"),
            unique=True,
            postgresql_where=sql_text("conversation_type = 'dialog'"),
        ),
        Index(
            "uq_conversations_active_negotiation",
            "listing_id",
            "buyer_id",
            "seller_id",
            unique=True,
            postgresql_where=sql_text("conversation_type = 'deal' AND deal_id IS NULL AND archived_at IS NULL"),
        ),
        CheckConstraint("buyer_id <> seller_id", name="ck_conversation_distinct_participants"),
        CheckConstraint("conversation_type IN ('dialog','deal')", name="ck_conversation_type"),
        CheckConstraint("accepted_price_af_coins IS NULL OR accepted_price_af_coins >= 1", name="ck_conversation_accepted_price"),
    )


class PrivateChatImage(Base):
    """Not exposed by public UploadedImage/media routes."""
    __tablename__ = "private_chat_images"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    preview: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (CheckConstraint("width > 0 AND height > 0", name="ck_private_chat_image_dimensions"),)


class ConversationMessage(Base):
    __tablename__ = "conversation_messages"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    deal_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("deals.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    price_offer_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("price_offers.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    sender_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )

    body: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    message_type: Mapped[str] = mapped_column(
        String(24),
        nullable=False,
        default="text",
    )

    is_read: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=sql_text("false"),
        index=True,
    )

    read_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    client_message_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    account_card_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("account_grants.deal_id", ondelete="RESTRICT"))
    media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("private_chat_images.id", ondelete="RESTRICT"), unique=True)
    media_width: Mapped[int | None] = mapped_column(Integer)
    media_height: Mapped[int | None] = mapped_column(Integer)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        index=True,
    )

    __table_args__ = (
        CheckConstraint(
            "message_type IN ('text','system','offer','photo')",
            name="ck_conversation_message_type",
        ),
        UniqueConstraint("conversation_id", "sender_id", "client_message_id", name="uq_conversation_message_client_id"),
        Index("ix_messages_chat_cursor", "conversation_id", "created_at", "id"),
        Index("ix_messages_photo_rate", "conversation_id", "sender_id", "created_at", postgresql_where=sql_text("message_type = 'photo'")),
        CheckConstraint("(message_type = 'photo' AND media_id IS NOT NULL AND media_width IS NOT NULL AND media_height IS NOT NULL AND media_width > 0 AND media_height > 0) OR (message_type != 'photo' AND media_id IS NULL)", name="ck_message_photo"),
    )

class PriceOffer(Base, TimestampMixin):
    __tablename__ = "price_offers"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), nullable=False, index=True)
    offered_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    amount_af_coins: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending", index=True)
    parent_offer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("price_offers.id", ondelete="SET NULL"))
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint("amount_af_coins >= 1", name="ck_price_offers_min_price"),
        CheckConstraint("status IN ('pending','accepted','rejected','countered','expired','cancelled')", name="ck_price_offers_status"),
    )


class DealEvent(Base):
    __tablename__ = "deal_events"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("deals.id", ondelete="RESTRICT"), nullable=False, index=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    from_status: Mapped[str | None] = mapped_column(String(32))
    to_status: Mapped[str | None] = mapped_column(String(32))
    request_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    details: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    __table_args__ = (UniqueConstraint("deal_id", "request_id", name="uq_deal_event_request"),)


class DealMessage(Base):
    __tablename__ = "deal_messages"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    deal_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("deals.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class Wallet(Base):
    __tablename__ = "wallets"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, unique=True)
    purchased_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    earned_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    bonus_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0, server_default="0")
    purchased_frozen_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    earned_frozen_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    bonus_frozen_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0, server_default="0")
    total_earned: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, default=0)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    __table_args__ = (
        CheckConstraint("bonus_balance >= 0 AND bonus_frozen_balance >= 0", name="ck_wallet_bonus_nonnegative"),
        CheckConstraint(
            "purchased_balance >= 0 AND earned_balance >= 0 "
            "AND purchased_frozen_balance >= 0 AND earned_frozen_balance >= 0 "
            "AND total_earned >= 0",
            name="ck_wallet_nonnegative",
        ),
    )

    @property
    def available_balance(self) -> Decimal:
        return Decimal(self.purchased_balance or 0) + Decimal(self.earned_balance or 0) + Decimal(self.bonus_balance or 0)

    @property
    def frozen_balance(self) -> Decimal:
        return Decimal(self.purchased_frozen_balance or 0) + Decimal(self.earned_frozen_balance or 0) + Decimal(self.bonus_frozen_balance or 0)


class WalletTransaction(Base):
    __tablename__ = "wallet_transactions"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    transaction_type: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    available_before: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    available_after: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    frozen_before: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    frozen_after: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    related_deal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("deals.id", ondelete="SET NULL"))
    related_withdrawal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("withdrawal_requests.id", ondelete="SET NULL"))
    related_training_purchase_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("training_purchases.id", ondelete="SET NULL"), index=True)
    external_reference: Mapped[str | None] = mapped_column(String(255), unique=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    balance_breakdown: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    notification_type: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivery_status: Mapped[str] = mapped_column(String(24), nullable=False, default="not_required", server_default="not_required", index=True)
    delivery_claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivery_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivery_error: Mapped[str | None] = mapped_column(String(128))
    delivery_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    delivery_next_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    __table_args__ = (Index("ix_notification_withdrawal_delivery", payload["withdrawal_id"].astext,
        created_at.desc(), id.desc(), postgresql_where=sql_text("notification_type = 'withdrawal_support_reply'")),)


class PublicationRules(Base):
    __tablename__ = "publication_rules"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    free_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    price_stars: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    __table_args__ = (CheckConstraint("id = 1 AND free_limit >= 0 AND price_stars BETWEEN 1 AND 10000", name="ck_publication_rules"),)


class PublicationDraft(Base, TimestampMixin):
    __tablename__ = "publication_drafts"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    payload: Mapped[dict] = mapped_column(JSONB, nullable=False)
    price_stars: Mapped[int] = mapped_column(Integer, nullable=False)
    invoice_url: Mapped[str | None] = mapped_column(Text)
    checkout_query_id: Mapped[str | None] = mapped_column(String(255))
    checkout_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    payment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("star_payments.id", ondelete="RESTRICT"), unique=True)
    listing_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), unique=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="draft", index=True)
    last_error: Mapped[str | None] = mapped_column(String(300))
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_publication_request"),
        CheckConstraint("price_stars > 0", name="ck_publication_price"),
        CheckConstraint("status IN ('draft','paid','published','review','refund_pending','refunded')", name="ck_publication_status"),
    )


class VipExpiry(Base):
    """One durable renewal invitation per stored pin period, including legacy pins."""
    __tablename__ = "vip_expiries"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    pinned_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    price_stars: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_hours: Mapped[int] = mapped_column(Integer, nullable=False)
    redeemed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (
        UniqueConstraint("listing_id", "pinned_until", name="uq_vip_expiry_period"),
        CheckConstraint("price_stars > 0 AND duration_hours > 0", name="ck_vip_expiry_tariff"),
    )


class ListingPromotion(Base, TimestampMixin):
    __tablename__ = "listing_promotions"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    target_key: Mapped[str] = mapped_column(String(80), nullable=False)
    renewal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("vip_expiries.id", ondelete="RESTRICT"))
    listing_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"))
    listing_payload: Mapped[dict | None] = mapped_column(JSONB)
    cost_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    balance_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    stars: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_hours: Mapped[int] = mapped_column(Integer, nullable=False)
    funding: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    intent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("star_payment_intents.id", ondelete="RESTRICT"), unique=True)
    payment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("star_payments.id", ondelete="RESTRICT"), unique=True)
    ledger_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), unique=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pinned_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(String(300))
    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_promotion_request"),
        CheckConstraint("cost_af > 0 AND balance_af >= 0 AND balance_af <= cost_af AND stars >= 0 AND duration_hours > 0", name="ck_promotion_amounts"),
        CheckConstraint("status IN ('awaiting_payment','paid','completed','cancelled','restored')", name="ck_promotion_status"),
        Index("uq_promotion_active_target", "user_id", "target_key", unique=True,
              postgresql_where=sql_text("status IN ('awaiting_payment','paid')")),
    )


class StarPayment(Base):
    __tablename__ = "star_payments"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    telegram_payment_charge_id: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    provider_payment_charge_id: Mapped[str | None] = mapped_column(String(255))
    xtr_amount: Mapped[int] = mapped_column(Integer, nullable=False)
    af_coin_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    raw_payload: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StarPaymentIntent(Base):
    __tablename__ = "star_payment_intents"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    invoice_payload: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    invoice_link: Mapped[str | None] = mapped_column(Text)
    xtr_amount: Mapped[int] = mapped_column(Integer, nullable=False)
    purpose: Mapped[str] = mapped_column(String(24), nullable=False, default="topup")
    context: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    listing_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), index=True)
    seller_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    deal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("deals.id", ondelete="SET NULL"), index=True)
    training_product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("training_products.id", ondelete="RESTRICT"), index=True)
    training_purchase_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("training_purchases.id", ondelete="SET NULL"), index=True)
    listing_price_af_coins: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    available_balance_at_creation: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    missing_af_coins: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    checkout_status: Mapped[str] = mapped_column(String(24), nullable=False, default="not_requested", index=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint("(purpose IN ('listing_checkout','training_checkout','training_topup','listing_promotion_topup') AND xtr_amount >= 1) OR (purpose NOT IN ('listing_checkout','training_checkout','training_topup','listing_promotion_topup') AND xtr_amount BETWEEN 10 AND 1000)", name="ck_star_payment_intent_amount"),
        CheckConstraint("purpose IN ('topup','cart_checkout','listing_checkout','training_checkout','training_topup','listing_promotion_topup')", name="ck_star_payment_intent_purpose"),
        CheckConstraint("status IN ('pending','paid','cancelled','expired')", name="ck_star_payment_intent_status"),
        CheckConstraint("checkout_status IN ('not_requested','pending','completed','listing_unavailable','failed')", name="ck_star_payment_intent_checkout_status"),
        CheckConstraint("missing_af_coins IS NULL OR missing_af_coins > 0", name="ck_star_payment_intent_missing"),
        Index(
            "uq_star_payment_intents_pending_listing",
            "user_id",
            "listing_id",
            unique=True,
            postgresql_where=sql_text("purpose = 'listing_checkout' AND status = 'pending'"),
        ),
        Index(
            "uq_star_payment_intents_pending_training",
            "user_id",
            "training_product_id",
            unique=True,
            postgresql_where=sql_text("purpose = 'training_checkout' AND status = 'pending'"),
        ),
    )


class GiftWithdrawalQuote(Base):
    __tablename__ = "gift_withdrawal_quotes"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    budget: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    gross_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    fee_af: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    payout_stars: Mapped[int] = mapped_column(Integer, nullable=False)
    gift_plan: Mapped[list] = mapped_column(JSONB, nullable=False)
    payout_method: Mapped[str] = mapped_column(String(64), nullable=False, default="manual_gift", server_default="manual_gift")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    __table_args__ = (CheckConstraint("gross_af > 0 AND gross_af <= budget AND payout_stars > 0 AND fee_af = gross_af - payout_stars", name="ck_gift_quote_amounts"),)


class WithdrawalRequest(Base, TimestampMixin):
    __tablename__ = "withdrawal_requests"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    public_number: Mapped[int] = mapped_column(BigInteger, Identity(always=True), unique=True, nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    gift_quote_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("gift_withdrawal_quotes.id", ondelete="RESTRICT"), unique=True)
    fee_af: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    payout_stars: Mapped[int | None] = mapped_column(Integer)
    gift_plan: Mapped[list | None] = mapped_column(JSONB)
    gift_deliveries: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    payout_method: Mapped[str] = mapped_column(String(64), nullable=False)
    vip_priority: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false", index=True)
    vip_snapshot: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    details: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending", index=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text)
    reviewed_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    payout_reference: Mapped[str | None] = mapped_column(String(200))
    __table_args__ = (CheckConstraint("status IN ('pending','approved','paid','rejected','cancelled')", name="ck_withdrawal_status"),)

    @property
    def public_id(self) -> str:
        return f"#{self.public_number:06d}"

    @property
    def gift_delivered_stars(self) -> int:
        if self.status == "paid":
            return self.payout_stars or 0  # Historical manual completion remains authoritative.
        return sum(item["quantity"] * item["star_count"] for item in (self.gift_deliveries or []))

    @property
    def gift_remaining_stars(self) -> int:
        return max(0, (self.payout_stars or 0) - self.gift_delivered_stars)


class AdminBalanceAdjustment(Base):
    __tablename__ = "admin_balance_adjustments"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    request_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    wallet_transaction_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("wallet_transactions.id", ondelete="RESTRICT"), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (UniqueConstraint("admin_id", "request_id", name="uq_admin_balance_request"),)


class AdminAction(Base):
    __tablename__ = "admin_actions"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(96), nullable=False)
    target_type: Mapped[str] = mapped_column(String(64), nullable=False)
    target_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    reason: Mapped[str | None] = mapped_column(Text)
    metadata_json: Mapped[dict] = mapped_column("metadata", JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class AdminBroadcast(Base):
    __tablename__ = "admin_broadcasts"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    telegram_update_id: Mapped[int | None] = mapped_column(BigInteger)
    client_request_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    admin_telegram_id: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)
    content_type: Mapped[str] = mapped_column(String(16), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    photo_file_id: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="queued", index=True)
    total_recipients: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sent_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    __table_args__ = (
        UniqueConstraint("telegram_update_id", name="uq_admin_broadcast_telegram_update"),
        UniqueConstraint("client_request_id", name="uq_admin_broadcast_client_request"),
        CheckConstraint("content_type IN ('text','photo')", name="ck_admin_broadcast_content_type"),
        CheckConstraint("status IN ('draft','queued','running','completed','failed')", name="ck_admin_broadcast_status"),
        CheckConstraint("total_recipients >= 0 AND sent_count >= 0 AND failed_count >= 0", name="ck_admin_broadcast_counts"),
        Index(
            "uq_admin_broadcast_active_admin",
            "admin_telegram_id",
            unique=True,
            postgresql_where=sql_text("status IN ('queued','running')"),
        ),
    )


class AdminBroadcastRecipient(Base):
    __tablename__ = "admin_broadcast_recipients"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    broadcast_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("admin_broadcasts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    telegram_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending", index=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_type: Mapped[str | None] = mapped_column(String(64))
    error_message: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (
        UniqueConstraint("broadcast_id", "user_id", name="uq_broadcast_recipient_user"),
        CheckConstraint("status IN ('pending','sending','sent','failed')", name="ck_broadcast_recipient_status"),
        CheckConstraint("attempts >= 0", name="ck_broadcast_recipient_attempts"),
    )


class FeedbackCampaign(Base):
    __tablename__ = "feedback_campaigns"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    client_request_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="queued", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (CheckConstraint("status IN ('queued','running','completed','stopped')", name="ck_feedback_campaign_status"),
        Index("uq_feedback_active_campaign", sql_text("(true)"), unique=True, postgresql_where=sql_text("status IN ('queued','running')")),)


class FeedbackRequest(Base):
    __tablename__ = "feedback_requests"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    campaign_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("feedback_campaigns.id"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    telegram_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    invitation_message_id: Mapped[int | None] = mapped_column(BigInteger)
    prompt_message_id: Mapped[int | None] = mapped_column(BigInteger)
    error_type: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (UniqueConstraint("campaign_id", "user_id", name="uq_feedback_campaign_user"),
        CheckConstraint("status IN ('pending','sending','sent','waiting','received','declined','failed','expired','cancelled')", name="ck_feedback_request_status"),
        Index("uq_feedback_active_user", "user_id", unique=True, postgresql_where=sql_text("status IN ('pending','sending','sent','waiting')")),
        Index("ix_feedback_request_queue", "status", "created_at"),)


class UserFeedback(Base):
    __tablename__ = "user_feedback"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    request_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("feedback_requests.id"), unique=True, nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    telegram_chat_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    telegram_message_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    telegram_update_id: Mapped[int] = mapped_column(BigInteger, unique=True, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    protected: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    consent: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consent_version: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seen_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    __table_args__ = (UniqueConstraint("telegram_chat_id", "telegram_message_id", name="uq_feedback_original_message"),
        CheckConstraint("consent IN ('pending','allowed','private')", name="ck_feedback_consent"),)


class FeedbackDelivery(Base):
    __tablename__ = "feedback_deliveries"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    request_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("feedback_requests.id"), nullable=False)
    feedback_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("user_feedback.id"))
    target_telegram_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    dedup_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    message_id: Mapped[int | None] = mapped_column(BigInteger)
    error_type: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (CheckConstraint("status IN ('pending','sending','sent','failed','cancelled')", name="ck_feedback_delivery_status"),
        Index("ix_feedback_delivery_queue", "status", "created_at"),)


class SupportTicket(Base, TimestampMixin):
    __tablename__ = "support_tickets"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    case_type: Mapped[str] = mapped_column(String(16), nullable=False, default="general", index=True)
    withdrawal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("withdrawal_requests.id", ondelete="RESTRICT"), unique=True)
    deal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("deals.id", ondelete="RESTRICT"), index=True)
    listing_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), index=True)
    buyer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    seller_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    topic: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="open", index=True)
    screenshot_url: Mapped[str | None] = mapped_column(Text)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    unread_by_admin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    __table_args__ = (
        CheckConstraint("case_type IN ('general','deal')", name="ck_support_ticket_case_type"),
        CheckConstraint("status IN ('new','open','in_progress','resolved','closed')", name="ck_support_ticket_status"),
        CheckConstraint(
            "case_type = 'general' OR (deal_id IS NOT NULL AND listing_id IS NOT NULL AND buyer_id IS NOT NULL AND seller_id IS NOT NULL)",
            name="ck_support_ticket_deal_context",
        ),
        Index(
            "uq_support_active_deal",
            "deal_id",
            unique=True,
            postgresql_where=sql_text("case_type = 'deal' AND status IN ('new','open','in_progress')"),
        ),
    )


class SupportMessage(Base):
    __tablename__ = "support_messages"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    ticket_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    client_request_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    __table_args__ = (
        UniqueConstraint("ticket_id", "sender_id", "client_request_id", name="uq_support_message_client_request"),
    )


class SupportCaseEvent(Base):
    __tablename__ = "support_case_events"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    ticket_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("support_tickets.id", ondelete="RESTRICT"), nullable=False, index=True)
    actor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    from_status: Mapped[str | None] = mapped_column(String(24))
    to_status: Mapped[str | None] = mapped_column(String(24))
    details: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class Advertisement(Base, TimestampMixin):
    __tablename__ = "advertisements"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    image_url: Mapped[str] = mapped_column(Text, nullable=False)
    link_url: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
