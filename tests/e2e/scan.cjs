// E2E del escáner (Chromium, viewport iPhone 390x844): foto→resultados→confirmar, etiqueta con OCR real, código de barras→OFF,
// sin red, permiso de cámara denegado y cero errores de consola/CSP. IA y OFF van simulados.
// Uso: NODE_PATH=$(npm root -g) node tests/e2e/scan.cjs [carpeta_capturas]
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-scan-')); const app = path.join(tmp, 'app');
const shots = process.argv[2] || path.join(tmp, 'shots'); fs.mkdirSync(shots, { recursive: true });
execSync(`mkdir -p ${app} && cd ${repo} && tar cf - --exclude=.git --exclude=data/src --exclude=tests . | tar xf - -C ${app}`);
fs.mkdirSync(`${app}/tools`, { recursive: true }); fs.copyFileSync(`${repo}/tools/build_sw_manifest.py`, `${app}/tools/build_sw_manifest.py`);
fs.copyFileSync(`${repo}/tests/e2e/fake-sb.js`, `${app}/js/fake-sb.js`);
let html = fs.readFileSync(`${app}/index.html`, 'utf8'); html = html.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="js/fake-sb.js"></script>'); fs.writeFileSync(`${app}/index.html`, html);
const FN = 'https://x.supabase.co/functions/v1/scan-food';
fs.writeFileSync(`${app}/js/config.js`, `export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=false;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8792/';export const isConfigured=()=>true;export const SCAN_FUNCTION_URL='${FN}';\n`);
execSync(`cd ${app} && python3 tools/build_sw_manifest.py`);
const srv = spawn('python3', ['-m', 'http.server', '8792'], { cwd: app, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LABEL = path.join(repo, 'tests/e2e/fixtures/label_mx1.png'), BARCODE = path.join(repo, 'tests/e2e/fixtures/barcode_ean13.png');
const OFF_OK = { status: 1, product: { product_name: 'Galleta de prueba <b>x</b>', brands: 'Marca Uno, Otra', serving_quantity: 30, nutriments: { 'energy-kcal_100g': 450, proteins_100g: 7, carbohydrates_100g: 70, fat_100g: 15, fiber_100g: 3, sugars_100g: 20, sodium_100g: 0.3 } } };
(async () => {
  await sleep(800);
  const b = await pw.chromium.launch(); const bad = []; let ok = true;
  const check = (name, cond, extra = '') => { console.log(cond ? 'OK  ' : 'FAIL', name, extra); if (!cond) ok = false; };
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); const p = await c.newPage(); global.__p = p; p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => bad.push('pageerror: ' + e.message));
  p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || /Content Security Policy|violat/i.test(t)) && !(/status of (429|404)/.test(t) && /scan-food|openfoodfacts/.test(m.location().url))) bad.push(`${m.type()}: ${t} ${m.location().url}`); });
  let aiCalls = 0, aiBody = null, aiMode = 'ok';
  await p.route(FN, async (r) => {
    const req = r.request(); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const bodyIn = JSON.parse(req.postData() || '{}');
    if (bodyIn.mode === 'quota') return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ mode: 'quota', quota: { limit: 25, used: 0, remaining: 25 } }) });
    aiCalls++; aiBody = bodyIn; aiBody.auth = req.headers().authorization;
    if (aiMode === '429') return r.fulfill({ status: 429, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: 'provider_rate', message: 'El servicio gratuito llegó a su límite, intenta en un minuto' }) });
    const result = { is_food: true, note: '', items: [
      { catalog_id: 'anto_taco_pastor', name: 'Tacos al pastor', confidence: 0.9, portion_multiplier: 3, grams: null, est: { kcal: 600, p: 35, c: 55, f: 25, fiber: 6 } },
      { catalog_id: null, name: 'Platillo inventado raro', confidence: 0.4, portion_multiplier: null, grams: 200, est: { kcal: 300, p: 10, c: 30, f: 12, fiber: 2 } }] };
    r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ mode: 'dish', result }) });
  });
  let offMode = 'ok', offCalls = 0;
  await p.route('https://world.openfoodfacts.org/**', (r) => { offCalls++; const cors = { 'access-control-allow-origin': '*' }; if (offMode === 'notfound') return r.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{"status":0}' }); r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(OFF_OK) }); });
  await p.goto('http://localhost:8792/index.html#/comida'); await p.waitForSelector('[name=age], .nav-item');
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'F'); await p.fill('[name=height_cm]', '165'); await p.fill('[name=weight_kg]', '60'); await p.fill('[name=goal_weight_kg]', '58'); await p.selectOption('[name=days_per_week]', '4'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => { location.hash = '#/comida'; }); await p.waitForSelector('.card.meal');
  const shot = async (n) => { const txt = await p.evaluate(() => document.body.innerText); if (/(^|\n)\s*(null|undefined|NaN)\s*(\n|$)/.test(txt)) bad.push('texto null/undefined visible en ' + n); await p.screenshot({ path: path.join(shots, n + '.png') }); };
  const meal = p.locator('.card.meal').first();
  check('botón de cámara visible en el día', (await meal.locator('[data-testid=scan-open]').count()) === 1); await shot('01_comida_dia');
  const filesFor = async (trigger, file) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), trigger()]); await fc.setFiles(file); };
  // ---- chooser ----
  await meal.locator('[data-testid=scan-open]').click(); await p.waitForSelector('.scan-choices');
  check('tres opciones (foto, etiqueta, barras)', (await p.locator('.scan-choice').count()) === 3, (await p.locator('.scan-choice').allTextContents()).join('|').slice(0, 120)); await shot('02_chooser');
  // ---- foto del platillo ----
  await filesFor(() => p.locator('[data-scan=foto]').click(), LABEL);
  await p.waitForSelector('.scan-results'); await sleep(300);
  check('IA recibió JWT e imagen', aiCalls === 1 && /^Bearer /.test(aiBody.auth) && aiBody.image?.length > 1000 && aiBody.mode === 'dish');
  check('imagen ≤1024 px de lado (re-encode JPEG)', await p.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode(); return Math.max(im.width, im.height) <= 1024; }, aiBody.image));
  check('aviso de privacidad', (await p.locator('.privacy').textContent()).trim() === 'Powered by Gemini');
  check('"según nuestra base" y "estimado por IA"', (await p.locator('.db-badge').count()) === 1 && (await p.locator('.ai-badge').count()) === 1);
  check('etiqueta Contiene cerdo', (await p.locator('.tag-note').first().textContent()).includes('cerdo'));
  await shot('03_resultados_foto');
  const before = await p.evaluate(() => JSON.parse(localStorage.getItem('fake_remote') || '{}').food_logs?.length || 0);
  check('nada registrado antes de confirmar', before === 0);
  await p.click('[data-testid=scan-confirm]'); await p.waitForSelector('.scan-results', { state: 'detached' });
  await p.waitForSelector('.card.meal .list-item'); const dayText = await p.locator('.card.meal .list').first().textContent();
  check('platillo registrado como "3 tacos"', /Taco de pastor/.test(dayText) && /3 tacos/.test(dayText), dayText.slice(0, 120)); await shot('04_registrado');
  // ---- describir con texto ----
  aiCalls = 0; await meal.locator('text=+ Agregar').click(); await p.waitForSelector('.sheet'); await shot('04a_picker'); await p.click('.sheet [data-testid=text-open]');
  await p.fill('[data-testid=text-meal]', 'un muffin de chocolate de Costco');
  await p.click('[data-testid=text-go]'); await p.waitForSelector('.scan-results'); await sleep(200);
  check('texto: la IA recibe solo texto (sin imagen)', aiCalls === 1 && aiBody.mode === 'text' && aiBody.text === 'un muffin de chocolate de Costco' && !aiBody.image);
  check('texto: resultados sin foto', (await p.locator('.scan-results').count()) === 1 && (await p.locator('.scan-photo').count()) === 0);
  await shot('04b_texto');
  await p.keyboard.press('Escape'); await sleep(300); check('texto: cerrar sin registrar', (await p.locator('.scan-results').count()) === 0); await p.keyboard.press('Escape'); await sleep(300);
  // ---- 429 ----
  aiMode = '429'; await meal.locator('[data-testid=scan-open]').click(); await filesFor(() => p.locator('[data-scan=foto]').click(), LABEL);
  await p.waitForSelector('text=El servicio gratuito llegó a su límite'); check('429 muestra mensaje amable', true); await shot('05_limite_429');
  await p.click('text=Buscar en Platillos'); await p.waitForSelector('.sheet'); check('abre pestaña Platillos', (await p.locator('.sheet .seg-btn.on').textContent()) === 'Platillos');
  check('categorías de platillos', (await p.locator('.sheet .chips .chip').count()) >= 10); await p.fill('.sheet input[type=search]', 'suadero'); await p.waitForTimeout(300);
  check('búsqueda con etiquetas', (await p.locator('.sheet .pick').count()) >= 1); await shot('06_platillos'); await p.click('.sheet .icon-btn[aria-label=Cerrar]');
  aiMode = 'ok';
  // ---- etiqueta con OCR real ----
  await meal.locator('[data-testid=scan-open]').click(); await filesFor(() => p.locator('[data-scan=etiqueta]').click(), LABEL);
  await p.waitForSelector('text=Descargar'); await shot('07_descarga_ocr'); await p.click('button:has-text("Descargar")');
  await p.waitForSelector('[data-field=kcal]', { timeout: 240000 }); await sleep(300);
  const val = async (k) => Number((await p.locator(`[data-field=${k}]`).inputValue()).replace(',', '.'));
  const f = { kcal: await val('kcal'), p: await val('p'), c: await val('c'), f: await val('f'), sg: await val('serving_g') };
  console.log('   OCR navegador →', JSON.stringify(f));
  check('OCR en navegador: porción 35 g', f.sg === 35); check('kcal entero en el formulario', /^\d+$/.test(await p.locator('[data-field=kcal]').inputValue())); check('kcal por 100 g ≈ 371', Math.abs(f.kcal - 371) <= 12, String(f.kcal)); check('proteína ≈ 24.3', Math.abs(f.p - 24.3) <= 1.5, String(f.p));
  check('foto de la etiqueta visible junto al formulario', (await p.locator('.scan-thumb').count()) >= 1); await shot('08_revision_etiqueta');
  check('campos dudosos resaltados', (await p.locator('.input.flag').count()) >= 1, String(await p.locator('.input.flag').count()));
  if (Math.abs(f.c - 12.3) > 1) { console.log('   (carbohidratos mal leídos en el navegador: el usuario los corrige)'); await p.fill('[data-field=c]', '12.3'); }
  await p.fill('[data-field=name]', 'Barra de prueba <img src=x onerror=alert(1)>'); await p.click('[data-testid=product-save]');
  await p.waitForSelector('.modal input[aria-label=Gramos]'); await shot('09_registrar_producto'); await p.click('button:has-text("Agregar a comida")'); await p.waitForTimeout(700);
  check('producto registrado', /Barra de prueba/.test(await p.locator('.card.meal').first().textContent()));
  check('el HTML del nombre quedó como texto', (await p.locator('.card.meal img').count()) === 0);
  // ---- código de barras → OFF ----
  await meal.locator('[data-testid=scan-open]').click(); await p.locator('[data-scan=barras]').click(); await p.waitForSelector('[data-testid=barcode-file]'); await shot('10_barras');
  await filesFor(() => p.click('[data-testid=barcode-file]'), BARCODE);
  await p.waitForSelector('[data-field=name]'); check('OFF consultado con el código leído', offCalls === 1);
  check('nombre saneado (largo/sin HTML ejecutable)', (await p.locator('[data-field=name]').inputValue()).startsWith('Galleta')); check('kcal 450', (await val('kcal')) === 450); check('sodio 300 mg', (await val('sodium_mg')) === 300);
  check('código en el formulario', (await p.locator('[data-field=barcode]').inputValue()) === '7504364837560'); await shot('11_revision_barras');
  await p.click('[data-testid=product-save]'); await p.waitForSelector('.modal input[aria-label=Gramos]'); await p.click('button:has-text("Agregar a comida")'); await p.waitForTimeout(600);
  check('barras registrado', /Galleta/.test(await p.locator('.card.meal').first().textContent()));
  // ---- mismo código otra vez → se reutiliza sin consultar OFF ----
  await meal.locator('[data-testid=scan-open]').click(); await p.locator('[data-scan=barras]').click(); await p.fill('[data-testid=barcode-manual]', '7504364837560'); await p.click('[data-testid=barcode-go]');
  await p.waitForSelector('.modal input[aria-label=Gramos]'); check('código repetido reutiliza Mis productos (sin OFF)', offCalls === 1); await p.click('.modal .icon-btn[aria-label=Cerrar], .modal button:has-text("Cerrar")').catch(() => p.keyboard.press('Escape'));
  // ---- no encontrado ----
  offMode = 'notfound'; await meal.locator('[data-testid=scan-open]').click(); await p.locator('[data-scan=barras]').click(); await p.fill('[data-testid=barcode-manual]', '1234567890128'); await p.click('[data-testid=barcode-go]');
  await p.waitForSelector('text=Producto no encontrado'); check('ofrece "Escanear la etiqueta"', (await p.locator('text=Escanear la etiqueta').count()) === 1); await shot('12_no_encontrado'); await p.click('text=Capturar a mano'); await p.waitForSelector('[data-field=name]'); await p.keyboard.press('Escape');
  // ---- permiso de cámara denegado ----
  await meal.locator('[data-testid=scan-open]').click().catch(() => {});
  if (!(await p.locator('.scan-choice').count())) { await p.keyboard.press('Escape'); await meal.locator('[data-testid=scan-open]').click(); }
  await p.locator('[data-scan=barras]').click(); await p.click('[data-testid=barcode-live]'); await p.waitForSelector('text=Sin permiso para la cámara'); check('permiso denegado: mensaje claro', true); await shot('13_permiso_denegado'); await p.keyboard.press('Escape');
  // ---- Mis productos ----
  await p.click('.card.meal >> nth=0 >> text=+ Agregar'); await p.waitForSelector('.sheet'); await p.click('.sheet .seg-btn:has-text("Mis productos")'); await p.waitForTimeout(300);
  check('Mis productos lista lo guardado', (await p.locator('.sheet .pick').count()) >= 2); await shot('14_mis_productos'); await p.keyboard.press('Escape');
  // ---- sin red ----
  await c.setOffline(true); aiCalls = 0; await meal.locator('[data-testid=scan-open]').click(); await filesFor(() => p.locator('[data-scan=foto]').click(), LABEL);
  await p.waitForSelector('text=Sin conexión'); check('sin red: mensaje y sin llamar a la función', aiCalls === 0); await shot('15_sin_red'); await p.keyboard.press('Escape'); await c.setOffline(false);
  const remote = await p.evaluate(() => JSON.parse(localStorage.getItem('fake_remote') || '{}'));
  await p.waitForFunction(() => document.querySelector('.sync-pill')?.textContent.includes('Al día'), null, { timeout: 20000 }).catch(() => {});
  const remote2 = await p.evaluate(() => JSON.parse(localStorage.getItem('fake_remote') || '{}'));
  check('user_foods sincronizados', (remote2.user_foods || []).length >= 2, String((remote2.user_foods || []).length));
  check('food_logs con source dish/user_food', (remote2.food_logs || []).some((r) => r.source === 'dish') && (remote2.food_logs || []).some((r) => r.source === 'user_food'));
  check('sin errores de consola ni CSP', bad.length === 0, bad.slice(0, 4).join(' | '));
  console.log('capturas en', shots); await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch(async (e) => { console.error(e); try { await global.__p.screenshot({ path: path.join(shots, 'fallo.png') }); console.error(await global.__p.locator('.field-err').allTextContents()); } catch { /* sin página */ } srv.kill(); process.exit(1); });
