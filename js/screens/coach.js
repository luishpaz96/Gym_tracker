// IA de entrenador: "Rutina con IA" (Track) y "Análisis con IA" (Summary). Usa la misma función scan-food (modos routine/review).
// Todo lo que devuelve la IA es DATO: se pinta con textContent y ya viene validado por la función.
import { el, clear, openModal, openSheet, icon } from '../ui.js';
import * as CFG from '../config.js';
import { routine, weekStatus, today, targetsOf } from '../stats.js';
import { removedIds } from '../recommend.js';
import { goalOf } from '../planctl.js';
import { routineContext, reviewContext } from '../coachdata.js';

const FN_URL = CFG.SCAN_FUNCTION_URL || (CFG.SUPABASE_URL ? `${CFG.SUPABASE_URL}/functions/v1/scan-food` : '');
export const POWERED = 'Powered by Gemini';
const T = (s, n = 280) => String(s ?? '').slice(0, n);
const put = (n, ...c) => n.append(...c.flat(Infinity).filter((x) => x != null && x !== false));
const MSG = { inactive: 'La IA aún no está activada en el servidor.', notconfigured: 'La IA aún no está configurada en esta app.', offline: 'Sin conexión: la IA necesita internet.', noauth: 'Inicia sesión para usar la IA.' };

export async function callCoach(ctx, mode, context) {
  if (!FN_URL) return { error: 'notconfigured' };
  if (!navigator.onLine) return { error: 'offline' };
  const token = await ctx.api.accessToken?.();
  if (!token) return { error: 'noauth' };
  let r; try { r = await fetch(FN_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ mode, context }) }); } catch { return { error: 'offline' }; }
  let j = null; try { j = await r.json(); } catch { /* sin cuerpo */ }
  if (r.status === 404 || (r.status === 503 && j?.error === 'config')) return { error: 'inactive' };
  if (!r.ok) return { error: 'http', message: T(j?.message, 160) || 'La IA no respondió. Intenta de nuevo.' };
  return j?.result ? { result: j.result } : { error: 'http', message: 'La IA no respondió. Intenta de nuevo.' };
}
const errText = (out) => (out.error === 'http' ? out.message : MSG[out.error] || 'No se pudo completar.');

// Último resultado del día por usuario (para no gastar la cuota al volver a abrir).
const cacheKey = (ctx, kind) => `gt-ai-${kind}:${ctx.api.user?.id || ctx.api.mode || 'anon'}`;
const cacheGet = (ctx, kind) => { try { const v = JSON.parse(localStorage.getItem(cacheKey(ctx, kind)) || 'null'); return v && v.date === today() && v.result ? v : null; } catch { return null; } };
const cacheSet = (ctx, kind, result) => { try { localStorage.setItem(cacheKey(ctx, kind), JSON.stringify({ date: today(), at: Date.now(), result })); } catch { /* sin almacenamiento */ } };
const hhmm = (ms) => new Date(ms).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
const common = (ctx) => ({ profile: ctx.profile, weights: ctx.weights || [], workouts: ctx.workouts || [], byId: ctx.data.exById, status: weekStatus(ctx), goal: goalOf(ctx.profile, ctx.weights || []), today: today() });

// ---------- Rutina con IA ----------
const FOCUS = { progresar: 'Para progresar', corregir: 'Para corregir', semaforo: 'Para el semáforo', nuevo: 'Nuevo' };
const FOCUS_CLS = { progresar: 'last', corregir: 'swap', semaforo: 'deficit', nuevo: 'plan' };
const restTxt = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : `${s} s`);

export function aiRoutineButton(ctx, onUse) {
  return el('button', { class: 'btn big block ai-btn', type: 'button', 'data-testid': 'ai-routine', on: { click: () => openAiRoutine(ctx, onUse) } }, icon('ia'), el('span', { text: 'Rutina con IA' }));
}

