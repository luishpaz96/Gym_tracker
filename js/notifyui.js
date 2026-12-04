// Campanita del encabezado: contador de avisos sin leer y lista en una hoja.
import { el, icon, clear, openSheet } from './ui.js';
import { buildNotifications, readSet, markRead, hiddenSet, hideNotifications } from './notify.js';
import { targetsOf, today } from './stats.js';

const nowOf = () => { const d = new Date(); return { date: today(), minutes: d.getHours() * 60 + d.getMinutes() }; };
// Íconos de línea de la app (sin emoji).
const ICON_OF = { gym: 'track', train: 'track', meal: 'comida', mealtime: 'comida', macros: 'progreso', ok: 'check', weigh: 'cuerpo', plan: 'track', idle: 'timer' };

export function createBell(ctx) {
  const uid = ctx.api.user?.id || ctx.api.mode || 'anon';
  const badge = el('span', { class: 'bell-badge hidden', 'aria-hidden': 'true' });
  const btn = el('button', { class: 'icon-btn bell', type: 'button', 'aria-label': 'Notificaciones', on: { click: () => open() } }, icon('campana'), badge);
  const list = () => {
    let targets = null; try { targets = targetsOf(ctx); } catch { /* sin perfil */ }
    const hidden = hiddenSet(uid);
    return buildNotifications({ now: nowOf(), plan: ctx.plan, profile: ctx.profile, foodLogs: ctx.foodLogs || [], workouts: ctx.workouts || [], weights: ctx.weights || [], targets, exercises: ctx.data?.exercises || null }).filter((x) => !hidden.has(x.id));
  };
  const refresh = () => {
    let n = 0; try { const read = readSet(uid); n = list().filter((x) => !read.has(x.id)).length; } catch { n = 0; }
    badge.textContent = n > 9 ? '9+' : String(n);
    badge.classList.toggle('hidden', n === 0);
    btn.setAttribute('aria-label', n ? `Notificaciones: ${n} sin leer` : 'Notificaciones');
  };
  function open() {
    let items = list(); const read = readSet(uid);
    const sh = openSheet('Notificaciones', { onClose: refresh });
    const hide = (ids) => { hideNotifications(uid, ids, 14, today()); const h = new Set(ids); items = items.filter((x) => !h.has(x.id)); draw(); refresh(); };
    const draw = () => {
      clear(sh.body);
      if (!items.length) { sh.body.append(el('div', { class: 'empty' }, el('strong', { text: 'Todo al día' }), el('p', { class: 'muted', text: 'Aquí te avisaremos qué toca entrenar, qué comida falta registrar, cuánto te falta de tu meta y cuándo pesarte.' }))); return; }
      const unread = items.filter((x) => !read.has(x.id)), readItems = items.filter((x) => read.has(x.id));
      sh.body.append(el('div', { class: 'row end gap wrap' },
        unread.length ? el('button', { class: 'btn small', type: 'button', on: { click: () => { markRead(uid, items.map((x) => x.id), 14, today()); items.forEach((x) => read.add(x.id)); draw(); refresh(); } } }, 'Marcar todo como leído') : null,
        readItems.length ? el('button', { class: 'btn small', type: 'button', on: { click: () => hide(readItems.map((x) => x.id)) } }, `Eliminar leídas (${readItems.length})`) : null));
      for (const x of items) {
        const isNew = !read.has(x.id);
        sh.body.append(el('div', { class: `notif ${isNew ? 'new' : ''}` },
          el('a', { class: 'notif-link', href: x.href, on: { click: () => { markRead(uid, [x.id], 14, today()); sh.close(); } } },
            el('span', { class: `notif-ico k-${x.kind}`, 'aria-hidden': 'true' }, icon(ICON_OF[x.kind] || 'campana')),
            el('span', { class: 'notif-txt' }, el('strong', { text: x.title }), el('span', { class: 'muted small', text: x.text })),
            el('span', { class: 'muted small notif-at', text: x.at })),
          isNew ? null : el('button', { class: 'icon-btn notif-del', type: 'button', 'aria-label': `Eliminar aviso: ${x.title}`, on: { click: () => hide([x.id]) } }, icon('borrar'))));
      }
      sh.body.append(el('p', { class: 'muted small', text: 'Puedes eliminar los avisos que ya leíste. Los avisos aparecen al abrir la app; para recibirlos con la app cerrada activa las notificaciones en Cuenta.' }));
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
