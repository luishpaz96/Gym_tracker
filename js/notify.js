// Notificaciones dentro de la app (campanita). Lógica pura: se recalculan con los datos locales,
// así funcionan sin internet. Cada aviso tiene un id estable por día para recordar si ya se leyó.
import { addDays, round } from './calc.js';
import { weekPlan, effectiveSession } from './recommend.js';
import { mealPlanOf, dayTotals, mealEntries, splitMeals } from './nutrition.js';

const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
// "Hora del desayuno" / "Hora de la comida" (contracción del + sustantivo masculino)
const FEM = /^(comida|cena|colaci[oó]n|merienda|botana|colaci)/i;
const articleFor = (name) => (FEM.test(String(name).trim()) ? 'de la' : 'del');
export const MEAL_DELAY_MIN = 30;   // avisar 30 min después de la hora de la comida
export const WEIGH_EVERY_DAYS = 7;  // recordar pesarse cada semana

/**
 * @param {{ date: string, minutes: number }} now  fecha local AAAA-MM-DD y minutos desde medianoche
 * @returns {{ id, kind, title, text, href, at }[]} más importantes primero
 */
export function buildNotifications({ now, plan, profile, foodLogs = [], workouts = [], weights = [], targets = null, exercises = null }) {
  const { date, minutes } = now; const out = [];
  const trainedToday = workouts.some((w) => w.performed_on === date && (w.exercises || []).some((e) => (e.sets || []).some((s) => +s.reps > 0)));
  // Sesión según la semana real: si ya hiciste la de hoy otro día, toca la que quedó pendiente (o nada si ya completaste la semana).
  const byId = exercises ? Object.fromEntries(exercises.map((e) => [e.id, e])) : null;
  const wp = weekPlan(plan, date, workouts, byId);
  const ses = effectiveSession(plan, date, wp);
  const pend = (x) => (x?.movedFrom ? ' (quedó pendiente de esta semana)' : '');

  // 1. Entrenamiento del día (desde las 5:00)
  if (ses && !trainedToday && minutes >= 5 * 60) {
    out.push({ id: `train:${date}`, kind: 'train', title: `Hoy toca: ${ses.session.name.toLowerCase()}${pend(ses)}`, text: 'Abre Track para ver tu rutina recomendada y lo que hiciste la última vez.', href: '#/track', at: '05:00' });
  }
  // 1b. Hora de ir al gym (a la hora registrada, si hoy toca y aún no entrenas)
  if (ses && !trainedToday && /^\d{2}:\d{2}$/.test(profile?.train_time || '') && minutes >= toMin(profile.train_time)) {
    out.push({ id: `gym:${date}`, kind: 'gym', title: '¡Es hora de ir al gym!', text: `Hoy toca ${ses.session.name.toLowerCase()}. Tu rutina recomendada ya está en Track.`, href: '#/track', at: profile.train_time });
  }
  // 2. Comidas: aviso a la hora agendada ("Hora del desayuno") y recordatorio 30 min después si sigue sin registrar
  const meals = mealPlanOf(profile);
  const shares = splitMeals(targets || { kcal: 0, p: 0 }, meals);
  for (const m of meals) {
    if (mealEntries(foodLogs, date, m.slot).length) continue;
    const start = toMin(m.time), due = start + MEAL_DELAY_MIN;
    if (minutes >= due && due < 24 * 60) {
      out.push({ id: `meal:${date}:${m.slot}`, kind: 'meal', title: `No olvides registrar tu ${m.name.toLowerCase()}`, text: `Estaba agendada a las ${m.time}. Regístrala en Comida (puedes usar la cámara).`, href: '#/comida', at: hhmm(due) });
    } else if (minutes >= start) {
      const sh = shares[m.slot - 1];
      const goal = targets && sh?.kcal ? ` Te tocan unas ${sh.kcal} kcal y ${sh.p} g de proteína.` : '';
      out.push({ id: `mealtime:${date}:${m.slot}`, kind: 'mealtime', title: `Hora ${articleFor(m.name)} ${m.name.toLowerCase()}`, text: `Son las ${m.time}.${goal} Al terminar, regístrala en Comida.`, href: '#/comida', at: m.time });
    }
  }
  // 3. Macros del día: a partir de la penúltima comida, cuánto falta
  if (targets && meals.length >= 2) {
    const from = toMin(meals[meals.length - 2].time) + MEAL_DELAY_MIN;
    const tot = dayTotals(foodLogs, date);
    if (minutes >= from && tot.kcal > 0) {
      const kcalLeft = Math.round(targets.kcal - tot.kcal), pLeft = Math.round(targets.p - tot.p);
      if (kcalLeft > targets.kcal * 0.1 || pLeft > 10) {
        const parts = [kcalLeft > 0 ? `${kcalLeft} kcal` : null, pLeft > 0 ? `${pLeft} g de proteína` : null].filter(Boolean);
        out.push({ id: `macros:${date}`, kind: 'macros', title: `Te faltan ${parts.join(' y ')}`, text: `Llevas ${Math.round(tot.kcal)} de ${targets.kcal} kcal y ${round(tot.p, 0)} de ${targets.p} g de proteína.`, href: '#/comida', at: hhmm(from) });
      } else if (kcalLeft < -targets.kcal * 0.1) {
        out.push({ id: `macros:${date}`, kind: 'macros', title: `Hoy te pasaste ${-kcalLeft} kcal`, text: 'No pasa nada si es de vez en cuando; mañana retoma tu plan.', href: '#/comida', at: hhmm(from) });
      } else if (pLeft <= 0) {
        out.push({ id: `macros-ok:${date}`, kind: 'ok', title: '¡Llegaste a tu meta de proteína!', text: `${round(tot.p, 0)} g de ${targets.p} g. Buen trabajo.`, href: '#/comida', at: hhmm(from) });
      }
    }
  }
  // 4. Pesarse cada semana (en la mañana, mejor en ayunas)
  const last = weights.length ? weights[weights.length - 1].measured_on : null;
  const dueWeigh = !last || last <= addDays(date, -WEIGH_EVERY_DAYS);
  if (dueWeigh && minutes >= 6 * 60) {
    out.push({ id: `weigh:${date}`, kind: 'weigh', title: 'No olvides pesarte', text: last ? `Tu último registro fue el ${last}. Pésate en ayunas y anótalo en Summary.` : 'Registra tu peso para calcular tus metas y ver tu progreso.', href: '#/summary', at: '06:00' });
  }
  // 5. Lo que toca mañana (en la noche, para preparar comida y ropa)
  const tom = effectiveSession(plan, addDays(date, 1), wp);
  if (tom && minutes >= 19 * 60) {
    out.push({ id: `tomorrow:${date}`, kind: 'plan', title: `Mañana toca: ${tom.session.name.toLowerCase()}${pend(tom)}`, text: 'Deja lista tu comida y tu ropa del gym.', href: '#/track', at: '19:00' });
  }
  // 6. Racha sin entrenar: 4+ días sin registro cuando hay plan
  const lastW = workouts.map((w) => w.performed_on).filter((d) => d <= date).sort().pop();
  if (plan && lastW && lastW <= addDays(date, -4) && !ses) {
    out.push({ id: `idle:${date}`, kind: 'idle', title: `Llevas ${Math.round((Date.parse(date) - Date.parse(lastW)) / 864e5)} días sin entrenar`, text: 'Un entrenamiento corto también cuenta. Revisa tu próxima sesión en Track.', href: '#/track', at: '09:00' });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// Estado "leído" por usuario en este teléfono (no es crítico: si se pierde, solo reaparecen avisos del día).
// Leídos y eliminados se guardan por separado; los ids llevan la fecha, así que se purgan solos a los 14 días.
const key = (uid, kind = 'read') => `gt-notif-${kind}:${uid || 'anon'}`;
const getSet = (uid, kind) => { try { return new Set(JSON.parse(localStorage.getItem(key(uid, kind)) || '[]')); } catch { return new Set(); } };
function addTo(uid, kind, ids, keepDays, today) {
  const s = getSet(uid, kind); ids.forEach((i) => s.add(i));
  const cut = today ? addDays(today, -keepDays) : null;
  const kept = [...s].filter((i) => !cut || (i.split(':')[1] || '9999') >= cut);
  try { localStorage.setItem(key(uid, kind), JSON.stringify(kept.slice(-300))); } catch { /* sin almacenamiento */ }
}
export const readSet = (uid) => getSet(uid, 'read');
export const hiddenSet = (uid) => getSet(uid, 'hidden');
export const markRead = (uid, ids, keepDays = 14, today = null) => addTo(uid, 'read', ids, keepDays, today);
// Eliminar = marcar leído y ocultar (solo se permite con avisos ya leídos).
export function hideNotifications(uid, ids, keepDays = 14, today = null) { addTo(uid, 'read', ids, keepDays, today); addTo(uid, 'hidden', ids, keepDays, today); }
