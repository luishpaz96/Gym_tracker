// Evalúa el decodificador propio de códigos de barras (js/scan/barcode.js) en Chromium sobre el corpus sintético.
// Uso: NODE_PATH=$(npm root -g) node tests/scanner/eval-barcodes.cjs <dir> [--json salida.json]
const pw = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const repo = path.resolve(__dirname, '../..'); const dir = path.resolve(process.argv[2]);
const i = process.argv.indexOf('--json'); const OUT = i > 0 ? process.argv[i + 1] : null;
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]); const f = u.startsWith('/__corpus/') ? path.join(dir, u.slice(10)) : path.join(repo, u);
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(b); } }); });
(async () => {
  await new Promise((r) => srv.listen(0, r)); const port = srv.address().port;
  const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json')));
  const b = await pw.chromium.launch(); const pg = await b.newPage(); await pg.goto(`http://localhost:${port}/tests/scanner/harness.html`);
  const rows = [];
  for (const t of truth) {
    const r = await pg.evaluate(async (f) => {
      const { decodeBarcodeGray } = await import('/js/scan/barcode.js'); const { rgbaToGray } = await import('/js/scan/preprocess.js');
      const blob = await (await fetch('/__corpus/' + f)).blob(); const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      const cv = new OffscreenCanvas(bmp.width, bmp.height); const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0); const d = cx.getImageData(0, 0, bmp.width, bmp.height);
      const t0 = performance.now(); const res = await decodeBarcodeGray(rgbaToGray(d.data, bmp.width, bmp.height), bmp.width, bmp.height); return { res, ms: Math.round(performance.now() - t0) };
    }, t.file);
    rows.push({ t, ...r });
  }
  await b.close(); srv.close();
  const lv = {}; let fp = 0, neg = 0, wrong = 0; const bad = [];
  for (const { t, res, ms } of rows) {
    if (t.positive) { const s = (lv[t.level] ||= { n: 0, ok: 0, wrong: 0, ms: 0 }); s.n++; s.ms += ms; if (res && res.code === t.expect) s.ok++; else if (res) { s.wrong++; wrong++; bad.push(`WRONG ${t.file}: ${res.code} != ${t.expect}`); } else bad.push(`miss ${t.file}`); }
    else { neg++; if (res) { fp++; bad.push(`FALSE POSITIVE ${t.file}: ${res.code}`); } }
  }
  let md = '| Nivel | n | leídas | incorrectas | ms/img |\n|---|---|---|---|---|\n';
  for (const [l, s] of Object.entries(lv)) md += `| ${l} | ${s.n} | ${(100 * s.ok / s.n).toFixed(1)} % | ${s.wrong} | ${Math.round(s.ms / s.n)} |\n`;
  md += `\nNegativos: ${neg}, falsos positivos: ${fp}\n`; console.log(md); console.log(bad.join('\n'));
  if (OUT) fs.writeFileSync(OUT, JSON.stringify({ md, bad, lv, neg, fp, rows: rows.map((r) => ({ file: r.t.file, ok: !!(r.res && r.res.code === r.t.expect), got: r.res?.code || null, votes: r.res?.votes, err: r.res?.err, angles: r.res?.angles, ms: r.ms })) }, null, 1));
})();
