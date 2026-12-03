// Playwright: en Track, si cambias un ejercicio a lb, los siguientes (sin pesos escritos) y los que agregues quedan en lb.
// Uso: NODE_PATH=$(npm root -g) node tests/e2e/units.cjs
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-unit-')); const app = path.join(tmp, 'app');
execSync(`mkdir -p ${app} && cd ${repo} && tar cf - --exclude=.git --exclude=data/src --exclude=tests . | tar xf - -C ${app}`);
fs.mkdirSync(`${app}/tools`, { recursive: true }); fs.copyFileSync(`${repo}/tools/build_sw_manifest.py`, `${app}/tools/build_sw_manifest.py`);
fs.copyFileSync(`${repo}/tests/e2e/fake-sb.js`, `${app}/js/fake-sb.js`);
let html = fs.readFileSync(`${app}/index.html`, 'utf8'); html = html.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="js/fake-sb.js"></script>'); fs.writeFileSync(`${app}/index.html`, html);
fs.writeFileSync(`${app}/js/config.js`, "export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=false;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8792/';export const isConfigured=()=>true;");
execSync(`cd ${app} && python3 tools/build_sw_manifest.py`);
const srv = spawn('python3', ['-m', 'http.server', '8792'], { cwd: app, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(800);
  const b = await pw.chromium.launch(); const errs = []; let ok = true;
  const check = (name, cond, extra = '') => { console.log(cond ? 'OK  ' : 'FAIL', name, extra); if (!cond) ok = false; };
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8792/index.html#/track'); await p.waitForSelector('[name=age], .nav-item');
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'F'); await p.fill('[name=height_cm]', '165'); await p.fill('[name=weight_kg]', '60'); await p.fill('[name=goal_weight_kg]', '58'); await p.selectOption('[name=days_per_week]', '4'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForTimeout(600);
  const openEx = async (i) => { await p.locator('.ex-head').nth(i).click(); await p.waitForTimeout(200); };
  await p.click('text=Empezar entrenamiento'); await p.waitForSelector('.sheet');
  for (let k = 0; k < 3; k++) await p.locator('.picker-list .pick').nth(k).click();
  await p.click('.sheet-bar .btn'); await p.waitForTimeout(400);
  check('3 ejercicios', (await p.locator('.ex-head').count()) === 3);
  if (await p.locator('.unit-seg').count() === 0) await openEx(0);
  const first = await p.locator('.unit-seg .seg-btn.on').first().textContent();
  check('empieza en kg', first.trim() === 'kg', first);
  await p.locator('.unit-seg .seg-btn', { hasText: 'lb' }).first().click(); await p.waitForTimeout(200);
  await openEx(1); check('2.º ejercicio ya en lb', (await p.locator('.unit-seg .seg-btn.on').first().textContent()).trim() === 'lb');
  // escribe un peso en el 2.º y regresa a kg en el 3.º: el 2.º (con peso) no cambia
  await p.locator('.set').first().locator('.step-btn').nth(1).click();
  const w2 = await p.locator('.set').first().locator('input').first().inputValue();
  await openEx(2); check('3.º ejercicio ya en lb', (await p.locator('.unit-seg .seg-btn.on').first().textContent()).trim() === 'lb');
  await p.locator('.unit-seg .seg-btn', { hasText: 'kg' }).first().click(); await p.waitForTimeout(200);
  await openEx(1); check('2.º con peso escrito se queda en lb', (await p.locator('.unit-seg .seg-btn.on').first().textContent()).trim() === 'lb' && (await p.locator('.set').first().locator('input').first().inputValue()) === w2, w2);
  // agregar otro ejercicio: toma la última unidad (kg)
  await p.click('text=Agregar ejercicio'); await p.waitForSelector('.sheet'); await p.locator('.picker-list .pick').nth(5).click(); await p.click('.sheet-bar .btn'); await p.waitForTimeout(400);
  await openEx(3); check('ejercicio agregado usa la última unidad (kg)', (await p.locator('.unit-seg .seg-btn.on').first().textContent()).trim() === 'kg');
  await p.reload(); await p.waitForSelector('.ex-head'); await openEx(0); await openEx(0);
  check('se conserva al recargar (1.º en lb)', (await p.locator('.unit-seg .seg-btn.on').first().textContent()).trim() === 'lb');
  check('sin errores', errs.length === 0, errs.join(' | '));
  await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch(async (e) => { console.error(e); srv.kill(); process.exit(1); });
