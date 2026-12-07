// Production UI + signed API + PostgreSQL. Only the EXTERNAL game provider is a fixture.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base=process.env.GAME_CPM1_TEST_URL;
if(!base||new URL(base).hostname!=='127.0.0.1')throw Error('Dedicated localhost fixture required');
const evidence=path.join(__dirname,'evidence/game-cpm1-live');
(async()=>{
 fs.mkdirSync(evidence,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.CI?{}:{channel:'msedge'})});
 try{
  for(const [role,auth,width] of [['user',process.env.GAME_CPM1_USER_AUTH,390],['admin',process.env.GAME_CPM1_ADMIN_AUTH,430]]){
   const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true}),admin=role==='admin';
   await context.route('https://telegram.org/**',route=>route.fulfill({contentType:'text/javascript',body:''}));
   await context.addInitScript(auth=>{window.Telegram={WebApp:{initData:auth,platform:'ios',ready(){},expand(){},onEvent(){},offEvent(){},BackButton:{show(){},hide(){},onClick(){},offClick(){}},HapticFeedback:{impactOccurred(){},notificationOccurred(){}},safeAreaInset:{top:24,bottom:34},contentSafeAreaInset:{top:12,bottom:0}}};},auth);
   const page=await context.newPage(),errors=[],writes=[],logins=[];page.setDefaultTimeout(30000);
   page.on('pageerror',error=>errors.push(error.message));
   page.on('request',request=>{const url=new URL(request.url());if(request.method()==='POST'&&url.pathname==='/api/game-services/operations')writes.push(request.postDataJSON());if(request.method()==='POST'&&url.pathname==='/api/game-services/connections')logins.push(request.postDataJSON().request_id);});
   const open=async()=>{await page.locator('.bottom-nav [data-nav-target="more"]').click();await page.locator('[data-more-services]').click();await page.locator('[data-game-category="account"]').waitFor();};
   await page.goto(base+'/?view=more');await open();
   await page.locator('[data-game-category="account"]').click();await page.locator('[data-game-service="account_login"] button').click();
   let dialog=page.getByRole('dialog',{name:'Подключить CPM1'});
   await dialog.locator('input[name="game_email"]').fill('own@example.test');
   await dialog.locator('input[name="game_password"]').fill('WRONG_PASSWORD');
   await dialog.getByRole('button',{name:'Подключить аккаунт',exact:true}).click();
   await dialog.locator('.game-service-error').filter({hasText:'Не удалось войти'}).waitFor();
   assert.equal(await dialog.locator('input[name="game_password"]').inputValue(),'');
   await dialog.locator('input[name="game_password"]').fill('SYNTHETIC_LOGIN_PASSWORD');
   await page.screenshot({path:path.join(evidence,`${role}-connection-${width}.png`)});
   await dialog.getByRole('button',{name:'Подключить аккаунт',exact:true}).click();await dialog.waitFor({state:'hidden'});
   assert.equal(logins.length,2);assert.notEqual(logins[0],logins[1],'Known rejected credentials must use a fresh request identity');
   assert.equal(writes.length,0,'Authentication never charges AF');
   await page.locator('.bottom-nav [data-nav-target="profile"]').click();await open();
   await page.locator('[data-game-category="economy"]').click();await page.locator(`[data-game-service="${admin?'economy_coins':'economy_money'}"] button`).click();
   await page.locator('select[name="connection_id"] option').waitFor({state:'attached'});await page.locator('input[name="value"]').fill('1234');
   assert.equal(await page.locator('input[name="value"]').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),16);
   await page.getByRole('button',{name:'Проверить расчёт',exact:true}).click();dialog=page.getByRole('dialog',{name:'Подтверждение услуги'});
   const execute=dialog.getByRole('button',{name:admin?'Выполнить бесплатно':'Выполнить за 10 AF',exact:true});await execute.waitFor();
   assert.match(await dialog.innerText(),/Игровой аккаунт: o\*\*\*@example\.test/);
   await page.screenshot({path:path.join(evidence,`${role}-quote-${width}.png`)});
   await execute.evaluate(button=>{button.click();button.click();});
   await page.locator('.game-service-status--succeeded').waitFor();
   assert.match(await page.locator('.game-service-job').innerText(),/CPM Test/);assert.match(await page.locator('.game-service-job').innerText(),/1\s?234/);
   assert.equal(writes.length,1);await page.waitForFunction(expected=>document.querySelector('.header-balance [data-balance]').textContent===expected,admin?'0.00':'90.00');assert.equal(await page.locator('.header-balance [data-balance]').innerText(),admin?'0.00':'90.00');
   assert(!(await page.locator('#gameServicesContent').innerText()).includes('SYNTHETIC'));
   assert.equal(await page.evaluate(()=>Object.values(localStorage).some(value=>/SYNTHETIC|own@example/.test(value))),false);
   await page.screenshot({path:path.join(evidence,`${role}-result-${width}.png`),fullPage:true});
   await page.reload();await open();await page.locator('[data-game-category="history"]').click();await page.locator('.game-service-history-row button').click();await page.locator('.game-service-status--succeeded').waitFor();
   assert.equal(writes.length,1);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
   console.log(`PASS CPM1 ${role} ${width}px: rejected password correction, real auth/AF API/DB, provider contract fixture, quote, one execution, verified result, private inputs cleared, history/reload`);
   await context.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
