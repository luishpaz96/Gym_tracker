// Arranque, enrutador y shell de la app.
import * as config from './config.js';
import { loadData, loadFoods } from './data.js';
import { createRemoteApi, createDemoApi } from './api.js';
import { makeSeed } from './demo.js';
import { renderAuth } from './auth.js';
import { el, clear, icon, toast, $ } from './ui.js';
import { foodFrom } from './stats.js';
import { profileComplete } from './profile.js';
import { ensurePlan } from './planctl.js';
import { renderOnboarding } from './screens/onboarding.js';
import { renderIntro, introSeen } from './screens/intro.js';
import { createSyncIndicator } from './syncui.js';
import { createBell } from './notifyui.js';
import { installViewportFix } from './viewport.js';
import { setTechniqueExtra, setTechniqueTop } from './technique.js';
import { workoutAdder } from './workoutadder.js';
import { setHomeEquipment } from './where.js';
import { applyCustomExercises } from './customex.js';
import { noGymButton } from './unavailable.js';

const demo = new URLSearchParams(location.search).get('demo') === '1';
const viewEl = () => $('#view');

// ---- Tema (oscuro por defecto) ----
const themeKey = 'gt_theme';
const getTheme = () => { try { return localStorage.getItem(themeKey) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };
const applyTheme = (t) => { document.documentElement.dataset.theme = t; };
applyTheme(getTheme());

const ROUTES = {
  track: () => import('./screens/track.js'),
  comida: () => import('./screens/comida.js'),
  recetas: () => import('./screens/recetas.js'),
  summary: () => import('./screens/summary.js'),
  biblioteca: () => import('./screens/biblioteca.js'),
  cuenta: () => import('./screens/cuenta.js'),
};
const ALIAS = { alimentacion: 'comida', 'alimentación': 'comida', hoy: 'track', registrar: 'track', progreso: 'summary', cuerpo: 'summary' };
const NAV = [['track', 'Track'], ['comida', 'Comida'], ['recetas', 'Recetas'], ['summary', 'Summary'], ['biblioteca', 'Biblioteca']];

function message(title, text, extra) {
  const root = viewEl(); clear(root);
  root.append(el('div', { class: 'card center-card' }, el('h1', { text: title }), el('p', { text }), extra));
}

function shell(ctx) {
  $('#app-header').classList.remove('hidden');
  $('#nav').classList.remove('hidden');
  const nav = $('#nav'); clear(nav);
  NAV.forEach(([id, label]) => nav.append(el('a', { class: 'nav-item', href: `#/${id}`, dataset: { route: id } }, icon(id), el('span', { text: label }))));
  const head = $('#app-header'); clear(head);
  head.append(...[el('span', { class: 'brand-sm', text: 'Gym Tracker' }), ctx.api.mode === 'demo' ? el('span', { class: 'demo-badge', text: 'MODO DEMO · datos de muestra' }) : null,
    ctx.api.startSync ? createSyncIndicator(ctx.api) : null,
    (ctx.bell = createBell(ctx)),
    el('a', { class: 'icon-btn', href: '#/cuenta', 'aria-label': 'Cuenta y ajustes' }, icon('cuenta'))].filter(Boolean));
}

async function route(ctx) {
  const id = (location.hash.replace(/^#\/?/, '') || 'hoy').split('/')[0];
  const name = ROUTES[id] ? id : (ALIAS[id] || 'track');
  document.querySelectorAll('.nav-item').forEach((a) => { const on = a.dataset.route === name; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const root = clear(viewEl());
  setHomeEquipment(ctx.profile?.home_equipment); // "En casa" con el equipo de tu home gym
  applyCustomExercises(ctx); // tus ejercicios propios, reconocidos en historial, mapa y logros
  try {
    const mod = await ROUTES[name]();
    await mod.render(ctx, root);
  } catch (e) {
    console.error(e);
    const detail = String((e && (e.message || e.details || e.hint || e.code)) || e).slice(0, 300);
    clear(root).append(el('p', { class: 'banner bad', text: 'Ocurrió un error al mostrar esta pantalla.' }),
      el('p', { class: 'muted small', text: `Detalle: ${detail}` }));
  }
  if (ctx.api.schemaStale) root.prepend(el('p', { class: 'banner warn', role: 'status', text: 'Falta actualizar la base de datos: ejecuta supabase/schema.sql en Supabase (SQL Editor). Mientras tanto algunas funciones pueden no guardarse.' }));
  window.scrollTo(0, 0);
  root.focus({ preventScroll: true });
}

async function startApp(api, data) {
  const ctx = { api, data, workouts: [], weights: [], foodLogs: [], plan: null, planSource: null, profile: { unit: 'kg' },
    theme: getTheme,
    toggleTheme() { const t = getTheme() === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(themeKey, t); } catch { /* sin almacenamiento */ } applyTheme(t); },
    async refresh() { ctx.workouts = await api.listWorkouts(); },
    async refreshFood() { ctx.foodLogs = await api.listFoodLogs(foodFrom()); ctx.bell?.refresh?.(); } };
  try { ctx.profile = { unit: 'kg', ...(await api.getProfile()) }; } catch { /* se queda en kg */ }
  applyCustomExercises(ctx);
  try { ctx.weights = await api.listBodyWeights(); } catch { /* sin conexión */ }
  if (!profileComplete(ctx.profile)) {
    $('#app-header').classList.add('hidden'); $('#nav').classList.add('hidden');
    await new Promise((done) => renderOnboarding(ctx, clear(viewEl()), done));
    if (!introSeen(api.user?.id)) await new Promise((done) => renderIntro(clear(viewEl()), api.user?.id, done));
  }
  try { await ensurePlan(ctx); } catch (e) { console.warn(e?.message); }
  try { await ctx.refreshFood(); } catch (e) { console.warn(e?.message); }
  try { await ctx.refresh(); } catch (e) { console.warn(e?.message); toast('No se pudieron cargar tus entrenamientos', 'bad'); }
  shell(ctx);
  // Ficha del ejercicio: "No está en mi gym". Al cambiarlo se vuelve a dibujar la pantalla (recomendaciones al día).
  // En un ejercicio propio: Editar (en lugar de "No está en mi gym").
  setTechniqueExtra((ex, m) => (ex.custom ? el('button', { class: 'btn block', type: 'button', 'data-testid': 'cx-edit', on: { click: async () => { m.close(); const { openCustomExerciseForm } = await import('./screens/customex_ui.js'); const redraw = () => { if (/^#\/biblioteca/.test(location.hash)) route(ctx); }; openCustomExerciseForm(ctx, { existing: ex, onSaved: redraw, onDeleted: redraw }); } } }, 'Editar ejercicio') : noGymButton(ctx, ex, () => m.close())));
  // En Track: agregar el ejercicio a la sesión desde su ficha, sin cerrarla primero.
  setTechniqueTop((ex, m) => {
    const a = workoutAdder(); if (!a) return null;
    if (a.has(ex.id)) return el('button', { class: 'btn block tech-added', type: 'button', 'data-testid': 'tech-added', on: { click: () => { m.close(); a.show(ex.id); } } }, icon('check'), 'Ya está en tu entrenamiento · Ver');
    return el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'tech-add', on: { click: () => { m.close(); a.add(ex.id); } } }, icon('mas'), 'Agregar a mi entrenamiento');
  });
  window.addEventListener('gt:unavailable', () => { if (/^#\/(track|biblioteca)?$/.test(location.hash || '#/')) route(ctx); });
  window.addEventListener('gt:workouts', () => { if (/^#\/summary/.test(location.hash)) route(ctx); }); // p. ej. al cambiar la fecha de una sesión
  if (api.startSync) { // sincronización en segundo plano (no bloquea la interfaz)
    api.onDataChange(async () => {
      try { ctx.profile = { unit: 'kg', ...(await api.getProfile()) }; applyCustomExercises(ctx); ctx.weights = await api.listBodyWeights(); await ctx.refresh(); await ctx.refreshFood(); const r = await api.getPlan(); if (r?.plan) { ctx.plan = r.plan; ctx.planSource = r.source; } } catch { /* se verá en la próxima visita */ }
      ctx.bell?.refresh?.();
      toast('Datos actualizados desde la nube');
    });
    api.startSync();
  }
  window.addEventListener('hashchange', () => route(ctx));
  await route(ctx);
}

async function boot() {
  let data;
  try { data = await loadData(); } catch (e) { return message('No se pudieron cargar los datos', 'Revisa tu conexión e intenta de nuevo.'); }

  if (demo) {
    data.foods = (await loadFoods()).foods;
    const api = createDemoApi(() => makeSeed(data));
    await api.init();
    return startApp(api, data);
  }
  if (!config.isConfigured()) {
    $('#app-header').classList.add('hidden'); $('#nav').classList.add('hidden');
    return message('Configuración pendiente', 'Falta conectar Supabase. Pega SUPABASE_URL y SUPABASE_ANON_KEY en js/config.js (pasos en supabase/README.md).',
      el('p', {}, el('a', { class: 'btn', href: '?demo=1' }, 'Probar el modo demo')));
  }
  let api;
  try { api = createRemoteApi(); await api.init(); } catch (e) { return message('Sin conexión con el servicio', e.message || 'No se pudo iniciar.'); }
  let started = false;
  const show = async (recovery = false) => {
    $('#app-header').classList.add('hidden'); $('#nav').classList.add('hidden');
    const root = clear(viewEl()); renderAuth(root, api, { recovery, notice: recovery ? null : api.linkNotice });
  };
  api.onAuthChange(async (event, user) => {
    if (event === 'PASSWORD_RECOVERY') return show(true);
    if (event === 'SIGNED_OUT') { location.hash = ''; location.reload(); return; }
    if (event === 'SIGNED_IN' && user && !started) { started = true; location.reload(); }
  });
  if (api.recovery && api.user) return show(true);
  if (api.user) { started = true; return startApp(api, data); }
  show();
}

installViewportFix();
boot();
// Service worker: la app abre sin red; una versión nueva espera a que la persona toque "Recargar"
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  let wantReload = false;
  const offerUpdate = (worker) => {
    if (document.getElementById('update-bar')) return;
    document.body.append(el('div', { id: 'update-bar', class: 'update-bar', role: 'status' }, el('span', { text: 'Hay una actualización' }),
      el('button', { class: 'btn small primary', type: 'button', on: { click: () => { wantReload = true; worker.postMessage('SKIP_WAITING'); } } }, 'Recargar')));
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload) location.reload(); });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(w); });
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => { /* sin SW: la app sigue funcionando con red */ });
}
