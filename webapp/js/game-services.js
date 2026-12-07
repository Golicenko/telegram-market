(function (root) {
  "use strict";
  const MAX_JSON_BYTES = 2 * 1024 * 1024, KNOWN_FORMS = new Set(["garage_inspect", "garage_compare"]);
  const ACTIVE = new Set(["queued", "running"]);
  const categoryMarks = { account: "👤", coin: "💰", car: "🚗", unlock: "🔓", bolt: "⚙", search: "🔎", history: "📋" };
  const disclaimer = "Анализ предоставленного JSON, без входа в игру; не подтверждает корректность аккаунта.";
  const number = value => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value));
  const node = (tag, text, cls) => { const el = document.createElement(tag); if (text != null) el.textContent = text; if (cls) el.className = cls; return el; };
  const button = (text, action, cls = "ghost-button") => { const el = node("button", text, cls); el.type = "button"; el.onclick = action; return el; };
  const statusText = status => ({ queued: "В очереди", running: "Выполняется", succeeded: "Завершено", failed_released: "Ошибка · резерв освобождён", review_required: "Требуется проверка" })[status] || "Статус уточняется";
  const stageText = stage => ({ queued: "Ожидаем выполнения", reserved: "Средства зарезервированы", running: "Обрабатываем запрос", processing: "Обрабатываем запрос", completed: "Операция завершена", succeeded: "Операция завершена", provider_request: "Выполняем запрос CPM1", provider_verification: "Проверяем результат CPM1", waiting_for_account: "Ждём завершения предыдущей операции аккаунта", failed: "Не удалось завершить", failed_released: "Средства освобождены", review_required: "Результат проверяется" })[stage] || "Состояние получено от сервера";
  function validateParameters(parameters) {
    if (parameters.connection_id) {
      if (!/^[a-f0-9-]{36}$/i.test(parameters.connection_id)) throw new Error("Выберите подключённый игровой аккаунт.");
      if (Object.hasOwn(parameters, "value") && (parameters.value === "" || parameters.value == null)) throw new Error("Заполните значение операции.");
      return parameters;
    }
    if (!Object.keys(parameters).length) throw new Error("Добавьте JSON в каждое поле.");
    let bytes = 0;
    for (const value of Object.values(parameters)) {
      if (typeof value !== "string" || !value.trim()) throw new Error("Добавьте JSON в каждое поле.");
      bytes += new TextEncoder().encode(value).length;
      if (bytes > MAX_JSON_BYTES) throw new Error("Суммарный размер JSON не должен превышать 2 МБ.");
      let parsed; try { parsed = JSON.parse(value); } catch (_) { throw new Error("Не удалось прочитать JSON. Проверьте формат файла или текста."); }
      if (parsed === null || typeof parsed !== "object") throw new Error("JSON должен содержать объект или список.");
    }
    return parameters;
  }
  // Never render arbitrary keys/JSON from inputs or an operation response.
  function resultPresentation(result) {
    const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
    if (result?.kind === "garage_inspect" && result.readonly === true && ["uploaded_json", "game_server"].includes(result.source)) return {
      metrics: [["Автомобилей в JSON", count(result.cars_count)]],
      cars: Array.isArray(result.cars) ? result.cars.slice(0, 50).map(car => ({
        car_id: typeof car.car_id === "string" ? car.car_id.slice(0, 80) : "—",
        name: typeof car.name === "string" ? car.name.slice(0, 160) : "Без названия",
        vinyl: car.has_vinyl === true,
      })) : [], more: Number(result.cars_count) > 50,
    };
    if (result?.kind === "garage_compare" && result.readonly === true && result.source === "uploaded_json") return {
      metrics: [["В ожидаемом JSON", count(result.expected_car_count)], ["В фактическом JSON", count(result.actual_car_count)], ["Разница количества", count(result.missing_car_count)], ["Не совпали ожидаемые записи", count(result.unmatched_expected_car_records)], ["Лишние фактические записи", count(result.unexpected_actual_car_records)]],
      summary: result.exact_match === true ? "Предоставленные записи совпадают по проверяемым полям." : "В предоставленных JSON есть различия. Это не проверка игрового аккаунта.", cars: [],
    };
    if (result?.kind === "cpm1_profile" && result.source === "game_server" && result.verified === true) return {
      metrics: [["Игровые деньги", count(result.game_money)], ["Игровые коины", count(result.game_coins)]], cars: [],
      summary: `${typeof result.profile_name === "string" ? result.profile_name.slice(0,120) : ""}${result.game_id ? ` · ID: ${String(result.game_id).slice(0,64)}` : ""}${result.summary ? ` · ${String(result.summary).slice(0,200)}` : ""}`,
    };
    if (result?.kind === "cpm1_action" && result.source === "game_server" && result.verified === true) return { metrics: [], cars: [], summary: String(result.summary || "Операция подтверждена сервером.").slice(0,240) };
    if (result?.kind === "cpm1_action" && result.source === "admin_review" && result.admin_review === true) return { metrics: [], cars: [], summary: "Результат подтверждён администратором после ручной проверки, не автоматической проверкой API." };
    return null;
  }
  function create({ api, notify, createRequestId, userId, topup, refreshWallet }) {
    const host = document.getElementById("gameServicesContent"), title = document.getElementById("gameServicesTitle");
    let active = false, currentView = "", catalogue = null, screen = { type: "home" }, stack = [], version = 0;
    let dialog = null, originalOverflow = "", submitting = false, pollTimer = null, pollReads = 0, pendingRead = false;
    const storageKey = code => `autoflow.game-service.${userId()}.${code}`;
    function pendingId(code) { try { const id = localStorage.getItem(storageKey(code)); return /^[a-f0-9-]{36}$/i.test(id || "") ? id : null; } catch (_) { return null; } }
    function savePending(code, id) { try { localStorage.setItem(storageKey(code), id); } catch (_) { /* Backend idempotency remains authoritative. */ } }
    function clearPending(code) { try { localStorage.removeItem(storageKey(code)); } catch (_) { /* Nonessential cleanup. */ } }
    function stopPoll() { clearTimeout(pollTimer); pollTimer = null; pollReads = 0; }
    function eraseInputs() { host.querySelectorAll("textarea,input").forEach(field => { field.value = ""; }); }
    function closeDialog() { if (dialog?.open && !submitting) dialog.close(); }
    function modal(heading) {
      if (!dialog) originalOverflow = document.body.style.overflow;
      dialog?.close();
      const el = node("dialog", null, "modal game-service-modal"); el.setAttribute("aria-label", heading); el.append(node("h2", heading)); document.body.append(el); dialog = el; document.body.style.overflow = "hidden";
      el.addEventListener("cancel", event => { if (submitting) event.preventDefault(); });
      el.addEventListener("close", () => { if (dialog === el) { dialog = null; document.body.style.overflow = originalOverflow; } el.remove(); }, { once: true }); el.showModal(); return el;
    }
    function error(host, problem, retry) { host.replaceChildren(node("p", problem?.message || "Не удалось получить данные. Попробуйте ещё раз.", "game-service-error"), button("Повторить", retry)); }
    function available(service) { return catalogue?.enabled === true && service.enabled === true && service.available === true && (KNOWN_FORMS.has(service.code) || service.remote === true); }
    function navigate(next, { replace = false } = {}) { stopPoll(); ++version; eraseInputs(); if (!replace) stack.push(screen); screen = next; void render(); }
    function back() { if (!active || !stack.length) return false; stopPoll(); ++version; eraseInputs(); screen = stack.pop(); void render(); return true; }
    function priceText(service) { return Number(service.price_af) === 0 ? "Бесплатно" : `${number(service.price_af)} AF`; }
    function note(service) { return node("p", service?.remote ? "Операция выполняется на сервере CPM1 для выбранного аккаунта. Проверьте получателя и значение перед подтверждением." : disclaimer, "game-service-note"); }
    function serviceCard(service) {
      const card = node("article", null, "game-service-card"); card.dataset.gameService = service.code; card.classList.toggle("is-unavailable", !available(service));
      const heading = node("div", null, "game-service-card__heading"); heading.append(node("h3", service.title), node("strong", available(service) ? service.control ? "Без оплаты" : priceText(service) : "Недоступно"));
      card.append(heading, node("p", service.description));
      if (!available(service)) card.append(node("small", service.disabled_reason || service.unavailable_reason || "Сетевой адаптер ещё не подключён и не проверен. Действия в игре не выполняются."));
      const open = button(available(service) ? "Открыть услугу" : "Ожидает подключения", async () => { try { if (service.control) { if (service.code === "account_login") await connectAccount(); else await showConnections(); } else if (!service.remote || !await recover(service.code)) navigate({ type: "form", code: service.code }); } catch (problem) { notify(problem.message || "Не удалось открыть услугу."); } }, "publish-button"); open.disabled = !available(service); card.append(open); return card;
    }
    function renderHome() {
      title.textContent = "Игровые услуги"; const network = catalogue.services.some(service => service.remote && available(service)); host.replaceChildren(note(network ? { remote: true } : null));
      host.append(node("p", network ? "CPM1: подключите свой игровой аккаунт и выберите услугу. Цена и источники оплаты подтверждаются сервером перед запуском. Подключение аккаунта и просмотр списка сессий не списывают AF." : "Доступны локальные инструменты анализа JSON. Подключение CPM1 зависит от серверных настроек; недоступные операции не списывают AF.", "game-services-intro"));
      if (!catalogue.enabled) host.append(node("p", "Раздел временно отключён администратором. История операций сохранена.", "game-service-error"));
      const grid = node("div", null, "game-service-categories");
      for (const category of catalogue.categories) {
        const services = catalogue.services.filter(service => service.category === category.code), enabled = services.filter(available).length;
        const card = button("", () => navigate(category.code === "history" ? { type: "history", offset: 0 } : { type: "category", category: category.code }), "game-service-category"); card.dataset.gameCategory = category.code;
        card.append(node("span", categoryMarks[category.icon] || "◇", "game-service-category__icon"), node("strong", category.title), node("small", category.code === "history" ? "Статусы и результаты" : enabled ? `Доступно: ${enabled}` : "Ожидает интеграции")); grid.append(card);
      }
      host.append(grid);
    }
    function renderCategory() {
      const category = catalogue.categories.find(item => item.code === screen.category); title.textContent = category?.title || "Услуги"; host.replaceChildren();
      if (category?.description) host.append(node("p", category.description, "game-services-intro"));
      const services = catalogue.services.filter(service => service.category === screen.category);
      if (!services.length) host.append(node("p", "В этой категории пока нет доступных операций. Новые возможности появятся после подключения и проверки адаптера."));
      else host.append(...services.map(serviceCard));
    }
    function jsonField(form, key, labelText) {
      const field = node("label", labelText, "game-service-json"), area = node("textarea"), upload = node("input"), hint = node("small", "JSON-файл или текст · суммарно до 2 МБ. Не добавляйте email, пароли, токены и переписки.");
      area.name = key; area.rows = 7; area.maxLength = MAX_JSON_BYTES; area.required = true; area.autocapitalize = "off"; area.spellcheck = false; area.placeholder = "Вставьте JSON или выберите файл ниже";
      upload.type = "file"; upload.accept = ".json,application/json,text/plain"; upload.setAttribute("aria-label", `${labelText}: выбрать JSON-файл`);
      let fileVersion = 0; upload.onchange = async () => { const attempt = ++fileVersion, file = upload.files[0]; if (!file) return;
        if (file.size > MAX_JSON_BYTES) { notify("JSON-файл не должен превышать 2 МБ."); upload.value = ""; return; }
        try { const text = await file.text(); if (attempt === fileVersion && active && area.isConnected) area.value = text; }
        catch (_) { if (area.isConnected) notify("Не удалось прочитать файл. Выберите его ещё раз."); }
      };
      field.append(area, upload, hint); form.append(field);
    }
    function connectionStorage() { return `autoflow.game-connection.${userId()}`; }
    function pendingConnection() { try { const id = localStorage.getItem(connectionStorage()); return /^[a-f0-9-]{36}$/i.test(id || "") ? id : null; } catch (_) { return null; } }
    function saveConnection(id) { try { id ? localStorage.setItem(connectionStorage(),id) : localStorage.removeItem(connectionStorage()); } catch (_) {} }
    async function connectAccount() {
      const el = modal("Подключить CPM1"), feedback = node("p", "Пароль нужен только для входа и не сохраняется. Зашифрованное подключение действует ограниченное время; AF за вход не списываются."); el.append(feedback);
      const pending = pendingConnection();
      if (pending) {
        try { const old = await api.request(`/game-services/connections/by-request/${encodeURIComponent(pending)}`, { retries: 0 });
          if (!el.open) return;
          if (old.state === "active") { saveConnection(null); el.append(node("p", `Подключено: ${old.label || "CPM1"}`), button("Понятно", () => el.close(), "publish-button")); return; }
          if (old.state === "connecting") { el.append(node("p", "Ожидаем результат предыдущего входа. Не отправляйте пароль повторно."), button("Проверить состояние", () => { el.close(); void connectAccount(); }), button("Закрыть", () => el.close())); return; }
          saveConnection(null);
        } catch (problem) { if (problem.status !== 404) { el.append(node("p", problem.message, "game-service-error"), button("Повторить проверку", () => { el.close(); void connectAccount(); })); return; } }
      }
      const form = node("form", null, "game-service-form"), emailLabel = node("label", "Email игрового аккаунта"), email = node("input"), passwordLabel = node("label", "Пароль игрового аккаунта"), password = node("input"), status = node("p", "", "game-service-error"), submit = node("button", "Подключить аккаунт", "publish-button");
      email.type = "email"; email.maxLength = 254; email.required = true; email.autocomplete = "off"; email.autocapitalize = "none"; email.name = "game_email"; emailLabel.append(email);
      password.type = "password"; password.maxLength = 128; password.required = true; password.autocomplete = "off"; password.name = "game_password"; passwordLabel.append(password); submit.type = "submit";
      form.append(emailLabel, passwordLabel, status, submit); el.append(form, button("Отмена", () => { if (!submitting) el.close(); }));
      el.addEventListener("close", () => { email.value = password.value = ""; }, { once: true });
      let requestId = pendingConnection() || createRequestId();
      form.onsubmit = async event => { event.preventDefault(); if (submitting) return; submitting = true; submit.disabled = true; let unknown = false; status.textContent = "Входим в CPM1…"; saveConnection(requestId);
        try { const value = await api.request("/game-services/connections", { method: "POST", body: JSON.stringify({ request_id: requestId, email: email.value.trim(), password: password.value }), retries: 0 });
          password.value = "";
          if (value.state === "active") { saveConnection(null); submitting = false; el.close(); notify("CPM1 подключён. Выберите услугу и проверьте расчёт."); }
          else status.textContent = "Вход ещё выполняется. Закройте окно и проверьте состояние подключения.";
        } catch (problem) { password.value = ""; if ([400,401,403,422,429].includes(problem.status)) { saveConnection(null); requestId = createRequestId(); } else { unknown = true; el.append(button("Проверить состояние входа", () => { el.close(); void connectAccount(); })); } status.textContent = problem.message || "Ответ не получен. Проверьте состояние подключения перед повторным входом."; }
        finally { submitting = false; submit.disabled = unknown; }
      };
    }
    async function showConnections() {
      const el = modal("Подключённые аккаунты"), host = node("div"); el.append(host, button("Подключить ещё аккаунт", () => { el.close(); void connectAccount(); }, "publish-button"), button("Закрыть", () => el.close()));
      try { const value = await api.request("/game-services/connections", { retries: 0 }); if (!el.open) return;
        if (!value.items.length) host.append(node("p", "Активных подключений нет."));
        for (const item of value.items) { const row = node("section", null, "game-service-card"); row.append(node("strong", item.label || "Подключение CPM1"), node("p", `Состояние: ${item.state === "active" ? "подключено" : "выполняется вход"}. До ${new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Bratislava", hour: "2-digit", minute: "2-digit" }).format(new Date(item.expires_at))} · Europe/Bratislava`), button("Отключить", async event => { const control = event.currentTarget; control.disabled = true; try { await api.request(`/game-services/connections/${encodeURIComponent(item.id)}`, { method: "DELETE", retries: 0 }); row.remove(); } catch (problem) { notify(problem.message); } finally { control.disabled = false; } })); host.append(row); }
      } catch (problem) { error(host, problem, () => { el.close(); void showConnections(); }); }
    }
    async function renderRemoteForm(service) {
      const scope = version, loading = node("p", "Загружаем ваши подключения CPM1…"); host.append(loading);
      try { const data = await api.request("/game-services/connections", { retries: 0 }); if (!active || scope !== version) return; loading.remove();
        const items = data.items.filter(item => item.state === "active");
        if (!items.length) { host.append(node("p", "Сначала подключите собственный игровой аккаунт CPM1."), button("Подключить аккаунт", () => void connectAccount(), "publish-button"), button("Обновить список", () => { host.replaceChildren(note(service)); void renderRemoteForm(service); })); return; }
        host.append(node("p", service.description));
        const form = node("form", null, "game-service-form"), label = node("label", "Игровой аккаунт", "game-service-json"), select = node("select"), feedback = node("p", "", "game-service-error"); select.name = "connection_id"; select.required = true;
        for (const item of items) { const option = node("option", item.label || "CPM1"); option.value = item.id; select.append(option); } label.append(select); form.append(label);
        let value = null;
        if (service.input_kind) { const captions = { money: "Количество игровых денег", coins: "Количество игровых коинов", game_id: "Новый игровой ID", email: "Новый email игрового аккаунта", password: "Новый пароль игрового аккаунта" }, valueLabel = node("label", captions[service.input_kind], "game-service-json"); value = node("input"); value.name = "value"; value.required = true; value.type = ["money","coins"].includes(service.input_kind) ? "number" : ["email","password"].includes(service.input_kind) ? service.input_kind : "text"; value.autocomplete = "off"; value.autocapitalize = "none";
          if (value.type === "number") { value.min = "1"; value.max = service.input_kind === "money" ? "50000000" : "500000"; value.step = "1"; } else value.maxLength = service.input_kind === "game_id" ? 32 : service.input_kind === "email" ? 254 : 128;
          valueLabel.append(value); form.append(valueLabel);
        }
        const submit = node("button", "Проверить расчёт", "publish-button"); submit.type = "submit"; form.append(feedback, submit); host.append(form);
        form.onsubmit = async event => { event.preventDefault(); if (submit.disabled) return; submit.disabled = true;
          const parameters = { connection_id: select.value }; if (value) parameters.value = value.type === "number" ? Number(value.value) : value.value;
          try { validateParameters(parameters); await confirm(service, parameters); } catch (problem) { feedback.textContent = problem.message; } finally { if (submit.isConnected) submit.disabled = false; }
        };
      } catch (problem) { if (active && scope === version) error(host, problem, () => { host.replaceChildren(note(service)); void renderRemoteForm(service); }); }
    }
    function renderForm() {
      const service = catalogue.services.find(item => item.code === screen.code); title.textContent = service?.title || "Игровая услуга"; host.replaceChildren(note(service));
      if (!service || !available(service)) { host.append(node("p", "Эта услуга сейчас недоступна. Списание не выполняется.", "game-service-error")); return; }
      if (service.remote) { void renderRemoteForm(service); return; }
      host.append(node("p", service.description, "game-services-intro"));
      const form = node("form", null, "game-service-form"), feedback = node("p", "", "game-service-error"); feedback.setAttribute("role", "status");
      if (service.code === "garage_inspect") jsonField(form, "garage_json", "JSON гаража");
      else { jsonField(form, "expected_json", "Ожидаемый JSON гаража"); jsonField(form, "actual_json", "Фактический JSON гаража"); }
      const submit = node("button", "Проверить расчёт", "publish-button"); submit.type = "submit"; form.append(feedback, submit); host.append(form);
      form.onsubmit = async event => { event.preventDefault(); if (submit.disabled) return;
        let parameters; try { parameters = validateParameters(Object.fromEntries([...new FormData(form)].filter(([key, value]) => ["garage_json", "expected_json", "actual_json"].includes(key) && typeof value === "string"))); }
        catch (problem) { feedback.textContent = problem.message; return; }
        feedback.textContent = ""; submit.disabled = true;
        try { await confirm(service, parameters); } catch (problem) { feedback.textContent = problem.message || "Не удалось открыть подтверждение."; }
        finally { if (submit.isConnected) submit.disabled = false; }
      };
    }
    async function recover(code) {
      const id = pendingId(code); if (!id) return false;
      try { const job = await api.request(`/game-services/operations/by-request/${encodeURIComponent(id)}`, { retries: 0 }); clearPending(code); if (active) navigate({ type: "job", job }, { replace: true }); return true; }
      catch (problem) { if (problem.status === 404) return false; throw problem; }
    }
    async function confirm(service, parameters) {
      if (submitting || dialog?.open) return;
      if (await recover(service.code) || !active) return;
      const el = modal("Подтверждение услуги"), status = node("p", "Получаем точный расчёт…"); el.append(status);
      try {
        const quote = await api.request("/game-services/quote", { method: "POST", body: JSON.stringify({ service_code: service.code, parameters }), retries: 0 });
        if (!el.open || !active) return; status.remove(); el.append(node("p", service.title), note(service));
        if (quote.connection?.label) el.append(node("p", `Игровой аккаунт: ${quote.connection.label}`));
        const amounts = node("dl", null, "game-service-amounts");
        for (const [label, amount] of [["Стоимость", quote.price_af], ["Бонусные AF", quote.funding.bonus], ["Купленные AF", quote.funding.purchased], ["Заработанные AF", quote.funding.earned]]) amounts.append(node("dt", label), node("dd", `${number(amount)} AF`)); el.append(amounts);
        if (quote.admin_free === true && Number(quote.price_af) === 0) el.append(node("p", "Бесплатное выполнение подтверждено сервером для вашей роли.", "game-service-note"));
        if (!quote.can_execute) { el.append(node("p", `Не хватает ${number(quote.missing_af)} AF.`), button("Пополнить баланс", () => { el.close(); topup(); }, "publish-button"), button("Отмена", () => el.close())); return; }
        const feedback = node("p", "", "game-service-error"); feedback.setAttribute("role", "status");
        const actions = node("div", null, "game-service-modal__actions"), cancel = button("Отмена", () => el.close()), label = Number(quote.price_af) === 0 ? "Выполнить бесплатно" : `Выполнить за ${number(quote.price_af)} AF`;
        const execute = button(label, async () => {
          if (submitting) return; submitting = true; execute.disabled = true; cancel.disabled = true; execute.textContent = "Отправляем запрос…"; feedback.textContent = "";
          const requestId = pendingId(service.code) || createRequestId(); savePending(service.code, requestId);
          try {
            const job = await api.request("/game-services/operations", { method: "POST", body: JSON.stringify({ service_code: service.code, parameters, request_id: requestId, quote_fingerprint: quote.quote_fingerprint }), retries: 0 });
            clearPending(service.code); submitting = false; el.close(); eraseInputs(); if (active) navigate({ type: "job", job }, { replace: true });
            try { await refreshWallet(); } catch (_) { notify("Статус операции сохранён. Обновите баланс при следующем открытии кошелька."); }
          } catch (problem) {
            if (problem.detail?.code === "game_service_quote_changed" || problem.status === 402) { clearPending(service.code); submitting = false; el.close(); notify("Условия расчёта изменились. Проверьте их ещё раз."); void confirm(service, parameters); }
            else if (problem.detail?.code === "game_service_request_conflict") { submitting = false; el.close(); if (!await recover(service.code)) notify("Проверьте результат предыдущей попытки в истории операций."); }
            else feedback.textContent = `${problem.message || "Результат пока не подтверждён."} Повтор использует тот же номер запроса. После перезапуска проверьте историю.`;
          } finally { submitting = false; execute.disabled = false; cancel.disabled = false; execute.textContent = label; }
        }, "publish-button"); actions.append(cancel, execute); el.append(feedback, actions);
      } catch (problem) { if (el.open) { status.textContent = problem.message || "Не удалось рассчитать стоимость."; el.append(button("Понятно", () => el.close())); } }
    }
    function renderResult(parent, result) {
      const safe = resultPresentation(result); if (!safe) { parent.append(node("p", "Подробный результат пока недоступен. Обновите состояние операции.")); return; }
      const dl = node("dl", null, "game-service-amounts"); for (const [label, value] of safe.metrics) { dl.append(node("dt", label), node("dd", value == null ? "—" : number(value))); } parent.append(dl);
      if (safe.summary) parent.append(node("p", safe.summary));
      if (safe.cars.length) { const list = node("ul", null, "game-service-cars"); for (const car of safe.cars) { const item = node("li"); item.append(node("strong", car.name), node("small", `ID модели: ${car.car_id} · Винил: ${car.vinyl ? "есть" : "нет"}`)); list.append(item); } parent.append(list); }
      if (safe.more) parent.append(node("p", "Показаны первые 50 записей; общее количество указано выше.")); parent.append(result.source === "admin_review" ? node("p", "Ручной разбор сохранён в журнале административных действий.", "game-service-note") : result.source === "game_server" ? node("p", "Результат получен с сервера CPM1. Приватный экспорт доступен только владельцу и ограничен по времени.", "game-service-note") : note());
    }
    function renderJob() {
      const job = screen.job; title.textContent = "Результат операции"; host.replaceChildren();
      const card = node("article", null, "game-service-job"); card.dataset.gameJob = job.id; card.setAttribute("aria-live", "polite");
      card.append(node("h2", job.title), node("strong", statusText(job.status), `game-service-status game-service-status--${job.status}`), node("p", stageText(job.stage)), node("p", `Операция #${String(job.id).slice(0, 8)} · ${number(job.price_af)} AF`));
      if (ACTIVE.has(job.status)) card.append(node("span", "", "game-service-spinner"), node("p", "Не запускайте эту же операцию повторно. Статус и результат сохраняются на сервере."));
      if (job.status === "succeeded") renderResult(card, job.result);
      if (job.status === "succeeded" && job.result?.export_available === true && job.service_code === "garage_cloud_export") card.append(button("Скачать JSON гаража", async event => {
        const control = event.currentTarget; control.disabled = true;
        try { const data = await api.request(`/game-services/operations/${encodeURIComponent(job.id)}/export`, { retries: 0 }); const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], { type: "application/json" })); const link = node("a"); link.href = url; link.download = "cpm1-garage.json"; document.body.append(link); link.click(); link.remove(); root.setTimeout(() => URL.revokeObjectURL(url), 1000); }
        catch (problem) { notify(problem.message || "Не удалось получить приватный файл."); } finally { control.disabled = false; }
      }));
      if (job.status === "failed_released") card.append(node("p", job.error_message || "Операция не выполнена. Сервер подтвердил освобождение резерва.", "game-service-error"));
      if (job.status === "review_required") card.append(node("p", "Результат не подтверждён. Операция передана на проверку; не создавайте повторную оплату.", "game-service-error"));
      card.append(button("Обновить состояние", () => void refreshJob()), button("История операций", () => navigate({ type: "history", offset: 0 }))); host.append(card);
      if (ACTIVE.has(job.status) && pollReads < 40 && active && !document.hidden) pollTimer = root.setTimeout(() => { pollTimer = null; void refreshJob(true); }, 1500);
      else if (ACTIVE.has(job.status) && pollReads >= 40) host.append(node("p", "Автоматическая проверка приостановлена. Можно обновить состояние вручную.", "game-service-note"));
    }
    async function refreshJob(polling = false) {
      if (!active || screen.type !== "job" || pendingRead) return;
      if (!polling) { clearTimeout(pollTimer); pollTimer = null; pollReads = 0; }
      const identity = screen.job.id, scope = version; pendingRead = true; if (polling) pollReads++;
      try { const job = await api.request(`/game-services/operations/${encodeURIComponent(identity)}`, { retries: 0 }); if (active && scope === version && screen.type === "job" && screen.job.id === identity) { const finished = ACTIVE.has(screen.job.status) && !ACTIVE.has(job.status); screen.job = job; renderJob(); if (finished) { try { await refreshWallet(); } catch (_) { notify("Результат сохранён. Обновите баланс в кошельке."); } } } }
      catch (problem) { if (active && scope === version) { host.append(node("p", problem.message || "Не удалось обновить состояние.", "game-service-error")); } }
      finally { pendingRead = false; }
    }
    function countBar(counts) { const el = node("p", null, "game-service-counts"); el.textContent = `Всего: ${number(counts?.total || 0)} · Успешно: ${number(counts?.succeeded || 0)} · Ошибки с освобождением средств: ${number(counts?.failed_released || 0)} · На проверке: ${number(counts?.review_required || 0)}`; return el; }
    function jobRow(job, admin = false) {
      const row = node("article", null, "game-service-history-row"); row.append(node("strong", job.title), node("span", `${statusText(job.status)} · ${number(job.price_af)} AF`), node("small", new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Bratislava", dateStyle: "short", timeStyle: "short" }).format(new Date(job.created_at)) + " · Europe/Bratislava"));
      if (admin) row.append(node("small", `${job.name || "Пользователь"}${job.username ? ` · @${job.username}` : ""}${job.telegram_id ? ` · Telegram ID ${job.telegram_id}` : ""}`));
      row.append(button("Открыть результат", async event => { const control = event.currentTarget; control.disabled = true; try { const full = await api.request(`/game-services/operations/${encodeURIComponent(job.id)}`, { retries: 0 }); if (admin) showAdminResult(full); else if (active) navigate({ type: "job", job: full }); } catch (problem) { notify(problem.message || "Не удалось открыть операцию."); } finally { control.disabled = false; } }));
      if (admin && job.status === "review_required" && KNOWN_FORMS.has(job.service_code)) row.append(button("Повторно проверить", () => retryAdminJob(job)));
      if (admin && job.status === "review_required" && adminData?.services.some(service => service.code === job.service_code && service.approved && service.remote && !service.control)) row.append(button("Разобрать результат", () => resolveAdminJob(job)));
      return row;
    }
    async function loadHistory() {
      const scope = version; title.textContent = "История операций"; host.replaceChildren(node("p", "Загружаем историю…", "game-service-loading"));
      try { const result = await api.request(`/game-services/operations?limit=25&offset=${screen.offset || 0}`, { retries: 0 }); if (!active || scope !== version || screen.type !== "history") return;
        host.replaceChildren(countBar(result.counts)); if (!result.items.length) host.append(node("p", "Операций пока нет. После выполнения здесь появятся статус и результат.")); else host.append(...result.items.map(job => jobRow(job)));
        const controls = node("div", null, "game-service-pager"), offset = screen.offset || 0; if (offset > 0) controls.append(button("Назад", () => navigate({ type: "history", offset: Math.max(0, offset - 25) }, { replace: true }))); if (result.has_more) controls.append(button("Далее", () => navigate({ type: "history", offset: offset + 25 }, { replace: true }))); host.append(controls);
      } catch (problem) { if (active && scope === version) error(host, problem, () => void loadHistory()); }
    }
    async function render() {
      if (!active || !catalogue) return; host.removeAttribute("aria-busy");
      if (screen.type === "home") renderHome(); else if (screen.type === "category") renderCategory(); else if (screen.type === "form") renderForm(); else if (screen.type === "job") renderJob(); else if (screen.type === "history") await loadHistory();
    }
    async function load() {
      const scope = ++version; host.setAttribute("aria-busy", "true"); host.replaceChildren(node("p", "Загружаем услуги…", "game-service-loading"));
      try { const value = await api.request("/game-services", { retries: 0 }); if (!active || scope !== version) return; if (!Array.isArray(value.categories) || !Array.isArray(value.services)) throw new Error("Каталог услуг временно недоступен."); catalogue = value; await render(); }
      catch (problem) { if (active && scope === version) error(host, problem, () => void load()); }
      finally { if (scope === version) host.removeAttribute("aria-busy"); }
    }
    function setActive(view) {
      currentView = view; const next = view === "game-services"; if (active === next) return; active = next; ++version; stopPoll();
      if (active) { screen = { type: "home" }; stack = []; void load(); }
      else { eraseInputs(); if (!submitting) closeDialog(); host.replaceChildren(); catalogue = null; }
    }
    document.addEventListener("visibilitychange", () => { clearTimeout(pollTimer); pollTimer = null; if (!document.hidden && active && screen.type === "job") void refreshJob(); });
    root.addEventListener("pagehide", () => { eraseInputs(); stopPoll(); });
    function dismiss() { if (!dialog?.open) return false; closeDialog(); return true; }

    let adminData = null, adminScope = 0, adminOffset = 0, adminService = "", adminStatus = "";
    function mountAdmin() {
      if (document.getElementById("adminGameServices")) return; const tabs = document.querySelector(".admin-tabs"); if (!tabs) return;
      const tab = button("Игровые услуги", () => {}); tab.dataset.adminTab = "game-services"; tabs.append(tab);
      const panel = node("section", null, "game-services-admin"); panel.id = "adminGameServices"; panel.dataset.adminPanel = "game-services"; panel.hidden = true;
      panel.append(node("h2", "Игровые услуги"), node("p", "Настройки и права проверяет сервер. Неподключённые сетевые адаптеры недоступны для всех ролей."), node("div", null, "game-services-admin__content")); tabs.parentElement.append(panel);
    }
    async function loadAdmin() {
      mountAdmin(); const target = document.querySelector("#adminGameServices .game-services-admin__content"), scope = ++adminScope; target.replaceChildren(node("p", "Загрузка настроек…"));
      try { const value = await api.request("/admin/game-services", { retries: 0 }); if (scope !== adminScope) return; adminData = value; target.replaceChildren();
        const settings = node("section", null, "game-service-card"); settings.append(node("h3", "Настройки раздела"), node("p", `Состояние: ${value.settings.enabled ? "включён" : "отключён"}. Цена по умолчанию: ${number(value.settings.default_price_af)} AF. Для администраторов доступные операции выполняются бесплатно по решению сервера.`), button("Изменить настройки", () => editAdmin("settings", value.settings))); target.append(settings, countBar(value.counts));
        for (const service of value.services) { const card = node("article", null, "game-service-card"), configure = button("Настроить услугу", () => editAdmin("definition", service)); configure.disabled = service.control === true; card.append(node("h3", service.title), node("p", service.control ? "Служебное подключение · без оплаты, доступность зависит от общей настройки" : `${service.approved ? service.enabled ? "Включено" : "Отключено" : "Адаптер не подключён"} · ${service.price_override_af == null ? "Цена по умолчанию" : `${number(service.price_override_af)} AF`}`), node("small", service.disabled_reason || service.unavailable_reason || service.description), configure); target.append(card); }
        const history = node("section", null, "game-services-admin__history"); history.append(node("h3", "История операций")); const filters = node("div", null, "game-service-admin-filters"), services = node("select"), statuses = node("select"); services.setAttribute("aria-label", "Услуга в истории"); statuses.setAttribute("aria-label", "Статус операций");
        for (const [code, label] of [["", "Все услуги"], ...value.services.map(item => [item.code, item.title])]) { const option = node("option", label); option.value = code; services.append(option); } services.value = adminService;
        for (const [code, label] of [["", "Все статусы"], ...["queued", "running", "succeeded", "failed_released", "review_required"].map(code => [code, statusText(code)])]) { const option = node("option", label); option.value = code; statuses.append(option); } statuses.value = adminStatus;
        services.onchange = () => { adminService = services.value; adminOffset = 0; void loadAdminHistory(); }; statuses.onchange = () => { adminStatus = statuses.value; adminOffset = 0; void loadAdminHistory(); };
        filters.append(services, statuses, button("Обновить", () => void loadAdminHistory())); history.append(filters, node("div", null, "game-services-admin__operations")); target.append(history); await loadAdminHistory();
      } catch (problem) { if (scope === adminScope) error(target, problem, () => void loadAdmin()); }
    }
    async function loadAdminHistory() {
      const target = document.querySelector(".game-services-admin__operations"); if (!target) return; const scope = ++adminScope; target.replaceChildren(node("p", "Загрузка операций…"));
      try { const result = await api.request(`/admin/game-services/operations?${new URLSearchParams({ limit: 25, offset: adminOffset, ...(adminService ? { service_code: adminService } : {}), ...(adminStatus ? { status: adminStatus } : {}) })}`, { retries: 0 }); if (scope !== adminScope) return;
        target.replaceChildren(countBar(result.counts)); if (!result.items.length) target.append(node("p", "Операций с такими параметрами нет.")); else target.append(...result.items.map(job => jobRow(job, true)));
        const controls = node("div", null, "game-service-pager"); if (adminOffset > 0) controls.append(button("Назад", () => { adminOffset = Math.max(0, adminOffset - 25); void loadAdminHistory(); })); if (result.has_more) controls.append(button("Далее", () => { adminOffset += 25; void loadAdminHistory(); })); target.append(controls);
      } catch (problem) { if (scope === adminScope) error(target, problem, () => void loadAdminHistory()); }
    }
    function showAdminResult(job) { const el = modal("Результат игровой услуги"); el.append(node("p", `${job.title} · ${statusText(job.status)}`)); if (job.status === "succeeded") renderResult(el, job.result); else el.append(node("p", job.error_message || stageText(job.stage))); el.append(button("Понятно", () => el.close())); }
    function resolveAdminJob(job) {
      const el = modal("Разбор результата CPM1"); el.append(node("p", "Сначала проверьте фактический результат у игрового провайдера и обращение пользователя. Это решение завершит оплату из прежнего резерва либо вернёт резерв. Запрос в игру повторно не отправляется."));
      const outcomeLabel = node("label", "Решение"), outcome = node("select"), reasonLabel = node("label", "Причина и основание проверки"), reason = node("textarea"), checkedLabel = node("label", "Результат проверен, последствия для резерва понятны"), checked = node("input"), status = node("p", "", "game-service-error");
      for (const [value,text] of [["","Выберите решение"],["completed","Услуга выполнена — завершить оплату"],["refunded","Услуга не выполнена — вернуть резерв"]]) { const option = node("option",text); option.value = value; outcome.append(option); } outcome.required = true; outcomeLabel.append(outcome); reason.rows = 3; reason.minLength = 3; reason.maxLength = 1000; reasonLabel.append(reason); checked.type = "checkbox"; checkedLabel.append(checked);
      const requestId = createRequestId(); let command = null;
      const cancel = button("Отмена", () => { if (!submitting) el.close(); }), confirm = button("Подтвердить решение", async () => {
        if (submitting || (!command && (!outcome.value || reason.value.trim().length < 3 || !checked.checked))) { status.textContent = "Выберите решение, укажите основание и подтвердите проверку."; return; }
        command ||= { request_id: requestId, outcome: outcome.value, reason: reason.value.trim(), confirmed: true }; submitting = true; confirm.disabled = cancel.disabled = true; outcome.disabled = checked.disabled = true; reason.readOnly = true;
        try { const result = await api.request(`/admin/game-services/operations/${encodeURIComponent(job.id)}/resolve`, { method: "POST", body: JSON.stringify(command), retries: 0 }); submitting = false; el.close(); await loadAdminHistory(); notify(result.status === "succeeded" ? "Оплата завершена после ручного разбора." : "Резерв возвращён после ручного разбора."); }
        catch (problem) { status.textContent = problem.message || "Ответ не получен. Повтор использует ту же команду, без второй финансовой операции."; }
        finally { submitting = false; confirm.disabled = cancel.disabled = false; }
      }, "publish-button"); el.append(outcomeLabel,reasonLabel,checkedLabel,status,cancel,confirm);
    }
    function retryAdminJob(job) {
      const el = modal("Повторная проверка операции"), form = node("form"), label = node("label", "Причина повторной проверки"), reason = node("textarea"), feedback = node("p", "", "game-service-error");
      el.append(node("p", `${job.title} · #${String(job.id).slice(0, 8)}`), node("p", "Повторно выполнится только локальный анализ сохранённых данных. Новый резерв и повторная оплата не создаются."));
      reason.required = true; reason.minLength = 3; reason.maxLength = 1000; reason.rows = 3; label.append(reason); feedback.setAttribute("role", "status");
      const actions = node("div", null, "game-service-modal__actions"), cancel = button("Отмена", () => el.close()), submit = node("button", "Подтвердить проверку", "publish-button"); submit.type = "submit"; actions.append(cancel, submit); form.append(label, feedback, actions); el.append(form);
      let command = null; const requestId = createRequestId();
      form.onsubmit = async event => { event.preventDefault(); if (submitting) return; submitting = true; submit.disabled = true; cancel.disabled = true; feedback.textContent = "Отправляем команду…";
        command ||= { request_id: requestId, reason: reason.value.trim(), confirmed: true }; reason.readOnly = true;
        try { await api.request(`/admin/game-services/operations/${encodeURIComponent(job.id)}/retry`, { method: "POST", body: JSON.stringify(command), retries: 0 }); submitting = false; el.close(); await loadAdminHistory(); notify("Команда повторной проверки принята. Актуальный статус — в истории операций."); }
        catch (problem) { feedback.textContent = `${problem.message || "Не удалось подтвердить результат."} Повтор отправит тот же запрос без новой оплаты.`; if (problem.status === 422) { command = null; reason.readOnly = false; } }
        finally { submitting = false; submit.disabled = false; cancel.disabled = false; }
      };
    }
    function editAdmin(kind, value) {
      const el = modal(kind === "settings" ? "Настройки игровых услуг" : "Настройка услуги"), form = node("form"), enabledLabel = node("label", "Включено"), enabled = node("input"), priceLabel = node("label", kind === "settings" ? "Цена по умолчанию, AF" : "Индивидуальная цена, AF (пусто — по умолчанию)"), price = node("input"), reasonLabel = node("label", "Причина изменения"), reason = node("textarea"), feedback = node("p", "", "game-service-error");
      enabled.type = "checkbox"; enabled.checked = value.enabled === true; if (kind === "definition" && value.approved !== true) { enabled.checked = false; enabled.disabled = true; el.append(node("p", "Сетевой адаптер ещё не подключён и не проверен. Включение пока недоступно для всех ролей.")); }
      enabledLabel.append(enabled); price.type = "number"; price.min = "0.01"; price.max = "1000000"; price.step = "0.01"; price.value = kind === "settings" ? String(value.default_price_af) : value.price_override_af == null ? "" : String(value.price_override_af); price.required = kind === "settings"; priceLabel.append(price); reason.required = true; reason.minLength = 3; reason.maxLength = 1000; reason.rows = 3; reasonLabel.append(reason);
      const actions = node("div", null, "game-service-modal__actions"), cancel = button("Отмена", () => el.close()), submit = node("button", "Подтвердить изменение", "publish-button"); submit.type = "submit"; actions.append(cancel, submit); form.append(enabledLabel, priceLabel, reasonLabel, feedback, actions); el.append(form); const requestId = createRequestId();
      form.onsubmit = async event => { event.preventDefault(); if (submitting) return; submitting = true; submit.disabled = true; cancel.disabled = true; feedback.textContent = "Сохраняем…";
        const payload = { enabled: enabled.checked, confirmed: true, reason: reason.value.trim(), request_id: requestId }; if (kind === "settings") payload.default_price_af = Number(price.value); else payload.price_override_af = price.value === "" ? null : Number(price.value);
        try { await api.request(kind === "settings" ? "/admin/game-services/settings" : `/admin/game-services/definitions/${encodeURIComponent(value.code)}`, { method: "PUT", body: JSON.stringify(payload), retries: 0 }); submitting = false; el.close(); await loadAdmin(); notify("Настройки игровых услуг сохранены в журнале."); }
        catch (problem) { feedback.textContent = problem.message || "Не удалось сохранить настройки."; }
        finally { submitting = false; submit.disabled = false; cancel.disabled = false; }
      };
    }
    return { setActive, back, dismiss, mountAdmin, loadAdmin };
  }
  root.AutoFlowGameServices = { create, validateParameters, resultPresentation, statusText };
  if (typeof module === "object" && module.exports) module.exports = { validateParameters, resultPresentation, statusText, MAX_JSON_BYTES };
})(typeof window === "object" ? window : globalThis);
