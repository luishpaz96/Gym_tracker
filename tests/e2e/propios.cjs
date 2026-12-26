// Playwright: crear un ejercicio propio y capturar un alimento a mano (Mis alimentos).
// Uso: NODE_PATH=$(npm root -g) node tests/e2e/propios.cjs
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-cx-')); const app = path.join(tmp, 'app');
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
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'M'); await p.fill('[name=height_cm]', '175'); await p.fill('[name=weight_kg]', '80'); await p.fill('[name=goal_weight_kg]', '78'); await p.selectOption('[name=days_per_week]', '3'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForTimeout(600);
  // 1) Ejercicio propio desde el buscador
  await p.click('text=Empezar entrenamiento'); await p.waitForSelector('.sheet');
  await p.locator('.sheet input[type=search]').fill('Remo Meadows'); await p.waitForTimeout(250);
  const cbtn = await p.locator('[data-testid=cx-create]').innerText();
  check('sin resultados ofrece crearlo', /Crear "Remo Meadows"/.test(cbtn), cbtn);
  await p.click('[data-testid=cx-create]'); await p.waitForSelector('[data-testid=cx-name]');
  check('nombre prellenado', (await p.inputValue('[data-testid=cx-name]')) === 'Remo Meadows');
  await p.click('[data-testid=cx-save]'); await p.waitForTimeout(150);
  await p.screenshot({ path: '/tmp/bm/cx-form.png' }).catch(() => {});
  check('pide músculo principal', /principal/.test(await p.locator('.cx-form .field-err').innerText()));
  await p.selectOption('[data-testid=cx-primary]', 'dorsales'); await p.click('[data-testid=cx-sec-biceps]'); await p.click('[data-testid=cx-sec-espalda_media]');
  await p.selectOption('[data-testid=cx-equipment]', 'Barra');
  await p.click('[data-testid=cx-save]'); await p.waitForTimeout(400);
  check('queda seleccionado', /Agregar 1 ejercicio/.test(await p.locator('.sheet-bar .btn').innerText()));
  check('aparece en Mis ejercicios', (await p.locator('.picker-list h3', { hasText: 'Mis ejercicios' }).count()) === 1);
  await p.click('.sheet-bar .btn'); await p.waitForTimeout(400);
  check('agregado al entrenamiento', (await p.locator('.ex-head strong').allTextContents()).includes('Remo Meadows'));
  if (!(await p.locator('.ex.open').count())) await p.locator('.ex-head').first().click();
  const sets = p.locator('.ex.open .set');
  for (let i = 0; i < 3; i++) { await sets.nth(i).locator('input').nth(0).fill('50'); await sets.nth(i).locator('input').nth(1).fill('10'); await sets.nth(i).locator('.done-btn').click(); await p.waitForTimeout(120); }
  while (await p.locator('.ex.open .set').count() > 3) { await p.locator('.ex.open .set').nth(3).locator('.icon-btn').click(); await p.click('text=Quitar serie'); await p.waitForTimeout(120); }
  await p.click('text=Terminar'); await p.waitForTimeout(900);
  if (await p.locator('.modal .btn.primary, .dialog .btn.primary').count()) { await p.locator('.modal .btn.primary, .dialog .btn.primary').first().click(); await p.waitForTimeout(900); }
  check('volumen 1,500 kg', /1[,.\s]?500 kg/.test(await p.locator('main').textContent()));
  // Cuenta en el mapa: dorsales con 3 series
  await p.evaluate(() => { location.hash = '#/summary'; }); await p.waitForTimeout(800);
  if (await p.locator('button', { hasText: /^Espalda$|Posterior/ }).count()) await p.locator('button', { hasText: /^Espalda$|Posterior/ }).first().click();
  await p.waitForTimeout(300);
  const dors = await p.evaluate(() => [...document.querySelectorAll('.bodymap [data-muscle=dorsales]')].map((g) => g.getAttribute('aria-label') || '').join(' ') + ' | ' + (document.querySelector('main')?.textContent.match(/Dorsales[^A-Z]{0,40}/) || [''])[0]);
  check('dorsales cuentan en el mapa', /3 de \d+ series|Dorsales\D{0,10}3/.test(dors), dors);
  // Biblioteca: aparece con "Mío", se edita y se elimina
  await p.evaluate(() => { location.hash = '#/biblioteca'; }); await p.waitForTimeout(500);
  await p.fill('input[type=search]', 'meadows'); await p.waitForTimeout(250);
  check('Biblioteca: Mío', (await p.locator('.badge-mine').count()) === 1);
  await p.locator('.pick', { hasText: 'Remo Meadows' }).click(); await p.waitForSelector('[data-testid=cx-edit]');
  await p.click('[data-testid=cx-edit]'); await p.waitForSelector('[data-testid=cx-name]');
  await p.fill('[data-testid=cx-name]', 'Remo Meadows con barra'); await p.click('[data-testid=cx-save]'); await p.waitForTimeout(500);
  await p.fill('input[type=search]', 'meadows'); await p.waitForTimeout(250);
  check('editado', (await p.locator('.pick', { hasText: 'Remo Meadows con barra' }).count()) === 1);
  await p.locator('.pick', { hasText: 'Remo Meadows con barra' }).click(); await p.click('[data-testid=cx-edit]'); await p.click('[data-testid=cx-delete]');
  await p.locator('.modal .btn.danger').last().click(); await p.waitForTimeout(500);
  await p.fill('input[type=search]', 'meadows'); await p.waitForTimeout(250);
  check('eliminado de la lista', (await p.locator('.pick', { hasText: 'Remo Meadows' }).count()) === 0);
  await p.evaluate(() => { location.hash = '#/summary'; }); await p.waitForTimeout(800);
  const hist = await p.locator('main').textContent();
  check('historial lo conserva', /Remo Meadows con barra/.test(hist) || (await p.evaluate(() => document.querySelector('.bodymap [data-muscle=dorsales]')?.getAttribute('aria-label') || '')).includes('3'));
  // 2) Alimento a mano, por porción
  await p.evaluate(() => { location.hash = '#/comida'; }); await p.waitForTimeout(700);
  await p.locator('button', { hasText: /^\+?\s*Agregar/ }).first().click(); await p.waitForSelector('[data-testid=manual-open]');
  await p.screenshot({ path: '/tmp/bm/add-menu.png' }).catch(() => {});
  await p.click('[data-testid=manual-open]'); await p.waitForSelector('[data-testid=manual-basis]');
  check('sin campo de código de barras', (await p.locator('[data-field=barcode]').count()) === 0);
  await p.click('[data-testid=manual-basis] [data-b=porcion]'); await p.screenshot({ path: '/tmp/bm/manual-form.png' }).catch(() => {});
  await p.fill('[data-field=name]', 'Tamal de rajas de mi tía');
  await p.fill('[data-field=kcal]', '300'); await p.fill('[data-field=p]', '8'); await p.fill('[data-field=c]', '40'); await p.fill('[data-field=f]', '12');
  await p.click('[data-testid=product-only-save]'); await p.waitForTimeout(200);
  check('por porción pide gramos', /gramos/.test(await p.locator('.field-err').allInnerTexts().then((a) => a.join(' '))));
  await p.fill('[data-field=serving_g]', '150'); await p.fill('[data-field=serving_name]', 'tamal');
  await p.click('[data-testid=product-only-save]'); await p.waitForTimeout(600);
  const mine = await p.locator('.sheet .list').innerText();
  check('queda en Mis alimentos, convertido a 100 g (200 kcal, P 5.3)', /Tamal de rajas de mi tía/.test(mine) && /200 kcal · P 5\.3 g/.test(mine), mine.slice(0, 160));
  await p.click('[data-testid=ufood-edit]'); await p.waitForSelector('[data-testid=product-delete]');
  check('editar trae los datos', (await p.inputValue('[data-field=kcal]')) === '200');
  await p.fill('[data-field=name]', 'Tamal de rajas'); await p.click('[data-testid=product-only-save]'); await p.waitForTimeout(600);
  check('editado sin duplicar', (await p.locator('.sheet .list li', { hasText: 'Tamal' }).count()) === 1 && /Tamal de rajas/.test(await p.locator('.sheet .list').innerText()));
  await p.locator('.sheet .pick', { hasText: 'Tamal de rajas' }).click(); await p.waitForTimeout(400);
  await p.screenshot({ path: '/tmp/bm/log-entry.png' }).catch(() => {});
  const save = p.locator('.sheet .btn.primary, .modal .btn.primary').last(); await save.click(); await p.waitForTimeout(700);
  check('registrado en la comida', /Tamal de rajas/.test(await p.locator('main').textContent()));
  check('sin errores', errs.length === 0, errs.join(' | '));
  await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch(async (e) => { console.error(e); srv.kill(); process.exit(1); });
