// Contador de consultas de IA del día. La cuota real la lleva el servidor (función scan-food, tabla ai_usage):
// aquí solo se muestra. Se reinicia a la medianoche de la Ciudad de México, igual que en la base.
import { el, icon } from './ui.js';
import * as CFG from './config.js';

const FN_URL = CFG.SCAN_FUNCTION_URL || (CFG.SUPABASE_URL ? `${CFG.SUPABASE_URL}/functions/v1/scan-food` : '');
export const DEFAULT_LIMIT = 25;
const REFRESH_MS = 5 * 60_000;
export const mxToday = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const uidOf = (ctx) => ctx?.api?.user?.id || null;
const KEY = (uid) => `gt-ai-quota:${uid}`;
const badges = new Set();
let lastFetch = 0, inflight = null;

function read(uid) { try { const v = JSON.parse(localStorage.getItem(KEY(uid)) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } }
function write(uid, v) { try { localStorage.setItem(KEY(uid), JSON.stringify(v)); } catch { /* sin almacenamiento */ } }

/** Saldo de hoy. Si lo guardado es de otro día, ya se reinició: muestra el límite completo. */
export function quotaOf(uid) {
  const v = read(uid), limit = Math.max(1, Math.min(1000, Math.round(+v?.limit) || DEFAULT_LIMIT));
  if (!v || v.day !== mxToday()) return { remaining: limit, limit, fresh: false };
  return { remaining: Math.max(0, Math.min(limit, Math.round(+v.remaining) || 0)), limit, fresh: true };
}
export function setQuota(uid, q) {
  if (!uid || !q || !Number.isFinite(+q.remaining)) return;
  const limit = Math.max(1, Math.min(1000, Math.round(+q.limit) || DEFAULT_LIMIT));
  write(uid, { day: mxToday(), remaining: Math.max(0, Math.min(limit, Math.round(+q.remaining))), limit });
  paintAll();
}
/** Llamar con la respuesta de cada consulta: usa el saldo del servidor; si no viene (función vieja) y salió bien, resta 1. */
export function noteAiResponse(ctx, status, j) {
  const uid = uidOf(ctx); if (!uid) return;
  if (j?.quota) return setQuota(uid, j.quota);
  if (status === 200) { const q = quotaOf(uid); setQuota(uid, { remaining: q.remaining - 1, limit: q.limit }); }
  else if (status === 429 && (j?.error === 'quota' || j?.error === 'global')) setQuota(uid, { remaining: 0, limit: quotaOf(uid).limit });
}
/** Pide el saldo al servidor sin gastar consultas (como mucho cada 5 min, o al cambiar el día). */
export function refreshQuota(ctx, force = false) {
  const uid = uidOf(ctx);
  if (!uid || !FN_URL || !navigator.onLine || inflight) return inflight;
  if (!force && quotaOf(uid).fresh && Date.now() - lastFetch < REFRESH_MS) return null;
  inflight = (async () => {
    try {
      const token = await ctx.api.accessToken?.(); if (!token) return;
      const r = await fetch(FN_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ mode: 'quota' }) });
      if (r.ok) { const j = await r.json().catch(() => null); if (j?.quota) setQuota(uid, j.quota); }
    } catch { /* sin red: se queda lo guardado */ } finally { lastFetch = Date.now(); inflight = null; }
  })();
  return inflight;
}

function paint(b) {
  const q = quotaOf(b.dataset.uid);
  b.firstChild.textContent = String(q.remaining);
  b.classList.toggle('empty', q.remaining === 0);
  b.title = q.remaining ? `Te quedan ${q.remaining} de ${q.limit} consultas con IA hoy` : 'Ya usaste tus consultas con IA de hoy. Se reinician a medianoche.';
  b.lastChild.textContent = ` (${q.remaining} consultas con IA hoy)`;
}
function paintAll() { for (const b of [...badges]) { if (!b.isConnected && b.dataset.mounted) { badges.delete(b); continue; } paint(b); } }

/** Píldora con el número de consultas que quedan hoy. null si no hay sesión (modo demo). */
export function quotaBadge(ctx) {
  const uid = uidOf(ctx); if (!uid) return null;
  const b = el('span', { class: 'ai-count', 'data-uid': uid, 'data-testid': 'ai-count' }, el('span', { 'aria-hidden': 'true' }), el('span', { class: 'sr-only' }));
  badges.add(b); paint(b);
  setTimeout(() => { b.dataset.mounted = '1'; }, 0);
  refreshQuota(ctx);
  return b;
}

/** Botón premium de IA con contador. setLabel cambia el texto sin tocar el ícono ni el contador. */
export function aiButton(ctx, { label, testid, onClick, cls = '', ic = 'ia' }) {
  const lab = el('span', { class: 'ai-label', text: label });
  const b = el('button', { class: `btn block ai-premium ${cls}`.trim(), type: 'button', 'data-testid': testid, on: { click: onClick } }, icon(ic), lab, quotaBadge(ctx));
  b.setLabel = (t) => { lab.textContent = t; };
  return b;
}
