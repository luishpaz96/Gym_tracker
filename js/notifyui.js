// Campanita del encabezado: contador de avisos sin leer y lista en una hoja.
import { el, icon, clear, openSheet } from './ui.js';
import { buildNotifications, readSet, markRead } from './notify.js';
import { targetsOf, today } from './stats.js';

const nowOf = () => { const d = new Date(); return { date: today(), minutes: d.getHours() * 60 + d.getMinutes() }; };
const ICON_OF = { gym: '💪', train: '🏋️', meal: '🍽️', mealtime: '🥣', macros: '📊', ok: '✅', weigh: '⚖️', plan: '📅', idle: '⏰' };

export function createBell(ctx) {
  const uid = ctx.api.user?.id || ctx.api.mode || 'anon';
  const badge = el('span', { class: 'bell-badge hidden', 'aria-hidden': 'true' });
  const btn = el('button', { class: 'icon-btn bell', type: 'button', 'aria-label': 'Notificaciones', on: { click: () => open() } }, icon('campana'), badge);
  const list = () => {
    let targets = null; try { targets = targetsOf(ctx); } catch { /* sin perfil */ }
    return buildNotifications({ now: nowOf(), plan: ctx.plan, profile: ctx.profile, foodLogs: ctx.foodLogs || [], workouts: ctx.workouts || [], weights: ctx.weights || [], targets });
  };
  const refresh = () => {
    let n = 0; try { const read = readSet(uid); n = list().filter((x) => !read.has(x.id)).length; } catch { n = 0; }
    badge.textContent = n > 9 ? '9+' : String(n);
    badge.classList.toggle('hidden', n === 0);
    btn.setAttribute('aria-label', n ? `Notificaciones: ${n} sin leer` : 'Notificaciones');
  };
  function open() {
    const items = list(), read = readSet(uid);
    const sh = openSheet('Notificaciones', { onClose: refresh });
    const draw = () => {
      clear(sh.body);
      if (!items.length) { sh.body.append(el('div', { class: 'empty' }, el('strong', { text: 'Todo al día' }), el('p', { class: 'muted', text: 'Aquí te avisaremos qué toca entrenar, qué comida falta registrar, cuánto te falta de tu meta y cuándo pesarte.' }))); return; }
      const unread = items.filter((x) => !read.has(x.id));
      if (unread.length) sh.body.append(el('div', { class: 'row end' }, el('button', { class: 'btn small', type: 'button', on: { click: () => { markRead(uid, items.map((x) => x.id), 14, today()); items.forEach((x) => read.add(x.id)); draw(); refresh(); } } }, 'Marcar todo como leído')));
      for (const x of items) {
        const isNew = !read.has(x.id);
        sh.body.append(el('a', { class: `notif ${isNew ? 'new' : ''}`, href: x.href, on: { click: () => { markRead(uid, [x.id], 14, today()); sh.close(); } } },
          el('span', { class: 'notif-ico', 'aria-hidden': 'true', text: ICON_OF[x.kind] || '🔔' }),
          el('span', { class: 'notif-txt' }, el('strong', { text: x.title }), el('span', { class: 'muted small', text: x.text })),
          el('span', { class: 'muted small notif-at', text: x.at })));
      }
      sh.body.append(el('p', { class: 'muted small', text: 'Los avisos aparecen al abrir la app. Para recibirlos con la app cerrada hace falta activar notificaciones push.' }));
    };
    draw();
  }
  refresh();
  const timer = setInterval(() => { if (!document.body.contains(btn)) { clearInterval(timer); return; } refresh(); }, 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('hashchange', () => setTimeout(refresh, 300));
  btn.refresh = refresh;
  return btn;
}
