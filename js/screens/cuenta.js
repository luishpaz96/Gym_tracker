import { pushControls } from '../pushui.js';
import { el, toast, confirmWord, confirmDialog , pageHead } from '../ui.js';
import { renderProfileForm } from './onboarding.js';
import * as CFG from '../config.js';
import { regenerate, usePreset, PRESET_NAME, goalOf } from '../planctl.js';
import { GOAL_LABEL, goalNotes } from '../plan-generator.js';
import { allFrameUrls, estimateMB, cachedCount, downloadFrames, clearFrames, storageInfo, requestPersist, fmtBytes, hasCaches } from '../offline.js';

function download(name, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function render(ctx, root) {
  const { api } = ctx;
  root.append(pageHead('Cuenta', 'Tu perfil, unidades, tema y datos.'));
  if (api.mode === 'demo') root.append(el('p', { class: 'banner warn', text: 'MODO DEMO: los datos son de muestra y viven solo en este navegador. No se conecta a Supabase.' }));
  root.append(el('section', { class: 'card' }, el('h2', { text: 'Sesión' }), el('p', {}, el('strong', { text: 'Correo: ' }), api.user?.email || api.user?.phone || '—')));
  const don = donateCard(); if (don) root.append(don);

  // Preferencias
  const unitBtns = ['kg', 'lb'].map((u) => el('button', { class: `seg-btn${ctx.profile.unit === u ? ' on' : ''}`, type: 'button', 'aria-pressed': String(ctx.profile.unit === u), on: { click: async () => {
    ctx.profile = { ...ctx.profile, unit: u };
    try { await api.saveProfile(ctx.profile); } catch { toast('No se pudo guardar la preferencia', 'bad'); }
    unitBtns.forEach((b, i) => { const on = ['kg', 'lb'][i] === u; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  } } }, u));
  const themeBtn = el('button', { class: 'btn', type: 'button', on: { click: () => { ctx.toggleTheme(); themeBtn.textContent = `Tema: ${ctx.theme() === 'dark' ? 'oscuro' : 'claro'} (cambiar)`; } } }, `Tema: ${ctx.theme() === 'dark' ? 'oscuro' : 'claro'} (cambiar)`);
  root.append(el('section', { class: 'card' }, el('h2', { text: 'Preferencias' }), el('p', { class: 'muted small', text: 'Unidad de peso (los datos se guardan siempre en kg)' }), el('div', { class: 'seg' }, unitBtns), themeBtn));
  // Notificaciones: hora de entrenamiento (para el aviso "es hora de ir al gym")
  const tt = el('input', { class: 'input', type: 'time', value: ctx.profile.train_time || '', 'aria-label': 'Hora a la que entrenas' });
  const ttSave = el('button', { class: 'btn', type: 'button', on: { click: async () => {
    const v = /^\d{2}:\d{2}$/.test(tt.value) ? tt.value : null;
    ctx.profile = { ...ctx.profile, train_time: v };
    try { await api.saveProfile(ctx.profile); ctx.bell?.refresh?.(); toast(v ? `Te avisaremos a las ${v} los días que toca entrenar` : 'Aviso de gym desactivado'); } catch { toast('No se pudo guardar', 'bad'); }
  } } }, 'Guardar');
  root.append(el('section', { class: 'card', id: 'notificaciones' }, el('h2', { text: 'Notificaciones' }),
    el('p', { class: 'muted small', text: 'La campanita de arriba te avisa qué toca entrenar, qué comida falta registrar (30 min después de su hora), cuánto te falta de calorías y proteína, y cuándo pesarte. Los horarios de comida se cambian en Comida → Plan.' }),
    el('label', { class: 'field' }, el('span', { text: 'Hora a la que entrenas (aviso "es hora de ir al gym")' }), el('div', { class: 'row gap' }, tt, ttSave)),
    el('h3', { class: 'sub', text: 'Avisos con la app cerrada (push)' }), pushControls(ctx)));

  // Perfil y plan
  const prof = el('section', { class: 'card' }, el('h2', { text: 'Mi perfil' }));
  renderProfileForm(ctx, prof, { mode: 'edit', onDone: () => location.reload() });
  root.append(prof);
  const goal = goalOf(ctx.profile, ctx.weights);
  const planName = ctx.planSource === 'preset' ? PRESET_NAME : `Plan personalizado · ${ctx.plan?.meta?.days || ctx.profile.days_per_week} días`;
  const planCard = el('section', { class: 'card' }, el('h2', { text: 'Plan de entrenamiento' }),
    el('p', {}, el('strong', { text: 'Activo: ' }), planName), el('p', { class: 'muted small', text: `Meta: ${GOAL_LABEL[goal]}` }),
    el('ul', { class: 'tips' }, goalNotes(goal).map((t) => el('li', { text: t }))),
    el('button', { class: 'btn block', type: 'button', on: { click: async () => {
      if (!(await confirmDialog('Regenerar plan', 'Se creará un plan nuevo con tu perfil actual y reemplazará el activo.', 'Regenerar'))) return;
      try { await regenerate(ctx); toast('Plan regenerado'); location.reload(); } catch { toast('No se pudo guardar el plan', 'bad'); }
    } } }, 'Regenerar mi plan'),
    el('button', { class: 'btn block', type: 'button', on: { click: async () => {
      if (!(await confirmDialog('Usar plan preset', `Se usará "${PRESET_NAME}" en lugar de tu plan generado.`, 'Usar preset'))) return;
      try { await usePreset(ctx); toast('Plan preset activo'); location.reload(); } catch { toast('No se pudo guardar el plan', 'bad'); }
    } } }, `Usar "${PRESET_NAME}"`));
  root.append(planCard);

  // Uso sin internet
  root.append(await offlineCard(ctx), await ocrCard());

  // Datos
  root.append(el('section', { class: 'card' }, el('h2', { text: 'Mis datos' }),
    el('button', { class: 'btn block', type: 'button', on: { click: async () => { try { download('gym-tracker-datos.json', await api.exportAll()); } catch { toast('No se pudo exportar', 'bad'); } } } }, 'Exportar mis datos (JSON)')));

  if (api.mode === 'demo') {
    root.append(el('section', { class: 'card' }, el('button', { class: 'btn block', type: 'button', on: { click: () => { api.resetDemo(); location.hash = '#/track'; location.reload(); } } }, 'Reiniciar datos de la demo'),
      el('a', { class: 'btn block', href: location.pathname }, 'Salir de la demo')));
    return;
  }
  root.append(el('section', { class: 'card' },
    el('button', { class: 'btn block', type: 'button', on: { click: async () => {
      if (api.pendingCount() > 0) { try { await api.flush(); } catch { /* sin red */ } }
      const n = api.pendingCount();
      if (n > 0 && !(await confirmDialog('Cambios sin sincronizar', `Hay ${n} cambio(s) guardados solo en este teléfono. Si cierras sesión ahora se perderán.`, 'Cerrar sesión igual', true))) return;
      await api.signOut({ force: true }); location.hash = '#/track';
    } } }, 'Cerrar sesión'),
    el('h2', { class: 'danger-t', text: 'Zona de peligro' }),
    el('p', { class: 'muted small', text: 'Borra tu cuenta y todos tus entrenamientos de forma permanente. No se puede deshacer.' }),
    el('button', { class: 'btn danger block', type: 'button', on: { click: async () => {
      if (!(await confirmWord('Borrar cuenta', 'Se eliminarán tu cuenta y todos tus datos de forma permanente.', 'BORRAR', 'Borrar todo'))) return;
      try { await api.deleteAccount(); toast('Cuenta eliminada'); location.hash = '#/track'; } catch { toast('No se pudo borrar la cuenta', 'bad'); }
    } } }, 'Borrar mi cuenta y datos')));
}

async function offlineCard(ctx) {
  const urls = allFrameUrls(ctx.data.exercises);
  const info = el('p', { class: 'muted small' }), prog = el('p', { class: 'muted small', 'aria-live': 'polite' });
  const dl = el('button', { class: 'btn block', type: 'button' }, `Descargar animaciones de ejercicios (~${estimateMB(urls.length)} MB)`);
  const del = el('button', { class: 'btn danger-o block', type: 'button' }, 'Borrar animaciones descargadas');
  const persist = el('button', { class: 'btn block', type: 'button' }, 'Proteger los datos del teléfono');
  let ctl = null;
  async function paint() {
    const [n, st] = await Promise.all([hasCaches() ? cachedCount(urls) : 0, storageInfo()]);
    info.textContent = `Animaciones guardadas: ${n} de ${urls.length}. Almacenamiento usado: ${fmtBytes(st.usage)} de ${fmtBytes(st.quota)}.${st.persisted ? ' Protegido contra borrado automático.' : ''}`;
    del.classList.toggle('hidden', !n); persist.classList.toggle('hidden', st.persisted !== false);
    dl.textContent = ctl ? 'Cancelar descarga' : n >= urls.length ? 'Animaciones descargadas ✓' : `Descargar animaciones de ejercicios (~${estimateMB(urls.length - n)} MB)`;
    dl.disabled = !ctl && n >= urls.length;
  }
  dl.addEventListener('click', async () => {
    if (!hasCaches()) return toast('Este navegador no permite guardar archivos sin conexión', 'bad');
    if (ctl) { ctl.abort(); return; }
    ctl = new AbortController(); requestPersist(); paint();
    const r = await downloadFrames(urls, { signal: ctl.signal, onProgress: (d, t) => { prog.textContent = `Descargando… ${d} de ${t}`; } });
    ctl = null; prog.textContent = '';
    toast(r.aborted ? 'Descarga cancelada' : r.failed ? `Listo, pero ${r.failed} no se pudieron descargar` : 'Animaciones listas para usar sin internet', r.failed ? 'bad' : 'info');
    paint();
  });
  del.addEventListener('click', async () => { if (await confirmDialog('Borrar animaciones', 'Se liberará el espacio; podrás volver a descargarlas.', 'Borrar', true)) { await clearFrames(); paint(); } });
  persist.addEventListener('click', async () => { toast((await requestPersist()) ? 'Datos protegidos' : 'El sistema no lo permitió', 'info'); paint(); });
  const card = el('section', { class: 'card' }, el('h2', { text: 'Uso sin internet' }),
    el('p', { class: 'muted small', text: 'La app, tus ejercicios, comidas y recetas funcionan sin conexión. Lo que registres se guarda en el teléfono y se sincroniza al reconectar.' }), info, dl, prog, del, persist);
  paint();
  return card;
}

// Lector de etiquetas (OCR) para usar sin internet: se descarga una vez (~9 MB) a su propia caché.
async function ocrCard() {
  const { ocrReady, downloadOcr, clearOcr, OCR_TOTAL_MB } = await import('../scan/ocr.js');
  const info = el('p', { class: 'muted small', 'aria-live': 'polite' }), prog = el('progress', { max: '1', value: '0', class: 'hidden', 'aria-label': 'Descarga del lector de etiquetas' });
  const dl = el('button', { class: 'btn block', type: 'button' }, `Descargar el lector de etiquetas (~${OCR_TOTAL_MB} MB)`);
  const del = el('button', { class: 'btn danger-o block', type: 'button' }, 'Borrar el lector de etiquetas');
  async function paint() { const ok = await ocrReady().catch(() => false); info.textContent = ok ? 'Lector de etiquetas instalado: funciona sin internet.' : 'Sin instalar: se descarga la primera vez que escaneas una etiqueta.'; dl.classList.toggle('hidden', ok); del.classList.toggle('hidden', !ok); }
  dl.addEventListener('click', async () => { dl.disabled = true; prog.classList.remove('hidden'); try { await downloadOcr({ onProgress: (p) => { prog.value = p; } }); toast('Lector de etiquetas listo'); } catch { toast('No se pudo descargar. Revisa tu conexión.', 'bad'); } dl.disabled = false; prog.classList.add('hidden'); paint(); });
  del.addEventListener('click', async () => { await clearOcr(); toast('Lector borrado'); paint(); });
  await paint();
  return el('section', { class: 'card' }, el('h2', { text: 'Escáner de etiquetas' }), info, dl, prog, del);
}

// Botón de donaciones: solo aparece si config.js trae un enlace https válido.
export function donateCard(url = CFG.DONATE_URL) {
  let u; try { u = new URL(url || ''); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  return el('section', { class: 'card' }, el('h2', { text: 'Apoya Gym Tracker' }),
    el('p', { class: 'muted small', text: 'La app es gratis y sin anuncios. Si te sirve, puedes invitarme un café para ayudar a mantenerla.' }),
    el('a', { class: 'btn primary block', href: u.href, target: '_blank', rel: 'noopener noreferrer' }, 'Donar'));
}
