// Crear / editar un ejercicio propio (no está en el catálogo).
import { el, openModal, toast, confirmDialog } from '../ui.js';
import { makeCustom, customList, activeCustom, saveCustomList, equipmentList, MAX_CUSTOM } from '../customex.js';

/** opts: { name: texto inicial, existing: ejercicio propio a editar, onSaved(ex), onDeleted() } */
export function openCustomExerciseForm(ctx, { name = '', existing = null, onSaved, onDeleted } = {}) {
  const muscles = ctx.data.muscles, catalog = ctx.data.exercises;
  if (!existing && activeCustom(ctx.profile, { muscles }).length >= MAX_CUSTOM) { toast(`Puedes tener hasta ${MAX_CUSTOM} ejercicios propios.`, 'bad'); return null; }
  const nameIn = el('input', { class: 'input', type: 'text', maxlength: 60, value: existing?.name || String(name || '').slice(0, 60), 'aria-label': 'Nombre del ejercicio', 'data-testid': 'cx-name', autocomplete: 'off' });
  const primary = el('select', { class: 'input', 'aria-label': 'Músculo principal', 'data-testid': 'cx-primary' },
    el('option', { value: '', text: 'Elige uno' }), muscles.map((m) => el('option', { value: m.id, text: m.name })));
  primary.value = existing?.primary?.[0] || '';
  const sec = new Set(existing?.secondary || []);
  const secBox = el('div', { class: 'chips wrap cx-sec', role: 'group', 'aria-label': 'Músculos secundarios' });
  const paintSec = () => {
    secBox.replaceChildren(...muscles.filter((m) => m.id !== primary.value).map((m) => el('button', {
      class: `chip${sec.has(m.id) ? ' on' : ''}`, type: 'button', 'aria-pressed': String(sec.has(m.id)), 'data-testid': `cx-sec-${m.id}`,
      on: { click: () => { if (sec.has(m.id)) sec.delete(m.id); else if (sec.size < 4) sec.add(m.id); else toast('Máximo 4 secundarios.'); paintSec(); } },
    }, m.name)));
  };
  primary.addEventListener('change', () => { sec.delete(primary.value); paintSec(); });
  const equipment = el('select', { class: 'input', 'aria-label': 'Equipo', 'data-testid': 'cx-equipment' }, equipmentList(catalog).map((e) => el('option', { value: e, text: e })));
  equipment.value = existing?.equipment || 'Mancuernas';
  const one = el('input', { type: 'checkbox', 'data-testid': 'cx-one' }); one.checked = existing?.db === 1;
  const oneRow = el('label', { class: 'check' }, one, el('span', { text: 'Se hace con una sola mancuerna' }));
  const home = el('input', { type: 'checkbox', 'data-testid': 'cx-home' }); home.checked = !!existing?.where?.includes('casa');
  const paintOne = () => oneRow.classList.toggle('hidden', equipment.value !== 'Mancuernas');
  equipment.addEventListener('change', paintOne);
  const err = el('p', { class: 'field-err', role: 'alert' });
  const save = el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'cx-save' }, existing ? 'Guardar cambios' : 'Crear ejercicio');
  const body = el('div', { class: 'cx-form' },
    el('label', { class: 'field' }, el('span', { text: 'Nombre' }), nameIn),
    el('label', { class: 'field' }, el('span', { text: 'Músculo principal' }), primary),
    el('div', { class: 'field' }, el('span', { text: 'Músculos secundarios (opcional)' }), secBox),
    el('label', { class: 'field' }, el('span', { text: 'Equipo' }), equipment), oneRow,
    el('label', { class: 'check' }, home, el('span', { text: 'Se puede hacer en casa' })),
    err, save,
    existing ? el('button', { class: 'btn danger block', type: 'button', 'data-testid': 'cx-delete', on: { click: del } }, 'Eliminar ejercicio') : null,
    el('p', { class: 'muted tiny', text: 'Cuenta en tu mapa de músculos, tus logros y tu historial como cualquier otro ejercicio.' }));
  paintSec(); paintOne();
  const m = openModal(existing ? 'Editar ejercicio' : 'Crear ejercicio', body);
  save.addEventListener('click', async () => {
    const all = customList(ctx.profile, { muscles });
    const r = makeCustom({ name: nameIn.value, primary: primary.value, secondary: [...sec], equipment: equipment.value, home: home.checked, oneDumbbell: one.checked },
      { muscles, catalog, existing: all, id: existing?.id || null });
    if (r.error) { err.textContent = r.error; return; }
    save.disabled = true;
    const list = existing ? all.map((e) => (e.id === existing.id ? r.ex : e)) : [r.ex, ...all];
    try { await saveCustomList(ctx, list); } catch { save.disabled = false; err.textContent = 'No se pudo guardar. Intenta de nuevo.'; return; }
    m.close(); toast(existing ? 'Ejercicio actualizado' : 'Ejercicio creado'); onSaved?.(r.ex);
  });
  async function del() {
    if (!(await confirmDialog('¿Eliminar este ejercicio?', 'Ya no aparecerá para agregarlo. Tu historial se conserva.', 'Eliminar', true))) return;
    // Se archiva: el historial lo sigue reconociendo.
    const list = customList(ctx.profile, { muscles }).map((e) => (e.id === existing.id ? { ...e, archived: true } : e));
    try { await saveCustomList(ctx, list); } catch { toast('No se pudo eliminar', 'bad'); return; }
    m.close(); toast('Ejercicio eliminado'); onDeleted?.();
  }
  setTimeout(() => nameIn.focus(), 50);
  return m;
}
