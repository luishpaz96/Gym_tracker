// E2E de la IA de entrenador: "Rutina con IA" en Track y "Análisis con IA" en Summary (IA simulada).
// Uso: NODE_PATH=$(npm root -g) node tests/e2e/coach.cjs
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-coach-')); const app = path.join(tmp, 'app');
const shots = process.argv[2] || path.join(tmp, 'shots'); fs.mkdirSync(shots, { recursive: true });
execSync(`mkdir -p ${app} && cd ${repo} && tar cf - --exclude=.git --exclude=data/src --exclude=tests . | tar xf - -C ${app}`);
fs.mkdirSync(`${app}/tools`, { recursive: true }); fs.copyFileSync(`${repo}/tools/build_sw_manifest.py`, `${app}/tools/build_sw_manifest.py`);
fs.copyFileSync(`${repo}/tests/e2e/fake-sb.js`, `${app}/js/fake-sb.js`);
let html = fs.readFileSync(`${app}/index.html`, 'utf8'); html = html.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="js/fake-sb.js"></script>'); fs.writeFileSync(`${app}/index.html`, html);
const FN = 'https://x.supabase.co/functions/v1/scan-food';
fs.writeFileSync(`${app}/js/config.js`, `export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=false;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8793/';export const isConfigured=()=>true;export const SCAN_FUNCTION_URL='${FN}';\n`);
execSync(`cd ${app} && python3 tools/build_sw_manifest.py`);
const srv = spawn('python3', ['-m', 'http.server', '8793'], { cwd: app, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(800);
  const b = await pw.chromium.launch(); const bad = []; let ok = true;
  const check = (name, cond, extra = '') => { console.log(cond ? 'OK  ' : 'FAIL', name, extra); if (!cond) ok = false; };
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); const p = await c.newPage(); p.setDefaultTimeout(15000); globalThis.__page = p;
  p.on('pageerror', (e) => bad.push('pageerror: ' + e.message));
  p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || /Content Security Policy|violat/i.test(t)) && !/status of 429|ERR_TUNNEL_CONNECTION_FAILED/.test(t)) bad.push(`${m.type()}: ${t}`); });
  let calls = 0, last = null, mode = 'ok', left = 25, quotaCalls = 0;
  await p.route(FN, async (r) => {
    const req = r.request(); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const bodyIn = JSON.parse(req.postData() || '{}');
    if (bodyIn.mode === 'quota') { quotaCalls++; return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ mode: 'quota', quota: { limit: 25, used: 25 - left, remaining: left } }) }); }
    calls++; last = bodyIn;
    if (mode === '429') return r.fulfill({ status: 429, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: 'quota', message: 'Llegaste al límite diario de consultas con IA. Vuelve mañana.', quota: { limit: 25, used: 25, remaining: 0 } }) });
    left--;
    const result = last.mode === 'recipe'
      ? { name: 'Arroz con pollo al ajo', intro: 'Alta en proteína con lo que tienes.', servings: 2, time_min: 30, level: 'fácil', tags: ['alta en proteína'], tips: ['<i>Guárdala</i> 3 días'], steps: ['Cuece el arroz.', 'Dora el pollo con ajo.'],
          ingredients: [{ food_id: 'pechuga_pollo', name: 'Pechuga', g: 400, note: 'en cubos', source: 'tuyo', est: null }, { food_id: null, name: 'Brócoli', g: 200, note: '', source: 'tuyo', est: { kcal: 34, p: 2.8, c: 7, f: 0.4 } }, { food_id: 'ajo', name: 'Ajo', g: 6, note: '', source: 'basico', est: null }] }
      : last.mode === 'routine'
      ? { title: 'Pierna y empuje', summary: 'Hoy subes carga en prensa y corriges el pecho.', tips: ['Calienta 5 min'], items: [
          { exercise_id: 'prensa', sets: 4, reps: '10-12', rest_s: 150, focus: 'progresar', reason: 'Subiste 2 sesiones seguidas' },
          { exercise_id: 'pecho_maq', sets: 3, reps: '8-10', rest_s: 90, focus: 'corregir', reason: '<b>Estancado</b> 3 sesiones' },
          { exercise_id: 'no_existe', sets: 3, reps: '10', rest_s: 60, focus: 'nuevo', reason: 'x' }] }
      : { praise: '¡Felicidades! Entrenaste 4 de 4 días esta semana.', wins: ['Subiste 8 % tu fuerza en press de banca'], weight: 'Bajas 0.4 kg por semana, buen ritmo',
          improve: [{ area: 'alimentacion', title: 'Más proteína en el desayuno', detail: 'Tu desayuno promedia 12 g; para tu meta conviene llegar a 30 g.' }],
          goals: [{ area: 'alimentacion', title: 'Llegar a 140 g de proteína al día', now: '98 g en promedio', target: '140 g', actions: ['Agrega 2 huevos al desayuno: +12 g', 'Un licuado de proteína después de entrenar: +25 g'] },
                  { area: 'entrenamiento', title: 'Más series de pierna', now: '4 de 10 series', target: '10 series/semana', actions: ['Prensa 3 series el miércoles'] }],
          eat_more: [{ item: 'Yogur griego en la colación', why: '+15 g de proteína' }], save_for_weekend: [{ item: 'Refresco', why: 'Lo tomaste 5 de 7 días; entre semana, agua mineral.' }] };
    r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ mode: last.mode, result, quota: { limit: 25, used: 25 - left, remaining: left } }) });
  });
  await p.goto('http://localhost:8793/index.html#/track'); await p.waitForSelector('[name=age], .nav-item');
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'F'); await p.fill('[name=height_cm]', '165'); await p.fill('[name=weight_kg]', '60'); await p.fill('[name=goal_weight_kg]', '58'); await p.selectOption('[name=days_per_week]', '4'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => { location.hash = '#/track'; }); await p.waitForSelector('[data-testid=ai-routine]');
  check('Track: botón Rutina con IA antes de empezar', true);
  await p.waitForFunction(() => document.querySelector('[data-testid=ai-routine] [data-testid=ai-count]')?.textContent.startsWith('25'));
  check('contador: empieza en 25 (saldo del servidor, sin gastar)', quotaCalls >= 1 && calls === 0);
  const bg = await p.locator('[data-testid=ai-routine]').evaluate((e) => getComputedStyle(e).backgroundImage);
  check('botón premium con degradado', /gradient/.test(bg), bg.slice(0, 60)); await p.screenshot({ path: path.join(tmp, 'track.png') });
  // error de cuota: mensaje claro
  mode = '429'; await p.click('[data-testid=ai-routine]'); await p.click('[data-testid=ai-go]'); await p.waitForSelector('.ai-box .field-err:has-text("límite")');
  check('cuota: mensaje claro', true);
  check('contador en 0 al llegar al límite', (await p.locator('[data-testid=ai-go] [data-testid=ai-count]').textContent()).startsWith('0')); mode = 'ok'; left = 25;
  await p.fill('[data-testid=ai-note]', 'Tengo 45 min'); await p.click('[data-testid=ai-go]'); await p.waitForSelector('[data-testid=ai-use]');
  check('contador baja a 24 tras una consulta', (await p.locator('[data-testid=ai-routine] [data-testid=ai-count]').textContent()).startsWith('24'));
  check('pide modo routine con contexto', last.mode === 'routine' && last.context?.perfil?.edad === 30 && last.context?.indicaciones_del_usuario === 'Tengo 45 min', JSON.stringify(last.context?.perfil));
  const raw = JSON.stringify(last.context);
  check('sin correo ni id de usuario en lo enviado', !/@/.test(raw) && !/user_id|email|correo/.test(raw));
  check('contexto acotado', raw.length < 20000, String(raw.length));
  await p.screenshot({ path: path.join(tmp, 'routine.png') });
  const txt = await p.locator('.ai-box').innerText();
  check('muestra solo ejercicios válidos', (await p.locator('.ai-list .list-item').count()) === 2 && /Prensa/i.test(txt) && !/no_existe/.test(txt));
  check('HTML de la IA como texto', (await p.locator('.ai-box b').count()) === 0 && txt.includes('<b>Estancado</b>'));
  check('Powered by Gemini', txt.includes('Powered by Gemini'));
  // ▶ y Me gusta/No me gusta en cada ejercicio
  check('cada ejercicio con ▶ y Me gusta/No me gusta (íconos, sin emoji)', (await p.locator('.ai-list .play-btn').count()) === 2 && (await p.locator('.ai-list .like-btn svg').count()) === 4 && !/\p{Extended_Pictographic}/u.test(await p.locator('.ai-list .like-box').first().innerText()));
  await p.locator('.ai-list .list-item').nth(1).locator('[data-pref=dislike]').click(); await sleep(400);
  check('No me gusta lo tacha y avisa que no se incluirá', await p.locator('.ai-list .list-item').nth(1).evaluate((e) => e.classList.contains('off')) && /no se incluirá/.test(await p.locator('.ai-list').innerText()));
  await p.screenshot({ path: path.join(tmp, 'likes.png') });
  await p.locator('.ai-list .list-item').nth(1).locator('[data-pref=like]').click(); await sleep(400);
  check('Me gusta lo vuelve a incluir', !(await p.locator('.ai-list .list-item').nth(1).evaluate((e) => e.classList.contains('off'))) && (await p.locator('.ai-list .list-item').nth(1).locator('[data-pref=like]').getAttribute('aria-pressed')) === 'true');
  await p.click('[data-testid=ai-save-routine]'); await p.waitForSelector('[data-testid=routine-name]');
  check('rutina con IA: sugiere su título como nombre', (await p.inputValue('[data-testid=routine-name]')) === 'Pierna y empuje');
  await p.click('[data-testid=routine-save]'); await p.waitForSelector('[data-testid=ai-use]');
  check('rutina con IA: se guarda y regresa a la rutina', /Mis rutinas \(1\)/.test(await p.locator('[data-testid=my-routines]').innerText()));
  const callsBefore = calls;
  await p.locator('.ai-list .play-btn').first().click(); await p.waitForSelector('[data-testid=nogym-toggle]');
  check('▶ abre la ficha con Me gusta/No me gusta', (await p.locator('#modal-root .like-btn').count()) === 2);
  await p.locator('#modal-root .modal-head button').click(); await p.waitForSelector('[data-testid=ai-use]');
  check('al cerrar la ficha regresa a la rutina sin gastar consulta', calls === callsBefore);
  await p.click('[data-testid=ai-use]'); await p.waitForSelector('.ex-head');
  check('rutina cargada en la sesión', (await p.locator('.ex-head').count()) === 2);
  const draft = await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/draft/i.test(k)) return JSON.parse(localStorage.getItem(k)); return null; });
  check('series, reps y descanso de la IA', draft?.exercises?.[0]?.sets?.length === 4 && draft.exercises[0].reps === '10-12' && draft.exercises[0].restSec === 150, JSON.stringify(draft?.exercises?.[0] || {}).slice(0, 160));
  // ---- No está en mi gym ----
  const firstName = (await p.locator('.ex-head').first().innerText()).split('\n')[0].trim();
  await p.locator('[data-testid=nogym-card]').first().click(); await sleep(400);
  if (await p.locator('#modal-root .modal').count()) { await p.locator('#modal-root button:has-text("Quitar")').last().click(); await sleep(400); }
  check('no está en mi gym: se quita de la sesión', (await p.locator('.ex-head').count()) === 1, firstName);
  await p.evaluate(() => { location.hash = '#/biblioteca'; }); await p.waitForSelector('.list-item');
  await p.fill('input[type=search]', 'prensa'); await sleep(300);
  check('Biblioteca lo marca', /No está en tu gym/.test(await p.locator('main').innerText()));
  await p.locator('.list-item button.pick').filter({ hasText: /No está en tu gym/ }).first().click(); await p.waitForSelector('[data-testid=nogym-toggle]');
  check('la ficha permite volver a activarlo', /Sí está en mi gym/.test(await p.locator('[data-testid=nogym-toggle]').innerText()));
  await p.screenshot({ path: path.join(tmp, 'nogym.png') });
  await p.click('[data-testid=nogym-toggle]'); await sleep(500);
  await p.fill('input[type=search]', 'prensa'); await sleep(300);
  check('al reactivarlo deja de marcarse', !/No está en tu gym/.test(await p.locator('main').innerText()));
  // ---- Summary ----
  await p.evaluate(() => { location.hash = '#/summary'; }); await p.waitForSelector('[data-testid=ai-review]');
  await p.screenshot({ path: path.join(tmp, 'summary.png') });
  await p.click('[data-testid=ai-review]'); await p.click('[data-testid=ai-review-go]'); await p.waitForSelector('.ai-headline');
  const n1 = calls; const st = await p.locator('.sheet-body').innerText();
  check('análisis: modo review con datos de comida y peso', last.mode === 'review' && Array.isArray(last.context?.alimentacion?.por_semana) && last.context?.metas_diarias?.kcal > 0);
  const order = ['Vas bien', 'Dónde puedes mejorar', 'Tus objetivos', 'Cómo lograrlo', 'Peso'].map((t) => st.toLowerCase().indexOf(t.toLowerCase()));
  check('análisis: empieza felicitando, luego mejoras y objetivos con consejos', order.every((i, k) => i >= 0 && (k === 0 || i > order[k - 1])) && /Felicidades/.test(st) && /2 huevos/.test(st), JSON.stringify(order));
  check('análisis: Tu comida (qué sí comer / fin de semana)', /Qué sí comer/i.test(st) && /Yogur griego/.test(st) && /Mejor para el fin de semana/i.test(st) && /Refresco/.test(st));
  check('análisis: manda lo que comió día por día', Array.isArray(last.context?.alimentacion?.dias_recientes));
  check('análisis: manda opciones por músculo y hábitos de comida', Array.isArray(last.context?.alimentacion?.por_comida_ultimas_2_semanas) && Array.isArray(last.context?.entrenamiento?.musculos_con_pocas_series));
  await p.keyboard.press('Escape'); await p.click('.sheet-head button').catch(() => {}); await sleep(300);
  if (await p.locator('.sheet-body').count()) await p.locator('.sheet-head button').first().click();
  await p.click('[data-testid=ai-review]'); await p.waitForSelector('.ai-headline');
  check('reabrir usa el análisis de hoy sin gastar otra consulta', calls === n1);
  await p.screenshot({ path: path.join(tmp, 'review.png') });
  // ---- Recetas: crear receta con IA ----
  await p.keyboard.press('Escape'); await sleep(200); if (await p.locator('.sheet-body').count()) await p.locator('.sheet-head button').first().click();
  await p.evaluate(() => { location.hash = '#/recetas'; }); await p.waitForSelector('[data-testid=ai-recipe]');
  await p.waitForFunction(() => document.querySelector('[data-testid=ai-recipe] [data-testid=ai-count]')?.textContent.length > 0); await p.screenshot({ path: path.join(tmp, 'recetas.png') });
  check('Recetas: botón premium con contador', (await p.locator('[data-testid=ai-recipe] [data-testid=ai-count]').count()) === 1);
  await p.click('[data-testid=ai-recipe]'); await p.click('[data-testid=ai-next]');
  check('pide al menos un ingrediente', /al menos un ingrediente/.test(await p.locator('.ai-recipe').innerText()));
  await p.fill('[data-testid=ai-have]', 'pechuga de pollo, arroz y brócoli'); await p.click('.ai-recipe .seg-btn:has-text("4")');
  const before = calls; await p.click('[data-testid=ai-next]');
  await p.waitForSelector('[data-staple]');
  check('paso 2: pregunta por los básicos antes de crear (sin gastar consulta)', calls === before && /Tienes o puedes conseguir/.test(await p.locator('.ai-recipe').innerText()) && (await p.locator('[data-staple].on').count()) === 0);
  await p.click('[data-staple="Ajo"]'); await p.click('[data-staple="Huevo"]'); await p.click('[data-staple="Huevo"]'); await p.click('[data-staple="Sal"]');
  await p.screenshot({ path: path.join(tmp, 'recipe_staples.png') });
  await p.click('[data-testid=ai-recipe-go]'); await p.waitForSelector('[data-testid=ai-recipe-log]');
  check('manda modo recipe con lo que tienes y SOLO los básicos marcados', last.mode === 'recipe' && JSON.stringify(last.context.ingredientes_que_tengo) === JSON.stringify(['pechuga de pollo', 'arroz', 'brócoli'])
    && JSON.stringify(last.context.basicos_disponibles.sort()) === JSON.stringify(['Ajo', 'Sal']) && last.context.porciones === 4, JSON.stringify(last.context));
  const rt = await p.locator('.ai-recipe').innerText();
  check('receta: nombre, básico marcado, estimado y pasos', /Arroz con pollo al ajo/.test(rt) && /básico/.test(rt) && /estimado/.test(rt) && /Dora el pollo/.test(rt));
  check('receta: macros calculados por la app', /kcal/.test(rt) && (await p.locator('.ai-recipe .stat strong').first().textContent()).trim() !== '0');
  check('receta: HTML de la IA no se interpreta', (await p.locator('.ai-recipe i').count()) === 0 && /Guárdala/.test(rt));
  await p.screenshot({ path: path.join(tmp, 'recipe.png') });
  await p.click('[data-testid=ai-recipe-save]'); await sleep(200);
  await p.click('[data-testid=ai-recipe-log]'); await p.waitForSelector('#modal-root label:has-text("Porciones")');
  await p.locator('#modal-root button:has-text("Agregar a comida")').last().click(); await sleep(600);
  if (await p.locator('#modal-root .modal').count()) { await p.keyboard.press('Escape'); await sleep(300); }
  await p.evaluate(() => { location.hash = '#/comida'; }); await sleep(300); await p.evaluate(() => { location.hash = '#/recetas'; }); await p.waitForSelector('[data-testid=ai-mine]');
  check('guardada en Mis recetas con IA', /Arroz con pollo al ajo/.test(await p.locator('[data-testid=ai-mine]').innerText()));
  await p.evaluate(() => { location.hash = '#/comida'; }); await sleep(500);
  check('registrada en Comida', /Arroz con pollo al ajo/.test(await p.locator('main').innerText()));
  // Summary: gráficas de los 4 macros y periodo elegible
  await p.evaluate(() => { location.hash = '#/summary'; }); await p.waitForSelector('[data-testid=nutrition-card] .macro-avg');
  check('Summary: promedios de los 4 macros', (await p.locator('[data-testid=nutrition-card] .macro-avg').count()) === 4 && (await p.locator('[data-testid=nutrition-card] canvas').count()) === 4);
  await p.click('[data-testid=nutrition-card] .seg-btn:has-text("90 días")'); await sleep(600);
  check('Summary: cambia a 90 días', (await p.locator('[data-testid=nutrition-card] .seg-btn.on').innerText()).includes('90') && (await p.locator('[data-testid=nutrition-card] canvas').count()) === 4);
  await p.locator('[data-testid=nutrition-card]').screenshot({ path: path.join(tmp, 'macros.png') });
  check('sin errores de consola ni CSP', bad.length === 0, bad.join(' | ').slice(0, 300));
  console.log('capturas en', tmp);
  await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch(async (e) => { console.error(e); try { await globalThis.__page?.screenshot({ path: path.join(tmp, "fail.png") }); console.log("captura del fallo en", tmp); } catch { /* sin página */ } srv.kill(); process.exit(1); });
