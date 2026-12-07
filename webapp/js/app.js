(function () {
  "use strict";
  const primaryViews = new Set(["market", "unique", "training", "accounts", "profile", "more"]);

  const api = window.AutoFlowApi;
  let referralsPage, morePages, gameServices;
  const track = window.AutoFlowAnalytics.create(api, () => ({
    ready: Boolean(state.me && state.serverAvailable), staff: Boolean(adminTabs().length),
    platform: telegram?.platform, source: state.currentView.startsWith("training") ? "training" : ["listing-detail", "deal-chat"].includes(state.currentView) ? "listing" : "navigation",
  }));
  let telegram = window.Telegram?.WebApp || null;
  const launchParams = new URLSearchParams(window.location.search);
  const state = {
    currentView: "market",
    previousView: "market",
    navigationStack: [],
    backBlockedUntil: 0,
    listingMode: "regular",
    me: null,
    regular: [],
    unique: [],
    training: [],
    contentUnseen: { training: { unseen_count: 0, marker: 0 }, unique: { unseen_count: 0, marker: 0 } },
    contentLoads: { unique: 0, training: 0 }, contentSyncVersion: 0, contentLoading: 0, contentRefreshAt: 0,
    trainingPurchases: [],
    selectedTraining: null,
    adminTraining: [],
    adminTrainingStats: null,
    adminTrainingFilter: "all",
    adminTrainingPurchases: [],
    adminTrainingOrders: [],
    adminTrainingOrderFilter: "new",
    adminTrainingMaterials: [],
    selectedAdminTrainingId: null,
    trainingUploadCache: new Map(),
    trainingUploadRows: new Map(),
    trainingInboxUploads: [],
    selectedTrainingInboxUpload: null,
    pendingTrainingPublish: null,
    pendingTrainingRequestId: null,
    pendingTrainingCoverUrl: null,
    trainingCoverObjectUrl: null,
    advertisement: null,
    supportTickets: [],
    adminSupportFilter: "active",
    adminBroadcasts: [],
    broadcastPollingId: null,
    pendingBroadcastRequestId: null,
    profile: null,
    withdrawalQuote: null,
    withdrawalBusy: false,
    catalog: { brands: [] },
    photoFiles: [],
    photoTasks: new WeakMap(),
    photoQueue: Promise.resolve(),
    photoUploads: new WeakMap(),
    photoErrors: new WeakMap(),
    imagePolicy: null,
    pinnedCardTimer: null,
    currentConversation: null,
    selectedListing: null,
    editingListingId: null,
    messages: [],
    notifications: [],
    failedOptional: new Set(),
    optionalRecoveryUsed: false,
    unreadConversations: [],
    totalUnread: 0,
    messagePollingId: null,
    messagePollingFailureReported: false,
    activeTopupIntentId: null,
    confirmedTopupPayments: new Set(),
    adminBalanceUser: null,
    adminBalanceDirection: "credit",
    adminBalanceBusy: false,
    adminBalanceRequest: null,
    purchaseFlow: null,
    dealActionPending: false,
    adminDealControl: null,
    adminDealRequest: null,
    adminDealMessageRequest: null,
    listingViewObserver: null,
    listingViewTimers: new Map(),
    listingViewRequests: new Set(),
    listingLikeRequests: new Set(),
    dealTimerId: null,
    pendingListingRequestId: null,
    hiddenAt: null,
    pendingDealDeepLink: launchParams.get("deal_id"),
    pendingDealBuyerEntry: launchParams.get("buyer_entry") === "1",
    pendingSupportDealDeepLink: launchParams.get("support_deal_id"),
    pendingConversationDeepLink: launchParams.get("conversation_id"),
    pendingListingDeepLink: launchParams.get("conversation_id") ? null : launchParams.get("listing_id"),
    pendingTrainingDeepLink: launchParams.get("training_id") || launchParams.get("startapp") || window.Telegram?.WebApp?.initDataUnsafe?.start_param || null,
    pendingAdminUserDeepLink: launchParams.get("admin_user_id"),
    pendingAdminUnpublishSellerDeepLink: launchParams.get("admin_unpublish_seller_id"),
    openingDealDeepLink: false,
    openingAdminSellerDeepLink: false,
    serverAvailable: true,
  };

  const elements = {
    shell: document.querySelector(".app-shell"),
    views: [...document.querySelectorAll("[data-view]")],
    navButtons: [...document.querySelectorAll("[data-nav-target]")],
    marketCars: document.getElementById("marketCars"),
    uniqueCars: document.getElementById("uniqueCars"),
    marketEmpty: document.getElementById("marketEmptyState"),
    uniqueEmpty: document.getElementById("uniqueEmptyState"),
    trainingCards: document.getElementById("trainingCards"),
    trainingEmpty: document.getElementById("trainingEmptyState"),
    trainingContentBadge: document.getElementById("trainingContentBadge"),
    uniqueContentBadge: document.getElementById("uniqueContentBadge"),
    personalTrainingPurchases: document.getElementById("personalTrainingPurchases"),
    automaticTrainingPurchases: document.getElementById("automaticTrainingPurchases"),
    adminTrainingStats: document.getElementById("adminTrainingStats"),
    adminTrainingProducts: document.getElementById("adminTrainingProducts"),
    adminTrainingDetail: document.getElementById("adminTrainingDetail"),
    adminTrainingBuyers: document.getElementById("adminTrainingBuyers"),
    adminTrainingMaterials: document.getElementById("adminTrainingMaterials"),
    brandFilter: document.getElementById("brandFilter"),
    marketGameFilter: document.getElementById("marketGameFilter"),
    uniqueGameFilter: document.getElementById("uniqueGameFilter"),
    priceMinFilter: document.getElementById("priceMinFilter"),
    priceMaxFilter: document.getElementById("priceMaxFilter"),
    powerFilter: document.getElementById("powerFilter"),
    speedFilter: document.getElementById("speedFilter"),
    extraFilters: document.getElementById("extraFilters"),
    extraFiltersButton: document.getElementById("extraFiltersButton"),
    carForm: document.getElementById("carForm"),
    carPhotos: document.getElementById("carPhotos"),
    photoPreview: document.getElementById("photoPreview"),
    brandInput: document.getElementById("brandInput"),
    priceInput: document.getElementById("priceInput"),
    toast: document.getElementById("toast"),
    paymentResult: document.getElementById("paymentResult"),
    adminBalanceLookupMessage: document.getElementById("adminBalanceLookupMessage"),
    adminBalanceUserCard: document.getElementById("adminBalanceUserCard"),
    adminBalanceResult: document.getElementById("adminBalanceResult"),
    profileActive: document.getElementById("profileActiveCars"),
    profileSold: document.getElementById("profileSoldCars"),
    history: document.getElementById("operationHistory"),
    withdrawalHistory: document.getElementById("withdrawalHistory"),
    activeDeals: document.getElementById("activeDeals"),
    conversationList: document.getElementById("conversationList"),
    dealMessages: document.getElementById("dealMessages"),
    dealControls: document.getElementById("dealControls"),
    offerPanel: document.getElementById("offerPanel"),
    chatListing: document.getElementById("chatListing"),
    dealDeliveryPanel: document.getElementById("dealDeliveryPanel"),
    chatForm: document.getElementById("chatForm"),
    withdrawForm: document.getElementById("withdrawForm"),
    adminWithdrawals: document.getElementById("adminWithdrawals"),
    adminUsers: document.getElementById("adminUsers"),
    adminListings: document.getElementById("adminListings"),
    adminDeals: document.getElementById("adminDeals"),
    adminUserHistory: document.getElementById("adminUserHistory"),
    marketAdvertisement: document.getElementById("marketAdvertisement"),
    marketAdvertisementImage: document.getElementById("marketAdvertisementImage"),
    supportForm: document.getElementById("supportForm"),
    supportTickets: document.getElementById("supportTickets"),
    adminSupportTickets: document.getElementById("adminSupportTickets"),
    advertisementForm: document.getElementById("advertisementForm"),
    advertisementPreview: document.getElementById("advertisementPreview"),
    startupStatus: document.getElementById("startupStatus"),
    startupSpinner: document.getElementById("startupSpinner"),
    startupTitle: document.getElementById("startupTitle"),
    startupMessage: document.getElementById("startupMessage"),
    startupRetry: document.getElementById("startupRetry"),
    syncStatus: document.getElementById("syncStatus"),
    syncStatusText: document.getElementById("syncStatusText"),
    syncRetry: document.getElementById("syncRetry"),
    floatingChatButton: document.getElementById("floatingChatButton"),
    chatUnreadBadge: document.getElementById("chatUnreadBadge"),
    chatNotification: document.getElementById("chatNotification"),
    chatNotificationText: document.getElementById("chatNotificationText"),
    successOverlay: document.getElementById("successOverlay"),
    successTitle: document.getElementById("successTitle"),
    successText: document.getElementById("successText"),
    purchaseModal: document.getElementById("purchaseModal"),
    purchaseModalTitle: document.getElementById("purchaseModalTitle"),
    purchaseModalText: document.getElementById("purchaseModalText"),
    purchaseModalAmount: document.getElementById("purchaseModalAmount"),
    purchaseModalNote: document.getElementById("purchaseModalNote"),
    purchaseModalAction: document.getElementById("purchaseModalAction"),
    frontendBuildInfo: document.getElementById("frontendBuildInfo"),
    trainingUploadStatus: document.getElementById("trainingUploadStatus"),
    trainingCoverInput: document.getElementById("trainingCoverInput"),
    trainingCoverPreview: document.getElementById("trainingCoverPreview"),
    trainingCoverPreviewImage: document.getElementById("trainingCoverPreviewImage"),
    listingPageImage: document.getElementById("listingPageImage"),
    listingPageImagePlaceholder: document.getElementById("listingPageImagePlaceholder"),
    listingPageSold: document.getElementById("listingPageSold"),
    listingPageKind: document.getElementById("listingPageKind"),
    listingPageTitle: document.getElementById("listingPageTitle"),
    listingPageBrand: document.getElementById("listingPageBrand"),
    listingPagePrice: document.getElementById("listingPagePrice"),
    listingPageDescription: document.getElementById("listingPageDescription"),
    listingPageSpecs: document.getElementById("listingPageSpecs"),
    listingPageViews: document.getElementById("listingPageViews"),
    listingPageLike: document.getElementById("listingPageLike"),
    listingPageBuy: document.getElementById("listingPageBuy"),
    listingPageChat: document.getElementById("listingPageChat"),
    listingPageOfferButton: document.getElementById("listingPageOfferButton"),
    listingPageOffer: document.getElementById("listingPageOffer"),
    listingOfferForm: document.getElementById("listingOfferForm"),
    listingOfferAmount: document.getElementById("listingOfferAmount"),
  };

  let bootstrapPromise = null;
  const accountSales = window.AutoFlowAccountSales.create({ api, notify, refresh: refreshMarketplace,
    openCar: () => openListingForm("regular"), support: openDealSupport, userId: () => state.me?.user.id,
    showEditor: (page, listing) => { document.getElementById("accountEditorTitle").textContent = listing ? "Изменить аккаунт" : "Продать аккаунт"; document.getElementById("accountEditorBody").replaceChildren(page); if (state.currentView !== "account-editor") openSecondary("account-editor"); },
    closeEditor: async listing => { if (state.currentView !== "account-editor") return; if (listing?.id) await openListingDetails(listing.id); else await navigate("market"); },
    reloadDeal: async () => { await refreshOpenConversation(); await refreshMarketplace(); }, topup: () => openSecondary("topup") });
  let marketProductKind = "";
  const productFilter = document.createElement("div"); productFilter.className = "market-product-filter";
  [["", "Все"], ["car", "Автомобили"], ["account", "Аккаунты"]].forEach(([value, label]) => {
    const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.setAttribute("aria-pressed", String(!value));
    button.onclick = () => { marketProductKind = value; productFilter.querySelectorAll("button").forEach(item => item.setAttribute("aria-pressed", String(item === button))); renderListings(); };
    productFilter.append(button);
  });
  document.getElementById("marketGameFilter")?.closest(".market-tools")?.before(productFilter);
  let criticalRecoveryUsed = false;
  const listingDetail = window.AutoFlowListingDetail.create({ api, notify,
    title: listingTitle, formatNumber, mediaUrl: absoluteMediaUrl, thumbnail: profileThumbnailUrl });
  const vipPinning = window.AutoFlowVipPinning?.create({ api, openDialog, notify,
    requestId: createRequestId, formatDate, refresh: refreshMarketplace });
  let optionalRecoveryTimer = null;
  let startupRecoveryTimer = null;
  let initializedTelegram = null;

  function createRequestId() {
    if (typeof window.crypto?.randomUUID === "function") return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    if (typeof window.crypto?.getRandomValues === "function") window.crypto.getRandomValues(bytes);
    else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function createErrorId() {
    return `AF-${createRequestId().replace(/-/g, "").slice(0, 7).toUpperCase()}`;
  }

  function safeArray(value) {
    return Array.isArray(value) ? value : [];
  }

  installGlobalErrorHandlers();
  startApplication();

  function startApplication() {
    try {
      const telegramSdk = document.getElementById("telegramSdk");
      telegramSdk?.addEventListener("load", () => {
        telegram = window.Telegram?.WebApp || null;
        initTelegram();
        if (!state.me) void bootstrap({ automatic: true });
      });
      telegramSdk?.addEventListener("error", () => reportClientError("telegram_sdk_load", new Error("Telegram SDK load failed")));
      initTelegram();
      bindEvents();
      renderFrontendBuildInfo();
      installChatViewport();
      renderAll();
      void bootstrap();
    } catch (error) {
      const errorId = reportClientError("startup", error);
      showStartupError(`Не удалось запустить интерфейс. Код: ${errorId}`, true);
    }
  }

  function initTelegram() {
    if (!telegram || initializedTelegram === telegram) return;
    initializedTelegram = telegram;
    state.pendingTrainingDeepLink ||= telegram.initDataUnsafe?.start_param || null;
    safeTelegramCall("ready", () => telegram.ready());
    safeTelegramCall("back-button", () => { telegram.BackButton?.onClick(goBack); syncBackNavigation(); });
    safeTelegramCall("safe-area", () => {
      updateSafeAreas();
      telegram.onEvent?.("safeAreaChanged", updateSafeAreas);
      telegram.onEvent?.("contentSafeAreaChanged", updateSafeAreas);
    });
    safeTelegramCall("expand", () => telegram.expand());
    safeTelegramCall("viewport", () => telegram.onEvent?.("viewportChanged", updateChatViewport));
    safeTelegramCall("theme", () => {
      if (typeof telegram.isVersionAtLeast !== "function" || telegram.isVersionAtLeast("6.1")) {
        telegram.setHeaderColor?.("#030912");
        telegram.setBackgroundColor?.("#030912");
      }
    });
    reportStartupStage("telegram_ready");
    renderFrontendBuildInfo();
  }

  function renderFrontendBuildInfo() {
    if (!elements.frontendBuildInfo) return;
    const build = document.querySelector('meta[name="autoflow-build"]')?.content || "unknown";
    const platform = telegram?.platform || "browser";
    const label = platform === "ios" ? "iPhone build" : ["tdesktop", "macos", "web", "weba", "webk"].includes(platform) ? "Desktop build" : `${platform} build`;
    const title = document.createElement("strong"); title.textContent = `${label}: ${build}`;
    const location = document.createElement("small"); location.textContent = `URL: ${window.location.origin}${window.location.pathname}`;
    elements.frontendBuildInfo.replaceChildren(title, location);
  }

  function bindEvents() {
    ensureBroadcastAdminUi();
    if (window.AutoFlowMore) getMorePages().mountAdmin();
    if (window.AutoFlowGameServices) getGameServices().mountAdmin();
    const trainingForm = document.getElementById("trainingForm");
    const trainingVideoInput = ensureTrainingVideoInput(trainingForm);
    ensureTrainingTelegramUploadUi();
    ["title", "short_description", "full_description"].forEach((name) => {
      trainingForm?.elements[name]?.removeAttribute("maxlength");
      trainingForm?.elements[name]?.setAttribute("minlength", "1");
    });
    trainingForm?.elements.price_af_coins?.setAttribute("min", "0.01");
    document.getElementById("trainingMaterialForm")?.elements.title?.removeAttribute("maxlength");
    document.addEventListener("click", handleClick);
    bind(document.getElementById("infoButton"), "click", () => state.currentView === "referrals" ? openReferralInformation() : openSecondary("help"), "infoButton");
    renderHelpCenter();
    bind(document.getElementById("topupAmount"), "input", renderTopupSelection, "topupSelection");
    renderTopupSelection();
    bind(elements.extraFiltersButton, "click", toggleExtraFilters, "extraFiltersButton");
    bind(document.getElementById("resetFiltersButton"), "click", resetFilters, "resetFiltersButton");
    bind(document.getElementById("applyFiltersButton"), "click", renderListings, "applyFiltersButton");
    bind(elements.brandFilter, "change", renderListings, "brandFilter");
    bind(elements.marketGameFilter, "change", renderListings, "marketGameFilter");
    bind(elements.uniqueGameFilter, "change", renderListings, "uniqueGameFilter");
    [elements.priceMinFilter, elements.priceMaxFilter].forEach((control, index) => {
      bind(control, "input", renderListings, `priceFilter${index}`);
      bind(control, "keydown", finishPriceFilterInput, `priceFilterDone${index}`);
      bind(control, "focus", beginPriceFilterInput, `priceFilterFocus${index}`);
      bind(control, "blur", endPriceFilterInput, `priceFilterBlur${index}`);
    });
    bind(elements.brandInput, "input", updateBrandSuggestions, "brandInput");
    bind(elements.carPhotos, "change", previewPhotos, "carPhotos");
    bind(elements.carForm, "submit", submitListing, "carForm");
    bind(elements.carForm, "change", (event) => {
      if (event.target.name === "game_version") renderListingGameSelection();
    }, "listingGameChoice");
    document.addEventListener("visibilitychange", refreshPinnedCardAppearance);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void refreshContentBadges(); });
    document.addEventListener("visibilitychange", () => {
      const event = { market: "market_viewed", training: "training_list_view", topup: "topup_screen_opened", support: "support_opened" }[state.currentView];
      if (event) track(event);
    });
    window.addEventListener("pageshow", refreshPinnedCardAppearance);
    bind(document.getElementById("topupForm"), "submit", requestStarInvoice, "topupForm");
    bind(elements.chatForm, "submit", sendChatMessage, "chatForm");
    bind(document.getElementById("chatHideButton"), "click", hideCurrentConversation, "chatHideButton");
    bind(document.getElementById("chatInput"), "input", resizeChatInput, "chatInput");
    bind(elements.chatListing, "click", openChatListing, "chatListing");
    bind(elements.listingPageLike, "click", likeSelectedListing, "listingPageLike");
    bind(elements.listingPageBuy, "click", buySelectedListing, "listingPageBuy");
    bind(elements.listingPageChat, "click", chatFromSelectedListing, "listingPageChat");
    bind(elements.listingPageOfferButton, "click", showListingOfferForm, "listingPageOfferButton");
    bind(elements.listingOfferForm, "submit", submitListingOffer, "listingOfferForm");
    bind(elements.withdrawForm, "submit", createWithdrawal, "withdrawForm");
    bind(elements.withdrawForm, "input", (event) => {
      if (event.target.name !== "amount") return;
      if (state.withdrawalBusy) return;
      state.withdrawalQuote = null;
      state.withdrawalQuoteVersion = (state.withdrawalQuoteVersion || 0) + 1;
      window.clearTimeout(state.withdrawalQuoteTimer);
      document.getElementById("withdrawQuote").replaceChildren();
      elements.withdrawForm.querySelector("button[type=submit]").textContent = "Рассчитать подарки";
      if (event.target.value && event.target.validity.valid) state.withdrawalQuoteTimer = window.setTimeout(() => void loadWithdrawalQuote(), 450);
    }, "withdrawFormInput");
    bind(document.getElementById("trainingForm"), "submit", submitTrainingProduct, "trainingForm");
    bind(trainingForm?.elements.product_type, "change", toggleAutomaticMaterialFields, "trainingProductType");
    bind(trainingVideoInput, "change", previewTrainingMaterials, "trainingVideo");
    bind(trainingForm?.elements.automatic_material, "change", previewTrainingMaterials, "trainingMaterials");
    bind(elements.trainingOpenUploadBot, "click", openTrainingUploadBot, "trainingOpenUploadBot");
    bind(elements.trainingRefreshUploads, "click", refreshTrainingInboxUploads, "trainingRefreshUploads");
    bind(elements.trainingCoverInput, "change", previewTrainingCover, "trainingCover");
    bind(document.getElementById("trainingBuyButton"), "click", () => buyTrainingProduct(), "trainingBuyButton");
    bind(document.getElementById("trainingMaterialForm"), "submit", saveTrainingMaterial, "trainingMaterialForm");
    const adminMaterialFile = document.getElementById("trainingMaterialForm")?.elements.file;
    if (adminMaterialFile) {
      adminMaterialFile.accept = "video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp,application/pdf,text/plain,application/zip,.mp4,.mov,.webm,.jpg,.jpeg,.png,.webp,.pdf,.txt,.zip";
      const labelText = adminMaterialFile.parentElement?.firstChild;
      if (labelText?.nodeType === Node.TEXT_NODE) labelText.textContent = "Добавить небольшой файл";
    }
    bind(elements.supportForm, "submit", submitSupportTicket, "supportForm");
    bind(elements.advertisementForm, "submit", submitAdvertisement, "advertisementForm");
    bind(document.getElementById("broadcastForm"), "submit", submitAdminBroadcast, "broadcastForm");
    bind(document.getElementById("deleteAdvertisementButton"), "click", deleteAdvertisement, "deleteAdvertisementButton");
    bind(document.getElementById("balanceAdjustmentForm"), "submit", createBalanceAdjustment, "balanceAdjustmentForm");
    bind(document.getElementById("adminBalanceLookupForm"), "submit", findAdminBalanceUser, "adminBalanceLookupForm");
    bind(document.getElementById("adminUserSearch"), "submit", searchAdminUsers, "adminUserSearch");
    bind(elements.startupRetry, "click", () => void bootstrap({ manual: true }), "startupRetry");
    bind(elements.syncRetry, "click", () => void retryFailedOptional(), "syncRetry");
    bind(elements.floatingChatButton, "click", openFloatingChat, "floatingChatButton");
    bind(elements.purchaseModalAction, "click", runPurchaseFlowAction, "purchaseModalAction");
    bind(elements.purchaseModal, "cancel", (event) => { event.preventDefault(); void closePurchaseFlow(); }, "purchaseModal");
  }

  function bootstrap(options = {}) {
    if (bootstrapPromise) return bootstrapPromise;
    bootstrapPromise = runBootstrap(options).finally(() => { bootstrapPromise = null; });
    return bootstrapPromise;
  }

  async function runBootstrap(options) {
    showStartupLoading(options.automatic ? "Восстанавливаем соединение…" : "Загрузка…");
    if (!api) return showStartupError("Не удалось загрузить приложение. Попробуйте ещё раз.", true);
    if (!telegram?.initData) await waitForTelegramSdk(6000);
    if (telegram?.initData) initTelegram();
    if (!telegram?.initData && window.AUTO_FLOW_ALLOW_BROWSER_DEV !== true) {
      state.serverAvailable = false;
      const telegramLaunch = hasTelegramLaunchHint();
      reportStartupStage("auth_missing_init_data", { telegram_launch_hint: telegramLaunch });
      showStartupError(
        telegramLaunch ? "Не удалось подтвердить запуск через Telegram. Закройте Mini App и откройте снова." : "Откройте AutoFlow Market через Telegram.",
        telegramLaunch,
      );
      return;
    }
    reportStartupStage("auth_started");
    try {
      state.me = await authenticateCurrentUser();
    } catch (error) {
      state.serverAvailable = false;
      const errorId = reportClientError("bootstrap_me", error);
      const unauthorized = error.status === 401;
      const forbidden = error.status === 403;
      const retryable = !unauthorized && !forbidden;
      const message = unauthorized
        ? "Не удалось подтвердить вход через Telegram. Закройте Mini App и откройте снова."
        : forbidden
          ? "Доступ к приложению ограничен."
          : `Не удалось подключиться к серверу. Проверьте интернет и попробуйте снова. Код: ${errorId}`;
      showStartupError(message, retryable || unauthorized);
      if (retryable && !criticalRecoveryUsed && !options.manual) {
        criticalRecoveryUsed = true;
        window.clearTimeout(startupRecoveryTimer);
        startupRecoveryTimer = window.setTimeout(() => void bootstrap({ automatic: true }), 5000);
      }
      return;
    }
    reportStartupStage("auth_success");
    reportStartupStage("me_loaded");
    state.serverAvailable = true;
    state.optionalRecoveryUsed = false;
    criticalRecoveryUsed = false;
    applyRole();
    renderUser();
    renderBalance();
    renderAll();
    updateFloatingChatVisibility();
    startMessagePolling();
    hideStartup();
    reportStartupStage("shell_rendered");
    track("miniapp_opened");
    if (state.currentView === "market") track("market_viewed");
    reportStartupStage("market_loading");
    void loadOptionalData();
    void openTrainingProductDeepLink();
    void openTrainingOrderDeepLink();
    void openSupportCaseDeepLink();
    void openDealSupportDeepLink();
    void openDealDeepLink();
    void openConversationDeepLink();
    void openListingDeepLink();
    void openVipRenewalDeepLink();
    void openInactiveSellerAdminDeepLink();
    void openSectionDeepLink();
  }

  async function openSectionDeepLink() {
    const adminWithdrawal = launchParams.get("admin_withdrawal_id");
    if (adminWithdrawal) {
      launchParams.delete("admin_withdrawal_id");
      if (state.me?.user.role !== "admin") return notify("Доступен только администратору");
      await openAdminPanel(); switchAdminTab("withdrawals"); await loadAdminWithdrawals({ withdrawalId: adminWithdrawal });
      const card = [...elements.adminWithdrawals.children].find(item => item.dataset.withdrawalId === adminWithdrawal);
      if (card) { card.scrollIntoView({ block: "center" }); card.focus(); }
      else notify("Заявка не найдена");
      if (card && launchParams.get("contact") === "1") { launchParams.delete("contact"); await openWithdrawalSupport(adminWithdrawal, true); }
      return;
    }
    const adminDeal = launchParams.get("admin_deal_id");
    if (adminDeal) {
      launchParams.delete("admin_deal_id");
      if (state.me?.user.role !== "admin") return notify("Доступен только администратору");
      await openAdminPanel(); await openAdminDealControl(adminDeal); return;
    }
    if (["deal_id", "conversation_id", "listing_id", "training_id", "support_deal_id", "support_case", "admin_user_id"].some(key => launchParams.has(key))) return;
    const view = launchParams.get("view");
    launchParams.delete("view");
    if (["profile", "market", "unique", "training", "more", "referrals", "seller-vip", "about", "game-services", "help", "settings", "topup"].includes(view)) await navigate(view);
    else if (view === "support") await openSupport();
  }

  async function authenticateCurrentUser() {
    const delays = [0, 1200, 2600];
    let lastError;
    for (let attempt = 0; attempt < delays.length; attempt += 1) {
      if (delays[attempt]) {
        showStartupLoading("Сервер запускается. Восстанавливаем соединение…");
        await new Promise((resolve) => window.setTimeout(resolve, delays[attempt]));
      }
      try {
        return await api.request("/me", { timeoutMs: 18000, retries: 0 });
      } catch (error) {
        lastError = error;
        reportClientError(`bootstrap_me_attempt_${attempt + 1}`, error);
        const retryable = error?.errorType === "timeout" || error?.errorType === "network" || [408, 429, 500, 502, 503, 504].includes(Number(error?.status || 0));
        if (!retryable) throw error;
      }
    }
    throw lastError;
  }

  const optionalLoaders = {
    catalog: async () => {
      const catalog = await api.resource("data/vehicle_catalog.json", { timeoutMs: 8000, retries: 1 });
      state.catalog = { ...(catalog && typeof catalog === "object" ? catalog : {}), brands: safeArray(catalog?.brands) };
    },
    regular: async () => { return setOptionalValue("regular", safeArray(await api.request("/listings?type=regular"))); },
    unique: async () => { const version = state.contentLoads.unique; const rows = await api.request("/listings?type=unique"); return version === state.contentLoads.unique ? setOptionalValue("unique", safeArray(rows)) : false; },
    training: async () => { const version = state.contentLoads.training; const rows = await api.request(state.me?.user.role === "admin" ? "/admin/training" : "/training"); return version === state.contentLoads.training ? setOptionalValue("training", safeArray(rows)) : false; },
    contentUnseen: async () => { await refreshContentBadges(); },
    trainingPurchases: async () => { return setOptionalValue("trainingPurchases", safeArray(await api.request("/training/mine"))); },
    profile: async () => {
      const changed = setOptionalValue("profile", await api.request("/profile"));
      if (state.me && state.profile?.wallet) state.me.wallet = state.profile.wallet;
      return changed;
    },
    advertisement: async () => { return setOptionalValue("advertisement", await api.request("/advertisement", { timeoutMs: 8000 })); },
    notifications: async () => { return setOptionalValue("notifications", safeArray(await api.request("/notifications"))); },
  };

  function setOptionalValue(key, value) {
    if (JSON.stringify(state[key]) === JSON.stringify(value)) return false;
    state[key] = value;
    return true;
  }

  // Short-lived read cache only. Financial commands always use the backend and
  // explicit refreshMarketplace() queues a fresh read after any older request.
  const navigationDataMaxAge = 15000;
  const optionalDataRequests = new Map();
  let optionalRenderFrame = null;
  const optionalRenderKeys = new Set();
  function scheduleOptionalRender(key) {
    optionalRenderKeys.add(key || "all");
    if (optionalRenderFrame !== null) return;
    optionalRenderFrame = window.requestAnimationFrame(() => {
      optionalRenderFrame = null;
      const keys = [...optionalRenderKeys]; optionalRenderKeys.clear();
      for (const key of keys.includes("all") ? Object.keys(optionalLoaders) : keys) {
        try {
          if (key === "regular" || key === "catalog") updateFilterOptions();
          renderAll([key]);
          state.renderFailures?.delete(key);
        } catch (error) {
          state.renderFailures ||= new Set(); state.renderFailures.add(key);
          state.failedOptional.add(key);
          const slot = optionalDataRequests.get(key); if (slot) slot.loadedAt = 0;
          reportClientError(`render_${key}`, error);
        }
      }
      updateSyncStatus();
    });
  }

  function loadOptionalKey(key, options = {}) {
    let slot = optionalDataRequests.get(key);
    if (!slot) { slot = { loadedAt: 0, promise: null, next: null }; optionalDataRequests.set(key, slot); }
    if (slot.promise) {
      if (!options.force) return slot.promise;
      // A mutation may have committed after the in-flight SELECT began. Wait
      // for it, then revalidate once; never let that old response be the last.
      slot.next ||= slot.promise.catch(() => {}).then(() => {
        slot.next = null;
        return loadOptionalKey(key);
      });
      return slot.next;
    }
    if (!options.force && options.maxAgeMs && slot.loadedAt && Date.now() - slot.loadedAt < options.maxAgeMs && !state.failedOptional.has(key)) return Promise.resolve();
    slot.promise = (async () => {
      try {
        const changed = await optionalLoaders[key]();
        slot.loadedAt = Date.now();
        state.failedOptional.delete(key);
        if (key === "regular") reportStartupStage("market_loaded");
        if (changed !== false || state.renderFailures?.has(key)) scheduleOptionalRender(key);
      } catch (error) {
        slot.loadedAt = 0;
        state.failedOptional.add(key);
        reportClientError(`optional_${key}`, error);
        throw error;
      } finally { slot.promise = null; }
    })();
    return slot.promise;
  }

  async function loadOptionalData(keys = Object.keys(optionalLoaders), options = {}) {
    if (!state.serverAvailable) return [];
    const tasks = [...new Set(keys)].map(key => loadOptionalKey(key, options));
    const results = await Promise.allSettled(tasks);
    updateSyncStatus();
    if (state.failedOptional.size && options.allowRecovery !== false && !state.optionalRecoveryUsed) {
      state.optionalRecoveryUsed = true;
      window.clearTimeout(optionalRecoveryTimer);
      optionalRecoveryTimer = window.setTimeout(() => void retryFailedOptional(), 4000);
    }
    return results;
  }

  async function retryFailedOptional() {
    const keys = [...state.failedOptional];
    if (!keys.length) return updateSyncStatus();
    elements.syncStatusText.textContent = "Восстанавливаем данные…";
    await loadOptionalData(keys, { allowRecovery: false });
  }

  async function refreshMarketplace() {
    if (!state.serverAvailable) return;
    state.contentSnapshots?.clear();
    state.contentLoads.unique += 1; state.contentLoads.training += 1;
    return await loadOptionalData(["regular", "unique", "training", "trainingPurchases", "profile", "advertisement"], { allowRecovery: false, force: true });
  }

  function hasTelegramLaunchHint() {
    return /tgWebApp(Data|Version|Platform)/.test(window.location.href);
  }

  function waitForTelegramSdk(timeoutMs) {
    return new Promise((resolve) => {
      const deadline = Date.now() + timeoutMs;
      const check = () => {
        telegram = window.Telegram?.WebApp || null;
        if (telegram?.initData || Date.now() >= deadline) return resolve(telegram);
        window.setTimeout(check, 100);
      };
      check();
    });
  }

function handleClick(event) {
  const target = event.target;
  if (target.closest("[data-deal-reminder]")) return void sendDealReminder(target.closest("button"));
  if (target.closest("[data-chat-help]")) return void openChatHelp();
  const profileAction = target.closest(".profile-main-actions > button");
  if (profileAction) selectProfileAction(profileAction);
  if (target.closest("[data-reload-help]")) return void loadHelpRules(true);
  if (target.closest("[data-retry-withdrawal-example]")) return void loadHelpWithdrawalExample(true);
  if (target.closest("[data-feedback-start]")) return void startFeedbackCampaign(target.closest("button"));
  if (target.closest("[data-feedback-stop]")) return void stopFeedbackCampaign(target.closest("button"));
  if (target.closest("[data-feedback-filter]")) { state.feedbackFilter=target.closest("button").dataset.feedbackFilter;return void loadAdminFeedback(); }
  if (target.closest("[data-feedback-seen]")) return void markFeedbackSeen(target.closest("button"));
  if (target.closest("[data-feedback-page]")) return void loadAdminFeedback(Number(target.closest("button").dataset.feedbackPage));
  if (target.closest("[data-feedback-refresh]")) return void loadAdminFeedback();
  const adminDealOpen = target.closest("[data-admin-deal-open]");
  if (adminDealOpen) return void openAdminDealControl(adminDealOpen.dataset.adminDealOpen);
  const adminDealAction = target.closest("[data-admin-deal-action]");
  if (adminDealAction) return void executeAdminDealControl(adminDealAction);
  const helpAnchor = target.closest("[data-help-anchor]");
  if (helpAnchor) {
    event.preventDefault();
    const article = document.getElementById(helpAnchor.dataset.helpAnchor);
    if (article) article.open = true;
    document.getElementById(helpAnchor.dataset.helpAnchor)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
    return;
  }
  if (target.closest("[data-refresh-account]")) return void refreshAccount(target.closest("button"));
  const ownedTraining = target.closest("[data-open-training-purchase]");
  if (ownedTraining) return void openTrainingPurchase(ownedTraining.dataset.openTrainingPurchase);
  const materialsOpen = target.closest("[data-open-training-materials]");
  if (materialsOpen) return void openPurchasedMaterials(materialsOpen);
  if (target.closest("[data-payment-done]")) return void goBack();
  if (target.closest("[data-payment-history]")) {
    void navigate("profile"); switchProfileTab("history"); return;
  }

  const navButton = target.closest("[data-nav-target]");
  if (navButton) {
    return void navigate(navButton.dataset.navTarget);
  }

  const copyGameId = target.closest("[data-copy-game-id]");
  if (copyGameId) return void copyBuyerGameId(copyGameId.dataset.copyGameId);
  if (target.closest("[data-copy-profile-id]") && state.me?.user.telegram_id != null) {
    return void copyBuyerGameId(String(state.me.user.telegram_id));
  }

  if (target.closest("[data-open-add]")) {
    return void accountSales.choose();
  }

  if (target.closest("[data-open-unique]")) {
    return void openListingForm("unique");
  }

  if (target.closest("[data-open-training]")) {
    return void openTrainingEditor();
  }

  if (target.closest("[data-open-topup]")) {
    return void openSecondary("topup");
  }

  if (target.closest("[data-open-withdraw]")) {
    return void openSecondary("withdraw");
  }

  if (target.closest("[data-open-support]")) {
    return void openSupport();
  }

  if (target.closest("[data-open-admin]")) {
    return void openAdminPanel();
  }

  if (target.closest("[data-open-frozen]")) {
    return void openFrozenDeals();
  }

  if (target.closest("[data-open-info]")) {
    return void openSecondary("help");
  }

  if (target.closest("[data-close-purchase]")) {
    return void closePurchaseFlow();
  }

  if (target.closest("[data-close-listing-offer]")) {
    elements.listingPageOffer.hidden = true;
    elements.listingPageOfferButton.hidden = false;
    return;
  }

  if (target.closest("[data-open-topup-info]")) {
    return void openDialog(
      document.getElementById("topupInfoModal")
    );
  }

  const topupAmount = target.closest("[data-topup-amount]");

  if (topupAmount) {
    const amount = Number(topupAmount.dataset.topupAmount);
    const input = document.getElementById("topupAmount");

    if (amount < 10 || amount > 1000) {
      return void notify("Сумма должна быть от 10 до 1000 Stars");
    }

    input.value = String(amount);
    renderTopupSelection();
    return;
  }

  if (
    target.closest("[data-ad-banner]") &&
    !state.advertisement?.link_url
  ) {
    event.preventDefault();
    return void notify("Для баннера не указана ссылка");
  }

  const backButton = target.closest("[data-back]");
  if (backButton) {
    return void goBack();
  }

    const closeDialog = target.closest("[data-close-dialog]");
    if (closeDialog) return void document.getElementById(closeDialog.dataset.closeDialog).close();
    const preset = target.closest("[data-price]");
    if (preset) return void selectPrice(preset);
    const listingLike = target.closest("[data-listing-like]");
    if (listingLike) return void toggleListingLike(listingLike.dataset.listingLike);
    const buyNow = target.closest("[data-buy-now]");
    if (buyNow) return void buyNowFlow(buyNow.dataset.buyNow);
    const chatListing = target.closest("[data-chat-listing]");
    if (chatListing) return void startConversation(chatListing.dataset.chatListing);
    const editListingButton = target.closest("[data-edit-listing]");
    if (editListingButton) return void editListing(editListingButton.dataset.editListing);
    const deleteListingButton = target.closest("[data-delete-listing]");
    if (deleteListingButton) return void deleteListing(deleteListingButton.dataset.deleteListing);
    const promoteListingButton = target.closest("[data-promote-listing]");
    if (promoteListingButton) return void promoteListing(promoteListingButton.dataset.promoteListing);
    const openListingButton = target.closest("[data-open-listing]");
    if (openListingButton) return void openListingDetails(openListingButton.dataset.openListing);
    const listingCard = target.closest("[data-listing-card]");
    if (listingCard && !target.closest("button,a,input,select,textarea,label")) {
      return void openListingDetails(listingCard.dataset.listingCard);
    }
    const profileTab = target.closest("[data-profile-tab]");
    if (profileTab) return void switchProfileTab(profileTab.dataset.profileTab);
    const activityTab = target.closest("[data-activity-tab]");
    if (activityTab) return void switchProfileTab(activityTab.dataset.activityTab);
    const profileSection = target.closest("[data-profile-section]");
    if (profileSection) return void toggleProfileSection(profileSection.dataset.profileSection);
    const conversationButton = target.closest("[data-open-conversation]");
    if (conversationButton) {
      return void openConversation(conversationButton.dataset.openConversation);
    }
    const dealChatButton = target.closest("[data-open-deal-chat]");
    if (dealChatButton) return void openDealConversation(dealChatButton.dataset.openDealChat);
    const dealThreadButton = target.closest("[data-open-deal-thread]");
    if (dealThreadButton) return void openConversation(
      dealThreadButton.dataset.openDealThread,
      null,
      "profile",
      dealThreadButton.dataset.dealId || null,
    );

    const hideConversationButton = target.closest("[data-hide-conversation]");
    if (hideConversationButton) {
      return void hideConversation(
        hideConversationButton.dataset.hideConversation
      );
    }

    const dealAction = target.closest("[data-deal-action]");
    if (dealAction) return void runDealAction(dealAction.dataset.dealAction);
    const adminWithdrawal = target.closest("[data-withdrawal-action]");
    if (adminWithdrawal) return void adminWithdrawalAction(adminWithdrawal);
    const cancelWithdrawal = target.closest("[data-cancel-withdrawal]");
    if (cancelWithdrawal) return void cancelOwnWithdrawal(cancelWithdrawal.dataset.cancelWithdrawal);
    const financialHistory = target.closest("[data-financial-history]");
    if (financialHistory) return void loadAdminFinancialHistory(financialHistory.dataset.financialHistory);
    const offerAction = target.closest("[data-offer-action]");
    if (offerAction) return void runOfferAction(offerAction);
    if (target.closest("[data-new-offer]")) return void createOffer();
    const trainingOpen = target.closest("[data-open-training-product]");
    if (trainingOpen) return void openTrainingProduct(trainingOpen.dataset.openTrainingProduct);
    const trainingBuy = target.closest("[data-buy-training]");
    if (trainingBuy) return void buyTrainingProduct(trainingBuy.dataset.buyTraining);
    const trainingEdit = target.closest("[data-edit-training]");
    if (trainingEdit) return void openTrainingEditor(trainingEdit.dataset.editTraining);
    const trainingDelete = target.closest("[data-delete-training]");
    if (trainingDelete) return void deleteTrainingProduct(trainingDelete.dataset.deleteTraining);
    const trainingFilter = target.closest("[data-training-filter]");
    if (trainingFilter) return void loadAdminTraining(trainingFilter.dataset.trainingFilter);
    const trainingAdminAction = target.closest("[data-training-admin-action]");
    if (trainingAdminAction) return void runTrainingAdminAction(trainingAdminAction);
    const trainingPurchaseAction = target.closest("[data-training-purchase-action]");
    if (trainingPurchaseAction) return void updatePersonalTrainingStatus(trainingPurchaseAction);
    const trainingOrderFilter = target.closest("[data-training-order-filter]");
    if (trainingOrderFilter) { state.adminTrainingOrderFilter = trainingOrderFilter.dataset.trainingOrderFilter; renderAdminTrainingOrders(); return; }
    const trainingNotify = target.closest("[data-training-notify]");
    if (trainingNotify) return void retryPersonalTrainingNotification(trainingNotify);
    const trainingAdminRedeliver = target.closest("[data-training-admin-redeliver]");
    if (trainingAdminRedeliver) return void adminRedeliverTraining(trainingAdminRedeliver);
    const trainingBuyerChat = target.closest("[data-training-buyer-username]");
    if (trainingBuyerChat) {
      const url = `https://t.me/${encodeURIComponent(trainingBuyerChat.dataset.trainingBuyerUsername)}`;
      return void (telegram?.openTelegramLink ? telegram.openTelegramLink(url) : window.open(url, "_blank", "noopener"));
    }
    const trainingMaterialAction = target.closest("[data-training-material-action]");
    if (trainingMaterialAction) return void runTrainingMaterialAction(trainingMaterialAction);
    const inboxUpload = target.closest("[data-training-inbox-upload]");
    if (inboxUpload) return void selectTrainingInboxUpload(inboxUpload.dataset.trainingInboxUpload);
    const redeliverTraining = target.closest("[data-training-redeliver]");
    if (redeliverTraining) return void redeliverTrainingMaterials(redeliverTraining);
    if (target.closest("[data-close-training-detail]")) return void closeAdminTrainingDetail();
    const adminTab = target.closest("[data-admin-tab]");
    if (adminTab) return void switchAdminTab(adminTab.dataset.adminTab, true);
    const userAction = target.closest("[data-admin-user-action]");
    if (userAction) return void adminUserAction(userAction);
    const paymentRetry = target.closest("[data-payment-retry]");
    if (paymentRetry) return void checkStarPaymentStatus(paymentRetry.dataset.paymentRetry);
    const balanceDirection = target.closest("[data-balance-direction]");
    if (balanceDirection) return void setAdminBalanceDirection(balanceDirection.dataset.balanceDirection);
    const listingAction = target.closest("[data-admin-listing-action]");
    if (listingAction) return void adminListingAction(listingAction);
    const supportReply = target.closest("[data-support-reply]");
    if (supportReply) return void replySupportTicket(supportReply.dataset.supportReply, supportReply.dataset.adminReply === "true");
    const supportStatus = target.closest("[data-support-status]");
    if (supportStatus) return void setSupportTicketStatus(supportStatus.dataset.ticketId, supportStatus.dataset.supportStatus);
    const supportFilter = target.closest("[data-support-filter]");
    if (supportFilter) return void loadAdminSupport(supportFilter.dataset.supportFilter);
    const supportResolution = target.closest("[data-support-resolution]");
    if (supportResolution) return void resolveSupportCase(supportResolution);
  }

  function updateSafeAreas() {
    for (const edge of ["top", "bottom", "left", "right"]) {
      const value = Math.max(0, Number(telegram?.safeAreaInset?.[edge] || 0))
        + Math.max(0, Number(telegram?.contentSafeAreaInset?.[edge] || 0));
      document.documentElement.style.setProperty("--app-safe-" + edge, value + "px");
    }
  }

  function getMorePages() {
    morePages ||= window.AutoFlowMore.create({
      api, notify: notifyToast, navigate: openSecondary,
      createRequestId,
      topup: () => openSecondary("topup"), support: openSupport,
      userId: () => state.me?.user.id,
      async refreshWallet() { state.me = await api.request("/me"); renderBalance(); renderUser(); },
    });
    return morePages;
  }
  function getGameServices() {
    gameServices ||= window.AutoFlowGameServices.create({
      api, notify: notifyToast, createRequestId, userId: () => state.me?.user.id,
      topup: () => openSecondary("topup"),
      async refreshWallet() { state.me = await api.request("/me"); renderBalance(); renderUser(); },
    });
    return gameServices;
  }
  function syncReferralsPage(viewName) {
    if (!referralsPage && viewName === "referrals") {
      referralsPage = window.AutoFlowReferrals.create({
        api, notify: notifyToast,
        async refreshWallet() {
          state.me = await api.request("/me");
          renderBalance();
          renderUser();
        },
      });
    }
    referralsPage?.setActive(viewName === "referrals");
  }

  async function goBack() {
    if (listingDetail.dismiss()) return;
    if (vipPinning?.dismiss()) return;
    if (accountSales.dismiss()) return;
    if (window.AutoFlowChatMedia?.dismiss()) return;
    if (window.AutoFlowDealConfirmation.dismiss()) return;
    if (referralsPage?.dismiss()) return;
    if (morePages?.dismiss()) return;
    if (gameServices?.dismiss()) return;
    if (state.currentView === "game-services" && gameServices?.back()) return;
    const publicationModal = document.querySelector("dialog.publication-modal[open]");
    if (publicationModal) { publicationModal.dispatchEvent(new Event("cancel", { cancelable: true })); return; }
    if (elements.purchaseModal?.open) { await closePurchaseFlow(); return; }
    if (primaryViews.has(state.currentView) || Date.now() < state.backBlockedUntil) return;
    state.backBlockedUntil = Date.now() + 450;
    const entry = state.navigationStack.pop();
    if (entry?.view === "listing-detail" && entry.listingId) {
      const sourceView = state.currentView, sourceVersion = state.navigationVersion;
      if (!await openListingDetails(entry.listingId, { back: true, restore: entry }) && state.currentView === sourceView && state.navigationVersion === sourceVersion) state.navigationStack.push(entry);
      return;
    }
    const fallback = ["training-detail", "training-editor"].includes(state.currentView) ? "training" : "profile";
    if (entry?.conversation) state.currentConversation = entry.conversation;
    await navigate(entry?.view || fallback, { back: true, restore: entry });
    if (entry?.view === "deal-chat" && entry.conversation?.id) await openConversation(entry.conversation.id, null, null, entry.conversation.deal?.id);
  }

  function syncBackNavigation() {
    const internal = !primaryViews.has(state.currentView);
    document.querySelectorAll("[data-back]").forEach(button => {
      button.hidden = primaryViews.has(button.closest("[data-view]")?.dataset.view);
    });
    safeTelegramCall("back-visibility", () => {
      if (internal) telegram?.BackButton?.show?.();
      else telegram?.BackButton?.hide?.();
    });
  }

  async function navigate(viewName, options = {}) {
    // Preserve old links without keeping removed navigation screens.
    if (viewName === "settings") viewName = "profile";
    const next = elements.views.find((view) => view.dataset.view === viewName);
    if (!next) return;
    // A newly opened screen must not inherit another screen's double-Back guard.
    if (!options.back) state.backBlockedUntil = 0;
    if (viewName !== "listing-detail") accountSales.pauseVideos();
    if (viewName !== "listing-detail") listingDetail.leave();
    state.navigationVersion = (state.navigationVersion || 0) + 1;
    const transition = { from: state.currentView, to: viewName, phase: "requested", at: Math.round(performance.now()) };
    state.navigationTrace ||= []; state.navigationTrace.push(transition);
    if (state.navigationTrace.length > 12) state.navigationTrace.shift();
    selectProfileAction();
    if (state.currentView === "deal-chat" && viewName !== "deal-chat") {
      window.AutoFlowSellerDeal.stop();
      window.AutoFlowChatMedia?.leave();
      // Media URLs/observers are released on leaving; do not reuse detached
      // thumbnail state when opening the very same conversation again.
      elements.dealMessages.dataset.scope="";
      document.body.classList.remove("seller-chat-open");
      saveChatDraft();
      state.chatOpening = (state.chatOpening || 0) + 1;
      releaseChatPresence();
      window.clearInterval(state.dealTimerId);
      state.dealTimerId = null;
    }
    if (viewName !== state.currentView && !options.back) {
      if (primaryViews.has(viewName)) state.navigationStack = [];
      else state.navigationStack.push(state.currentView === "listing-detail" ? listingNavigationEntry() : {
        view: state.currentView,
        conversation: state.currentView === "deal-chat" ? state.currentConversation : null,
        listingId: state.selectedListing?.id,
        scrollY: window.scrollY,
      });
    }
    state.currentView = viewName;
    document.body.classList.toggle("chat-open", viewName === "deal-chat");
    if (viewName !== "deal-chat") document.body.classList.remove("deal-details-required");
    document.body.classList.toggle("admin-open", viewName === "admin");
    document.body.classList.toggle("profile-open", viewName === "profile");
    document.body.classList.toggle("more-open", ["referrals", "seller-vip", "game-services"].includes(viewName));
    document.body.classList.toggle("more-menu-open", viewName === "more");
    document.body.classList.toggle("car-detail-open", viewName === "listing-detail" && state.selectedListing?.product_kind !== "account");
    document.body.classList.toggle("listing-native-back", Boolean(telegram?.initData && telegram?.BackButton?.show));
    elements.views.forEach((view) => {
      const active = view === next;
      view.hidden = !active;
      view.classList.toggle("is-active", active);
    });
    const navView = ["referrals", "seller-vip", "about", "game-services"].includes(viewName) ? "more" : ["add", "account-editor", "deal-chat", "listing-detail"].includes(viewName) ? "market" : ["training-detail", "training-editor", "training-purchase"].includes(viewName) ? "training" : ["wallet", "topup", "withdraw", "admin", "support", "activity", "help"].includes(viewName) ? "profile" : viewName;
    elements.navButtons.forEach((button) => {
      const active = button.dataset.navTarget === navView;
      button.classList.toggle("is-active", active);
      active ? button.setAttribute("aria-current", "page") : button.removeAttribute("aria-current");
    });
    elements.shell.classList.toggle("is-focused", ["more", "about", "add", "account-editor", "wallet", "topup", "profile", "deal-chat", "withdraw", "support", "training-editor", "training-detail", "listing-detail", "admin", "training-purchase", "help", "activity"].includes(viewName));
    transition.phase = "visible";
    // Commit the visible destination before initializing or refreshing a section.
    try {
    if (viewName === "help") void loadHelpRules();
    const viewEvent = { market: "market_viewed", training: "training_list_view", topup: "topup_screen_opened", support: "support_opened" }[viewName];
    if (viewEvent) track(viewEvent);
    if (viewName === "deal-chat") updateChatViewport();
    if (viewName === "withdraw") void loadWithdrawalBalance();
    updateFloatingChatVisibility();
    syncReferralHeader(["referrals", "seller-vip", "game-services"].includes(viewName));
    syncReferralsPage(viewName);
    if (window.AutoFlowMore) getMorePages().setActive(viewName);
    if (window.AutoFlowGameServices) getGameServices().setActive(viewName);
    syncBackNavigation();
    if (viewName === "profile") switchProfileTab("listings");
    if (viewName === "add") void loadPublicationOptions();
    if (viewName === "admin") void loadPublicationAdmin();
    window.scrollTo({ top: options.restore?.scrollY || 0, behavior: options.restore || primaryViews.has(viewName) || viewName === "listing-detail" ? "instant" : "smooth" });
    observeVisibleListingCards();
    transition.phase = "initialized";
    } catch (error) {
      transition.phase = "initialization_failed";
      reportClientError(`navigation_${viewName}`, error);
      elements.syncStatus.hidden = false;
      elements.syncStatusText.textContent = "Экран открыт, но часть данных не загрузилась. Попробуйте обновить данные.";
    }
    if (state.serverAvailable && ["market", "unique", "training", "profile", "activity", "wallet"].includes(viewName)) {
      const loading = ["unique", "training"].includes(viewName) ? openContentSection(viewName)
        : loadOptionalData(["profile", "activity", "wallet"].includes(viewName) ? ["profile"] : ["regular"], { allowRecovery: false, maxAgeMs: navigationDataMaxAge });
      void loading.catch(error => {
        reportClientError(`navigation_${viewName}`, error);
        state.failedOptional.add(viewName); updateSyncStatus();
      });
    }
  }

  async function openContentSection(section) {
    state.contentTasks ||= new Map();
    state.contentSnapshots ||= new Map();
    if (state.contentTasks.has(section)) return state.contentTasks.get(section);
    const cached = state.contentSnapshots.get(section);
    if (cached && Date.now() - cached.loadedAt < navigationDataMaxAge
        && Number(state.contentUnseen[section]?.marker || 0) <= cached.marker) return;
    const version = ++state.contentLoads[section];
    state.contentSyncVersion += 1; state.contentLoading += 1;
    const task = (async () => { try {
      const snapshot = await api.request(`/content/${section}/snapshot`);
      if (state.currentView !== section || state.contentLoads[section] !== version || document.hidden) return;
      if (!Array.isArray(snapshot.items) || !Number.isSafeInteger(snapshot.marker)) throw new Error("Не удалось загрузить каталог");
      setOptionalValue(section, snapshot.items); state.failedOptional.delete(section);
      renderAll([section]); updateSyncStatus();
      // Acknowledge only the exact server snapshot rendered in the still-open section.
      const result = await api.request(`/content/${section}/mark-seen`, {
        method: "POST", body: JSON.stringify({ marker: snapshot.marker }),
      });
      state.contentSyncVersion += 1;
      if (state.contentLoads[section] === version) {
        state.contentSnapshots.set(section, {marker: snapshot.marker, loadedAt: Date.now()});
        state.contentUnseen[section] = result; renderContentBadges();
      }
      if (section === "training") void loadOptionalData(["trainingPurchases"], { allowRecovery: false, maxAgeMs: navigationDataMaxAge });
    } catch (error) {
      state.failedOptional.add(section); updateSyncStatus(); throw error;
    } finally { state.contentLoading -= 1; state.contentTasks.delete(section); } })();
    state.contentTasks.set(section, task);
    return task;
  }

  async function refreshContentBadges() {
    if (!state.serverAvailable || document.hidden || state.contentLoading || state.contentBadgeLoading) return;
    state.contentBadgeLoading = true;
    const version = ++state.contentSyncVersion;
    state.contentRefreshAt = Date.now();
    try {
      const result = await api.request("/content/unseen");
      if (version === state.contentSyncVersion) { state.contentUnseen = result; renderContentBadges(); }
    } catch (_) {
      // A failed sync must not clear or fabricate unread state.
    } finally { state.contentBadgeLoading = false; }
  }
  async function refreshUnreadMessages() {
  if (!state.serverAvailable || document.hidden || state.messagePollingBusy) return;
  state.messagePollingBusy = true;
  if (Date.now() - state.contentRefreshAt >= 15000) void refreshContentBadges();

  try {
    const summary = await api.request("/conversations/unread-summary");
    state.messagePollingFailureReported = false;

    const previousTotal = state.totalUnread;

    state.totalUnread = Number(summary.total_unread || 0);
    state.unreadConversations = summary.conversations || [];

    renderUnreadBadge();
    if (["profile", "activity"].includes(state.currentView)) {
      if (state.totalUnread !== previousTotal) await loadOptionalData(["profile"], { allowRecovery: false, force: true });
      if (["profile", "activity"].includes(state.currentView)) {
        renderConversations(state.profile?.conversations || []);
        renderDeals(state.profile?.deal_threads || []);
      }
    }

    if (state.totalUnread > previousTotal) {
      showNewMessageNotification();
    }

    if (
      state.currentView === "deal-chat" &&
      state.currentConversation?.id
    ) {
      await refreshOpenConversation();
    }
  } catch (error) {
    if (state.currentView === "deal-chat") setChatConnection("Нет соединения. Переписка восстановится автоматически.");
    if (!state.messagePollingFailureReported) {
      state.messagePollingFailureReported = true;
      reportClientError("message_polling", error);
    }
  } finally { state.messagePollingBusy = false; }
}

  function renderUnreadBadge() {
  const count = state.totalUnread;

  elements.chatUnreadBadge.textContent =
    count > 9 ? "9+" : String(count);

  elements.chatUnreadBadge.hidden = count === 0;
  for (const [selector, type] of [['[data-profile-tab="deals"]', null], ['[data-activity-tab="chats"]', "dialog"], ['[data-activity-tab="deals"]', "deal"]]) {
    const button = document.querySelector(selector);
    if (!button) continue;
    let badge = button.querySelector(".conversation-unread");
    const unread = type === null ? count : state.unreadConversations.filter(item => (item.conversation_type || "dialog") === type)
      .reduce((sum, item) => sum + Number(item.unread_count || 0), 0);
    if (!unread) { badge?.remove(); continue; }
    if (!badge) { badge = document.createElement("span"); badge.className = "conversation-unread"; button.append(badge); }
    badge.textContent = unread > 9 ? "9+" : String(unread);
  }
}

  function showNewMessageNotification() {
  elements.chatNotificationText.textContent =
    state.totalUnread === 1
      ? "Вам пришло новое сообщение"
      : `У вас ${state.totalUnread} непрочитанных сообщений`;

  elements.chatNotification.hidden = false;

  window.clearTimeout(showNewMessageNotification.timeoutId);

  showNewMessageNotification.timeoutId = window.setTimeout(() => {
    elements.chatNotification.hidden = true;
  }, 4000);
}

  async function refreshOpenConversation() {
  const conversationId = state.currentConversation?.id;

  if (!conversationId) return;

  const dealId = state.currentConversation?.deal?.id;
  const opening = state.chatOpening;
  const syncScope = `${conversationId}:${dealId || ""}:${opening}`;
  if (state.chatSyncBusy === syncScope) return;
  state.chatSyncBusy = syncScope;
  try {
  const messageQuery = new URLSearchParams();
  messageQuery.set("include_receipts", "true");
  if (dealId) messageQuery.set("deal_id", dealId);
  const last = state.messages.filter(item => !item.local_status).at(-1);
  if (last) messageQuery.set("after", last.id);
  const messagePath = `/conversations/${conversationId}/messages?${messageQuery}`;
  let readIds = [];
  const [messagesResult, dealResult] = await Promise.allSettled([
    api.request(messagePath, {onResponse: response => {try {readIds=JSON.parse(response.headers.get("X-Chat-Read-Ids") || "[]");}catch(_){}}}),
    api.request(`/conversations/${conversationId}${dealId ? `?deal_id=${encodeURIComponent(dealId)}` : ""}`),
  ]);
  if (state.currentView !== "deal-chat" || state.currentConversation?.id !== conversationId || (state.currentConversation?.deal?.id || null) !== (dealId || null) || state.chatOpening!==opening) return;
  if (messagesResult.status === "rejected") {
    setChatConnection("Нет соединения. Переписка восстановится автоматически.");
    if (Number(messagesResult.reason?.status) === 409) return closeDealChat();
    throw messagesResult.reason;
  }
  setChatConnection("");
  const incoming = safeArray(messagesResult.value);
  const readSet = new Set(readIds);
  const messages = mergeChatMessages(state.messages, incoming).map(message=>readSet.has(message.id)&&!message.is_read?{...message,is_read:true}:message);
  const dealDetails = dealResult.status === "fulfilled" ? dealResult.value : null;
  if (dealResult.status === "rejected" && Number(dealResult.reason?.status) === 409) return closeDealChat();
  const offersChanged = dealDetails && JSON.stringify(dealDetails.offers) !== JSON.stringify(state.currentConversation.offers);

  const oldLastMessageId = state.messages.length ? state.messages[state.messages.length - 1]?.id : null;
  const newLastMessageId = messages.length ? messages[messages.length - 1]?.id : null;

  const previousDeal = state.currentConversation?.deal;
  const refreshedDeal = dealDetails?.deal || null;
  const dealChanged = refreshedDeal && (
    previousDeal?.status !== refreshedDeal.status ||
    previousDeal?.buyer_game_id !== refreshedDeal.buyer_game_id ||
    previousDeal?.seller_delivery_deadline !== refreshedDeal.seller_delivery_deadline ||
    previousDeal?.seller_accepted_at !== refreshedDeal.seller_accepted_at
  );
  if (refreshedDeal) state.currentConversation.deal = refreshedDeal;
  if (dealDetails) state.currentConversation = dealDetails;
  if (dealChanged && ["completed","cancelled"].includes(refreshedDeal?.status)) void loadOptionalData(["profile"],{force:true,allowRecovery:false});

  if (oldLastMessageId !== newLastMessageId || dealChanged || offersChanged || JSON.stringify(messages) !== JSON.stringify(state.messages)) {
    state.messages = messages;
    renderConversation();
  }

  await markConversationRead(conversationId, dealId);
  } finally { if(state.chatSyncBusy===syncScope)state.chatSyncBusy=null; }
}

  async function markConversationRead(conversationId, dealId = null) {
  if (document.hidden || state.currentView !== "deal-chat" || state.currentConversation?.id !== conversationId || (state.currentConversation?.deal?.id||null)!==(dealId||null)) return;
  const scope = `${conversationId}:${dealId || ""}`;
  if(state.chatPresenceScope!==scope || Date.now()-(state.chatPresenceSentAt||0)>15000){await api.request(`/conversations/${conversationId}/presence`, { method: "POST" });state.chatPresenceScope=scope;state.chatPresenceSentAt=Date.now();}
  if (!chatAtBottom()) return;
  if (state.currentView!=="deal-chat" || state.currentConversation?.id!==conversationId || (state.currentConversation?.deal?.id||null)!==(dealId||null))return;
  const through = state.messages.filter(item => !item.local_status).at(-1)?.id;
  if (!through) return;
  if(state.chatReadThrough===`${scope}:${through}`)return;
  const query = new URLSearchParams({ through_message_id: through });
  if (dealId) query.set("deal_id", dealId);
  await api.request(
    `/conversations/${conversationId}/read?${query}`,
    { method: "POST" }
  );
  state.chatReadThrough=`${scope}:${through}`;

  const summary = await api.request("/conversations/unread-summary");
  state.unreadConversations = summary.conversations || [];
  state.totalUnread = Number(summary.total_unread || 0);

  renderUnreadBadge();
}

  function releaseChatPresence() {
    const id = state.currentConversation?.id;
    if (!id) return;
    void api.request(`/conversations/${id}/presence?visible=false`, { method: "POST" })
      .catch(error => { if (![404, 409].includes(Number(error.status))) reportClientError("chat_presence_release", error); });
  }

  function startMessagePolling() {
  if (state.messagePollingId) {
    window.clearInterval(state.messagePollingId);
  }

  refreshUnreadMessages();

  state.messagePollingId = window.setInterval(
    refreshUnreadMessages,
    4000
  );
  }

  function updateFloatingChatVisibility() {
  const visibleViews = ["market", "unique", "training", "profile"];
  const shouldShow = visibleViews.includes(state.currentView);

  elements.floatingChatButton.hidden = !shouldShow;
}

  async function openFloatingChat() {
  elements.chatNotification.hidden = true;

  if (state.unreadConversations.length === 1) {
    await openConversation(
      state.unreadConversations[0].conversation_id
    );
    return;
  }

  await navigate("profile");
  switchProfileTab("chats");
  }
  function openSecondary(viewName) {
    state.previousView = ["add", "topup", "deal-chat", "withdraw", "support", "training-editor", "training-detail", "listing-detail", "admin"].includes(state.currentView) ? "market" : state.currentView;
    navigate(viewName);
  }

  function openListingForm(mode) {
    if (mode === "unique" && state.me?.user.role !== "admin") return notify("Только администратор может создавать уникальные машины");
    state.listingMode = mode;
    state.editingListingId = null;
    state.pendingListingRequestId = null;
    state.photoFiles = [];
    elements.carForm.reset();
    renderListingGameSelection();
    renderPhotoPreviews();
    document.getElementById("listingType").value = mode;
    document.getElementById("addTitle").textContent = mode === "unique" ? "Добавить уникальную машину" : "Добавить автомобиль";
    document.getElementById("publicationNote").textContent = mode === "unique" ? "Уникальная машина публикуется администратором бесплатно." : "Загружаем условия публикации…";
    configurePromotionOption(mode === "unique");
    void loadImagePolicy();
    elements.carForm.elements.promote_for_24h.checked = true;
    openSecondary("add");
  }

  async function configurePromotionOption(freeAdminPromotion) {
    document.getElementById("promoteLabel").textContent = "✨ Закрепить объявление";
    document.getElementById("promotePrice").textContent = freeAdminPromotion ? "Бесплатно" : "Загружаем тариф…";
    try {
      const quote = await api.request("/vip/quote");
      document.getElementById("promotePrice").textContent = freeAdminPromotion ? "Бесплатно" : `${formatNumber(quote.cost_af)} AF`;
      document.getElementById("promotionNote").textContent = `Объявление будет находиться выше остальных в течение ${quote.duration_hours} часов.`;
    } catch { document.getElementById("promotionNote").textContent = "Стоимость и срок будут проверены перед оплатой."; }
  }

  async function chooseInitialPromotion() {
    if (vipPinning) {
      const choice = await vipPinning.chooseInitial();
      if (choice !== null && choice !== "paid") return choice === "cancel" ? false : { vipHours: choice };
    }
    const modal = document.getElementById("promotionChoiceModal");
    const paid = document.getElementById("promotionChoicePaid");
    const free = document.getElementById("promotionChoiceFree");
    const quote = await api.request("/vip/quote");
    modal.querySelector("p").textContent = `Ваше объявление будет показываться выше остальных в течение ${quote.duration_hours} часов.`;
    modal.querySelector(".purchase-modal__amount").textContent = `${formatNumber(quote.cost_af)} AF`;
    paid.textContent = `Закрепить за ${formatNumber(quote.cost_af)} AF`;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (choice) => {
        if (settled) return;
        settled = true;
        paid.removeEventListener("click", choosePaid);
        free.removeEventListener("click", chooseFree);
        modal.removeEventListener("cancel", chooseFree);
        if (modal.open) modal.close();
        resolve(choice);
      };
      const choosePaid = () => finish(true);
      const chooseFree = (event) => { event?.preventDefault?.(); finish(false); };
      paid.addEventListener("click", choosePaid);
      free.addEventListener("click", chooseFree);
      modal.addEventListener("cancel", chooseFree);
      openDialog(modal);
    });
  }

  async function openSupport() {
    document.getElementById("accountSupportReason")?.remove();
    delete elements.supportForm.dataset.accountCase;
    delete elements.supportForm.dataset.closedAccountCase;
    if (state.currentView.startsWith("training") && state.selectedTraining?.id) track("training_support_opened", state.selectedTraining.id);
    elements.supportForm.elements.deal_id.value = "";
    elements.supportForm.elements.topic.closest("label").hidden = false;
    elements.supportForm.elements.screenshot.required = false;
    document.getElementById("supportScreenshotLabel").textContent = "Скриншот, не более одного";
    document.getElementById("supportDealContext").hidden = true;
    elements.supportForm.reset();
    elements.supportForm.hidden = true;
    elements.supportForm.dataset.caseMode = "general";
    openSecondary("support");
    if (!state.serverAvailable) return;
    try {
      await loadSupportCategories();
      state.supportTickets = await api.request("/support/tickets");
      renderSupportTickets();
    } catch (error) { notify(error.message); }
  }

  async function loadSupportCategories() {
    const categories = await api.request("/support/categories");
    state.supportCategories = categories;
    const form = elements.supportForm;
    const select = form.elements.topic;
    select.replaceChildren(new Option("Выберите тему обращения", ""), ...categories.map(item => new Option(`${item.icon} ${item.label}`, item.key)));
    let picker = document.getElementById("supportCategoryPicker");
    if (!picker) { picker = document.createElement("section"); picker.id = "supportCategoryPicker"; picker.className = "support-category-picker"; form.before(picker); }
    picker.hidden = false; picker.replaceChildren();
    const title = document.createElement("h2"); title.textContent = "Выберите тему обращения"; picker.append(title);
    for (const item of categories) {
      const button = document.createElement("button"); button.type = "button"; button.textContent = `${item.icon} ${item.label}`;
      button.onclick = () => { select.value = item.key; form.hidden = false; picker.hidden = true; void updateSupportOrderChoice(); };
      picker.append(button);
    }
    select.onchange = () => void updateSupportOrderChoice();
    let label = document.getElementById("supportOrderChoice");
    if (!label) {
      label = document.createElement("label"); label.id = "supportOrderChoice"; label.hidden = true; label.append(document.createTextNode("Заказ (необязательно)"));
      const orders = document.createElement("select"); orders.name = "linked_deal_id"; label.append(orders); select.closest("label").after(label);
    }
    label.hidden = true;
  }

  async function updateSupportOrderChoice() {
    const form = elements.supportForm;
    const topic = form.elements.topic.value;
    const related = state.supportCategories?.find(item => item.key === topic)?.deal_related;
    const label = document.getElementById("supportOrderChoice");
    if (!label) return;
    label.hidden = !related;
    const select = form.elements.linked_deal_id;
    select.replaceChildren(new Option("Без привязки к заказу", ""));
    if (!related) return;
    try {
      const orders = await api.request("/deals");
      if (form.elements.topic.value !== topic) return;
      for (const order of orders) select.append(new Option(`Заказ №${order.id.slice(0, 8)} · ${formatNumber(order.price_af_coins)} AF`, order.id));
    } catch (error) { notify("Не удалось загрузить заказы. Обращение можно отправить без привязки."); }
  }

  async function openAdminPanel() {
    const access = adminTabs();
    if (!access.length) return notify("Требуется роль сотрудника");
    window.AutoFlowAdmin.mount();
    document.querySelectorAll("[data-admin-tab]").forEach(button => { button.hidden = !access.includes(button.dataset.adminTab); });
    openSecondary("admin");
    await switchAdminTab(access.includes("overview") ? "overview" : "support", true);
  }

  function adminTabs() {
    return state.me?.admin_access?.tabs || (state.me?.user.role === "admin" ? ["overview", "analytics", "users", "training", "listings", "deals", "withdrawals", "support", "audit", "advertisement", "broadcasts", "feedback", "seller-vip", "game-services"] : []);
  }

  async function loadAdminPlatformSummary() {
    const summary = await api.request("/admin/platform-financial-summary");
    let card = document.getElementById("adminPlatformSummary");
    if (!card) {
      card = document.createElement("div");
      card.id = "adminPlatformSummary";
      card.className = "admin-platform-summary";
      const usersPanel = document.querySelector('[data-admin-panel="users"]');
      const balancePanel = usersPanel?.querySelector(".admin-balance-panel");
      if (balancePanel) balancePanel.insertAdjacentElement("afterend", card);
    }
    if (!card) return;
    const title = document.createElement("strong");
    title.textContent = "Комиссия платформы";
    const amount = document.createElement("b");
    amount.textContent = `+${formatNumber(summary.platform_commission_af_coins)} AF`;
    const note = document.createElement("small");
    note.textContent = `${Number(summary.completed_deals || 0)} завершённых сделок · отдельный учёт платформы`;
    card.replaceChildren(title, amount, note);
    const accounts = document.createElement("small"); accounts.textContent = `Успешно продано аккаунтов: ${Number(summary.completed_account_sales || 0)}`; card.append(accounts);
  }

  function applyRole() {
    const isAdmin = state.me?.user.role === "admin";
    document.querySelectorAll("[data-admin-only]").forEach((element) => { element.hidden = !isAdmin; });
    document.querySelectorAll("[data-open-admin]").forEach(element => { element.hidden = !adminTabs().length; });
  }

  function renderAll(keys = null) {
    const changed = key => !keys || keys.includes(key);
    const listingSections = ["regular", "unique"].filter(changed);
    if (listingSections.length) renderListings(listingSections);
    if (changed("training") || changed("trainingPurchases")) renderTraining();
    if (changed("profile")) { renderProfile(); renderBalance(); }
    if (changed("advertisement")) renderAdvertisement();
    if (changed("contentUnseen")) renderContentBadges();
  }

  function renderContentBadges() {
    [["training", elements.trainingContentBadge], ["unique", elements.uniqueContentBadge]].forEach(([section, badge]) => {
      if (!badge) return;
      const count = Math.max(0, Number(state.contentUnseen?.[section]?.unseen_count || 0));
      badge.hidden = count === 0;
      badge.textContent = count > 99 ? "99+" : String(count);
      badge.parentElement?.setAttribute("aria-label", count ? `${count} новых` : "Новых публикаций нет");
    });
  }

  function renderAdvertisement() {
    const advertisement = state.advertisement;
    const visible = Boolean(advertisement?.is_active && advertisement.image_url);
    elements.marketAdvertisement.hidden = !visible;
    if (!visible) {
      elements.marketAdvertisement.removeAttribute("href");
      elements.marketAdvertisementImage.removeAttribute("src");
      return;
    }
    elements.marketAdvertisementImage.src = absoluteMediaUrl(advertisement.image_url);
    if (advertisement.link_url) elements.marketAdvertisement.href = advertisement.link_url;
    else elements.marketAdvertisement.removeAttribute("href");
  }

  function getFilteredRegular() {
    const brand = elements.brandFilter.value;
    const game = elements.marketGameFilter.value;
    const hasMinPrice = elements.priceMinFilter.value !== "";
    const hasMaxPrice = elements.priceMaxFilter.value !== "";
    const minPrice = hasMinPrice ? Number(elements.priceMinFilter.value) : null;
    const maxPrice = hasMaxPrice ? Number(elements.priceMaxFilter.value) : null;
    const pricesInvalid = (minPrice !== null && minPrice < 0) || (maxPrice !== null && maxPrice < 0)
      || (minPrice !== null && maxPrice !== null && minPrice > maxPrice);
    elements.priceMinFilter.setAttribute("aria-invalid", String(pricesInvalid));
    elements.priceMaxFilter.setAttribute("aria-invalid", String(pricesInvalid));
    const minPower = Number(elements.powerFilter.value || 0);
    const minSpeed = Number(elements.speedFilter.value || 0);
    if (pricesInvalid) return [];
    return state.regular.filter((listing) => {
      if (marketProductKind && (listing.product_kind || "car") !== marketProductKind) return false;
      if (game && listing.game_version !== game) return false;
      if (brand && listing.brand !== brand) return false;
      if (minPower && Number(listing.power_hp) < minPower) return false;
      if (minSpeed && Number(listing.max_speed_kph) < minSpeed) return false;
      if (minPrice !== null && Number(listing.price_af_coins) < minPrice) return false;
      if (maxPrice !== null && Number(listing.price_af_coins) > maxPrice) return false;
      return true;
    });
  }

  function getFilteredUnique() {
    const game = elements.uniqueGameFilter.value;
    return state.unique.filter((listing) => !game || listing.game_version === game);
  }

  function listingGameLabel(listing) {
    if (listing?.game_version === "car_parking_1") return "Car Parking 1";
    if (listing?.game_version === "car_parking_2") return "Car Parking 2";
    return "Игра не указана"; // Never silently label an unknown/new value as CP1.
  }

  function renderListingGameSelection() {
    const game = elements.carForm.elements.game_version.value;
    document.getElementById("listingGameSelection").textContent = game
      ? `Выбрано: ${listingGameLabel({ game_version: game })}` : "Выбор игры обязателен";
  }

  function isListingPinned(listing, now = Date.now()) {
    return Boolean(listing.pinned) && Date.parse(listing.pinned_until) > now;
  }

  function refreshPinnedCardAppearance() {
    window.clearTimeout(state.pinnedCardTimer);
    state.pinnedCardTimer = null;
    const now = Date.now();
    let nextExpiry = Infinity;
    let expired = false;
    document.querySelectorAll(".car-card[data-pinned-until]").forEach(card => {
      const expiry = Date.parse(card.dataset.pinnedUntil);
      const active = expiry > now;
      if (!active && card.classList.contains("is-pinned")) expired = true;
      card.classList.toggle("is-pinned", active);
      if (active) nextExpiry = Math.min(nextExpiry, expiry);
    });
    // Visual expiry only: no wallet/state mutation or change to promotion rules.
    if (Number.isFinite(nextExpiry) && !document.hidden) {
      state.pinnedCardTimer = window.setTimeout(refreshPinnedCardAppearance, Math.min(nextExpiry - now + 1, 2147483647));
    }
    // Re-fetch authoritative order once when a displayed period expires. Never
    // assign new pin state/priority locally or reset the user's filter inputs.
    if (expired) void loadOptionalData(["regular", "unique"], { force: true });
  }

  function renderListingCollection(container, rows) {
    // Keep existing images/buttons when an unchanged snapshot is revalidated.
    // User role/identity affects owner controls, not just the row data.
    state.listingRenderSnapshots ||= new WeakMap();
    const snapshot = JSON.stringify([state.me?.user.id, state.me?.user.role, rows]);
    if (state.listingRenderSnapshots.get(container) === snapshot) return;
    container.replaceChildren(...rows.map(createListingCard));
    state.listingRenderSnapshots.set(container, snapshot);
  }

  function renderListings(sections = ["regular", "unique"]) {
    if (!Array.isArray(sections)) sections = ["regular", "unique"]; // DOM event binding
    if (sections.includes("regular")) {
      const regular = getFilteredRegular();
      renderListingCollection(elements.marketCars, regular);
      elements.marketEmpty.hidden = regular.length > 0;
      elements.marketEmpty.querySelector("h2").textContent = state.regular.length ? "По выбранным фильтрам объявлений пока нет" : "Пока нет объявлений";
    }
    if (sections.includes("unique")) {
      const unique = getFilteredUnique();
      renderListingCollection(elements.uniqueCars, unique);
      elements.uniqueEmpty.hidden = unique.length > 0;
      elements.uniqueEmpty.querySelector("h2").textContent = state.unique.length ? "По выбранным фильтрам объявлений пока нет" : "Уникальных машин пока нет";
      elements.uniqueEmpty.querySelector("p").hidden = state.unique.length > 0;
    }
    refreshPinnedCardAppearance();
    observeVisibleListingCards();
  }

  function createListingCard(listing) {
    const card = document.createElement("article");
    card.className = `car-card${listing.listing_type === "unique" ? " is-unique" : ""}`;
    card.classList.toggle("is-pinned", isListingPinned(listing));
    if (listing.pinned && listing.pinned_until) card.dataset.pinnedUntil = listing.pinned_until;
    const media = document.createElement("div");
    media.className = "car-card__media";
    if (listing.images?.[0]) {
      const image = document.createElement("img");
      image.alt = listingTitle(listing);
      image.loading = "lazy";
      image.decoding = "async";
      image.src = profileThumbnailUrl(listing.images[0]);
      media.append(image);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "car-placeholder";
      placeholder.textContent = "◇";
      media.append(placeholder);
    }
    if (listing.status !== "active") {
      media.classList.add("is-sold");
      const sold = document.createElement("div");
      sold.className = "car-card__sold";
      sold.textContent = "ПРОДАНО";
      media.append(sold);
    }
    const body = document.createElement("div");
    body.className = "car-card__body";
    const game = document.createElement("span");
    game.className = "listing-game-badge";
    game.dataset.game = listing.game_version;
    game.textContent = listingGameLabel(listing);
    media.append(game);
    const vip = document.createElement("span");
    vip.className = "car-vip-badge";
    vip.textContent = "👑 VIP";
    media.append(vip);
    const title = document.createElement("h3");
    title.textContent = listingTitle(listing);
    const price = document.createElement("div");
    price.className = "car-price";
    const effectivePrice = listing.effective_price_af_coins ?? listing.price_af_coins;
    price.append(document.createTextNode(`${formatNumber(effectivePrice)} `), coin("af-coin--small"));
    if (listing.effective_price_af_coins) {
      const oldPrice = document.createElement("del"); oldPrice.textContent = formatNumber(listing.price_af_coins); price.append(oldPrice);
    }
    const stats = document.createElement("div");
    stats.className = "car-stats";
    (listing.product_kind === "account" ? ["Аккаунт", "⚡ Автовыдача", statusLabel(listing.status)] : [`${listing.power_hp} л.с.`, `${listing.max_speed_kph} км/ч`, `Передача: ${deliveryTimeLabel(listing.delivery_time_estimate)}`, statusLabel(listing.status)]).forEach((value) => {
      const chip = document.createElement("span");
      chip.textContent = value;
      stats.append(chip);
    });
    const engagement = document.createElement("div");
    engagement.className = "car-engagement";
    engagement.dataset.listingEngagement = listing.id;
    const views = document.createElement("span");
    views.className = "car-engagement__views";
    views.dataset.listingViews = listing.id;
    views.textContent = `👁 ${Number(listing.views_count || 0)}`;
    const like = document.createElement("button");
    like.type = "button";
    like.className = `car-engagement__like${listing.liked_by_me ? " is-liked" : ""}`;
    like.dataset.listingLike = listing.id;
    like.setAttribute("aria-pressed", listing.liked_by_me ? "true" : "false");
    renderListingLike(like, listing.liked_by_me, listing.likes_count);
    const isOwner = state.me?.user.id === listing.seller_id;
    if (isOwner) {
      like.disabled = true;
      like.title = "Нельзя поставить лайк собственному объявлению";
    }
    engagement.append(views, like);
    const actions = document.createElement("div");
    actions.className = "card-actions";
    if (!isOwner) {
      const buy = document.createElement("button");
      buy.className = "card-buy";
      buy.dataset.buyNow = listing.id;
      buy.textContent = listing.status === "active" ? `Купить за ${formatNumber(effectivePrice)} AF` : "Продано";
      buy.disabled = listing.status !== "active";
      actions.append(buy);
    }
    if (isOwner) {
      const ownerActions = document.createElement("div"); ownerActions.className = "owner-actions";
      const edit = document.createElement("button"); edit.dataset.editListing = listing.id; edit.textContent = "Изменить";
      const promote = document.createElement("button"); promote.dataset.promoteListing = listing.id; promote.textContent = listing.pinned ? "Закреплено" : (state.me.user.role === "admin" && listing.listing_type === "unique" ? "Закрепить бесплатно" : "Закрепить"); promote.disabled = listing.pinned || listing.status !== "active";
      const remove = document.createElement("button"); remove.dataset.deleteListing = listing.id; remove.textContent = "Удалить"; remove.className = "is-danger";
      ownerActions.append(edit, promote, remove); actions.append(ownerActions);
    }
    body.append(title, price, stats, engagement, actions);
    card.append(media, body);
    card.dataset.listingCard = listing.id;
    return card;
  }

  function observeVisibleListingCards() {
    state.listingViewObserver?.disconnect();
    state.listingViewTimers.forEach((timer) => window.clearTimeout(timer));
    state.listingViewTimers.clear();
    if (!("IntersectionObserver" in window)) return;
    const root = state.currentView === "market" ? elements.marketCars : state.currentView === "unique" ? elements.uniqueCars
      : state.currentView === "profile" ? elements.profileActive : null;
    state.listingObservationRoot = root;
    if (!root) return;
    state.listingViewObserver ||= new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const id = entry.target.dataset.listingCard;
        const visible = entry.isIntersecting && entry.intersectionRatio >= 0.5 && state.listingObservationRoot?.contains(entry.target);
        if (!visible) {
          window.clearTimeout(state.listingViewTimers.get(id));
          state.listingViewTimers.delete(id);
          return;
        }
        if (state.listingViewRequests.has(id) || state.listingViewTimers.has(id)) return;
        const timer = window.setTimeout(() => {
          state.listingViewTimers.delete(id);
          if (!document.hidden && entry.target.isConnected && state.listingObservationRoot?.contains(entry.target)) void recordListingView(id);
        }, 750);
        state.listingViewTimers.set(id, timer);
      });
    }, { threshold: [0.5] });
    const listings = new Map([...state.regular, ...state.unique, ...(state.profile?.active_listings || [])].map(item => [String(item.id), item]));
    root.querySelectorAll("[data-listing-card]").forEach((card) => {
      const listing = listings.get(String(card.dataset.listingCard));
      if (listing && listing.seller_id !== state.me?.user.id) state.listingViewObserver.observe(card);
    });
  }

  async function recordListingView(id) {
    if (state.listingViewRequests.has(id) || !state.serverAvailable) return;
    state.listingViewRequests.add(id);
    const likeVersion = state.listingLikeVersions?.get(id) || 0;
    try {
      let engagement = await api.request(`/listings/${id}/view`, { method: "POST" });
      if (state.listingLikeRequests.has(id) || likeVersion !== (state.listingLikeVersions?.get(id) || 0)) {
        const current = findListing(id);
        if (current) engagement = { ...engagement, likes_count: current.likes_count, liked_by_me: current.liked_by_me };
      }
      applyListingEngagement(id, engagement);
    } catch (error) {
      state.listingViewRequests.delete(id);
      reportClientError("listing_view", error);
    }
  }

  async function toggleListingLike(id) {
    const listing = findListing(id);
    if (!listing || state.listingLikeRequests.has(id)) return;
    if (listing.seller_id === state.me?.user.id) return notify("Нельзя поставить лайк собственному объявлению");
    state.listingLikeRequests.add(id);
    state.listingLikeVersions ||= new Map();
    state.listingLikeVersions.set(id, (state.listingLikeVersions.get(id) || 0) + 1);
    listingLikeButtons(id).forEach(button => { button.disabled = true; button.setAttribute("aria-busy", "true"); });
    try {
      const engagement = await api.request(`/listings/${id}/like`, { method: listing.liked_by_me ? "DELETE" : "POST" });
      applyListingEngagement(id, engagement);
    } catch (error) { notify(error.message); }
    finally {
      state.listingLikeRequests.delete(id);
      listingLikeButtons(id).forEach(button => { button.disabled = listing.seller_id === state.me?.user.id; button.removeAttribute("aria-busy"); });
    }
  }

  function listingLikeButtons(id) {
    const buttons = [...document.querySelectorAll(`[data-listing-like="${CSS.escape(String(id))}"]`)];
    if (String(state.selectedListing?.id) === String(id)) buttons.push(elements.listingPageLike);
    return buttons;
  }

  function renderListingLike(button, liked, count) {
    const total = Math.max(0, Number(count) || 0);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", "M7 10v11H3V10h4Zm3 11h8a2 2 0 0 0 2-1.6l1.5-7A2 2 0 0 0 19.5 10H14l1-5a2.5 2.5 0 0 0-2.5-3L7 10v11h3Z");
    svg.append(path);
    const value = document.createElement("span"); value.textContent = String(total);
    button.replaceChildren(svg, value);
    button.classList.add("car-engagement__like");
    button.classList.toggle("is-liked", Boolean(liked));
    button.setAttribute("aria-pressed", liked ? "true" : "false");
    button.setAttribute("aria-label", `${liked ? "Убрать лайк" : "Нравится"} · ${total}`);
  }

  function applyListingEngagement(id, engagement) {
    [state.regular, state.unique, state.profile?.active_listings, state.profile?.sold_listings, state.profile?.purchases]
      .filter(Boolean)
      .forEach((items) => items.forEach((item) => {
        if (String(item.id) === String(id)) Object.assign(item, {
          views_count: Math.max(Number(item.views_count || 0), Number(engagement.views_count || 0)),
          likes_count: Number(engagement.likes_count || 0),
          liked_by_me: Boolean(engagement.liked_by_me),
        });
      }));
    if (String(state.selectedListing?.id) === String(id)) {
      Object.assign(state.selectedListing, {
        views_count: Math.max(Number(state.selectedListing.views_count || 0), Number(engagement.views_count || 0)),
        likes_count: Number(engagement.likes_count || 0),
        liked_by_me: Boolean(engagement.liked_by_me),
      });
      if (state.currentView === "listing-detail") renderListingPage();
    }
    document.querySelectorAll(`[data-listing-views="${CSS.escape(String(id))}"]`).forEach((node) => { node.textContent = `👁 ${Number(engagement.views_count || 0)}`; });
    document.querySelectorAll(`[data-listing-like="${CSS.escape(String(id))}"]`).forEach((button) => {
      renderListingLike(button, engagement.liked_by_me, engagement.likes_count);
    });
  }

  function renderTraining() {
    const snapshot = JSON.stringify([state.me?.user.id, state.me?.user.role, state.training, state.trainingPurchases]);
    if (state.trainingRenderSnapshot === snapshot) return;
    elements.trainingCards.replaceChildren(...state.training.map((product) => {
      const card = document.createElement("article"); card.className = `training-card${product.pinned ? " is-pinned" : ""}${!product.published ? " is-draft" : ""}`;
      const open = document.createElement("button"); open.type = "button"; open.className = "training-card__open"; open.dataset.openTrainingProduct = product.id;
      const media = document.createElement("div"); media.className = "training-card__media"; const image = document.createElement("img"); image.alt = product.title; image.loading = "lazy"; image.decoding = "async"; image.src = profileThumbnailUrl(product.cover_url);
      image.addEventListener("error", () => { state.trainingRenderSnapshot = null; }, { once: true });
      media.append(image);
      const badge = document.createElement("span"); badge.className = "premium-mark"; badge.textContent = product.pinned ? "PREMIUM · PINNED" : "PREMIUM";
      const body = document.createElement("div"); body.className = "training-card__body";
      const type = document.createElement("span"); type.className = "training-type"; type.textContent = trainingTypeLabel(product.product_type);
      const title = document.createElement("h3"); title.textContent = product.title;
      const description = document.createElement("p"); description.textContent = product.short_description;
      const footer = document.createElement("div"); footer.className = "training-card__footer"; const price = document.createElement("strong"); price.append(document.createTextNode(`${formatNumber(product.price_af_coins)} `), coin("af-coin--small")); const arrow = document.createElement("span"); arrow.textContent = "Подробнее ›"; footer.append(price, arrow);
      body.append(badge, type, title, description, footer); open.append(media, body); card.append(open);
      const purchase = state.trainingPurchases.find((item) => String(item.product_id) === String(product.id));
      if (state.me?.user.id !== product.admin_id) {
        const buy = document.createElement("button"); buy.type = "button"; buy.className = "training-card__buy"; buy.dataset.buyTraining = product.id;
        buy.disabled = !purchase && product.availability !== "available";
        buy.textContent = purchase ? "Куплено ✓" : product.availability === "available" ? "Купить" : trainingAvailabilityLabel(product.availability);
        if (purchase) { delete buy.dataset.buyTraining; buy.dataset.openTrainingPurchase = purchase.id; open.dataset.openTrainingPurchase = purchase.id; delete open.dataset.openTrainingProduct; }
        card.append(buy);
      }
      if (state.me?.user.role === "admin") { const actions = document.createElement("div"); actions.className = "training-admin-actions"; const edit = document.createElement("button"); edit.dataset.editTraining = product.id; edit.textContent = "Изменить"; const remove = document.createElement("button"); remove.dataset.deleteTraining = product.id; remove.textContent = "Удалить"; actions.append(edit, remove); card.append(actions); }
      return card;
    }));
    elements.trainingEmpty.hidden = state.training.length > 0 || state.trainingPurchases.length > 0;
    renderTrainingLibrary();
    state.trainingRenderSnapshot = snapshot;
  }

  async function buyNowFlow(id) {
    const listing = [...state.regular, ...state.unique, state.selectedListing].filter(Boolean).find((item) => String(item.id) === String(id));
    if (!listing) return notify("Объявление не найдено");
    if (listing.status !== "active") return notify("Объявление уже недоступно");
    if (state.me?.user.id === listing.seller_id) return notify("Нельзя купить собственное объявление");
    if (listing.product_kind === "account" && !await accountSales.available()) return;
    const price = Number(listing.effective_price_af_coins ?? listing.price_af_coins);
    state.purchaseFlow = { listing, stage: "confirm", busy: false, intentId: null };
    track("order_checkout_started", listing.id);
    elements.purchaseModalTitle.textContent = listing.product_kind === "account" ? "Покупка аккаунта" : "Покупка автомобиля";
    elements.purchaseModalText.textContent = `Цена: ${formatNumber(price)} AF Coins`;
    elements.purchaseModalAmount.replaceChildren(document.createTextNode(`${formatNumber(price)} `), coin("af-coin--small"));
    elements.purchaseModalNote.textContent = "Деньги будут под защитой до получения автомобиля. Продавец получит их только после того, как вы подтвердите, что получили машину.";
    if (listing.product_kind === "account") elements.purchaseModalNote.textContent = "Данные будут доступны в защищённой карточке чата. Проверьте вход и восстановление до подтверждения. Деньги удерживаются до подтверждения или решения спора.";
    elements.purchaseModalAction.textContent = "Подтвердить покупку";
    elements.purchaseModalAction.disabled = false;
    openDialog(elements.purchaseModal);
  }

  async function closePurchaseFlow() {
    if (state.purchaseFlow?.busy) return;
    const flow = state.purchaseFlow;
    if (flow?.kind === "listing-promotion-topup" && flow.vipOrderId) {
      flow.busy = true;
      try { await api.request(`/vip/orders/${flow.vipOrderId}/cancel`, { method: "POST" }); }
      catch { notify("Не удалось отменить резерв. Сервер проверит оплату и освободит неоплаченный резерв по сроку счёта."); }
      finally { flow.busy = false; }
    }
    if (elements.purchaseModal?.open) elements.purchaseModal.close();
    state.purchaseFlow = null;
  }

  async function runPurchaseFlowAction() {
    const flow = state.purchaseFlow;
    if (!flow || flow.busy) return;
    if (flow.kind === "listing-promotion-topup") return payListingPromotionShortfall(flow);
    if (flow.kind === "offer-topup") {
      const input = document.getElementById("topupAmount");
      if (input) input.value = String(flow.topupAmount);
      closePurchaseFlow();
      return openSecondary("topup");
    }
    if (flow.kind === "training") {
      if (flow.stage === "confirm") return executeTrainingPurchase(flow);
      if (flow.stage === "topup") return payTrainingShortfall(flow);
    }
    if (flow.stage === "confirm") return executeSafeListingPurchase(flow);
    if (flow.stage === "topup") return payListingShortfall(flow);
    closePurchaseFlow();
  }

  async function executeSafeListingPurchase(flow) {
    flow.busy = true; elements.purchaseModalAction.disabled = true; elements.purchaseModalAction.textContent = "Проверяем…";
    try {
      const deal = await api.request(`/listings/${flow.listing.id}/purchase`, { method: "POST" });
      await finishListingPurchase(deal);
    } catch (error) {
      if (Number(error.status) === 402 && error.detail?.code === "insufficient_af_coins") {
        const missing = Number(error.detail.missing_af_coins || 0);
        flow.stage = "topup"; flow.busy = false;
        elements.purchaseModalTitle.textContent = "Нужна точная доплата";
        elements.purchaseModalText.textContent = `Для покупки не хватает ${formatNumber(missing)} AF Coins`;
        elements.purchaseModalAmount.textContent = `${Math.ceil(missing)} Telegram Stars`;
        elements.purchaseModalNote.textContent = "AF Coins начисляются только после подтверждения оплаты Telegram. Затем покупка продолжится автоматически.";
        elements.purchaseModalAction.textContent = `Пополнить ${Math.ceil(missing)} ⭐ и купить`;
        elements.purchaseModalAction.disabled = false;
      } else {
        flow.busy = false; elements.purchaseModalAction.disabled = false; elements.purchaseModalAction.textContent = "Подтвердить покупку";
        elements.purchaseModalText.textContent = error.message;
        await refreshMarketplace().catch((refreshError) => reportClientError("refresh_after_purchase", refreshError));
      }
    }
  }

  async function payListingShortfall(flow) {
    if (!telegram?.initData || typeof telegram.openInvoice !== "function") {
      elements.purchaseModalNote.textContent = "Откройте AUTOFLOW MARKET внутри Telegram, чтобы оплатить счёт.";
      return;
    }
    flow.busy = true; elements.purchaseModalAction.disabled = true; elements.purchaseModalAction.textContent = "Создаём счёт…";
    try {
      const intent = await api.request(`/listings/${flow.listing.id}/purchase-topup-intent`, { method: "POST" });
      flow.intentId = intent.id;
      elements.purchaseModalAction.textContent = "Счёт открыт в Telegram";
      const invoiceStatus = await new Promise((resolve, reject) => {
        try { telegram.openInvoice(intent.invoice_url, resolve); }
        catch (error) { reject(error); }
      });
      if (invoiceStatus === "cancelled" || invoiceStatus === "failed") {
        track("topup_failure", null, invoiceStatus === "cancelled" ? "cancelled" : "telegram_failed");
        flow.busy = false; elements.purchaseModalAction.disabled = false;
        elements.purchaseModalAction.textContent = `Пополнить ${intent.amount} ⭐ и купить`;
        elements.purchaseModalNote.textContent = invoiceStatus === "cancelled" ? "Оплата отменена. Баланс не изменён." : "Telegram не завершил оплату. Баланс не изменён.";
        return;
      }
      elements.purchaseModalText.textContent = "Telegram подтвердил оплату. Завершаем безопасную покупку…";
      const payment = await waitForStarPayment(intent.id);
      if (payment.status !== "paid") throw new Error("Сервер ещё не получил подтверждение оплаты. Попробуйте проверить через несколько секунд.");
      const result = await api.request(`/wallet/star-payments/intents/${intent.id}/resume-checkout`, { method: "POST" });
      state.me.wallet = result.wallet;
      if (result.checkout_status === "completed") return await finishListingPurchase({ id: result.deal_id });
      flow.stage = "done"; flow.busy = false; elements.purchaseModalAction.disabled = false; elements.purchaseModalAction.textContent = "Закрыть";
      elements.purchaseModalTitle.textContent = result.checkout_status === "listing_unavailable" ? "Объявление уже недоступно" : "Покупка не завершена";
      elements.purchaseModalText.textContent = result.message || "Пополненные AF Coins сохранены на вашем балансе.";
      elements.purchaseModalAmount.textContent = "AF Coins сохранены";
      elements.purchaseModalNote.textContent = "Средства не потеряны и доступны в вашем внутреннем балансе.";
      await refreshMarketplace();
    } catch (error) {
      flow.busy = false; elements.purchaseModalAction.disabled = false; elements.purchaseModalAction.textContent = "Повторить"; elements.purchaseModalText.textContent = error.message;
    }
  }

  async function payListingPromotionShortfall(flow) {
    flow.busy = true;
    elements.purchaseModalAction.disabled = true;
    try {
      if (!flow.vipOrderId) {
        elements.purchaseModalAction.textContent = "Создаём счёт…";
        flow.requestId ||= createRequestId();
        const order = await api.request("/vip/orders", {
          method: "POST", body: JSON.stringify({ request_id: flow.requestId,
            ...(flow.submission ? { listing_payload: flow.submission.payload } : { listing_id: flow.listingId }),
            ...(flow.renewalId ? { renewal_id: flow.renewalId } : {}) }),
        });
        flow.vipOrderId = order.id;
      }
      let order = await api.request(`/vip/orders/${flow.vipOrderId}`);
      if (order.status === "awaiting_payment") {
        if (!telegram?.initData || typeof telegram.openInvoice !== "function") throw new Error("Откройте приложение внутри Telegram для оплаты. Резерв AF освободится при отмене или истечении счёта.");
        if (!order.invoice_url) throw new Error("Счёт ещё создаётся. Нажмите «Повторить».");
        elements.purchaseModalText.textContent = `Стоимость: ${formatNumber(order.cost_af)} AF. С баланса: ${formatNumber(order.balance_af)} AF. Доплата: ${order.stars} ⭐.`;
        const result = await new Promise((resolve, reject) => { try { telegram.openInvoice(order.invoice_url, resolve); } catch (error) { reject(error); } });
        if (["cancelled", "failed"].includes(result)) {
          order = await api.request(`/vip/orders/${order.id}/cancel`, { method: "POST" });
          if (order.status === "cancelled") {
            flow.vipOrderId = null; flow.requestId = null;
            state.pendingPromotionRequest = null;
            throw new Error("Оплата не завершена. Резерв AF освобождён, VIP не активирован.");
          }
        }
      }
      elements.purchaseModalTitle.textContent = "Проверяем оплату VIP";
      elements.purchaseModalNote.textContent = "Сервер завершит закрепление после подтверждения Telegram, даже если вы закроете приложение.";
      for (let attempt = 0; attempt < 15 && ["awaiting_payment", "paid"].includes(order.status); attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        order = await api.request(`/vip/orders/${flow.vipOrderId}`);
      }
      if (["cancelled", "restored"].includes(order.status)) {
        flow.vipOrderId = null; flow.requestId = null; state.pendingPromotionRequest = null;
      }
      if (order.status !== "completed") throw new Error(order.last_error || "Оплата обрабатывается сервером. Повторно платить не нужно; можно проверить позже.");
      if (elements.purchaseModal?.open) elements.purchaseModal.close();
      state.purchaseFlow = null;
      state.pendingPromotionRequest = null;
      if (flow.submission) {
        flow.submission.publishedPaidListingId = order.listing_id;
        await finishListingSubmission(flow.submission);
      } else {
        try {
          const refreshed = await refreshMarketplace();
          if (refreshed?.some(item => item.status === "rejected")) throw new Error("refresh_incomplete");
          notify(flow.renewalId ? `VIP успешно продлён на ${order.duration_hours === 72 ? "3 дня" : `${order.duration_hours} ч.`}` : `VIP-закрепление успешно оплачено · до ${formatDate(order.pinned_until)}`);
        } catch (error) {
          reportClientError("vip_refresh_after_commit", error);
          notify("VIP активирован сервером, но данные не удалось обновить. Откройте раздел заново; повторно платить не нужно.");
        }
      }
    } catch (error) {
      elements.purchaseModalNote.textContent = error.message;
      elements.purchaseModalAction.textContent = "Повторить / проверить";
    } finally {
      flow.busy = false; elements.purchaseModalAction.disabled = false;
    }
  }

  async function finishListingPurchase(deal) {
    if (elements.purchaseModal?.open) elements.purchaseModal.close();
    state.purchaseFlow = null;
    void refreshMarketplace().catch(error => reportClientError("purchase_refresh", error));
    state.purchaseSuccessDeals ||= new Set();
    if (deal?.id && !["cancelled", "failed", "refunded"].includes(deal.status) && !state.purchaseSuccessDeals.has(deal.id)) { state.purchaseSuccessDeals.add(deal.id); if (state.purchaseSuccessDeals.size > 50) state.purchaseSuccessDeals.delete(state.purchaseSuccessDeals.values().next().value); showPurchaseSuccess("✓ Покупка успешна!", "Открываем чат сделки", 800); }
    if (!deal?.id) return;
    await openDealConversation(deal.id);
  }

  function showPurchaseSuccess(title, message, duration = 2200) {
    elements.successTitle.textContent = title; elements.successText.textContent = message; elements.successOverlay.hidden = false;
    window.setTimeout(() => { elements.successOverlay.hidden = true; }, duration);
  }

  async function loadPublicationOptions() {
    if (state.listingMode === "unique" || state.editingListingId) {
      document.getElementById("publicationNote").textContent = "Редактирование и административная публикация — бесплатно.";
      document.getElementById("publicationDrafts")?.remove(); return;
    }
    try {
      const rules = await api.request("/publication-rules");
      if (state.listingMode === "unique" || state.editingListingId) return;
      state.publicationRules = rules;
      document.getElementById("publicationNote").textContent = `Активных объявлений: ${rules.active_count}${rules.active_count < rules.free_limit ? ` из ${rules.free_limit}` : ""}. ` + (rules.payment_required ? `Новая публикация: ${rules.price_stars} ⭐.` : "Публикация бесплатная.");
      const drafts = await api.request("/publication-drafts");
      let box = document.getElementById("publicationDrafts");
      if (!box) { box = document.createElement("div"); box.id = "publicationDrafts"; elements.carForm.prepend(box); }
      box.replaceChildren();
      const vipOrders = await api.request("/vip/orders");
      for (const order of vipOrders.filter(item => ["awaiting_payment", "paid"].includes(item.status))) {
        const button = document.createElement("button"); button.type = "button"; button.className = "ghost-button";
        button.textContent = `VIP: ${order.status === "paid" ? "оплачен · проверить закрепление" : "продолжить оплату"}`;
        button.onclick = () => {
          state.purchaseFlow = { kind: "listing-promotion-topup", busy: false, vipOrderId: order.id,
            listingId: order.listing_id, renewalId: order.renewal_id, submission: order.listing_payload ? { payload: order.listing_payload, targetView: "market" } : null };
          elements.purchaseModalTitle.textContent = "Сохранённая оплата VIP";
          elements.purchaseModalText.textContent = `Стоимость: ${formatNumber(order.cost_af)} AF · с баланса ${formatNumber(order.balance_af)} AF · доплата ${order.stars} ⭐`;
          elements.purchaseModalNote.textContent = "Не создавайте повторный платёж. Эта оплата сохранена на сервере.";
          elements.purchaseModalAction.textContent = "Продолжить / проверить"; elements.purchaseModalAction.disabled = false;
          openDialog(elements.purchaseModal);
        }; box.append(button);
      }
      for (const draft of drafts) {
        const button = document.createElement("button"); button.type = "button"; button.className = "ghost-button";
        button.textContent = `${draft.payload.brand} — ${{draft: "Продолжить оплату", paid: "Оплата получена · проверить публикацию", review: "На проверке администратора", refund_pending: "Возврат обрабатывается", refunded: "Stars возвращены"}[draft.status] || draft.status}`;
        button.disabled = ["refund_pending", "refunded"].includes(draft.status) || (draft.status === "review" && !draft.payload.promote_for_24h);
        button.onclick = async () => { button.disabled = true; try { const listing = await payPublication(draft); if (listing) { state.pendingListingRequestId = null; await openListingDetails(listing.id); } } catch (error) { notify(error.message); } finally { button.disabled = false; } };
        box.append(button);
      }
    } catch (error) { document.getElementById("publicationNote").textContent = "Не удалось загрузить условия. Сервер проверит их перед публикацией."; }
  }

  async function publishWithQuota(payload, submission = null) {
    try { return await api.request("/listings", { method: "POST", body: JSON.stringify(payload) }); }
    catch (error) {
      if (Number(error.status) !== 402 || error.detail?.code !== "publication_payment_required") throw error;
      state.publicationRules = await api.request("/publication-rules");
      const draft = await api.request("/publication-drafts", { method: "POST", body: JSON.stringify(payload) });
      const listing = await payPublication(draft);
      if (!listing) return null; // Cancelled/pending or handed off to the VIP modal, not a failed publication.
      if (submission) submission.publishedPaidListingId = listing.id;
      return listing;
    }
  }

  function confirmPublication(draft) {
    return new Promise(resolve => {
      const modal = document.createElement("dialog"); modal.className = "publication-modal";
      const title = document.createElement("h2"); title.textContent = "Лимит бесплатных объявлений";
      const price = document.createElement("strong"); price.textContent = `${draft.price_stars} ⭐`;
      const text = document.createElement("p"); text.textContent = `У вас уже ${state.publicationRules?.active_count ?? state.publicationRules?.used ?? "несколько"} активных объявлений. Чтобы разместить ещё одно, удалите старое объявление или оплатите публикацию за ${draft.price_stars} ⭐.`;
      const extra = document.createElement("small"); extra.textContent = draft.payload.promote_for_24h ? "VIP оплачивается отдельно: AF с баланса и, при нехватке, доплата Stars. Объявление появится после оплаты публикации и VIP. Если передумаете, возврат невыполненной публикации доступен через поддержку." : "Это не пополнение AF. Реферальная комиссия не начисляется.";
      const controls = document.createElement("div"); controls.className = "publication-actions";
      const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "ghost-button"; cancel.textContent = "Отмена";
      const pay = document.createElement("button"); pay.type = "button"; pay.className = "publish-button"; pay.textContent = `Оплатить ${draft.price_stars} ⭐`;
      let done = false;
      const finish = choice => { if (done) return; done = true; modal.close(); modal.remove(); resolve(choice); };
      cancel.onclick = () => finish(false); pay.onclick = () => finish(true); modal.addEventListener("cancel", event => { event.preventDefault(); finish(false); });
      controls.append(cancel, pay); modal.append(title, price, text, extra, controls); document.body.append(modal); openDialog(modal); cancel.focus();
    });
  }

  async function payPublication(draft) {
    if (state.publicationPayBusy) return null;
    state.publicationPayBusy = true;
    try {
      if (draft.status === "draft") {
        const rules = await api.request("/publication-rules");
        state.publicationRules = rules;
        if (rules.payment_required === false) {
          try {
            const listing = await api.request("/listings", { method: "POST", body: JSON.stringify(draft.payload) });
            showPurchaseSuccess("Объявление опубликовано", "Свободный слот · без оплаты Stars");
            return listing;
          } catch (error) {
            if (Number(error.status) !== 402 || error.detail?.code !== "publication_payment_required") throw error;
          }
        }
        if (!await confirmPublication(draft)) return null;
        if (!telegram?.openInvoice) throw new Error("Откройте Mini App в Telegram для оплаты Stars.");
        draft = await api.request(`/publication-drafts/${draft.id}/invoice`, { method: "POST" });
        if (draft.status === "draft") {
          const status = await new Promise((resolve, reject) => { try { telegram.openInvoice(draft.invoice_url, resolve); } catch (error) { reject(error); } });
          if (["cancelled", "failed"].includes(status)) { notify(status === "cancelled" ? "Оплата отменена. Черновик сохранён." : "Telegram не завершил оплату. Черновик сохранён."); return null; }
        }
      }
      for (let attempt = 0; attempt < 15; attempt += 1) {
        draft = await api.request(`/publication-drafts/${draft.id}${attempt === 0 ? "/retry" : ""}`, attempt === 0 ? { method: "POST" } : {});
        if (draft.status === "published" && draft.listing_id) {
          showPurchaseSuccess("Объявление опубликовано", "Публикация подтверждена сервером");
          // The authoritative draft is enough. A failed detail GET must not
          // turn a committed publication into a failed payment.
          return { id: draft.listing_id, pinned: Boolean(draft.payload?.promote_for_24h) };
        }
        if (["paid", "review"].includes(draft.status) && draft.payload.promote_for_24h) {
          await openListingPromotionTopup({ payload: draft.payload, targetView: "market" }, null);
          return null;
        }
        if (["review", "refunded", "refund_pending"].includes(draft.status)) break;
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
      notify(draft.last_error || "Ожидаем подтверждение сервера. Черновик сохранён, повторно платить не нужно."); return null;
    } finally { state.publicationPayBusy = false; void loadPublicationOptions(); }
  }

  async function loadPublicationAdmin() {
    if (state.me?.user?.role !== "admin") return;
    let panel = document.getElementById("publicationAdmin");
    if (!panel) { panel = document.createElement("section"); panel.id = "publicationAdmin"; document.querySelector('[data-admin-panel="listings"]').prepend(panel); }
    panel.textContent = "Загрузка условий публикации…";
    try {
      const [rules, drafts, extras] = await Promise.all([api.request("/publication-rules"), api.request("/admin/publication-drafts"), api.request("/admin/publication-extra-payments")]);
      panel.replaceChildren(); const title = document.createElement("h2"); title.textContent = "Публикации за Stars"; panel.append(title);
      const form = document.createElement("form");
      for (const [key, labelText] of [["free_limit", "Бесплатных активных слотов (CP1 + CP2)"], ["price_stars", "Стоимость сверх лимита, Stars"]]) {
        const label = document.createElement("label"); label.textContent = labelText; const input = document.createElement("input"); input.type = "number"; input.name = key; input.min = key === "price_stars" ? "1" : "0"; input.max = "10000"; input.required = true; input.value = rules[key]; label.append(input); form.append(label);
      }
      const label = document.createElement("label"); const toggle = document.createElement("input"); toggle.type = "checkbox"; toggle.name = "enabled"; toggle.checked = rules.enabled; label.append(toggle, document.createTextNode("Платные публикации включены")); form.append(label);
      const reason = document.createElement("input"); reason.name = "reason"; reason.required = true; reason.minLength = 3; reason.placeholder = "Причина изменения"; form.append(reason);
      const save = document.createElement("button"); save.type = "submit"; save.className = "publish-button"; save.textContent = "Сохранить условия"; form.append(save);
      form.onsubmit = async event => { event.preventDefault(); if (save.disabled) return; save.disabled = true; try { await api.request("/admin/publication-rules", { method: "PUT", body: JSON.stringify({ free_limit: Number(form.elements.free_limit.value), price_stars: Number(form.elements.price_stars.value), enabled: toggle.checked, reason: reason.value }) }); notify("Условия сохранены. Уже созданные счета сохраняют прежнюю цену."); } catch (error) { notify(error.message); } finally { save.disabled = false; } };
      panel.append(form);
      for (const receipt of extras) {
        const row = document.createElement("div"); row.textContent = `Дополнительная оплата публикации: ${receipt.price_stars} ⭐ · ${receipt.status}`;
        const refund = document.createElement("button"); refund.type = "button"; refund.textContent = "Вернуть лишний платёж";
        refund.onclick = async () => { const reason = window.prompt("Причина возврата дополнительного платежа"); if (!reason || reason.trim().length < 3 || !await confirmAction(`Вернуть ${receipt.price_stars} Stars?`)) return; refund.disabled = true; try { await api.request(`/admin/publication-extra-payments/${receipt.id}/refund`, { method: "POST", body: JSON.stringify({ reason }) }); await loadPublicationAdmin(); } catch (error) { notify(error.message); refund.disabled = false; } };
        row.append(refund); panel.append(row);
      }
      for (const draft of drafts) {
        const row = document.createElement("div"); const text = document.createElement("p"); text.textContent = `${draft.payload.brand} · ${draft.price_stars} ⭐ · ${draft.status} · ${draft.last_error || ""}`; row.append(text);
        for (const [action, caption] of [["retry", "Повторить публикацию"], ["refund", "Вернуть Stars"]]) {
          const button = document.createElement("button"); button.type = "button"; button.textContent = caption;
          button.onclick = async () => { const reason = window.prompt(`${caption}: укажите причину`); if (!reason || reason.trim().length < 3) return; if (!await confirmAction(`${caption}?`)) return; button.disabled = true; try { await api.request(`/admin/publication-drafts/${draft.id}/${action}`, { method: "POST", body: JSON.stringify({ reason }) }); await loadPublicationAdmin(); } catch (error) { notify(error.message); button.disabled = false; } };
          row.append(button);
        }
        panel.append(row);
      }
    } catch (error) { panel.textContent = `Не удалось загрузить публикации: ${error.message}`; const retry = document.createElement("button"); retry.textContent = "Повторить"; retry.onclick = loadPublicationAdmin; panel.append(retry); }
  }

  async function submitListing(event) {
    event.preventDefault();
    if (!state.serverAvailable) return notify("Сервер недоступен");
    const form = elements.carForm;
    const formData = new FormData(form);
    const button = form.querySelector("button[type=submit]");
    if (button.disabled) return;
    const originalButtonText = button.textContent;
    let listingSubmission = null;
    button.disabled = true;
    form.elements.photos.disabled = true;
    try {
      const payload = {
        game_version: String(formData.get("game_version") || ""),
        brand: String(formData.get("brand")).trim(),
        power_hp: Number(formData.get("power_hp")),
        max_speed_kph: Number(formData.get("max_speed_kph")),
        delivery_time_estimate: String(formData.get("delivery_time_estimate")),
        description: String(formData.get("description") || "").trim(),
        // Preserve decimal input exactly; authoritative precision validation is
        // on the backend, without a floating-point round trip before JSON.
        price_af_coins: String(formData.get("price_af_coins") || "").trim(),
      };
      if (!state.editingListingId) {
        state.pendingListingRequestId ||= createRequestId();
        payload.client_request_id = state.pendingListingRequestId;
      }
      if (!["car_parking_1", "car_parking_2"].includes(payload.game_version)) throw new Error("Выберите Car Parking 1 или Car Parking 2");
      if (!payload.brand) throw new Error("Введите название автомобиля");
      if (!Number.isSafeInteger(payload.power_hp) || payload.power_hp <= 0) throw new Error("Мощность должна быть положительным целым числом допустимого размера");
      if (!Number.isSafeInteger(payload.max_speed_kph) || payload.max_speed_kph <= 0) throw new Error("Максимальная скорость должна быть положительным целым числом допустимого размера");
      if (!payload.description) throw new Error("Добавьте описание автомобиля");
      if (!Number.isFinite(Number(payload.price_af_coins)) || Number(payload.price_af_coins) < 1) throw new Error("Цена должна быть не меньше 1 AF Coin");
      if (!state.editingListingId && state.photoFiles.length < 1) throw new Error("Добавьте хотя бы одну фотографию автомобиля");
      if (state.photoFiles.length > 10) throw new Error("Можно добавить не более 10 фотографий");
      const promotionSelected = formData.get("promote_for_24h") === "on";
      let shouldPromote = promotionSelected;
      let vipPinHours = null;
      if (promotionSelected && state.listingMode === "regular" && !state.editingListingId) {
        shouldPromote = await chooseInitialPromotion();
        if (shouldPromote && typeof shouldPromote === "object") { vipPinHours = shouldPromote.vipHours; shouldPromote = false; }
      }
      const imageUrls = [];
      for (const [index, file] of state.photoFiles.entries()) {
        button.textContent = `Загрузка фото ${index + 1} из ${state.photoFiles.length}…`;
        try {
          imageUrls.push(await uploadListingPhoto(file));
        } catch (error) {
          error.message = `Фото ${index + 1} «${file.name}»: ${error.message}`;
          error.photoIndex = index + 1;
          renderPhotoPreviews();
          throw error;
        }
      }
      if (!state.editingListingId || imageUrls.length) payload.image_urls = imageUrls;
      const path = state.editingListingId ? `/listings/${state.editingListingId}` : state.listingMode === "unique" ? "/admin/listings/unique" : "/listings";
      if (state.listingMode === "unique") payload.pinned = shouldPromote;
      else if (!state.editingListingId) payload.promote_for_24h = shouldPromote;
      listingSubmission = {
        payload,
        path,
        method: state.editingListingId ? "PATCH" : "POST",
        wasEditing: Boolean(state.editingListingId),
        targetView: state.listingMode === "unique" ? "unique" : "market",
      };
      button.textContent = state.editingListingId ? "Сохраняем…" : "Публикуем…";
      const savedListing = path === "/listings" && listingSubmission.method === "POST"
        ? await publishWithQuota(payload, listingSubmission)
        : await api.request(path, { method: listingSubmission.method, body: JSON.stringify(payload) });
      if (!savedListing) return;
      if (vipPinHours) {
        let pinError = null;
        try { await vipPinning.use(savedListing.id, vipPinHours); }
        catch (error) { error.unconfirmed = !Number(error.status) || Number(error.status) >= 500; pinError = error; }
        await finishListingSubmission(listingSubmission, pinError);
        return;
      }
      if (shouldPromote && !savedListing.pinned && state.editingListingId && state.listingMode === "regular") {
        // Editing is free; VIP has its own server-priced confirmation, including shortfall.
        await finishListingSubmission(listingSubmission);
        return promoteListing(savedListing.id);
      }
      let promotionError = null;
      if (shouldPromote && !savedListing.pinned && (state.editingListingId || state.listingMode === "unique")) {
        try {
          const promotionPath = state.listingMode === "unique" ? `/admin/listings/${savedListing.id}/promote` : `/listings/${savedListing.id}/promote`;
          await api.request(promotionPath, { method: "POST" });
        } catch (error) { promotionError = error; }
      }
      await finishListingSubmission(listingSubmission, promotionError);
    } catch (error) {
      if (
        listingSubmission
        && listingSubmission.method === "POST"
        && Number(error.status) === 402
        && error.detail?.purpose === "listing_promotion"
      ) {
        return openListingPromotionTopup(listingSubmission, error);
      }
      const errorId = error?.photoIndex || error?.status !== undefined ? reportClientError(error.photoIndex ? "listing_photo_upload" : "listing_publish", error) : null;
      notify(`${error.message}${errorId ? ` Код: ${errorId}` : ""}`);
    }
    finally { button.disabled = false; form.elements.photos.disabled = false; button.textContent = originalButtonText; }
  }

  async function finishListingSubmission(submission, promotionError = null) {
    elements.carForm.reset();
    state.photoFiles = [];
    renderPhotoPreviews();
    state.editingListingId = null;
    state.pendingListingRequestId = null;
    try {
      const refreshed = await refreshMarketplace();
      await navigate(submission.targetView);
      if (refreshed?.some(item => item.status === "rejected")) throw new Error("refresh_incomplete");
      if (promotionError?.unconfirmed) notify("Объявление сохранено. Результат VIP-закрепления не удалось подтвердить. Проверьте его в профиле; повторно публиковать объявление не нужно.");
      else if (promotionError) notify(`Объявление сохранено, но не закреплено: ${promotionError.message}`);
      else notify(submission.wasEditing ? "Объявление обновлено бесплатно" : "Объявление опубликовано");
      if (submission.publishedPaidListingId) await openListingDetails(submission.publishedPaidListingId);
    } catch (error) {
      reportClientError("listing_refresh_after_commit", error);
      notify(`Объявление сохранено${promotionError && !promotionError.unconfirmed ? ", но не закреплено" : ""}, но данные не удалось обновить. Откройте раздел заново. Повторная публикация не нужна.`);
    }
  }

  async function openListingPromotionTopup(submission, error, listingId = null, renewalId = null) {
    let quote;
    try { quote = await api.request(renewalId ? `/vip/renewals/${encodeURIComponent(renewalId)}` : "/vip/quote"); } catch (failure) { notify(failure.message); return; }
    const signature = JSON.stringify({ payload: submission?.payload, listingId, renewalId });
    if (state.pendingPromotionRequest?.signature !== signature) state.pendingPromotionRequest = { signature, id: createRequestId() };
    state.purchaseFlow = {
      kind: "listing-promotion-topup",
      stage: "topup",
      busy: false,
      intentId: null,
      requestId: state.pendingPromotionRequest.id,
      missing: quote.stars,
      submission,
      listingId: quote.listing_id || listingId,
      renewalId,
    };
    elements.purchaseModal.classList.toggle("vip-renewal-modal", Boolean(renewalId));
    elements.purchaseModal.querySelector(".eyebrow").textContent = renewalId ? "Предложение для вашего автомобиля" : "VIP-закрепление";
    elements.purchaseModalTitle.textContent = renewalId ? "Продление VIP" : "VIP-закрепление";
    elements.purchaseModalText.textContent = `${renewalId ? `${quote.title}\nВаше VIP-закрепление завершилось.\n` : ""}Стоимость: ${formatNumber(quote.cost_af)} AF · ${quote.duration_hours} ч. С баланса: ${formatNumber(quote.balance_af)} AF. Доплатить: ${quote.stars} ⭐.`;
    elements.purchaseModalAmount.textContent = renewalId
      ? `${quote.duration_hours === 72 ? "3 дня" : `${quote.duration_hours} ч.`} — ${quote.price_stars} ⭐`
      : `${formatNumber(quote.cost_af)} AF`;
    elements.purchaseModalNote.textContent = `AF резервируются до оплаты. При отмене резерв освобождается. Курс доплаты: 1 ⭐ = ${quote.af_per_star} AF.${Number(quote.rounding_credit_af) ? ` Остаток ${formatNumber(quote.rounding_credit_af)} AF останется на балансе.` : ""}`;
    elements.purchaseModalAction.textContent = quote.stars ? `${renewalId ? "Продлить за" : "Оплатить"} ${quote.stars} ⭐` : `${renewalId ? "Продлить за" : "Оплатить"} ${formatNumber(quote.cost_af)} AF`;
    elements.purchaseModalAction.disabled = false;
    openDialog(elements.purchaseModal);
  }

  function findListing(id) { return [state.selectedListing, ...state.regular, ...state.unique, ...(state.profile?.active_listings || [])].filter(Boolean).find((item) => item.id === id); }

  function listingNavigationEntry() {
    return { view: "listing-detail", listingId: state.selectedListing?.id, scrollY: window.scrollY, ...listingDetail.snapshot() };
  }

  async function openListingDetails(id, options = {}) {
    const opening = state.listingOpening = (state.listingOpening || 0) + 1;
    const navigationVersion = state.navigationVersion || 0;
    try {
      const listing = await api.request(`/listings/${id}`);
      if (opening !== state.listingOpening || navigationVersion !== (state.navigationVersion || 0)) return false;
      if (!options.back && state.currentView === "listing-detail" && state.selectedListing?.id !== listing.id) state.navigationStack.push(listingNavigationEntry());
      state.selectedListing = listing;
      track("listing_viewed", listing.id);
      state.previousView = state.currentView === "listing-detail" ? state.previousView : state.currentView;
      renderListingPage();
      await navigate("listing-detail", { back: options.back, restore: options.restore });
      if (options.restore) {
        listingDetail.restore(options.restore);
        requestAnimationFrame(() => { if (state.currentView === "listing-detail" && state.selectedListing?.id === listing.id) window.scrollTo({ top: options.restore.scrollY || 0, behavior: "instant" }); });
      }
      window.setTimeout(() => { if (state.selectedListing?.id === id && state.currentView === "listing-detail") void recordListingView(id); }, 750);
      return true;
    } catch (error) { if (opening === state.listingOpening) notify(error.message); return false; }
  }

  function renderListingPage() {
    const listing = state.selectedListing;
    if (!listing) return;
    const changedListing = state.renderedListingId !== listing.id;
    state.renderedListingId = listing.id;
    const isCar = listing.product_kind !== "account";
    listingDetail.render(listing);
    const imageUrl = safeArray(listing.images)[0];
    const sold = listing.status !== "active";
    elements.listingPageImage.parentElement.classList.toggle("is-sold", sold);
    elements.listingPageSold.hidden = !sold;
    elements.listingPageImage.hidden = isCar || sold || !imageUrl;
    elements.listingPageImagePlaceholder.hidden = sold || Boolean(imageUrl);
    if (imageUrl && !isCar) elements.listingPageImage.src = imageUrl;
    else elements.listingPageImage.removeAttribute("src");
    elements.listingPageKind.textContent = listing.listing_type === "unique" ? "Уникальная машина" : "Объявление";
    if (listing.product_kind === "account") elements.listingPageKind.textContent = "Аккаунт · ⚡ Автовыдача";
    const gameName = listingGameLabel(listing);
    document.getElementById("listingPageGame").textContent = gameName;
    document.getElementById("listingPageGameNote").textContent = listing.game_version ? `${listing.product_kind === "account" ? "Аккаунт" : "Машина"} из ${gameName}` : gameName;
    elements.listingPageTitle.textContent = listingTitle(listing);
    elements.listingPageBrand.textContent = listing.brand || "Автомобиль";
    const effectivePrice = listing.effective_price_af_coins ?? listing.price_af_coins;
    elements.listingPagePrice.textContent = formatNumber(effectivePrice);
    elements.listingPageDescription.textContent = listing.description || "Описание не указано";
    elements.listingPageSpecs.replaceChildren(...(listing.product_kind === "account" ? ["Аккаунт", "Автоматическая выдача", `Статус: ${statusLabel(listing.status)}`] : [
      `Мощность: ${listing.power_hp} л.с.`,
      `Максимальная скорость: ${listing.max_speed_kph} км/ч`,
      `Передача: ${deliveryTimeLabel(listing.delivery_time_estimate)}`,
      `Статус: ${statusLabel(listing.status)}`,
    ]).map((value, index) => { const item = document.createElement("span");
      if (isCar) { item.append(listingDetail.icon(["engine", "speed", "time", "status"][index]), document.createTextNode(value.replace(/^(Мощность: |Максимальная скорость: |Передача: |Статус: )/, ""))); }
      else item.textContent = value;
      return item; }));
    let video = document.getElementById("accountListingVideo");
    if (!video) { video = document.createElement("div"); video.id = "accountListingVideo"; video.className = "account-video"; elements.listingPageImage.parentElement.append(video); }
    accountSales.video(video, listing);
    elements.listingPageViews.textContent = `👁 ${Number(listing.views_count || 0)} просмотров`;
    renderListingLike(elements.listingPageLike, listing.liked_by_me, listing.likes_count);
    const isOwner = listing.seller_id === state.me?.user.id;
    elements.listingPageLike.disabled = isOwner;
    elements.listingPageBuy.hidden = isOwner;
    document.getElementById("listingPageActions").hidden = isOwner;
    elements.listingPageChat.hidden = isOwner;
    if (changedListing || isOwner) elements.listingPageOfferButton.hidden = isOwner;
    if (isCar) {
      elements.listingPageChat.replaceChildren(listingDetail.icon("chat"), document.createTextNode("Написать"));
      elements.listingPageOfferButton.replaceChildren(listingDetail.icon("offer"), document.createTextNode("Предложить цену"));
    } else {
      elements.listingPageChat.textContent = "Написать продавцу"; elements.listingPageOfferButton.textContent = "Предложить свою цену";
    }
    if (changedListing || isOwner) elements.listingPageOffer.hidden = true;
    elements.listingPageBuy.disabled = listing.status !== "active";
    elements.listingPageBuy.textContent = `Купить за ${formatNumber(effectivePrice)} AF`;
    if (changedListing || elements.listingPageOffer.hidden) elements.listingOfferAmount.value = String(effectivePrice);
  }

  async function likeSelectedListing() {
    if (!state.selectedListing) return;
    await toggleListingLike(state.selectedListing.id);
  }

  function buySelectedListing() {
    if (state.selectedListing) void buyNowFlow(state.selectedListing.id);
  }

  function chatFromSelectedListing() {
    if (state.selectedListing) void startConversation(state.selectedListing.id);
  }

  function showListingOfferForm() {
    elements.listingPageOffer.hidden = false;
    elements.listingPageOfferButton.hidden = true;
    window.setTimeout(() => elements.listingOfferAmount.focus({ preventScroll: true }), 30);
  }

  async function submitListingOffer(event) {
    event.preventDefault();
    if (!state.selectedListing) return;
    const amount = Number(elements.listingOfferAmount.value);
    if (!Number.isFinite(amount) || amount < 1) return notify("Цена предложения должна быть не меньше 1 AF");
    await createOffer(amount, state.selectedListing.id);
  }

  function editListing(id) {
    const listing = findListing(id); if (!listing) return;
    if (listing.product_kind === "account") return void accountSales.editor(listing);
    state.listingMode = listing.listing_type;
    state.editingListingId = id;
    state.pendingListingRequestId = null;
    state.photoFiles = [];
    elements.carForm.reset(); renderPhotoPreviews();
    void loadImagePolicy();
    elements.carForm.elements.game_version.value = listing.game_version || "";
    renderListingGameSelection();
    elements.brandInput.value = listing.brand;
    elements.carForm.elements.power_hp.value = listing.power_hp; elements.carForm.elements.max_speed_kph.value = listing.max_speed_kph; elements.carForm.elements.description.value = listing.description; elements.priceInput.value = listing.price_af_coins;
    elements.carForm.elements.delivery_time_estimate.value = listing.delivery_time_estimate || "up_to_1h";
    document.getElementById("listingType").value = listing.listing_type;
    document.getElementById("addTitle").textContent = "Редактировать объявление";
    const freeAdminPromotion = state.me.user.role === "admin" && listing.listing_type === "unique";
    configurePromotionOption(freeAdminPromotion);
    elements.carForm.elements.promote_for_24h.checked = false;
    openSecondary("add");
  }

  async function deleteListing(id) {
    if (findListing(id)?.product_kind === "account" && !await accountSales.available()) return;
    if (!(await confirmAction("Удалить объявление? Это действие нельзя отменить."))) return;
    try { await api.request(`/listings/${id}`, { method: "DELETE" }); await refreshMarketplace(); notify("Объявление удалено"); }
    catch (error) { notify(error.message); }
  }

  async function promoteListing(id) {
    const source = findListing(id);
    if (source?.product_kind === "account") return void accountSales.pin(source);
    const freeAdminPromotion = state.me?.user.role === "admin" && source?.listing_type === "unique";
    if (!freeAdminPromotion) {
      if (vipPinning && await vipPinning.existing(id)) return;
      return openListingPromotionTopup(null, null, id);
    }
    try { const listing = await api.request(freeAdminPromotion ? `/admin/listings/${id}/promote` : `/listings/${id}/promote`, { method: "POST" }); await refreshMarketplace(); notify(`Объявление закреплено до ${formatDate(listing.pinned_until)}`); }
    catch (error) {
      if (!freeAdminPromotion && Number(error.status) === 402 && error.detail?.purpose === "listing_promotion") {
        return openListingPromotionTopup(null, error, id);
      }
      notify(error.message);
    }
  }

  function previewPhotos(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = ""; // Re-selecting the same failed file must fire change.
    if (elements.carForm.querySelector('[type="submit"]').disabled) return;
    if (!files.length) return; // Cancelling the picker never destroys the draft.
    if (files.length + state.photoFiles.length > 10) {
      return notify("Можно добавить не более 10 фотографий");
    }
    // MIME and filename are hints, not evidence. The decoder checks contents.
    const maxBytes = state.imagePolicy?.source_max_bytes || 64 * 1024 * 1024;
    const oversized = files.find((file) => file.size > maxBytes);
    if (oversized) {
      return notify(`Фотография «${oversized.name}» превышает ${Math.floor(maxBytes / 1024 / 1024)} МБ`);
    }
    state.photoFiles.push(...files);
    renderPhotoPreviews();
    // Only normalized, persisted thumbnails enter <img>. Ten original phone
    // photos must never be decoded simultaneously just for local previews.
    files.forEach(file => { void uploadListingPhoto(file).catch(error => {
      reportClientError("listing_photo_upload", error);
    }); });
  }

  async function loadImagePolicy() {
    try {
      state.imagePolicy = await api.request("/uploads/policy");
      const hint = document.querySelector(".photo-upload small");
      if (hint && state.imagePolicy.max_bytes) hint.textContent = `До 10 фотографий, исходники до ${Math.floor((state.imagePolicy.source_max_bytes || state.imagePolicy.max_bytes) / 1024 / 1024)} МБ. Автоматически уменьшим и сохраним по очереди.`;
    } catch (_error) { /* Server validation remains authoritative offline. */ }
  }

  function uploadListingPhoto(file) {
    if (state.photoTasks.has(file)) return state.photoTasks.get(file);
    const task = state.photoQueue.then(() => saveListingPhoto(file));
    state.photoTasks.set(file, task);
    state.photoQueue = task.catch(() => {});
    void task.finally(() => {
      state.photoTasks.delete(file);
      renderPhotoPreviews();
    }).catch(() => {});
    return task;
  }

  async function saveListingPhoto(file) {
    if (!state.photoFiles.includes(file)) return null; // Removed before its queue turn.
    try {
      let url = state.photoUploads.get(file);
      if (!url) {
        url = (await api.upload(file, "/uploads", { maxBytes: state.imagePolicy?.max_bytes, sourceMaxBytes: state.imagePolicy?.source_max_bytes })).url;
        if (!url) throw new Error("Сервер не вернул адрес фотографии. Попробуйте снова.");
        state.photoUploads.set(file, url);
      }
      // Verify the persisted media through the same public route used by cards.
      // Keep its URL on a network failure: retry does not upload it again.
      await new Promise((resolve, reject) => {
        const image = new Image();
        const timer = setTimeout(() => { image.onload = image.onerror = null; reject(new Error("Не удалось проверить сохранённую фотографию. Проверьте интернет и повторите.")); }, 15000);
        image.onload = () => { clearTimeout(timer); resolve(); };
        image.onerror = () => { clearTimeout(timer); reject(new Error("Сохранённая фотография пока недоступна. Повторите проверку.")); };
        image.src = photoPreviewUrl(url);
      });
      state.photoErrors.delete(file);
      return url;
    } catch (error) { state.photoErrors.set(file, error.message); throw error; }
  }

  function photoPreviewUrl(url) {
    return absoluteMediaUrl(url) + (url.includes("?") ? "&" : "?") + "preview=true";
  }

  function renderPhotoPreviews() {
    elements.photoPreview.replaceChildren(...state.photoFiles.map((file, index) => {
      const tile = document.createElement("div"); tile.className = "photo-preview-item";
      const image = document.createElement("img");
      const savedUrl = state.photoUploads.get(file);
      if (savedUrl) image.src = photoPreviewUrl(savedUrl);
      else image.hidden = true;
      image.alt = `Фотография ${index + 1}`;
      const label = document.createElement("small"); label.textContent = `${file.name}${savedUrl ? " · сохранено" : state.photoErrors.has(file) ? "" : " · подготовка и загрузка…"}`;
      image.onerror = () => { image.hidden = true; label.textContent = `${file.name} · превью временно недоступно`; };
      const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Убрать"; remove.setAttribute("aria-label", `Убрать фотографию ${index + 1}`);
      remove.onclick = () => { if (elements.carForm.querySelector('[type="submit"]').disabled) return; state.photoFiles.splice(index, 1); renderPhotoPreviews(); };
      tile.append(image, label, remove);
      if (state.photoErrors.has(file)) {
        const error = document.createElement("small"); error.className = "photo-preview-error"; error.textContent = state.photoErrors.get(file);
        const retry = document.createElement("button"); retry.type = "button"; retry.textContent = "Повторить загрузку";
        retry.onclick = async () => {
          const submit = elements.carForm.querySelector('[type="submit"]');
          if (submit.disabled) return;
          submit.disabled = retry.disabled = true;
          elements.carForm.elements.photos.disabled = true;
          try { await uploadListingPhoto(file); notify("Фотография сохранена"); }
          catch (failure) { notify(`${failure.message} Код: ${reportClientError("listing_photo_upload", failure)}`); }
          finally { submit.disabled = false; elements.carForm.elements.photos.disabled = false; renderPhotoPreviews(); }
        };
        tile.append(error, retry);
      }
      return tile;
    }));
  }

  function beginPriceFilterInput(event) {
    document.body.classList.add("filter-keyboard-open");
    const control = event.currentTarget;
    window.setTimeout(() => {
      if (control?.isConnected && document.activeElement === control) control.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
    }, 80);
  }

  function endPriceFilterInput() {
    document.body.classList.remove("filter-keyboard-open");
    renderListings();
  }

  function finishPriceFilterInput(event) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    renderListings();
    event.currentTarget.blur();
  }

  function selectPrice(button) {
    document.querySelectorAll("[data-price]").forEach((item) => item.classList.toggle("is-active", item === button));
    elements.priceInput.value = button.dataset.price;
  }

  async function loadCatalog() {
    if (state.catalog.brands?.length) return;
    try {
      state.catalog = await api.resource("data/vehicle_catalog.json", { timeoutMs: 8000, retries: 1 });
      state.failedOptional.delete("catalog");
    } catch (error) {
      state.failedOptional.add("catalog");
      reportClientError("catalog_suggestions", error);
      updateSyncStatus();
    }
  }

  async function updateBrandSuggestions() {
    await loadCatalog();
    const query = elements.brandInput.value.trim().toLowerCase();
    const matches = state.catalog.brands.filter((brand) => brand.name.toLowerCase().startsWith(query));
    fillDatalist("brandSuggestions", matches.map((brand) => brand.name));
  }

  function fillDatalist(id, values) {
    const list = document.getElementById(id);
    list.replaceChildren(...values.map((value) => new Option(value, value)));
  }

  function updateFilterOptions() {
    setSelectOptions(elements.brandFilter, "Автомобиль", uniqueValues(state.regular.map((item) => item.brand)));
  }

  function setSelectOptions(select, placeholder, values) {
    const current = select.value;
    // A sold/removed last car for a brand must not silently reset the filter.
    const available = current && !values.includes(current) ? [current, ...values] : values;
    const options = ["", ...available];
    if (select.options.length === options.length && options.every((value, index) => select.options[index].value === value)) return;
    select.replaceChildren(new Option(placeholder, ""), ...available.map((value) => new Option(value, value)));
    select.value = current;
  }

  function toggleExtraFilters() {
    const open = elements.extraFilters.hidden;
    elements.extraFilters.hidden = !open;
    elements.extraFiltersButton.setAttribute("aria-expanded", String(open));
  }

  function resetFilters() {
    [elements.marketGameFilter, elements.brandFilter, elements.priceMinFilter, elements.priceMaxFilter, elements.powerFilter, elements.speedFilter].forEach((control) => { control.value = ""; });
    renderListings();
  }

  function renderProfile() {
    const profile = state.profile;
    if (!profile) return;
    document.getElementById("activeCount").textContent = profile.active_listings.length;
    document.getElementById("soldCount").textContent = profile.sold_listings.length;
    renderMiniListings(elements.profileActive, profile.active_listings, "Активных объявлений пока нет", true);
    renderMiniListings(elements.profileSold, profile.sold_listings, "Проданных товаров пока нет");
    renderHistory(profile.wallet_transactions);
    renderWithdrawalHistory(profile.withdrawals);
    renderDeals(profile.deal_threads || []);
    renderConversations(profile.conversations || []);
  }

  function renderTrainingLibrary() {
    if (!elements.personalTrainingPurchases || !elements.automaticTrainingPurchases) return;
    elements.personalTrainingPurchases.closest(".training-library").hidden = state.trainingPurchases.length === 0;
    const personal = state.trainingPurchases.filter((item) => item.product_type === "personal");
    const automatic = state.trainingPurchases.filter((item) => item.product_type === "automatic");
    elements.personalTrainingPurchases.replaceChildren(...personal.map(createTrainingLibraryCard));
    elements.automaticTrainingPurchases.replaceChildren(...automatic.map(createTrainingLibraryCard));
    document.getElementById("personalTrainingEmpty").hidden = personal.length > 0;
    document.getElementById("automaticTrainingEmpty").hidden = automatic.length > 0;
  }

  function createTrainingLibraryCard(purchase) {
    const card = document.createElement("article"); card.className = "training-library-card";
    const image = document.createElement("img"); image.src = absoluteMediaUrl(purchase.cover_url_snapshot); image.alt = purchase.title_snapshot; image.loading = "lazy"; image.decoding = "async";
    const copy = document.createElement("div");
    const title = document.createElement("strong"); title.textContent = purchase.title_snapshot;
    const date = document.createElement("small"); date.textContent = `Куплено ${formatDate(purchase.created_at)}`;
    const status = document.createElement("span");
    status.textContent = purchase.product_type === "personal" ? trainingPurchaseStatusLabel(purchase.status) : trainingDeliveryStatusLabel(purchase.delivery_status);
    copy.append(title, status, date);
    const open = document.createElement("button"); open.type = "button"; open.className = "training-library-card__open"; open.dataset.openTrainingPurchase = purchase.id;
    const mark = document.createElement("span"); mark.textContent = "Куплено ✓ · Открыть"; copy.append(mark);
    open.append(image, copy); card.append(open);
    if (purchase.product_type === "automatic" && purchase.status === "completed") {
      const repeat = document.createElement("button"); repeat.type = "button"; repeat.dataset.trainingRedeliver = purchase.id; repeat.textContent = purchase.delivery_status === "sending" ? "Отправляется…" : "Получить материалы повторно"; repeat.disabled = purchase.delivery_status === "sending";
      card.append(repeat);
    }
    return card;
  }

  function renderMiniListings(container, listings, emptyText, ownerControls = false) {
    state.profileListingSnapshots ||= new WeakMap();
    const snapshot = JSON.stringify([ownerControls, emptyText, listings]);
    if (state.profileListingSnapshots.get(container) === snapshot) return;
    if (!listings.length) {
      const empty = document.createElement("div");
      empty.className = "history-empty";
      empty.textContent = emptyText;
      container.replaceChildren(empty);
      state.profileListingSnapshots.set(container, snapshot);
      return;
    }
    container.replaceChildren(...listings.map((listing) => {
      const row = document.createElement("article");
      row.className = "profile-mini-card";
      const media = document.createElement("button"); media.type = "button"; media.className = "profile-listing-media";
      media.dataset.openListing = listing.id; media.setAttribute("aria-label", `Открыть ${listingTitle(listing)}`);
      const photos = safeArray(listing.images).filter(url => typeof url === "string" && url).slice(0, 2);
      media.classList.toggle("has-pair", photos.length > 1);
      if (!photos.length) media.textContent = "AF";
      photos.forEach((url, index) => {
        const image = document.createElement("img");
        // Only our persisted media endpoint supports thumbnails. Legacy/external
        // image URLs keep their original query/signature and are never rewritten.
        image.src = profileThumbnailUrl(url); image.alt = `${listingTitle(listing)}${index ? ", второе фото" : ""}`;
        image.loading = "lazy"; image.decoding = "async";
        image.addEventListener("error", () => {
          state.profileListingSnapshots.delete(container);
          image.remove(); const count = media.querySelectorAll("img").length;
          media.classList.toggle("has-pair", count > 1);
          if (!count) media.textContent = "AF";
        }, { once: true });
        media.append(image);
      });
      const copy = document.createElement("div"); copy.className = "profile-listing-copy";
      const title = document.createElement("h2"); title.className = "profile-listing-title"; title.textContent = listingTitle(listing);
      const meta = document.createElement("div"); meta.className = "profile-listing-meta";
      const game = document.createElement("span"); game.textContent = listingGameLabel(listing);
      const status = document.createElement("span"); status.className = "profile-listing-status";
      status.classList.toggle("is-available", listing.status === "active"); status.textContent = statusLabel(listing.status);
      meta.append(game, status);
      if (listing.pinned) {
        const vip = document.createElement("span"); vip.className = "profile-listing-vip"; vip.textContent = "👑 VIP";
        if (listing.pinned_until) vip.title = `До ${formatDate(listing.pinned_until)}`;
        meta.append(vip);
      }
      copy.append(title, meta);
      const price = document.createElement("b"); price.className = "profile-listing-price";
      const amount = document.createElement("span"); amount.textContent = formatNumber(listing.effective_price_af_coins ?? listing.price_af_coins);
      price.append(amount, coin("af-coin--small"));
      row.append(media, copy, price);
      if (ownerControls) {
        const actions = document.createElement("div"); actions.className = "profile-card-actions";
        const edit = profileActionButton("edit", "Изменить"); edit.dataset.editListing = listing.id;
        const promote = profileActionButton("pin", listing.pinned ? "Закреплено" : "Закрепить"); promote.dataset.promoteListing = listing.id; promote.disabled = listing.pinned;
        if (listing.pinned_until) promote.title = `Закреплено до ${formatDate(listing.pinned_until)}`;
        const remove = profileActionButton("trash", "Удалить"); remove.dataset.deleteListing = listing.id; remove.className = "is-danger";
        actions.append(edit, promote, remove); row.append(actions);
      }
      return row;
    }));
    state.profileListingSnapshots.set(container, snapshot);
  }

  function profileActionButton(iconName, label) {
    const button = document.createElement("button"); button.type = "button";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.classList.add("profile-icon"); svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use"); use.setAttribute("href", `#profile-icon-${iconName}`); svg.append(use);
    const text = document.createElement("span"); text.textContent = label; button.append(svg, text); return button;
  }

  function profileThumbnailUrl(url) {
    const resolved = absoluteMediaUrl(url);
    try {
      const source = new URL(resolved, window.location.origin);
      if (source.origin === new URL(api.baseUrl, window.location.origin).origin && /^\/api\/media\/[^/]+$/.test(source.pathname)) {
        source.searchParams.set("preview", "true"); return source.href;
      }
    } catch (_error) { /* A malformed historical URL must not break the profile. */ }
    return resolved;
  }

  function renderHistory(transactions) {
    const presentation = transactions.flatMap(presentWalletTransaction);
    document.getElementById("historyEmpty").hidden = presentation.length > 0;
    elements.history.replaceChildren(...presentation.map((item) => {
      const row = document.createElement("div"); row.className = "history-item";
      const copy = document.createElement("div");
      const title = document.createElement("strong"); title.textContent = item.description;
      const date = document.createElement("span"); date.textContent = formatDate(item.created_at);
      copy.append(title, date);
      const amount = document.createElement("b"); if (Number(item.amount) < 0) amount.className = "is-negative";
      amount.append(document.createTextNode(`${Number(item.amount) > 0 ? "+" : ""}${formatNumber(item.amount)} `), coin("af-coin--small"));
      row.append(copy, amount); return row;
    }));
  }

  function presentWalletTransaction(item) {
    const hiddenTypes = new Set(["platform_commission", "purchase_completed", "dispute_completed", "training_purchase_completed", "vip_reservation", "vip_topup_reserved", "vip_reservation_released"]);
    if (hiddenTypes.has(item.type)) return [];
    const labels = {
      protection_hold: "Покупка · средства под защитой",
      account_publication: "Публикация дополнительного аккаунта",
      sale_income: "💰 Продажа автомобиля",
      star_payment_credit: "⭐ Пополнение",
      referral_milestone: "👥 Награда за приглашения",
      seller_vip_purchase: "👑 Покупка VIP-подписки",
      game_service_reserved: "🛠 Игровая услуга — резерв средств",
      game_service_completed: "✅ Услуга выполнена — оплата из резерва, не повторное списание",
      game_service_released: "↩️ Игровая услуга — возврат резерва",
      referral_commission: "👥 Реферальный бонус",
      refund: "↩️ Возврат",
      seller_timeout_refund: "↩️ Возврат",
      dispute_refund: "↩️ Возврат",
      training_purchase: "🎓 Покупка обучения",
      training_purchase_reserved: "🎓 Покупка обучения",
      training_sale: "🎓 Продажа обучения",
      listing_promotion: "✨ Закрепление объявления",
      withdrawal_reserved: "Вывод средств — на проверке",
      withdrawal_paid: "Вывод средств — выплачено",
      withdrawal_rejected: "↩️ Возврат заявки на вывод",
      withdrawal_cancelled: "↩️ Возврат заявки на вывод",
      admin_adjustment: "Корректировка баланса",
    };
    return [{ ...item, description: labels[item.type] || "Операция с AF Coins" }];
  }

  function renderWithdrawalHistory(withdrawals) {
    if (!withdrawals.length) {
      const empty = document.createElement("div"); empty.className = "history-empty"; empty.textContent = "Заявок на вывод пока нет";
      elements.withdrawalHistory.replaceChildren(empty); return;
    }
    elements.withdrawalHistory.replaceChildren(...withdrawals.map((item) => {
      const row = document.createElement("div"); row.className = "history-item withdrawal-history-item";
      const copy = document.createElement("div");
      const title = document.createElement("strong"); title.textContent = `${item.public_id} · ${formatNumber(item.amount)} AF Coins · ${withdrawalStatusLabel(item.status)}`;
      const date = document.createElement("span"); date.textContent = formatDate(item.created_at); copy.append(title, date);
      if (item.payout_method === "manual_fragment") { const detail = document.createElement("small"); detail.textContent = `Fragment · к выплате ${item.payout_stars} Stars · комиссия ${formatNumber(item.fee_af)} AF. ${item.rejection_reason || ""}`; copy.append(detail); }
      else if (item.gift_plan) { const gifts = document.createElement("small"); gifts.textContent = `Подарки: ${item.gift_plan.map(gift => `${gift.quantity} × ${gift.star_count} Stars`).join(" + ")}. Комиссия: ${formatNumber(item.fee_af)} AF. Отправлено подарков стоимостью: ${item.gift_delivered_stars || 0} Stars; осталось: ${item.gift_remaining_stars ?? item.payout_stars} Stars. ${item.rejection_reason || ""}`; copy.append(gifts); }
      row.append(copy);
      const support = document.createElement("button"); support.textContent = "Помощь по заявке";
      support.addEventListener("click", () => openWithdrawalSupport(item.id, false)); row.append(support);
      if (item.status === "pending") { const cancel = document.createElement("button"); cancel.dataset.cancelWithdrawal = item.id; cancel.textContent = "Отменить"; row.append(cancel); }
      return row;
    }));
  }

  async function cancelOwnWithdrawal(id) {
    try { await api.request(`/withdrawals/${id}/cancel`, { method: "POST" }); await refreshMarketplace(); notify("Заявка отменена, AF Coins возвращены"); }
    catch (error) { notify(error.message); }
  }

  function renderDeals(threads) {
    document.getElementById("dealsEmpty").hidden = threads.length > 0;
    elements.activeDeals.replaceChildren(...threads.map((thread) => {
      const row = document.createElement("article"); row.className = "deal-row activity-deal-row";
      const photo = document.createElement("div"); photo.className = "activity-deal-photo";
      if (thread.listing?.images?.[0]) {
        const image = document.createElement("img"); image.src = absoluteMediaUrl(thread.listing.images[0]); image.alt = listingTitle(thread.listing); image.loading = "lazy"; photo.append(image);
      } else { photo.textContent = "AF"; photo.setAttribute("aria-label", "Без фотографии"); }
      const copy = document.createElement("div"); const title = document.createElement("strong"); title.textContent = listingTitle(thread.listing);
      const game = document.createElement("small"); game.textContent = listingGameLabel(thread.listing);
      const date = document.createElement("small"); date.textContent = formatDate(thread.last_message_at || thread.created_at); copy.append(title, game, date);
      const identity = document.createElement("span"); identity.textContent = [thread.counterparty?.name || "Пользователь", thread.counterparty?.username ? `@${thread.counterparty.username}` : ""].filter(Boolean).join(" · ");
      const role = document.createElement("small"); role.textContent = String(thread.buyer_id) === String(state.me.user.id) ? "Вы — покупатель" : "Вы — продавец";
      const price = document.createElement("span"); price.textContent = `${formatNumber(thread.deal?.price_af_coins ?? thread.accepted_price_af_coins ?? thread.listing?.price_af_coins)} AF Coins`;
      const preview = document.createElement("small"); preview.textContent = thread.last_message || "Чат сделки";
      copy.append(role, identity, price, preview);
      const unread = Number(state.unreadConversations.find(item => String(item.conversation_id) === String(thread.id))?.unread_count ?? thread.unread_count ?? 0);
      if (unread) { const badge = document.createElement("span"); badge.className = "conversation-unread"; badge.textContent = unread > 9 ? "9+" : String(unread); copy.append(badge); }
      const meta = document.createElement("div"); meta.className = "deal-row__meta";
      const status = document.createElement("b"); status.textContent = thread.deal ? dealStatusLabel(thread.deal.status) : "Торг";
      const chat = document.createElement("button"); chat.type = "button"; chat.dataset.openDealThread = thread.id; chat.dataset.dealId = thread.deal?.id || ""; chat.textContent = "Открыть чат";
      meta.append(status, chat); row.append(photo, copy, meta); return row;
    }));
  }

function renderConversations(conversations) {
  const visibleConversations = conversations;
  const empty = document.getElementById("conversationsEmpty");

  empty.hidden = visibleConversations.length > 0;
  elements.conversationList.replaceChildren();

  visibleConversations.forEach((conversation) => {
    const row = document.createElement("div");
    row.className = "conversation-row";

    const open = document.createElement("button");
    open.type = "button";
    open.className = "conversation-open";
    open.dataset.openConversation = conversation.id;

    const avatar = document.createElement("span"); avatar.className = "conversation-avatar";
    const avatarFallback = document.createElement("span"); avatarFallback.textContent = (conversation.counterparty.name || conversation.counterparty.username || "A").slice(0, 1).toUpperCase(); avatar.append(avatarFallback);
    if (conversation.counterparty.photo_url) { const image = document.createElement("img"); image.src = conversation.counterparty.photo_url; image.alt = ""; image.addEventListener("load", () => { avatarFallback.hidden = true; }); avatar.append(image); }
    const primary = document.createElement("span"); primary.className = "conversation-primary";
    const name = document.createElement("strong"); name.textContent = conversation.counterparty.name || "Пользователь";
    const time = document.createElement("time"); time.textContent = formatMessageTime(conversation.last_message_at);
    primary.append(name, time);
    const secondary = document.createElement("span"); secondary.className = "conversation-secondary";
    const preview = document.createElement("span"); preview.className = "conversation-preview"; preview.textContent = conversation.last_message || "Переписка";
    const username = document.createElement("span"); username.className = "conversation-username"; username.textContent = conversation.counterparty.username ? `@${conversation.counterparty.username}` : "";
    secondary.append(preview, username);
    open.append(avatar, primary, secondary);

    const unreadSummary = state.unreadConversations.find(
      (item) => String(item.conversation_id) === String(conversation.id)
    );
    const unreadCount = Number(
      unreadSummary?.unread_count || 0
    );

    if (unreadCount > 0) {
      const badge = document.createElement("span");
      badge.className = "conversation-unread";
      badge.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
      open.append(badge);
    }

    const del = document.createElement("button");
    del.className = "conversation-delete";
    del.dataset.hideConversation = conversation.id;
    del.textContent = "Скрыть";

    row.append(open, del);
    elements.conversationList.append(row);
  });
}

async function hideConversation(conversationId) {
  try {
    await api.request(`/conversations/${conversationId}/hide`, { method: "POST" });
    if (state.profile) state.profile.conversations = state.profile.conversations.filter((item) => String(item.id) !== String(conversationId));
    renderConversations(state.profile?.conversations || []);
    notify("Чат скрыт. Новое сообщение вернёт его в список");
  } catch (error) { notify(error.message); }
}

async function hideCurrentConversation() {
  if (!state.currentConversation?.id) return navigate(state.previousView || "market");
  await hideConversation(state.currentConversation.id);
  navigate("profile");
  switchProfileTab("chats");
}
  function openFrozenDeals() {
    switchProfileTab("deals");
    const frozen = Number(state.profile?.wallet.frozen_balance || 0);
    notify(frozen > 0 ? "Средства заморожены в активных сделках или заявках на вывод" : "Замороженных средств сейчас нет");
  }

  function selectProfileAction(button = null) {
    document.querySelectorAll(".profile-main-actions > button").forEach(item => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
  }

  function switchProfileTab(tabName) {
    if (!["listings", "deals", "history", "chats"].includes(tabName)) return;
    if (tabName !== "listings") void navigate("activity");
    document.querySelectorAll("[data-activity-tab]").forEach((button) => {
      const active = button.dataset.activityTab === tabName;
      button.classList.toggle("is-active", active); button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-profile-panel]").forEach((panel) => { panel.hidden = panel.dataset.profilePanel !== tabName; });
  }

  function toggleProfileSection(section) {
    elements.profileActive.hidden = section !== "active";
    elements.profileSold.hidden = section !== "sold";
    document.querySelectorAll("[data-profile-section]").forEach(button => button.setAttribute("aria-expanded", String(button.dataset.profileSection === section)));
  }

  async function startConversation(listingId) {
    try {
      const conversation = await api.request(`/conversations/listing/${listingId}`, { method: "POST" });
      if (conversation.id) return await openConversation(conversation.id, conversation, state.currentView);
      state.currentConversation = conversation;
      state.chatLoadingOlder=false;state.chatOlderScope=null;
      state.messages = [];
      state.previousView = state.currentView;
      renderConversation();
      await navigate("deal-chat");
      void loadDealReminderState();
      document.getElementById("chatInput").focus({ preventScroll: true });
    }
    catch (error) { notify(error.message); }
  }

  async function openConversation(id, prefetched = null, returnView = null, dealId = null) {
    const opening = state.chatOpening = (state.chatOpening || 0) + 1;
    saveChatDraft();
    try {
      const requestedDealId = dealId || prefetched?.deal?.id || null;
      const scopeQuery = requestedDealId ? `?deal_id=${encodeURIComponent(requestedDealId)}` : "";
      const [conversationResult, messagesResult] = await Promise.allSettled([
        prefetched ? Promise.resolve(prefetched) : api.request(`/conversations/${id}${scopeQuery}`),
        api.request(`/conversations/${id}/messages${scopeQuery}`),
      ]);
      if (conversationResult.status === "rejected") throw conversationResult.reason;
      if (opening !== state.chatOpening) return false;
      const conversation = conversationResult.value;
      const messages = messagesResult.status === "fulfilled" ? safeArray(messagesResult.value) : [];
      if (messagesResult.status === "rejected") reportClientError("conversation_messages_initial", messagesResult.reason);
      state.currentConversation = conversation;
      state.chatLoadingOlder=false;state.chatOlderScope=null;
      state.messages = mergeChatMessages(messages, [...(state.chatOutbox?.values() || [])].filter(item => item.conversation_id === id && (item.deal_id || null) === (conversation.deal?.id || null)));
      state.chatHasOlder = messages.length === 100;
      document.getElementById("chatInput").value = state.chatDrafts?.[id] || "";
      state.chatForceBottom = true;
      state.previousView = returnView || (["profile", "activity"].includes(state.currentView) ? state.currentView : "market");
      renderConversation();
      await navigate("deal-chat");
      try {
        void loadDealReminderState();
        await markConversationRead(id, requestedDealId);
        if (state.currentConversation?.id === id && state.currentView === "deal-chat") await refreshOpenConversation();
      } catch (error) {
        reportClientError("conversation_read_refresh", error);
      }
      return true;
    } catch (error) { notify(error.message); return false; }
  }

  async function openDealConversation(dealId) {
    try {
      const conversation = await api.request(`/deals/${dealId}/conversation`, { method: "POST" });
      return await openConversation(conversation.id, conversation, null, dealId);
    } catch (error) { notify(error.message); return false; }
  }

  function renderConversation() {
    const details = state.currentConversation; if (!details) return;
    const scope = `${details.id || ""}:${details.deal?.id || ""}`;
    if (elements.dealMessages.dataset.scope !== scope) { elements.dealMessages.replaceChildren(); elements.dealMessages.dataset.scope = scope; }
    window.AutoFlowChatMedia?.mount({api,notify,scope,enabled:Boolean(details.id&&!details.archived_at&&!["completed","cancelled"].includes(details.deal?.status))});
    const atBottom = state.chatForceBottom || chatAtBottom();
    const previousTop = elements.dealMessages.scrollTop;
    state.chatForceBottom = false;
    const other = details.counterparty;
    const sellerView=details.deal?.seller_id===state.me.user.id;
    document.body.classList.toggle("seller-chat-open",sellerView);
    let help=document.getElementById("chatHelpButton");
    if(!help){help=document.createElement("button");help.id="chatHelpButton";help.type="button";help.dataset.chatHelp="";help.textContent="?";help.className="chat-help";help.setAttribute("aria-label","Помощь по сделке");document.getElementById("chatHideButton").before(help);}
    help.hidden=!sellerView;
    document.getElementById("chatName").textContent = other.name || "Пользователь";
    document.getElementById("chatActivity").textContent = [other.username ? `@${other.username}` : null, other.mini_app_last_active_at ? `в Mini App ${formatMessageTime(other.mini_app_last_active_at)}` : null].filter(Boolean).join(" · ") || "Активность неизвестна";
    const isDealThread = details.conversation_type === "deal";
    elements.chatForm.hidden = Boolean(details.archived_at) || ["completed", "cancelled"].includes(details.deal?.status);
    document.getElementById("chatStatus").textContent = details.deal ? dealStatusLabel(details.deal.status) : (isDealThread ? "Торг" : "Переписка");
    const avatarFallback = document.getElementById("chatAvatarFallback"); const avatarImage = document.getElementById("chatAvatarImage");
    avatarFallback.textContent = (other.name || other.username || "A").slice(0, 1).toUpperCase();
    avatarImage.hidden = !other.photo_url; avatarFallback.hidden = Boolean(other.photo_url); if (other.photo_url) avatarImage.src = other.photo_url;
    document.getElementById("chatHideButton").hidden = !details.id || isDealThread;
    elements.chatListing.replaceChildren();
    elements.chatListing.hidden = !isDealThread;
    elements.chatListing.classList.toggle("is-without-image", isDealThread && !details.listing.images?.[0]);
    if (isDealThread && details.listing.images?.[0]) { const image = document.createElement("img"); image.src = profileThumbnailUrl(details.listing.images[0]); image.alt = listingTitle(details.listing); elements.chatListing.append(image); }
    const listingCopy = document.createElement("div"); const title = document.createElement("strong"); title.textContent = listingTitle(details.listing);
    const priceValue = details.deal?.price_af_coins ?? details.accepted_price_af_coins ?? details.listing.price_af_coins;
    const price = document.createElement("small"); price.textContent = `${formatNumber(priceValue)} AF Coins`;
    const context = document.createElement("small"); context.textContent = `${listingGameLabel(details.listing)} · ${details.deal ? dealStatusLabel(details.deal.status) : "Объявление"} · передача ${deliveryTimeLabel(details.listing.delivery_time_estimate)}`;
    if (isDealThread) {
      if(sellerView){context.textContent=`${listingGameLabel(details.listing)} · ${formatNumber(priceValue)} AF`;listingCopy.append(title,context);}else listingCopy.append(title,price,context);
      const listingAction = document.createElement("span"); listingAction.textContent = sellerView?"›":"Открыть ›"; elements.chatListing.append(listingCopy, listingAction);
    }
    const renderedMessages = []; let previousDay = "";
    const existingBubbles = new Map([...elements.dealMessages.querySelectorAll("[data-message-id]")].map(el=>[el.dataset.messageId,el]));
    const existingDays = new Map([...elements.dealMessages.querySelectorAll("[data-message-day]")].map(el=>[el.dataset.messageDay,el]));
    if (state.chatHasOlder) {
      const older = document.createElement("button"); older.type = "button"; older.className = "chat-history-button";
      older.textContent = state.chatLoadingOlder ? "Загрузка…" : "Предыдущие сообщения";
      older.disabled = Boolean(state.chatLoadingOlder); older.onclick = loadOlderChatMessages; renderedMessages.push(older);
    }
    state.messages.forEach((message) => {
      // The protected account action lives once in the chat header. Preserve
      // its audit message in history/DB, but do not render a duplicate card.
      if (message.account_card_id && details.deal?.product_kind === "account") return;
      const day = new Date(message.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
      if (day !== previousDay) { const divider = existingDays.get(day) || document.createElement("div"); divider.className = "message-day"; divider.dataset.messageDay=day;divider.textContent = day; renderedMessages.push(divider); previousDay = day; }
      const isOffer = message.message_type === "offer";
      const signature = JSON.stringify([message,isOffer?state.currentConversation.offers:null]);
      const existing = existingBubbles.get(message.id);
      if (existing?.dataset.signature === signature) { renderedMessages.push(existing); return; }
      const bubble = document.createElement("div"); bubble.className = `message${message.sender_id === state.me.user.id ? " is-own" : ""}${message.message_type === "system" ? " is-system" : ""}${isOffer ? " is-offer" : ""}`;
      bubble.dataset.signature=signature;
      if (isOffer) renderOfferMessage(bubble, message);
      else { if(message.message_type==="photo")bubble.append(window.AutoFlowChatMedia.image(message));bubble.append(document.createTextNode(message.body)); }
      bubble.dataset.messageId = message.id;
      if (!isOffer && message.message_type !== "system" && message.body) installMessageCopy(bubble, message.body);
      const meta = document.createElement("small"); meta.className = "message-meta"; const time = document.createElement("span"); time.textContent = formatMessageTime(message.created_at); meta.append(time);
      if (message.sender_id === state.me.user.id && message.message_type !== "system") { const receipt = document.createElement("span"); receipt.className = "message-receipt"; receipt.textContent = message.is_read ? "✓✓" : "✓"; receipt.title = message.is_read ? "Прочитано" : "Получено сервером"; meta.append(receipt); }
      if (message.local_status) {
        meta.replaceChildren(document.createTextNode(message.local_status === "sending" ? "Отправляется…" : "Не отправлено"));
        if (message.local_status === "failed") { const retry = document.createElement("button"); retry.type = "button"; retry.textContent = "Повторить"; retry.onclick = () => transmitChatMessage(message); meta.append(retry); }
      }
      bubble.append(meta); renderedMessages.push(bubble);
    });
    const keep=new Set(renderedMessages);for(const el of [...elements.dealMessages.children])if(!keep.has(el))el.remove();
    let cursor=elements.dealMessages.firstChild;for(const el of renderedMessages){if(el===cursor)cursor=cursor.nextSibling;else elements.dealMessages.insertBefore(el,cursor);}
    renderDealDeliveryPanel();
    renderOffers();
    renderDealControls();
    // Restore in this render, not a later frame that can race user scrolling.
    elements.dealMessages.scrollTop = atBottom ? elements.dealMessages.scrollHeight : previousTop;
    document.getElementById("chatJumpLatest").hidden = Boolean(atBottom);
  }

  function renderOfferMessage(bubble, message) {
    const offer = safeArray(state.currentConversation?.offers).find(
      (item) => String(item.id) === String(message.price_offer_id || ""),
    );
    const fallbackAmount = String(message.body || "").match(/[\d]+(?:[.,][\d]+)?/)?.[0]?.replace(",", ".");
    const amount = offer?.amount_af_coins ?? fallbackAmount ?? "—";
    const heading = document.createElement("strong");
    heading.className = "offer-message__title";
    heading.textContent = "💰 Предложение цены";
    const price = document.createElement("span");
    price.className = "offer-message__price";
    price.textContent = `${formatNumber(amount)} AF`;
    const status = document.createElement("span");
    status.className = "offer-message__status";
    if (offer?.status === "accepted") status.textContent = `✅ Предложение принято — ${formatNumber(amount)} AF`;
    else if (offer?.status === "rejected") status.textContent = "❌ Предложение отклонено";
    else if (offer?.status === "countered") status.textContent = "↪️ Отправлено встречное предложение";
    else if (offer?.status === "cancelled") status.textContent = "Предложение отменено";
    else if (offer?.status === "expired") status.textContent = "Срок ответа на предложение истёк";
    else status.textContent = "Ожидается ответ продавца";
    bubble.append(heading, price, status);
    if (offer?.status === "pending" && offer.offered_by_id !== state.me.user.id) {
      const actions = document.createElement("div");
      actions.className = "offer-message__actions";
      const accept = document.createElement("button");
      accept.type = "button"; accept.dataset.offerAction = "accept"; accept.dataset.offerId = offer.id; accept.textContent = "Принять";
      const reject = document.createElement("button");
      reject.type = "button"; reject.dataset.offerAction = "reject"; reject.dataset.offerId = offer.id; reject.textContent = "Отклонить";
      actions.append(accept, reject);
      bubble.append(actions);
    }
  }

  function renderDealDeliveryPanel() {
    const panel = elements.dealDeliveryPanel;
    const deal = state.currentConversation?.deal;
    const isBuyer = deal?.buyer_id === state.me.user.id;
    panel.classList.toggle("account-chat-access", deal?.product_kind === "account");
    if (deal?.product_kind === "account") {
      window.AutoFlowSellerDeal.stop(); document.body.classList.remove("deal-details-required"); panel.classList.remove("seller-deal", "seller-deal--intro");
      accountSales.panel(panel, deal); return;
    }
    const hasDetails = Boolean(deal?.buyer_game_id);
    const requiresDetails = isBuyer && !hasDetails && ["paid", "seller_contacted"].includes(deal.status);
    if(deal?.seller_id===state.me.user.id){
      document.body.classList.remove("deal-details-required");
      window.AutoFlowSellerDeal.render({panel,deal,formatNumber,nextAllowed:state.dealReminderState?.[deal.id]||{},isBusy:()=>Boolean(state.dealActionPending||state.dealReminderBusy?.has(deal.id)),hasMessages:state.messages.some(item=>item.message_type!=="system")});return;
    }
    window.AutoFlowSellerDeal.stop();panel.classList.remove("seller-deal","seller-deal--intro");
    document.body.classList.toggle("deal-details-required", requiresDetails);
    // Polling, receipts and incoming messages must not detach a focused input.
    // Keep the actual DOM node (including selection/composition and submit lock).
    const existing = panel.querySelector(".deal-delivery__form");
    if (requiresDetails && existing?.dataset.dealId === deal.id) return;
    panel.replaceChildren();
    panel.hidden = !deal;
    if (!deal) return;

    const title = document.createElement("strong");
    const copy = document.createElement("p");
    if (deal.status === "completed") {
      title.textContent = isBuyer ? "✅ Покупка завершена" : "✅ Продажа завершена";
      copy.textContent = isBuyer ? "Автомобиль успешно получен." : "Деньги зачислены.";
      panel.append(title, copy);
      return;
    }
    if (deal.status === "transfer_in_progress") {
      title.textContent = isBuyer ? "🚗 Продавец сообщил, что автомобиль передан" : "⏳ Ожидаем подтверждения покупателя";
      copy.textContent = isBuyer
        ? "Вы получили автомобиль?"
        : "Вы сообщили, что автомобиль передан.\nДеньги будут начислены после подтверждения покупателя.";
      panel.append(title, copy);
      return;
    }
    if (deal.status === "disputed") {
      title.textContent = "🛡 Сделка на проверке поддержки";
      copy.textContent = "Средства удерживаются до решения. Автоматической выплаты по таймеру нет.";
      panel.append(title, copy); return;
    }
    if (isBuyer && hasDetails) {
      title.textContent = deal.seller_accepted_at || deal.status === "seller_contacted" ? "✅ Продавец принял заказ" : "⏳ Оплачено, ждём ответа продавца";
      copy.textContent = `Ваш ID для передачи: ${deal.buyer_game_id}\nСредства удерживаются до подтверждения получения. Если необходимо что-то уточнить, используйте чат ниже.`;
      panel.append(title, copy);
      return;
    }
    if (!isBuyer && hasDetails) {
      title.textContent = "Передача автомобиля";
      copy.textContent = `Покупатель: ${state.currentConversation?.counterparty?.name || "Покупатель"}`;
      const idButton = document.createElement("button");
      idButton.type = "button";
      idButton.className = "deal-delivery__copy-id";
      idButton.dataset.copyGameId = deal.buyer_game_id;
      idButton.textContent = `ID: ${deal.buyer_game_id}  ⧉`;
      panel.append(title, copy, idButton);
      return;
    }
    if (!isBuyer) {
      title.textContent = "⏳ Ожидаем данные покупателя";
      copy.textContent = "Покупатель ещё не указал игровой ID. Как только ID появится, этот блок обновится.";
      panel.append(title, copy);
      return;
    }
    if (!requiresDetails) return;

    title.textContent = "✅ Машина куплена";
    copy.textContent = "Укажите игровой ID, чтобы продавец смог передать вам автомобиль.";
    const form = document.createElement("form");
    form.className = "deal-delivery__form";
    form.dataset.dealId = deal.id;
    form.innerHTML = `
      <label>Игровой ID<input name="buyer_game_id" type="text" inputmode="text" maxlength="128" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="AB123456" required></label>
      <button type="submit">Отправить продавцу</button>`;
    state.deliveryDrafts ||= {};
    form.elements.buyer_game_id.value = state.deliveryDrafts[deal.id] || "";
    form.elements.buyer_game_id.addEventListener("input", event => {
      state.deliveryDrafts[deal.id] = event.target.value;
    });
    form.addEventListener("submit", submitDealDeliveryDetails);
    panel.append(title, copy, form);
  }

  async function submitDealDeliveryDetails(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const dealId = state.currentConversation?.deal?.id;
    const gameId = form.elements.buyer_game_id.value.trim();
    if (!dealId || !gameId) return notify("Укажите игровой ID");
    const button = form.querySelector("button[type=submit]");
    if (button.disabled) return;
    button.disabled = true;
    try {
      const updated = await api.request(`/deals/${dealId}/delivery-details`, {
        method: "PUT",
        body: JSON.stringify({
          buyer_game_id: gameId,
        }),
      });
      delete state.deliveryDrafts?.[dealId];
      if (state.currentConversation?.deal?.id !== dealId) return;
      state.currentConversation.deal = updated;
      state.messages = await api.request(`/conversations/${state.currentConversation.id}/messages?deal_id=${encodeURIComponent(dealId)}`);
      renderConversation();
    } catch (error) {
      notify(error.message);
      button.disabled = false;
    }
  }

  async function loadDealReminderState() {
    const deal=state.currentConversation?.deal;
    if(!deal||deal.seller_id!==state.me?.user.id)return;
    state.dealReminderLoads ||= new Map();if(state.dealReminderLoads.has(deal.id))return state.dealReminderLoads.get(deal.id);
    const task=api.request(`/deals/${deal.id}/reminders`).then(result=>{
      state.dealReminderState ||= {};state.dealReminderState[deal.id]=result.next_allowed_at||{};
      if(state.currentConversation?.deal?.id===deal.id&&state.currentView==="deal-chat")renderDealDeliveryPanel();
    }).catch(error=>reportClientError("deal_reminder_state",error)).finally(()=>state.dealReminderLoads.delete(deal.id));
    state.dealReminderLoads.set(deal.id,task);return task;
  }

  async function sendDealReminder(button) {
    const deal=state.currentConversation?.deal,kind=button.dataset.dealReminder;
    if(!deal||button.disabled||!["id","receipt"].includes(kind))return;
    state.dealReminderBusy ||= new Set();if(state.dealReminderBusy.has(deal.id))return;
    state.dealReminderBusy.add(deal.id);button.disabled=true;
    const key=`${deal.id}:${kind}`;state.dealReminderKeys ||= {};state.dealReminderKeys[key] ||= createRequestId();
    try{
      const result=await api.request(`/deals/${deal.id}/reminders/${kind}`,{method:"POST",body:JSON.stringify({request_id:state.dealReminderKeys[key]})});
      state.dealReminderState ||= {};state.dealReminderState[deal.id]=result.next_allowed_at;delete state.dealReminderKeys[key];
      notify("Напоминание поставлено в очередь");
    }catch(error){
      if(error.status===429){state.dealReminderState ||= {};state.dealReminderState[deal.id] ||= {};state.dealReminderState[deal.id][kind]=new Date(Date.now()+(error.retryAfterMs||60000)).toISOString();delete state.dealReminderKeys[key];}
      if(error.status===409&&state.currentConversation?.deal?.id===deal.id)void refreshOpenConversation();
      notify(error.message);
    }finally{state.dealReminderBusy.delete(deal.id);if(state.currentConversation?.deal?.id===deal.id)renderDealDeliveryPanel();}
  }

  function openChatHelp() {
    const deal=state.currentConversation?.deal;if(!deal)return;
    const dialog=document.createElement("dialog");dialog.className="modal seller-deal-help";
    const title=document.createElement("h2");title.textContent="Помощь по сделке";dialog.append(title);
    const add=(label,action)=>{const button=document.createElement("button");button.type="button";button.textContent=label;button.onclick=()=>{dialog.close();action();};dialog.append(button);};
    add("Открыть поддержку",()=>openDealSupport(deal.id));
    add("Как передать автомобиль",()=>{void navigate("help");const article=document.getElementById("help-deal");if(article){article.open=true;article.scrollIntoView({block:"start"});}});
    if(deal.status==="paid"&&!deal.seller_accepted_at&&!deal.transfer_started_at)add("Отменить сделку",()=>{if(state.currentConversation?.deal?.id===deal.id)void runDealAction("cancel");});
    add("Закрыть",()=>{});dialog.addEventListener("close",()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  }

  async function copyBuyerGameId(value, container = document.body) {
    try {
      let copied = false;
      if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(value); copied = true; }
        catch (_error) { /* iOS WebViews can deny Clipboard API; try selection. */ }
      }
      if (!copied) {
        const input = document.createElement("textarea");
        input.value = value; input.setAttribute("readonly", ""); input.style.cssText = "position:fixed;opacity:0;font-size:16px";
        container.append(input);
        try {
          input.focus({ preventScroll: true }); input.select(); input.setSelectionRange(0, value.length);
          copied = document.execCommand("copy");
        } finally { input.remove(); }
        if (!copied) throw new Error("copy_failed");
      }
      notify("✅ ID скопирован");
      return true;
    } catch (_error) { notify("Не удалось скопировать ID"); return false; }
  }

  function renderOffers() {
    const conversation = state.currentConversation; elements.offerPanel.replaceChildren(); if (!conversation || conversation.conversation_type !== "deal" || conversation.deal) return;
    const linkedOfferIds = new Set(safeArray(state.messages).map((message) => message.price_offer_id).filter(Boolean).map(String));
    const pending = safeArray(conversation.offers).filter((item) => item.status === "pending" && !linkedOfferIds.has(String(item.id)));
    pending.forEach((offer) => {
      const row = document.createElement("div"); row.className = "offer-panel__row"; row.dataset.offerId = offer.id;
      const text = document.createElement("span"); text.append(document.createTextNode(`Предложение: ${formatNumber(offer.amount_af_coins)} `), coin("af-coin--small")); row.append(text);
      if (offer.offered_by_id !== state.me.user.id) {
        const accept = document.createElement("button"); accept.dataset.offerAction = "accept"; accept.dataset.offerId = offer.id; accept.textContent = "Принять";
        const reject = document.createElement("button"); reject.dataset.offerAction = "reject"; reject.dataset.offerId = offer.id; reject.textContent = "Отклонить";
        const counter = document.createElement("button"); counter.dataset.offerAction = "counter"; counter.dataset.offerId = offer.id; counter.textContent = "Своя цена"; row.append(accept, reject, counter);
      }
      elements.offerPanel.append(row);
    });
    const button = document.createElement("button"); button.dataset.newOffer = ""; button.textContent = "Предложить свою цену"; elements.offerPanel.append(button);
  }

  function renderDealControls() {
    const deal = state.currentConversation?.deal;
    window.clearInterval(state.dealTimerId);
    state.dealTimerId = null;
    elements.dealControls.replaceChildren();
    if (deal?.product_kind === "account") { accountSales.controls(elements.dealControls, deal); return; }
    if (!deal || ["completed", "cancelled"].includes(deal.status)) return;
    const isBuyer = deal.buyer_id === state.me.user.id;
    const isSeller = deal.seller_id === state.me.user.id;
    if(isSeller)return;
    const hasDeliveryDetails = Boolean(deal.buyer_game_id);
    elements.dealDeliveryPanel.querySelectorAll(".seller-delivery-deadline,.deal-progress").forEach(item => item.remove());
    if (isSeller && ["paid", "seller_contacted", "transfer_in_progress"].includes(deal.status)) {
      const steps = document.createElement("ol"); steps.className = "deal-progress"; steps.setAttribute("aria-label", "Этапы передачи");
      const active = deal.status === "transfer_in_progress" ? 2 : deal.seller_accepted_at || deal.status === "seller_contacted" ? 1 : 0;
      ["Принять заказ", "Передать машину", "Дождаться покупателя"].forEach((label, index) => { const item = document.createElement("li"); item.textContent = `${index < active ? "✓" : index + 1}. ${label}`; if (index === active) item.setAttribute("aria-current", "step"); steps.append(item); });
      elements.dealDeliveryPanel.prepend(steps);
    }
    if ((isSeller || isBuyer) && ["paid", "seller_contacted"].includes(deal.status) && deal.seller_delivery_deadline) {
      const deliveryDeadline = new Date(deal.seller_delivery_deadline).getTime();
      const responseDeadline = !deal.seller_responded_at && deal.seller_response_deadline ? new Date(deal.seller_response_deadline).getTime() : deliveryDeadline;
      const deadline = Math.min(deliveryDeadline, responseDeadline);
      if (Number.isFinite(deadline)) {
        const block = document.createElement("div"); block.className = "seller-delivery-deadline";
        const label = document.createElement("strong"); label.textContent = isSeller ? "У вас есть 24 часа, чтобы передать машину покупателю" : "Средства под защитой · срок ожидания передачи";
        const countdown = document.createElement("span"); countdown.className = "seller-delivery-deadline__time"; countdown.setAttribute("role", "timer");
        block.append(label, countdown); elements.dealDeliveryPanel.prepend(block);
        const updateDeliveryTimer = () => {
          const minutes = Math.max(0, Math.ceil((deadline - Date.now()) / 60000));
          countdown.textContent = minutes > 0 ? `Осталось: ${Math.floor(minutes / 60)} ч ${String(minutes % 60).padStart(2, "0")} мин` : "Срок истёк · ожидается проверка сервера";
          block.classList.toggle("is-expired", minutes === 0);
          const transfer = elements.dealControls.querySelector('[data-deal-action="transfer"]');
          if (transfer) transfer.disabled = minutes === 0 || state.dealActionPending;
          const accept = elements.dealControls.querySelector('[data-deal-action="seller-contacted"]');
          if (accept) accept.disabled = minutes === 0 || state.dealActionPending;
        };
        updateDeliveryTimer();
        state.dealTimerId = window.setInterval(updateDeliveryTimer, 1000);
      }
    }
    if (isSeller && !deal.seller_accepted_at && deal.status === "paid") {
      const accept = document.createElement("button"); accept.className = "deal-confirm"; accept.dataset.dealAction = "seller-contacted"; accept.textContent = "Принять заказ";
      accept.disabled = Boolean(deal.seller_delivery_deadline && new Date(deal.seller_delivery_deadline).getTime() <= Date.now());
      elements.dealControls.append(accept);
    }
    if (isSeller && hasDeliveryDetails && ["paid", "seller_contacted"].includes(deal.status) && (deal.seller_accepted_at || deal.status === "seller_contacted")) {
      const transfer = document.createElement("button");
      transfer.className = "deal-confirm deal-transfer-critical";
      transfer.dataset.dealAction = "transfer";
      transfer.textContent = "✅ Машина передана";
      transfer.disabled = Boolean(deal.seller_delivery_deadline && new Date(deal.seller_delivery_deadline).getTime() <= Date.now());
      elements.dealControls.append(transfer);
    }
    if (isBuyer && deal.status === "transfer_in_progress") {
      const warning = document.createElement("p");
      warning.textContent = "Подтверждайте получение только после того, как действительно получили машину.";
      const timer = document.createElement("p");
      timer.className = "deal-timer";
      const confirm = document.createElement("button");
      confirm.className = "deal-confirm";
      confirm.dataset.dealAction = "confirm";
      confirm.textContent = "Подтвердить получение";
      confirm.hidden = true;
      const availableAt = new Date(deal.transfer_started_at).getTime() + 60 * 1000;
      const updateTimer = () => {
        const remainingSeconds = Math.max(0, Math.ceil((availableAt - Date.now()) / 1000));
        if (remainingSeconds > 0) {
          timer.textContent = `Подтвердить получение можно через ${remainingSeconds} сек.`;
          confirm.hidden = true;
          return;
        }
        timer.textContent = "Теперь можно подтвердить получение машины.";
        confirm.hidden = false;
        window.clearInterval(state.dealTimerId);
        state.dealTimerId = null;
      };
      updateTimer();
      state.dealTimerId = window.setInterval(updateTimer, 1000);
      const support = document.createElement("button");
      support.className = "deal-support";
      support.dataset.dealAction = "support";
      support.textContent = "Автомобиль не получен";
      elements.dealControls.append(warning, timer, confirm, support);
    }
    if (["paid", "seller_contacted"].includes(deal.status)) {
      const secondary = document.createElement("div"); secondary.className = "deal-secondary-actions";
      const support = document.createElement("button"); support.className = "deal-support"; support.dataset.dealAction = "support"; support.textContent = "Нужна помощь";
      const cancel = document.createElement("button"); cancel.className = "deal-secondary"; cancel.dataset.dealAction = "cancel"; cancel.textContent = "Отменить сделку";
      if (deal.status === "paid" && !deal.seller_accepted_at && !deal.transfer_started_at) secondary.append(cancel);
      else { const notice = document.createElement("p"); notice.textContent = "Продавец принял заказ. Отмена — только через поддержку. Средства остаются под защитой."; elements.dealControls.append(notice); }
      secondary.append(support); elements.dealControls.append(secondary);
    }
    if ((isBuyer || isSeller) && deal.status === "disputed") {
      const support = document.createElement("button"); support.className = "deal-support";
      support.dataset.dealAction = "support"; support.textContent = "Связаться с поддержкой";
      elements.dealControls.append(support);
    }
  }

  async function runDealAction(action) {
    const id = state.currentConversation?.deal?.id;
    if (!id || state.dealActionPending) return;
    if (action === "support") return openDealSupport(id);
    if (!["seller-contacted", "transfer", "confirm", "cancel"].includes(action)) return;
    state.dealActionPending = true;
    [elements.dealControls,elements.dealDeliveryPanel].forEach(box=>box.querySelectorAll("[data-deal-action]").forEach(button=>{button.disabled=true;}));
    const endpoint = action === "seller-contacted" ? "seller-contacted" : action === "transfer" ? "transfer" : action === "confirm" ? "confirm" : action === "cancel" ? "cancel" : "dispute";
    try {
      const submit = () => {
        if (state.currentConversation?.deal?.id !== id) throw new Error("Deal context changed");
        return api.request(`/deals/${id}/${endpoint}`, { method: "POST" });
      };
      let result;
      if (["transfer", "confirm"].includes(action)) {
        result = await confirmDealTransfer(action, state.currentConversation.deal, submit);
        if (!result) return;
      } else {
        if (action === "cancel" && !(await confirmCriticalAction("Отменить сделку? Защищённые средства вернутся покупателю, чат сделки закроется. Отмена доступна только до принятия заказа продавцом.", "Отменить сделку"))) return;
        result = await submit();
      }
      // Only a successful server result may replace the displayed deal state.
      if (state.currentConversation?.deal?.id === id) {
        state.currentConversation.deal = result;
        renderDealDeliveryPanel(); renderDealControls();
      }
      if (["completed", "cancelled"].includes(result.status)) {
        await closeDealChat();
        if (result.status === "completed") notify("Сделка завершена");
        return;
      }
      await openDealConversation(id); await refreshMarketplace();
    }
    catch (error) { notify(error.message); }
    finally { state.dealActionPending = false; renderDealDeliveryPanel(); renderDealControls(); }
  }

  function confirmDealTransfer(action, deal, submit) {
    return window.AutoFlowDealConfirmation.confirm({
      seller: action === "transfer",
      gameId: deal.buyer_game_id,
      submit,
      copyId: copyBuyerGameId,
      haptic: (kind) => safeTelegramCall("deal-confirm-haptic", () => {
        if (kind === "open") telegram?.HapticFeedback?.impactOccurred?.("light");
        else telegram?.HapticFeedback?.notificationOccurred?.(kind);
      }),
    });
  }

  function confirmCriticalAction(message, label) {
    return new Promise(resolve => {
      const dialog = document.createElement("dialog"); dialog.className = "modal critical-confirm";
      const title = document.createElement("h2"); title.textContent = "Подтвердите действие";
      const text = document.createElement("p"); text.textContent = message;
      const accept = document.createElement("button"); accept.type = "button"; accept.className = "publish-button"; accept.textContent = label;
      const cancel = document.createElement("button"); cancel.type = "button"; cancel.textContent = "Отмена"; cancel.autofocus = true;
      accept.addEventListener("click", () => dialog.close("confirmed"), { once: true });
      cancel.addEventListener("click", () => dialog.close("cancelled"), { once: true });
      dialog.addEventListener("close", () => { const confirmed = dialog.returnValue === "confirmed"; dialog.remove(); resolve(confirmed); }, { once: true });
      dialog.append(title, text, cancel, accept); document.body.append(dialog); dialog.showModal(); cancel.focus();
    });
  }

  function openDealSupport(dealId) {
    const form = elements.supportForm;
    form.hidden = false; form.dataset.caseMode = "deal";
    const picker = document.getElementById("supportCategoryPicker"); if (picker) picker.hidden = true;
    const orderChoice = document.getElementById("supportOrderChoice"); if (orderChoice) orderChoice.hidden = true;
    const details = state.currentConversation;
    const deal = details?.deal;
    const isBuyer = deal?.buyer_id === state.me?.user.id;
    const currentName = [state.me?.user.first_name, state.me?.user.last_name].filter(Boolean).join(" ") || "Вы";
    const otherName = details?.counterparty?.name || (details?.counterparty?.username ? `@${details.counterparty.username}` : "Пользователь Telegram");
    form.reset();
    form.elements.deal_id.value = dealId;
    if (![...form.elements.topic.options].some(option => option.value === "deal")) form.elements.topic.append(new Option("Проблема со сделкой", "deal"));
    form.elements.topic.value = "deal";
    form.elements.topic.closest("label").hidden = true;
    form.dataset.accountCase = String(deal?.product_kind === "account");
    form.dataset.closedAccountCase = String(deal?.product_kind === "account" && ["completed", "cancelled"].includes(deal.status));
    document.getElementById("accountSupportReason")?.remove();
    if (deal?.product_kind === "account") {
      const label = document.createElement("label"); label.id = "accountSupportReason"; label.textContent = "Причина обращения";
      const select = document.createElement("select"); select.name = "account_reason"; select.required = true;
      ["Неверный логин или пароль", "Не получается войти", "Аккаунт не соответствует видео", "Продавец восстановил доступ", "Невозможно сменить привязку", "Другая проблема"].forEach(reason => select.append(new Option(reason, reason)));
      label.append(select); form.elements.message.closest("label").before(label);
    }
    form.elements.screenshot.required = deal?.product_kind !== "account";
    document.getElementById("supportScreenshotLabel").textContent = "Скриншот (обязательно, не более одного)";
    if (deal?.product_kind === "account") document.getElementById("supportScreenshotLabel").textContent = "Скриншот (необязательно; не раскрывайте пароль)";
    const context = document.getElementById("supportDealContext");
    context.hidden = false;
    context.textContent = [
      `Обращение по сделке #${dealId.slice(0, 8)}`,
      `${deal?.product_kind === "account" ? "Аккаунт" : "Автомобиль"}: ${listingTitle(details?.listing)}`,
      `Продавец: ${isBuyer ? otherName : currentName}`,
      `Покупатель: ${isBuyer ? currentName : otherName}`,
      "Деньги останутся под защитой до решения.",
    ].join("\n");
    if (form.dataset.closedAccountCase === "true") context.textContent = context.textContent.replace("Деньги останутся под защитой до решения.", "Сделка уже закрыта. Поддержка проверит ситуацию; обращение не отменяет состоявшийся расчёт автоматически.");
    openSecondary("support");
    window.setTimeout(() => form.elements.message.focus({ preventScroll: true }), 50);
  }

  async function sendChatMessage(event) {
    event.preventDefault();
    const input = document.getElementById("chatInput");
    if (!state.currentConversation || (!input.value.trim() && !window.AutoFlowChatMedia?.hasSelection())) return;
    const button = event.currentTarget.querySelector("button[type=submit]");
    if (button.disabled) return;
    const body = input.value.trim();
    if(window.AutoFlowChatMedia?.hasSelection()){
      button.disabled=true;
      const conversation=state.currentConversation,photos=window.AutoFlowChatMedia.take();input.value="";saveChatDraft();resizeChatInput();
      try{for(const [index,item]of photos.entries()){
        const id=createRequestId(),pending={id,client_message_id:id,body:index===0?body:"",file:item.file,local_photo_url:item.url,local_photo_previewable:item.previewable,media_width:4,media_height:3,
          sender_id:state.me.user.id,created_at:new Date().toISOString(),message_type:"photo",local_status:"sending",conversation_id:conversation.id,listing_id:conversation.listing.id,deal_id:conversation.deal?.id||null};
        state.chatOutbox ||= new Map();state.chatOutbox.set(id,pending);
        if(state.currentView==="deal-chat"&&state.currentConversation?.id===conversation.id&&(state.currentConversation?.deal?.id||null)===(pending.deal_id||null)){state.messages.push(pending);state.chatForceBottom=true;renderConversation();}
        await transmitChatMessage(pending);
      }}finally{button.disabled=false;}return;
    }
    const clientMessageId = createRequestId();
    button.disabled = true;
    const conversation = state.currentConversation;
    const pending = { id: clientMessageId, client_message_id: clientMessageId, body,
      sender_id: state.me.user.id, created_at: new Date().toISOString(), message_type: "text", local_status: "sending",
      conversation_id: conversation.id, listing_id: conversation.listing.id, deal_id: conversation.deal?.id || null };
    state.messages.push(pending);
    state.chatOutbox ||= new Map(); state.chatOutbox.set(clientMessageId, pending);
    input.value = ""; saveChatDraft(); resizeChatInput(); state.chatForceBottom = true; renderConversation();
    try { await transmitChatMessage(pending); } finally { button.disabled = false; }
  }

  async function transmitChatMessage(pending) {
    if (pending.inFlight) return;
    pending.inFlight = true; pending.local_status = "sending";
    const isCurrent = () => state.currentView==="deal-chat" && (pending.conversation_id ? state.currentConversation?.id === pending.conversation_id && (state.currentConversation?.deal?.id||null)===(pending.deal_id||null) : state.currentConversation?.listing.id === pending.listing_id);
    if (isCurrent()) renderConversation();
    try {
      const endpoint = pending.conversation_id ? `/conversations/${pending.conversation_id}/messages` : `/conversations/listing/${pending.listing_id}/messages`;
      const { body, client_message_id: clientMessageId, deal_id: dealId } = pending;
      const message = pending.file ? await api.upload(pending.file, `/conversations/${pending.conversation_id}/photos`, {maxBytes:12*1024*1024,sourceMaxBytes:12*1024*1024,fields:{body,client_message_id:clientMessageId,deal_id:dealId}}) : await api.request(endpoint, {
        method: "POST",
        body: JSON.stringify({ body, client_message_id: clientMessageId, deal_id: dealId }),
      });
      state.chatOutbox.delete(pending.client_message_id);
      if (isCurrent()) {
        setChatConnection("");
        if (!state.currentConversation.id) await openConversation(message.conversation_id);
        else { state.messages = mergeChatMessages(state.messages, [message]); renderConversation(); }
      }
      if(pending.local_photo_url)URL.revokeObjectURL(pending.local_photo_url);
    } catch (error) {
      pending.local_status = "failed";
      if(!state.chatOutbox.has(pending.client_message_id))return; // polling already confirmed this command
      if (isCurrent()) { renderConversation(); setChatConnection("Сообщение не отправлено. Нажмите «Повторить»."); }
    } finally { pending.inFlight = false; }
  }

  function mergeChatMessages(existing, incoming) {
    const keys = new Set(incoming.filter(item=>!item.local_status).map(item => item.client_message_id).filter(Boolean));
    const byId = new Map(existing.filter(item => !item.local_status || !keys.has(item.client_message_id)).map(item => [item.id, item]));
    incoming.forEach(item => { byId.set(item.id, item); if (!item.local_status && item.client_message_id) {const pending=state.chatOutbox?.get(item.client_message_id);if(pending?.local_photo_url)URL.revokeObjectURL(pending.local_photo_url);state.chatOutbox?.delete(item.client_message_id);} });
    return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  }

  function chatAtBottom() {
    const box = elements.dealMessages;
    return box.scrollHeight - box.scrollTop - box.clientHeight < 64;
  }

  function saveChatDraft() {
    const id = state.currentConversation?.id;
    if (!id) return;
    state.chatDrafts ||= {}; state.chatDrafts[id] = document.getElementById("chatInput").value;
  }

  function setChatConnection(text) {
    const node = document.getElementById("chatConnection"); if (!node) return;
    node.textContent = text; node.hidden = !text;
  }

  async function loadOlderChatMessages() {
    if (state.chatLoadingOlder || !state.currentConversation?.id) return;
    const id = state.currentConversation.id;
    const dealId=state.currentConversation.deal?.id||null,opening=state.chatOpening;
    const scope=`${id}:${dealId||""}:${opening}`;
    const current=()=>state.currentConversation?.id===id&&state.currentView==="deal-chat"&&(state.currentConversation?.deal?.id||null)===dealId&&state.chatOpening===opening;
    const first = state.messages.find(item => !item.local_status);
    if (!first) return;
    state.chatLoadingOlder = true;
    state.chatOlderScope=scope;
    const query = new URLSearchParams({ before: first.id });
    if (state.currentConversation.deal?.id) query.set("deal_id", state.currentConversation.deal.id);
    try {
      const older = await api.request(`/conversations/${id}/messages?${query}`);
      if (state.currentConversation?.id !== id || state.currentView !== "deal-chat" || (state.currentConversation?.deal?.id||null)!==dealId || state.chatOpening!==opening) return;
      const box = elements.dealMessages; const height = box.scrollHeight; const top = box.scrollTop;
      state.chatHasOlder = older.length === 100; state.messages = mergeChatMessages(older, state.messages);
      renderConversation(); if(state.currentConversation?.id===id&&state.chatOpening===opening)box.scrollTop=top+box.scrollHeight-height;
    } catch (error) { if(current())setChatConnection("Не удалось загрузить историю. Попробуйте ещё раз."); }
    finally { if(state.chatOlderScope===scope){state.chatLoadingOlder=false;state.chatOlderScope=null;if(current()){const button=elements.dealMessages.querySelector(".chat-history-button");if(button){button.disabled=false;button.textContent="Предыдущие сообщения";}}} }
  }

  function installMessageCopy(bubble, text) {
    // Keep native selection/Ctrl+C; expose a small additional action on long press.
    let timer; let start;
    const cancel = () => { clearTimeout(timer); timer = null; };
    bubble.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse") return;
      start = { x: event.clientX, y: event.clientY };
      timer = setTimeout(() => showMessageCopy(bubble, text), 550);
    });
    bubble.addEventListener("pointermove", event => { if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) cancel(); });
    for (const name of ["pointerup", "pointercancel", "pointerleave"]) bubble.addEventListener(name, cancel);
    bubble.addEventListener("contextmenu", () => showMessageCopy(bubble, text));
  }

  function showMessageCopy(bubble, text) {
    document.getElementById("chatCopyMenu")?.dismiss?.();
    const menu = document.createElement("button"); menu.id = "chatCopyMenu"; menu.type = "button"; menu.textContent = "Копировать";
    const close = event => { if (!menu.contains(event.target)) menu.dismiss(); };
    menu.dismiss = () => { menu.remove(); document.removeEventListener("pointerdown", close); };
    const rect = bubble.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 142))}px`;
    menu.style.top = `${Math.max(8, Math.min(rect.top - 48, (window.visualViewport?.height || window.innerHeight) - 52))}px`;
    menu.onclick = async () => {
      try {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
        else { const field = document.createElement("textarea"); field.value = text; field.style.cssText = "position:fixed;opacity:0;font-size:16px"; document.body.append(field); field.select(); const ok = document.execCommand("copy"); field.remove(); if (!ok) throw new Error("copy"); }
        elements.toast.textContent = "Скопировано"; elements.toast.classList.add("is-visible"); setTimeout(() => elements.toast.classList.remove("is-visible"), 2000);
      } catch (_) { setChatConnection("Выделите текст и выберите системное «Копировать»."); }
      menu.dismiss();
    };
    document.body.append(menu);
    setTimeout(() => { if (menu.isConnected) document.addEventListener("pointerdown", close); }, 0);
  }

  function resizeChatInput() {
    const input = document.getElementById("chatInput");
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 112)}px`;
    saveChatDraft();
  }

  function installChatViewport() {
    const compose = document.querySelector(".chat-compose");
    const connection = document.createElement("small"); connection.id = "chatConnection"; connection.hidden = true; connection.setAttribute("role", "status"); compose.prepend(connection);
    const jump = document.createElement("button"); jump.id = "chatJumpLatest"; jump.type = "button"; jump.textContent = "К последним сообщениям ↓"; jump.hidden = true; compose.prepend(jump);
    jump.onclick = () => { elements.dealMessages.scrollTop = elements.dealMessages.scrollHeight; jump.hidden = true; void markConversationRead(state.currentConversation.id, state.currentConversation.deal?.id).catch(() => {}); };
    elements.dealMessages.addEventListener("scroll", () => { if (chatAtBottom()) jump.hidden = true; }, { passive: true });
    window.addEventListener("offline", () => setChatConnection("Нет соединения. Отправку можно повторить."));
    window.addEventListener("online", () => { if (state.currentView === "deal-chat") void refreshOpenConversation().catch(() => {}); });
    updateChatViewport();
    window.visualViewport?.addEventListener("resize", updateChatViewport);
    window.visualViewport?.addEventListener("scroll", updateChatViewport);
    window.addEventListener("orientationchange", updateChatViewport);
    window.addEventListener("resize", updateChatViewport);
    document.addEventListener("focusin", updateChatViewport);
    document.addEventListener("focusout", () => requestAnimationFrame(updateChatViewport));
  }

  function updateChatViewport() {
    const wasAtBottom = chatAtBottom();
    const viewport = window.visualViewport;
    const visualHeight = Number(viewport?.height);
    const telegramHeight = Number(telegram?.viewportHeight);
    const available = [window.innerHeight, telegramHeight, visualHeight].filter(value => value > 0);
    const fullHeight = Math.min(...available);
    const activeField = document.activeElement;
    const fieldFocused = ["INPUT", "TEXTAREA", "SELECT"].includes(activeField?.tagName);
    const zoomed = Number(viewport?.scale || 1) > 1.05;
    if (zoomed) return; // Preserve user-controlled accessibility zoom.
    const wasKeyboardOpen = document.body.classList.contains("input-keyboard-open");
    // Tapping Submit blurs the field before click. Keep layout stable until the
    // viewport actually recovers; moving the button here would swallow the tap.
    if (!fieldFocused && !wasKeyboardOpen) state.restingViewportHeight = Math.max(fullHeight, Number(telegram?.viewportStableHeight) || 0);
    const resting = state.restingViewportHeight || Number(telegram?.viewportStableHeight) || window.innerHeight;
    const keyboardOpen = (fieldFocused || wasKeyboardOpen) && resting - fullHeight > 100;
    const height = fullHeight;
    const width = window.innerWidth;
    document.body.classList.toggle("chat-keyboard-open", keyboardOpen);
    document.body.classList.toggle("input-keyboard-open", keyboardOpen);
    document.documentElement.style.setProperty("--app-viewport-height", `${Math.round(height)}px`);
    document.documentElement.style.setProperty("--app-viewport-top", `${Math.round(viewport?.offsetTop || 0)}px`);
    document.documentElement.style.setProperty("--chat-viewport-height", `${Math.round(height)}px`);
    document.documentElement.style.setProperty("--chat-viewport-top", `${Math.round(keyboardOpen ? viewport?.offsetTop || 0 : 0)}px`);
    document.documentElement.style.setProperty("--chat-viewport-width", `${Math.round(width)}px`);
    document.documentElement.style.setProperty("--chat-viewport-left", `${Math.round(viewport?.offsetLeft || 0)}px`);
    if (wasAtBottom && document.body.classList.contains("chat-open")) requestAnimationFrame(() => {
      elements.dealMessages.scrollTop = elements.dealMessages.scrollHeight;
    });
  }

  function openChatListing() {
    const listingId = state.currentConversation?.listing?.id;
    if (!listingId) return;
    void openListingDetails(listingId);
  }

  async function createOffer(explicitAmount = null, listingId = null) {
    const value = explicitAmount ?? window.prompt("Предложите цену в AF Coins (минимум 1)", String(state.currentConversation?.listing.price_af_coins || 1));
    if (value === null || value === "") return;
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 1) return notify("Цена предложения должна быть не меньше 1 AF");
    const conversationId = listingId ? null : state.currentConversation?.id;
    const sourceListingId = listingId || state.currentConversation?.listing?.id;
    if (!conversationId && !sourceListingId) return notify("Объявление не найдено");
    try {
      const path = conversationId ? `/conversations/${conversationId}/offers` : `/conversations/listing/${sourceListingId}/offers`;
      const offer = await api.request(path, { method: "POST", body: JSON.stringify({ amount_af_coins: amount }) });
      elements.listingPageOffer.hidden = true;
      elements.listingPageOfferButton.hidden = false;
      await openConversation(offer.conversation_id, null, listingId ? "listing-detail" : null);
      notify("Предложение отправлено продавцу");
    }
    catch (error) {
      if (Number(error.status) === 402 && error.detail?.code === "insufficient_af_coins") {
        const available = Number(error.detail.available_af_coins || 0);
        const missing = Number(error.detail.missing_af_coins || 0);
        const minimumTopup = Number(document.getElementById("topupAmount")?.min || 1);
        const topupAmount = Math.max(minimumTopup, Math.ceil(missing));
        state.purchaseFlow = { kind: "offer-topup", stage: "topup", busy: false, missing, topupAmount };
        elements.purchaseModalTitle.textContent = "Недостаточно AF Coins";
        elements.purchaseModalText.textContent = `На балансе: ${formatNumber(available)} AF. Для предложения ${formatNumber(amount)} AF не хватает ${formatNumber(missing)} AF.`;
        elements.purchaseModalAmount.replaceChildren(document.createTextNode(`${formatNumber(missing)} `), coin("af-coin--small"));
        elements.purchaseModalNote.textContent = "При создании предложения деньги не списываются. Пополнение использует существующую оплату через Telegram Stars.";
        elements.purchaseModalAction.textContent = `Пополнить ${topupAmount} AF`;
        elements.purchaseModalAction.disabled = false;
        return openDialog(elements.purchaseModal);
      }
      notify(error.message);
    }
  }

  async function runOfferAction(button) {
    try {
      if (button.dataset.offerAction === "counter") {
        const value = window.prompt("Встречная цена в AF Coins (минимум 1)", "1"); if (!value) return;
        await api.request(`/conversations/${state.currentConversation.id}/offers/counter`, { method: "POST", body: JSON.stringify({ amount_af_coins: Number(value), parent_offer_id: button.dataset.offerId }) });
      } else await api.request(`/offers/${button.dataset.offerId}/${button.dataset.offerAction}`, { method: "POST" });
      if (button.dataset.offerAction === "reject") return await closeDealChat();
      await openConversation(state.currentConversation.id);
    } catch (error) { notify(error.message); }
  }

  async function closeDealChat() {
    elements.chatForm.hidden = true;
    state.currentConversation = null;
    state.messages = [];
    await navigate("profile");
    switchProfileTab("deals");
    notify("Чат сделки закрыт");
  }

  async function requestStarInvoice(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    if (button.disabled) return;
    state.activeTopupIntentId = null;
    renderPaymentStatus("idle");
    if (!telegram?.initData || typeof telegram.openInvoice !== "function") {
      elements.paymentResult.className = "payment-result is-error";
      elements.paymentResult.textContent = "Откройте AUTOFLOW MARKET внутри Telegram, чтобы оплатить счёт";
      return;
    }
    button.disabled = true;
    try {
      const amount = Number(document.getElementById("topupAmount").value);
      const purpose = "topup";
      const intent = await api.request("/wallet/star-payments/intent", { method: "POST", body: JSON.stringify({ amount, purpose }) });
      state.activeTopupIntentId = intent.id;
      renderPaymentStatus("invoice_open");
      const invoiceStatus = await new Promise((resolve, reject) => {
        try { telegram.openInvoice(intent.invoice_url, resolve); }
        catch (error) { reject(error); }
      });
      if (invoiceStatus === "cancelled") {
        track("topup_failure", null, "cancelled");
        renderPaymentStatus("cancelled");
        return;
      }
      if (invoiceStatus === "failed") {
        track("topup_failure", null, "telegram_failed");
        renderPaymentStatus("failed");
        return;
      }
      await checkStarPaymentStatus(intent.id, { automatic: true, purpose });
    } catch (error) {
      renderPaymentStatus(state.activeTopupIntentId ? "verification_error" : "request_error", state.activeTopupIntentId);
      track("topup_failure", null, error.status ? "api_rejected" : "network");
    } finally { button.disabled = false; }
  }

  async function checkStarPaymentStatus(intentId = state.activeTopupIntentId, options = {}) {
    if (!intentId) return;
    renderPaymentStatus("checking");
    try {
      let payment = null;
      const attempts = options.automatic ? 6 : 1;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        payment = await api.request(`/wallet/star-payments/intents/${intentId}`);
        if (payment.status !== "pending") break;
        if (attempt < attempts - 1) await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
      if (payment.status === "paid") {
        const alreadyConfirmed = state.confirmedTopupPayments.has(intentId);
        state.me.wallet = payment.wallet;
        if (!alreadyConfirmed) await loadOptionalData(["profile"], { allowRecovery: false, force: true });
        renderBalance();
        state.confirmedTopupPayments.add(intentId);
        renderPaymentStatus("confirmed");
        return;
      }
      if (["cancelled", "failed", "expired"].includes(payment.status)) {
        renderPaymentStatus(payment.status === "cancelled" ? "cancelled" : "failed");
        return;
      }
      renderPaymentStatus("pending", intentId);
    } catch (_error) {
      renderPaymentStatus("verification_error", intentId);
    }
  }

  async function waitForStarPayment(intentId) {
    let payment = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      payment = await api.request(`/wallet/star-payments/intents/${intentId}`);
      if (payment.status !== "pending") return payment;
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
    }
    return payment;
  }

  function renderPaymentStatus(kind, intentId = state.activeTopupIntentId) {
    const content = {
      idle: ["", ""],
      invoice_open: ["", "Счёт открыт в Telegram"],
      checking: ["is-pending", "⏳ Проверяем платёж…"],
      confirmed: ["is-success", "✅ Оплата подтверждена\nAF Coins зачислены"],
      pending: ["is-pending", "⏳ Платёж подтверждается\nНе закрывайте приложение. Обычно это занимает несколько секунд."],
      verification_error: ["is-error", "⚠️ Не удалось проверить платёж\nПолучение оплаты ещё не подтверждено сервером. Нажмите «Проверить снова» или обратитесь в поддержку."],
      request_error: ["is-error", "Не удалось открыть оплату. Попробуйте ещё раз."],
      cancelled: ["is-cancelled", "Оплата не завершена"],
      failed: ["is-cancelled", "Оплата не завершена"],
    }[kind] || ["", ""];
    elements.paymentResult.className = `payment-result ${content[0]}`.trim();
    const message = document.createElement("span");
    message.textContent = content[1];
    elements.paymentResult.replaceChildren(message);
    if (["pending", "verification_error"].includes(kind) && intentId) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.dataset.paymentRetry = intentId;
      retry.textContent = "Проверить снова";
      elements.paymentResult.append(retry);
    }
    if (kind === "confirmed") {
      const balance = document.createElement("strong"); balance.textContent = `Баланс: ${formatNumber(state.me.wallet.available_balance)} AF Coins`;
      const done = document.createElement("button"); done.type = "button"; done.dataset.paymentDone = ""; done.textContent = "Готово";
      const history = document.createElement("button"); history.type = "button"; history.dataset.paymentHistory = ""; history.textContent = "История операций";
      elements.paymentResult.append(balance, done, history);
    }
  }

  async function loadWithdrawalBalance() {
    const generation=state.navigationVersion;state.withdrawBalanceLoading=true;renderBalance();
    const status=document.getElementById("withdrawBalanceStatus");status.textContent="Обновляем баланс…";
    try{const me=await api.request("/me");if(state.currentView!=="withdraw"||state.navigationVersion!==generation)return;state.me=me;state.withdrawBalanceLoading=false;renderBalance();status.textContent="";}
    catch(error){if(state.currentView!=="withdraw"||state.navigationVersion!==generation)return;status.textContent="Не удалось обновить баланс. ";const retry=document.createElement("button");retry.type="button";retry.textContent="Повторить";retry.onclick=()=>void loadWithdrawalBalance();status.append(retry);}
  }

  function renderWithdrawalQuote(quote, budget) {
    const output = document.getElementById("withdrawQuote"); output.replaceChildren();
    const card = document.createElement("section"); card.className = "withdraw-calculation";
    const title = document.createElement("h2"); title.textContent = "Расчёт вывода"; card.append(title);
    const values = [["Запрошенный бюджет", `${formatNumber(budget)} AF`], ["Комиссия (уже включена)", `${formatNumber(quote.fee_af)} AF`], ["Будет зарезервировано", `${formatNumber(quote.gross_af)} AF`]];
    if (Number(quote.unspent_af) > 0) values.push(["Останется на балансе", `${formatNumber(quote.unspent_af)} AF`]);
    const fragment = quote.payout_method === "manual_fragment";
    values.push(["Способ выплаты", fragment ? "Fragment" : "Telegram-подарок"]);
    values.push([fragment ? "К получению" : "К получению: подарки стоимостью", `${quote.payout_stars} Stars`]);
    for (const [label,value] of values) { const row=document.createElement("div"); const text=document.createElement("span");text.textContent=label;const sum=document.createElement("strong");sum.textContent=value;row.append(text,sum);card.append(row); }
    const gifts=document.createElement("p");gifts.textContent=fragment ? "Администратор вручную отправит указанное количество Stars через Fragment. Создание заявки ещё не означает выплату." : (quote.gift_plan || []).map(item=>`${item.quantity} × ${item.star_count} Stars`).join(" + ");card.append(gifts);
    if (Number(quote.unspent_af) > 0) { const note=document.createElement("p");note.textContent="Неиспользованная часть суммы не резервируется и остаётся на балансе AutoFlow Market. Это не потерянные средства — они доступны в приложении согласно действующим условиям.";card.append(note); }
    output.append(card);
  }

  function loadWithdrawalQuote() {
    window.clearTimeout(state.withdrawalQuoteTimer);
    const amount=elements.withdrawForm.elements.amount.value;
    if (!amount || !elements.withdrawForm.elements.amount.validity.valid) return Promise.resolve(false);
    const version=state.withdrawalQuoteVersion || 0;
    if (state.withdrawalQuoteLoading?.version===version) return state.withdrawalQuoteLoading.promise;
    const output=document.getElementById("withdrawQuote"),button=elements.withdrawForm.querySelector("button[type=submit]");
    output.textContent="Рассчитываем по актуальным условиям…";
    const promise=(async()=>{
      try {
        const quote=await api.request("/withdrawals/quote",{method:"POST",body:JSON.stringify({amount})});
        if (version!==(state.withdrawalQuoteVersion||0) || amount!==elements.withdrawForm.elements.amount.value) return false;
        state.withdrawalQuote=quote;state.withdrawalQuoteAmount=amount;renderWithdrawalQuote(quote,amount);button.textContent="Подтвердить заявку";return true;
      } catch(error) {
        if (version===(state.withdrawalQuoteVersion||0)) { state.withdrawalQuote=null;output.textContent=`Не удалось рассчитать вывод. ${error.message} Нажмите «Рассчитать вывод», чтобы повторить.`;button.textContent="Рассчитать вывод"; }
        return false;
      } finally { if(state.withdrawalQuoteLoading?.version===version) state.withdrawalQuoteLoading=null; }
    })();
    state.withdrawalQuoteLoading={version,promise};return promise;
  }

  async function createWithdrawal(event) {
    event.preventDefault();
    if (state.withdrawalBusy) return;
    state.withdrawalBusy = true;
    const form = new FormData(elements.withdrawForm);
    const controls = [...elements.withdrawForm.querySelectorAll("input,textarea,button")];
    controls.forEach(control => { control.disabled = true; });
    const output = document.getElementById("withdrawQuote");
    const button = elements.withdrawForm.querySelector("button[type=submit]");
    try {
      if (!state.withdrawalQuote) {
        button.textContent = "Рассчитываем…";
        await loadWithdrawalQuote();
      } else {
        if (state.withdrawalQuoteAmount !== String(form.get("amount"))) { state.withdrawalQuote=null;await loadWithdrawalQuote();return; }
        button.textContent = "Сохраняем заявку…";
        const request = await api.request("/withdrawals", { method: "POST", body: JSON.stringify({ quote_id: state.withdrawalQuote.quote_id, details: form.get("details") }) });
        state.withdrawalQuote = null; window.clearTimeout(state.withdrawalQuoteTimer); elements.withdrawForm.reset();
        output.textContent = withdrawalSubmissionText(request);
        button.textContent = "Рассчитать вывод";
        try { await refreshMarketplace(); } catch (error) { notify("Заявка сохранена. Баланс временно не удалось обновить."); }
      }
    } catch (error) {
      // Keep the quote after an uncertain POST: retry uses the same server idempotency key.
      const message = error.status === 409 ? "Расчёт устарел или каталог изменился. Измените сумму и рассчитайте заново." : error.message;
      if (error.status === 409) { state.withdrawalQuote = null; output.textContent=message; }
      notify(message); button.textContent = state.withdrawalQuote ? "Повторить подтверждение" : "Рассчитать вывод";
    } finally { state.withdrawalBusy = false; controls.forEach(control => { control.disabled = false; }); }
  }

  function withdrawalSubmissionText(request) {
    const status = withdrawalStatusLabel(request.status);
    const detail = ["pending", "approved"].includes(request.status)
      ? `Зарезервировано ${formatNumber(request.amount)} AF Coins. ${request.payout_method === "manual_fragment" ? "Ожидает ручной выплаты через Fragment" : "Ожидает ручной отправки подарков"}; выплата ещё не завершена.`
      : request.status === "paid" ? "Администратор подтвердил выполнение выплаты."
      : ["rejected", "cancelled"].includes(request.status) ? "Резерв возвращён на баланс." : "Обновите данные заявки в кошельке.";
    return `Заявка ${request.public_id}: ${status}. ${detail} Вывод в течение 24 часов.`;
  }

  function renderTopupSelection() {
    const amount = Number(document.getElementById("topupAmount").value);
    document.querySelectorAll("[data-topup-amount]").forEach((button) => {
      const selected = Number(button.dataset.topupAmount) === amount;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    const pay = elements.topupForm?.querySelector("button[type=submit]") || document.querySelector("#topupForm button[type=submit]");
    if (pay && !pay.disabled) pay.textContent = Number.isInteger(amount) && amount >= 1 && amount <= 1000 ? `Оплатить ${amount} ⭐ → ${amount} AF Coins` : "Оплатить через Telegram Stars";
  }

  async function refreshAccount(button) {
    if (button.disabled) return;
    button.disabled = true;
    try { state.me = await api.request("/me"); await loadOptionalData(["profile"], { allowRecovery: false, force: true }); renderAll(); notify("Данные профиля обновлены"); }
    catch (error) { reportClientError("refresh_account", error); notify("Не удалось обновить профиль. Попробуйте снова."); }
    finally { button.disabled = false; }
  }

  async function openTrainingPurchase(id) {
    const opening = state.trainingOpening = (state.trainingOpening || 0) + 1;
    const navigation = state.navigationVersion || 0;
    const current = () => opening === state.trainingOpening && navigation === (state.navigationVersion || 0);
    try {
      const access = await api.request(`/training/purchases/${id}/access`);
      if (!current()) return false;
      const purchase = access.purchase;
      const host = document.getElementById("trainingPurchaseContent");
      const cover = document.createElement("img"); cover.className = "training-detail__cover"; cover.src = absoluteMediaUrl(purchase.cover_url_snapshot); cover.alt = purchase.title_snapshot;
      const title = document.createElement("h2"); title.textContent = purchase.title_snapshot;
      const status = document.createElement("p"); status.textContent = `${access.access_allowed ? "Куплено ✓" : "Доступ недоступен"} · ${trainingPurchaseStatusLabel(purchase.status)} · ${formatDate(purchase.created_at)}`;
      const description = document.createElement("p"); description.textContent = access.description;
      host.replaceChildren(cover, title, status, description);
      if (access.access_allowed && purchase.product_type === "automatic") {
        const list = document.createElement("ul");
        for (const material of purchase.materials || []) { const row = document.createElement("li"); row.textContent = material.title; list.append(row); }
        const note = document.createElement("p"); note.textContent = `Материалы находятся в чате с ботом. ${trainingDeliveryStatusLabel(purchase.delivery_status)}`;
        const open = document.createElement("button"); open.type = "button"; open.className = "publish-button"; open.dataset.openTrainingMaterials = purchase.id; open.textContent = "Открыть материалы в Telegram";
        const repeat = document.createElement("button"); repeat.type = "button"; repeat.dataset.trainingRedeliver = purchase.id; repeat.textContent = "Получить материалы повторно"; repeat.disabled = purchase.delivery_status === "sending";
        host.append(list, note, open, repeat);
      } else if (access.access_allowed) {
        if (access.contact_url) {
          const contact = document.createElement("a"); contact.className = "publish-button"; contact.href = access.contact_url; contact.target = "_blank"; contact.rel = "noopener noreferrer"; contact.textContent = "Написать мне"; host.append(contact);
        } else {
          const note = document.createElement("p"); note.textContent = "У преподавателя нет доступного Telegram username. Напишите в поддержку и укажите номер заказа.";
          const support = document.createElement("button"); support.type = "button"; support.dataset.openSupport = ""; support.textContent = "Связаться через поддержку"; host.append(note, support);
        }
      }
      const order = document.createElement("small"); order.textContent = `Заказ: ${purchase.id}`; host.append(order);
      await navigate("training-purchase");
      return true;
    } catch (error) { if (current()) { reportClientError("training_purchase_access", error); notify("Не удалось открыть покупку. Попробуйте снова или обратитесь в поддержку."); } return false; }
  }

  async function openPurchasedMaterials(button) {
    if (button.disabled) return;
    button.disabled = true;
    try {
      const result = await api.request(`/training/purchases/${button.dataset.openTrainingMaterials}/materials/open`);
      if (telegram?.openTelegramLink) telegram.openTelegramLink(result.url);
      else window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (error) { reportClientError("training_materials_open", error); notify("Материалы сейчас недоступны. Попробуйте снова или напишите в поддержку."); }
    finally { button.disabled = false; }
  }

  function loadHelpRules(force = false) {
    if (state.helpRulesLoading) return state.helpRulesLoading;
    if (!force && state.helpRules && Date.now() - state.helpRulesLoadedAt < 60000) return Promise.resolve();
    state.helpRulesLoading = (async () => { try {
      const rules = await api.request("/help/rules");
      if (!rules?.publication) throw new Error("Условия временно недоступны");
      const changed = JSON.stringify(state.helpRules) !== JSON.stringify(rules);
      state.helpRules = rules; state.helpRulesLoadedAt = Date.now();
      if (changed) renderHelpCenter();
      else document.getElementById("helpRulesStatus").textContent = "Тарифы и лимиты получены с сервера. Итог операции всегда проверяйте перед подтверждением.";
    } catch (_error) {
      document.getElementById("helpRulesStatus").textContent = "Точные тарифы сейчас недоступны. Повторите загрузку или проверьте расчёт перед оплатой.";
    } })().finally(() => { state.helpRulesLoading = null; });
    return state.helpRulesLoading;
  }

  function loadHelpWithdrawalExample(force = false) {
    if (state.helpWithdrawalLoading) return state.helpWithdrawalLoading;
    if (!force && state.helpWithdrawalExample && Date.now() - state.helpWithdrawalLoadedAt < 120000) { renderHelpWithdrawalExample(); return Promise.resolve(); }
    state.helpWithdrawalError = false;
    state.helpWithdrawalLoading = (async () => { try {
      const example = await api.request("/help/withdrawal-example?amount=30", { timeoutMs: 10000, retries: 0 });
      if (!["budget_af", "gross_af", "fee_af", "unspent_af"].every(key => typeof example?.[key] === "string" && /^\d+\.\d{2}$/.test(example[key]))
          || !Number.isSafeInteger(example.payout_stars) || example.payout_stars <= 0 || !Number.isFinite(example.fee_percent)) throw new Error("Некорректный пример");
      state.helpWithdrawalExample = example; state.helpWithdrawalLoadedAt = Date.now();
    } catch (_error) { state.helpWithdrawalError = true; }
    })().finally(() => { state.helpWithdrawalLoading = null; renderHelpWithdrawalExample(); });
    renderHelpWithdrawalExample();
    return state.helpWithdrawalLoading;
  }

  function renderHelpWithdrawalExample() {
    const host = document.getElementById("helpWithdrawalExample");
    if (!host) return;
    const example = state.helpWithdrawalExample;
    const heading = document.createElement("h3"); heading.textContent = example ? `Пример для бюджета ${formatNumber(example.budget_af)} AF` : "Пример расчёта вывода";
    host.replaceChildren(heading);
    if (example) {
      const amounts = document.createElement("dl");
      for (const [label, value] of [["Вы указали бюджет", `${formatNumber(example.budget_af)} AF`], ["Резерв всего", `${formatNumber(example.gross_af)} AF`],
        [`В том числе комиссия (${formatNumber(example.fee_percent)}%)`, `${formatNumber(example.fee_af)} AF`], ["Остаётся на балансе", `${formatNumber(example.unspent_af)} AF`], ["Вы получите подарки стоимостью", `${formatNumber(example.payout_stars)} Stars`]]) {
        const term = document.createElement("dt"), amount = document.createElement("dd"); term.textContent = label; amount.textContent = value; amounts.append(term, amount);
      }
      const note = document.createElement("p"); note.textContent = `${formatNumber(example.unspent_af)} AF не исчезают и не ждут возврата: эта часть бюджета не резервируется и остаётся доступной. Пример основан на каталоге подарков; перед созданием заявки сервер рассчитает сумму заново.`;
      host.append(amounts, note);
    }
    const status = document.createElement("p"); status.setAttribute("role", "status");
    status.textContent = state.helpWithdrawalError ? "Не удалось обновить пример. Остальная информация доступна; попробуйте снова." : state.helpWithdrawalLoading ? "Получаем пример по действующим правилам…" : "Это пояснение, не заявка на вывод. Никакие средства не резервируются.";
    host.append(status);
    if (state.helpWithdrawalError) { const retry = document.createElement("button"); retry.type = "button"; retry.dataset.retryWithdrawalExample = ""; retry.textContent = "Повторить расчёт примера"; host.append(retry); }
  }

  function openReferralInformation() {
    openSecondary("help");
    const article = document.getElementById("help-referrals");
    if (!article) return;
    article.open = true;
    article.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  function syncReferralHeader(active) {
    state.referralHeaderObserver?.disconnect();
    if (!active) { document.getElementById("headerAvatarName").style.removeProperty("max-width"); return; }
    state.layoutReferralHeader ||= () => {
      if (!["referrals", "seller-vip", "game-services"].includes(state.currentView)) return;
      const name = document.getElementById("headerAvatarName"), balance = document.querySelector(".header-balance");
      // Both offsets are relative to appHeader. Reserve the real wallet width,
      // not a guessed width that fails for a long name or a large balance.
      const width = Math.max(0, balance.offsetLeft - name.offsetLeft - 8);
      if (name.style.maxWidth !== `${width}px`) name.style.maxWidth = `${width}px`;
    };
    if (typeof window.ResizeObserver === "function") {
      state.referralHeaderObserver ||= new ResizeObserver(state.layoutReferralHeader);
      state.referralHeaderObserver.observe(document.getElementById("appHeader"));
      state.referralHeaderObserver.observe(document.querySelector(".header-balance"));
    } else if (!state.referralHeaderResizeBound) {
      window.addEventListener("resize", state.layoutReferralHeader, { passive: true }); state.referralHeaderResizeBound = true;
    }
    state.layoutReferralHeader();
  }

  function renderHelpCenter() {
    const openIds = new Set([...document.querySelectorAll(".help-article[open]")].map(item => item.id));
    const articles = window.AutoFlowHelp.articles(state.helpRules);
    document.getElementById("helpArticles").replaceChildren(...articles.map((article, index) => {
      const section = document.createElement("details"); section.id = `help-${article.id}`; section.className = "help-article";
      section.open = openIds.has(section.id) || (!openIds.size && index === 0);
      const title = document.createElement("summary"); title.textContent = article.title;
      const content = document.createElement("div"); content.className = "help-article__content";
      const steps = document.createElement("ol"); article.steps.forEach(text => { const step = document.createElement("li"); step.textContent = text; steps.append(step); });
      content.append(steps);
      if (article.diagram) {
        const illustration = document.createElement("figure"); illustration.className = "help-diagram";
        const caption = document.createElement("figcaption"); caption.textContent = "Схема действий · интерфейс 2026-10-15";
        const route = document.createElement("ol");
        for (const label of article.diagram) { const item = document.createElement("li"); item.textContent = label; route.append(item); }
        illustration.append(caption, route); content.append(illustration);
      }
      const warning = document.createElement("p"); warning.className = "help-warning"; warning.textContent = article.warning;
      if (article.withdraw) {
        const example = document.createElement("section"); example.id = "helpWithdrawalExample"; example.className = "help-withdrawal-example";
        content.append(example);
        section.addEventListener("toggle", () => { if (section.open) void loadHelpWithdrawalExample(); });
      }
      const action = document.createElement("button"); action.type = "button"; action.textContent = article.action;
      if (article.view) action.dataset.navTarget = article.view;
      else if (article.profile) action.addEventListener("click", () => { void navigate("profile"); switchProfileTab(article.profile); });
      else if (article.add) action.dataset.openAdd = "";
      else if (article.topup) action.dataset.openTopup = "";
      else if (article.withdraw) action.dataset.openWithdraw = "";
      else action.dataset.openSupport = "";
      content.append(warning, action); section.append(title, content); return section;
    }));
    document.getElementById("helpRulesStatus").textContent = state.helpRules ? "Тарифы и лимиты получены с сервера. Итог операции всегда проверяйте перед подтверждением." : "Актуальные тарифы загружаются при открытии раздела.";
    renderHelpWithdrawalExample();
  }

  async function openTrainingProduct(id) {
    const owned = state.trainingPurchases.find((item) => String(item.product_id) === String(id));
    if (owned) return openTrainingPurchase(owned.id);
    const opening = state.trainingOpening = (state.trainingOpening || 0) + 1;
    const navigation = state.navigationVersion || 0;
    const current = () => opening === state.trainingOpening && navigation === (state.navigationVersion || 0);
    try {
      const cached = state.training.find((item) => String(item.id) === String(id));
      const product = cached?.published === false ? cached : await api.request(`/training/${id}`);
      if (!current()) return false;
      state.selectedTraining = product;
      track("training_product_view", product.id);
      document.getElementById("trainingDetailCover").src = absoluteMediaUrl(product.cover_url);
      document.getElementById("trainingDetailTitle").textContent = product.title;
      document.getElementById("trainingDetailDescription").textContent = product.full_description;
      document.getElementById("trainingDetailType").textContent = trainingTypeLabel(product.product_type);
      document.getElementById("trainingDetailAvailability").textContent = trainingAvailabilityLabel(product.availability);
      document.getElementById("trainingDetailPrice").textContent = formatNumber(product.price_af_coins);
      document.getElementById("trainingDetailViews").textContent = `👁 ${Number(product.views_count || 0)} просмотров`;
      const video = document.getElementById("trainingDetailVideo"); video.hidden = !product.promo_video_url; if (product.promo_video_url) video.src = product.promo_video_url;
      const purchase = state.trainingPurchases.find((item) => String(item.product_id) === String(product.id));
      const buyButton = document.getElementById("trainingBuyButton");
      buyButton.disabled = Boolean(purchase) || product.availability !== "available" || state.me?.user.id === product.admin_id;
      buyButton.textContent = purchase ? "Уже куплено" : product.availability === "available" ? "Купить обучение" : trainingAvailabilityLabel(product.availability);
      state.previousView = "training"; await navigate("training-detail");
      if (state.me?.user.id !== product.admin_id) {
        try {
          const engagement = await api.request(`/training/${product.id}/view`, { method: "POST" });
          product.views_count = Number(engagement.views_count || 0);
          if (state.currentView === "training-detail" && state.selectedTraining === product) document.getElementById("trainingDetailViews").textContent = `👁 ${product.views_count} просмотров`;
        } catch (error) { reportClientError("training_view", error); }
      }
      return true;
    } catch (error) {
      if (!current()) return false;
      if (Number(error?.status) === 404) {
        notify("Обучение недоступно");
        await navigate("training");
      } else notify(error.message);
      return false;
    }
  }

  function normalizedTrainingDeepLink(value) {
    const raw = String(value || "").trim();
    const productId = raw.startsWith("training_") ? raw.slice("training_".length) : raw;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId) ? productId : null;
  }

  async function openTrainingProductDeepLink() {
    const productId = normalizedTrainingDeepLink(state.pendingTrainingDeepLink);
    if (!productId || !state.me) return;
    state.pendingTrainingDeepLink = null;
    await openTrainingProduct(productId);
  }

  async function buyTrainingProduct(productId = null) {
    const product = productId
      ? state.training.find((item) => String(item.id) === String(productId))
      : state.selectedTraining;
    if (!product) return notify("Обучение не найдено");
    if (state.trainingPurchases.some((item) => String(item.product_id) === String(product.id))) return notify("Вы уже приобрели это обучение");
    const balance = Number(state.me?.wallet?.available_balance || 0);
    state.purchaseFlow = { kind: "training", product, stage: "confirm", busy: false, intentId: null };
    track("training_buy_click", product.id);
    elements.purchaseModalTitle.textContent = `Купить «${product.title}»?`;
    elements.purchaseModalText.textContent = `Стоимость: ${formatNumber(product.price_af_coins)} AF Coins. Ваш баланс: ${formatNumber(balance)} AF Coins.`;
    elements.purchaseModalAmount.replaceChildren(document.createTextNode(`${formatNumber(product.price_af_coins)} `), coin("af-coin--small"));
    elements.purchaseModalNote.textContent = product.product_type === "personal"
      ? "Средства будут защищены до завершения обучения администратором."
      : "После покупки бот автоматически отправит подготовленные материалы.";
    elements.purchaseModalAction.textContent = `Оплатить ${formatNumber(product.price_af_coins)} AF Coins`;
    elements.purchaseModalAction.disabled = false;
    openDialog(elements.purchaseModal);
  }

  async function executeTrainingPurchase(flow) {
    track("training_checkout_started", flow.product.id);
    flow.busy = true; elements.purchaseModalAction.disabled = true; elements.purchaseModalAction.textContent = "Проверяем баланс…";
    try {
      const purchase = await api.request(`/training/${flow.product.id}/purchase`, { method: "POST" });
      state.me = await api.request("/me");
      await loadOptionalData(["trainingPurchases", "profile"], { allowRecovery: false, force: true });
      if (elements.purchaseModal?.open) elements.purchaseModal.close();
      state.purchaseFlow = null;
      renderBalance(); renderTraining(); renderTrainingLibrary();
      await openTrainingPurchase(purchase.id);
      const button = document.getElementById("trainingBuyButton");
      if (state.selectedTraining && String(state.selectedTraining.id) === String(flow.product.id)) { button.disabled = true; button.textContent = "Уже куплено"; }
      notify(purchase.product_type === "automatic" ? "✅ Обучение куплено. Материалы отправляются ботом" : "✅ Заказ создан. Статус: Ожидает обучения");
    } catch (error) {
      if (Number(error.status) === 402 && error.detail?.code === "insufficient_af_coins") {
        const missing = Number(error.detail.missing_af_coins || 0);
        flow.stage = "topup"; flow.busy = false; flow.missing = missing; flow.intentId = null;
        elements.purchaseModalTitle.textContent = "Недостаточно AF Coins";
        elements.purchaseModalText.textContent = `Недостаточно ${formatNumber(missing)} AF Coins`;
        elements.purchaseModalAmount.replaceChildren(document.createTextNode(`${formatNumber(missing)} `), coin("af-coin--small"));
        elements.purchaseModalNote.textContent = "Пополните недостающие AF Coins через Telegram Stars. После серверного подтверждения покупка продолжится.";
        elements.purchaseModalAction.textContent = `Пополнить ${Math.ceil(missing)} AF Coins`;
        elements.purchaseModalAction.disabled = false;
        return;
      }
      flow.busy = false; elements.purchaseModalAction.disabled = false; elements.purchaseModalAction.textContent = "Повторить"; elements.purchaseModalText.textContent = error.message;
    }
  }

  async function payTrainingShortfall(flow) {
    if (!telegram?.initData || typeof telegram.openInvoice !== "function") {
      elements.purchaseModalNote.textContent = "Откройте AUTOFLOW MARKET внутри Telegram, чтобы пополнить баланс.";
      return;
    }
    flow.busy = true; elements.purchaseModalAction.disabled = true;
    try {
      if (!flow.intentId) {
        elements.purchaseModalAction.textContent = "Создаём счёт…";
        const amount = Math.ceil(flow.missing);
        const intent = await api.request("/wallet/star-payments/intent", { method: "POST", body: JSON.stringify({ amount, purpose: "training_topup", training_product_id: flow.product.id }) });
        flow.intentId = intent.id;
        const invoiceStatus = await new Promise((resolve, reject) => {
          try { telegram.openInvoice(intent.invoice_url, resolve); }
          catch (error) { reject(error); }
        });
        if (["cancelled", "failed"].includes(invoiceStatus)) {
          track("topup_failure", null, invoiceStatus === "cancelled" ? "cancelled" : "telegram_failed");
          flow.busy = false; flow.intentId = null; elements.purchaseModalAction.disabled = false;
          elements.purchaseModalAction.textContent = `Пополнить ${amount} AF Coins`;
          elements.purchaseModalNote.textContent = "Оплата не завершена. Баланс не изменён.";
          return;
        }
      }
      elements.purchaseModalTitle.textContent = "⏳ Платёж подтверждается";
      elements.purchaseModalText.textContent = "Не закрывайте приложение. Обычно это занимает несколько секунд.";
      elements.purchaseModalAction.textContent = "Проверяем…";
      const payment = await waitForStarPayment(flow.intentId);
      if (["cancelled", "failed", "expired"].includes(payment?.status)) {
        flow.busy = false; flow.intentId = null; elements.purchaseModalAction.disabled = false;
        elements.purchaseModalTitle.textContent = "Оплата не завершена";
        elements.purchaseModalAction.textContent = `Пополнить ${Math.ceil(flow.missing)} AF Coins`;
        elements.purchaseModalNote.textContent = "Баланс не изменён. Можно открыть новый счёт.";
        return;
      }
      if (payment?.status !== "paid") {
        flow.busy = false; elements.purchaseModalAction.disabled = false; elements.purchaseModalAction.textContent = "Проверить снова";
        elements.purchaseModalNote.textContent = "Баланс изменится только после подтверждения backend.";
        return;
      }
      state.me.wallet = payment.wallet; renderBalance(); flow.intentId = null; flow.stage = "confirm"; flow.busy = false;
      elements.purchaseModalTitle.textContent = "✅ AF Coins зачислены";
      elements.purchaseModalText.textContent = "Баланс подтверждён сервером. Завершаем покупку обучения…";
      return executeTrainingPurchase(flow);
    } catch (error) {
      flow.busy = false; elements.purchaseModalAction.disabled = false; elements.purchaseModalAction.textContent = "Проверить снова";
      elements.purchaseModalNote.textContent = "Не удалось проверить платёж. Получение оплаты ещё не подтверждено сервером. Проверьте снова.";
    }
  }

  async function redeliverTrainingMaterials(button) {
    if (button.disabled) return;
    button.disabled = true; button.textContent = "Запрашиваем…";
    try {
      const purchase = await api.request(`/training/purchases/${button.dataset.trainingRedeliver}/redeliver`, { method: "POST" });
      state.trainingPurchases = state.trainingPurchases.map((item) => item.id === purchase.id ? purchase : item);
      renderTrainingLibrary();
      button.textContent = "Материалы отправляются…";
      notify("Материалы отправляются в чат с ботом");
    } catch (error) {
      button.disabled = false; button.textContent = "Получить материалы повторно"; notify(error.message);
    }
  }

  function openTrainingEditor(id = null) {
    if (state.me?.user.role !== "admin") return notify("Требуется роль администратора");
    const form = document.getElementById("trainingForm"); form.reset();
    state.trainingUploadCache.clear(); state.trainingUploadRows.clear(); state.pendingTrainingCoverUrl = null; state.pendingTrainingRequestId = null;
    elements.trainingUploadStatus?.replaceChildren();
    if (state.trainingCoverObjectUrl) URL.revokeObjectURL(state.trainingCoverObjectUrl);
    state.trainingCoverObjectUrl = null;
    const product = id ? [...state.training, ...state.adminTraining].find((item) => String(item.id) === String(id)) : null;
    form.elements.product_id.value = product?.id || "";
    document.getElementById("trainingEditorTitle").textContent = product ? "Изменить обучение" : "Создать обучение";
    if (product) {
      for (const field of ["title", "short_description", "full_description", "product_type", "availability", "price_af_coins", "promo_video_url"]) form.elements[field].value = product[field] ?? "";
      form.elements.published.checked = product.published; form.elements.pinned.checked = product.pinned;
      showTrainingCoverPreview(absoluteMediaUrl(product.cover_url));
    } else if (elements.trainingCoverPreview) {
      elements.trainingCoverPreview.hidden = true;
    }
    toggleAutomaticMaterialFields();
    openSecondary("training-editor");
  }

  function toggleAutomaticMaterialFields() {
    const form = document.getElementById("trainingForm");
    const fields = document.getElementById("automaticMaterialFields");
    if (form && fields) fields.hidden = form.elements.product_type.value !== "automatic";
  }

  function ensureTrainingVideoInput(formElement) {
    if (!formElement) return null;
    const existing = formElement.elements.automatic_video;
    if (existing) return existing;
    const fieldset = document.getElementById("automaticMaterialFields");
    const genericInput = formElement.elements.automatic_material;
    if (!fieldset || !genericInput) return null;
    const label = document.createElement("label");
    label.append(document.createTextNode("Добавить видео"));
    const input = document.createElement("input");
    input.name = "automatic_video";
    input.type = "file";
    input.multiple = true;
    input.accept = "video/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm";
    label.append(input);
    fieldset.insertBefore(label, genericInput.closest("label"));
    return input;
  }

  function ensureTrainingTelegramUploadUi() {
    const fieldset = document.getElementById("automaticMaterialFields");
    if (!fieldset || document.getElementById("trainingTelegramUpload")) return;
    const help = fieldset.querySelector(".training-file-help");
    if (help) help.textContent = "Видео MP4, MOV или WebM — до 2 ГБ через Telegram, без ограничения длительности. Фото — до 10 МБ; остальные файлы — до 50 МБ.";
    const panel = document.createElement("div"); panel.id = "trainingTelegramUpload"; panel.className = "training-telegram-upload";
    const title = document.createElement("strong"); title.textContent = "Большое видео загружается через Telegram";
    const copy = document.createElement("small"); copy.textContent = "Выберите видео здесь, отправьте этот же файл боту один раз и вернитесь в Mini App.";
    const actions = document.createElement("div");
    const open = document.createElement("button"); open.type = "button"; open.id = "trainingOpenUploadBot"; open.textContent = "Отправить видео боту";
    const refresh = document.createElement("button"); refresh.type = "button"; refresh.id = "trainingRefreshUploads"; refresh.textContent = "Проверить загрузку";
    actions.append(open, refresh);
    const uploads = document.createElement("div"); uploads.id = "trainingInboxUploads";
    panel.append(title, copy, actions, uploads);
    fieldset.insertBefore(panel, document.getElementById("trainingUploadStatus"));
    elements.trainingOpenUploadBot = open; elements.trainingRefreshUploads = refresh; elements.trainingInboxUploads = uploads;
  }

  async function openTrainingUploadBot() {
    try {
      const result = await api.request("/admin/training/uploads/bot-link");
      automaticMaterialFiles(document.getElementById("trainingForm")).filter(isTrainingVideoFile)
        .forEach((file) => setTrainingUploadStatus(file, "Загрузка видео...", "indeterminate", "uploading"));
      if (telegram?.openTelegramLink) telegram.openTelegramLink(result.url);
      else window.open(result.url, "_blank", "noopener");
    } catch (error) { notify(error.message); }
  }

  async function refreshTrainingInboxUploads() {
    if (elements.trainingRefreshUploads) { elements.trainingRefreshUploads.disabled = true; elements.trainingRefreshUploads.textContent = "Проверяем…"; }
    try {
      state.trainingInboxUploads = await api.request("/admin/training/uploads");
      renderTrainingInboxUploads();
      const form = document.getElementById("trainingForm");
      const videos = automaticMaterialFiles(form).filter(isTrainingVideoFile);
      videos.forEach((file) => {
        const match = state.trainingInboxUploads.find((item) => item.file_size === file.size && (!item.file_name || item.file_name === file.name));
        if (match) {
          state.trainingUploadCache.set(trainingFileKey(file), { upload: { ...match, inbox_upload_id: match.id }, savedProductId: null });
          setTrainingUploadStatus(file, "✅ Видео загружено", 100, "success");
        }
      });
      if (!state.trainingInboxUploads.length) notify("Видео ещё не получено. Дождитесь сообщения бота и проверьте снова.");
    } catch (error) { notify(error.message); }
    finally { if (elements.trainingRefreshUploads) { elements.trainingRefreshUploads.disabled = false; elements.trainingRefreshUploads.textContent = "Проверить загрузку"; } }
  }

  function renderTrainingInboxUploads() {
    if (!elements.trainingInboxUploads) return;
    if (!state.trainingInboxUploads.length) { elements.trainingInboxUploads.replaceChildren(); return; }
    elements.trainingInboxUploads.replaceChildren(...state.trainingInboxUploads.map((upload) => {
      const row = document.createElement("button"); row.type = "button"; row.className = "training-inbox-upload"; row.dataset.trainingInboxUpload = upload.id;
      const name = document.createElement("strong"); name.textContent = upload.file_name;
      const meta = document.createElement("small"); meta.textContent = [formatFileSize(upload.file_size), upload.duration_seconds ? `${Math.floor(upload.duration_seconds / 60)} мин` : null].filter(Boolean).join(" · ");
      const action = document.createElement("span"); action.textContent = "Использовать";
      row.append(name, meta, action); return row;
    }));
  }

  function selectTrainingInboxUpload(uploadId) {
    const upload = state.trainingInboxUploads.find((item) => String(item.id) === String(uploadId));
    if (!upload) return;
    state.selectedTrainingInboxUpload = upload;
    const videos = automaticMaterialFiles(document.getElementById("trainingForm")).filter(isTrainingVideoFile);
    const target = videos.find((file) => file.size === upload.file_size) || videos[0];
    if (target) {
      state.trainingUploadCache.set(trainingFileKey(target), { upload: { ...upload, inbox_upload_id: upload.id }, savedProductId: null });
      setTrainingUploadStatus(target, "✅ Видео загружено", 100, "success");
    }
    notify(`Выбрано: ${upload.file_name}`);
  }

  function isTrainingVideoFile(file) {
    return String(file?.type || "").toLowerCase().startsWith("video/")
      || /\.(mp4|mov|webm)$/i.test(String(file?.name || ""));
  }

  function automaticMaterialFiles(formElement) {
    const files = [
      ...(formElement.elements.automatic_video?.files || []),
      ...(formElement.elements.automatic_material?.files || []),
    ];
    return [...new Map(files.map((file) => [trainingFileKey(file), file])).values()];
  }

  function hasAutomaticMaterialInput(formElement) {
    if (formElement.elements.product_type.value !== "automatic") return false;
    return Boolean(
      String(formElement.elements.automatic_text?.value || "").trim()
      || automaticMaterialFiles(formElement).length
      || state.selectedTrainingInboxUpload
    );
  }

  function trainingFileKey(file) {
    return [file.name, file.size, file.type, file.lastModified].join(":");
  }

  function setTrainingUploadStatus(file, message, percent = null, stateName = "") {
    if (!elements.trainingUploadStatus) return;
    const key = trainingFileKey(file);
    let row = state.trainingUploadRows.get(key);
    if (!row) {
      row = document.createElement("div"); row.className = "training-upload-row";
      const title = document.createElement("strong"); title.textContent = file.name || "Материал";
      const size = document.createElement("small"); size.textContent = formatFileSize(file.size);
      const status = document.createElement("span");
      const progress = document.createElement("progress"); progress.max = 100; progress.value = 0; progress.hidden = true;
      row.append(title, size, status, progress); elements.trainingUploadStatus.append(row);
      state.trainingUploadRows.set(key, row);
    }
    row.className = `training-upload-row${stateName ? ` is-${stateName}` : ""}`;
    row.querySelector("span").textContent = message;
    const progress = row.querySelector("progress"); progress.hidden = percent === null;
    if (typeof percent === "number") progress.value = percent;
    else if (percent === "indeterminate") progress.removeAttribute("value");
  }

  function previewTrainingMaterials(event) {
    state.trainingUploadCache.clear(); state.trainingUploadRows.clear(); state.selectedTrainingInboxUpload = null; elements.trainingUploadStatus?.replaceChildren();
    const formElement = event.currentTarget.form || document.getElementById("trainingForm");
    automaticMaterialFiles(formElement).forEach((file) => setTrainingUploadStatus(file, isTrainingVideoFile(file) ? "Видео выбрано — отправьте его боту" : "Файл выбран", null, "selected"));
  }

  function showTrainingCoverPreview(url) {
    if (!elements.trainingCoverPreview || !elements.trainingCoverPreviewImage || !url) return;
    elements.trainingCoverPreviewImage.src = url; elements.trainingCoverPreview.hidden = false;
  }

  function previewTrainingCover(event) {
    const file = event.currentTarget.files?.[0];
    state.pendingTrainingCoverUrl = null;
    if (state.trainingCoverObjectUrl) URL.revokeObjectURL(state.trainingCoverObjectUrl);
    state.trainingCoverObjectUrl = file ? URL.createObjectURL(file) : null;
    if (state.trainingCoverObjectUrl) showTrainingCoverPreview(state.trainingCoverObjectUrl);
    else if (elements.trainingCoverPreview) elements.trainingCoverPreview.hidden = true;
  }

  async function saveInitialAutomaticMaterials(productId, formElement, startPosition = 0) {
    if (formElement.elements.product_type.value !== "automatic") return { savedCount: 0, failures: [] };
    let position = startPosition;
    let savedCount = 0;
    const failures = [];
    const persist = async (label, material) => {
      try {
        await api.request(`/admin/training/${productId}/materials`, { method: "POST", body: JSON.stringify({ ...material, position }) });
        position += 1;
        savedCount += 1;
      } catch (error) {
        failures.push(`${label}: ${error.message}`);
        reportClientError("training_material_save", error);
      }
    };
    const textReference = String(formElement.elements.automatic_text?.value || "").trim();
    if (textReference) {
      await persist("Инструкция", { title: "Инструкция", material_type: "text", delivery_reference: textReference });
      if (!failures.length) formElement.elements.automatic_text.value = "";
    }
    const files = automaticMaterialFiles(formElement);
    if (state.selectedTrainingInboxUpload && !files.some(isTrainingVideoFile)) {
      const upload = state.selectedTrainingInboxUpload;
      try {
        await api.request(`/admin/training/${productId}/materials/from-upload/${upload.id}`, { method: "POST", body: JSON.stringify({ title: upload.file_name || "Видео", position }) });
        position += 1; savedCount += 1;
      } catch (error) {
        failures.push(`${upload.file_name || "Видео"}: ${error.message}`);
        reportClientError("training_video_attach", error);
      }
    }
    for (const file of files) {
      const key = trainingFileKey(file);
      const video = isTrainingVideoFile(file);
      const cached = state.trainingUploadCache.get(key);
      if (cached?.savedProductId === String(productId)) continue;
      try {
        let upload = cached?.upload;
        if (video && !upload && state.selectedTrainingInboxUpload && files.filter(isTrainingVideoFile).length === 1) {
          upload = { ...state.selectedTrainingInboxUpload, inbox_upload_id: state.selectedTrainingInboxUpload.id };
        }
        if (!upload) {
          if (video) throw new Error("Отправьте видео боту и нажмите «Проверить загрузку»");
          setTrainingUploadStatus(file, video ? "Загрузка видео — 0%" : "Загрузка файла — 0%", 0, "uploading");
          upload = await api.upload(file, "/admin/training/materials/upload?material_type=file", {
            kind: "training", prepareImage: false, maxBytes: 50 * 1024 * 1024, timeoutMs: 295000,
            onProgress: (percent) => setTrainingUploadStatus(file, `${video ? "Загрузка видео" : "Загрузка файла"} — ${percent}%`, percent, "uploading"),
          });
          state.trainingUploadCache.set(key, { upload, savedProductId: null });
          setTrainingUploadStatus(file, `${video ? "✅ Видео загружено" : "✅ Файл загружен"}. Сохраняем материал…`, 100, "uploaded");
        }
        const beforeFailures = failures.length;
        if (video && upload.inbox_upload_id) {
          try {
            await api.request(`/admin/training/${productId}/materials/from-upload/${upload.inbox_upload_id}`, { method: "POST", body: JSON.stringify({ title: file.name || upload.file_name || "Видео", position }) });
            position += 1; savedCount += 1;
          } catch (error) { failures.push(`${file.name || "Видео"}: ${error.message}`); reportClientError("training_video_attach", error); }
        } else {
          await persist(file.name || "Материал", {
            title: file.name || "Материал",
            material_type: upload.material_type || "document",
            delivery_reference: upload.delivery_reference,
            mime_type: upload.mime_type || null,
            file_size: upload.file_size || null,
            metadata_json: upload.metadata_json || {},
          });
        }
        if (failures.length === beforeFailures) {
          state.trainingUploadCache.set(key, { upload, savedProductId: String(productId) });
          setTrainingUploadStatus(file, video ? "✅ Видео загружено" : "✅ Материал сохранён", 100, "success");
        } else setTrainingUploadStatus(file, "Файл загружен, но материал не сохранён. Повторите.", 100, "error");
      } catch (error) {
        failures.push(`${file.name || "Материал"}: ${error.message}`);
        setTrainingUploadStatus(file, video ? "Не удалось загрузить видео. Попробуйте ещё раз." : error.message, null, "error");
        reportClientError("training_material_upload", error);
      }
    }
    return { savedCount, failures };
  }

  async function submitTrainingProduct(event) {
    event.preventDefault(); const formElement = event.currentTarget; const form = new FormData(formElement); const button = formElement.querySelector("button[type=submit]"); if (button.disabled) return; const defaultButtonText = "Сохранить обучение"; button.disabled = true; button.textContent = "Сохраняем обучение…";
    let retryNeeded = false;
    try {
      const id = form.get("product_id"); const wasExisting = Boolean(id); const existing = id ? [...state.training, ...state.adminTraining].find((item) => String(item.id) === String(id)) : null;
      if (state.pendingTrainingPublish && String(state.pendingTrainingPublish.productId) === String(id)) {
        button.textContent = "Повторяем публикацию…";
        const finalized = await finalizeTrainingPublish(id, state.pendingTrainingPublish.materialCount);
        state.pendingTrainingPublish = null;
        const upsertFinalized = (items) => [finalized, ...items.filter((item) => item.id !== finalized.id)];
        state.training = upsertFinalized(state.training);
        state.adminTraining = [{ purchase_count: 0, revenue_af_coins: 0, archived: false, ...existing, ...finalized }, ...state.adminTraining.filter((item) => item.id !== finalized.id)];
        resetTrainingEditor(formElement);
        renderTraining(); renderAdminTraining(); await navigate("admin"); switchAdminTab("training");
        notify("✅ Обучение опубликовано");
        return;
      }
      let coverUrl = state.pendingTrainingCoverUrl || existing?.cover_url || null; const cover = form.get("cover");
      if (cover?.size && !state.pendingTrainingCoverUrl) {
        button.textContent = "Загружаем обложку…";
        state.pendingTrainingCoverUrl = (await api.upload(cover)).url;
        coverUrl = state.pendingTrainingCoverUrl;
      }
      if (!coverUrl) throw new Error("Добавьте одну основную обложку");
      const automatic = form.get("product_type") === "automatic";
      const wantsPublished = form.get("published") === "on";
      let existingMaterials = [];
      if (automatic && id) existingMaterials = await api.request(`/admin/training/${id}/materials`);
      if (automatic && wantsPublished && !existingMaterials.length && !hasAutomaticMaterialInput(formElement)) {
        throw new Error("Для публикации автовыдачи добавьте хотя бы один материал");
      }
      const publishAfterMaterials = automatic && wantsPublished && !existing?.published;
      if (!id && !state.pendingTrainingRequestId) state.pendingTrainingRequestId = createRequestId();
      const payload = { client_request_id: id ? undefined : state.pendingTrainingRequestId, title: form.get("title"), short_description: form.get("short_description"), full_description: form.get("full_description"), cover_url: coverUrl, promo_video_url: form.get("promo_video_url") || null, product_type: form.get("product_type"), availability: form.get("availability"), price_af_coins: Number(form.get("price_af_coins")), published: publishAfterMaterials ? false : wantsPublished, pinned: form.get("pinned") === "on" };
      button.textContent = wasExisting ? "Сохраняем изменения…" : "Создаём обучение…";
      let saved = await api.request(id ? `/admin/training/${id}` : "/admin/training", { method: id ? "PATCH" : "POST", body: JSON.stringify(payload) });
      formElement.elements.product_id.value = saved.id;
      const upsert = (items) => [saved, ...items.filter((item) => item.id !== saved.id)];
      state.training = saved.published ? upsert(state.training) : state.training.filter((item) => item.id !== saved.id);
      const previousAdmin = state.adminTraining.find((item) => item.id === saved.id);
      state.adminTraining = [{ purchase_count: 0, revenue_af_coins: 0, archived: false, ...previousAdmin, ...saved }, ...state.adminTraining.filter((item) => item.id !== saved.id)];
      button.textContent = "Сохраняем материалы…";
      const materialResult = await saveInitialAutomaticMaterials(saved.id, formElement, existingMaterials.length);
      const materialCount = existingMaterials.length + materialResult.savedCount;
      if (publishAfterMaterials && materialCount && !materialResult.failures.length) {
        try {
          button.textContent = "Публикуем обучение…";
          saved = await finalizeTrainingPublish(saved.id, materialCount);
          state.pendingTrainingPublish = null;
        } catch (error) {
          state.pendingTrainingPublish = { productId: saved.id, materialCount };
          const code = reportClientError("training_publish_after_materials", error);
          const businessMessage = Number(error.status) > 0 && error.message && !/ошибка запроса|request failed/i.test(error.message) ? error.message : `Не удалось опубликовать обучение. Код: ${code}`;
          materialResult.failures.push(businessMessage);
        }
      } else if (publishAfterMaterials && !materialResult.savedCount) {
        materialResult.failures.push("Обучение оставлено скрытым: ни один материал не был сохранён");
      }
      state.training = saved.published ? upsert(state.training) : state.training.filter((item) => item.id !== saved.id);
      const savedAdmin = { purchase_count: 0, revenue_af_coins: 0, archived: false, ...previousAdmin, ...saved };
      state.adminTraining = [savedAdmin, ...state.adminTraining.filter((item) => item.id !== saved.id)];
      if (materialResult.failures.length) {
        retryNeeded = true;
        renderTraining(); renderAdminTraining();
        notify(`Обучение сохранено как черновик. ${materialResult.failures[0]}`);
        return;
      }
      try {
        await loadAdminTraining(state.adminTrainingFilter);
      } catch (refreshError) {
        reportClientError("training_refresh_after_save", refreshError);
      }
      resetTrainingEditor(formElement); renderTraining(); renderAdminTraining(); await navigate("admin"); switchAdminTab("training");
      notify(saved.published ? "✅ Обучение опубликовано" : wasExisting ? "✅ Обучение успешно изменено" : "✅ Обучение успешно создано");
    } catch (error) {
      retryNeeded = true;
      if (state.pendingTrainingPublish) {
        const code = reportClientError("training_publish_after_materials", error);
        notify(Number(error.status) > 0 && error.message && !/ошибка запроса|request failed/i.test(error.message) ? error.message : `Не удалось опубликовать обучение. Код: ${code}`);
      } else notify(error.message);
    } finally { button.disabled = false; button.textContent = state.pendingTrainingPublish ? "Повторить публикацию" : retryNeeded ? "Повторить загрузку" : defaultButtonText; }
  }

  async function finalizeTrainingPublish(productId, materialCount) {
    try {
      return await api.request(`/admin/training/${productId}/state/publish`, { method: "POST", timeoutMs: 20000, retries: 0 });
    } catch (error) {
      error.trainingId = String(productId);
      error.materialCount = Number(materialCount || 0);
      throw error;
    }
  }

  function resetTrainingEditor(formElement) {
    formElement.reset(); state.trainingUploadCache.clear(); state.trainingUploadRows.clear(); state.trainingInboxUploads = []; state.selectedTrainingInboxUpload = null; state.pendingTrainingPublish = null; state.pendingTrainingCoverUrl = null; state.pendingTrainingRequestId = null; elements.trainingUploadStatus?.replaceChildren(); elements.trainingInboxUploads?.replaceChildren(); toggleAutomaticMaterialFields();
  }

  async function deleteTrainingProduct(id) {
    if (!(await confirmAction("Удалить это обучение? Купленные заказы и финансовая история сохранятся."))) return;
    try {
      await api.request(`/admin/training/${id}`, { method: "DELETE" });
      state.training = state.training.filter((item) => String(item.id) !== String(id));
      state.adminTraining = state.adminTraining.filter((item) => String(item.id) !== String(id));
      if (String(state.selectedAdminTrainingId || "") === String(id)) {
        state.selectedAdminTrainingId = null;
        elements.adminTrainingDetail.hidden = true;
      }
      renderTraining(); renderAdminTraining();
      try { await loadAdminTraining(state.adminTrainingFilter); }
      catch (refreshError) { reportClientError("training_refresh_after_delete", refreshError); }
      notify("Обучение удалено");
    }
    catch (error) { notify(error.message); }
  }

  async function submitSupportTicket(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const button = formElement.querySelector("button[type=submit]");
    if (button.disabled) return;
    button.disabled = true;
    try {
      const dealId = String(data.get("deal_id") || "").trim();
      const signature = JSON.stringify([dealId, data.get("topic"), data.get("linked_deal_id"), data.get("message"), data.get("screenshot")?.name, data.get("screenshot")?.size]);
      if (state.supportSubmission?.signature !== signature) state.supportSubmission = { signature, requestId: createRequestId() };
      let ticket;
      if (dealId && formElement.dataset.closedAccountCase !== "true") {
        const screenshot = data.get("screenshot");
        if (!screenshot?.size && formElement.dataset.accountCase !== "true") {
          throw new Error("Прикрепите хотя бы один скриншот, чтобы мы могли разобраться в ситуации.");
        }
        const screenshotUrl = screenshot?.size ? (await api.upload(screenshot, "/uploads?purpose=support")).url : "";
        ticket = await api.request(`/deals/${dealId}/support`, {
          method: "POST",
          body: JSON.stringify({
            message: data.get("account_reason") ? `${data.get("account_reason")}\n${data.get("message")}` : data.get("message"),
            screenshot_url: screenshotUrl,
            client_request_id: state.supportSubmission.requestId,
          }),
        });
      } else {
        const screenshot = data.get("screenshot");
        let screenshotUrl = null;
        if (screenshot?.size) screenshotUrl = (await api.upload(screenshot, "/uploads?purpose=support")).url;
        ticket = await api.request("/support/tickets", {
          method: "POST",
          body: JSON.stringify({ topic: data.get("topic"), message: data.get("account_reason") ? `${data.get("account_reason")}\n${data.get("message")}` : data.get("message"), screenshot_url: screenshotUrl,
            deal_id: dealId || data.get("linked_deal_id") || null, client_request_id: state.supportSubmission.requestId }),
        });
      }
      formElement.reset();
      state.supportSubmission = null;
      formElement.elements.topic.closest("label").hidden = false;
      formElement.elements.screenshot.required = false;
      document.getElementById("supportScreenshotLabel").textContent = "Скриншот, не более одного";
      document.getElementById("supportDealContext").hidden = true;
      notify(`Ваше обращение №${ticket.public_number || ticket.id.slice(0, 8)} отправлено в поддержку`);
      await openSupport();
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  }

  function renderSupportTickets() {
    if (!state.supportTickets.length) {
      elements.supportTickets.textContent = "Обращений пока нет";
      return;
    }
    elements.supportTickets.replaceChildren(...state.supportTickets.map((ticket) => createSupportTicketCard(ticket, false)));
  }

  function createSupportTicketCard(ticket, adminMode) {
    const card = document.createElement("article"); card.className = "support-ticket";
    const head = document.createElement("div"); head.className = "support-ticket__head";
    const title = document.createElement("strong"); title.textContent = `№${ticket.public_number || ticket.id.slice(0, 8)} · ${ticket.topic_label || ticket.topic}`;
    const status = document.createElement("small"); status.textContent = supportStatusLabel(ticket.status);
    head.append(title, status); card.append(head);
    const meta = document.createElement("p"); meta.className = "support-ticket__meta";
    meta.textContent = `${ticket.author?.username ? `@${ticket.author.username}` : "Username отсутствует"}${ticket.author?.first_name ? ` · ${ticket.author.first_name}` : ""} · ${new Date(ticket.created_at).toLocaleString("ru-RU")}`;
    card.append(meta);
    if (ticket.screenshot_url) card.append(window.AutoFlowChatMedia.privateImage(`/support/tickets/${ticket.id}/photo`, api));
    if (ticket.deal_id) { const order = document.createElement("p"); order.textContent = `Заказ №${ticket.deal_id.slice(0, 8)}${ticket.listing_title ? ` · ${ticket.listing_title}` : ""}`; card.append(order); }
    if (adminMode && ticket.conversation_messages?.length) {
      const history = document.createElement("details"); history.className = "support-conversation-history";
      const summary = document.createElement("summary"); summary.textContent = `История buyer/seller · ${ticket.conversation_messages.length}`; history.append(summary);
      ticket.conversation_messages.forEach((item) => { const row = document.createElement("div"); const role = item.sender_id === ticket.buyer_id ? "Покупатель" : item.sender_id === ticket.seller_id ? "Продавец" : "Участник"; row.textContent = `${role}: ${item.body}`; if (item.media_id) row.append(window.AutoFlowChatMedia.privateImage(`/conversations/${item.conversation_id}/photos/${item.media_id}`, api)); history.append(row); });
      card.append(history);
    }
    ticket.messages.forEach((item) => {
      const message = document.createElement("div");
      const isAdminMessage = adminMode ? item.sender_id === state.me?.user.id : ![ticket.buyer_id, ticket.seller_id, ticket.author_id].includes(item.sender_id);
      message.className = `support-message${isAdminMessage ? " is-admin" : ""}`;
      message.textContent = `${isAdminMessage ? "🛡 AutoFlow Support\n" : ""}${item.body}`;
      card.append(message);
    });
    const actions = document.createElement("div"); actions.className = "support-ticket__actions";
    if (ticket.status !== "closed") {
      const reply = document.createElement("button"); reply.type = "button"; reply.dataset.supportReply = ticket.id; reply.dataset.adminReply = String(adminMode); reply.textContent = adminMode ? "Связаться через бота" : "Ответить"; actions.append(reply);
    }
    if (adminMode) {
      if (ticket.contact_url && /^(https:\/\/t\.me\/[A-Za-z][A-Za-z0-9_]{4,31}|tg:\/\/user\?id=\d+)$/.test(ticket.contact_url)) {
        const contact = document.createElement("a"); contact.href = ticket.contact_url; contact.textContent = "Написать пользователю"; contact.target = "_blank"; contact.rel = "noopener noreferrer"; actions.append(contact);
      }
      if (ticket.deal_id && state.me?.user.role === "admin") { const order = document.createElement("button"); order.type = "button"; order.textContent = "Открыть заказ"; order.onclick = () => void openAdminDealControl(ticket.deal_id); actions.append(order); }
      if (ticket.case_type === "deal" && !["resolved", "closed"].includes(ticket.status) && state.me?.user.role === "admin") {
        [["complete", "Передать средства продавцу"], ["refund", "Вернуть средства покупателю"]].forEach(([outcome, label]) => { const button = document.createElement("button"); button.type = "button"; button.dataset.supportResolution = outcome; button.dataset.ticketId = ticket.id; button.textContent = label; actions.append(button); });
      } else {
        ["resolved", "closed"].forEach((nextStatus) => { const button = document.createElement("button"); button.type = "button"; button.dataset.supportStatus = nextStatus; button.dataset.ticketId = ticket.id; button.textContent = nextStatus === "resolved" ? "Решено" : "Закрыть"; actions.append(button); });
      }
    }
    card.append(actions);
    return card;
  }

  async function replySupportTicket(ticketId, adminMode) {
    state.supportReplyBusy ||= new Set(); state.supportReplyRequests ||= {};
    const key = `${adminMode}:${ticketId}`;
    if (state.supportReplyBusy.has(key)) return;
    state.supportReplyBusy.add(key);
    try {
      const message = window.prompt("Введите ответ");
      if (!message?.trim()) return;
      const body = message.trim();
      if (state.supportReplyRequests[key]?.message !== body) state.supportReplyRequests[key] = { message: body, client_request_id: createRequestId() };
      const path = adminMode ? `/admin/support/tickets/${ticketId}/messages` : `/support/tickets/${ticketId}/messages`;
      await api.request(path, { method: "POST", body: JSON.stringify(state.supportReplyRequests[key]) });
      delete state.supportReplyRequests[key];
      if (adminMode) await loadAdminSupport();
      else { state.supportTickets = await api.request("/support/tickets"); renderSupportTickets(); }
    } catch (error) { notify(error.message); }
    finally { state.supportReplyBusy.delete(key); }
  }

  async function setSupportTicketStatus(ticketId, status) {
    try {
      await api.request(`/admin/support/tickets/${ticketId}`, { method: "PATCH", body: JSON.stringify({ status }) });
      await loadAdminSupport();
    } catch (error) { notify(error.message); }
  }

  async function loadAdminSupport(filter = state.adminSupportFilter) {
    state.adminSupportFilter = filter;
    let filters = document.getElementById("adminSupportFilters");
    if (!filters) {
      filters = document.createElement("div"); filters.id = "adminSupportFilters"; filters.className = "support-admin-filters";
      [["active", "Новые"], ["in_progress", "В работе"], ["resolved", "Решённые"]].forEach(([value, label]) => { const button = document.createElement("button"); button.type = "button"; button.dataset.supportFilter = value; button.textContent = label; filters.append(button); });
      elements.adminSupportTickets.before(filters);
    }
    filters.querySelectorAll("button").forEach((button) => button.classList.toggle("is-active", button.dataset.supportFilter === filter));
    const query = filter === "active" ? "?status=new" : `?status=${encodeURIComponent(filter)}`;
    const tickets = await api.request(`/admin/support/tickets${query}`);
    if (!tickets.length) { elements.adminSupportTickets.textContent = "Обращений пока нет"; return; }
    elements.adminSupportTickets.replaceChildren(...tickets.map((ticket) => createSupportTicketCard(ticket, true)));
  }

  async function resolveSupportCase(button) {
    if (state.dealActionPending || button.disabled) return;
    state.dealActionPending = true; button.disabled = true;
    const outcome = button.dataset.supportResolution;
    try {
      const ticket = await api.request(`/admin/support/tickets/${button.dataset.ticketId}`);
      const control = await api.request(`/admin/deals/${ticket.deal_id}/control`);
      const recipient = outcome === "complete" ? control.seller : control.buyer;
      const amount = outcome === "complete" ? control.seller_payout : control.reserved_af_coins;
      const reason = window.prompt("Укажите обязательную причину решения");
      if (!reason?.trim()) return;
      if (reason.trim().length < 5) return notify("Укажите причину: минимум 5 символов");
      const question = `Сделка ${ticket.deal_id}\nКому: ${recipient.first_name} · Telegram ID ${recipient.telegram_id}\nСумма: ${formatNumber(amount)} AF\nРезультат: ${outcome === "complete" ? "Завершение и выплата продавцу" : "Отмена и полный возврат покупателю"}\nПричина: ${reason.trim()}`;
      if (!(await confirmCriticalAction(question, "Подтвердить финансовое решение"))) return;
      const signature = JSON.stringify({ticket: ticket.id, outcome, reason: reason.trim()});
      if (state.supportResolutionRequest?.signature !== signature) state.supportResolutionRequest = {signature, id: createRequestId()};
      const decision = await sendAdminDecision(`/admin/support/tickets/${button.dataset.ticketId}/resolve`,
        { outcome, reason: reason.trim(), request_id: state.supportResolutionRequest.id }, ticket.deal_id);
      state.supportResolutionRequest = null;
      // Preserve the confirmed state even if the subsequent list GET fails.
      // A recovered event also proves the ticket change in the same transaction.
      const resolvedTicket = decision.id === ticket.id ? decision : {...ticket, status: "resolved"};
      await showAdminDecisionResult(outcome, async () => {
        button.closest(".support-ticket")?.replaceWith(createSupportTicketCard(resolvedTicket, true));
        await Promise.all([loadAdminSupport(), loadAdminDeals()]);
      });
    } catch (error) { notify(`${error.message}${error.autoflowErrorId ? ` Код: ${error.autoflowErrorId}` : ""}`); }
    finally { button.disabled = false; state.dealActionPending = false; }
  }

  function ensureFeedbackAdminUi() {
    if (document.getElementById("feedbackAdmin")) return;
    const tabs=document.querySelector(".admin-tabs");if(!tabs)return;
    const tab=document.createElement("button");tab.type="button";tab.dataset.adminTab="feedback";tab.textContent="Сбор отзывов";tabs.append(tab);
    const panel=document.createElement("section");panel.dataset.adminPanel="feedback";panel.hidden=true;
    panel.innerHTML=`<div id="feedbackAdmin" class="feedback-admin"><h2>Сбор отзывов</h2>
      <p>Добровольные честные отзывы, отдельно от обычной рассылки. Не чаще одного приглашения за 30 дней. Пользователи с текущей сделкой или обращением пропускаются.</p>
      <button type="button" class="publish-button" data-feedback-start>Отправить запрос отзывов</button>
      <button type="button" class="ghost-button" data-feedback-refresh>Обновить</button>
      <div id="feedbackStats" role="status" aria-live="polite"></div><div id="feedbackCampaigns"></div>
      <nav class="support-admin-filters" aria-label="Фильтр отзывов"><button type="button" data-feedback-filter="new">Новые</button><button type="button" data-feedback-filter="all">Все</button><button type="button" data-feedback-filter="allowed">Разрешено публиковать</button></nav>
      <p>Оригиналы пересылаются в личный чат администратора ботом, если Telegram разрешает пересылку. В канал публикуйте вручную и только с актуальным согласием «Разрешено». Отсутствие ответа — не согласие.</p>
      <div id="feedbackReviews"></div></div>`;
    tabs.parentElement.append(panel);
  }

  async function loadAdminFeedback(offset=0) {
    const filter=state.feedbackFilter||"new",version=state.feedbackLoadVersion=(state.feedbackLoadVersion||0)+1;
    const host=document.getElementById("feedbackReviews"),stats=document.getElementById("feedbackStats");if(!host)return;
    try {
      const [summary,result]=await Promise.all([api.request("/admin/feedback"),api.request(`/admin/feedback/reviews?filter=${filter}&offset=${offset}`)]);
      if(version!==state.feedbackLoadVersion)return;
      stats.textContent=`Отправлено запросов: ${summary.sent} · Получено: ${summary.received} · Новых: ${summary.new} · С согласием: ${summary.allowed}`;
      document.querySelectorAll("[data-feedback-filter]").forEach(button=>button.classList.toggle("is-active",button.dataset.feedbackFilter===filter));
      const active=summary.campaigns.some(item=>["queued","running"].includes(item.status));
      state.feedbackCampaignActive=active;
      document.querySelector("[data-feedback-start]").disabled=active||Boolean(state.feedbackStarting);
      document.getElementById("feedbackCampaigns").replaceChildren(...summary.campaigns.map(item=>{
        const row=document.createElement("article");row.className="support-ticket";
        const text=document.createElement("p");text.textContent=`${new Date(item.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Bratislava"})} Europe/Bratislava · ${item.status} · ${item.sent}/${item.total} отправлено · ${item.failed} ошибок · ${item.received} отзывов`;row.append(text);
        if(["queued","running"].includes(item.status)){const stop=document.createElement("button");stop.type="button";stop.dataset.feedbackStop=item.id;stop.textContent="Остановить приглашения";row.append(stop);}return row;
      }));
      host.replaceChildren(...result.items.map(item=>{
        const card=document.createElement("article");card.className="support-ticket";
        const title=document.createElement("strong");title.textContent=`${item.name||"Пользователь"}${item.username?` · @${item.username}`:""}`;
        const text=document.createElement("p");text.className="feedback-original";text.textContent=item.text;
        const status=document.createElement("p");status.textContent={pending:"Согласие не получено — не публиковать",allowed:"✅ Разрешено публиковать вручную",private:"🔒 Только администрации — не публиковать"}[item.consent];
        const details=document.createElement("small");details.textContent=`${item.id} · ${new Date(item.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Bratislava"})} Europe/Bratislava · Пересылка: ${item.forward?.status||"не запланирована"}${item.forward?.error_type?` (${item.forward.error_type})`:""}`;
        card.append(title,text,status,details);
        if(!item.seen_at){const seen=document.createElement("button");seen.type="button";seen.dataset.feedbackSeen=item.id;seen.textContent="Отметить просмотренным";card.append(seen);}return card;
      }));
      if(!result.items.length)host.textContent="Отзывов по этому фильтру пока нет";
      for(const [value,label]of [[offset-30,"Назад"],[offset+30,"Далее"]]){if(value<0||(label==="Далее"&&!result.has_more))continue;const button=document.createElement("button");button.type="button";button.dataset.feedbackPage=String(value);button.textContent=label;host.append(button);}
    } catch(error){if(version===state.feedbackLoadVersion)stats.textContent=`Не удалось загрузить отзывы. ${error.message} Нажмите «Обновить».`;}
  }

  async function startFeedbackCampaign(button) {
    if(button.disabled||state.feedbackStarting)return;state.feedbackStarting=true;button.disabled=true;
    try {
      if(!await confirmCriticalAction("Отправить добровольный запрос отзывов подходящим пользователям? Повторные приглашения ограничены 30 днями. Обычная рассылка не изменяется.","Да, начать сбор отзывов"))return;
      state.feedbackRequestId ||= createRequestId();
      await api.request("/admin/feedback/campaigns",{method:"POST",body:JSON.stringify({client_request_id:state.feedbackRequestId,confirmed:true})});
      state.feedbackRequestId=null;await loadAdminFeedback();
    } catch(error){notify(error.message);}finally{state.feedbackStarting=false;button.disabled=Boolean(state.feedbackCampaignActive);}
  }

  async function stopFeedbackCampaign(button) {
    if(button.disabled)return;button.disabled=true;
    try {
      if(!await confirmCriticalAction("Остановить ещё не отправленные приглашения? Одно уже отправляемое сообщение может дойти; ответы и согласия продолжат приниматься.","Да, остановить"))return;
      await api.request(`/admin/feedback/campaigns/${button.dataset.feedbackStop}/stop`,{method:"POST"});await loadAdminFeedback();
    }catch(error){notify(error.message);}finally{button.disabled=false;}
  }

  async function markFeedbackSeen(button) {
    if(button.disabled)return;button.disabled=true;
    try{await api.request(`/admin/feedback/reviews/${button.dataset.feedbackSeen}/seen`,{method:"POST"});await loadAdminFeedback();}
    catch(error){notify(error.message);}finally{button.disabled=false;}
  }

  function ensureBroadcastAdminUi() {
    ensureFeedbackAdminUi();
    if (document.getElementById("broadcastForm")) return;
    const tabs = document.querySelector(".admin-tabs");
    const container = tabs?.parentElement;
    if (!tabs || !container) return;
    const tab = document.createElement("button");
    tab.type = "button";
    tab.dataset.adminTab = "broadcasts";
    tab.textContent = "Рассылки";
    tabs.append(tab);
    const panel = document.createElement("section");
    panel.dataset.adminPanel = "broadcasts";
    panel.hidden = true;
    panel.innerHTML = `<div class="broadcast-admin">
      <h2>Рассылка пользователям</h2>
      <p>Каждое сообщение автоматически содержит кнопку «🚘 Открыть Market».</p>
      <form id="broadcastForm">
        <label>Текст сообщения<textarea name="text" rows="5" maxlength="4096" placeholder="Введите текст или caption"></textarea></label>
        <label>Фотография (необязательно)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"></label>
        <button class="publish-button" type="submit">Запустить рассылку</button>
      </form>
      <div class="broadcast-launch-status" id="broadcastLaunchStatus" role="status" aria-live="polite"></div>
      <h3>Последние рассылки</h3>
      <div class="broadcast-list" id="adminBroadcasts"></div>
    </div>`;
    container.append(panel);
  }

  async function submitAdminBroadcast(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = String(data.get("text") || "").trim();
    const photo = data.get("photo");
    const status = document.getElementById("broadcastLaunchStatus");
    if (!text && !photo?.size) {
      status.textContent = "Добавьте текст или фотографию";
      status.classList.add("is-error");
      return;
    }
    const button = form.querySelector("button[type=submit]");
    if (button.disabled) return;
    button.disabled = true;
    status.classList.remove("is-error");
    status.textContent = "Запускаем рассылку…";
    state.pendingBroadcastRequestId ||= createRequestId();
    try {
      const photoUrl = photo?.size ? (await api.upload(photo)).url : null;
      const broadcast = await api.request("/admin/broadcasts", {
        method: "POST",
        body: JSON.stringify({
          client_request_id: state.pendingBroadcastRequestId,
          text,
          photo_url: photoUrl,
        }),
      });
      state.pendingBroadcastRequestId = null;
      form.reset();
      status.textContent = `Рассылка запущена · #${broadcast.id.slice(0, 8)}`;
      await loadAdminBroadcasts();
    } catch (error) {
      status.classList.add("is-error");
      status.textContent = error.status === 409
        ? "Другая рассылка ещё отправляется. Дождитесь её завершения."
        : error.status === 422
          ? `❌ Не удалось запустить рассылку. ${error.message}`
          : "❌ Не удалось запустить рассылку. Проверьте соединение и попробуйте снова.";
    } finally {
      button.disabled = false;
    }
  }

  async function loadAdminBroadcasts() {
    const list = document.getElementById("adminBroadcasts");
    if (!list) return;
    state.adminBroadcasts = await api.request("/admin/broadcasts");
    renderAdminBroadcasts();
    const active = state.adminBroadcasts.some((item) => ["queued", "running"].includes(item.status));
    if (active && !state.broadcastPollingId) {
      state.broadcastPollingId = window.setInterval(() => {
        loadAdminBroadcasts().catch((error) => reportClientError("broadcast_status_poll", error));
      }, 2000);
    } else if (!active && state.broadcastPollingId) {
      window.clearInterval(state.broadcastPollingId);
      state.broadcastPollingId = null;
    }
  }

  function renderAdminBroadcasts() {
    const list = document.getElementById("adminBroadcasts");
    if (!list) return;
    if (!state.adminBroadcasts.length) {
      list.textContent = "Рассылок пока нет";
      return;
    }
    const labels = { draft: "Черновик", queued: "В очереди", running: "Отправляется…", completed: "✅ Рассылка завершена", failed: "❌ Ошибка рассылки" };
    list.replaceChildren(...state.adminBroadcasts.map((item) => {
      const card = document.createElement("article");
      card.className = `broadcast-card is-${item.status}`;
      const heading = document.createElement("strong");
      heading.textContent = `${labels[item.status] || item.status} · #${item.id.slice(0, 8)}`;
      const counters = document.createElement("p");
      counters.textContent = `Отправлено: ${item.sent_count}\nОшибок: ${item.failed_count}\nВсего: ${item.total_recipients}`;
      const content = document.createElement("small");
      content.textContent = `${item.content_type === "photo" ? "Фото + текст" : "Текст"} · ${new Date(item.created_at).toLocaleString("ru-RU")}`;
      card.append(heading, counters, content);
      if (item.status === "failed") {
        const error = document.createElement("span");
        error.textContent = "Рассылка остановлена из-за системной ошибки";
        card.append(error);
      }
      return card;
    }));
  }

  async function loadAdvertisementAdmin() {
    const advertisement = await api.request("/admin/advertisement");
    state.advertisement = advertisement;
    const form = elements.advertisementForm;
    form.elements.link_url.value = advertisement?.link_url || "";
    form.elements.is_active.checked = advertisement?.is_active ?? true;
    renderAdvertisementAdmin(advertisement);
    renderAdvertisement();
  }

  function renderAdvertisementAdmin(advertisement) {
    if (!advertisement?.image_url) {
      elements.advertisementPreview.textContent = "Баннер пока не загружен";
      return;
    }
    const image = document.createElement("img"); image.src = absoluteMediaUrl(advertisement.image_url); image.alt = "Предпросмотр рекламы";
    elements.advertisementPreview.replaceChildren(image);
  }

  async function submitAdvertisement(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const button = formElement.querySelector("button[type=submit]");
    if (button.disabled) return;
    button.disabled = true;
    try {
      let imageUrl = state.advertisement?.image_url || null;
      const image = data.get("image");
      if (image?.size) imageUrl = (await api.upload(image, "/admin/advertisement/upload")).url;
      if (!imageUrl) throw new Error("Загрузите рекламное изображение");
      state.advertisement = await api.request("/admin/advertisement", {
        method: "PUT",
        body: JSON.stringify({ image_url: imageUrl, link_url: data.get("link_url") || null, is_active: data.get("is_active") === "on" }),
      });
      formElement.elements.image.value = "";
      renderAdvertisementAdmin(state.advertisement);
      renderAdvertisement();
      notify("Реклама сохранена");
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  }

  async function deleteAdvertisement() {
    if (!(await confirmAction("Удалить рекламный баннер?"))) return;
    try {
      await api.request("/admin/advertisement", { method: "DELETE" });
      state.advertisement = null;
      elements.advertisementForm.reset();
      renderAdvertisementAdmin(null);
      renderAdvertisement();
      notify("Реклама удалена");
    } catch (error) { notify(error.message); }
  }

  async function loadAdminWithdrawals({ withdrawalId = null, offset = 0 } = {}) {
    let filters = document.getElementById("withdrawalFilters");
    if (!filters) {
      filters = document.createElement("form"); filters.id = "withdrawalFilters"; filters.className = "admin-search";
      const search = document.createElement("input"); search.name = "q"; search.placeholder = "Номер заявки: #000057"; search.setAttribute("aria-label", "Номер заявки");
      const status = document.createElement("select"); status.name = "status"; status.setAttribute("aria-label", "Статус заявки");
      [["", "Все статусы"], ["pending", "Новые"], ["approved", "В обработке"], ["paid", "Выплачены"], ["rejected", "Отклонены"], ["cancelled", "Отменены"]].forEach(([value, label]) => { const option = document.createElement("option"); option.value = value; option.textContent = label; status.append(option); });
      const priority = document.createElement("select"); priority.name = "vip_priority"; priority.setAttribute("aria-label", "Приоритет заявки");
      [["", "Все пользователи"], ["true", "👑 Только VIP"], ["false", "Обычные"]].forEach(([value, label]) => { const option = document.createElement("option"); option.value = value; option.textContent = label; priority.append(option); });
      const submit = document.createElement("button"); submit.textContent = "Найти / обновить"; submit.type = "submit";
      filters.append(search, status, priority, submit); elements.adminWithdrawals.before(filters);
      filters.addEventListener("submit", event => { event.preventDefault(); void loadAdminWithdrawals(); });
    }
    const params = new URLSearchParams({ limit: "50", offset: String(offset) });
    if (withdrawalId) params.set("withdrawal_id", withdrawalId);
    else { const data = new FormData(filters); if (data.get("q")) params.set("q", data.get("q")); if (data.get("status")) params.set("status", data.get("status")); if (data.get("vip_priority")) params.set("vip_priority", data.get("vip_priority")); }
    elements.adminWithdrawals.textContent = "Загрузка заявок…";
    try {
      const items = await api.request(`/admin/withdrawals?${params}`); renderAdminWithdrawals(items);
      const pages = document.createElement("div"); pages.className = "admin-withdrawal__actions";
      if (offset > 0) { const previous = document.createElement("button"); previous.textContent = "Назад"; previous.onclick = () => loadAdminWithdrawals({ offset: Math.max(0, offset - 50) }); pages.append(previous); }
      if (items.length === 50 && !withdrawalId) { const next = document.createElement("button"); next.textContent = "Далее"; next.onclick = () => loadAdminWithdrawals({ offset: offset + 50 }); pages.append(next); }
      elements.adminWithdrawals.append(pages);
    } catch (error) { elements.adminWithdrawals.textContent = `Не удалось загрузить: ${error.message}. Нажмите «Найти / обновить».`; }
  }

  async function openWithdrawalSupport(id, adminMode) {
    try {
      const ticket = await api.request(`/withdrawals/${id}/support`, { method: "POST" });
      if (adminMode) { await openAdminPanel(); switchAdminTab("support"); elements.adminSupportTickets.replaceChildren(createSupportTicketCard(ticket, true)); }
      else { await openSupport(); state.supportTickets = [ticket]; renderSupportTickets(); }
    } catch (error) { notify(error.message); }
  }

  async function loadAdminUsers(q = state.adminUserQuery || "") {
    if (q !== (state.adminUserQuery || "")) window.AutoFlowAdmin.reset("users");
    state.adminUserQuery = q;
    const users = await window.AutoFlowAdmin.page(api, "users", { q });
    if (!users) return;
    elements.adminUsers.replaceChildren(...users.map((item) => {
      const card = document.createElement("div"); card.className = "admin-record";
      const title = document.createElement("strong"); title.textContent = `${item.user.first_name}${item.user.username ? ` · @${item.user.username}` : ""}`;
      const meta = document.createElement("small"); meta.textContent = `Telegram ID ${item.user.telegram_id} · ${item.listings_count} объявл. · ${item.deals_count} сделок`;
      const balance = document.createElement("span"); balance.textContent = `Баланс ${formatNumber(item.wallet.available_balance)} AF`;
      const actions = document.createElement("div"); actions.className = "admin-record__actions";
      const history = document.createElement("button"); history.dataset.financialHistory = item.user.id; history.textContent = "История";
      const block = document.createElement("button"); block.dataset.adminUserAction = item.user.is_blocked ? "unblock" : "block"; block.dataset.userId = item.user.id; block.textContent = item.user.is_blocked ? "Разблокировать" : "Заблокировать"; actions.append(history, block);
      card.append(title, meta, balance, actions); return card;
    }));
    window.AutoFlowAdmin.pager(elements.adminUsers, "users", users.length, () => loadAdminUsers(q));
    const input = document.querySelector("#adminUserSearch input");
    if (!input.dataset.debounced) {
      input.dataset.debounced = "true"; let timer;
      input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => loadAdminUsers(input.value.trim()).catch(error => notify(error.message)), 350); });
    }
  }

  async function searchAdminUsers(event) { event.preventDefault(); try { await loadAdminUsers(new FormData(event.currentTarget).get("q").trim()); } catch (error) { notify(error.message); } }

  async function findAdminBalanceUser(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const username = String(new FormData(form).get("username") || "").trim().replace(/^@+/, "");
    state.adminBalanceUser = null;
    elements.adminBalanceUserCard.hidden = true;
    document.getElementById("balanceAdjustmentForm").hidden = true;
    elements.adminBalanceResult.replaceChildren();
    if (!username) return setAdminBalanceLookupMessage("Введите username");
    setAdminBalanceLookupMessage("Ищем пользователя…");
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const users = await api.request(`/admin/users?q=${encodeURIComponent(username)}`);
      const found = users.find((item) => String(item.user.username || "").toLowerCase() === username.toLowerCase());
      if (!found) return setAdminBalanceLookupMessage("Пользователь не найден", true);
      state.adminBalanceUser = found;
      setAdminBalanceLookupMessage("");
      renderAdminBalanceUser(found);
    } catch (_error) {
      setAdminBalanceLookupMessage("Не удалось найти пользователя. Попробуйте снова.", true);
    } finally { button.disabled = false; }
  }

  function setAdminBalanceLookupMessage(message, isError = false) {
    elements.adminBalanceLookupMessage.textContent = message;
    elements.adminBalanceLookupMessage.classList.toggle("is-error", isError);
  }

  function renderAdminBalanceUser(item) {
    const user = item.user;
    const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || "Без имени";
    const rows = [
      ["Имя", name],
      ["Username", user.username ? `@${user.username}` : "Не указан"],
      ["Telegram ID", String(user.telegram_id)],
      ["Текущий баланс", `${formatNumber(item.wallet.available_balance)} AF Coins`],
    ].map(([label, value]) => {
      const row = document.createElement("p");
      const title = document.createElement("span"); title.textContent = `${label}:`;
      const data = document.createElement("strong"); data.textContent = value;
      row.append(title, data); return row;
    });
    elements.adminBalanceUserCard.replaceChildren(...rows);
    elements.adminBalanceUserCard.hidden = false;
    document.getElementById("balanceAdjustmentForm").hidden = false;
  }

  function setAdminBalanceDirection(direction) {
    if (!["credit", "debit"].includes(direction)) return;
    state.adminBalanceDirection = direction;
    document.querySelectorAll("[data-balance-direction]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.balanceDirection === direction);
      button.setAttribute("aria-pressed", String(button.dataset.balanceDirection === direction));
    });
  }

  async function adminUserAction(button) {
    if (!(await confirmAction(`${button.textContent} пользователя?`))) return;
    try { await api.request(`/admin/users/${button.dataset.userId}/${button.dataset.adminUserAction}`, { method: "POST" }); await loadAdminUsers(); notify("Статус пользователя обновлён"); }
    catch (error) { notify(error.message); }
  }

  async function loadAdminListings() {
    const filters = window.AutoFlowAdmin.filters(elements.adminListings, "listings", [
      ["game", "Игра", [["", "Все игры"], ["car_parking_1", "Car Parking 1"], ["car_parking_2", "Car Parking 2"]]],
      ["status", "Статус", [["", "Все, кроме удалённых"], ["active", "Активные"], ["paused", "Скрытые"], ["reserved", "В сделке"], ["sold", "Проданные"], ["deleted", "Удалённые"]]],
    ], loadAdminListings);
    const listings = await window.AutoFlowAdmin.page(api, "listings", filters);
    if (!listings) return;
    elements.adminListings.replaceChildren(...listings.map((listing) => {
      const card = document.createElement("div"); card.className = "admin-record";
      const title = document.createElement("strong"); title.textContent = `${listingTitle(listing)} · ${listing.listing_type}`;
      const meta = document.createElement("small"); meta.textContent = `${statusLabel(listing.status)} · ${formatNumber(listing.price_af_coins)} AF Coins`;
      const actions = document.createElement("div"); actions.className = "admin-record__actions";
      const promotion = document.createElement("button"); promotion.dataset.adminListingAction = "promote"; promotion.dataset.listingId = listing.id; promotion.textContent = listing.pinned ? "Закреплено" : "Закрепить"; promotion.disabled = listing.pinned;
      const publication = document.createElement("button"); publication.dataset.adminListingAction = listing.status === "paused" ? "publish" : "unpublish"; publication.dataset.listingId = listing.id; publication.textContent = listing.status === "paused" ? "Опубликовать" : "Снять";
      const remove = document.createElement("button"); remove.dataset.adminListingAction = "delete"; remove.dataset.listingId = listing.id; remove.textContent = "Удалить"; actions.append(promotion, publication, remove); card.append(title, meta, actions); return card;
    }));
    window.AutoFlowAdmin.pager(elements.adminListings, "listings", listings.length, loadAdminListings);
    let journal = document.getElementById("adminVipJournal");
    if (!journal) { journal = document.createElement("details"); journal.id = "adminVipJournal"; elements.adminListings.after(journal); }
    const title = document.createElement("summary"); title.textContent = "История оплаты VIP";
    const body = document.createElement("div"); journal.replaceChildren(title, body);
    let offset = 0;
    const load = async () => {
      body.textContent = "Загружаем операции…";
      try {
        const result = await api.request(`/admin/vip/orders?limit=25&offset=${offset}`);
        const labels = { awaiting_payment: "Ожидает оплаты", paid: "Оплачено · активация", completed: "Активировано", cancelled: "Отменено · резерв освобождён", restored: "Средства восстановлены в AF" };
        body.replaceChildren(...result.items.map(item => {
          const card = document.createElement("div"); card.className = "training-sales__card";
          for (const text of [`Операция №${item.number}`, `Пользователь: ${item.user_id}`, `Объявление: ${item.listing_id || "Сохранённый черновик"}`, `Стоимость: ${formatNumber(item.cost_af)} AF · с баланса: ${formatNumber(item.balance_af)} AF · Stars: ${item.stars}`, `${labels[item.status]} · ${formatDate(item.created_at)}`, `Срок: ${item.duration_hours} ч. · до: ${item.pinned_until ? formatDate(item.pinned_until) : "—"}`, `Telegram payment ID: ${item.telegram_payment_charge_id || "—"}`, item.last_error || ""]) { const p = document.createElement("p"); p.textContent = text; card.append(p); }
          return card;
        }));
        if (!result.items.length) body.textContent = "Новых операций VIP пока нет. Старые списания сохранены в истории кошельков.";
        for (const [label, step, disabled] of [["Назад", -25, offset === 0], ["Далее", 25, !result.has_more]]) { const button = document.createElement("button"); button.textContent = label; button.disabled = disabled; button.onclick = () => { offset += step; void load(); }; body.append(button); }
      } catch (error) { body.textContent = error.message; const retry = document.createElement("button"); retry.textContent = "Повторить"; retry.onclick = load; body.append(retry); }
    };
    journal.ontoggle = () => { if (journal.open) void load(); };
  }

  async function adminListingAction(button) {
    const action = button.dataset.adminListingAction; if ((action === "delete" || action === "unpublish") && !(await confirmAction(`${button.textContent} объявление?`))) return;
    try { if (action === "delete") await api.request(`/admin/listings/${button.dataset.listingId}`, { method: "DELETE" }); else await api.request(`/admin/listings/${button.dataset.listingId}/${action}`, { method: "POST" }); await loadAdminListings(); await refreshMarketplace(); notify("Объявление обновлено"); }
    catch (error) { notify(error.message); }
  }

  async function loadAdminDeals() {
    const filters = window.AutoFlowAdmin.filters(elements.adminDeals, "deals", [
      ["status", "Статус заказа", [["", "Все статусы"], ...["pending_payment", "paid", "seller_contacted", "transfer_in_progress", "completed", "cancelled", "disputed"].map(value => [value, dealStatusLabel(value)])]],
    ], loadAdminDeals);
    const deals = await window.AutoFlowAdmin.page(api, "deals", filters);
    if (!deals) return;
    elements.adminDeals.replaceChildren(...deals.map((deal) => {
      const card = document.createElement("div"); card.className = "admin-record";
      const title = document.createElement("strong"); title.textContent = `Сделка ${deal.id.slice(0, 8)} · ${dealStatusLabel(deal.status)}`;
      const meta = document.createElement("small"); meta.textContent = `${formatNumber(deal.price_af_coins)} AF Coins · ${formatDate(deal.created_at)}`; card.append(title, meta);
      const open = document.createElement("button"); open.type = "button"; open.dataset.adminDealOpen = deal.id; open.textContent = deal.needs_admin_review_at ? "⚠️ Требует проверки — открыть" : "Управление сделкой"; card.append(open);
      if (deal.status === "disputed") { const note = document.createElement("small"); note.textContent = "Финансовое решение доступно в связанном обращении поддержки"; card.append(note); }
      return card;
    }));
    window.AutoFlowAdmin.pager(elements.adminDeals, "deals", deals.length, loadAdminDeals);
  }

  async function openAdminSupportCase(id) {
    try {
      const ticket = await api.request(`/admin/support/tickets/${id}`);
      switchAdminTab("support");
      elements.adminSupportTickets.replaceChildren(createSupportTicketCard(ticket, true));
    } catch(error){notify(error.message);}
  }

  async function openAdminDealControl(id, quiet = false) {
    if (state.me?.user.role !== "admin") return;
    const draft = state.adminDealControl?.deal.id === id ? document.getElementById("adminDealMessage")?.value || "" : "";
    try {
      const data = await api.request(`/admin/deals/${id}/control`);
      state.adminDealControl = data;
      switchAdminTab("deals");
      let panel = document.getElementById("adminDealControl");
      if (!panel) { panel = document.createElement("section"); panel.id = "adminDealControl"; panel.className = "admin-record deal-control-panel"; elements.adminDeals.prepend(panel); }
      const name = user => [user.first_name, user.last_name].filter(Boolean).join(" ") || `ID ${user.telegram_id}`;
      const title = document.createElement("h2"); title.textContent = data.product;
      const details = document.createElement("p"); details.textContent = [`Сделка: ${data.deal.id}`, `Статус: ${dealStatusLabel(data.deal.status)}`, `Покупатель: ${name(data.buyer)} · ID ${data.buyer.telegram_id}`, `Продавец: ${name(data.seller)} · ID ${data.seller.telegram_id}`, `Цена: ${formatNumber(data.deal.price_af_coins)} AF`, `Зарезервировано: ${formatNumber(data.reserved_af_coins)} AF`, `Создана: ${formatDate(data.deal.created_at)}`, `Передача: ${data.deal.transfer_started_at ? formatDate(data.deal.transfer_started_at) : "Не отмечена"}`, `Последнее действие покупателя: ${formatDate(data.last_buyer_action_at)}`, `Последнее действие продавца: ${formatDate(data.last_seller_action_at)}`].join("\n");
      const reasonLabel = document.createElement("label"); reasonLabel.textContent = "Причина / внутренний комментарий";
      const reason = document.createElement("textarea"); reason.id = "adminDealReason"; reason.rows = 3; reason.maxLength = 2000; reasonLabel.append(reason);
      const actions = document.createElement("div"); actions.className = "admin-record__actions";
      const labels = {complete:"Завершить и выплатить продавцу",refund:"Отменить и вернуть покупателю",review:"Передать на проверку поддержки",resume:"Возобновить незавершённую сделку",comment:"Добавить внутренний комментарий"};
      for (const action of data.actions) { const button = document.createElement("button"); button.type = "button"; button.dataset.adminDealAction = action; button.textContent = labels[action]; actions.append(button); }
      const timeline = document.createElement("div"); timeline.className = "deal-timeline";
      for (const [heading, rows] of [["История статусов",data.events.map(e => `${formatDate(e.at)} — ${e.type}${e.from_status ? `: ${dealStatusLabel(e.from_status)} → ${dealStatusLabel(e.to_status)}` : ""}${e.details?.reason ? ` · ${e.details.reason}` : ""}`)], ["Финансовые операции",data.transactions.map(t => `${formatDate(t.created_at)} — ${t.description}: ${formatNumber(t.amount)} AF · ${t.user_id}`)], ["Чат сделки (последние 200 сообщений)",data.messages.map(m => `${formatDate(m.created_at)} — ${m.sender_id === data.buyer.id ? "Покупатель" : m.sender_id === data.seller.id ? "Продавец" : "Администратор"}: ${m.body}`)]]) {
        const header=document.createElement("h3"); header.textContent=heading; timeline.append(header);
        for (const row of rows) {const item=document.createElement("p"); item.textContent=row; timeline.append(item);}
        if (!rows.length) {const empty=document.createElement("p");empty.textContent="Записей пока нет";timeline.append(empty);}
      }
      const tickets=document.createElement("div"); const ticketsTitle=document.createElement("h3");ticketsTitle.textContent="Связанные обращения";tickets.append(ticketsTitle);
      for(const ticket of data.tickets){const button=document.createElement("button");button.type="button";button.textContent=`${ticket.id.slice(0,8)} · ${supportStatusLabel(ticket.status)}`;button.addEventListener("click",()=>openAdminSupportCase(ticket.id));tickets.append(button);}
      panel.replaceChildren(title,details,reasonLabel,actions,tickets,timeline);
      const refresh = document.createElement("button"); refresh.type = "button"; refresh.textContent = "Обновить переписку";
      refresh.addEventListener("click", () => openAdminDealControl(id)); panel.append(refresh);
      if (["paid", "seller_contacted", "transfer_in_progress", "disputed"].includes(data.deal.status)) {
        const form = document.createElement("form"); form.className = "admin-deal-message";
        const label = document.createElement("label"); label.htmlFor = "adminDealMessage"; label.textContent = "Сообщение покупателю и продавцу";
        const input = document.createElement("textarea"); input.id = "adminDealMessage"; input.rows = 3; input.maxLength = 4000; input.required = true; input.value = draft;
        const send = document.createElement("button"); send.type = "submit"; send.textContent = "Отправить участникам";
        form.append(label, input, send);
        form.addEventListener("submit", async event => {
          event.preventDefault(); if (send.disabled || !input.value.trim()) return;
          const body = input.value.trim(); const signature = JSON.stringify({id, body});
          if (state.adminDealMessageRequest?.signature !== signature) state.adminDealMessageRequest = {signature, id:createRequestId()};
          send.disabled = true;
          try {
            await api.request(`/admin/deals/${id}/messages`, {method:"POST", body:JSON.stringify({body, client_message_id:state.adminDealMessageRequest.id})});
            input.value = ""; state.adminDealMessageRequest = null;
            await openAdminDealControl(id); notify("Сообщение сохранено. Уведомления участникам поставлены в очередь.");
          } catch (error) { notify(error.message); }
          finally { send.disabled = false; }
        });
        panel.append(form);
      }
      panel.scrollIntoView({block:"start"});
      return true;
    } catch(error){reportClientError("admin_deal_control",error);if(!quiet)notify("Не удалось открыть управление сделкой. Проверьте доступ и повторите.");return false;}
  }

  async function sendAdminDecision(path, command, dealId) {
    try {
      const result = await api.request(path, {method: "POST", body: JSON.stringify(command)});
      const target = command.action || command.outcome;
      const expected = path.includes("/support/") ? "resolved" : target === "complete" ? "completed" : target === "refund" ? "cancelled" : null;
      if (!result?.id || (expected && result.status !== expected)) throw Object.assign(new Error("Некорректный ответ сервера"), {errorType: "invalid_json"});
      return result;
    } catch (error) {
      if (!["timeout", "network", "aborted", "invalid_json"].includes(error.errorType) && ![500, 502, 503, 504].includes(Number(error.status))) throw error;
      notify("Проверяем результат операции на сервере. Не повторяйте финансовое действие.");
      try {
        const current = await api.request(`/admin/deals/${dealId}/control`);
        const event = current.events?.find(item => item.request_id === command.request_id
          && item.actor_id === state.me.user.id && item.type === `admin_${command.action || command.outcome}`
          && item.details?.reason === command.reason);
        if (event) return current.deal; // Event and ledger share the same DB transaction.
      } catch (readError) { reportClientError("admin_decision_reconciliation", readError); }
      error.message = "Результат решения пока не подтверждён. Откройте сделку заново и проверьте статус и историю; не выполняйте другую выплату.";
      throw error; // Keep request_id for a safe explicit retry, never invent success.
    }
  }

  async function showAdminDecisionResult(action, reload) {
    const success = action === "complete" ? "✅ Сделка успешно завершена. Средства начислены продавцу."
      : action === "refund" ? "✅ Сделка отменена. Средства возвращены покупателю." : "Решение сохранено сервером.";
    try {
      if (await reload() === false) throw new Error("refresh_failed");
      notify(success);
    } catch (error) {
      reportClientError("admin_refresh_after_commit", error);
      notify(`${success} Данные не удалось обновить. Попробуйте открыть раздел заново.`);
    }
  }

  async function executeAdminDealControl(button) {
    if (button.disabled || state.dealActionPending) return;
    const data=state.adminDealControl; if(!data)return;
    const action=button.dataset.adminDealAction;
    const reason=document.getElementById("adminDealReason").value.trim();
    if(reason.length<5)return notify("Укажите причину: минимум 5 символов");
    state.dealActionPending=true; button.disabled=true;
    const signature=JSON.stringify({id:data.deal.id,action,reason});
    if(state.adminDealRequest?.signature!==signature)state.adminDealRequest={signature,id:createRequestId()};
    let settled=false;
    try{
      const financial=action==="complete"||action==="refund";
      const recipient=action==="complete"?data.seller:data.buyer;
      const amount=action==="complete"?data.seller_payout:data.reserved_af_coins;
      const message=financial?`Сделка ${data.deal.id}\nКому: ${recipient.first_name} (Telegram ID ${recipient.telegram_id})\nСумма: ${formatNumber(amount)} AF\nНовый статус: ${action==="complete"?"Завершена":"Отменена с возвратом"}\nПричина: ${reason}`:`${button.textContent}?\nСделка ${data.deal.id}\n${reason}`;
      if(!(await confirmCriticalAction(message,financial?"Подтвердить финансовое решение":"Подтвердить")))return;
      const decision=await sendAdminDecision(`/admin/deals/${data.deal.id}/control`,{action,reason,request_id:state.adminDealRequest.id},data.deal.id);
      state.adminDealRequest=null;
      settled=financial;
      await showAdminDecisionResult(action, async () => {
        if(settled){
          state.adminDealControl.deal=decision;
          for(const control of document.querySelectorAll("#adminDealControl [data-admin-deal-action]")){
            if(control.dataset.adminDealAction!=="comment")control.disabled=true;
          }
        }
        return await openAdminDealControl(data.deal.id, true);
      });
    }catch(error){notify(`${error.message}${error.autoflowErrorId ? ` Код: ${error.autoflowErrorId}` : ""}`);}
    finally{button.disabled=settled;state.dealActionPending=false;}
  }

  async function loadAdminTraining(filter = "all") {
    if (state.me?.user.role !== "admin") return;
    state.adminTrainingFilter = filter;
    if (window.AutoFlowTrainingSales) {
      state.trainingSales ||= window.AutoFlowTrainingSales.mount(api, document.querySelector('[data-admin-panel="training"]'));
      void state.trainingSales.load();
    }
    const [productsResult, statsResult, ordersResult] = await Promise.allSettled([
      api.request(`/admin/training/management?filter=${encodeURIComponent(filter)}`),
      api.request("/admin/training/stats"),
      api.request("/admin/training/purchases?product_type=personal"),
    ]);
    if (productsResult.status === "fulfilled") state.adminTraining = productsResult.value;
    else reportClientError("admin_training_products", productsResult.reason);
    if (statsResult.status === "fulfilled") state.adminTrainingStats = statsResult.value;
    else reportClientError("admin_training_stats", statsResult.reason);
    if (ordersResult.status === "fulfilled") state.adminTrainingOrders = ordersResult.value;
    else { state.adminTrainingOrders = []; reportClientError("admin_training_orders", ordersResult.reason); }
    document.querySelectorAll("[data-training-filter]").forEach((button) => button.classList.toggle("is-active", button.dataset.trainingFilter === filter));
    renderAdminTraining();
  }

  function renderAdminTraining() {
    const stats = state.adminTrainingStats;
    if (stats) {
      const values = [["Продажи", stats.total_sales], ["Выручка", `${formatNumber(stats.total_revenue_af_coins)} AF`], ["Персональные", stats.personal_sales], ["Автовыдача", stats.automatic_sales]];
      elements.adminTrainingStats.replaceChildren(...values.map(([label, value]) => { const node = document.createElement("div"); const strong = document.createElement("strong"); strong.textContent = value; const span = document.createElement("span"); span.textContent = label; node.append(strong, span); return node; }));
    }
    renderAdminTrainingOrders();
    if (!state.adminTraining.length) { const empty = document.createElement("div"); empty.className = "history-empty"; empty.textContent = "В этой категории обучений нет"; elements.adminTrainingProducts.replaceChildren(empty); return; }
    elements.adminTrainingProducts.replaceChildren(...state.adminTraining.map((product) => {
      const card = document.createElement("article"); card.className = "training-admin-card";
      const image = document.createElement("img"); image.src = absoluteMediaUrl(product.cover_url); image.alt = "";
      const copy = document.createElement("div"); const title = document.createElement("strong"); title.textContent = product.title;
      const meta = document.createElement("small"); meta.textContent = `${trainingTypeLabel(product.product_type)} · ${product.published_at ? `опубликовано ${formatDate(product.published_at)}` : `создано ${formatDate(product.created_at)}`}`;
      const facts = document.createElement("span"); facts.textContent = `${formatNumber(product.price_af_coins)} AF · просмотров ${Number(product.views_count || 0)} · покупок ${product.purchase_count} · доход ${formatNumber(product.revenue_af_coins)} AF`;
      const flags = document.createElement("em"); flags.textContent = [product.published && !product.archived ? "Опубликовано" : "Скрыто", product.pinned ? "Закреплено" : null].filter(Boolean).join(" · "); copy.append(title, meta, facts, flags);
      const actions = document.createElement("div"); actions.className = "admin-record__actions";
      const definitions = [
        ["edit", "Редактировать"], [product.published && !product.archived ? "hide" : "publish", product.published && !product.archived ? "Скрыть" : "Опубликовать"],
        [product.pinned ? "unpin" : "pin", product.pinned ? "Снять закрепление" : "Закрепить"], ["share", "Скопировать ссылку"], ["buyers", "Покупатели"], ["delete", "Удалить"],
      ];
      if (product.product_type === "automatic") definitions.push(["materials", "Материалы"]);
      definitions.forEach(([action, label]) => { const button = document.createElement("button"); button.type = "button"; button.dataset.trainingAdminAction = action; button.dataset.productId = product.id; button.textContent = label; actions.append(button); });
      card.append(image, copy, actions); return card;
    }));
  }

  function renderAdminTrainingOrders() {
    const filters = document.getElementById("adminTrainingFilters");
    if (!filters) return;
    let section = document.getElementById("adminTrainingOrdersSection");
    if (!section) {
      section = document.createElement("section"); section.id = "adminTrainingOrdersSection"; section.className = "training-orders";
      const heading = document.createElement("div"); heading.className = "training-orders-heading";
      const title = document.createElement("h3"); title.textContent = "Заказы персонального обучения";
      const note = document.createElement("span"); note.textContent = "Сохраняются в PostgreSQL";
      const list = document.createElement("div"); list.id = "adminTrainingOrders";
      const orderFilters = document.createElement("div"); orderFilters.className = "training-order-filters";
      [["new", "Ожидают"], ["in_progress", "В процессе"], ["completed", "Завершённые"]].forEach(([value, label]) => {
        const button = document.createElement("button"); button.type = "button"; button.dataset.trainingOrderFilter = value; button.textContent = label; orderFilters.append(button);
      });
      heading.append(title, note); section.append(heading, orderFilters, list); filters.before(section);
    }
    const list = document.getElementById("adminTrainingOrders");
    document.querySelectorAll("[data-training-order-filter]").forEach((button) => button.classList.toggle("is-active", button.dataset.trainingOrderFilter === state.adminTrainingOrderFilter));
    const orders = state.adminTrainingOrders.filter((purchase) => state.adminTrainingOrderFilter === "new" ? purchase.status === "awaiting_start" : purchase.status === state.adminTrainingOrderFilter);
    if (!orders.length) { const empty = document.createElement("div"); empty.className = "history-empty"; empty.textContent = "В этой категории заказов нет"; list.replaceChildren(empty); return; }
    list.replaceChildren(...orders.map((purchase) => {
      const card = createTrainingBuyerCard(purchase); card.dataset.trainingOrderId = purchase.id; return card;
    }));
  }

  async function runTrainingAdminAction(button) {
    const action = button.dataset.trainingAdminAction; const productId = button.dataset.productId;
    if (action === "edit") return openTrainingEditor(productId);
    if (action === "buyers") return openTrainingBuyers(productId);
    if (action === "materials") return openTrainingMaterials(productId);
    if (action === "share") return copyTrainingShareLink(productId, button);
    if (action === "delete") return deleteTrainingProduct(productId);
    button.disabled = true;
    try { await api.request(`/admin/training/${productId}/state/${action}`, { method: "POST" }); await loadAdminTraining(state.adminTrainingFilter); notify("Изменения сохранены"); }
    catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  }

  async function copyTrainingShareLink(productId, button) {
    button.disabled = true;
    try {
      const result = await api.request(`/admin/training/${productId}/share-link`);
      if (window.navigator.clipboard?.writeText) await window.navigator.clipboard.writeText(result.url);
      else {
        const fallback = document.createElement("textarea");
        fallback.value = result.url; fallback.setAttribute("readonly", ""); fallback.style.position = "fixed"; fallback.style.opacity = "0";
        document.body.append(fallback); fallback.select();
        if (!document.execCommand("copy")) throw new Error("Не удалось скопировать ссылку");
        fallback.remove();
      }
      notify("Ссылка на обучение скопирована");
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  }

  async function openTrainingBuyers(productId) {
    state.selectedAdminTrainingId = productId;
    state.adminTrainingPurchases = await api.request(`/admin/training/${productId}/purchases`);
    const product = state.adminTraining.find((item) => item.id === productId);
    document.getElementById("adminTrainingDetailTitle").textContent = `Покупатели · ${product?.title || "обучение"}`;
    document.getElementById("trainingMaterialForm").hidden = true;
    elements.adminTrainingMaterials.replaceChildren(); elements.adminTrainingDetail.hidden = false;
    if (!state.adminTrainingPurchases.length) { const empty = document.createElement("div"); empty.className = "history-empty"; empty.textContent = "Покупок пока нет"; elements.adminTrainingBuyers.replaceChildren(empty); return; }
    elements.adminTrainingBuyers.replaceChildren(...state.adminTrainingPurchases.map(createTrainingBuyerCard));
  }

  function createTrainingBuyerCard(purchase) {
    const card = document.createElement("article"); card.className = "training-buyer-card";
    const avatar = document.createElement("span"); avatar.className = "conversation-avatar"; avatar.textContent = (purchase.buyer.first_name || purchase.buyer.username || "A").slice(0, 1).toUpperCase();
    if (purchase.buyer.photo_url) { const image = document.createElement("img"); image.src = purchase.buyer.photo_url; image.alt = ""; avatar.replaceChildren(image); }
    const copy = document.createElement("div"); const name = document.createElement("strong"); name.textContent = purchase.buyer_display_name || [purchase.buyer.first_name, purchase.buyer.last_name].filter(Boolean).join(" ");
    const course = document.createElement("small"); course.textContent = purchase.title_snapshot;
    const usernameValue = purchase.buyer_username || purchase.buyer.username;
    const username = document.createElement("small"); username.textContent = `${usernameValue ? `@${usernameValue} · ` : "Username не указан · "}Telegram ID ${purchase.buyer_telegram_id || purchase.buyer.telegram_id}`;
    const meta = document.createElement("span"); meta.textContent = `Заказ #${purchase.id.slice(0, 8)} · ${formatDate(purchase.created_at)} · ${formatNumber(purchase.price_af_coins)} AF Coins · Статус: ${trainingAdminOrderStatusLabel(purchase.status)}`; copy.append(name, course, username, meta); card.append(avatar, copy);
    if (purchase.buyer_username) { const chat = document.createElement("button"); chat.type = "button"; chat.className = "training-order-secondary"; chat.dataset.trainingBuyerUsername = purchase.buyer_username; chat.textContent = "💬 Написать"; card.append(chat); }
    if (purchase.product_type === "personal") {
      const notification = document.createElement("small"); notification.className = `training-notification-status is-${purchase.admin_notification_status}`;
      notification.textContent = purchase.admin_notification_status === "sent" ? "Уведомление администратору отправлено" : purchase.admin_notification_status === "failed" ? `Уведомление не доставлено: ${purchase.admin_notification_error || "Telegram API error"}` : "Уведомление ожидает отправки";
      card.append(notification);
      if (["failed", "pending", "sending"].includes(purchase.admin_notification_status)) { const retry = document.createElement("button"); retry.type = "button"; retry.className = "training-order-secondary"; retry.dataset.trainingNotify = purchase.id; retry.textContent = "Повторить уведомление"; card.append(retry); }
    }
    if (purchase.product_type === "personal" && purchase.status !== "completed") { const action = document.createElement("button"); action.type = "button"; action.dataset.trainingPurchaseAction = purchase.status === "awaiting_start" ? "in_progress" : "completed"; action.dataset.purchaseId = purchase.id; action.textContent = purchase.status === "awaiting_start" ? "Начать обучение" : "✅ Завершить"; card.append(action); }
    if (purchase.product_type === "automatic" && purchase.delivery_status === "failed") { const retry = document.createElement("button"); retry.type = "button"; retry.dataset.trainingAdminRedeliver = purchase.id; retry.textContent = "Повторить автовыдачу"; card.append(retry); }
    return card;
  }

  async function updatePersonalTrainingStatus(button) {
    const currentPurchase = [...state.adminTrainingOrders, ...state.adminTrainingPurchases].find((item) => String(item.id) === String(button.dataset.purchaseId));
    const username = currentPurchase?.buyer_username || currentPurchase?.buyer?.username;
    const buyerLabel = username ? `@${username}` : currentPurchase?.buyer_display_name || `Telegram ID ${currentPurchase?.buyer_telegram_id || "не указан"}`;
    if (button.dataset.trainingPurchaseAction === "completed" && !(await confirmAction(`Завершить обучение для ${buyerLabel}?`))) return;
    button.disabled = true;
    try {
      const purchase = await api.request(`/admin/training/purchases/${button.dataset.purchaseId}/status`, { method: "PATCH", body: JSON.stringify({ status: button.dataset.trainingPurchaseAction }) });
      state.adminTrainingPurchases = state.adminTrainingPurchases.map((item) => item.id === purchase.id ? purchase : item);
      state.adminTrainingOrders = state.adminTrainingOrders.map((item) => item.id === purchase.id ? purchase : item);
      elements.adminTrainingBuyers.replaceChildren(...state.adminTrainingPurchases.map(createTrainingBuyerCard));
      await loadAdminTraining(state.adminTrainingFilter); notify("Статус обучения обновлён");
    } catch (error) { button.disabled = false; notify(error.message); }
  }

  async function retryPersonalTrainingNotification(button) {
    button.disabled = true;
    try {
      const purchase = await api.request(`/admin/training/purchases/${button.dataset.trainingNotify}/notify`, { method: "POST" });
      state.adminTrainingOrders = state.adminTrainingOrders.map((item) => item.id === purchase.id ? purchase : item);
      renderAdminTrainingOrders(); notify("Повторная отправка поставлена в очередь");
    } catch (error) { button.disabled = false; notify(error.message); }
  }

  async function adminRedeliverTraining(button) {
    button.disabled = true;
    try {
      await api.request(`/admin/training/purchases/${button.dataset.trainingAdminRedeliver}/redeliver`, { method: "POST" });
      notify("Повторная автовыдача запущена");
    } catch (error) { button.disabled = false; notify(error.message); }
  }

  async function openTrainingMaterials(productId) {
    state.selectedAdminTrainingId = productId;
    state.adminTrainingMaterials = await api.request(`/admin/training/${productId}/materials`);
    const product = state.adminTraining.find((item) => item.id === productId);
    document.getElementById("adminTrainingDetailTitle").textContent = `Материалы · ${product?.title || "обучение"}`;
    elements.adminTrainingBuyers.replaceChildren(); elements.adminTrainingDetail.hidden = false;
    const form = document.getElementById("trainingMaterialForm"); form.hidden = false; form.reset(); form.elements.material_id.value = "";
    renderAdminTrainingMaterials();
  }

  function renderAdminTrainingMaterials() {
    if (!state.adminTrainingMaterials.length) { const empty = document.createElement("div"); empty.className = "history-empty"; empty.textContent = "Материалов пока нет"; elements.adminTrainingMaterials.replaceChildren(empty); return; }
    elements.adminTrainingMaterials.replaceChildren(...state.adminTrainingMaterials.map((material) => {
      const card = document.createElement("article"); card.className = "training-material-card";
      const copy = document.createElement("div"); const title = document.createElement("strong"); title.textContent = `${material.position + 1}. ${material.title}`;
      const meta = document.createElement("small"); meta.textContent = [trainingMaterialTypeLabel(material.material_type), material.mime_type, material.file_size ? formatFileSize(material.file_size) : null].filter(Boolean).join(" · "); copy.append(title, meta);
      const actions = document.createElement("div"); actions.className = "admin-record__actions";
      [["edit", "Заменить / изменить"], ["delete", "Удалить"]].forEach(([action, label]) => { const button = document.createElement("button"); button.type = "button"; button.dataset.trainingMaterialAction = action; button.dataset.materialId = material.id; button.textContent = label; actions.append(button); });
      card.append(copy, actions); return card;
    }));
  }

  function runTrainingMaterialAction(button) {
    const material = state.adminTrainingMaterials.find((item) => item.id === button.dataset.materialId);
    if (!material) return;
    if (button.dataset.trainingMaterialAction === "edit") {
      const form = document.getElementById("trainingMaterialForm"); form.elements.material_id.value = material.id; form.elements.title.value = material.title; form.elements.material_type.value = material.material_type; form.elements.position.value = material.position; form.elements.delivery_reference.value = material.delivery_reference; form.scrollIntoView({ behavior: "smooth", block: "start" }); return;
    }
    void deleteTrainingMaterial(material.id);
  }

  async function deleteTrainingMaterial(id) {
    if (!(await confirmAction("Удалить этот материал из выдачи? Уже купившие курс сохранят доступ к остальным материалам."))) return;
    try { await api.request(`/admin/training/materials/${id}`, { method: "DELETE" }); await openTrainingMaterials(state.selectedAdminTrainingId); notify("Материал удалён из выдачи"); }
    catch (error) { notify(error.message); }
  }

  async function saveTrainingMaterial(event) {
    event.preventDefault(); const formElement = event.currentTarget; const form = new FormData(formElement); const button = formElement.querySelector("button[type=submit]"); if (button.disabled) return; const defaultButtonText = button.textContent; button.disabled = true; button.textContent = "Сохраняем…";
    try {
      let materialType = form.get("material_type"); const file = form.get("file"); let upload = null;
      if (file?.size) {
        upload = await api.upload(file, "/admin/training/materials/upload?material_type=file", {
          kind: "training", prepareImage: false, maxBytes: 50 * 1024 * 1024, timeoutMs: 295000,
          onProgress: (percent) => { button.textContent = `Загрузка — ${percent}%`; },
        });
        materialType = upload.material_type || materialType;
        button.textContent = "Сохраняем материал…";
      }
      const reference = upload?.delivery_reference || String(form.get("delivery_reference") || "").trim();
      if (!reference) throw new Error("Добавьте текст, ссылку, file_id или выберите файл");
      const payload = { title: form.get("title"), material_type: materialType, delivery_reference: reference, mime_type: upload?.mime_type || null, file_size: upload?.file_size || null, metadata_json: upload?.metadata_json || {}, position: Number(form.get("position") || 0) };
      const id = form.get("material_id");
      await api.request(id ? `/admin/training/materials/${id}` : `/admin/training/${state.selectedAdminTrainingId}/materials`, { method: id ? "PATCH" : "POST", body: JSON.stringify(payload) });
      await openTrainingMaterials(state.selectedAdminTrainingId); notify("Материал сохранён");
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; button.textContent = defaultButtonText; }
  }

  function closeAdminTrainingDetail() { elements.adminTrainingDetail.hidden = true; state.selectedAdminTrainingId = null; }

  async function openTrainingOrderDeepLink() {
    const purchaseId = new URLSearchParams(window.location.search).get("training_order");
    if (!purchaseId || state.me?.user.role !== "admin") return;
    await openAdminPanel(); switchAdminTab("training");
    [...document.querySelectorAll("[data-training-order-id]")]
      .find((card) => card.dataset.trainingOrderId === purchaseId)
      ?.scrollIntoView({ block: "center" });
  }

  async function openSupportCaseDeepLink() {
    const ticketId = new URLSearchParams(window.location.search).get("support_case");
    if (!ticketId || !state.me) return;
    try {
      if (adminTabs().includes("support")) {
        await openAdminPanel(); switchAdminTab("support");
        const ticket = await api.request(`/admin/support/tickets/${ticketId}`);
        elements.adminSupportTickets.replaceChildren(createSupportTicketCard(ticket, true));
        if (new URLSearchParams(window.location.search).get("contact") === "1") await replySupportTicket(ticket.id, true);
      } else {
        const ticket = await api.request(`/support/tickets/${ticketId}`);
        await openSupport(); state.supportTickets = [ticket]; renderSupportTickets();
      }
    } catch (error) { notify(error.message); }
  }

  async function openDealSupportDeepLink() {
    const dealId = state.pendingSupportDealDeepLink;
    if (!dealId || !state.me) return;
    try {
      await api.request(`/deals/${encodeURIComponent(dealId)}/buyer-entry`);
      const conversation = await api.request(`/deals/${encodeURIComponent(dealId)}/conversation`, { method: "POST" });
      state.currentConversation = conversation;
      state.messages = [];
      openDealSupport(dealId);
      state.pendingSupportDealDeepLink = null;
    } catch (error) {
      notify(error.message);
    }
  }

  async function openDealDeepLink() {
    const dealId = state.pendingDealDeepLink;
    if (!dealId || state.openingDealDeepLink || !state.me) return;
    state.openingDealDeepLink = true;
    try {
      const endpoint = state.pendingDealBuyerEntry
        ? `/deals/${encodeURIComponent(dealId)}/buyer-entry`
        : `/deals/${encodeURIComponent(dealId)}`;
      const details = await api.request(endpoint);
      if (!details?.deal?.id) throw new Error("Сделка не найдена");
      const opened = await openDealConversation(details.deal.id);
      if (opened) {
        state.pendingDealDeepLink = null;
        state.pendingDealBuyerEntry = false;
      }
    } catch (error) {
      notify(error.message);
    } finally {
      state.openingDealDeepLink = false;
    }
  }

  async function openConversationDeepLink() {
    const conversationId = state.pendingConversationDeepLink;
    if (!conversationId || !state.me) return;
    try {
      await openConversation(encodeURIComponent(conversationId));
      state.pendingConversationDeepLink = null;
    } catch (error) {
      notify(error.message);
    }
  }

  async function openListingDeepLink() {
    const start = String(launchParams.get("startapp") || telegram?.initDataUnsafe?.start_param || "");
    const sharedId = /^listing_([0-9a-f-]{36})$/i.exec(start)?.[1];
    const listingId = state.pendingListingDeepLink || sharedId;
    if (!listingId || !state.me) return;
    if (state.openedListingDeepLink === listingId || state.openingListingDeepLink) return;
    state.openingListingDeepLink = true;
    try {
      if (await openListingDetails(encodeURIComponent(listingId))) {
        state.openedListingDeepLink = listingId;
        state.pendingListingDeepLink = null;
      }
    } finally { state.openingListingDeepLink = false; }
  }

  async function openVipRenewalDeepLink() {
    const renewalId = launchParams.get("vip_renewal");
    if (!renewalId || !state.me || state.vipRenewalOpened) return;
    state.vipRenewalOpened = true;
    // The UUID selects an offer, not authority: backend checks the signed owner.
    await openListingPromotionTopup(null, null, null, renewalId);
  }

  async function openInactiveSellerAdminDeepLink() {
    const sellerId = state.pendingAdminUnpublishSellerDeepLink || state.pendingAdminUserDeepLink;
    if (!sellerId || !state.me || state.openingAdminSellerDeepLink) return;
    state.openingAdminSellerDeepLink = true;
    try {
      if (state.me.user.role !== "admin") throw new Error("Требуется роль администратора");
      const details = await api.request(`/admin/users/${encodeURIComponent(sellerId)}`);
      await openAdminPanel();
      switchAdminTab("users");
      const telegramId = String(details.user.telegram_id);
      const searchInput = document.querySelector("#adminUserSearch input[name=q]");
      if (searchInput) searchInput.value = telegramId;
      await loadAdminUsers(telegramId);
      if (state.pendingAdminUnpublishSellerDeepLink) {
        const preview = await api.request(`/admin/users/${encodeURIComponent(sellerId)}/active-listings-count`);
        const count = Math.max(0, Number(preview.count || 0));
        if (!count) {
          notify("У пользователя нет активных объявлений");
        } else if (await confirmAction(`Снять с публикации ${count} объявлений пользователя?`)) {
          const result = await api.request(`/admin/users/${encodeURIComponent(sellerId)}/unpublish-active-listings`, { method: "POST" });
          await Promise.all([loadAdminUsers(telegramId), loadAdminListings(), refreshMarketplace()]);
          notify(`Снято с публикации: ${result.count}`);
        }
      }
      state.pendingAdminUserDeepLink = null;
      state.pendingAdminUnpublishSellerDeepLink = null;
    } catch (error) {
      notify(error.message || "Не удалось открыть пользователя");
    } finally {
      state.openingAdminSellerDeepLink = false;
    }
  }

  async function switchAdminTab(tab, load = false) {
    if (!adminTabs().includes(tab)) return;
    document.querySelectorAll("[data-admin-tab]").forEach((button) => button.classList.toggle("is-active", button.dataset.adminTab === tab));
    document.querySelectorAll("[data-admin-panel]").forEach((panel) => { panel.hidden = panel.dataset.adminPanel !== tab; });
    if (!load) return;
    const loaders = {
      overview: () => window.AutoFlowAdmin.overview(api), audit: () => window.AutoFlowAdmin.audit(api), analytics: () => window.AutoFlowAdmin.analytics(api), finance: () => window.AutoFlowFinance.render(api),
      users: () => Promise.all([loadAdminUsers(), loadAdminPlatformSummary()]), listings: loadAdminListings,
      deals: loadAdminDeals, withdrawals: loadAdminWithdrawals, support: loadAdminSupport, feedback: loadAdminFeedback,
      advertisement: loadAdvertisementAdmin, training: () => loadAdminTraining(state.adminTrainingFilter), broadcasts: loadAdminBroadcasts,
      "seller-vip": () => getMorePages().loadAdmin(),
      "game-services": () => getGameServices().loadAdmin(),
    };
    const panel = document.querySelector(`[data-admin-panel="${tab}"]`);
    panel?.querySelector(".admin-load-error")?.remove(); panel?.setAttribute("aria-busy", "true");
    try { await loaders[tab]?.(); }
    catch (error) {
      const box = document.createElement("div"); box.className = "admin-load-error"; panel?.prepend(box);
      window.AutoFlowAdmin.errorState(box, error, () => switchAdminTab(tab, true));
    } finally { panel?.setAttribute("aria-busy", "false"); }
  }

 function renderAdminWithdrawals(withdrawals) {
  if (!withdrawals.length) {
    elements.adminWithdrawals.textContent = "Заявок пока нет";
    return;
  }

  elements.adminWithdrawals.replaceChildren(
    ...withdrawals.map((item) => {
      const card = document.createElement("div");
      card.className = "admin-withdrawal";
      card.classList.toggle("admin-withdrawal--vip", Boolean(item.vip_priority));
      card.dataset.withdrawalId = item.id; card.tabIndex = -1;

      const title = document.createElement("strong");
      title.textContent = `${item.vip_priority ? "👑 VIP — приоритетный вывод · " : ""}Вывод ${item.public_id} · ${withdrawalStatusLabel(item.status)}`;

      const user = document.createElement("span");
      const username = item.user_username
        ? `@${item.user_username}`
        : "username не указан";

      user.textContent = `${item.user_name || "Пользователь"} · ${username}`;
      const payout = document.createElement("strong"); payout.textContent = item.payout_stars == null ? "Историческая заявка: сумма Stars не сохранена" : `К отправке: ${item.payout_stars} ⭐`;
      const timing = document.createElement("small"); timing.textContent = `Создана: ${new Date(item.created_at).toISOString().replace("T", " ").slice(0, 19)} UTC · В течение 24 часов`;

      const details = document.createElement("small");
      details.textContent =
        `${item.payout_method} · ${item.details}`;
      if (item.payout_method === "manual_fragment") details.textContent = `Способ выплаты: Fragment (вручную). К выплате: ${item.payout_stars} Stars. Списание: ${formatNumber(item.amount)} AF. Комиссия: ${formatNumber(item.fee_af)} AF. ${item.details}`;
      else if (item.gift_plan) details.textContent = `Способ выплаты: Telegram-подарок. Отправить: ${item.gift_plan.map(gift => `${gift.quantity} × ${gift.star_count} Stars (ID ${gift.gift_id})`).join(" + ")}. Всего: ${item.payout_stars} Stars. Комиссия: ${formatNumber(item.fee_af)} AF. ${item.details}`;
      const technical = document.createElement("details"); const summary = document.createElement("summary"); summary.textContent = "Подробности и аудит";
      const ids = document.createElement("small"); ids.textContent = `Заявка: ${item.id} · Telegram ID: ${item.user_telegram_id} · Резерв: ${formatNumber(item.amount)} AF · Ссылка выплаты: ${item.payout_reference || "не указана"}`;
      technical.append(summary, details, ids);
      if (item.vip_snapshot?.plan_code) { const vip = document.createElement("small"); vip.textContent = `VIP при создании: ${item.vip_snapshot.plan_code} · действовал до ${item.vip_snapshot.expires_at} · приоритет сохранён`; technical.append(vip); }
      if (item.status === "approved") { const label = document.createElement("label"); label.textContent = item.payout_method === "manual_fragment" ? "Подтверждение выплаты Fragment (обязательно)" : "Ссылка/номер отправки (необязательно)"; const reference = document.createElement("input"); reference.name = "payout_reference"; reference.maxLength = 200; reference.required = item.payout_method === "manual_fragment"; label.append(reference); technical.append(label); }

      const actions = document.createElement("div");
      actions.className = "admin-withdrawal__actions";

      if (item.status === "pending") {
        actions.append(
          adminActionButton(item.id, "approve", "Одобрить"),
          adminActionButton(item.id, "reject", "Отклонить")
        );
      }

      if (item.status === "approved") {
        const done = adminActionButton(item.id, "paid", "Подарки отправлены");
        done.disabled = Boolean(item.gift_deliveries?.length && item.gift_remaining_stars);
        actions.append(done);
        if (!item.gift_deliveries?.length) actions.append(adminActionButton(item.id, "reject", "Отклонить"));
        if (item.gift_plan?.length) {
          const progress = document.createElement("p"); progress.textContent = `Отправлено подарков стоимостью ${item.gift_delivered_stars || 0} Stars; осталось ${item.gift_remaining_stars ?? item.payout_stars} Stars. AF в резерве до завершения всей заявки.`;
          technical.append(progress);
          if (!item.gift_deliveries?.length) {
            const reconcile = document.createElement("small");
            reconcile.textContent = "Если подарки отправлялись раньше, сначала запишите их здесь. До сверки ручных отправок не отклоняйте заявку.";
            technical.append(reconcile);
          }
          for (const gift of item.gift_plan) {
            const sent = (item.gift_deliveries || []).filter(row => row.gift_id === gift.gift_id).reduce((sum, row) => sum + row.quantity, 0);
            const left = gift.quantity - sent;
            if (!left) continue;
            const form = document.createElement("form"); form.className = "gift-delivery-form";
            const quantityLabel = document.createElement("label"); quantityLabel.textContent = `Подарок ${gift.star_count} Stars · осталось ${left}`;
            const quantity = document.createElement("input"); quantity.type = "number"; quantity.min = "1"; quantity.max = String(left); quantity.value = "1"; quantity.required = true;
            quantityLabel.append(quantity);
            const proofLabel = document.createElement("label"); proofLabel.textContent = "Подтверждение отправки (ссылка или уникальная пометка)";
            const proof = document.createElement("input"); proof.required = true; proof.minLength = 3; proof.maxLength = 200; proofLabel.append(proof);
            const save = document.createElement("button"); save.type = "submit"; save.textContent = "Записать отправленные подарки";
            let command = null;
            form.onsubmit = async event => {
              event.preventDefault(); if (save.disabled) return; save.disabled = true;
              try {
                if (!command) {
                  if (!(await confirmCriticalAction(`Уже отправили ${quantity.value} подарков по ${gift.star_count} Stars нужному пользователю? Эта кнопка только записывает отправку, не отправляет подарок.`, "Да, отправлены"))) return;
                  command = { request_id: createRequestId(), gift_id: gift.gift_id, quantity: Number(quantity.value), reference: proof.value.trim() };
                }
                quantity.disabled = proof.disabled = true;
                await api.request(`/admin/withdrawals/${item.id}/gifts/delivered`, { method: "POST", body: JSON.stringify(command) });
                await loadAdminWithdrawals();
              } catch (error) {
                // A validation rejection did not commit. An uncertain network result
                // must keep the original idempotency key and immutable payload.
                if ([400, 422].includes(Number(error.status))) {
                  command = null; quantity.disabled = proof.disabled = false;
                }
                notify(error.message);
              }
              finally { save.disabled = false; }
            };
            form.append(quantityLabel, proofLabel, save); technical.append(form);
          }
        }
      }

      const history = document.createElement("button");
      history.dataset.financialHistory = item.user_id;
      history.textContent = "Финансовая история";
      actions.append(history);
      const profile = document.createElement("a"); profile.textContent = "Открыть пользователя"; profile.href = item.profile_url; profile.target = "_blank"; profile.rel = "noopener noreferrer"; actions.append(profile);
      const contact = document.createElement("button"); contact.textContent = "Связаться через бота"; contact.onclick = () => openWithdrawalSupport(item.id, true); actions.append(contact);
      const delivery = document.createElement("small"); delivery.textContent = item.contact_delivery_status ? `Доставка сообщения поддержки: ${({ sent: "Отправлено", pending: "В очереди", sending: "Отправляется", blocked: "Пользователь заблокировал бота", failed: "Ошибка доставки", unknown: "Доставка не подтверждена — проверьте перед повтором", suppressed: "Бот недоступен пользователю" })[item.contact_delivery_status] || item.contact_delivery_status}` : "Без username открытие профиля зависит от приватности. Ответить поддержке можно в связанном обращении.";
      card.dataset.payoutMethod = item.payout_method;
      card.append(title, payout, user, timing, technical, delivery, actions);
      return card;
    })
  );
}

  function adminActionButton(id, action, label) { const button = document.createElement("button"); button.dataset.withdrawalAction = action; button.dataset.withdrawalId = id; button.textContent = label; return button; }

  async function adminWithdrawalAction(button) {
    if (button.disabled) return;
    button.disabled = true;
    let reason = null;
    try {
      if (button.dataset.withdrawalAction === "reject") { reason = window.prompt("Причина отклонения. Если часть подарков уже отправлена — не отклоняйте заявку: сначала завершите ручную сверку."); if (!reason) return; }
      const fragment = button.closest(".admin-withdrawal")?.dataset.payoutMethod === "manual_fragment";
      if (button.dataset.withdrawalAction === "paid" && !(await confirmCriticalAction(fragment ? "Подтверждаете, что указанное количество Stars уже отправлено нужному пользователю через Fragment? Кнопка не выполняет перевод. Зарезервированные AF Coins будут списаны окончательно." : "Подтверждаете, что ВСЕ подарки по этой заявке уже отправлены нужному пользователю? Зарезервированные AF Coins будут списаны окончательно.", fragment ? "Да, выплата выполнена" : "Да, все подарки отправлены"))) return;
      const payoutReference = button.closest(".admin-withdrawal")?.querySelector('[name="payout_reference"]')?.value?.trim();
      await api.request(`/admin/withdrawals/${button.dataset.withdrawalId}/${button.dataset.withdrawalAction}`, { method: "POST", body: JSON.stringify({ reason, payout_reference: payoutReference || null }) });
      await loadAdminWithdrawals(); notify("Статус заявки обновлён");
    } catch (error) { notify(error.message); } finally { button.disabled = false; }
  }

  async function loadAdminFinancialHistory(userId) {
    try {
      const history = await api.request(`/admin/users/${userId}/financial-history`);
      elements.adminUserHistory.hidden = false;
      const title = document.createElement("strong"); title.textContent = `${history.user.name} · Telegram ID ${history.user.telegram_id}`;
      const balance = document.createElement("p"); balance.textContent = `Доступно ${formatNumber(history.wallet.available_balance)}, заморожено ${formatNumber(history.wallet.frozen_balance)}, заработано ${formatNumber(history.wallet.total_earned)} AF Coins`;
      const counts = document.createElement("small"); counts.textContent = `Пополнений: ${history.star_payments.length} · операций: ${history.wallet_transactions.length} · выводов: ${history.withdrawals.length}`;
      elements.adminUserHistory.replaceChildren(title, balance, counts);
    } catch (error) { notify(error.message); }
  }

  async function createBalanceAdjustment(event) {
    event.preventDefault();
    if (state.adminBalanceBusy) return;
    const formElement = event.currentTarget;
    const selected = state.adminBalanceUser;
    const data = new FormData(formElement);
    const rawAmount = Number(data.get("amount"));
    if (!selected) return setAdminBalanceLookupMessage("Сначала найдите пользователя", true);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) return void (elements.adminBalanceResult.textContent = "Введите сумму больше нуля");
    const signedAmount = state.adminBalanceDirection === "debit" ? -rawAmount : rawAmount;
    const username = selected.user.username ? `@${selected.user.username}` : `Telegram ID ${selected.user.telegram_id}`;
    const action = signedAmount > 0 ? "Начислить" : "Списать";
    const button = formElement.querySelector("button[type=submit]");
    state.adminBalanceBusy = true;
    button.disabled = true;
    try {
      if (!(await confirmAction(`${action} ${formatNumber(rawAmount)} AF Coins ${signedAmount > 0 ? "пользователю" : "у пользователя"} ${username}?`))) return;
      const command = {
        user_id: selected.user.id,
        amount: signedAmount,
        reason: String(data.get("reason") || "").trim() || "Корректировка баланса администратором",
      };
      const signature = JSON.stringify(command);
      // A lost response must reuse the command identity, not create a new credit.
      if (state.adminBalanceRequest?.signature !== signature) {
        state.adminBalanceRequest = { signature, id: createRequestId() };
      }
      elements.adminBalanceResult.textContent = "Сохраняем операцию…";
      const before = selected.wallet.available_balance;
      const wallet = await api.request("/admin/balance-adjustments", {
        method: "POST",
        body: JSON.stringify({
          ...command,
          request_id: state.adminBalanceRequest.id,
        }),
      });
      selected.wallet = wallet;
      state.adminBalanceRequest = null;
      elements.adminBalanceResult.classList.remove("is-error");
      renderAdminBalanceUser(selected);
      const title = document.createElement("strong"); title.textContent = "✅ Баланс изменён";
      const values = document.createElement("span"); values.textContent = `Было: ${formatNumber(before)} AF Coins\nСтало: ${formatNumber(wallet.available_balance)} AF Coins`;
      elements.adminBalanceResult.replaceChildren(title, values);
      formElement.reset();
      setAdminBalanceDirection(state.adminBalanceDirection);
      await loadAdminFinancialHistory(selected.user.id);
    } catch (error) {
      const message = error.status === 409 ? error.message : "Не удалось изменить баланс. Проверьте данные и попробуйте снова.";
      elements.adminBalanceResult.textContent = message;
      elements.adminBalanceResult.classList.add("is-error");
    } finally { state.adminBalanceBusy = false; button.disabled = false; }
  }

  function renderBalance() {
    const earnedNode = document.getElementById("withdrawEarnedBalance");
    if (earnedNode) earnedNode.textContent = state.withdrawBalanceLoading?"—":formatNumber(state.me?.wallet.earned_balance ?? 0);
    const totalNode=document.getElementById("withdrawTotalBalance");if(totalNode)totalNode.textContent=state.withdrawBalanceLoading?"—":formatNumber(state.me?.wallet.available_balance??0);
    const value = Number(state.me?.wallet.available_balance || 0).toFixed(2);
    document.querySelectorAll("[data-balance]").forEach((node) => { node.textContent = value; });
    document.querySelector(".profile-wallet")?.classList.toggle("is-large-balance", value.length > 9);
    if (["referrals", "seller-vip", "game-services"].includes(state.currentView)) state.layoutReferralHeader?.();
  }

  function renderUser() {
    const user = state.me?.user; if (!user) return;
    const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || "Пользователь";
    document.getElementById("profileName").textContent = name;
    const headerName = document.getElementById("headerAvatarName");
    if (headerName) { headerName.textContent = name; headerName.title = name; }
    document.getElementById("profileName").title = name;
    document.getElementById("profileUsername").textContent = user.username ? `@${user.username}` : "Username не указан";
    document.getElementById("profileUsername").title = user.username ? `@${user.username}` : "Username не указан";
    document.getElementById("profileTelegramId").textContent = `Telegram ID:\n${user.telegram_id ?? "—"}`;
    document.getElementById("copyProfileTelegramId").disabled = user.telegram_id == null;
    [document.getElementById("headerAvatarFallback"), document.getElementById("profileAvatarFallback")].forEach((node) => { node.textContent = name.slice(0, 1).toUpperCase(); });
    [document.getElementById("headerAvatarImage"), document.getElementById("profileAvatarImage")].forEach((image) => {
      const fallback = image.previousElementSibling;
      if (user.photo_url && image.getAttribute("src") === user.photo_url) return;
      image.hidden = true; fallback.hidden = false;
      image.onload = () => { image.hidden = false; fallback.hidden = true; };
      image.onerror = () => { image.hidden = true; fallback.hidden = false; };
      if (user.photo_url) image.src = user.photo_url;
      else image.removeAttribute("src");
    });
  }

  function bind(element, eventName, handler, label) {
    if (!element) {
      reportClientError("missing_dom_element", new Error(`Не найден элемент ${label}`));
      return;
    }
    element.addEventListener(eventName, handler);
  }

  function installGlobalErrorHandlers() {
    window.addEventListener("error", (event) => {
      const errorId = reportClientError("window_error", event.error || new Error(event.message));
      notify(`Ошибка загрузки. Код: ${errorId}`);
    });
    window.addEventListener("unhandledrejection", (event) => {
      const errorId = reportClientError("unhandled_rejection", event.reason);
      notify(`Ошибка загрузки. Код: ${errorId}`);
    });
    window.addEventListener("offline", () => {
      state.serverAvailable = false;
      elements.syncStatus.hidden = false;
      elements.syncStatusText.textContent = "Нет подключения к интернету. Данные обновятся после восстановления сети.";
    });
    window.addEventListener("online", () => {
      state.serverAvailable = true;
      void bootstrap({ automatic: true });
    });
    window.addEventListener("autoflow:api-error", (event) => {
      if (Number(event.detail?.status || 0) !== 401 || !state.me) return;
      state.serverAvailable = false;
      showStartupError("Сессия Telegram истекла. Закройте Mini App и откройте Market заново.", false);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        releaseChatPresence();
        state.hiddenAt = Date.now();
        return;
      }
      const inactiveFor = state.hiddenAt ? Date.now() - state.hiddenAt : 0;
      state.hiddenAt = null;
      void refreshUnreadMessages();
      if (inactiveFor >= 60000 && window.navigator.onLine !== false) void bootstrap({ automatic: true });
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted && window.navigator.onLine !== false) void bootstrap({ automatic: true });
    });
  }

  function safeTelegramCall(operation, callback) {
    try { callback(); }
    catch (error) { reportClientError(`telegram_${operation}`, error); }
  }

  function reportClientError(context, error) {
    const errorId = error?.autoflowErrorId || createErrorId();
    if (error && typeof error === "object") error.autoflowErrorId = errorId;
    const expectedDegradation = context.startsWith("optional_") || context === "admin_optional" || context === "catalog_suggestions" || context === "refresh_after_checkout";
    const diagnostic = {
      error_id: errorId,
      context,
      build: document.querySelector('meta[name="autoflow-build"]')?.content || "unknown",
      endpoint: error?.endpoint || null,
      status: Number(error?.status || 0),
      error_type: error?.errorType || error?.name || typeof error,
      platform: telegram?.platform || "browser",
      telegram_version: telegram?.version || null,
      startup_stage: window.AutoFlowStartupStage || "unknown",
      user_agent: String(window.navigator?.userAgent || "unknown").slice(0, 200),
      online: window.navigator?.onLine !== false,
      related_id: state.currentConversation?.deal?.id || state.currentConversation?.listing?.id || null,
      training_id: error?.trainingId || null,
      material_count: Number.isInteger(error?.materialCount) ? error.materialCount : null,
      duration_ms: Number.isFinite(error?.duration_ms) ? error.duration_ms : null,
      upload_stage: error?.upload_stage || null,
      file_mime: error?.file_mime || null,
      file_size: Number.isFinite(error?.file_size) ? error.file_size : null,
      prepared_mime: error?.prepared_mime || null,
      prepared_size: Number.isFinite(error?.prepared_size) ? error.prepared_size : null,
      image_width: Number.isFinite(error?.image_width) ? error.image_width : null,
      image_height: Number.isFinite(error?.image_height) ? error.image_height : null,
      compression_error_type: error?.compression_error_type || null,
      photo_index: Number.isInteger(error?.photoIndex) ? error.photoIndex : null,
      client_time: new Date().toISOString(),
      navigation_trace: (state.navigationTrace || []).map(({from, to, phase, at}) => ({from, to, phase, at})),
    };
    console[expectedDegradation ? "warn" : "error"]("[AutoFlow Client]", diagnostic);
    if (state.me && api) {
      void api.request("/diagnostics/client", {
        method: "POST",
        body: JSON.stringify(diagnostic),
        timeoutMs: 4000,
        retries: 0,
      }).catch((diagnosticError) => {
        console.warn("[AutoFlow Client] diagnostic delivery failed", {
          error_id: errorId,
          status: Number(diagnosticError?.status || 0),
          error_type: diagnosticError?.errorType || diagnosticError?.name || "Error",
        });
      });
    }
    return errorId;
  }

  function reportStartupStage(stage, metadata = {}) {
    window.AutoFlowStartupStage = stage;
    const userId = state.me?.user?.telegram_id || telegram?.initDataUnsafe?.user?.id || null;
    const entry = {
      stage,
      telegram_user_id: userId,
      platform: telegram?.platform || "browser",
      user_agent: String(window.navigator?.userAgent || "unknown").slice(0, 180),
      time: new Date().toISOString(),
      ...metadata,
    };
    console.info("[AutoFlow Startup]", entry);
    try { window.dispatchEvent(new CustomEvent("autoflow:startup-stage", { detail: entry })); }
    catch (_error) { /* Diagnostics must never block startup. */ }
  }

  function showStartupLoading(message) {
    if (!elements.startupStatus) return;
    elements.startupStatus.hidden = false;
    elements.startupSpinner.hidden = false;
    elements.startupTitle.textContent = "AutoFlow Market";
    elements.startupMessage.textContent = message;
    elements.startupRetry.hidden = true;
  }

  function showStartupError(message, canRetry) {
    if (!elements.startupStatus) return;
    elements.startupStatus.hidden = false;
    elements.startupSpinner.hidden = true;
    elements.startupTitle.textContent = "AutoFlow Market";
    elements.startupMessage.textContent = message;
    elements.startupRetry.hidden = !canRetry;
  }

  function hideStartup() {
    if (elements.startupStatus) elements.startupStatus.hidden = true;
  }

  function updateSyncStatus() {
    if (!elements.syncStatus) return;
    const count = state.failedOptional.size;
    elements.syncStatus.hidden = count === 0;
    if (count) elements.syncStatusText.textContent = "Некоторые данные временно недоступны. Основные функции продолжают работать.";
  }

  function openDialog(dialog) {
    if (dialog === elements.purchaseModal) {
      const renewal = Boolean(state.purchaseFlow?.renewalId);
      dialog.classList.toggle("vip-renewal-modal", renewal);
      dialog.querySelector(".eyebrow").textContent = renewal ? "Предложение для вашего автомобиля" : "AutoFlow Market";
    }
    typeof dialog.showModal === "function" ? dialog.showModal() : dialog.setAttribute("open", "");
  }
  function confirmAction(message) {
    return new Promise((resolve) => {
      if (telegram?.initData && telegram.showConfirm) telegram.showConfirm(message, resolve);
      else resolve(window.confirm(message));
    });
  }
  function notify(message) { if (telegram?.initData && telegram.showAlert) return telegram.showAlert(message); notifyToast(message); }
  function notifyToast(message) { elements.toast.textContent = message; elements.toast.classList.add("is-visible"); clearTimeout(notifyToast.timeout); notifyToast.timeout = setTimeout(() => elements.toast.classList.remove("is-visible"), 2600); }
  function coin(extraClass = "") { const item = document.createElement("i"); item.className = `af-coin ${extraClass}`.trim(); item.setAttribute("aria-label", "AF Coins"); return item; }
  function absoluteMediaUrl(url) { return url.startsWith("/") ? `${api.baseUrl.replace(/\/api$/, "")}${url}` : url; }
  function listingTitle(listing) { return [listing?.brand, listing?.model].filter(Boolean).join(" ") || "Автомобиль"; }
  function deliveryTimeLabel(value) {
    return ({
      up_to_15m: "до 15 минут",
      up_to_30m: "до 30 минут",
      up_to_1h: "до 1 часа",
      up_to_3h: "до 3 часов",
      up_to_6h: "до 6 часов",
      up_to_12h: "до 12 часов",
      up_to_24h: "до 24 часов",
    })[value] || "до 1 часа";
  }
  function formatNumber(value) { return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value)); }
  function formatDate(value) { return new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)); }
  function formatMessageTime(value) { return value ? new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : ""; }
  function trainingTypeLabel(value) { return value === "personal" ? "Персональное обучение" : "Автоматическое обучение"; }
  function trainingAvailabilityLabel(value) { return ({ available: "Доступно", unavailable: "Недоступно", coming_soon: "Скоро" })[value] || value; }
  function trainingPurchaseStatusLabel(value) { return ({ awaiting_start: "Оплачено", in_progress: "В процессе", completed: "Завершено" })[value] || value; }
  function trainingAdminOrderStatusLabel(value) { return ({ awaiting_start: "PAID", in_progress: "IN_PROGRESS", completed: "COMPLETED" })[value] || value; }
  function trainingDeliveryStatusLabel(value) { return ({ not_applicable: "Не требуется", pending: "Ожидает отправки", sending: "Отправляется", delivered: "Доставлено", failed: "Ошибка отправки" })[value] || value; }
  function trainingMaterialTypeLabel(value) { return ({ text: "Текст", link: "Ссылка", photo: "Фото", video: "Видео", document: "Документ" })[value] || value; }
  function formatFileSize(value) { const bytes = Number(value || 0); return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(bytes / 1024))} КБ`; }
  function uniqueValues(values) { return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru")); }
  function statusLabel(status) { return ({ active: "Доступно", reserved: "Деньги под защитой", sold: "Уже продано", paused: "Снято с публикации", deleted: "Удалено" })[status] || status; }
  function dealStatusLabel(status) { return ({ pending_payment: "Ожидается оплата", paid: "Ожидается передача автомобиля", seller_contacted: "Продавец готов передать автомобиль", transfer_in_progress: "Продавец сообщил о передаче", buyer_confirmed: "Получение подтверждено", completed: "Покупка завершена", disputed: "На рассмотрении поддержки", cancelled: "Отменена" })[status] || status; }
  function withdrawalStatusLabel(status) { return ({ pending: "Ожидает проверки", approved: "В обработке", paid: "Выплачена", rejected: "Отклонена", cancelled: "Отменена" })[status] || status; }
  function supportStatusLabel(status) { return ({ new: "Новое", open: "Открыто", in_progress: "В работе", resolved: "Решено", closed: "Закрыто" })[status] || status; }
})();
