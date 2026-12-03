// "No está en mi gym": marca un ejercicio como no disponible (se guarda en tu perfil, sincronizado) para no recomendarlo más.
import { el, toast } from './ui.js';
import { isUnavailable, setUnavailable } from './recommend.js';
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

/** Botón para la ficha del ejercicio: alterna disponible / no disponible. */
export function noGymButton(ctx, ex, after) {
  const on = isNoGym(ctx, ex.id);
  const b = el('button', { class: `btn block ${on ? '' : 'danger-outline'}`.trim(), type: 'button', 'data-testid': 'nogym-toggle',
    on: { click: async () => { b.disabled = true; if (await setNoGym(ctx, ex, !on)) after?.(); else b.disabled = false; } } },
  on ? 'Sí está en mi gym: volver a recomendarlo' : 'No está en mi gym');
  return el('div', { class: 'nogym-box' }, on ? el('p', { class: 'chip-tag deficit', text: 'Marcado como no disponible en tu gym' }) : null, b);
}
