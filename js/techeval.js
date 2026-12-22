// Evaluar técnica con IA: ángulos recomendados, datos de la serie, historial local y la llamada a la función.
// El resultado de la IA es DATO: se pinta con textContent (screens/tecnica.js) y ya viene validado por el servidor.
import * as CFG from './config.js';
import { noteAiResponse } from './aiquota.js';
import { isBodyweight, isAssisted, dumbbellCount } from './bodyweight.js';
import { fromDisplay } from './units.js';

const FN_URL = CFG.SCAN_FUNCTION_URL || (CFG.SUPABASE_URL ? `${CFG.SUPABASE_URL}/functions/v1/scan-food` : '');

export const ANGLES = [['lado', 'De lado'], ['frente', 'De frente'], ['atras', 'De atrás'], ['diagonal', 'En diagonal'], ['arriba', 'Desde arriba'], ['otro', 'Otro']];
export const angleName = (id) => (ANGLES.find((a) => a[0] === id) || ANGLES[5])[1];

// Qué ángulos ayudan más según el grupo muscular (el primero es el más importante).
const BY_GROUP = {
  'Cuádriceps': [['lado', 'frente'], 'De lado ves profundidad y espalda; de frente, si tus rodillas se van hacia adentro.'],
  'Femoral y glúteo': [['lado', 'frente'], 'De lado ves la bisagra de cadera y la espalda; de frente, rodillas y simetría.'],
  'Pecho': [['lado', 'diagonal'], 'De lado ves la trayectoria y los codos; en diagonal, muñecas y simetría.'],
  'Espalda': [['lado', 'atras'], 'De lado ves la espalda y el recorrido; de atrás, escápulas y simetría.'],
  'Hombro': [['frente', 'lado'], 'De frente ves simetría y codos; de lado, si arqueas la espalda.'],
  'Bíceps': [['lado', 'frente'], 'De lado ves si balanceas el cuerpo o mueves los codos.'],
  'Tríceps': [['lado', 'frente'], 'De lado ves si los codos se abren o se mueven.'],
  'Antebrazo': [['lado'], 'De lado ves el recorrido de la muñeca.'],
  'Abdomen': [['lado'], 'De lado ves si jalas con el cuello o la cadera.'],
  'Pantorrilla': [['lado', 'atras'], 'De lado ves el rango completo; de atrás, si los tobillos se van hacia afuera.'],
  'Trapecio': [['frente', 'lado'], 'De frente ves la simetría; de lado, si giras los hombros.'],
};
export function recommendedAngles(def) {
  const r = BY_GROUP[def?.group] || [['lado', 'frente'], 'De lado y de frente se ve casi todo.'];
  return { angles: r[0], why: r[1] };
}
export const RECORD_TIPS = [
  'Graba 2 a 4 repeticiones (5 a 15 segundos).',
  'Que se vea todo tu cuerpo y el peso, de pies a cabeza.',
  'Cámara fija (recárgala o pide ayuda), a la altura de tu cadera y a 2-3 metros.',
  'Buena luz y ropa que deje ver rodillas, cadera y espalda.',
];

// La serie que acabas de hacer (o la última con reps) para que la IA juzgue la técnica con esa carga.
export function setForContext(ex, def, bodyweightKg) {
  const sets = (ex?.sets || []).filter((s) => String(s.r ?? '') !== '' && +s.r > 0);
  const s = sets.filter((x) => x.done).pop() || sets.pop();
  if (!s) return null;
  const kg = s.w === '' || s.w == null ? 0 : fromDisplay(s.w, ex.unit);
  const reps = Math.round(+s.r);
  if (isBodyweight(def)) return { lastre_kg: kg, peso_corporal_kg: bodyweightKg || null, reps };
  if (isAssisted(def)) return { asistencia_kg: kg, peso_corporal_kg: bodyweightKg || null, reps };
  if (dumbbellCount(def) === 2) return { kg_por_mancuerna: kg, reps };
  return { carga_kg: kg, reps };
}

