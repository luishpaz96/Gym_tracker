// Escáner: foto del platillo (IA), etiqueta nutrimental (OCR en el teléfono) y código de barras.
// Todo texto que viene del OCR, de la IA o de Open Food Facts es DATO: se muestra con textContent, con largo limitado.
import { el, clear, toast, openModal, openSheet, icon, fmtNum, confirmDialog } from '../ui.js';
import { aiButton, quotaBadge, noteAiResponse } from '../aiquota.js';
import { newId } from '../api.js';
import * as CFG from '../config.js';
const SCAN_FUNCTION_URL = CFG.SCAN_FUNCTION_URL || (CFG.SUPABASE_URL ? `${CFG.SUPABASE_URL}/functions/v1/scan-food` : ''); // tolera un config.js sin el campo
import { loadDishes, loadRecipes } from '../data.js';
import { entryFromDish, entryFromRecipe, entryFromFood, plWord } from '../nutrition.js';
import { buildIndex, matchItem } from '../scan/matcher.js';
import { validateUserFood, entryFromUserFood, findByBarcode } from '../scan/userfoods.js';
import { lookupBarcode, validBarcode } from '../scan/off.js';
import { decodeBarcodeGray } from '../scan/barcode.js';
import { rgbaToGray, labelVariants } from '../scan/preprocess.js';
import { readLabel, isGood } from '../scan/label-scan.js';
import { ocrReady, downloadOcr, createOcr, OCR_TOTAL_MB } from '../scan/ocr.js';
import { openLogEntry } from './logentry.js';
import { openPicker } from './comida.js';

export const PRIVACY = 'Powered by Gemini';
// append que ignora null/undefined/false (el append nativo del DOM los convierte en el texto "null")
const put = (n, ...c) => n.append(...c.flat(Infinity).filter((x) => x != null && x !== false));
const T = (s, n = 80) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]/gu, '').slice(0, n); // sin emoji
const num = (v) => Number(String(v).replace(',', '.'));
const PEND_KEY = 'gt_pending_barcodes';
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

// ---------- imagen ----------
function pickFile() {
  return new Promise((resolve) => {
    const inp = el('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'visually-hidden', 'aria-hidden': 'true', tabindex: '-1' });
    const done = (f) => { inp.remove(); resolve(f); };
    inp.addEventListener('change', () => done(inp.files?.[0] || null));
    inp.addEventListener('cancel', () => done(null));
    document.body.append(inp); inp.click();
  });
}
async function loadCanvas(file, maxSide) {
  let bmp = null;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(file);
    try { bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('imagen')); im.src = url; }); } finally { URL.revokeObjectURL(url); }
  }
  const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight, k = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c; // al re-dibujar se pierde EXIF/GPS
}
const toB64 = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => { if (!b) return rej(new Error('jpeg')); const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(b); }, 'image/jpeg', 0.8));
const thumbOf = (canvas) => { const t = el('canvas', { class: 'scan-thumb', 'aria-label': 'Foto de la etiqueta' }); const k = Math.min(1, 360 / Math.max(canvas.width, canvas.height)); t.width = Math.round(canvas.width * k); t.height = Math.round(canvas.height * k); t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height); return t; };

// ---------- entrada ----------
export function openScan(ctx, opts) {
  const body = el('div', { class: 'scan-choices' });
  const m = openModal('Escanear comida', body);
  const btn = (label, sub, ic, go) => el('button', { class: 'btn block big scan-choice', type: 'button', 'data-scan': go.name, on: { click: () => go() } }, el('span', { class: 'scan-choice-ic' }, icon(ic)), el('span', { class: 'grow' }, el('strong', { text: label }), el('span', { class: 'muted small block', text: sub })));
  async function foto() { const f = await pickFile(); if (!f) return; m.close(); photoFlow(ctx, opts, f); }
  async function etiqueta() { const f = await pickFile(); if (!f) return; m.close(); labelFlow(ctx, opts, f); }
  function barras() { m.close(); barcodeFlow(ctx, opts); }
  const fotoBtn = btn('Foto del platillo', 'La IA identifica el platillo y propone porciones', 'ia', foto);
  fotoBtn.classList.add('ai-premium'); fotoBtn.append(quotaBadge(ctx) || '');
  put(body, fotoBtn, btn('Etiqueta', 'Lee la tabla nutrimental, sin internet', 'camara', etiqueta), btn('Código de barras', 'Busca el producto en Open Food Facts', 'camara', barras),
    el('p', { class: 'muted small', text: 'La cámara solo se abre cuando eliges una opción. Nada se registra sin que lo confirmes.' }));
  return m;
}
// Botón "Agregar con IA" del menú Agregar a la comida (describes con texto, sin cámara)
export function textButton(ctx, opts) {
  return aiButton(ctx, { label: 'Agregar con IA', testid: 'text-open', cls: 'text-ai', onClick: () => textFlow(ctx, opts) });
}
// Capturar un alimento a mano (queda en Mis alimentos para reusarlo).
export function manualButton(ctx, opts) {
  return el('button', { class: 'btn small manual-btn', type: 'button', 'data-testid': 'manual-open', on: { click: () => openProductForm(ctx, { draft: { source: 'manual' }, opts, manual: true }) } }, icon('mas'), el('span', { text: 'Capturar a mano' }));
}
export function scanButton(ctx, opts, label = 'Escanear') {
  return el('button', { class: 'btn small scan-btn', type: 'button', 'aria-label': 'Escanear: foto del platillo, etiqueta o código de barras', 'data-testid': 'scan-open', on: { click: () => openScan(ctx, opts) } }, icon('camara'), label ? el('span', { text: label }) : null);
}

