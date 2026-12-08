// IA de entrenador: "Rutina con IA" (Track) y "Análisis con IA" (Summary). Usa la misma función scan-food (modos routine/review).
// Todo lo que devuelve la IA es DATO: se pinta con textContent y ya viene validado por la función.
import { el, clear, openModal, openSheet, toast, icon } from '../ui.js';
import * as CFG from '../config.js';
import { routine, weekStatus, today, targetsOf } from '../stats.js';
import { removedIds, unavailableIds, likedIds, dislikedIds } from '../recommend.js';
import { openTechnique } from '../technique.js';
import { likeButtons, exPref } from '../unavailable.js';
import { goalOf } from '../planctl.js';
import { routineContext, reviewContext } from '../coachdata.js';
import { aiButton, noteAiResponse } from '../aiquota.js';
import { saveRoutineFlow } from './rutinas.js';

const FN_URL = CFG.SCAN_FUNCTION_URL || (CFG.SUPABASE_URL ? `${CFG.SUPABASE_URL}/functions/v1/scan-food` : '');
export const POWERED = 'Powered by Gemini';
const T = (s, n = 280) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n); // sin emoji
const put = (n, ...c) => n.append(...c.flat(Infinity).filter((x) => x != null && x !== false));
const MSG = { inactive: 'La IA aún no está activada en el servidor.', notconfigured: 'La IA aún no está configurada en esta app.', offline: 'Sin conexión: la IA necesita internet.', noauth: 'Inicia sesión para usar la IA.' };

export async function callCoach(ctx, mode, context) {
  if (!FN_URL) return { error: 'notconfigured' };
  if (!navigator.onLine) return { error: 'offline' };
  const token = await ctx.api.accessToken?.();
  if (!token) return { error: 'noauth' };
  let r; try { r = await fetch(FN_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ mode, context }) }); } catch { return { error: 'offline' }; }
  let j = null; try { j = await r.json(); } catch { /* sin cuerpo */ }
  noteAiResponse(ctx, r.status, j);
  if (r.status === 404 || (r.status === 503 && j?.error === 'config')) return { error: 'inactive' };
  if (!r.ok) return { error: 'http', message: T(j?.message, 160) || 'La IA no respondió. Intenta de nuevo.' };
  return j?.result ? { result: j.result } : { error: 'http', message: 'La IA no respondió. Intenta de nuevo.' };
}
export const errText = (out) => (out.error === 'http' ? out.message : MSG[out.error] || 'No se pudo completar.');

// Último resultado del día por usuario (para no gastar la cuota al volver a abrir).
const cacheKey = (ctx, kind) => `gt-ai-${kind}:${ctx.api.user?.id || ctx.api.mode || 'anon'}`;
const cacheGet = (ctx, kind) => { try { const v = JSON.parse(localStorage.getItem(cacheKey(ctx, kind)) || 'null'); return v && v.date === today() && v.result ? v : null; } catch { return null; } };
const cacheSet = (ctx, kind, result) => { try { localStorage.setItem(cacheKey(ctx, kind), JSON.stringify({ date: today(), at: Date.now(), result })); } catch { /* sin almacenamiento */ } };
const hhmm = (ms) => new Date(ms).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
const common = (ctx) => ({ unavailable: unavailableIds(ctx.profile?.rec_feedback), liked: likedIds(ctx.profile?.rec_feedback), disliked: dislikedIds(ctx.profile?.rec_feedback), profile: ctx.profile, weights: ctx.weights || [], workouts: ctx.workouts || [], byId: ctx.data.exById, status: weekStatus(ctx), goal: goalOf(ctx.profile, ctx.weights || []), today: today() });

// ---------- Rutina con IA ----------
const FOCUS = { progresar: 'Para progresar', corregir: 'Para corregir', semaforo: 'Para el semáforo', nuevo: 'Nuevo' };
const FOCUS_CLS = { progresar: 'last', corregir: 'swap', semaforo: 'deficit', nuevo: 'plan' };
const restTxt = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : `${s} s`);

