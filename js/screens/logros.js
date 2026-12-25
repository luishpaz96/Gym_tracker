// Logros por constancia: 3 medallas hasta arriba en Summary, detalle de cada una y aviso al subir de nivel.
import { el, svg, openModal, fmtDate } from '../ui.js';
import { allMedals, LEVELS, MAX_LEVEL, MIN_MEALS, GOAL } from '../achievements.js';
import { medalWithRing, medalArt } from '../medals.js';
import { today, targetsOf } from '../stats.js';

const NAMES = { training: 'Entrenamiento', nutrition: 'Nutrición', discipline: 'Disciplina' };
const ORDER = ['training', 'nutrition', 'discipline'];
// Niveles secretos: no se muestran ni se mencionan hasta que los alcanzas.
const SECRET_FROM = LEVELS.indexOf('Maestro');
const isSecret = (i) => i >= SECRET_FROM;
const pct = (x) => `${Math.round(x * 100)}\u00a0%`; // el % no se separa del número
const weekday = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' });

export async function compute(ctx) {
  let foodLogs = ctx.foodLogs || [];
  try { foodLogs = await ctx.api.listFoodLogs('2000-01-01'); } catch { /* sin todo el historial: lo que haya */ }
  return allMedals({ workouts: ctx.workouts, foodLogs, exById: ctx.data.exById, muscles: ctx.data.muscles, targets: targetsOf(ctx),
    daysPerWeek: ctx.profile?.days_per_week || 3, today: today() });
}

function subline(k, m) {
  if (k === 'discipline') return `${m.streak} ${m.streak === 1 ? 'día' : 'días'} de racha`;
  if (k === 'nutrition' && !m.hasTargets) return 'Completa tu perfil';
  return m.level === MAX_LEVEL && m.progress >= 1 ? 'Nivel máximo' : pct(m.progress);
}
// Cómo vas ahorita (va en curso): para que se vea que sí cuenta lo que registras.
function liveLine(k, m) {
  if (k === 'training') return `Semana: ${m.current.done}/${m.plan}\u00a0entrenos`;
  if (k === 'nutrition') return m.hasTargets ? `Hoy: +${m.today.xp}\u00a0XP` : null;
  return `Hoy: ${Math.min(m.today.meals, MIN_MEALS)}/${MIN_MEALS}\u00a0comidas`;
}
const liveOk = (k, m) => (k === 'training' ? m.current.done >= m.plan : m.today.ok);

export async function achievementsCard(ctx) {
  const medals = await compute(ctx);
  const card = el('section', { class: 'card ach-card', 'aria-label': 'Logros', 'data-testid': 'achievements' },
    el('div', { class: 'row between' }, el('h2', { text: 'Logros' }), el('span', { class: 'muted tiny', text: 'Sube de nivel manteniendo tu progreso' })),
    el('div', { class: 'ach-grid' }, ORDER.map((k) => {
      const m = medals[k];
      return el('button', { class: 'ach-tile', type: 'button', 'data-testid': `ach-${k}`, 'aria-label': `${NAMES[k]}: ${LEVELS[m.level]}, ${subline(k, m)}. Ver detalle`, on: { click: () => openDetail(ctx, k, m) } },
        medalWithRing(k, m.level, m.progress, { size: 92 }),
        el('strong', { class: 'ach-name', text: NAMES[k] }),
        el('span', { class: `ach-level lvl-${m.level}`, text: LEVELS[m.level] }),
        el('span', { class: 'muted tiny', text: subline(k, m) }),
        liveLine(k, m) ? el('span', { class: `tiny ach-live${liveOk(k, m) ? ' ach-ok' : ''}`, 'data-testid': `ach-live-${k}`, text: liveLine(k, m) }) : null);
    })));
  celebrate(ctx, medals);
  return card;
}