// ---------- foto del platillo ----------
let idxCache = null;
async function catalogIndex() {
  if (idxCache) return idxCache;
  const [d, r] = await Promise.all([loadDishes(), loadRecipes()]);
  return (idxCache = { idx: buildIndex({ dishes: d.dishes, recipes: r.recipes, foods: d.foods }), dishes: d });
}
function fallbackPicker(ctx, opts, why) {
  const box = openModal('Foto del platillo', el('div', {}, el('p', { text: why }), el('p', { class: 'muted small', text: 'Mientras tanto puedes buscar el platillo a mano.' }),
    el('button', { class: 'btn primary block', type: 'button', on: { click: () => { box.close(); openPicker(ctx, { ...opts, initialTab: 'platillos' }); } } }, 'Buscar en Platillos')));
}
async function callScan(ctx, mode, canvas, text = '') {
  if (!SCAN_FUNCTION_URL) return { error: 'notconfigured' };
  if (!navigator.onLine) return { error: 'offline' };
  const token = await ctx.api.accessToken?.();
  if (!token) return { error: 'noauth' };
  const payload = mode === 'text' ? { mode, text } : { mode, mime: 'image/jpeg', image: await toB64(canvas) };
  let r; try { r = await fetch(SCAN_FUNCTION_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(payload) }); } catch { return { error: 'offline' }; }
  let j = null; try { j = await r.json(); } catch { /* sin cuerpo */ }
  noteAiResponse(ctx, r.status, j);
  if (r.status === 404 || (r.status === 503 && j?.error === 'config')) return { error: 'inactive' };
  if (!r.ok) return { error: 'http', status: r.status, message: T(j?.message, 160) + (j?.detail ? ` (Detalle: ${T(j.detail, 180)})` : '') };
  return { result: j?.result ?? null };
}
const MSG = { inactive: 'La foto con IA aún no está activada.', notconfigured: 'El análisis con IA aún no está configurado en esta app (no configurado).', offline: 'Sin conexión: el análisis con IA necesita internet.', noauth: 'Inicia sesión para usar el análisis con IA.' };

export async function photoFlow(ctx, opts, file) {
  const box = openModal('Analizando la foto…', el('div', { class: 'scan-wait', role: 'status' }, el('p', { text: 'Preparando la imagen…' })));
  let canvas, out;
  try { canvas = await loadCanvas(file, 1024); out = await callScan(ctx, 'dish', canvas); } catch { out = { error: 'img' }; }
  box.close();
  if (out.error === 'img') return toast('No se pudo leer la foto', 'bad');
  if (out.error && out.error !== 'http') return fallbackPicker(ctx, opts, MSG[out.error]);
  if (out.error === 'http') return fallbackPicker(ctx, opts, out.message || 'El análisis con IA falló. Intenta de nuevo.');
  const res = out.result;
  if (!res || !res.is_food || !Array.isArray(res.items) || !res.items.length) return fallbackPicker(ctx, opts, 'No se reconoció comida en la foto.');
  showDishResults(ctx, opts, res, thumbOf(canvas));
}