export function aiRoutineButton(ctx, onUse) {
  return aiButton(ctx, { label: 'Rutina con IA', testid: 'ai-routine', cls: 'big', onClick: () => openAiRoutine(ctx, onUse) });
}

export function openAiRoutine(ctx, onUse) {
  const body = el('div', { class: 'ai-box' });
  const m = openModal('Rutina con IA', body);
  const note = el('textarea', { class: 'input', rows: 2, maxlength: 160, 'data-testid': 'ai-note', 'aria-label': 'Algo que deba considerar' });
  function form(msg = '') {
    clear(body);
    const go = aiButton(ctx, { label: 'Generar rutina', testid: 'ai-go' });
    const err = el('p', { class: 'field-err', role: 'alert', text: msg });
    put(body, el('p', { class: 'muted small', text: 'Analiza tu historial, tu semáforo y tu plan para armar la rutina de hoy.' }),
      el('label', { class: 'field' }, el('span', { text: '¿Algo que deba considerar? (opcional)' }), note, el('span', { class: 'muted tiny', text: 'Tiempo, equipo o molestias' })),
      err, go, el('p', { class: 'muted small privacy', text: POWERED }));
    go.addEventListener('click', async () => {
      go.disabled = true; go.setLabel('Armando tu rutina…'); err.textContent = '';
      let out;
      try {
        const rt = routine(ctx);
        const context = routineContext({ ...common(ctx), plan: ctx.plan, rt, removed: removedIds(ctx.profile?.rec_feedback, today()), note: note.value.trim() });
        out = await callCoach(ctx, 'routine', context);
      } catch { out = { error: 'http', message: 'No se pudo preparar tu información.' }; }
      if (out.error) { go.disabled = false; go.setLabel('Generar rutina'); err.textContent = errText(out); return; }
      cacheSet(ctx, 'routine', out.result); show(out.result, Date.now());
    });
  }
  function show(res, at) {
    clear(body);
    const noGym = new Set(unavailableIds(ctx.profile?.rec_feedback));
    const items = (res.items || []).filter((i) => ctx.data.exById[i.exercise_id] && !noGym.has(i.exercise_id));
    if (!items.length) return form('La IA no propuso ejercicios válidos. Intenta de nuevo.');
    put(body,
      res.title ? el('h3', { class: 'sub', text: T(res.title, 60) }) : null,
      res.summary ? el('p', { text: T(res.summary) }) : null,
      el('ul', { class: 'list ai-list' }, items.map((i) => { const ex = ctx.data.exById[i.exercise_id]; const li = el('li', { class: `list-item${exPref(ctx, ex.id) === 'dislike' ? ' off' : ''}`, 'data-ex': ex.id },
        // El botón de reproducir abre la ficha y al cerrarla regresa a esta rutina (queda guardada del día)
        el('button', { class: 'play-btn', type: 'button', 'aria-label': `Ver animación de ${ex.name}`, on: { click: () => openTechnique(ex.id, { onClose: () => openAiRoutine(ctx, onUse) }) } }, icon('video')),
        el('div', { class: 'grow' },
        el('strong', { text: ex.name }),
        el('div', { class: 'muted small', text: `${i.sets} series${i.reps ? ` · ${T(i.reps, 12)} reps` : ''}${i.rest_s ? ` · descanso ${restTxt(i.rest_s)}` : ''}` }),
        el('div', { class: 'row gap wrap' }, el('span', { class: `chip-tag ${FOCUS_CLS[i.focus] || 'last'}`, text: FOCUS[i.focus] || 'Para progresar' }), i.reason ? el('span', { class: 'chip-src', text: T(i.reason, 140) }) : null),
        el('p', { class: 'muted tiny off-note', text: 'No te gusta: no se incluirá ni te lo recomendaremos' })),
        likeButtons(ctx, ex, (pref) => li.classList.toggle('off', pref === 'dislike'))); return li; })),
      (res.tips || []).length ? el('div', {}, el('h3', { class: 'sub', text: 'Para esta sesión' }), el('ul', { class: 'tips' }, res.tips.map((t) => el('li', { class: 'tip', text: T(t, 180) })))) : null,
      el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'ai-use', on: { click: async () => {
        const keep = items.filter((i) => exPref(ctx, i.exercise_id) !== 'dislike'); // sin los que marcaste "No me gusta"
        if (!keep.length) return toast('Quitaste todos los ejercicios. Genera otra rutina.', 'bad');
        if (await onUse({ ...res, items: keep })) m.close();
      } } }, 'Usar esta rutina'),
      el('button', { class: 'btn block', type: 'button', 'data-testid': 'ai-save-routine', on: { click: () => {
        const keep = items.filter((i) => exPref(ctx, i.exercise_id) !== 'dislike');
        if (!keep.length) return toast('Quitaste todos los ejercicios.', 'bad');
        // al guardar (o cancelar) regresa a esta rutina; queda guardada del día
        saveRoutineFlow(ctx, keep.map((i) => ({ id: i.exercise_id, sets: i.sets, reps: i.reps, rest: i.rest_s })), { name: T(res.title, 60), source: 'ia', onSaved: () => openAiRoutine(ctx, onUse) });
      } } }, 'Guardar en Mis rutinas'),
      el('button', { class: 'btn block', type: 'button', 'data-testid': 'ai-again', on: { click: () => form() } }, 'Generar otra'),
      el('p', { class: 'muted small privacy', text: `${POWERED}${at ? ` · ${hhmm(at)}` : ''}` }));
  }
  const cached = cacheGet(ctx, 'routine');
  if (cached) show(cached.result, cached.at); else form();
  return m;
}

