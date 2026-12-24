// Playwright: ejercicios de peso corporal. El campo es "Lastre", la carga cuenta tu peso corporal y el historial lo muestra como PC + lastre.
// Uso: NODE_PATH=$(npm root -g) node tests/e2e/bodyweight.cjs
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-bw-')); const app = path.join(tmp, 'app');
execSync(`mkdir -p ${app} && cd ${repo} && tar cf - --exclude=.git --exclude=data/src --exclude=tests . | tar xf - -C ${app}`);
fs.mkdirSync(`${app}/tools`, { recursive: true }); fs.copyFileSync(`${repo}/tools/build_sw_manifest.py`, `${app}/tools/build_sw_manifest.py`);
fs.copyFileSync(`${repo}/tests/e2e/fake-sb.js`, `${app}/js/fake-sb.js`);
let html = fs.readFileSync(`${app}/index.html`, 'utf8'); html = html.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="js/fake-sb.js"></script>'); fs.writeFileSync(`${app}/index.html`, html);
fs.writeFileSync(`${app}/js/config.js`, "export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=false;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8793/';export const isConfigured=()=>true;");
execSync(`cd ${app} && python3 tools/build_sw_manifest.py`);
const srv = spawn('python3', ['-m', 'http.server', '8793'], { cwd: app, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(800);
  const b = await pw.chromium.launch(); const errs = []; let ok = true;
  const check = (name, cond, extra = '') => { console.log(cond ? 'OK  ' : 'FAIL', name, extra); if (!cond) ok = false; };
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8793/index.html#/track'); await p.waitForSelector('[name=age], .nav-item');
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'F'); await p.fill('[name=height_cm]', '165'); await p.fill('[name=weight_kg]', '60'); await p.fill('[name=goal_weight_kg]', '58'); await p.selectOption('[name=days_per_week]', '4'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForTimeout(600);
  const addEx = async (q) => { await p.locator('.sheet input[type=search]').fill(q); await p.waitForTimeout(250); await p.locator('.picker-list .pick').first().click(); };
  await p.click('text=Empezar entrenamiento'); await p.waitForSelector('.sheet');
  await addEx('Dominadas supinas'); await addEx('Press de banca con barra');
  await p.click('.sheet-bar .btn'); await p.waitForTimeout(400);
  const heads = await p.locator('.ex-head strong').allTextContents();
  check('2 ejercicios', heads.length === 2, heads.join(' | '));
  if (!(await p.locator('[data-testid=bw-note]').count())) await p.locator('.ex-head').first().click();
  await p.waitForTimeout(200);
  const note = await p.locator('[data-testid=bw-note]').textContent();
  check('nota de peso corporal con 60 kg', /60 kg/.test(note) && /lastre/i.test(note), note);
  const labs = await p.locator('.ex.open .set-lab').allTextContents();
  check('campo dice Lastre', labs[0] === 'Lastre (kg)', labs.join(','));
  // Serie 1: sin lastre, 8 reps; serie 2: +10 kg, 5 reps
  const sets = p.locator('.ex.open .set');
  await sets.nth(0).locator('input').nth(1).fill('8'); await sets.nth(0).locator('.done-btn').click(); await p.waitForTimeout(150);
  await sets.nth(1).locator('input').nth(0).fill('10'); await sets.nth(1).locator('input').nth(1).fill('5'); await sets.nth(1).locator('.done-btn').click(); await p.waitForTimeout(150);
  await sets.nth(2).locator('.icon-btn').click(); await p.click('text=Quitar serie'); await p.waitForTimeout(150);
  await p.locator('.ex-head').nth(1).click(); await p.waitForTimeout(200);
  check('banca sigue con Peso', (await p.locator('.ex.open .set-lab').first().textContent()) === 'Peso (kg)');
  check('banca sin nota de peso corporal', (await p.locator('.ex.open [data-testid=bw-note]').count()) === 0);
  const bs = p.locator('.ex.open .set');
  await bs.nth(0).locator('input').nth(0).fill('60'); await bs.nth(0).locator('input').nth(1).fill('8'); await bs.nth(0).locator('.done-btn').click(); await p.waitForTimeout(150);
  while (await p.locator('.ex.open .set').count() > 1) { await p.locator('.ex.open .set').nth(1).locator('.icon-btn').click(); await p.click('text=Quitar serie'); await p.waitForTimeout(120); }
  await p.click('text=Terminar'); await p.waitForTimeout(900);
  if (await p.locator('.modal .btn.primary, .dialog .btn.primary').count()) { await p.locator('.modal .btn.primary, .dialog .btn.primary').first().click(); await p.waitForTimeout(900); }
  const page = await p.locator('main').textContent();
  // Volumen: dominadas 60x8 + 70x5 = 830; banca 60x8 = 480 => 1310
  check('volumen incluye peso corporal (1,310 kg)', /1[,.\s]?310 kg/.test(page), (page.match(/Volumen:[^A-Z]{0,30}/) || [''])[0]);
  // Siguiente sesión: "Última vez" muestra PC y PC + 10 kg
  await p.evaluate(() => { location.hash = '#/summary'; }); await p.waitForTimeout(500);
  await p.waitForSelector('[data-testid=achievements]');
  check('logros hasta arriba en Summary', await p.evaluate(() => document.querySelector('[data-testid=achievements]').getBoundingClientRect().top < document.querySelector('.kpis').getBoundingClientRect().top));
  check('3 medallas', (await p.locator('.ach-tile').count()) === 3);
  await p.click('[data-testid=ach-discipline]'); await p.waitForSelector('[data-testid=ach-detail]');
  const dt = await p.locator('[data-testid=ach-detail]').innerText();
  check('detalle: niveles bloqueados en negro y sin nombre, sin los secretos', (await p.locator('.ach-step').count()) === 11 && (await p.locator('[data-testid=ach-locked]').count()) === 10 && /racha/i.test(dt) && !/Piedra|Cobre|Diamante|Maestro|Legendario|Celestial|años|mes/.test(dt));
  await p.click('.modal .icon-btn'); await p.waitForTimeout(200);
  check('mapa del cuerpo: figura femenina para usuaria mujer', (await p.locator('.bodymap.fig-f').count()) === 1 && (await p.locator('.bodymap.fig-m').count()) === 0);
  await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForTimeout(600);
  await p.click('text=Empezar entrenamiento'); await p.waitForSelector('.sheet'); await addEx('Dominadas supinas'); await p.click('.sheet-bar .btn'); await p.waitForTimeout(400);
  if (!(await p.locator('.last-line').count())) await p.locator('.ex-head').first().click();
  const last = await p.locator('.last-line').first().textContent();
  check('última vez en PC + lastre', /PC×8/.test(last) && /PC \+ 10 kg×5/.test(last), last);
  // Mancuernas: el campo pide el peso de una mancuerna
  await p.click('text=Agregar ejercicio'); await p.waitForSelector('.sheet'); await addEx('Curl de bíceps con mancuernas'); await p.click('.sheet-bar .btn'); await p.waitForTimeout(400);
  await p.locator('.ex-head', { hasText: 'Curl de bíceps con mancuernas' }).click(); await p.waitForTimeout(200);
  const dl = await p.locator('.ex.open .set-lab').first().textContent();
  check('mancuernas: Por mancuerna (kg)', dl === 'Por mancuerna (kg)', dl);
  check('sin errores', errs.length === 0, errs.join(' | '));
  await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch(async (e) => { console.error(e); srv.kill(); process.exit(1); });