// ---- Aviso al subir de nivel (una sola vez por nivel) ----
const SEEN = (ctx) => `gt-ach:${ctx.api.user?.id || 'anon'}`;
function celebrate(ctx, medals) {
  let seen = null;
  try { seen = JSON.parse(localStorage.getItem(SEEN(ctx)) || 'null'); } catch { seen = null; }
  const now = Object.fromEntries(ORDER.map((k) => [k, medals[k].level]));
  try { localStorage.setItem(SEEN(ctx), JSON.stringify(now)); } catch { /* sin almacenamiento */ }
  if (!seen) return; // primera vez: solo se guarda
  const ups = ORDER.filter((k) => Number.isInteger(seen[k]) && medals[k].level > seen[k]);
  if (!ups.length) return;
  const art = (k) => { const s = svg('svg', { viewBox: '0 0 100 100', width: 140, height: 140, class: 'medal-svg', role: 'img', 'aria-label': `${NAMES[k]} ${LEVELS[medals[k].level]}` }); s.append(medalArt(k, medals[k].level)); return s; };
  setTimeout(() => openModal('Subiste de nivel', el('div', { class: 'ach-levelup', 'data-testid': 'ach-levelup' },
    ups.map((k) => el('div', { class: 'ach-up' }, art(k), el('strong', { text: `${NAMES[k]}: ${LEVELS[medals[k].level]}` }),
      el('p', { class: 'muted small', text: isSecret(medals[k].level) ? 'Desbloqueaste un nivel secreto. Pocos llegan hasta aquí.' : k === 'discipline' ? `Llevas ${medals[k].streak} días seguidos registrando todo. Sigue así.` : 'Tu constancia ya se nota. Sigue así.' }))))), 300);
}

// ---- Detalle de una medalla ----
function openDetail(ctx, k, m) {
  const next = m.level < MAX_LEVEL && !isSecret(m.level + 1) ? LEVELS[m.level + 1] : null;
  const toNext = next ? 'Siguiente nivel: ???' : 'Sigue así'; // los niveles aún no desbloqueados se mantienen en secreto
  const big = medalWithRing(k, m.level, m.progress, { size: 150, label: `${NAMES[k]} ${LEVELS[m.level]}` });
  const body = el('div', { class: 'ach-detail', 'data-testid': 'ach-detail' },
    el('div', { class: 'ach-hero' }, big, el('strong', { class: 'ach-hero-level', text: `${LEVELS[m.level]} · ${k === 'discipline' ? `${m.streak} días` : k !== 'discipline' ? `${m.xp.toLocaleString('es-MX')}\u00a0XP` : pct(m.progress)}` }), el('p', { class: 'muted small', text: toNext })),
    el('p', { class: 'small', text: RULE[k] }), current(ctx, k, m), recent(k, m), el('p', { class: 'muted tiny', text: PENALTY[k] }),
    el('h3', { class: 'sub', text: 'Niveles' }),
    el('div', { class: 'ach-ladder' }, LEVELS.filter((_, i) => !isSecret(i) || i <= m.level).map((n, i) => {
      const locked = i > m.level; // bloqueado: silueta negra y sin nombre
      const s = svg('svg', { viewBox: '0 0 100 100', width: 46, height: 46, class: 'medal-svg', role: 'img', 'aria-label': locked ? 'Nivel bloqueado' : n });
      s.append(medalArt(k, i));
      return el('div', { class: `ach-step${i === m.level ? ' now' : ''}${locked ? ' locked' : ''}`, 'data-testid': locked ? 'ach-locked' : 'ach-unlocked' }, s, el('span', { class: 'tiny', text: locked ? '???' : n }));
    })));
  openModal(NAMES[k], body);
}

const RULE = {
  training: 'Gana XP por cumplir tus entrenamientos de la semana y por el trabajo que haces: más músculos y más series, más XP.',
  nutrition: 'Gana XP cada día acercándote a tus macros. Registra al menos 2 comidas.',
  discipline: `Registra al menos ${MIN_MEALS} comidas al día y tus entrenamientos de la semana.`,
};
const num = (x) => String(Math.round(x * 10) / 10);
const PENALTY = { training: 'Faltar a entrenamientos resta XP, y más si se repite. Puedes bajar de nivel.', nutrition: 'Un día flojo resta XP, y no registrar resta más. Puedes bajar de nivel.', discipline: 'Si fallas, la racha vuelve a 0.' };