// ---------- describir con texto (sin foto) ----------
export const MAX_TEXT = 300;
export function textFlow(ctx, opts, initial = '') {
  const ta = el('textarea', { class: 'input', rows: 3, maxlength: MAX_TEXT, 'data-testid': 'text-meal', 'aria-label': 'Qué comiste' });
  ta.value = initial;
  const count = el('span', { class: 'muted small', text: `0/${MAX_TEXT}` });
  const err = el('p', { class: 'field-err', role: 'alert' });
  const go = aiButton(ctx, { label: 'Calcular con IA', testid: 'text-go' });
  const upd = () => { count.textContent = `${ta.value.length}/${MAX_TEXT}`; go.disabled = ta.value.trim().length < 2; };
  ta.addEventListener('input', upd); upd();
  const box = openModal('Agregar con IA', el('div', {},
    el('label', { class: 'field' }, el('span', { text: 'Qué y cuánto comiste (marca o lugar si lo sabes)' }), ta), el('div', { class: 'row end' }, count), err, go,
    el('p', { class: 'muted small privacy', text: PRIVACY })));
  go.addEventListener('click', async () => {
    const text = ta.value.trim().slice(0, MAX_TEXT); if (text.length < 2) return;
    go.disabled = true; go.setLabel('Calculando…'); err.textContent = '';
    const out = await callScan(ctx, 'text', null, text).catch(() => ({ error: 'offline' }));
    go.disabled = false; go.setLabel('Calcular con IA');
    if (out.error === 'http') { err.textContent = out.message || 'El análisis con IA falló. Intenta de nuevo.'; return; }
    if (out.error) { err.textContent = MSG[out.error] || 'No se pudo analizar.'; return; }
    const res = out.result;
    if (!res || !res.is_food || !Array.isArray(res.items) || !res.items.length) { err.textContent = 'No identifiqué comida en lo que escribiste. Intenta con más detalle (qué, cuánto, marca).'; return; }
    box.close(); showDishResults(ctx, opts, res, null, 'Resultado de tu descripción');
  });
  setTimeout(() => ta.focus(), 50);
  return box;
}

const TAGS = [['cerdo', 'cerdo'], ['lácteos', 'lácteos'], ['mariscos', 'mariscos']];
export const containsTags = (dish) => TAGS.filter(([k]) => (dish?.tags || []).includes(k)).map(([, label]) => label);
const clampN = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };

