// E2E: "Agregar a mi entrenamiento" desde la ficha del ejercicio (botón de reproducir) en Track, sin cerrarla antes.
// Uso: NODE_PATH=$(npm root -g) node tests/e2e/techadd.cjs
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-tadd-')); const app = path.join(tmp, 'app');
execSync(`mkdir -p ${app} && cd ${repo} && tar cf - --exclude=.git --exclude=data/src --exclude=tests . | tar xf - -C ${app}`);
fs.mkdirSync(`${app}/tools`, { recursive: true }); fs.copyFileSync(`${repo}/tools/build_sw_manifest.py`, `${app}/tools/build_sw_manifest.py`);
fs.copyFileSync(`${repo}/tests/e2e/fake-sb.js`, `${app}/js/fake-sb.js`);
let html = fs.readFileSync(`${app}/index.html`, 'utf8'); html = html.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="js/fake-sb.js"></script>'); fs.writeFileSync(`${app}/index.html`, html);
fs.writeFileSync(`${app}/js/config.js`, "export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=false;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8794/';export const isConfigured=()=>true;");
execSync(`cd ${app} && python3 tools/build_sw_manifest.py`);
const srv = spawn('python3', ['-m', 'http.server', '8794'], { cwd: app, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(800);
  const b = await pw.chromium.launch(); const errs = []; let ok = true;
  const check = (name, cond, extra = '') => { console.log(cond ? 'OK  ' : 'FAIL', name, extra); if (!cond) ok = false; };
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8794/index.html#/track'); await p.waitForSelector('[name=age], .nav-item');
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'F'); await p.fill('[name=height_cm]', '165'); await p.fill('[name=weight_kg]', '60'); await p.fill('[name=goal_weight_kg]', '58'); await p.selectOption('[name=days_per_week]', '4'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForTimeout(600);
  const openEx = async (i) => { await p.locator('.ex-head').nth(i).click(); await p.waitForTimeout(200); };
  const names = async () => (await p.locator('.ex-head strong').allInnerTexts()).map((t) => t.trim());
  // 1) Antes de empezar: desde la rutina recomendada
  await p.waitForSelector('.routine .play-btn, .list-item .play-btn');
  const recName = (await p.locator('.list-item').filter({ has: p.locator('.play-btn') }).first().locator('strong').first().innerText()).trim();
  await p.locator('.list-item .play-btn').first().click(); await p.waitForSelector('[data-testid=tech-add]');
  const order = await p.locator('#modal-root .tech > *').evaluateAll((xs) => xs.map((x) => x.getAttribute('data-testid') || x.tagName));
  check('botón arriba, justo bajo la animación', order[1] === 'tech-add', order.slice(0, 3).join(','));
  await p.screenshot({ path: path.join(tmp, 'ficha.png') });
  await p.click('[data-testid=tech-add]'); await p.waitForSelector('.ex-head');
  check('se agrega y empieza la sesión', JSON.stringify(await names()) === JSON.stringify([recName]), JSON.stringify(await names()));
  check('la ficha se cerró', (await p.locator('#modal-root .modal').count()) === 0);
  // 2) Ya en la sesión: la ficha lo indica
  await p.locator('.ex-head').first().locator('.play-btn').click().catch(async () => { await p.locator('.play-btn').first().click(); });
  await p.waitForSelector('[data-testid=tech-added], [data-testid=tech-add]');
  check('si ya está, dice "Ya está en tu entrenamiento"', (await p.locator('[data-testid=tech-added]').count()) === 1);
  await p.click('[data-testid=tech-added]'); await sleep(400);
  check('"Ver" cierra la ficha y abre su tarjeta', (await p.locator('#modal-root .modal').count()) === 0 && (await p.locator(`.card.ex.open[data-ex]`).count()) === 1);
  // 3) Desde el buscador: agrega ese ejercicio junto con lo ya seleccionado y cierra el buscador
  await p.click('text=Agregar ejercicio'); await p.waitForSelector('.sheet');
  await p.fill('.sheet input[type=search]', 'curl'); await sleep(300);
  const rows = p.locator('.picker-list .list-item');
  const selName = (await rows.nth(0).locator('strong').innerText()).trim(), viewName = (await rows.nth(1).locator('strong').innerText()).trim();
  await rows.nth(0).locator('.pick').click();
  await rows.nth(1).locator('.play-btn').click(); await p.waitForSelector('[data-testid=tech-add]');
  await p.click('[data-testid=tech-add]'); await sleep(500);
  const n3 = await names();
  check('desde el buscador: agrega el de la ficha y el seleccionado', n3.includes(selName) && n3.includes(viewName) && n3.length === 3, JSON.stringify(n3));
  check('el buscador se cerró', (await p.locator('.sheet-root').count()) === 0);
  // 4) Regresión: Track se vuelve a dibujar (p. ej. al sincronizar), quitas un ejercicio y la ficha NO debe decir "Ya está"
  await p.evaluate(() => window.dispatchEvent(new CustomEvent('gt:unavailable'))); await sleep(800);
  await p.evaluate(() => window.dispatchEvent(new CustomEvent('gt:unavailable'))); await sleep(800);
  await p.locator('.ex-head').filter({ hasText: viewName }).first().click(); await sleep(200);
  await p.locator('button:has-text("Quitar ejercicio")').first().click(); await sleep(300);
  if (await p.locator('#modal-root .modal').count()) { await p.locator('#modal-root button:has-text("Quitar")').last().click(); await sleep(300); }
  check('se quitó de la sesión', !(await names()).includes(viewName), JSON.stringify(await names()));
  await p.click('text=Agregar ejercicio'); await p.waitForSelector('.sheet'); await p.fill('.sheet input[type=search]', viewName); await sleep(300);
  await p.locator('.picker-list .list-item').filter({ hasText: viewName }).first().locator('.play-btn').click();
  await p.waitForSelector('[data-testid=tech-add], [data-testid=tech-added]');
  check('tras volver a dibujar y quitarlo, la ficha ofrece agregarlo (no dice "Ya está")', (await p.locator('[data-testid=tech-add]').count()) === 1);
  await p.click('[data-testid=tech-add]'); await sleep(500);
  check('y lo agrega de nuevo', (await names()).includes(viewName));
  // 5) También en la ruta #/hoy (alias de Track)
  await p.evaluate(() => { location.hash = '#/hoy'; }); await p.waitForSelector('.ex-head');
  await p.locator('main .play-btn').first().click(); await p.waitForSelector('#modal-root .tech');
  check('en #/hoy también aparece', (await p.locator('[data-testid=tech-add], [data-testid=tech-added]').count()) === 1);
  await p.keyboard.press('Escape'); await sleep(300);
  // 6) Regresión (lo que reportó el usuario): al TERMINAR la sesión, sus ejercicios ya no cuentan como "en tu entrenamiento"
  await p.locator('.ex-head').first().click(); await sleep(200);
  const inputs = p.locator('.set').first().locator('input');
  await inputs.nth(0).fill('40'); await inputs.nth(1).fill('10'); await sleep(200);
  const doneBtn = p.locator('.set').first().locator('button[aria-label*="Marcar"], .set-done, .done-btn').first(); if (await doneBtn.count()) await doneBtn.click().catch(() => {});
  await p.click('button:has-text("Terminar")'); await p.waitForSelector('text=Sesión guardada');
  await p.locator('main .play-btn').first().click().catch(() => {});
  if (!(await p.locator('#modal-root .tech').count())) { await p.evaluate(() => { location.hash = '#/track'; }); await sleep(600); await p.locator('main .play-btn').first().click(); }
  await p.waitForSelector('#modal-root .tech');
  check('tras terminar, la ficha NO dice "Ya está en tu entrenamiento"', (await p.locator('[data-testid=tech-added]').count()) === 0 && (await p.locator('[data-testid=tech-add]').count()) === 1);
  await p.keyboard.press('Escape'); await sleep(300);
  // 7) Fuera de Track (Biblioteca) no aparece
  await p.evaluate(() => { location.hash = '#/biblioteca'; }); await p.waitForSelector('.list-item .play-btn');
  await p.locator('.list-item .play-btn').first().click(); await p.waitForSelector('#modal-root .tech');
  check('en Biblioteca no aparece', (await p.locator('[data-testid=tech-add], [data-testid=tech-added]').count()) === 0);
  // Switch Gym / Casa: Biblioteca y buscador de ejercicios
  await p.keyboard.press('Escape'); await sleep(200);
  await p.evaluate(() => { location.hash = '#/biblioteca'; }); await p.waitForSelector('[data-testid=where-switch]');
  const cnt = async () => +((await p.locator('main p[aria-live]').innerText()).match(/^\d+/) || [0])[0];
  check('Biblioteca: En el gym muestra todo el catálogo', (await cnt()) === 282, String(await cnt()));
  await p.click('[data-testid=where-switch] [data-where=casa]'); await sleep(200);
  check('Biblioteca: En casa muestra 111', (await cnt()) === 111, String(await cnt()));
  await p.fill('main input[type=search]', 'sentadilla'); await sleep(250);
  const homeTxt = await p.locator('main .list').innerText();
  check('En casa: sentadilla goblet sí, con barra no', /Sentadilla goblet/.test(homeTxt) && !/Sentadilla con barra/.test(homeTxt));
  await p.screenshot({ path: path.join(tmp, 'casa.png') });
  await p.reload(); await p.waitForSelector('[data-testid=where-switch]');
  check('se recuerda al recargar', (await p.locator('[data-testid=where-switch] [data-where=casa]').getAttribute('aria-pressed')) === 'true');
  await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForSelector('text=/Empezar entrenamiento|Agregar ejercicio/');
  await p.locator('button', { hasText: /Empezar entrenamiento|Agregar ejercicio/ }).first().click(); await p.waitForSelector('.sheet [data-testid=where-switch]');
  check('buscador de Track usa el mismo switch (En casa)', (await p.locator('.sheet [data-testid=where-switch] [data-where=casa]').getAttribute('aria-pressed')) === 'true' && /para casa/.test(await p.locator('.sheet').innerText()));
  await p.click('.sheet [data-testid=where-switch] [data-where=gym]'); await sleep(200);
  check('cambia a gym desde el buscador', /de gym \(282\)/.test(await p.locator('.sheet').innerText()));
  // Home gym (Cuenta): marcar equipo, ver qué comprar y que "En casa" use ese equipo
  await p.keyboard.press('Escape'); await sleep(200); if (await p.locator('.sheet-root').count()) await p.locator('.sheet-head button').first().click();
  await p.evaluate(() => { location.hash = '#/cuenta'; }); await p.waitForSelector('[data-testid=homegym-card]');
  check('Cuenta: Home gym con lo típico marcado', (await p.locator('[data-testid=eq-picker] .chip.on').count()) === 6);
  for (const id of ['banco', 'banco_declinable', 'barra_dominadas', 'barras_fondos', 'ligas']) await p.click(`[data-eq=${id}]`);
  const buy = await p.locator('[data-testid=buy-list]').innerText();
  check('solo mancuernas: recomienda primero el banco', /^Banco inclinable/.test(buy.trim()) && /Desbloquea \d+ ejercicios/.test(buy), buy.slice(0, 120));
  await p.locator('[data-testid=homegym-card]').screenshot({ path: path.join(tmp, 'homegym.png') });
  await p.click('[data-testid=eq-save]'); await sleep(600);
  await p.evaluate(() => { location.hash = '#/biblioteca'; }); await p.waitForSelector('[data-testid=where-switch]');
  await p.click('[data-testid=where-switch] [data-where=casa]'); await sleep(200); await p.fill('main input[type=search]', ''); await sleep(200);
  check('En casa ahora usa tu equipo (solo mancuernas: 68)', (await cnt()) === 68 && /tu home gym/.test(await p.locator('main p[aria-live]').innerText()), String(await cnt()));
  await p.reload(); await p.waitForSelector('[data-testid=where-switch]'); await sleep(300);
  check('el equipo se conserva al recargar', (await cnt()) === 68, String(await cnt()));
  check('sin errores', errs.length === 0, errs.join(' | '));
  console.log('capturas en', tmp);
  await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch(async (e) => { console.error(e); srv.kill(); process.exit(1); });
