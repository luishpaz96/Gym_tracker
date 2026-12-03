// "Crear receta con IA" (pantalla Recetas): 1) qué tienes, 2) qué básicos tienes o consigues ahora, 3) receta.
// Todo lo que viene de la IA es DATO: se pinta con textContent. Los macros los calcula la app (airecipe.js).
import { el, clear, openModal, fmtNum, toast } from '../ui.js';
import { loadFoods } from '../data.js';
import { targetsOf } from '../stats.js';
import { mealPlanOf } from '../nutrition.js';
import { openLogEntry } from './logentry.js';
import { callCoach, errText, POWERED } from './coach.js';
import { aiButton } from '../aiquota.js';
import { STAPLES, MAX_HAVE, GOALS, recipeContext, splitIngredients, buildRecipe, listSaved, saveRecipe, deleteSaved, lastStaples, rememberStaples } from '../airecipe.js';

const uidOf = (ctx) => ctx.api.user?.id || ctx.api.mode || 'anon';
const put = (n, ...c) => n.append(...c.flat(Infinity).filter((x) => x != null && x !== false));
const perMealOf = (ctx) => { try { const t = targetsOf(ctx); const n = mealPlanOf(ctx.profile).length || 3; return t ? { kcal: t.kcal / n, p: t.p / n } : null; } catch { return null; } };

export function aiRecipeButton(ctx, onChange) {
  return aiButton(ctx, { label: 'Crear receta con IA', testid: 'ai-recipe', cls: 'big ai-cta', onClick: () => openAiRecipeWizard(ctx, onChange) });
}

function seg(options, value, onPick, label) {
  const box = el('div', { class: 'seg', role: 'group', 'aria-label': label });
  const draw = () => { clear(box); for (const [v, t] of options) box.append(el('button', { class: `seg-btn${v === value ? ' on' : ''}`, type: 'button', 'aria-pressed': String(v === value), on: { click: () => { value = v; onPick(v); draw(); } } }, t)); };
  draw(); return box;
}

export function openAiRecipeWizard(ctx, onChange) {
  const body = el('div', { class: 'ai-box ai-recipe' });
  const m = openModal('Crear receta con IA', body, { wide: true });
  const st = { have: '', servings: 2, goal: 'proteina', quick: false, staples: new Set() };

  function step1(msg = '') {
    clear(body);
    const ta = el('textarea', { class: 'input', rows: 3, maxlength: MAX_HAVE, 'data-testid': 'ai-have', 'aria-label': 'Ingredientes que tienes' }); ta.value = st.have;
    const err = el('p', { class: 'field-err', role: 'alert', text: msg });
    const quick = el('button', { class: `chip${st.quick ? ' on' : ''}`, type: 'button', 'aria-pressed': String(st.quick), on: { click: () => { st.quick = !st.quick; quick.classList.toggle('on', st.quick); quick.setAttribute('aria-pressed', String(st.quick)); } } }, 'Rápida (< 30 min)');
    const next = el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'ai-next' }, 'Siguiente');
    put(body,
      el('label', { class: 'field' }, el('span', { text: '¿Qué ingredientes tienes?' }), ta, el('span', { class: 'muted tiny', text: 'Sepáralos con comas' })),
      el('p', { class: 'field-label', text: 'Porciones' }), seg([[1, '1'], [2, '2'], [4, '4']], st.servings, (v) => { st.servings = v; }, 'Porciones'),
      el('p', { class: 'field-label', text: 'Objetivo' }), seg([['proteina', 'Alta en proteína'], ['balanceada', 'Balanceada'], ['ligera', 'Ligera']], st.goal, (v) => { st.goal = v; }, 'Objetivo'),
      el('div', { class: 'chips' }, quick), err, next);
    next.addEventListener('click', () => {
      st.have = ta.value.trim();
      if (!splitIngredients(st.have).length) { err.textContent = 'Escribe al menos un ingrediente.'; ta.focus(); return; }
      step2();
    });
    setTimeout(() => ta.focus(), 50);
  }

  function step2(msg = '') {
    clear(body);
    const err = el('p', { class: 'field-err', role: 'alert', text: msg });
    const chips = [];
    const chip = (name) => { const c = el('button', { class: `chip${st.staples.has(name) ? ' on' : ''}`, type: 'button', 'data-staple': name, 'aria-pressed': String(st.staples.has(name)), on: { click: () => toggle(name, c) } }, name); chips.push([name, c]); return c; };
    const toggle = (name, c) => { if (st.staples.has(name)) st.staples.delete(name); else st.staples.add(name); c.classList.toggle('on', st.staples.has(name)); c.setAttribute('aria-pressed', String(st.staples.has(name))); };
    const sync = () => chips.forEach(([n, c]) => { c.classList.toggle('on', st.staples.has(n)); c.setAttribute('aria-pressed', String(st.staples.has(n))); });
    const last = lastStaples(uidOf(ctx));
    const go = aiButton(ctx, { label: 'Crear receta', testid: 'ai-recipe-go' });
    put(body,
      el('p', { class: 'ai-question', text: '¿Tienes o puedes conseguir ahora alguno de estos?' }),
      el('p', { class: 'muted small', text: 'La receta solo usará tus ingredientes y lo que marques aquí.' }),
      el('div', { class: 'row gap wrap' },
        last.length ? el('button', { class: 'link', type: 'button', 'data-testid': 'staples-last', on: { click: () => { st.staples = new Set(last); sync(); } } }, 'Marcar los de la última vez') : null,
        el('button', { class: 'link', type: 'button', on: { click: () => { st.staples.clear(); sync(); } } }, 'Ninguno')),
      STAPLES.map(([group, xs]) => el('div', { class: 'staple-group' }, el('p', { class: 'field-label', text: group }), el('div', { class: 'chips wrap' }, xs.map(chip)))),
      err, go,
      el('button', { class: 'btn block', type: 'button', on: { click: () => step1() } }, '‹ Cambiar ingredientes'),
      el('p', { class: 'muted small privacy', text: POWERED }));
    go.addEventListener('click', () => generate(go, err));
  }

  async function generate(go, err) {
    go.disabled = true; go.setLabel('Creando tu receta…'); if (err) err.textContent = '';
    const staples = [...st.staples]; rememberStaples(uidOf(ctx), staples);
    let out;
    try { out = await callCoach(ctx, 'recipe', recipeContext({ have: st.have, staples, servings: st.servings, goal: st.goal, quick: st.quick, perMeal: perMealOf(ctx) })); }
    catch { out = { error: 'http', message: 'No se pudo preparar tu información.' }; }
    if (out.error) { go.disabled = false; go.setLabel('Crear receta'); if (err) err.textContent = errText(out); else toast(errText(out), 'bad'); return; }
    const { foodById } = await loadFoods();
    showRecipe(buildRecipe(out.result, foodById));
  }

  function showRecipe(r) {
    clear(body);
    const again = aiButton(ctx, { label: 'Otra idea', testid: 'ai-recipe-again' });
    again.addEventListener('click', () => generate(again, null));
    let saved = false;
    const save = el('button', { class: 'btn block', type: 'button', 'data-testid': 'ai-recipe-save', on: { click: () => {
      if (saved) return;
      if (!saveRecipe(uidOf(ctx), r)) return toast('No se pudo guardar en este teléfono', 'bad');
      saved = true; save.textContent = 'Guardada en Mis recetas ✓'; save.disabled = true; onChange?.();
    } } }, 'Guardar en Mis recetas');
    put(body, recipeView(r), el('button', { class: 'btn primary block big', type: 'button', 'data-testid': 'ai-recipe-log', on: { click: () => openLogEntry(ctx, { kind: 'recipe', item: r }) } }, 'Agregar a comida'),
      save, again, el('button', { class: 'btn block', type: 'button', on: { click: () => step1() } }, '‹ Cambiar ingredientes'),
      el('p', { class: 'muted small privacy', text: POWERED }));
    body.scrollIntoView?.({ block: 'start' });
  }
  step1();
  return m;
}