async function showDishResults(ctx, opts, res, thumb, title = 'Resultados de la foto') {
  const { idx } = await catalogIndex();
  const rows = res.items.slice(0, 8).map((it) => {
    const mt = matchItem(it, idx);
    const options = mt.options.map((o) => ({ ...o }));
    const est = it.est && it.est.kcal != null ? it.est : null;
    if (est) options.push({ kind: 'ai', item: { name: T(it.name), est }, score: 0 });
    const row = { it, options, pick: mt.confident || !est ? 0 : options.length - 1, on: true, amount: 1 };
    return row;
  });
  const defAmount = (r) => {
    const o = r.options[r.pick]; if (!o) return 1;
    if (o.kind === 'dish') return clampN(r.it.portion_multiplier ?? (r.it.grams && o.item.portion_g ? r.it.grams / o.item.portion_g : 1), 0.25, 20, 1);
    if (o.kind === 'recipe') return clampN(r.it.portion_multiplier ?? 1, 0.25, 20, 1);
    return clampN(r.it.grams ?? 100, 1, 3000, 100);
  };
  rows.forEach((r) => { r.amount = Math.round(defAmount(r) * 100) / 100; });
  const sheet = openSheet(title);
  const list = el('ul', { class: 'list scan-results' });
  const total = el('p', { class: 'macro-line', 'aria-live': 'polite' });
  const err = el('p', { class: 'field-err', role: 'alert' });
  const add = el('button', { class: 'btn primary block big', type: 'button', 'data-testid': 'scan-confirm' }, 'Registrar');
  const macrosOf = (r) => {
    const o = r.options[r.pick]; if (!o || !(r.amount > 0)) return null;
    if (o.kind === 'dish') { const k = r.amount, p = o.item.per_portion; return { kcal: p.kcal * k, p: p.p * k, c: p.c * k, f: p.f * k }; }
    if (o.kind === 'recipe') { const k = r.amount, p = o.item.per_serving; return { kcal: p.kcal * k, p: p.p * k, c: p.c * k, f: p.f * k }; }
    if (o.kind === 'food') { const k = r.amount / 100; return { kcal: o.item.kcal * k, p: o.item.p * k, c: o.item.c * k, f: o.item.f * k }; }
    const e = o.item.est, g = r.it.grams, k = g ? r.amount / g : r.amount / 100; return { kcal: e.kcal * (g ? k : k), p: (e.p || 0) * k, c: (e.c || 0) * k, f: (e.f || 0) * k };
  };
  const unitLabel = (o) => {
    if (o?.kind === 'dish' && o.item.portion?.name) { const [w, ...rest] = o.item.portion.name.split(' '); return `Cantidad (${[plWord(w), ...rest].join(' ')})`; }
    return o?.kind === 'dish' || o?.kind === 'recipe' ? 'Porciones' : 'Gramos';
  };
  const portionHint = (o) => (o?.kind === 'dish' && o.item.portion?.name ? `1 = ${o.item.portion.name}${o.item.portion_g ? ` (≈ ${o.item.portion_g} g)` : ''}` : o?.kind === 'recipe' ? '1 = 1 porción de la receta' : '');
  function paint() {
    clear(list); let kc = 0, n = 0;
    rows.forEach((r) => {
      const o = r.options[r.pick], m = macrosOf(r);
      const amount = el('input', { class: 'input scan-amt', type: 'text', inputmode: 'decimal', maxlength: 7, value: String(r.amount), 'aria-label': `${unitLabel(o)} de ${T(r.it.name)}`, on: { input: (e) => { r.amount = num(e.target.value); macroEl.textContent = lineOf(r); summary(); } } });
      const lineOf = (x) => { const mm = macrosOf(x); return mm ? `${fmtNum(mm.kcal)} kcal · P ${fmtNum(mm.p, 1)} g · C ${fmtNum(mm.c, 1)} g · G ${fmtNum(mm.f, 1)} g` : 'Cantidad no válida'; };
      const macroEl = el('span', { class: 'muted small block', text: lineOf(r) });
      const tags = o?.kind === 'dish' ? containsTags(o.item) : [];
      const chips = r.options.map((op, i) => el('button', { class: `chip${i === r.pick ? ' on' : ''}`, type: 'button', 'aria-pressed': String(i === r.pick), on: { click: () => { r.pick = i; r.amount = Math.round(defAmount(r) * 100) / 100; paint(); } } }, op.kind === 'ai' ? 'Estimado por IA' : T(op.item.name, 40)));
      list.append(el('li', { class: `scan-row${r.on ? '' : ' off'}` },
        el('label', { class: 'row gap' }, el('input', { type: 'checkbox', checked: r.on ? '' : null, 'aria-label': `Incluir ${T(r.it.name)}`, on: { change: (e) => { r.on = e.target.checked; summary(); } } }), el('strong', { class: 'grow', text: o ? (o.kind === 'ai' ? T(o.item.name) : T(o.item.name)) : T(r.it.name) })),
        el('div', { class: o && o.kind !== 'ai' ? 'db-badge' : 'ai-badge', text: o && o.kind !== 'ai' ? 'según nuestra base' : 'estimado por IA' }),
        r.options.length > 1 ? el('div', { class: 'chips' }, chips) : null,
        el('label', { class: 'field' }, el('span', { text: unitLabel(o) }), amount), portionHint(o) ? el('span', { class: 'muted small block', 'data-testid': 'portion-hint', text: portionHint(o) }) : null, macroEl,
        tags.length ? el('p', { class: 'tag-note small', text: `Contiene ${tags.join(' · ')}` }) : null));
      if (r.on && m) { kc += m.kcal; n++; }
    });
    summary();
    function summary() { let k = 0, c = 0; rows.forEach((r) => { const m = macrosOf(r); if (r.on && m) { k += m.kcal; c++; } }); total.textContent = `${c} elemento${c === 1 ? '' : 's'} · ${fmtNum(k)} kcal`; add.disabled = !c; }
    void kc; void n;
  }
  add.addEventListener('click', async () => {
    const slot = opts.slot || 1, date = opts.date;
    add.disabled = true; err.textContent = '';
    try {
      let saved = 0;
      for (const r of rows) {
        if (!r.on) continue; const o = r.options[r.pick]; if (!o || !(r.amount > 0)) continue;
        const base = { id: newId(), logged_on: date, meal_slot: slot };
        let entry;
        if (o.kind === 'dish') entry = entryFromDish(o.item, r.amount, base);
        else if (o.kind === 'recipe') entry = entryFromRecipe(o.item, r.amount, base);
        else if (o.kind === 'food') entry = entryFromFood(o.item, r.amount, base);
        else {
          const e = o.item.est, g = r.it.grams || 100, k = 100 / g;
          const v = validateUserFood({ name: o.item.name, kcal: e.kcal * k, p: (e.p || 0) * k, c: (e.c || 0) * k, f: (e.f || 0) * k, fiber: e.fiber != null ? e.fiber * k : null, source: 'photo_ai' });
          if (!v.ok) { toast(`"${T(o.item.name, 30)}" tiene valores no válidos; se omitió`, 'bad'); continue; }
          const u = await ctx.api.saveUserFood({ ...v.value, id: newId() }); entry = entryFromUserFood(u, r.amount, base);
        }
        await ctx.api.saveFoodLog(entry); saved++;
      }
      await ctx.refreshFood(); sheet.close(); toast(`Registrado${saved === 1 ? '' : 's'}: ${saved}`); opts.onSaved?.();
    } catch (e) { console.warn(e?.message); err.textContent = 'No se pudo guardar. Intenta de nuevo.'; add.disabled = false; }
  });
  put(sheet.body, el('p', { class: 'muted small privacy', text: PRIVACY }), thumb ? el('div', { class: 'scan-photo' }, thumb) : null, list, total, err, add);
  paint();
}

