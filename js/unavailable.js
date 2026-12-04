// "No está en mi gym": marca un ejercicio como no disponible (se guarda en tu perfil, sincronizado) para no recomendarlo más.
import { el, toast } from './ui.js';
import { isUnavailable, setUnavailable, prefOf, setPref } from './recommend.js';
import { today } from './stats.js';

export const isNoGym = (ctx, id) => isUnavailable(ctx?.profile?.rec_feedback, id);

export async function setNoGym(ctx, ex, on) {
  const prev = ctx.profile?.rec_feedback ?? null;
  ctx.profile = { ...ctx.profile, rec_feedback: setUnavailable(prev, ex.id, on, today()) };
  try {
    await ctx.api.saveProfile(ctx.profile);
    toast(on ? `${ex.name}: no está en tu gym. Ya no te lo recomendaremos.` : `${ex.name} vuelve a estar disponible`);
    window.dispatchEvent(new CustomEvent('gt:unavailable', { detail: { id: ex.id, on } }));
    return true;
  } catch { ctx.profile = { ...ctx.profile, rec_feedback: prev }; toast('No se pudo guardar. Intenta de nuevo.', 'bad'); return false; }
}

export const exPref = (ctx, id) => prefOf(ctx?.profile?.rec_feedback, id);
/** Texto para listas: ' · No está en tu gym', ' · No te gusta', ' · Te gusta'. */
export const exTags = (ctx, id) => `${isNoGym(ctx, id) ? ' · No está en tu gym' : ''}${exPref(ctx, id) === 'dislike' ? ' · No te gusta' : exPref(ctx, id) === 'like' ? ' · Te gusta' : ''}`;
/** Me gusta / No me gusta (pref = 'like' | 'dislike' | null). "No me gusta" deja de recomendarlo. */
export async function setExercisePref(ctx, ex, pref) {
  const prev = ctx.profile?.rec_feedback ?? null;
  ctx.profile = { ...ctx.profile, rec_feedback: setPref(prev, ex.id, pref, today()) };
  try {
    await ctx.api.saveProfile(ctx.profile);
    toast(pref === 'dislike' ? `${ex.name}: no te lo recomendaremos más` : pref === 'like' ? `${ex.name}: lo tendremos en cuenta 👍` : `${ex.name}: sin preferencia`);
    return true;
  } catch { ctx.profile = { ...ctx.profile, rec_feedback: prev }; toast('No se pudo guardar. Intenta de nuevo.', 'bad'); return false; }
}
/** Par de botones 👍 / 👎 (se marcan con aria-pressed). onChange(pref) tras guardar. */
export function likeButtons(ctx, ex, onChange) {
  const box = el('span', { class: 'like-box', role: 'group', 'aria-label': `¿Te gusta ${ex.name}?` });
  const mk = (pref, emoji, label) => el('button', { class: 'like-btn', type: 'button', 'data-pref': pref, 'aria-label': `${label}: ${ex.name}`, on: { click: async (e) => {
    e.stopPropagation(); const next = exPref(ctx, ex.id) === pref ? null : pref;
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const ok = await setExercisePref(ctx, ex, next);
    box.querySelectorAll('button').forEach((b) => { b.disabled = false; }); paint();
    if (ok) onChange?.(next);
  } } }, el('span', { 'aria-hidden': 'true', text: emoji }));
  const up = mk('like', '👍', 'Me gusta'), down = mk('dislike', '👎', 'No me gusta');
  const paint = () => { const p = exPref(ctx, ex.id); up.setAttribute('aria-pressed', String(p === 'like')); down.setAttribute('aria-pressed', String(p === 'dislike')); };
  paint(); box.append(up, down); return box;
}

/** Botón para la ficha del ejercicio: alterna disponible / no disponible. */
export function noGymButton(ctx, ex, after) {
  const on = isNoGym(ctx, ex.id);
  const b = el('button', { class: `btn block ${on ? '' : 'danger-outline'}`.trim(), type: 'button', 'data-testid': 'nogym-toggle',
    on: { click: async () => { b.disabled = true; if (await setNoGym(ctx, ex, !on)) after?.(); else b.disabled = false; } } },
  on ? 'Sí está en mi gym: volver a recomendarlo' : 'No está en mi gym');
  return el('div', { class: 'nogym-box' }, el('div', { class: 'row gap' }, el('span', { class: 'muted small grow', text: '¿Te gusta este ejercicio?' }), likeButtons(ctx, ex)),
    on ? el('p', { class: 'chip-tag deficit', text: 'Marcado como no disponible en tu gym' }) : null, b);
}
