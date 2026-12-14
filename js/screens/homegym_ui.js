// Home gym (Cuenta y registro): marca tu equipo de casa y ve qué te conviene comprar primero.
import { el, clear, toast } from '../ui.js';
import { EQUIPMENT, DEFAULT_HOME, cleanEquipment, canDoAtHome, shoppingAdvice, eqName } from '../homegym.js';
import { setHomeEquipment } from '../where.js';

const put = (n, ...c) => n.append(...c.flat(Infinity).filter((x) => x != null && x !== false));

/** Chips para marcar equipo. sel = Set de ids; onChange() al marcar o desmarcar. */
export function equipmentPicker(sel, onChange) {
  const box = el('div', { class: 'chips wrap eq-chips', role: 'group', 'aria-label': 'Equipo que tienes en casa', 'data-testid': 'eq-picker' });
  for (const q of EQUIPMENT) {
    const b = el('button', { class: `chip${sel.has(q.id) ? ' on' : ''}`, type: 'button', 'data-eq': q.id, 'aria-pressed': String(sel.has(q.id)),
      on: { click: () => { if (sel.has(q.id)) sel.delete(q.id); else sel.add(q.id); b.classList.toggle('on', sel.has(q.id)); b.setAttribute('aria-pressed', String(sel.has(q.id))); onChange?.(); } } }, q.name);
    box.append(b);
  }
  return box;
}

/** Lista "Qué comprar primero" según lo que ya tienes. */
export function shoppingList(ctx, owned) {
  const muscleName = (m) => ctx.data.muscleById?.[m]?.name || m;
  const tips = shoppingAdvice(ctx.data.exercises, [...owned], muscleName);
  if (!tips.length) return el('p', { class: 'muted', text: 'Con tu equipo ya puedes entrenar todos los músculos en casa. Lo demás es opcional.' });
  return el('ol', { class: 'buy-list', 'data-testid': 'buy-list' }, tips.map((t) => el('li', {},
    el('strong', { text: t.name }),
    el('span', { class: 'muted small block', text: t.why }),
    el('span', { class: 'small block buy-gain', text: `Desbloquea ${t.unlocked} ejercicio${t.unlocked === 1 ? '' : 's'}${t.needsAlso.length ? ` (junto con ${t.needsAlso.map(eqName).join(', ').toLowerCase()})` : ''}${t.newMuscles.length ? ` · empiezas a entrenar: ${t.newMuscles.join(', ')}` : ''}` }),
    t.examples.length ? el('span', { class: 'muted tiny block', text: `Por ejemplo: ${t.examples.join(', ')}` }) : null)));
}

/** Tarjeta de Cuenta → Home gym. */
export function homeGymCard(ctx) {
  const saved = cleanEquipment(ctx.profile?.home_equipment);
  const sel = new Set(saved ?? DEFAULT_HOME);
  const status = el('p', { class: 'muted small', 'aria-live': 'polite' });
  const advice = el('div');
  const save = el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'eq-save' }, 'Guardar mi equipo');
  const refresh = () => {
    const n = ctx.data.exercises.filter((e) => canDoAtHome(e, sel)).length;
    status.textContent = `${sel.size ? `Con esto puedes hacer ${n} ejercicios en casa` : `Solo con tu peso corporal puedes hacer ${n} ejercicios`}${saved ? '' : ' · aún no lo guardas: por ahora "En casa" usa lo típico'}.`;
    clear(advice); advice.append(el('h3', { text: 'Qué comprar primero' }), shoppingList(ctx, sel));
  };
  save.addEventListener('click', async () => {
    const prev = ctx.profile?.home_equipment ?? null, list = [...sel];
    save.disabled = true;
    ctx.profile = { ...ctx.profile, home_equipment: list };
    try {
      await ctx.api.saveProfile(ctx.profile); setHomeEquipment(list);
      toast('Home gym guardado: "En casa" ya usa tu equipo'); refresh();
    } catch { ctx.profile = { ...ctx.profile, home_equipment: prev }; toast('No se pudo guardar. Intenta de nuevo.', 'bad'); }
    finally { save.disabled = false; }
  });
  const card = el('section', { class: 'card', id: 'homegym', 'data-testid': 'homegym-card' });
  put(card, el('h2', { text: 'Home gym' }),
    el('p', { class: 'muted small', text: 'Marca el equipo que tienes en casa. Con "En casa" (Biblioteca y al elegir ejercicios) verás solo lo que puedes hacer con él. Sin nada marcado: solo tu peso corporal.' }),
    equipmentPicker(sel, refresh), status, save, advice);
  refresh();
  return card;
}

/** Bloque opcional del registro: ¿entrenas en casa? → equipo. Devuelve { node, value() } (null si no lo tocó). */
export function onboardingHomeGym(ctx) {
  const sel = new Set();
  let touched = false;
  const advice = el('div');
  const status = el('p', { class: 'muted small', 'aria-live': 'polite' });
  const refresh = () => {
    touched = true;
    status.textContent = `Con esto puedes hacer ${ctx.data.exercises.filter((e) => canDoAtHome(e, sel)).length} ejercicios en casa.`;
    clear(advice); advice.append(el('p', { class: 'field-label', text: 'Qué comprar primero' }), shoppingList(ctx, sel));
  };
  const body = el('div', { class: 'hidden' }, el('p', { class: 'muted small', text: 'Marca lo que tienes (puedes cambiarlo después en Cuenta → Home gym).' }), equipmentPicker(sel, refresh), status, advice);
  const toggle = el('button', { class: 'btn block', type: 'button', 'data-testid': 'onb-homegym', 'aria-expanded': 'false', on: { click: () => {
    const open = body.classList.toggle('hidden') === false; toggle.setAttribute('aria-expanded', String(open)); if (open && !touched) refresh();
  } } }, '¿Entrenas en casa? Agrega tu home gym (opcional)');
  return { node: el('div', { class: 'field onb-homegym' }, toggle, body), value: () => (touched ? [...sel] : null) };
}