export function openAiRoutine(ctx, onUse) {
  const body = el('div', { class: 'ai-box' });
  const m = openModal('Rutina con IA', body);
  const note = el('textarea', { class: 'input', rows: 2, maxlength: 160, 'data-testid': 'ai-note', 'aria-label': 'Algo que deba considerar' });
  function form(msg = '') {
    clear(body);
    const go = el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'ai-go' }, icon('ia'), el('span', { text: 'Generar rutina' }));
    const err = el('p', { class: 'field-err', role: 'alert', text: msg });
    put(body, el('p', { class: 'muted small', text: 'Analiza tu historial, tu semáforo y tu plan para armar la rutina de hoy.' }),
      el('label', { class: 'field' }, el('span', { text: '¿Algo que deba considerar? (opcional)' }), note, el('span', { class: 'muted tiny', text: 'Tiempo, equipo o molestias' })),
      err, go, el('p', { class: 'muted small privacy', text: POWERED }));
    go.addEventListener('click', async () => {
      go.disabled = true; go.lastChild.textContent = 'Armando tu rutina…'; err.textContent = '';
      let out;
      try {
        const rt = routine(ctx);
        const context = routineContext({ ...common(ctx), plan: ctx.plan, rt, removed: removedIds(ctx.profile?.rec_feedback, today()), note: note.value.trim() });
        out = await callCoach(ctx, 'routine', context);
      } catch { out = { error: 'http', message: 'No se pudo preparar tu información.' }; }
      if (out.error) { go.disabled = false; go.lastChild.textContent = 'Generar rutina'; err.textContent = errText(out); return; }
      cacheSet(ctx, 'routine', out.result); show(out.result, Date.now());
    });
  }
  function show(res, at) {
    clear(body);
    const items = (res.items || []).filter((i) => ctx.data.exById[i.exercise_id]);
    if (!items.length) return form('La IA no propuso ejercicios válidos. Intenta de nuevo.');
    put(body,
      res.title ? el('h3', { class: 'sub', text: T(res.title, 60) }) : null,
      res.summary ? el('p', { text: T(res.summary) }) : null,
      el('ul', { class: 'list ai-list' }, items.map((i) => el('li', { class: 'list-item' }, el('div', { class: 'grow' },
        el('strong', { text: ctx.data.exById[i.exercise_id].name }),
        el('div', { class: 'muted small', text: `${i.sets} series${i.reps ? ` · ${T(i.reps, 12)} reps` : ''}${i.rest_s ? ` · descanso ${restTxt(i.rest_s)}` : ''}` }),
        el('div', { class: 'row gap wrap' }, el('span', { class: `chip-tag ${FOCUS_CLS[i.focus] || 'last'}`, text: FOCUS[i.focus] || 'Para progresar' }), i.reason ? el('span', { class: 'chip-src', text: T(i.reason, 140) }) : null))))),
      (res.tips || []).length ? el('div', {}, el('h3', { class: 'sub', text: 'Para esta sesión' }), el('ul', { class: 'tips' }, res.tips.map((t) => el('li', { class: 'tip', text: T(t, 180) })))) : null,
      el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'ai-use', on: { click: async () => { if (await onUse({ ...res, items })) m.close(); } } }, 'Usar esta rutina'),
      el('button', { class: 'btn block', type: 'button', 'data-testid': 'ai-again', on: { click: () => form() } }, 'Generar otra'),
      el('p', { class: 'muted small privacy', text: `${POWERED}${at ? ` · ${hhmm(at)}` : ''}` }));
  }
  const cached = cacheGet(ctx, 'routine');
  if (cached) show(cached.result, cached.at); else form();
  return m;
}

// ---------- Análisis con IA ----------
export function aiReviewButton(ctx) {
  return el('button', { class: 'btn block ai-btn', type: 'button', 'data-testid': 'ai-review', on: { click: () => openAiReview(ctx) } }, icon('ia'), el('span', { text: 'Análisis con IA' }));
}

export function openAiReview(ctx) {
  const sh = openSheet('Análisis con IA');
  function intro(msg = '') {
    clear(sh.body);
    const go = el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'ai-review-go' }, icon('ia'), el('span', { text: 'Generar análisis' }));
    const err = el('p', { class: 'field-err', role: 'alert', text: msg });
    put(sh.body, el('p', { class: 'muted', text: 'Compara tus últimas semanas: en qué mejoraste y en qué vas mal en tus entrenamientos, comidas y peso, con consejos para mejorar.' }), err, go,
      el('p', { class: 'muted small privacy', text: POWERED }));
    go.addEventListener('click', async () => {
      go.disabled = true; go.lastChild.textContent = 'Analizando…'; err.textContent = '';
      let out;
      try {
        let targets = null; try { targets = targetsOf(ctx); } catch { /* sin perfil */ }
        out = await callCoach(ctx, 'review', reviewContext({ ...common(ctx), foodLogs: ctx.foodLogs || [], targets }));
      } catch { out = { error: 'http', message: 'No se pudo preparar tu información.' }; }
      if (out.error) { go.disabled = false; go.lastChild.textContent = 'Generar análisis'; err.textContent = errText(out); return; }
      cacheSet(ctx, 'review', out.result); show(out.result, Date.now());
    });
  }
  const list = (items, cls) => el('ul', { class: `ai-points ${cls}` }, items.map((t) => el('li', { text: T(t, 220) })));
  const area = (title, up, down) => (up.length || down.length) ? el('section', { class: 'card ai-area' }, el('h3', { class: 'sub', text: title }),
    up.length ? el('p', { class: 'ai-lab good', text: 'Mejoraste' }) : null, up.length ? list(up, 'good') : null,
    down.length ? el('p', { class: 'ai-lab bad', text: 'Vas mal' }) : null, down.length ? list(down, 'bad') : null) : null;
  function show(r, at) {
    clear(sh.body);
    put(sh.body,
      r.headline ? el('p', { class: 'ai-headline', text: T(r.headline, 180) }) : null,
      area('Entrenamiento', r.training_up || [], r.training_down || []),
      area('Alimentación', r.food_up || [], r.food_down || []),
      r.weight ? el('section', { class: 'card ai-area' }, el('h3', { class: 'sub', text: 'Peso' }), el('p', { text: T(r.weight, 220) })) : null,
      (r.tips || []).length ? el('section', { class: 'card ai-area' }, el('h3', { class: 'sub', text: 'Consejos' }), el('ol', { class: 'ai-tips' }, r.tips.map((t) => el('li', { text: T(t, 220) })))) : null,
      el('button', { class: 'btn block', type: 'button', 'data-testid': 'ai-review-again', on: { click: () => intro() } }, 'Actualizar análisis'),
      el('p', { class: 'muted small privacy', text: `${POWERED}${at ? ` · ${hhmm(at)}` : ''}` }));
  }
  const cached = cacheGet(ctx, 'review');
  if (cached) show(cached.result, cached.at); else intro();
  return sh;
}