function current(ctx, k, m) {
  if (k === 'training') {
    const c = m.current, left = Math.max(0, m.plan - c.done);
    const low = c.rows.filter((r) => r.big && r.frac < 1).sort((a, b) => a.frac - b.frac).slice(0, 4).map((r) => r.name.toLowerCase());
    return el('div', { class: 'ach-now' }, el('strong', { text: `Esta semana: +${c.xp} XP` }),
      el('p', { class: `small${left ? '' : ' ach-ok'}`, text: `Entrenamientos: ${c.done} de ${m.plan}${left ? '' : '. Semana completa.'}` }),
      left ? el('p', { class: 'small ach-bad', text: `Te ${left === 1 ? 'falta 1' : `faltan ${left}`} antes del domingo para no perder XP.` }) : null,
      low.length ? el('p', { class: 'muted small', text: `Para más XP: ${low.join(', ')}.` }) : null,
      m.fails > 0 ? el('p', { class: 'small ach-bad', text: `Llevas ${m.fails} ${m.fails === 1 ? 'semana' : 'semanas'} seguidas con faltas.` }) : null);
  }
  if (k === 'nutrition') {
    if (!m.hasTargets) return el('p', { class: 'small', text: 'Completa tu perfil para calcular tus macros.' });
    const t = m.today;
    const bar = (lab, v) => el('div', { class: 'ach-bar' }, el('span', { class: 'small', text: lab }), el('span', { class: `small ${v >= GOAL ? 'ach-ok' : 'muted'}`, text: pct(v) }));
    return el('div', { class: 'ach-now' }, el('strong', { text: `Hoy: +${t.xp} XP` }), bar('Proteína', t.p), bar('Carbohidratos', t.c), bar('Grasa', t.f),
      el('p', { class: `small${t.meals >= MIN_MEALS ? ' ach-ok' : ''}`, text: `Comidas registradas: ${Math.min(t.meals, MIN_MEALS)}/${MIN_MEALS}` }),
      m.fails > 0 ? el('p', { class: 'small ach-bad', text: `Llevas ${m.fails} ${m.fails === 1 ? 'día flojo' : 'días flojos'} seguidos.` }) : null);
  }
  return el('div', { class: 'ach-now' }, el('strong', { text: `Racha: ${m.streak} ${m.streak === 1 ? 'día' : 'días'}` }),
    el('p', { class: `small${m.today.ok ? ' ach-ok' : ''}`, text: `Hoy: ${Math.min(m.today.meals, MIN_MEALS)}/${MIN_MEALS} comidas` }),
    el('p', { class: `small${m.week.done >= m.week.need ? ' ach-ok' : ''}`, text: `Semana: ${Math.min(m.week.done, m.week.need)}/${m.week.need} entrenamientos` }),
    m.best > m.streak ? el('p', { class: 'muted tiny', text: `Récord: ${m.best} días` }) : null);
}

function recent(k, m) {
  if (k === 'training' && m.history.length) {
    return el('div', {}, el('h3', { class: 'sub', text: 'Semanas pasadas' }), el('ul', { class: 'ach-hist' }, m.history.slice(-6).reverse().map((h) =>
      el('li', { class: 'small' }, el('span', { text: `Semana del ${fmtDate(h.week)}` }), el('span', {}),
        el('span', { class: h.delta > 0 ? 'ach-ok' : h.delta < 0 ? 'ach-bad' : 'muted', text: h.delta > 0 ? `+${h.delta} XP` : h.delta < 0 ? `${h.delta} XP` : 'sin cambio' })))));
  }
  if (k === 'nutrition' && m.history.length) {
    return el('div', {}, el('h3', { class: 'sub', text: 'Últimos días' }), el('ul', { class: 'ach-hist' }, m.history.slice(-7).reverse().map((h) =>
      el('li', { class: 'small' }, el('span', { text: weekday(h.date) }), el('span', {}),
        el('span', { class: h.delta > 0 ? 'ach-ok' : h.delta < 0 ? 'ach-bad' : 'muted', text: h.delta > 0 ? `+${h.delta} XP` : h.delta < 0 ? `${h.delta} XP${h.kind === 'unlogged' ? ' (sin registrar)' : ''}` : 'sin cambio' })))));
  }
  return null;
}

