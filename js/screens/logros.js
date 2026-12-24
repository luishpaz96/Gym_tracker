// Logros por constancia: 3 medallas hasta arriba en Summary, detalle de cada una y aviso al subir de nivel.
import { el, svg, openModal, fmtDate } from '../ui.js';
import { allMedals, LEVELS, MAX_LEVEL, MIN_MEALS, GOAL, XP } from '../achievements.js';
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
  if (k === 'training') return `Semana: +${m.current.xp}\u00a0XP`;
  if (k === 'nutrition') return m.hasTargets ? `Hoy: ${pct(Math.min(m.today.p, m.today.c, m.today.f, 9.99))}` : null;
  return `Hoy: ${Math.min(m.today.meals, MIN_MEALS)}/${MIN_MEALS}\u00a0comidas`;
}
const liveOk = (k, m) => (k === 'training' ? m.current.ok : m.today.ok);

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
  const toNext = next ? `Siguiente nivel: ${next}. Sube manteniendo tu progreso.` : 'Sigue manteniendo tu progreso.';
  const big = medalWithRing(k, m.level, m.progress, { size: 150, label: `${NAMES[k]} ${LEVELS[m.level]}` });
  const body = el('div', { class: 'ach-detail', 'data-testid': 'ach-detail' },
    el('div', { class: 'ach-hero' }, big, el('strong', { class: 'ach-hero-level', text: `${LEVELS[m.level]} · ${k === 'discipline' ? `${m.streak} días` : k === 'training' ? `${m.xp.toLocaleString('es-MX')}\u00a0XP` : pct(m.progress)}` }), el('p', { class: 'muted small', text: toNext })),
    el('p', { class: 'small', text: RULE[k] }), current(ctx, k, m), recent(k, m), el('p', { class: 'muted tiny', text: PENALTY(k, m) }),
    el('h3', { class: 'sub', text: 'Niveles' }),
    el('div', { class: 'ach-ladder' }, LEVELS.filter((_, i) => !isSecret(i) || i <= m.level).map((n, i) => {
      const s = svg('svg', { viewBox: '0 0 100 100', width: 46, height: 46, class: 'medal-svg', role: 'img', 'aria-label': `${n}${i > m.level ? ' (bloqueado)' : ''}` });
      s.append(medalArt(k, i, { locked: i > m.level }));
      return el('div', { class: `ach-step${i === m.level ? ' now' : ''}${i > m.level ? ' locked' : ''}` }, s, el('span', { class: 'tiny', text: n }));
    })));
  openModal(NAMES[k], body);
}

const RULE = {
  training: 'Ganas XP cada semana (lunes a domingo) por entrenar tus músculos grandes: pecho, espalda, hombros, bíceps, tríceps, abdomen y pierna; cada uno da sus puntos completos al llegar al 90 % de su meta. Trapecio, antebrazo, pantorrilla, lumbar, oblicuos y aductores dan XP extra y nunca restan. Da igual qué día entrenes cada músculo. Subes de nivel manteniendo el progreso.',
  nutrition: `Cuenta por día: un día se cumple si proteína, carbohidratos y grasa llegan cada uno al ${Math.round(GOAL * 100)} % de tu meta. Subes de nivel manteniendo el progreso.`,
  discipline: `Es una racha: cada día cuenta si registras al menos ${MIN_MEALS} comidas, y cada semana debes registrar los entrenamientos de tu plan (el día que quieras). Subes de nivel manteniendo la racha.`,
};
const num = (x) => String(Math.round(x * 10) / 10);
const PENALTY = (k, m) => (k === 'discipline'
  ? 'Si un día no registras tus comidas, o una semana te faltan entrenamientos, la racha vuelve a 0.'
  : k === 'training' ? `Si una semana tus músculos grandes no llegan al 70 %, en tu nivel pierdes ${m.nextLoss} XP. Entre más alto estés, más pierdes; nunca bajas de nivel.`
    : `Si fallas un día, en tu nivel pierdes ${num(m.nextLoss)} ${m.nextLoss === 1 ? 'día' : 'días'} de progreso. Entre más alto estés, más pierdes; nunca bajas de nivel.`);

