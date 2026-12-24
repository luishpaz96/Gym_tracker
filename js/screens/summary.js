// Summary: mapa semanal con semáforo, peso corporal, consejos y gráficas.
import { el, clear, toast, fmtNum, unitToggle, pageHead, emptyState } from '../ui.js';
import { toDisplay, fromDisplay, normUnit } from '../units.js';
import { weekStatus, today, targetsOf, totalVolume, foodFrom } from '../stats.js';
import { effectiveWorkouts } from '../bodyweight.js';
import { adherence } from '../nutrition.js';
import { generateTips } from '../tips.js';
import { drawChart } from '../charts.js';
import { weeklyAverages } from '../weight.js';
import { weekStart, addDays } from '../calc.js';
import { goalOf } from '../planctl.js';
import { LIMITS } from '../profile.js';
import * as body from './bodymap_panel.js';
import * as charts from './charts_panel.js';
import { aiReviewButton } from './coach.js';
import { achievementsCard } from './logros.js';

const short = (s) => s.slice(8) + '/' + s.slice(5, 7);

function weightCard(ctx) {
  const unit = normUnit(ctx.profile?.unit);
  const D = (kg) => toDisplay(kg, unit, 0.1);
  const goalKg = ctx.profile?.goal_weight_kg;
  const card = el('section', { class: 'card' }, el('div', { class: 'row between wrap gap' }, el('h2', { text: 'Peso corporal' }),
    unitToggle(unit, async (u) => { ctx.profile = { ...ctx.profile, unit: u }; try { await ctx.api.saveProfile(ctx.profile); } catch { /* se queda local */ } location.reload(); })));
  const last = ctx.weights[ctx.weights.length - 1];
  card.append(el('p', { class: 'muted', text: last ? `Actual: ${fmtNum(D(last.weight_kg), 1)} ${unit}${goalKg ? ` · Meta: ${fmtNum(D(goalKg), 1)} ${unit}` : ''}` : 'Aún no registras tu peso.' }));
  const date = el('input', { class: 'input', type: 'date', value: today(), max: today(), min: '2000-01-01', 'aria-label': 'Fecha del peso' });
  const w = el('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: unit, maxlength: 6, 'aria-label': `Peso en ${unit}`, autocomplete: 'off' });
  const btn = el('button', { class: 'btn primary', type: 'button' }, 'Registrar peso');
  btn.addEventListener('click', async () => {
    const kg = fromDisplay(w.value, unit);
    if (!(kg >= LIMITS.weight[0] && kg <= LIMITS.weight[1])) return toast(`Peso entre ${D(LIMITS.weight[0])} y ${D(LIMITS.weight[1])} ${unit}.`, 'bad');
    if (!date.value || date.value > today()) return toast('Elige una fecha válida.', 'bad');
    btn.disabled = true;
    try { await ctx.api.addBodyWeight(date.value, Math.round(kg * 10) / 10); ctx.weights = await ctx.api.listBodyWeights(); toast('Peso registrado'); location.reload(); }
    catch { toast('No se pudo guardar el peso.', 'bad'); btn.disabled = false; }
  });
  card.append(el('div', { class: 'weight-form' }, date, w, btn));
  if (ctx.weights.length) {
    const rows = ctx.weights.slice(-90);
    const avg = Object.fromEntries(weeklyAverages(ctx.weights).map((a) => [a.week, a.avg]));
    const canvas = el('canvas', { role: 'img', 'aria-label': 'Gráfica de peso corporal con promedio semanal y meta' });
    card.append(el('div', { class: 'chart-wrap' }, canvas));
    const datasets = [{ label: `Peso (${unit})`, data: rows.map((r) => D(r.weight_kg)) }, { label: 'Promedio semanal', data: rows.map((r) => D(avg[weekStart(r.measured_on)])), pointRadius: 0, borderWidth: 3 }];
    if (goalKg) datasets.push({ label: `Meta (${fmtNum(D(goalKg), 1)})`, data: rows.map(() => D(goalKg)), pointRadius: 0, borderDash: [6, 4], borderWidth: 2 });
    requestAnimationFrame(() => drawChart(canvas, { type: 'line', labels: rows.map((r) => short(r.measured_on)), datasets, yTitle: unit, zero: false }));
  }
  return card;
}

// Alimentación: periodo elegible, promedios contra tu meta y una gráfica por macro (días sin registro quedan vacíos).
const PERIODS = [7, 14, 30, 90];
const NUT_KEY = 'gt-nut-period';
const MACROS = [['kcal', 'Calorías', 'kcal'], ['p', 'Proteína', 'g'], ['c', 'Carbohidratos', 'g'], ['f', 'Grasas', 'g']];
function nutritionCard(ctx) {
  const t = targetsOf(ctx);
  if (!t) return null;
  let n = 14; try { const v = +localStorage.getItem(NUT_KEY); if (PERIODS.includes(v)) n = v; } catch { /* sin almacenamiento */ }
  const title = el('h2', { text: 'Alimentación' });
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Periodo' });
  const body = el('div', { 'data-testid': 'nutrition-body' });
  const card = el('section', { class: 'card', 'data-testid': 'nutrition-card' }, title, seg, body);
  const drawSeg = () => { clear(seg); PERIODS.forEach((p) => seg.append(el('button', { class: `seg-btn${p === n ? ' on' : ''}`, type: 'button', 'aria-pressed': String(p === n),
    on: { click: () => { n = p; try { localStorage.setItem(NUT_KEY, String(p)); } catch { /* sin almacenamiento */ } drawSeg(); draw(); } } }, `${p} días`))); };
  let seq = 0;
  async function draw() {
    const my = ++seq, from = addDays(today(), -n + 1);
    let logs = ctx.foodLogs || [];
    if (from < foodFrom()) { try { logs = await ctx.api.listFoodLogs(from); } catch { /* sin datos viejos: se usa lo cargado */ } }
    if (my !== seq) return;
    clear(body);
    const a = adherence(logs, t, today(), n);
    if (!a.loggedDays) { body.append(el('p', { class: 'muted', text: 'No registraste comidas en este periodo. Hazlo en Comida y aquí verás tus macros.' })); return; }
    const logged = a.days.filter((d) => d.logged);
    const avg = (k) => logged.reduce((s, d) => s + d.tot[k], 0) / logged.length;
    const stat = (v, l) => el('div', { class: 'stat' }, el('strong', { text: v }), l);
    body.append(el('div', { class: 'stat-row' }, stat(`${a.pct}%`, 'adherencia'), stat(`${a.okDays}/${a.loggedDays}`, 'días en meta'), stat(String(a.mealsLogged), 'comidas')),
      el('p', { class: 'muted small', text: 'Día en meta: calorías dentro de ±10 % y proteína ≥ 90 % de tu objetivo.' }),
      el('h3', { text: `Promedio por día (${logged.length} ${logged.length === 1 ? 'día' : 'días'} con registro)` }),
      el('div', { class: 'macro-avgs' }, MACROS.map(([k, name, u]) => { const v = avg(k), goal = t[k], pct = goal ? Math.round((v / goal) * 100) : null;
        return el('div', { class: 'macro-avg' }, el('span', { class: 'muted small', text: name }), el('strong', { text: `${fmtNum(Math.round(v))} ${u}` }),
          el('span', { class: `small ${pct === null ? 'muted' : pct < 85 ? 'low' : pct > 115 ? 'high' : 'ok'}`, text: goal ? `${pct} % de ${fmtNum(goal)} ${u}` : '' }),
          goal ? (() => { const fill = el('span'); fill.style.width = `${Math.min(100, pct)}%`; return el('span', { class: 'macro-bar', 'aria-hidden': 'true' }, fill); })() : null); }))); // CSSOM: permitido por la CSP
    for (const [k, name, u] of MACROS) {
      const canvas = el('canvas', { role: 'img', 'aria-label': `Gráfica de ${name} por día contra tu meta` });
      body.append(el('h3', { text: name }), el('div', { class: 'chart-wrap short' }, canvas));
      requestAnimationFrame(() => drawChart(canvas, { type: 'bar', labels: a.days.map((d) => short(d.date)), yTitle: u,
        datasets: [{ label: name, data: a.days.map((d) => (d.logged ? Math.round(d.tot[k]) : null)) }, { label: `Meta (${fmtNum(t[k])})`, type: 'line', data: a.days.map(() => t[k]), pointRadius: 0, borderDash: [6, 4] }] }));
    }
  }
  drawSeg(); draw();
  return card;
}

export async function render(ctx, root) {
  root.append(pageHead('Summary', 'Tu semana de un vistazo: qué músculos trabajaste, tu peso y qué mejorar.'));
  try { root.append(await achievementsCard(ctx)); } catch (e) { console.error('logros', e); } // medallas hasta arriba
  const unit = normUnit(ctx.profile?.unit), ws = weekStart(today());
  const weekW = effectiveWorkouts(ctx).filter((w) => w.performed_on >= ws);
  const avgs = weeklyAverages(ctx.weights), lastAvg = avgs.length ? avgs[avgs.length - 1].avg : ctx.weights[ctx.weights.length - 1]?.weight_kg;
  const kpi = (v, l) => el('div', { class: 'kpi' }, el('strong', { text: v }), el('span', { text: l }));
  root.append(el('div', { class: 'kpis', role: 'group', 'aria-label': 'Números clave' },
    kpi(String(new Set(weekW.map((w) => w.performed_on)).size), 'sesiones esta semana'),
    kpi(weekW.length ? `${fmtNum(toDisplay(totalVolume(weekW), unit))} ${unit}` : '—', 'volumen semana'),
    kpi(lastAvg ? `${fmtNum(toDisplay(lastAvg, unit, 0.1), 1)} ${unit}` : '—', 'peso promedio')));
  root.append(aiReviewButton(ctx));
  if (!ctx.workouts.length) root.append(emptyState('Aún no hay entrenamientos', 'Registra tu primera sesión en Track y aquí verás tu semana, tus gráficas y consejos.', el('a', { class: 'btn primary', href: '#/track' }, 'Ir a Track')));
  await body.render(ctx, root);
  root.append(weightCard(ctx));
  const nc = nutritionCard(ctx); if (nc) root.append(nc);
  const tips = generateTips({ status: weekStatus(ctx), workouts: effectiveWorkouts(ctx), exercises: ctx.data.exercises, plan: ctx.plan, today: today(),
    weights: ctx.weights, weightGoal: ctx.profile?.goal_weight_kg ? goalOf(ctx.profile, ctx.weights) : null,
    nutrition: targetsOf(ctx) ? { logs: ctx.foodLogs, targets: targetsOf(ctx) } : null });
  root.append(el('section', { class: 'card' }, el('h2', { text: 'Consejos' }),
    el('ul', { class: 'tips' }, tips.map((t) => el('li', { class: `tip tip-${t.kind}`, text: t.text })))));
  await charts.render(ctx, root);
}