// Vista de una receta con IA (nueva o guardada).
export function recipeView(r) {
  const ps = r.per_serving, stat = (v, l) => el('div', { class: 'stat' }, el('strong', { text: v }), l);
  return el('div', { class: 'tech' },
    el('h3', { class: 'ai-recipe-name', text: r.name }),
    r.intro ? el('p', { text: r.intro }) : null,
    el('p', { class: 'muted small', text: `${r.servings} porci${r.servings === 1 ? 'ón' : 'ones'} · ${r.time_min} min · ${r.level}${r.tags?.length ? ` · ${r.tags.join(', ')}` : ''}` }),
    el('div', { class: 'stat-row' }, stat(fmtNum(ps.kcal), 'kcal'), stat(fmtNum(ps.p, 1), 'P g'), stat(fmtNum(ps.c, 1), 'C g'), stat(fmtNum(ps.f, 1), 'G g')),
    el('p', { class: 'muted small', text: `Por porción${r.estimated ? ' · algunos ingredientes con macros estimados por la IA' : ''}` }),
    el('h3', { text: 'Ingredientes (receta completa)' }),
    el('ul', { class: 'cues' }, r.ingredients.map((i) => el('li', {}, el('span', { text: `${i.name}: ${fmtNum(i.g)} g${i.note ? `, ${i.note}` : ''}` }),
      i.source === 'basico' ? el('span', { class: 'chip-src', text: 'básico' }) : null, !i.food && i.est ? el('span', { class: 'chip-src', text: '≈ estimado' }) : null))),
    r.unknown?.length ? el('p', { class: 'muted small', text: `Sin macros: ${r.unknown.join(', ')}` }) : null,
    el('h3', { text: 'Preparación' }), el('ol', { class: 'cues' }, r.steps.map((s) => el('li', { text: s }))),
    r.tips?.length ? el('div', {}, el('h3', { text: 'Tips' }), el('ul', { class: 'cues' }, r.tips.map((t) => el('li', { text: t })))) : null);
}

export function openSavedRecipe(ctx, r, onChange) {
  const body = el('div', { class: 'ai-recipe' });
  const m = openModal(r.name, body, { wide: true });
  put(body, recipeView(r),
    el('button', { class: 'btn primary block big', type: 'button', on: { click: () => openLogEntry(ctx, { kind: 'recipe', item: r }) } }, 'Agregar a comida'),
    el('button', { class: 'btn block danger-outline', type: 'button', 'data-testid': 'ai-recipe-del', on: { click: () => { deleteSaved(uidOf(ctx), r.id); m.close(); onChange?.(); toast('Receta eliminada'); } } }, 'Eliminar de Mis recetas'));
  return m;
}

export const savedRecipes = (ctx) => listSaved(uidOf(ctx));