export function buildTechContext({ ex, def, bodyweightKg, note, prev, unit }) {
  const serie = setForContext(ex, def, bodyweightKg);
  return {
    serie,
    unidad_preferida: unit === 'lb' ? 'lb' : 'kg',
    nota_del_usuario: String(note || '').replace(/\s+/g, ' ').trim().slice(0, 160) || null,
    evaluacion_anterior: prev ? { fecha: prev.date, puntuacion: prev.score, correcciones: (prev.fixes || []).slice(0, 4).map((f) => f.title) } : null,
  };
}

// ---- Historial local (solo texto; nunca el video ni los cuadros) ----
const KEY = (uid) => `gt-tech:${uid || 'anon'}`;
export const MAX_PER_EXERCISE = 8;
function readAll(uid) { try { const v = JSON.parse(localStorage.getItem(KEY(uid)) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
export function techHistory(uid, exId) { const l = readAll(uid)[exId]; return Array.isArray(l) ? l : []; }
export function saveTechResult(uid, exId, result, { date, angles = [] } = {}) {
  if (!result || result.matches_exercise === false || result.score == null) return null;
  const all = readAll(uid);
  const entry = { at: new Date().toISOString(), date, angles: angles.slice(0, 3), result };
  all[exId] = [entry, ...(Array.isArray(all[exId]) ? all[exId] : [])].slice(0, MAX_PER_EXERCISE);
  const ids = Object.keys(all);
  if (ids.length > 60) { // los ejercicios evaluados hace más tiempo se olvidan primero
    ids.sort((a, b) => String(all[b][0]?.at).localeCompare(String(all[a][0]?.at)));
    for (const id of ids.slice(60)) delete all[id];
  }
  try { localStorage.setItem(KEY(uid), JSON.stringify(all)); } catch { return null; }
  return entry;
}
export const prevForContext = (entry) => (entry ? { date: entry.date, score: entry.result.score, fixes: entry.result.fixes || [] } : null);

// ---- Llamada a la función (modo technique) ----
export const CLIENT_TIMEOUT_MS = 140_000;
const SLOW = 'La IA tardó demasiado. Prueba con un tramo más corto (2 a 4 repeticiones) o con menos videos.';
// Los errores de la función vienen en español con "error"; los de Supabase (tiempo agotado, etc.) no: se traducen.
export function gatewayMessage(status, j) {
  if (j?.error && j?.message) return `${String(j.message).slice(0, 200)}${j.detail ? ` (Detalle: ${String(j.detail).slice(0, 180)})` : ''}`;
  if (status === 504 || status === 546 || /timeout|time limit|idle/i.test(String(j?.message || j?.msg || ''))) return SLOW;
  if (status === 413) return 'Los videos son demasiado grandes. Recórtalos o usa menos ángulos.';
  return 'La IA no respondió. Intenta de nuevo.';
}
export async function callTechnique(ctx, exerciseId, videos, context) {
  if (!FN_URL) return { error: 'notconfigured' };
  if (!navigator.onLine) return { error: 'offline' };
  const token = await ctx.api.accessToken?.();
  if (!token) return { error: 'noauth' };
  const body = JSON.stringify({ mode: 'technique', exercise_id: exerciseId, videos: videos.map((v) => ({ angle: v.angle, frames: v.frames.map((f) => ({ t: f.t, data: f.data })) })), context });
  if (body.length > 7_000_000) return { error: 'http', message: 'Los videos son demasiado grandes. Recórtalos o usa menos ángulos.' };
  // El servidor responde antes de 2 min; si la red se queda colgada, se corta aquí.
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), CLIENT_TIMEOUT_MS);
  let r; try { r = await fetch(FN_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'x-gt-mode': 'technique' }, body, signal: ctl.signal }); }
  catch { clearTimeout(tm); return ctl.signal.aborted ? { error: 'http', message: SLOW } : { error: 'offline' }; }
  let j = null; try { j = await r.json(); } catch { /* sin cuerpo */ }
  clearTimeout(tm);
  noteAiResponse(ctx, r.status, j);
  if (r.status === 404 || (r.status === 503 && j?.error === 'config')) return { error: 'inactive' };
  if (!r.ok) return { error: 'http', message: gatewayMessage(r.status, j) };
  return j?.result ? { result: j.result } : { error: 'http', message: 'La IA no respondió. Intenta de nuevo.' };
}
