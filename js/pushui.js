// Tarjeta "Notificaciones push" de Cuenta: activar (pide permiso solo al tocar), probar y desactivar.
import { el, clear, toast } from './ui.js';
import { pushState, enablePush, disablePush, sendTest, PUSH_MESSAGES } from './push.js';

export function pushControls(ctx, env) {
  const host = el('div', { class: 'push-controls', 'data-testid': 'push-controls' });
  const msg = el('p', { class: 'muted small', role: 'status', 'aria-live': 'polite', 'data-testid': 'push-status' });
  const act = el('div', { class: 'row gap' });
  async function paint(extra) {
    const st = await pushState(ctx, env);
    // Solo se muestra texto cuando hay algo que resolver (sin permiso, falta instalar la app, sin red…).
    const m = extra || (st === 'active' || st === 'inactive' ? '' : PUSH_MESSAGES[st]);
    msg.textContent = m || ''; msg.hidden = !m; clear(act);
    if (st === 'inactive') act.append(el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'push-enable', on: { click: onEnable } }, 'Activar notificaciones'));
    if (st === 'active') act.append(el('button', { class: 'btn danger-o block', type: 'button', 'data-testid': 'push-disable', on: { click: onDisable } }, 'Desactivar notificaciones'));
    host.dataset.state = st;
  }
  async function onEnable() { const r = await enablePush(ctx, env); if (r.ok) toast('Notificaciones activadas'); await paint(r.ok ? null : PUSH_MESSAGES[r.reason === 'inactive' ? 'inactive_fn' : r.reason] || PUSH_MESSAGES.failed); }
  async function onTest() { const r = await sendTest(ctx, env); toast(r.ok ? 'Enviada: debería llegar en unos segundos' : PUSH_MESSAGES[r.reason] || PUSH_MESSAGES.failed, r.ok ? 'info' : 'bad'); }
  async function onDisable() { await disablePush(ctx, env); toast('Notificaciones desactivadas'); await paint(); }
  host.append(msg, act); paint();
  return host;
}