// ---------- Análisis con IA ----------
export function aiReviewButton(ctx) {
  return aiButton(ctx, { label: 'Análisis con IA', testid: 'ai-review', cls: 'ai-cta', onClick: () => openAiReview(ctx) });
}

export function openAiReview(ctx) {
  const sh = openSheet('Análisis con IA');
  function intro(msg = '') {
    clear(sh.body);
    const go = aiButton(ctx, { label: 'Generar análisis', testid: 'ai-review-go' });
    const err = el('p', { class: 'field-err', role: 'alert', text: msg });
    put(sh.body, el('p', { class: 'muted', text: 'Te dice qué estás haciendo bien, dónde puedes mejorar y te propone objetivos con consejos concretos para tus entrenamientos y tu alimentación.' }), err, go,
      el('p', { class: 'muted small privacy', text: POWERED }));
    go.addEventListener('click', async () => {
      go.disabled = true; go.setLabel('Analizando…'); err.textContent = '';
      let out;
      try {
        let targets = null; try { targets = targetsOf(ctx); } catch { /* sin perfil */ }
        out = await callCoach(ctx, 'review', reviewContext({ ...common(ctx), exercises: ctx.data.exercises, foodLogs: ctx.foodLogs || [], targets }));
      } catch { out = { error: 'http', message: 'No se pudo preparar tu información.' }; }
      if (out.error) { go.disabled = false; go.setLabel('Generar análisis'); err.textContent = errText(out); return; }
      cacheSet(ctx, 'review', out.result); show(out.result, Date.now());
    });
  }
  const list = (items, cls) => el('ul', { class: `ai-points ${cls}` }, items.map((t) => el('li', { text: T(t, 220) })));
  const area = (title, up, down) => (up.length || down.length) ? el('section', { class: 'card ai-area' }, el('h3', { class: 'sub', text: title }),
    up.length ? el('p', { class: 'ai-lab good', text: 'Mejoraste' }) : null, up.length ? list(up, 'good') : null,
    down.length ? el('p', { class: 'ai-lab bad', text: 'Vas mal' }) : null, down.length ? list(down, 'bad') : null) : null;
  const AREA = { entrenamiento: ['track', 'Entrenamiento'], alimentacion: ['comida', 'Alimentación'], peso: ['cuerpo', 'Peso'] };
  const areaTag = (a) => el('span', { class: 'ai-area-tag' }, icon((AREA[a] || AREA.entrenamiento)[0]), (AREA[a] || AREA.entrenamiento)[1]);
  function show(r, at) {
    clear(sh.body);
    if (!r.praise && !r.goals && r.headline) return showOld(r, at); // análisis guardado con el formato anterior
    put(sh.body,
      // 1) Lo que estás haciendo bien
      el('section', { class: 'card ai-area ai-praise' },
        el('h3', { class: 'sub', text: '¡Vas bien!' }),
        r.praise ? el('p', { class: 'ai-headline', text: T(r.praise, 240) }) : null,
        (r.wins || []).length ? list(r.wins, 'good') : null),
      // 2) Áreas de mejora, en palabras simples
      (r.improve || []).length ? el('section', { class: 'card ai-area' }, el('h3', { class: 'sub', text: 'Dónde puedes mejorar' }),
        el('ul', { class: 'ai-improve' }, r.improve.map((x) => el('li', {}, areaTag(x.area), el('strong', { text: T(x.title, 70) }), x.detail ? el('p', { class: 'muted', text: T(x.detail, 240) }) : null)))) : null,
      // 3) Tu comida: qué sí comer y qué dejar para el fin de semana (según lo que registraste)
      (r.eat_more || []).length || (r.save_for_weekend || []).length ? el('section', { class: 'card ai-area ai-food', 'data-testid': 'ai-food' },
        el('h3', { class: 'sub', text: 'Tu comida' }),
        (r.eat_more || []).length ? el('p', { class: 'ai-lab good', text: 'Qué sí comer' }) : null,
        (r.eat_more || []).length ? el('ul', { class: 'ai-food-list good' }, r.eat_more.map((x) => el('li', {}, el('strong', { text: T(x.item, 60) }), x.why ? el('span', { class: 'muted block', text: T(x.why, 200) }) : null))) : null,
        (r.save_for_weekend || []).length ? el('p', { class: 'ai-lab weekend', text: 'Mejor para el fin de semana' }) : null,
        (r.save_for_weekend || []).length ? el('ul', { class: 'ai-food-list weekend' }, r.save_for_weekend.map((x) => el('li', {}, el('strong', { text: T(x.item, 60) }), x.why ? el('span', { class: 'muted block', text: T(x.why, 200) }) : null))) : null) : null,
      // 4) Objetivos con consejos concretos
      (r.goals || []).length ? el('h3', { class: 'sub ai-goals-h', text: 'Tus objetivos para las próximas 2 semanas' }) : null,
      (r.goals || []).map((g, i) => el('section', { class: 'card ai-area ai-goal' },
        el('div', { class: 'row gap wrap' }, el('span', { class: 'ai-goal-n', text: String(i + 1) }), el('strong', { class: 'grow', text: T(g.title, 90) }), areaTag(g.area)),
        g.now || g.target ? el('div', { class: 'ai-goal-meta' }, g.now ? el('span', {}, el('span', { class: 'muted', text: 'Hoy: ' }), T(g.now, 140)) : null, g.target ? el('span', {}, el('span', { class: 'muted', text: 'Meta: ' }), el('strong', { text: T(g.target, 60) })) : null) : null,
        el('p', { class: 'ai-lab', text: 'Cómo lograrlo' }),
        el('ul', { class: 'ai-actions' }, (g.actions || []).map((t) => el('li', { text: T(t, 180) }))))),
      r.weight ? el('section', { class: 'card ai-area' }, el('h3', { class: 'sub', text: 'Peso' }), el('p', { text: T(r.weight, 220) })) : null,
      el('button', { class: 'btn block', type: 'button', 'data-testid': 'ai-review-again', on: { click: () => intro() } }, 'Actualizar análisis'),
      el('p', { class: 'muted small privacy', text: `${POWERED}${at ? ` · ${hhmm(at)}` : ''}` }));
  }
  function showOld(r, at) {
    put(sh.body,
      el('p', { class: 'ai-headline', text: T(r.headline, 180) }),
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