// ---------- formulario de producto (etiqueta / código de barras / manual) ----------
const shown = (k, v) => { if (v == null || v === '') return ''; const n = Number(v); if (!Number.isFinite(n) || ['name', 'brand', 'serving_name', 'barcode'].includes(k)) return String(v); return k === 'kcal' || k === 'sodium_mg' ? String(Math.round(n)) : String(Math.round(n * 10) / 10); }; // kcal entero, g con 1 decimal
const FORM = [['name', 'Nombre', 'text'], ['brand', 'Marca', 'text'], ['serving_g', 'Porción (g)', 'decimal'], ['serving_name', 'Nombre de la porción', 'text'], ['kcal', 'Calorías por 100 g', 'decimal'], ['p', 'Proteína por 100 g', 'decimal'], ['c', 'Carbohidratos por 100 g', 'decimal'], ['f', 'Grasa por 100 g', 'decimal'], ['fiber', 'Fibra por 100 g', 'decimal'], ['sugar', 'Azúcares por 100 g', 'decimal'], ['sodium_mg', 'Sodio (mg) por 100 g', 'decimal'], ['barcode', 'Código de barras', 'numeric']];
const NUTRI = ['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium_mg'];
// manual: captura a mano (valores por 100 g o por porción). draft.id: editar uno de Mis alimentos.
export function openProductForm(ctx, { draft, thumb, doubtful = new Set(), notes = [], opts, onAI, manual = false }) {
  const sheet = openSheet(draft.id ? 'Editar alimento' : manual ? 'Capturar alimento' : 'Revisa el producto');
  const inputs = {}, errs = {}, labels = {};
  let basis = '100';
  const fields = FORM.filter(([k]) => !(manual && k === 'barcode')).map(([k, label, mode]) => {
    const input = el('input', { class: `input${doubtful.has(k) ? ' flag' : ''}`, type: 'text', inputmode: mode === 'text' ? 'text' : mode, maxlength: k === 'name' ? 80 : k === 'brand' ? 60 : k === 'serving_name' ? 30 : 14, value: shown(k, draft[k]), 'aria-label': label, 'aria-invalid': doubtful.has(k) ? 'true' : null, 'data-field': k });
    inputs[k] = input; errs[k] = el('p', { class: 'field-err', role: 'alert' });
    labels[k] = el('span', { text: doubtful.has(k) ? `${label} · revisa este dato` : label });
    return el('label', { class: `field${doubtful.has(k) ? ' flag-field' : ''}` }, labels[k], input, errs[k]);
  });
  // A mano: elegir si los valores son por 100 g o por porción (se guardan por 100 g).
  const basisSeg = manual ? el('div', { class: 'seg', role: 'group', 'aria-label': 'Valores por', 'data-testid': 'manual-basis' }) : null;
  if (manual) {
    const paint = () => {
      [...basisSeg.children].forEach((b) => { const on = b.dataset.b === basis; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      for (const [k, label] of FORM) if (NUTRI.includes(k) && labels[k]) labels[k].textContent = basis === '100' ? label : label.replace('por 100 g', 'por porción');
      labels.serving_g.textContent = basis === '100' ? 'Porción (g)' : 'Porción (g) · obligatorio';
    };
    for (const [b, t] of [['100', 'Por 100 g'], ['porcion', 'Por porción']]) basisSeg.append(el('button', { class: 'seg-btn', type: 'button', 'data-b': b, on: { click: () => { basis = b; paint(); } } }, t));
    paint();
  }
  const status = el('p', { class: 'field-err', role: 'alert' });
  const mk = (andLog) => async () => {
    const raw = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
    Object.values(errs).forEach((e) => { e.textContent = ''; });
    if (manual && basis === 'porcion') {
      const sg = Number(String(raw.serving_g).replace(',', '.'));
      if (!(sg > 0)) { errs.serving_g.textContent = 'Escribe cuántos gramos pesa la porción.'; status.textContent = 'Corrige los campos marcados.'; return; }
      for (const k of NUTRI) { const n = Number(String(raw[k] ?? '').replace(',', '.')); if (String(raw[k] ?? '').trim() !== '' && Number.isFinite(n)) raw[k] = String(Math.round((n * 100 / sg) * 10) / 10); }
    }
    const v = validateUserFood({ ...raw, barcode: manual ? (draft.barcode || '') : raw.barcode, source: draft.source });
    if (!v.ok) { for (const [k, m] of Object.entries(v.errors)) if (errs[k]) errs[k].textContent = m; status.textContent = 'Corrige los campos marcados.'; return; }
    status.textContent = '';
    try {
      const list = await ctx.api.listUserFoods();
      const same = (draft.id && list.find((u) => u.id === draft.id)) || findByBarcode(list.filter((u) => !u.deleted_at), v.value.barcode);
      const u = await ctx.api.saveUserFood({ ...(same || {}), ...v.value, id: same?.id || newId() });
      sheet.close(); toast(draft.id ? 'Alimento actualizado' : 'Guardado en Mis alimentos');
      if (andLog) openLogEntry(ctx, { kind: 'user_food', item: u, date: opts.date, slot: opts.slot, onSaved: () => opts.onSaved?.() }); else (opts.onStored || opts.onSaved)?.();
    } catch (e) { console.warn(e?.message); status.textContent = 'No se pudo guardar. Intenta de nuevo.'; }
  };
  put(sheet.body, 
    thumb ? el('div', { class: 'scan-photo' }, thumb) : (draft.image ? el('img', { class: 'scan-thumb', src: draft.image, alt: 'Foto del producto', referrerpolicy: 'no-referrer' }) : null),
    notes.length ? el('ul', { class: 'scan-notes small' }, notes.map((n) => el('li', { text: n }))) : null,
    basisSeg, ...fields, onAI ? aiButton(ctx, { label: 'Leer con IA', testid: 'read-ai', onClick: onAI }) : null, status,
    el('div', { class: 'row gap' }, el('button', { class: 'btn grow', type: 'button', 'data-testid': 'product-only-save', on: { click: mk(false) } }, 'Solo guardar'), opts.noLog ? null : el('button', { class: 'btn primary grow', type: 'button', 'data-testid': 'product-save', on: { click: mk(true) } }, 'Guardar y registrar')),
    draft.id ? el('button', { class: 'btn danger-o block', type: 'button', 'data-testid': 'product-delete', on: { click: async () => {
      if (!(await confirmDialog('¿Eliminar de Mis alimentos?', 'Lo que ya registraste se queda igual.', 'Eliminar', true))) return;
      try { await ctx.api.deleteUserFood(draft.id); sheet.close(); toast('Eliminado'); (opts.onStored || opts.onSaved)?.(); } catch { status.textContent = 'No se pudo eliminar.'; }
    } } }, 'Eliminar') : null);
  return sheet;
}

// ---------- etiqueta ----------
const MAIN = ['kcal', 'p', 'c', 'f'];
export function draftFromLabel(res) {
  const sg = res.serving_g, src = Object.keys(res.per100).length ? res.per100 : res.serving;
  const d = { source: 'label_ocr', serving_g: sg || null };
  for (const k of ['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium_mg']) d[k] = src[k] ?? null;
  if (!Object.keys(res.per100).length && sg) for (const k of ['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium_mg']) if (src[k] != null) d[k] = Math.round((src[k] * 100 / sg) * 10) / 10;
  d.serving_name = res.serving_name || null;
  return d;
}
async function ensureOcr(ctx, status) {
  if (await ocrReady()) return true;
  if (!navigator.onLine) { status.textContent = 'El lector de etiquetas necesita descargarse una vez (sin conexión no se puede ahora).'; return false; }
  return new Promise((resolve) => {
    status.textContent = `Se descargará el lector de etiquetas (${OCR_TOTAL_MB} MB, una sola vez).`;
    const prog = el('progress', { max: '1', value: '0', 'aria-label': 'Descarga del lector' });
    const go = el('button', { class: 'btn primary', type: 'button', on: { click: async () => { go.disabled = true; try { await downloadOcr({ onProgress: (p) => { prog.value = p; } }); resolve(true); } catch { status.textContent = 'No se pudo descargar. Revisa tu conexión.'; go.disabled = false; resolve(false); } } } }, 'Descargar');
    status.append(el('div', { class: 'row gap' }, go, prog));
  });
}
export async function labelFlow(ctx, opts, file) {
  const status = el('p', { 'aria-live': 'polite', text: 'Preparando…' });
  const box = openModal('Leyendo la etiqueta', el('div', { class: 'scan-wait', role: 'status' }, status));
  let canvas;
  try { canvas = await loadCanvas(file, 2400); } catch { box.close(); return toast('No se pudo leer la foto', 'bad'); }
  const thumb = thumbOf(canvas);
  const manual = () => { box.close(); openProductForm(ctx, { draft: { source: 'manual' }, thumb, opts, notes: ['Escribe los valores que ves en la etiqueta (por 100 g).'] }); };
  try {
    if (!(await ensureOcr(ctx, status))) { status.append(el('button', { class: 'btn block', type: 'button', on: { click: manual } }, 'Capturar a mano')); return; }
    status.textContent = 'Leyendo…';
    const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const variants = labelVariants(img.data, canvas.width, canvas.height);
    const ocr = await createOcr({ onStatus: (s) => { status.textContent = s; } });
    let out;
    try { out = await readLabel(variants, (v, psm) => ocr.recognize(v, psm), { onStep: (s) => { status.textContent = `Leyendo… (${s})`; } }); } finally { ocr.close(); }
    const res = out.res; box.close();
    const doubt = new Set(res.doubtful.map((d) => (d === 'sodium' ? 'sodium_mg' : d)));
    const notes = [];
    if (!res.ok) notes.push('No se pudo leer toda la tabla: completa lo que falte.');
    else if (doubt.size) notes.push('Los campos resaltados pueden estar mal leídos: compáralos con la foto.');
    else notes.push('Compara con la foto antes de guardar.');
    const low = !isGood(res);
    openProductForm(ctx, { draft: draftFromLabel(res), thumb, doubtful: doubt, notes, opts, onAI: low && SCAN_FUNCTION_URL ? () => labelAI(ctx, opts, canvas) : null });
  } catch (e) { console.warn(e?.message); box.close(); toast('No se pudo leer la etiqueta', 'bad'); }
}
async function labelAI(ctx, opts, canvas) {
  const box = openModal('Leyendo con IA…', el('p', { role: 'status', text: 'Enviando la foto…' }));
  const small = document.createElement('canvas'); const k = Math.min(1, 1024 / Math.max(canvas.width, canvas.height)); small.width = Math.round(canvas.width * k); small.height = Math.round(canvas.height * k); small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
  const out = await callScan(ctx, 'label', small); box.close();
  if (out.error) return toast(out.message || MSG[out.error] || 'El análisis con IA falló', 'bad');
  const r = out.result; if (!r) return toast('La IA no pudo leer la etiqueta', 'bad');
  const d = { source: 'label_ai', name: T(r.product), brand: T(r.brand, 60), serving_g: r.serving_g };
  const per = r.per_100g || (r.per_serving && r.serving_g ? Object.fromEntries(Object.entries(r.per_serving).map(([k2, v]) => [k2, v == null ? null : Math.round((v * 100 / r.serving_g) * 10) / 10])) : null);
  if (per) for (const k2 of ['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium_mg']) d[k2] = per[k2] ?? null;
  openProductForm(ctx, { draft: d, doubtful: new Set(MAIN), notes: ['Leído por IA: revisa todos los valores contra la etiqueta.'], opts });
}

// ---------- código de barras ----------
async function detectInCanvas(canvas, o = {}) {
  if ('BarcodeDetector' in window) {
    try { const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }); const r = await det.detect(canvas); const v = r?.[0]?.rawValue; if (v && validBarcode(v)) return v; } catch { /* se usa el decodificador propio */ }
  }
  const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  const r = await decodeBarcodeGray(rgbaToGray(d.data, canvas.width, canvas.height), canvas.width, canvas.height, o);
  return r?.code || null;
}
export async function barcodeFlow(ctx, opts) {
  const sheet = openSheet('Código de barras');
  const status = el('p', { class: 'muted', role: 'status', 'aria-live': 'polite', text: 'Apunta al código o sube una foto.' });
  const video = el('video', { class: 'scan-video', playsinline: '', muted: '', 'aria-label': 'Vista de la cámara' });
  let stream = null, timer = null, stopped = false;
  const stop = () => { stopped = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  const origClose = sheet.close; sheet.close = () => { stop(); origClose(); };
  const manual = el('input', { class: 'input', type: 'text', inputmode: 'numeric', maxlength: 14, placeholder: 'Escribe el código (8 a 14 dígitos)', 'aria-label': 'Código de barras', 'data-testid': 'barcode-manual' });
  const found = async (code) => { stop(); await handleCode(ctx, opts, code, sheet); };
  const liveBtn = el('button', { class: 'btn block', type: 'button', 'data-testid': 'barcode-live', on: { click: async () => {
    if (!navigator.mediaDevices?.getUserMedia) { status.textContent = 'Tu navegador no permite la cámara en vivo. Sube una foto.'; return; }
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
    catch { status.textContent = 'Sin permiso para la cámara. Puedes subir una foto o escribir el código.'; return; }
    video.srcObject = stream; video.classList.add('on'); await video.play().catch(() => {}); status.textContent = 'Buscando código…';
    const cv = document.createElement('canvas'); let busy = false, frame = 0;
    timer = setInterval(async () => { if (busy || stopped || !video.videoWidth) return; busy = true; try { const k = Math.min(1, 1000 / video.videoWidth); cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k); cv.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, cv.width, cv.height); const code = await detectInCanvas(cv, { live: true, hard: ++frame % 6 === 0 }); if (code && !stopped) found(code); } finally { busy = false; } }, 350);
  } } }, 'Usar la cámara');
  const fileBtn = el('button', { class: 'btn block', type: 'button', 'data-testid': 'barcode-file', on: { click: async () => {
    const f = await pickFile(); if (!f) return; status.textContent = 'Leyendo la foto…';
    try { const c = await loadCanvas(f, 1600); const code = await detectInCanvas(c); if (code) found(code); else status.textContent = 'No se encontró un código en la foto. Acércate, enfoca y evita reflejos, o escríbelo.'; } catch { status.textContent = 'No se pudo leer la foto.'; }
  } } }, 'Subir o tomar una foto');
  const typed = el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'barcode-go', on: { click: () => { const c = manual.value.replace(/\s/g, ''); if (!validBarcode(c)) { status.textContent = 'El código debe tener de 8 a 14 dígitos.'; return; } found(c); } } }, 'Buscar');
  const pend = lsGet(PEND_KEY, []);
  put(sheet.body, video, status, liveBtn, fileBtn, el('label', { class: 'field mt' }, el('span', { text: 'O escribe el código' }), manual), typed,
    pend.length ? el('div', {}, el('h3', { class: 'sub', text: 'Pendientes (sin conexión)' }), pend.map((c) => el('button', { class: 'btn small block', type: 'button', on: { click: () => found(c) } }, `Buscar ${T(c, 14)}`))) : null);
}
async function handleCode(ctx, opts, code, sheet) {
  const list = (await ctx.api.listUserFoods()).filter((u) => !u.deleted_at);
  const mine = findByBarcode(list, code);
  if (mine) { sheet.close(); toast('Ya lo tenías en Mis alimentos'); return openLogEntry(ctx, { kind: 'user_food', item: mine, date: opts.date, slot: opts.slot, onSaved: () => opts.onSaved?.() }); }
  const r = await lookupBarcode(code);
  const drop = () => lsSet(PEND_KEY, lsGet(PEND_KEY, []).filter((c) => c !== code));
  if (r.status === 'found') {
    drop(); sheet.close();
    const f = r.food; const notes = ['Datos de Open Food Facts (colaborativos): revisa que coincidan con el empaque.'];
    if (r.missing?.length) notes.push('Faltan datos en Open Food Facts: complétalos.');
    if (r.derived) notes.push('Algunos valores se calcularon a partir de la porción.');
    return openProductForm(ctx, { draft: f, doubtful: new Set([...(r.missing || []), ...(r.suspicious || [])]), notes, opts });
  }
  if (r.status === 'offline') {
    const p = lsGet(PEND_KEY, []); if (!p.includes(code)) lsSet(PEND_KEY, [...p, code].slice(-20));
    return void (sheet.body.prepend(el('p', { class: 'field-err', role: 'alert', text: `Sin conexión. Guardamos el código ${T(code, 14)}; se buscará cuando haya internet (entra de nuevo a Código de barras).` })));
  }
  if (r.status === 'notfound') {
    sheet.close();
    const box = openModal('Producto no encontrado', el('div', {}, el('p', { text: `Open Food Facts no tiene el código ${T(code, 14)}.` }),
      el('button', { class: 'btn primary block', type: 'button', on: { click: async () => { box.close(); const f = await pickFile(); if (f) labelFlow(ctx, opts, f); } } }, 'Escanear la etiqueta'),
      el('button', { class: 'btn block', type: 'button', on: { click: () => { box.close(); openProductForm(ctx, { draft: { source: 'manual', barcode: code }, opts, notes: ['Escribe los valores por 100 g que ves en el empaque.'] }); } } }, 'Capturar a mano')));
    return;
  }
  sheet.body.prepend(el('p', { class: 'field-err', role: 'alert', text: 'No se pudo consultar Open Food Facts. Intenta de nuevo.' }));
}
