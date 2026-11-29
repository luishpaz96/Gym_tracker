// Indicador de sincronización en el encabezado + detalle con "Sincronizar ahora".
import { el, openModal, toast } from './ui.js';

const ago = (ms) => {
  if (!ms) return 'nunca';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return 'hace unos segundos';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  return new Date(ms).toLocaleString('es-MX', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
};
export function pillText(st, needsLogin) {
  if (needsLogin || st.state === 'auth') return 'Inicia sesión';
  if (st.state === 'syncing') return 'Sincronizando…';
  if (st.state === 'offline') return st.pending ? `Sin conexión · ${st.pending} pend.` : 'Sin conexión';
  if (st.state === 'error') return 'Error al sincronizar';
  if (st.pending) return `${st.pending} pendiente${st.pending === 1 ? '' : 's'}`;
  return 'Al día ✓';
}
export function createSyncIndicator(api) {
  const btn = el('button', { class: 'sync-pill', type: 'button', 'aria-label': 'Estado de sincronización' });
  const paint = (st = api.syncStatus()) => {
    btn.textContent = pillText(st, api.needsLogin);
    btn.className = `sync-pill ${st.state === 'ok' && !st.pending ? 'ok' : st.state === 'syncing' ? 'busy' : st.state === 'error' || st.state === 'auth' ? 'bad' : st.state === 'offline' ? 'off' : ''}`;
  };
  api.onSync(paint); paint();
  btn.addEventListener('click', () => {
    const st = api.syncStatus();
    const lines = [];
    if (api.needsLogin || st.state === 'auth') lines.push('Tu sesión venció. Tus datos siguen en el teléfono; inicia sesión de nuevo para sincronizarlos.');
    else if (st.state === 'offline' || !navigator.onLine) lines.push(`Sin conexión · cambios guardados en el teléfono (${st.pending} pendiente${st.pending === 1 ? '' : 's'}). Se subirán solos al reconectar.`);
    else if (st.pending) lines.push(`${st.pending} cambio(s) por subir.`);
    else lines.push('Todo está sincronizado.');
    if (st.state === 'error' && st.error) lines.push(`Último error: ${st.error}`);
    if (st.failed) lines.push(`${st.failed} cambio(s) no se pudieron subir (datos rechazados por el servidor).`);
    if (api.schemaStale) lines.push('Falta actualizar la base de datos: ejecuta supabase/schema.sql.');
    const body = el('div', {}, lines.map((t) => el('p', { text: t })), el('p', { class: 'muted small', text: `Última sincronización: ${ago(st.lastSync)}` }));
    const m = openModal('Sincronización', body);
    if (api.needsLogin || st.state === 'auth') body.append(el('button', { class: 'btn primary block', type: 'button', on: { click: async () => { await api.signOut({ keepData: true }); location.reload(); } } }, 'Iniciar sesión'));
    const go = el('button', { class: 'btn block', type: 'button', on: { click: async () => { go.disabled = true; const n = await api.flush(); toast(n ? `Se subieron ${n} cambio(s)` : 'Revisado'); m.close(); } } }, 'Sincronizar ahora');
    body.append(go);
  });
  return btn;
}
