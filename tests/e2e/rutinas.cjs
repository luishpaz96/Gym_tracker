// E2E: Mis rutinas (guardar recomendada / sesión / IA, crear, editar, eliminar, recomendar la guardada)
// y Time Machine en Track y en Comida.  Uso: NODE_PATH=$(npm root -g) node tests/e2e/rutinas.cjs
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-rtn-')); const app = path.join(tmp, 'app');
execSync(`mkdir -p ${app} && cd ${repo} && tar cf - --exclude=.git --exclude=data/src --exclude=tests . | tar xf - -C ${app}`);
fs.mkdirSync(`${app}/tools`, { recursive: true }); fs.copyFileSync(`${repo}/tools/build_sw_manifest.py`, `${app}/tools/build_sw_manifest.py`);
fs.copyFileSync(`${repo}/tests/e2e/fake-sb.js`, `${app}/js/fake-sb.js`);
let html = fs.readFileSync(`${app}/index.html`, 'utf8'); html = html.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="js/fake-sb.js"></script>'); fs.writeFileSync(`${app}/index.html`, html);
fs.writeFileSync(`${app}/js/config.js`, "export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=false;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8795/';export const isConfigured=()=>true;");
execSync(`cd ${app} && python3 tools/build_sw_manifest.py`);
const srv = spawn('python3', ['-m', 'http.server', '8795'], { cwd: app, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(800);
  const b = await pw.chromium.launch(); const errs = []; let ok = true;
  const check = (name, cond, extra = '') => { console.log(cond ? 'OK  ' : 'FAIL', name, extra); if (!cond) ok = false; };
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); p.setDefaultTimeout(10000); globalThis.__p = p; globalThis.__p = p;
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8795/index.html#/track'); await p.waitForSelector('[name=age], .nav-item');
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'F'); await p.fill('[name=height_cm]', '165'); await p.fill('[name=weight_kg]', '60'); await p.fill('[name=goal_weight_kg]', '58'); await p.selectOption('[name=days_per_week]', '4'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForTimeout(600);
  const openEx = async (i) => { await p.locator('.ex-head').nth(i).click(); await p.waitForTimeout(200); };
  const names = async () => (await p.locator('.ex-head strong').allInnerTexts()).map((t) => t.trim());
  const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const yesterday = ymd(new Date(Date.now() - 864e5));
  const discard = async () => { await p.click('button:has-text("Descartar sesión")'); await p.locator('#modal-root button:has-text("Descartar")').last().click(); await sleep(400); };
  const saveName = async (n) => { await p.waitForSelector('[data-testid=routine-name]'); await p.fill('[data-testid=routine-name]', n); await p.click('[data-testid=routine-save]'); await sleep(500); };
  // 1) Guardar la rutina recomendada
  await p.waitForSelector('[data-testid=rec-save]');
  const recSession = (await p.locator('.card.routine h2').first().innerText()).trim();
  const recCount = await p.locator('.card.routine .list-item').count();
  await p.click('[data-testid=rec-save]'); await p.waitForSelector('[data-testid=routine-name]');
  check('sugiere el nombre de la sesión', (await p.inputValue('[data-testid=routine-name]')) === recSession, recSession);
  await p.click('[data-testid=routine-save]'); await sleep(600);
  check('aparece "Mis rutinas (1)"', /Mis rutinas \(1\)/.test(await p.locator('[data-testid=my-routines]').innerText()));
  check('la recomienda porque hoy toca ese grupo', (await p.locator('[data-testid=saved-match]').count()) === 1 && (await p.locator('[data-testid=saved-match] .list-item').count()) === recCount);
  await p.screenshot({ path: path.join(tmp, 'saved-match.png') });
  await p.click('[data-testid=saved-use]'); await p.waitForSelector('.ex-head');
  check('"Usar mi rutina" carga sus ejercicios', (await names()).length === recCount);
  // 2) Guardar la sesión como rutina
  await p.click('[data-testid=session-save-routine]'); await saveName('Mi sesión de prueba');
  await discard();
  check('Mis rutinas (2)', /Mis rutinas \(2\)/.test(await p.locator('[data-testid=my-routines]').innerText()));
  // 3) Crear una rutina nueva: Pecho y bíceps
  await p.click('[data-testid=my-routines]'); await p.click('[data-testid=routine-new]'); await p.waitForSelector('.sheet .picker-list');
  await p.fill('.sheet input[type=search]', 'curl'); await sleep(300); await p.locator('.picker-list .list-item .pick').first().click();
  await p.fill('.sheet input[type=search]', 'press banca'); await sleep(300); await p.locator('.picker-list .list-item .pick').first().click();
  await p.click('.sheet-bar .btn'); await p.waitForSelector('[data-testid=routine-name]');
  check('el editor trae los 2 ejercicios', (await p.locator('.routine-row').count()) === 2);
  await p.locator('.routine-row input[type=number]').first().fill('4');
  await p.screenshot({ path: path.join(tmp, 'editor.png') });
  await saveName('Pecho y bíceps');
  await p.waitForSelector('[data-testid=routine-list]');
  const listTxt = await p.locator('[data-testid=routine-list]').innerText();
  check('lista con las 3 rutinas y su origen', (await p.locator('[data-testid=routine-list] > li').count()) === 3 && /Pecho y bíceps/.test(listTxt) && /Recomendada/.test(listTxt) && /De una sesión/.test(listTxt) && /Creada por ti/.test(listTxt));
  await p.screenshot({ path: path.join(tmp, 'mis-rutinas.png') });
  // 4) Ver, editar (renombrar) y usar
  await p.locator('[data-testid=routine-list] > li').filter({ hasText: 'Pecho y bíceps' }).locator('button.pick').click(); await p.waitForSelector('[data-testid=routine-edit]');
  check('el detalle muestra 4 series', /4 series/.test(await p.locator('#modal-root').innerText()));
  await p.click('[data-testid=routine-edit]'); await saveName('Pecho + bíceps');
  await p.waitForSelector('[data-testid=routine-list]');
  check('renombrada sin duplicarse', (await p.locator('[data-testid=routine-list] > li').count()) === 3 && /Pecho \+ bíceps/.test(await p.locator('[data-testid=routine-list]').innerText()));
  await p.locator('[data-testid=routine-list] > li').filter({ hasText: 'Pecho + bíceps' }).locator('button:has-text("Usar")').click(); await p.waitForSelector('.ex-head');
  check('usar desde la lista', (await names()).length === 2);
  await discard();
  // 5) Eliminar
  await p.click('[data-testid=my-routines]'); await p.locator('[data-testid=routine-list] > li').filter({ hasText: 'Mi sesión de prueba' }).locator('button.pick').click();
  await p.click('[data-testid=routine-del]'); await p.locator('#modal-root button:has-text("Eliminar")').last().click(); await p.waitForSelector('[data-testid=routine-list]');
  check('eliminada', (await p.locator('[data-testid=routine-list] > li').count()) === 2);
  await p.keyboard.press('Escape'); await sleep(300); if (await p.locator('.sheet-root').count()) await p.locator('.sheet-head button').first().click();
  // 6) Se conservan al recargar (perfil)
  await p.reload(); await p.waitForSelector('[data-testid=my-routines]');
  check('se conservan al recargar', /Mis rutinas \(2\)/.test(await p.locator('[data-testid=my-routines]').innerText()));
  // 7) Time Machine en Track: registrar ayer
  await p.click('[data-testid=tm-open]'); await p.click('#modal-root .chip:has-text("Ayer")'); await p.click('[data-testid=tm-go]'); await p.waitForSelector('[data-testid=tm-banner]');
  check('banner de Time Machine con el día', /Registrando el/.test(await p.locator('[data-testid=tm-banner]').innerText()) && (await p.locator('[data-testid=ai-routine]').count()) === 0);
  await p.screenshot({ path: path.join(tmp, 'tm-track.png') });
  await p.reload(); await p.waitForSelector('[data-testid=tm-banner]');
  check('la Time Machine sobrevive a recargar', true);
  await p.click('[data-testid=tm-start]'); await p.waitForSelector('.sheet .picker-list'); await p.locator('.picker-list .list-item .pick').first().click(); await p.click('.sheet-bar .btn'); await p.waitForSelector('.ex-head');
  check('la sesión muestra el día en lugar del tiempo', /Día/.test(await p.locator('.train-bar').innerText()) && (await p.locator('[data-testid=tm-banner]').count()) === 1);
  const s = p.locator('.set').first(); for (const k of [1, 1, 3, 3]) await s.locator('.step-btn').nth(k).click();
  await p.click('text=Terminar'); await p.waitForSelector('.grade-letter');
  const dates = await p.evaluate(async () => { const out = []; for (const d of await indexedDB.databases()) { if (!/^gt_/.test(d.name)) continue; const db = await new Promise((r) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); });
    if (!db.objectStoreNames.contains('workouts')) continue; const all = await new Promise((r) => { const q = db.transaction('workouts').objectStore('workouts').getAll(); q.onsuccess = () => r(q.result); }); all.forEach((w) => out.push(w.performed_on)); } return out; });
  check('el entrenamiento quedó con la fecha de ayer', dates.includes(yesterday), JSON.stringify(dates));
  await p.click('button:has-text("Listo")'); await p.waitForSelector('[data-testid=my-routines]');
  check('después vuelve a hoy (sin Time Machine)', (await p.locator('[data-testid=tm-banner]').count()) === 0 && (await p.locator('[data-testid=tm-open]').count()) === 1);
  // 8) Time Machine en Comida
  await p.evaluate(() => { location.hash = '#/comida'; }); await p.waitForSelector('[data-testid=tm-open]');
  await p.click('[data-testid=tm-open]'); await p.click('#modal-root .chip:has-text("Ayer")'); await p.click('[data-testid=tm-go]'); await p.waitForSelector('[data-testid=tm-banner]');
  check('Comida: banner "Registrando comidas del..."', /Registrando comidas del/.test(await p.locator('[data-testid=tm-banner]').innerText()));
  await p.screenshot({ path: path.join(tmp, 'tm-comida.png') });
  await p.click('[data-testid=tm-exit]'); await sleep(300);
  check('Comida: "Volver a hoy"', (await p.locator('[data-testid=tm-banner]').count()) === 0);
  // 9) Regresión: una sesión VACÍA guardada otro día no debe heredar esa fecha al empezar a entrenar
  await p.evaluate((d) => { localStorage.setItem('gt_draft', JSON.stringify({ performed_on: d, plan_day: null, notes: '', unit: 'kg', exercises: [] })); }, ymd(new Date(Date.now() - 3 * 864e5)));
  await p.evaluate(() => { location.hash = '#/biblioteca'; }); await sleep(300); await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForSelector('text=Empezar entrenamiento');
  await p.click('text=Empezar entrenamiento'); await p.waitForSelector('.sheet .picker-list'); await p.locator('.picker-list .list-item .pick').first().click(); await p.click('.sheet-bar .btn'); await p.waitForSelector('.ex-head');
  check('sin aviso de fecha: la sesión es de hoy', (await p.locator('[data-testid=date-warn]').count()) === 0);
  const s2 = p.locator('.set').first(); for (const k of [1, 1, 3, 3]) await s2.locator('.step-btn').nth(k).click();
  await p.click('text=Terminar'); await p.waitForSelector('.grade-letter');
  const today = ymd(new Date());
  const ds = await p.evaluate(async () => { const out = []; for (const d of await indexedDB.databases()) { if (!/^gt_/.test(d.name)) continue; const db = await new Promise((r) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); });
    if (!db.objectStoreNames.contains('workouts')) continue; const all = await new Promise((r) => { const q = db.transaction('workouts').objectStore('workouts').getAll(); q.onsuccess = () => r(q.result); }); all.forEach((w) => out.push(w.performed_on)); } return out; });
  check('se guardó con la fecha de HOY', ds.filter((d) => d === today).length === 1, JSON.stringify(ds));
  // 10) Cambiar la fecha de una sesión guardada desde Summary → Historial
  await p.click('button:has-text("Listo")'); await p.evaluate(() => { location.hash = '#/summary'; }); await p.waitForSelector('text=Historial');
  // Semáforo: cada músculo dice de qué ejercicios salen sus series
  check('Summary: desglose por ejercicio en la lista de músculos', (await p.locator('[data-testid=muscle-list] .muscle-from').count()) >= 1);
  await p.locator('[data-testid=muscle-list] li').filter({ has: p.locator('.muscle-from') }).first().locator('button').click(); await sleep(300);
  check('Summary: el detalle explica la meta semanal y el 0.5', /meta es semanal/.test(await p.locator('main').innerText()));
  await p.locator('[data-testid=muscle-list]').screenshot({ path: path.join(tmp, 'musculos.png') });
  await p.locator('section:has(h2:has-text("Historial")) button.pick').filter({ hasText: /hoy|Hoy/ }).first().click().catch(async () => { await p.locator('section:has(h2:has-text("Historial")) button.pick').first().click(); });
  await p.waitForSelector('[data-testid=session-date]');
  const target = ymd(new Date(Date.now() - 5 * 864e5));
  await p.fill('[data-testid=session-date]', target); await p.click('[data-testid=session-date-save]'); await sleep(800);
  const ds2 = await p.evaluate(async () => { const out = []; for (const d of await indexedDB.databases()) { if (!/^gt_/.test(d.name)) continue; const db = await new Promise((r) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); });
    if (!db.objectStoreNames.contains('workouts')) continue; const all = await new Promise((r) => { const q = db.transaction('workouts').objectStore('workouts').getAll(); q.onsuccess = () => r(q.result); }); all.forEach((w) => out.push(w.performed_on)); } return out; });
  check('Historial: "Cambiar fecha" mueve la sesión sin duplicarla', ds2.length === ds.length && ds2.includes(target), JSON.stringify(ds2));
  check('sin errores', errs.length === 0, errs.join(' | '));
  console.log('capturas en', tmp);
  await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch(async (e) => { console.error(e); try { await globalThis.__p.screenshot({ path: path.join(tmp, 'fail.png') }); console.log('fallo en', tmp); } catch { /* sin página */ } srv.kill(); process.exit(1); });
