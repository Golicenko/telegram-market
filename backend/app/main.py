from contextlib import asynccontextmanager
import asyncio
from datetime import UTC, datetime
import json
import logging
from time import perf_counter

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from .account_video_volume import PublicUploadFiles, VideoAccessLogFilter

from .config import get_settings
from .bot import configure_telegram_webhook
from .broadcasts import recover_admin_broadcasts
from .database import engine
from .message_notifications import run_message_notification_worker
from .frontend import FRONTEND_BUILD, WEBAPP_DIR, versioned_webapp_url
from .routes import UPLOAD_DIR, recover_deal_purchase_notifications, recover_training_background_jobs, run_deal_transfer_reminder_worker, run_seller_response_timeout_worker, router, shutdown_help_gift_catalog
from .referral_routes import router as referral_router, shutdown_referral_identity, warm_referral_identity
from .admin_operations import router as admin_operations_router
from .analytics import router as analytics_router, run_analytics_retention
from .referrals import backfill_referral_codes
from .publications import router as publication_router, run_publication_worker
from .promotions import router as promotion_router, run_worker as run_promotion_worker
from .training_analytics import router as training_analytics_router
from .upload_guard import ImageUploadGuard
from .feedback import router as feedback_router, run_feedback_worker
from .deal_reminders import router as deal_reminder_router
from .owner_finance import router as owner_finance_router
from .chat_media import router as chat_media_router
from .account_sales import run_cleanup as run_account_cleanup
from .account_pins import router as account_sales_router
from .listing_details import router as listing_details_router
from .about import router as about_router
from .account_video_processing import run_worker as run_account_video_worker
from .support_media import router as support_media_router
from .seller_vip import router as seller_vip_router, run_worker as run_seller_vip_worker
from .game_services import router as game_services_router, run_worker as run_game_services_worker
from .game_service_connections import router as game_service_connections_router


settings = get_settings()
logger = logging.getLogger("autoflow.api")
logging.getLogger("uvicorn.access").addFilter(VideoAccessLogFilter())


async def run_startup_job(name: str, job) -> None:
    """Keep optional recovery work observable without blocking HTTP startup."""
    try:
        await job()
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.error("startup_job_failed name=%s error_type=%s", name, type(exc).__name__)


def set_frontend_cache_headers(request: Request, response) -> None:
    path = request.url.path
    if path == "/" or path.endswith("/index.html") or path.endswith(".html"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    elif path.startswith(("/js/", "/css/")):
        requested_build = request.query_params.get("v")
        response.headers["Cache-Control"] = (
            "public, max-age=31536000, immutable"
            if requested_build and requested_build == FRONTEND_BUILD
            else "no-cache, must-revalidate"
        )
    if path == "/" or path.startswith(("/js/", "/css/")):
        response.headers["X-AutoFlow-Frontend-Build"] = FRONTEND_BUILD


@asynccontextmanager
async def lifespan(_app: FastAPI):
    recovery_tasks = [
        asyncio.create_task(run_startup_job("account_video_processing", run_account_video_worker)),
        asyncio.create_task(run_startup_job("account_secret_cleanup", run_account_cleanup)),
        asyncio.create_task(run_startup_job("telegram_webhook", configure_telegram_webhook)),
        asyncio.create_task(run_startup_job("training_recovery", recover_training_background_jobs)),
        asyncio.create_task(run_startup_job("deal_notification_recovery", recover_deal_purchase_notifications)),
        asyncio.create_task(run_startup_job("deal_transfer_reminder_worker", run_deal_transfer_reminder_worker)),
        asyncio.create_task(run_startup_job("seller_response_timeout_worker", run_seller_response_timeout_worker)),
        asyncio.create_task(run_startup_job("message_notification_worker", run_message_notification_worker)),
        asyncio.create_task(run_startup_job("broadcast_recovery", recover_admin_broadcasts)),
        asyncio.create_task(run_startup_job("feedback_worker", run_feedback_worker)),
        asyncio.create_task(run_startup_job("referral_code_backfill", backfill_referral_codes)),
        asyncio.create_task(run_startup_job("referral_bot_identity", warm_referral_identity)),
        asyncio.create_task(run_startup_job("analytics_retention", run_analytics_retention)),
        asyncio.create_task(run_startup_job("publication_recovery", run_publication_worker)),
        asyncio.create_task(run_startup_job("vip_recovery", run_promotion_worker)),
        asyncio.create_task(run_startup_job("seller_vip_expiry", run_seller_vip_worker)),
        asyncio.create_task(run_startup_job("game_service_jobs", run_game_services_worker)),
    ]
    try:
        yield
    finally:
        for recovery_task in recovery_tasks:
            if not recovery_task.done():
                recovery_task.cancel()
        await asyncio.gather(*recovery_tasks, return_exceptions=True)
        await shutdown_referral_identity()
        await shutdown_help_gift_catalog()
        await engine.dispose()


app = FastAPI(title="AUTOFLOW MARKET API", version="0.3.0", lifespan=lifespan)


@app.middleware("http")
async def diagnostic_request_log(request: Request, call_next):
    """Emit Railway-friendly diagnostics without initData, tokens or request bodies."""
    started_at = perf_counter()
    status_code = 500
    error_type = None
    try:
        response = await call_next(request)
        set_frontend_cache_headers(request, response)
        status_code = response.status_code
        if status_code >= 400:
            error_type = "http"
        return response
    except Exception as exc:
        error_type = type(exc).__name__
        raise
    finally:
        if request.url.path.startswith("/api"):
            logger.info(
                "api_request %s",
                json.dumps(
                    {
                        "endpoint": request.url.path,
                        "status": status_code,
                        "duration_ms": round((perf_counter() - started_at) * 1000),
                        "error_type": error_type,
                        "error_id": request.headers.get("X-AutoFlow-Error-ID", "")[:16] or None,
                        "telegram_user_id": getattr(request.state, "telegram_user_id", None),
                        "platform": request.headers.get("X-Telegram-Platform", "unknown")[:32],
                        "startup_stage": request.headers.get("X-AutoFlow-Startup-Stage", "unknown")[:48],
                        "time": datetime.now(UTC).isoformat(),
                    },
                    ensure_ascii=False,
                ),
            )


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Chat-Read-Ids"],
)
app.add_middleware(ImageUploadGuard)
app.mount("/uploads", PublicUploadFiles(directory=UPLOAD_DIR), name="uploads")
app.include_router(router)
app.include_router(referral_router)
app.include_router(admin_operations_router)
app.include_router(analytics_router)
app.include_router(publication_router)
app.include_router(promotion_router)
app.include_router(training_analytics_router)
app.include_router(feedback_router)
app.include_router(deal_reminder_router)
app.include_router(owner_finance_router)
app.include_router(chat_media_router)
app.include_router(account_sales_router)
app.include_router(listing_details_router)
app.include_router(about_router)
app.include_router(support_media_router)
app.include_router(seller_vip_router)
app.include_router(game_services_router)
app.include_router(game_service_connections_router)


@app.get("/", include_in_schema=False)
async def frontend_entry(request: Request):
    """Turn BotFather's stable Main Mini App URL into a build-specific URL."""
    if request.query_params.get("af_build") != FRONTEND_BUILD:
        response = RedirectResponse(versioned_webapp_url(str(request.url)), status_code=307)
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        return response
    return FileResponse(WEBAPP_DIR / "index.html", media_type="text/html")


if WEBAPP_DIR.exists():
    app.mount("/", StaticFiles(directory=WEBAPP_DIR, html=True), name="webapp")
