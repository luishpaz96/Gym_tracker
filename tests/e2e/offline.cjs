// Playwright: la app se instala una vez con red; después, sin red, abre, registra entrenamiento y comida,
// y al volver la conexión la bandeja de salida se sube al Supabase simulado.
// Uso: NODE_PATH=$(npm root -g) node tests/e2e/offline.cjs [chromium|webkit]
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-off-')); const app = path.join(tmp, 'app');
execSync(`mkdir -p ${app} && cd ${repo} && tar cf - --exclude=.git --exclude=data/src --exclude=tests . | tar xf - -C ${app}`);
fs.mkdirSync(`${app}/tools`, { recursive: true }); fs.copyFileSync(`${repo}/tools/build_sw_manifest.py`, `${app}/tools/build_sw_manifest.py`);
fs.copyFileSync(`${repo}/tests/e2e/fake-sb.js`, `${app}/js/fake-sb.js`);
let html = fs.readFileSync(`${app}/index.html`, 'utf8'); html = html.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="js/fake-sb.js"></script>'); fs.writeFileSync(`${app}/index.html`, html);
fs.writeFileSync(`${app}/js/config.js`, "export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=false;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8791/';export const isConfigured=()=>true;");
execSync(`cd ${app} && python3 tools/build_sw_manifest.py`);
const srv = spawn('python3', ['-m', 'http.server', '8791'], { cwd: app, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(800);
  const kind = process.argv[2] || 'chromium'; const b = await pw[kind].launch(); const errs = []; let ok = true;
  const check = (name, cond, extra = '') => { console.log(cond ? 'OK  ' : 'FAIL', name, extra); if (!cond) ok = false; };
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' }); const p = await c.newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(e.message));
  const pill = async () => (await p.locator('.sync-pill').textContent()).trim();
  await p.goto('http://localhost:8791/index.html#/track'); await p.waitForSelector('[name=age], .nav-item');
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'F'); await p.fill('[name=height_cm]', '165'); await p.fill('[name=weight_kg]', '60'); await p.fill('[name=goal_weight_kg]', '58'); await p.selectOption('[name=days_per_week]', '4'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(async () => (await caches.keys()).some((k) => k.startsWith('gt-')), null, { timeout: 20000 });
  await p.waitForFunction(() => document.querySelector('.sync-pill')?.textContent.includes('Al día'), null, { timeout: 15000 });
  const cached = await p.evaluate(async () => { const k = (await caches.keys()).find((x) => x.startsWith('gt-') && x !== 'gt-media' && x !== 'gt-photos'); return (await (await caches.open(k)).keys()).length; });
  check('precaché completo', cached > 55, String(cached));
  check('indicador al día', (await pill()).includes('Al día'));
  // ---- sin conexión ----
  await c.setOffline(true); await p.reload(); await p.waitForSelector('.nav-item', { timeout: 15000 });
  check('abre sin red', true); await p.waitForFunction(() => document.querySelector('.sync-pill')?.textContent.includes('Sin conexión'));
  for (const r of ['track', 'comida', 'recetas', 'summary', 'biblioteca', 'cuenta']) {
    await p.evaluate((h) => { location.hash = '#/' + h; }, r); await p.waitForTimeout(700);
    check(`pantalla ${r} sin red`, (await p.locator('#view .banner.bad').count()) === 0 && (await p.locator('#view h1').count()) > 0);
  }
  await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForTimeout(500);
  await p.click('text=Empezar entrenamiento'); await p.waitForSelector('.sheet'); await p.locator('.picker-list .pick').first().click(); await p.click('.sheet-bar .btn'); await p.waitForTimeout(400);
  const s = p.locator('.set').first(); await s.locator('.step-btn').nth(1).click(); await s.locator('.step-btn').nth(1).click(); await s.locator('.step-btn').nth(3).click(); await s.locator('.step-btn').nth(3).click();
  await p.click('text=Terminar'); await p.waitForSelector('.grade-letter');
  await p.evaluate(() => { location.hash = '#/comida'; }); await p.waitForTimeout(700);
  await p.locator('.card.meal').first().locator('.chips.quick .chip').first().click(); await p.waitForTimeout(600);
  check('2 pendientes', (await pill()).includes('2 pend'), await pill());
  await p.reload(); await p.waitForSelector('.nav-item'); await p.waitForTimeout(800);
  check('pendientes sobreviven al recargar sin red', (await pill()).includes('2 pend'), await pill());
  const remoteBefore = await p.evaluate(() => JSON.parse(localStorage.getItem('fake_remote') || '{}'));
  check('remoto aún sin datos nuevos', !(remoteBefore.workouts || []).length && !(remoteBefore.food_logs || []).length);
  // ---- vuelve la conexión ----
  await c.setOffline(false); await p.waitForFunction(() => document.querySelector('.sync-pill')?.textContent.includes('Al día'), null, { timeout: 20000 });
  const remote = await p.evaluate(() => JSON.parse(localStorage.getItem('fake_remote') || '{}'));
  check('entrenamiento subido', (remote.workouts || []).length === 1 && (remote.sets || []).length >= 1, JSON.stringify((remote.sets || [])[0] || {}).slice(0, 80));
  check('comida subida', (remote.food_logs || []).length === 1);
  check('bandeja vacía', (await pill()).includes('Al día'));
  check('sin errores de página', errs.length === 0, errs.join('|'));
  await p.screenshot({ path: path.join(tmp, 'offline_done.png') }); console.log('captura', path.join(tmp, 'offline_done.png'));
  await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
