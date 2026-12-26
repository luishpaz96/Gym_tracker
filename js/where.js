// Dónde entrenas (Gym / Casa): filtra los ejercicios que se ven o se pueden elegir (Biblioteca y "Agregar ejercicio").
// Se recuerda en este teléfono; al cambiarlo en un lado, cambia en todos.
import { el } from './ui.js';
import { canDoAtHome, cleanEquipment } from './homegym.js';

const KEY = 'gt-where';
export const WHERE_LABEL = { gym: 'Gym', casa: 'Casa' };
export const getWhere = () => { try { return localStorage.getItem(KEY) === 'casa' ? 'casa' : 'gym'; } catch { return 'gym'; } };
export function setWhere(w) {
  const v = w === 'casa' ? 'casa' : 'gym';
  try { localStorage.setItem(KEY, v); } catch { /* sin almacenamiento: dura mientras la app esté abierta */ }
  window.dispatchEvent(new CustomEvent('gt:where', { detail: v }));
}
// Tu home gym (Cuenta → Home gym). null = sin configurar: "En casa" usa lo típico (etiqueta 'casa' del catálogo).
let homeEq = null;
export const setHomeEquipment = (list) => { const c = cleanEquipment(list); homeEq = c ? new Set(c) : null; };
export const homeConfigured = () => !!homeEq;
/** ¿El ejercicio se puede hacer ahí? En el gym, todo; en casa, con tu equipo. */
// Tus ejercicios propios: tú dijiste si se pueden hacer en casa.
export const fitsWhere = (e, w = getWhere()) => (w !== 'casa' ? true : e?.custom ? (e.where || []).includes('casa') : homeEq ? canDoAtHome(e, homeEq) : (e?.where || []).includes('casa'));

/** Switch Gym / Casa. onChange(w) se llama al cambiarlo. */
export function whereSwitch(onChange) {
  const box = el('div', { class: 'seg where-switch', role: 'group', 'aria-label': 'Dónde entrenas', 'data-testid': 'where-switch' });
  const paint = () => [...box.children].forEach((b) => { const on = b.dataset.where === getWhere(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  for (const w of ['gym', 'casa']) {
    box.append(el('button', { class: 'seg-btn', type: 'button', 'data-where': w, on: { click: () => { if (w === getWhere()) return; setWhere(w); paint(); onChange?.(w); } } }, w === 'gym' ? 'En el gym' : 'En casa'));
  }
  paint();
  return box;
}
