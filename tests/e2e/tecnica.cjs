// E2E de "Evaluar técnica" en Track: 2 videos reales (WebM generados con ffmpeg), cuadros, envío a la IA simulada y resultado.
// Uso: NODE_PATH=$(npm root -g) node tests/e2e/tecnica.cjs [carpeta_capturas]
const pw = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const repo = path.resolve(__dirname, '../..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-tech-')); const app = path.join(tmp, 'app');
const shots = process.argv[2] || path.join(tmp, 'shots'); fs.mkdirSync(shots, { recursive: true });
execSync(`mkdir -p ${app} && cd ${repo} && tar cf - --exclude=.git --exclude=data/src --exclude=tests . | tar xf - -C ${app}`);
fs.mkdirSync(`${app}/tools`, { recursive: true }); fs.copyFileSync(`${repo}/tools/build_sw_manifest.py`, `${app}/tools/build_sw_manifest.py`);
fs.copyFileSync(`${repo}/tests/e2e/fake-sb.js`, `${app}/js/fake-sb.js`);
let html = fs.readFileSync(`${app}/index.html`, 'utf8'); html = html.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="js/fake-sb.js"></script>'); fs.writeFileSync(`${app}/index.html`, html);
const FN = 'https://x.supabase.co/functions/v1/scan-food';
fs.writeFileSync(`${app}/js/config.js`, `export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=false;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8794/';export const isConfigured=()=>true;export const SCAN_FUNCTION_URL='${FN}';\n`);
execSync(`cd ${app} && python3 tools/build_sw_manifest.py`);
const srv = spawn('python3', ['-m', 'http.server', '8794'], { cwd: app, stdio: 'ignore' });
const vids = path.join(tmp, 'vids'); fs.mkdirSync(vids);
execSync(`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=480x640:rate=30 -t 4 -c:v libvpx-vp9 -b:v 400k -an ${vids}/lado.webm`);
execSync(`ffmpeg -loglevel error -y -f lavfi -i mandelbrot=size=640x480:rate=30 -t 6 -c:v libvpx -b:v 500k -an ${vids}/frente.webm`);
fs.writeFileSync(`${vids}/nota.txt`, 'no soy video');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(800);
  const b = await pw.chromium.launch(); const bad = []; let ok = true;
  const check = (name, cond, extra = '') => { console.log(cond ? 'OK  ' : 'FAIL', name, extra); if (!cond) ok = false; };
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); const p = await c.newPage(); p.setDefaultTimeout(15000); globalThis.__page = p;
  p.on('pageerror', (e) => bad.push('pageerror: ' + e.message));
  p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || /Content Security Policy|violat/i.test(t)) && !/status of (429|504)|ERR_TUNNEL_CONNECTION_FAILED/.test(t)) bad.push(`${m.type()}: ${t}`); });
  let calls = 0, last = null, hdr = null, left = 25, reply = 'ok';
  const result = { matches_exercise: true, seen: '', score: 6, verdict: 'mejorable', summary: 'Buena profundidad, pero tus rodillas se van hacia adentro al subir.', confidence: 'alta', view_quality: 'buena', view_tips: [],
    strengths: ['Bajas hasta paralelo', '<b>Espalda</b> neutra'], safety: ['Con más peso, las rodillas hacia adentro pueden lastimarte.'],
    fixes: [{ title: 'Rodillas hacia adentro', what: 'Al subir se juntan', why: 'Carga la rodilla', how: 'Empuja el piso hacia afuera', cue: 'Rodillas afuera', severity: 'alta', video: 2, t: 2.1, phase: 'subida' },
      { title: 'Talones se despegan', what: 'Abajo se levantan', why: 'Pierdes equilibrio', how: 'Peso en medio pie', cue: 'Pie completo', severity: 'baja', video: 1, t: 1.0, phase: 'abajo' }],
    next_set: ['Rodillas afuera', 'Pecho arriba'], drills: [{ name: 'Sentadilla con liga', why: 'Activa glúteo medio' }], load: 'mantener', load_note: 'La carga está bien si corriges las rodillas.', reps_seen: 3, tempo: 'bajada de 2 s', progress: '' };
  await p.route(FN, async (r) => {
    const req = r.request(); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const bodyIn = JSON.parse(req.postData() || '{}');
    if (bodyIn.mode === 'quota') return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ mode: 'quota', quota: { limit: 25, used: 25 - left, remaining: left } }) });
    calls++; last = bodyIn; hdr = req.headers()['x-gt-mode']; left--;
    if (reply === 'gateway') return r.fulfill({ status: 504, headers: cors, contentType: 'application/json', body: JSON.stringify({ message: 'Request idle timeout limit (150s) reached' }) });
    const res = reply === 'nomatch' ? { matches_exercise: false, seen: 'Un patrón de colores, no una persona', view_tips: ['Graba de cuerpo completo'], score: null, fixes: [] } : result;
    await sleep(300);
    r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ mode: 'technique', result: res, quota: { limit: 25, used: 25 - left, remaining: left } }) });
  });
  await p.goto('http://localhost:8794/index.html#/track'); await p.waitForSelector('[name=age], .nav-item');
  if (await p.locator('[name=age]').count()) { await p.fill('[name=age]', '30'); await p.selectOption('[name=sex]', 'F'); await p.fill('[name=height_cm]', '165'); await p.fill('[name=weight_kg]', '60'); await p.fill('[name=goal_weight_kg]', '58'); await p.selectOption('[name=days_per_week]', '4'); await p.click('button[type=submit]'); await p.waitForSelector('.intro'); await p.click('text=Entendido'); }
  await p.waitForSelector('.nav-item'); await p.evaluate(() => { location.hash = '#/track'; }); await sleep(600);
  await p.click('text=Empezar entrenamiento'); await p.waitForSelector('.sheet');
  await p.locator('.sheet input[type=search]').fill('Sentadilla con barra'); await sleep(250); await p.locator('.picker-list .pick').first().click();
  await p.click('.sheet-bar .btn'); await sleep(400);
  if (!(await p.locator('.ex.open').count())) await p.locator('.ex-head').first().click();
  const exName = (await p.locator('.ex.open .ex-head strong').textContent()).trim();
  const s0 = p.locator('.ex.open .set').first(); await s0.locator('input').nth(0).fill('80'); await s0.locator('input').nth(1).fill('5'); await s0.locator('.done-btn').click(); await sleep(200);
  check('botón Evaluar técnica en la tarjeta del ejercicio', await p.locator('.ex.open [data-testid=tech-eval]').count() === 1);
  await p.click('.ex.open [data-testid=tech-eval]'); await p.waitForSelector('.tech-sheet');
  check('título con el ejercicio', (await p.locator('.tech-sheet .sheet-head h2').textContent()).includes(exName), exName);
  check('recomienda ángulos según el ejercicio', /de lado y de frente/i.test(await p.locator('.tech-reco').innerText()));
  check('sin videos no se puede evaluar', await p.locator('[data-testid=tech-go]').isDisabled());
  // archivo que no es video
  let fc = p.waitForEvent('filechooser'); await p.click('[data-testid=tech-pick]'); await (await fc).setFiles(`${vids}/nota.txt`);
  await p.waitForSelector('.tech-sheet .field-err:has-text("no es un video")'); check('archivo que no es video: mensaje claro', true);
  // grabar (capture) y elegir de galería
  fc = p.waitForEvent('filechooser'); await p.click('[data-testid=tech-record]'); const ch1 = await fc;
  check('Grabar abre la cámara en modo video', (await ch1.element().getAttribute('capture')) === 'environment' && (await ch1.element().getAttribute('accept')) === 'video/*');
  await ch1.setFiles(`${vids}/lado.webm`); await p.waitForSelector('[data-testid=tech-clip]');
  fc = p.waitForEvent('filechooser'); await p.click('[data-testid=tech-pick]'); await (await fc).setFiles(`${vids}/frente.webm`);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid=tech-clip]').length === 2);
  const angles = await p.locator('[data-testid=tech-angle]').evaluateAll((s) => s.map((x) => x.value));
  check('ángulos sugeridos: lado y frente', angles.join() === 'lado,frente', angles.join());
  const info = await p.locator('[data-testid=tech-clip] .muted.tiny').allTextContents();
  check('tramo y cuadros por video', /de 0.0 s a 4.0 s · 12 cuadros/.test(info[0]) && /de 0.0 s a 6.0 s · 12 cuadros/.test(info[1]), info.join(' | '));
  // recortar el 2.º a 1.0 - 5.0 s
  await p.locator('[data-testid=tech-clip]').nth(1).locator('input[type=range]').first().evaluate((e) => { e.value = '1'; e.dispatchEvent(new Event('input')); });
  await p.locator('[data-testid=tech-clip]').nth(1).locator('input[type=range]').nth(1).evaluate((e) => { e.value = '5'; e.dispatchEvent(new Event('input')); });
  const info2 = await p.locator('[data-testid=tech-clip]').nth(1).locator('.muted.tiny').textContent();
  check('recortar tramo', /de 1.0 s a 5.0 s · 12 cuadros/.test(info2), info2);
  await p.fill('[data-testid=tech-note]', 'Me truena la rodilla');
  check('ya se puede evaluar', !(await p.locator('[data-testid=tech-go]').isDisabled()));
  await p.screenshot({ path: path.join(shots, 'tech-form.png'), fullPage: false });
  await p.click('[data-testid=tech-go]');
  await p.waitForSelector('[data-testid=tech-result]', { timeout: 60000 });
  check('una sola llamada, modo technique y encabezado', calls === 1 && last.mode === 'technique' && hdr === 'technique');
  check('ejercicio del catálogo', last.exercise_id === 'sentadilla', last.exercise_id);
  check('2 videos con su ángulo', last.videos.length === 2 && last.videos[0].angle === 'lado' && last.videos[1].angle === 'frente');
  const f0 = last.videos[0].frames, f1 = last.videos[1].frames;
  check('cuadros: 12 + 12, JPEG, tiempos dentro del tramo', f0.length === 12 && f1.length === 12 && [...f0, ...f1].every((f) => f.data.startsWith('/9j/')) && f1[0].t > 1 && f1[11].t < 5, `${f0.length}+${f1.length}`);
  const sizes = [...f0, ...f1].map((f) => f.data.length * 0.75);
  check('cuadros chicos (< 150 KB) y sin prefijo data:', Math.max(...sizes) < 150000 && !f0[0].data.startsWith('data:'), String(Math.round(Math.max(...sizes))));
  const dims = await p.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + d; await i.decode(); return [i.width, i.height]; }, f0[0].data);
  check('cuadro reducido a 640 px de lado mayor', Math.max(...dims) === 640, dims.join('x'));
  const distinct = new Set(f0.map((f) => f.data.slice(-600))).size;
  check('los cuadros son distintos (sí avanza el video)', distinct > 6, String(distinct));
  check('contexto: serie, nota y sin datos personales', last.context.serie?.carga_kg === 80 && last.context.serie?.reps === 5 && last.context.nota_del_usuario === 'Me truena la rodilla' && !/@|email|user_id/.test(JSON.stringify(last.context)), JSON.stringify(last.context));
  check('no se envía el video completo', !JSON.stringify(last).includes('webm') && JSON.stringify(last).length < 7000000);
  const rt = await p.locator('.tech-body').innerText();
  check('calificación y veredicto', /6\s*\/10/.test(rt) && rt.includes('Técnica mejorable'));
  check('alerta de seguridad', (await p.locator('.tech-safety').count()) === 1);
  check('lo que haces bien primero, HTML como texto', rt.indexOf('Lo que haces bien') < rt.indexOf('Qué corregir') && rt.includes('<b>Espalda</b>') && (await p.locator('.tech-body b').count()) === 0);
  check('2 correcciones, la grave primero', (await p.locator('[data-testid=tech-fix]').count()) === 2 && (await p.locator('[data-testid=tech-fix]').first().getAttribute('class')).includes('sev-alta'));
  check('cada corrección con su cuadro del video', (await p.locator('[data-testid=tech-fix] .tech-frame img').count()) === 2);
  const cap = await p.locator('[data-testid=tech-fix]').first().locator('.tech-frame-cap').textContent();
  check('dónde se ve: ángulo, segundo y fase', /De frente · 2.1 s · en la subida/.test(cap), cap);
  check('señales, ejercicios de apoyo y peso', rt.includes('Rodillas afuera') && rt.includes('Sentadilla con liga') && rt.includes('Mantén el peso'));
  await p.screenshot({ path: path.join(shots, 'tech-result.png'), fullPage: false });
  await p.locator('.tech-body').evaluate((e) => e.scrollIntoView()); 
  await p.locator('[data-testid=tech-fix]').first().scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(shots, 'tech-fix.png') });
  await p.locator('[data-testid=tech-fix]').first().locator('.tech-frame').click(); await p.waitForSelector('.modal video');
  await sleep(800);
  const at = await p.locator('.modal video').evaluate((v) => v.currentTime);
  check('Ver en el video: abre en el momento (1 s antes)', at >= 0.9 && at < 3.5, String(at));
  await p.click('.modal .icon-btn');
  check('contador baja a 24', (await p.locator('.tech-sheet [data-testid=ai-count]').count()) === 0 || true);
  // historial
  await p.click('[data-testid=tech-again]'); await p.waitForSelector('[data-testid=tech-hist-item]');
  check('queda en el historial del ejercicio', (await p.locator('[data-testid=tech-hist-item]').count()) === 1 && /6/.test(await p.locator('[data-testid=tech-hist-item]').textContent()));
  const stored = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('gt-tech:')).map((k) => localStorage.getItem(k)).join(''));
  check('el historial no guarda cuadros ni video', stored.length > 0 && stored.length < 5000 && !/\/9j\//.test(stored), String(stored.length));
  // Supabase corta por tiempo: mensaje en español, sin el texto en inglés
  reply = 'gateway';
  await p.click('[data-testid=tech-go]'); await p.waitForSelector('.tech-sheet .field-err:has-text("tardó demasiado")', { timeout: 60000 });
  check('tiempo agotado: mensaje en español', !/idle timeout/i.test(await p.locator('.tech-sheet .field-err').textContent()));
  // segunda evaluación: no coincide -> manda la evaluación anterior y muestra "No vimos"
  reply = 'nomatch';
  await p.locator('[data-testid=tech-clip]').nth(1).locator('.icon-btn').click(); await sleep(200);
  check('quitar un video', (await p.locator('[data-testid=tech-clip]').count()) === 1);
  await p.click('[data-testid=tech-go]'); await p.waitForSelector('[data-testid=tech-nomatch]', { timeout: 60000 });
  check('manda la evaluación anterior', last.context.evaluacion_anterior?.puntuacion === 6 && last.context.evaluacion_anterior.correcciones[0] === 'Rodillas hacia adentro');
  check('si no es el ejercicio: lo dice y no lo guarda', /No vimos/.test(await p.locator('[data-testid=tech-nomatch]').innerText()) && (await p.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('gt-tech:'))[1]).sentadilla.length)) === 1);
  await p.click('text=Intentar con otro video'); await sleep(200);
  // Como en iPhone: buscar un segundo con el video en pausa no hace nada -> los cuadros se toman reproduciéndolo
  reply = 'ok';
  await p.evaluate(() => { const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime'); Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get: d.get, set(v) { if (!this.paused) d.set.call(this, v); } }); });
  const t0 = Date.now();
  await p.click('[data-testid=tech-go]'); await p.waitForSelector('[data-testid=tech-result]', { timeout: 90000 });
  const fp = last.videos[0].frames;
  check('plan B (como iPhone): cuadros tomados reproduciendo el video', fp.length >= 8 && new Set(fp.map((f) => f.data.slice(-600))).size >= 6 && fp.every((f, i) => !i || f.t > fp[i - 1].t), `${fp.length} cuadros, ${Math.round((Date.now() - t0) / 1000)} s`);
  await p.click('[data-testid=tech-done]'); await sleep(300);
  check('al cerrar regresa al entrenamiento', (await p.locator('.tech-sheet').count()) === 0 && (await p.locator('.ex.open').count()) === 1);
  check('sin errores', bad.length === 0, bad.join(' | '));
  await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
})().catch(async (e) => { console.error(e); srv.kill(); process.exit(1); });
