// Worker de OCR sobre tesseract-core 7 (API embind), igual que tesseract.js/src/worker-script. Clásico (importScripts).
// Mensajes: {type:'init', coreUrl, wasm, langs:{eng:ArrayBuffer,spa:ArrayBuffer}} → {type:'ready'}
//           {type:'recognize', id, w, h, data(Uint8 gris), psm} → {type:'result', id, text, conf}
/* global TesseractCore */
let mod = null, api = null, langKey = '';
const post = (m) => self.postMessage(m);

async function init({ coreUrl, wasm, langs }) {
  self.importScripts(coreUrl);
  if (typeof TesseractCore === 'undefined') throw new Error('No se pudo cargar el núcleo de OCR');
  mod = await TesseractCore({ wasmBinary: wasm, print() {}, printErr() {}, TesseractProgress: (p) => post({ type: 'progress', progress: Math.max(0, Math.min(1, (p - 30) / 70)) }) });
  for (const [lang, buf] of Object.entries(langs)) mod.FS.writeFile(`./${lang}.traineddata`, new Uint8Array(buf));
  langKey = Object.keys(langs).sort().reverse().join('+'); // spa+eng
  api = new mod.TessBaseAPI();
  const st = api.Init(null, langKey, 1, null); // 1 = solo LSTM
  if (st === -1) throw new Error('No se pudieron cargar los modelos de idioma');
  api.SetVariable('user_defined_dpi', '300');
  api.SetVariable('preserve_interword_spaces', '1');
}

function recognize({ w, h, data, psm }) {
  const head = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`);
  const file = new Uint8Array(head.length + data.length); file.set(head); file.set(new Uint8Array(data.buffer || data), head.length);
  mod.FS.writeFile('/input', file);
  api.SetVariable('tessedit_pageseg_mode', String(psm || 3));
  if (api.SetImageFile(1, 0) === 1) throw new Error('No se pudo leer la imagen');
  api.Recognize(null);
  return { text: api.GetUTF8Text(), conf: api.MeanTextConf() };
}

self.addEventListener('message', async (e) => {
  const m = e.data || {};
  try {
    if (m.type === 'init') { await init(m); post({ type: 'ready' }); }
    else if (m.type === 'recognize') { const r = recognize(m); post({ type: 'result', id: m.id, text: String(r.text || '').slice(0, 20000), conf: r.conf }); }
    else if (m.type === 'close') { try { api?.End(); } catch { /* ya cerrado */ } self.close(); }
  } catch (err) { post({ type: 'error', id: m.id, message: String(err?.message || err).slice(0, 200) }); }
});