function current(ctx, k, m) {
  if (k === 'training') {
    const c = m.current;
    const bigMiss = c.rows.filter((r) => r.big && !r.ok).sort((a, b) => a.frac - b.frac), small = c.rows.filter((r) => !r.big);
    return el('div', { class: 'ach-now' }, el('strong', { text: `Esta semana: +${c.xp} XP` }),
      el('p', { class: 'small', text: `Músculos grandes: +${c.bigXP} de ${XP.big} XP (${c.inGoal} de ${c.bigTotal} al 90\u00a0%). Chicos: +${c.smallXP} de ${XP.small} XP extra.` }),
      c.fail ? el('p', { class: 'small ach-bad', text: `Si la semana cierra así, restaría XP: lleva tus músculos grandes al menos al 70\u00a0% (vas en ${pct(c.bigFrac)}).` })
        : el('p', { class: 'small ach-ok', text: 'Esta semana ya suma.' }),
      el('p', { class: 'muted tiny', text: 'Va en curso: tienes hasta el domingo y no resta nada mientras tanto.' }),
      bigMiss.length ? el('ul', { class: 'ach-miss' }, bigMiss.slice(0, 8).map((r) => el('li', { class: 'small', text: `${r.name}: ${r.sets} de ${r.target} series` }))) : el('p', { class: 'small ach-ok', text: 'Todos tus músculos grandes ya van en meta.' }),
      small.some((r) => !r.ok) ? el('p', { class: 'muted tiny', text: `Extra que puedes sumar: ${small.filter((r) => !r.ok).map((r) => r.name.toLowerCase()).join(', ')}.` }) : null);
  }
  if (k === 'nutrition') {
    if (!m.hasTargets) return el('p', { class: 'small', text: 'Completa tu perfil (edad, estatura y peso) para calcular tus metas de macros.' });
    const t = m.today;
    const bar = (lab, v) => el('div', { class: 'ach-bar' }, el('span', { class: 'small', text: lab }), el('span', { class: `small ${v >= GOAL ? 'ach-ok' : 'muted'}`, text: pct(v) }));
    return el('div', { class: 'ach-now' }, el('strong', { text: t.ok ? 'Hoy ya cumples tus macros' : 'Hoy (va en curso)' }),
      bar('Proteína', t.p), bar('Carbohidratos', t.c), bar('Grasa', t.f), el('p', { class: 'muted tiny', text: 'Cada uno debe llegar al 90 %. El día cuenta cuando termina.' }));
  }
  const why = { meals: `ese día se registraron menos de ${MIN_MEALS} comidas`, workouts: 'esa semana faltaron entrenamientos por registrar' };
  return el('div', { class: 'ach-now' }, el('strong', { text: `Racha: ${m.streak} ${m.streak === 1 ? 'día' : 'días'} (tu récord: ${m.best})` }),
    el('p', { class: `small${m.today.ok ? ' ach-ok' : ''}`, text: `Hoy: ${Math.min(m.today.meals, MIN_MEALS)} de ${MIN_MEALS} comidas registradas${m.today.ok ? '. Hoy ya cuenta.' : ''}` }),
    el('p', { class: `small${m.week.done >= m.week.need ? ' ach-ok' : ''}`, text: `Esta semana: ${Math.min(m.week.done, m.week.need)} de ${m.week.need} entrenamientos registrados (tienes hasta el domingo).` }),
    m.brokeOn ? el('p', { class: 'muted tiny', text: `Tu racha anterior se cortó el ${fmtDate(m.brokeOn)}: ${why[m.brokeWhy] || 'faltó registrar'}.` }) : null);
}

function recent(k, m) {
  if (k === 'training' && m.history.length) {
    return el('div', {}, el('h3', { class: 'sub', text: 'Semanas anteriores' }), el('ul', { class: 'ach-hist' }, m.history.slice(-6).reverse().map((h) =>
      el('li', { class: 'small' }, el('span', { text: `Semana del ${fmtDate(h.week)}` }), el('span', { class: 'muted', text: `${h.inGoal}/${h.bigTotal} grandes` }),
        el('span', { class: h.ok ? 'ach-ok' : 'ach-bad', text: h.delta > 0 ? `+${h.delta} XP` : h.delta < 0 ? `${h.delta} XP` : 'sin cambio' })))));
  }
  if (k === 'nutrition' && m.history.length) {
    return el('div', {}, el('h3', { class: 'sub', text: 'Últimos días' }), el('ul', { class: 'ach-hist' }, m.history.slice(-7).reverse().map((h) =>
      el('li', { class: 'small' }, el('span', { text: weekday(h.date) }), el('span', { class: 'muted', text: `P ${pct(h.p)} · C ${pct(h.c)} · G ${pct(h.f)}` }),
        el('span', { class: h.ok ? 'ach-ok' : 'ach-bad', text: h.delta > 0 ? `+${num(h.delta)} ${h.delta === 1 ? 'día' : 'días'}` : h.delta < 0 ? `${num(h.delta)} ${h.delta === -1 ? 'día' : 'días'}` : 'sin cambio' })))));
  }
  return null;
}

