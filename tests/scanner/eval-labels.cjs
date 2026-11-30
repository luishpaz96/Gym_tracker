// Evalúa el pipeline de etiquetas con tesseract NATIVO: preprocesado (el mismo js/scan/preprocess.js, ejecutado en Chromium),
// lectura con tesseract CLI y el mismo parser/decisor del teléfono. Uso:
//   NODE_PATH=$(npm root -g) node tests/scanner/eval-labels.cjs <dir_imagenes> [--limit N] [--json salida.json]
const pw = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { execFile } = require('child_process');
const repo = path.resolve(__dirname, '../..'); const dir = path.resolve(process.argv[2]);
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LIMIT = Number(arg('--limit', 1e9)); const LEVELS = arg('--levels', null); const TARGET = Number(arg('--target', 0)); const ONLY = arg('--variant', null); const OPTS = JSON.parse(arg('--opts', '{}')); const PASSES = Number(arg('--passes', 5)); const OUT = arg('--json', null); const CONC = Number(arg('--conc', 4)); const LANG = arg('--lang', 'spa+eng');
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]); const f = u.startsWith('/__corpus/') ? path.join(dir, u.slice(10)) : path.join(repo, u);
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(b); } });
});
const run = (file, psm) => new Promise((ok) => execFile('tesseract', [file, 'stdout', '-l', LANG, '--psm', String(psm), '-c', 'user_defined_dpi=300'], { maxBuffer: 1 << 24, env: { ...process.env, OMP_THREAD_LIMIT: '1' } }, (e, so) => ok(e ? '' : so)));
(async () => {
  const { readLabel } = await import(path.join(repo, 'js/scan/label-scan.js'));
  await new Promise((r) => srv.listen(0, r)); const port = srv.address().port;
  const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'))).filter((t) => !LEVELS || LEVELS.split(',').includes(t.level)).slice(0, LIMIT);
  const b = await pw.chromium.launch(); const pg = await b.newPage(); await pg.goto(`http://localhost:${port}/tests/scanner/harness.html`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'evl-')); const rows = []; let next = 0;
  const one = async (t) => {
    const raw = await pg.evaluate(async ([f, TG, OP]) => {
      const { labelVariants } = await import('/js/scan/preprocess.js');
      const blob = await (await fetch('/__corpus/' + f)).blob(); const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      const cv = new OffscreenCanvas(bmp.width, bmp.height); const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0); const d = cx.getImageData(0, 0, bmp.width, bmp.height);
      const vs = labelVariants(d.data, bmp.width, bmp.height, { ...OP, ...(TG ? { target: TG } : {}) });
      const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
      return vs.map((v) => ({ name: v.name, w: v.w, h: v.h, b64: b64(v.data) }));
    }, [t.file, TARGET, OPTS]);
    const variants = raw.map((v) => { const p = path.join(tmp, `${t.file}.${v.name}.pgm`); fs.writeFileSync(p, Buffer.concat([Buffer.from(`P5\n${v.w} ${v.h}\n255\n`), Buffer.from(v.b64, 'base64')])); return { name: v.name, path: p }; }).filter((v) => !ONLY || v.name === ONLY);
    const out = await readLabel(variants, (v, psm) => run(v.path, psm), { maxPasses: PASSES });
    return { t, out };
  };
  await Promise.all(Array.from({ length: CONC }, async () => { while (next < truth.length) { const t = truth[next++]; try { rows.push(await one(t)); } catch (e) { console.error(t.file, e.message); } process.stderr.write('.'); } }));
  console.error(''); await b.close(); srv.close();
  const { scoreRows } = await import('./score.mjs');
  const sc = scoreRows(rows.map(({ t, out }) => ({ t, res: out.res }))); const md = sc.md, stats = sc.stats, details = sc.details;
  console.log(md); if (details.length) console.log('Errores silenciosos:\n' + details.join('\n'));
  if (OUT) fs.writeFileSync(OUT, JSON.stringify({ md, stats, details, rows: rows.map(({ t, out }) => ({ file: t.file, level: t.level, variant: out.variant, psm: out.psm, text: out.text, res: out.res })) }, null, 1));
})();
