// Real production UI/API/worker with disposable PostgreSQL supplied by pytest.
// Only Telegram WebView capabilities are simulated. No game calls or live money.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.GAME_SERVICES_TEST_URL;
if (!base || new URL(base).hostname !== '127.0.0.1') throw new Error('Disposable localhost harness required');
const evidence = path.join(__dirname, 'evidence/game-services-live');
const raw = JSON.stringify({
  password: 'SYNTHETIC_PRIVATE_PASSWORD', account_uid: 'SYNTHETIC_PRIVATE_ACCOUNT',
  cars: [{ CarID: 7, Name: 'Uploaded model', Vynils: [], token: 'SYNTHETIC_PRIVATE_TOKEN' },
         { CarID: 8, Name: 'Another uploaded model', Vynils: [1] }],
});

(async () => {
  fs.mkdirSync(evidence, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.CI ? {} : { channel: 'msedge' }) });
  try {
    for (const [role, auth, width] of [
      ['user', process.env.GAME_SERVICES_USER_AUTH, 390],
      ['admin', process.env.GAME_SERVICES_ADMIN_AUTH, 430],
    ]) {
      assert(auth, `Signed ${role} authentication required`);
      const admin = role === 'admin', expectedBalance = admin ? '0.00' : '90.00';
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
      // The Telegram script is replaced only because these are signed test identities,
      // not a real Telegram WebView. No /api route is intercepted or fulfilled.
      await context.route('https://telegram.org/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
      await context.addInitScript(auth => {
        window.Telegram = { WebApp: { initData: auth, platform: 'ios', ready() {}, expand() {}, onEvent() {}, offEvent() {},
          BackButton: { show() {}, hide() {}, onClick() {}, offClick() {} },
          HapticFeedback: { impactOccurred() {}, notificationOccurred() {} },
          safeAreaInset: { top: 24, bottom: 34 }, contentSafeAreaInset: { top: 12, bottom: 0 } } };
      }, auth);
      const page = await context.newPage(), errors = [], writes = [], gameRequests = [];
      page.setDefaultTimeout(30000);
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => {
        const url = new URL(request.url());
        if (url.pathname === '/api/game-services/operations' && request.method() === 'POST') writes.push(request.postDataJSON());
        if (url.origin !== new URL(base).origin && !url.hostname.endsWith('telegram.org')) gameRequests.push(url.hostname);
      });
      const openServices = async () => {
        await page.locator('.bottom-nav [data-nav-target="more"]').click();
        await page.locator('[data-more-services]').click();
        await page.locator('[data-game-category="garage"]').waitFor();
      };
      const quoteResponse = () => page.waitForResponse(response =>
        new URL(response.url()).pathname === '/api/game-services/quote' && response.request().method() === 'POST');
      await page.goto(`${base}/?view=more`);
      await page.locator('[data-view="more"]').waitFor({ state: 'visible' });
      await openServices();
      assert.equal(await page.locator('.game-service-category').count(), 7);
      await page.locator('[data-game-category="garage"]').click();
      await page.locator('[data-game-service="garage_inspect"] button').click();
      await page.locator('textarea[name="garage_json"]').fill(raw);
      assert.equal(await page.locator('textarea[name="garage_json"]').evaluate(el => parseFloat(getComputedStyle(el).fontSize)), 16);
      let responsePromise = quoteResponse();
      await page.getByRole('button', { name: 'Проверить расчёт', exact: true }).click();
      const response = await responsePromise;
      assert.equal(response.status(), 200);
      const quote = await response.json();
      assert.equal(Number(quote.price_af), admin ? 0 : 10);
      assert.equal(quote.admin_free, admin);
      assert.equal(quote.can_execute, true);
      assert.equal(Number(quote.funding.purchased), admin ? 0 : 10);
      if (admin) assert.equal(quote.available_af, null, 'Free operations never require a wallet balance');
      let dialog = page.getByRole('dialog', { name: 'Подтверждение услуги' });
      const action = admin ? 'Выполнить бесплатно' : 'Выполнить за 10 AF';
      await dialog.getByRole('button', { name: action, exact: true }).waitFor();
      assert.equal(writes.length, 0, 'Quote and opening confirmation never execute or reserve');
      await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
      assert.equal(writes.length, 0, 'Cancel never submits a financial command');
      responsePromise = quoteResponse();
      await page.getByRole('button', { name: 'Проверить расчёт', exact: true }).click();
      assert.equal((await responsePromise).status(), 200);
      dialog = page.getByRole('dialog', { name: 'Подтверждение услуги' });
      const execute = dialog.getByRole('button', { name: action, exact: true });
      await execute.waitFor();
      await page.screenshot({ path: path.join(evidence, `${role}-quote-${width}.png`) });
      const createdResponse = page.waitForResponse(response =>
        new URL(response.url()).pathname === '/api/game-services/operations' && response.request().method() === 'POST');
      await execute.evaluate(button => { button.click(); button.click(); });
      const created = await createdResponse;
      assert.equal(created.status(), 200);
      const job = await created.json();
      assert.equal(Number(job.price_af), admin ? 0 : 10);
      assert.equal(job.admin_free, admin);
      await page.locator('.game-service-status--succeeded').waitFor();
      assert.equal(await page.locator('.game-service-cars li').count(), 2);
      assert.equal(await page.locator('.game-service-job').getAttribute('data-game-job'), job.id);
      assert(!(await page.locator('#gameServicesContent').innerText()).includes('SYNTHETIC_PRIVATE'));
      await page.waitForFunction(expected => document.querySelector('.header-balance [data-balance]').textContent === expected, expectedBalance);
      assert.equal(writes.length, 1, 'Double tap executes and reserves only once');
      await page.screenshot({ path: path.join(evidence, `${role}-result-${width}.png`), fullPage: true });
      await page.locator('.game-service-job').getByRole('button', { name: 'История операций', exact: true }).click();
      await page.locator('.game-service-history-row').waitFor();
      assert.equal(await page.locator('.game-service-history-row').count(), 1);
      await page.locator('.game-service-history-row button').click();
      await page.locator('.game-service-status--succeeded').waitFor();
      assert.equal(await page.locator('.game-service-cars li').count(), 2);
      // Leave services, return and reload: results are server history, not in-memory mocks.
      await page.locator('.bottom-nav [data-nav-target="profile"]').click();
      await page.locator('[data-view="profile"]').waitFor({ state: 'visible' });
      await openServices();
      await page.locator('[data-game-category="history"]').click();
      await page.locator('.game-service-history-row').waitFor();
      await page.reload();
      await openServices();
      await page.locator('[data-game-category="history"]').click();
      await page.locator('.game-service-history-row').waitFor();
      assert.equal(await page.locator('.game-service-history-row').count(), 1);
      await page.locator('.game-service-history-row button').click();
      await page.locator('.game-service-status--succeeded').waitFor();
      assert.equal(await page.locator('.game-service-job').getAttribute('data-game-job'), job.id);
      assert.equal(await page.locator('.game-service-cars li').count(), 2);
      assert.equal(await page.locator('.header-balance [data-balance]').innerText(), expectedBalance);
      assert.equal(writes.length, 1, 'Opening history, navigation and reload do not create another operation');
      assert.equal(await page.evaluate(() => Object.values(localStorage).some(value => String(value).includes('SYNTHETIC_PRIVATE'))), false);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      assert.deepEqual(gameRequests, [], 'No external game requests are made');
      console.log(`PASS real ${role} ${width}px: signed quote, cancel, ${admin ? '0 AF' : '10 AF'}, one POST after double tap, worker result, navigation, history, reload, private data excluded`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
