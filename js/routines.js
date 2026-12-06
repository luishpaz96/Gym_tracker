// "Mis rutinas": rutinas guardadas por el usuario (suyas, recomendadas, de la IA o de una sesión).
// Se guardan en el perfil (profiles.routines, sincronizado). Funciones puras.
export const MAX_ROUTINES = 30;
export const MAX_ROUTINE_EX = 15;
export const SOURCES = { manual: 'Creada por ti', recomendada: 'Recomendada', ia: 'Con IA', sesion: 'De una sesión' };
const ID = /^r_[a-z0-9]{4,24}$/;
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>`{}\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
export const newRoutineId = () => `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Valida y limpia una rutina. exById opcional: descarta ejercicios que ya no existen en el catálogo. */
export function normRoutine(r, exById = null) {
  if (!r || typeof r !== 'object' || !ID.test(String(r.id || ''))) return null;
  const seen = new Set(), exercises = [];
  for (const e of Array.isArray(r.exercises) ? r.exercises : []) {
    const id = typeof e?.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(e.id) ? e.id : null;
    if (!id || seen.has(id) || (exById && !exById[id])) continue;
    seen.add(id);
    exercises.push({ id, sets: int(e.sets, 1, 10) ?? 3, reps: clean(e.reps, 12) || null, rest: int(e.rest, 20, 600) });
    if (exercises.length >= MAX_ROUTINE_EX) break;
  }
  const name = clean(r.name, 60);
  if (!name || !exercises.length) return null;
  return { id: r.id, name, exercises, source: SOURCES[r.source] ? r.source : 'manual', created_at: typeof r.created_at === 'string' && !Number.isNaN(Date.parse(r.created_at)) ? r.created_at : null };
}
export const routinesOf = (profile, exById = null) => (Array.isArray(profile?.routines) ? profile.routines : []).map((r) => normRoutine(r, exById)).filter(Boolean);
/** Agrega o reemplaza (mismo id) al principio; máximo MAX_ROUTINES. */
export const upsertRoutine = (list, r) => [r, ...(list || []).filter((x) => x.id !== r.id)].slice(0, MAX_ROUTINES);
export const removeRoutine = (list, id) => (list || []).filter((x) => x.id !== id);
/** Crea una rutina desde una lista de ejercicios [{ id, sets, reps, rest }]. */
export function makeRoutine(name, items, source = 'manual', id = newRoutineId()) {
  return normRoutine({ id, name, source, created_at: new Date().toISOString(), exercises: items });
}

const muscles = (exs, byId) => new Set(exs.flatMap((e) => byId?.[e.id]?.primary || []));
export const routineGroups = (r, byId) => [...new Set(r.exercises.map((e) => byId?.[e.id]?.group).filter(Boolean))];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
/**
 * Rutina guardada que corresponde a una sesión del plan (p. ej. hoy toca "Pecho y bíceps"):
 * mismo nombre, o músculos principales muy parecidos (Jaccard ≥ 0.5). La más parecida gana; null si ninguna.
 */
export function matchRoutine(list, session, byId) {
  if (!session || !list?.length) return null;
  const S = muscles((session.exercises || []).map((e) => ({ id: e.id })), byId), sName = norm(session.name);
  let best = null, bs = 0;
  for (const r of list) {
    const R = muscles(r.exercises, byId);
    const inter = [...R].filter((m) => S.has(m)).length, union = new Set([...R, ...S]).size;
    const sc = norm(r.name) === sName ? 1.01 : union ? inter / union : 0;
    if (sc > bs) { bs = sc; best = r; }
  }
  return bs >= 0.5 ? best : null;
}
