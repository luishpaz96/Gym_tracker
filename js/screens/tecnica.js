// Evaluar técnica con IA (desde un ejercicio en Track): 1 a 3 videos de distintos ángulos -> cuadros -> IA -> correcciones.
// El video nunca sale del teléfono: solo se envían cuadros JPEG (sin audio). Todo lo que devuelve la IA se pinta con textContent.
import { el, clear, icon, openSheet, openModal, fmtDate } from '../ui.js';
import { aiButton } from '../aiquota.js';
import { POWERED, errText } from './coach.js';
import * as VF from '../videoframes.js';
import { ANGLES, angleName, recommendedAngles, RECORD_TIPS, buildTechContext, techHistory, saveTechResult, prevForContext, callTechnique } from '../techeval.js';
import { currentBodyweight } from '../bodyweight.js';
import { today } from '../stats.js';

const T = (s, n = 280) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n);
const put = (n, ...c) => n.append(...c.flat(Infinity).filter((x) => x != null && x !== false));
const secs = (t) => `${(Math.round(t * 10) / 10).toFixed(1)} s`;
export const VERDICT_TXT = { excelente: 'Técnica excelente', buena: 'Buena técnica', mejorable: 'Técnica mejorable', riesgo: 'Cuidado: riesgo de lesión' };
const SEV_TXT = { alta: 'Importante', media: 'A mejorar', baja: 'Detalle' };
const LOAD_TXT = { bajar: 'Baja el peso', mantener: 'Mantén el peso', subir: 'Puedes subir el peso' };
const PHASE_TXT = { inicio: 'al inicio', bajada: 'en la bajada', abajo: 'abajo', subida: 'en la subida', arriba: 'arriba', toda: 'en todo el movimiento' };
const CONF_TXT = { alta: 'Confianza alta', media: 'Confianza media', baja: 'Confianza baja' };
const VIEW_TXT = { buena: 'buena toma', regular: 'toma regular', mala: 'toma difícil de ver' };

/** Botón para la tarjeta del ejercicio en Track. getEx() devuelve el ejercicio del borrador (series capturadas). */
export function techEvalButton(ctx, def, getEx, date) {
  return aiButton(ctx, { label: 'Evaluar técnica', testid: 'tech-eval', cls: 'tech-eval-btn', onClick: () => openTechEval(ctx, { def, ex: getEx(), date }) });
}

export function openTechEval(ctx, { def, ex = null, date = today() }) {
  const uid = ctx.api.user?.id || null;
  const rec = recommendedAngles(def);
  const clips = []; // { url, duration, start, end, angle, video }
  let busy = false, closed = false, last = null; // last = { result, videos, at }
  const sh = openSheet(`Técnica: ${def.name}`, { onClose: () => { closed = true; clips.forEach((c) => URL.revokeObjectURL(c.url)); } });
  sh.root.classList.add('tech-sheet');
  const body = el('div', { class: 'tech-body' }); sh.body.append(body);
  const note = el('textarea', { class: 'input', rows: 2, maxlength: 160, 'data-testid': 'tech-note', 'aria-label': 'Algo que quieras que revise' });

  const nextAngle = () => {
    const used = new Set(clips.map((c) => c.angle));
    return rec.angles.find((a) => !used.has(a)) || ANGLES.map((a) => a[0]).find((a) => !used.has(a)) || 'otro';
  };

  async function addFiles(files) {
    const list = [...(files || [])].slice(0, VF.MAX_VIDEOS - clips.length);
    let msg = '';
    for (const f of list) {
      const video = el('video', { class: 'tech-video', controls: true, muted: true, playsinline: true, preload: 'auto', 'aria-label': 'Vista previa del video' });
      try {
        const { url, duration } = await VF.loadVideo(video, f);
        if (closed) { URL.revokeObjectURL(url); return; }
        clips.push({ url, duration, ...VF.defaultTrim(duration), angle: nextAngle(), video });
      } catch (e) { msg = e?.message || 'No se pudo leer el video.'; }
    }
    if (!closed) form(msg);
  }
  function picker(capture) {
    const inp = el('input', { class: 'sr-only', type: 'file', accept: 'video/*', tabindex: '-1', 'aria-hidden': 'true', 'data-testid': capture ? 'tech-record-input' : 'tech-file-input',
      ...(capture ? { capture: 'environment' } : { multiple: true }) });
    inp.addEventListener('change', () => { const fs = inp.files; inp.remove(); if (fs?.length) addFiles(fs); });
    return inp;
  }

  function clipCard(c, i) {
    const v = c.video;
    const angle = el('select', { class: 'input', 'aria-label': `Ángulo del video ${i + 1}`, 'data-testid': 'tech-angle' }, ANGLES.map(([id, name]) => el('option', { value: id, text: name })));
    angle.value = c.angle; angle.addEventListener('change', () => { c.angle = angle.value; });
    const info = el('span', { class: 'muted tiny', 'aria-live': 'polite' });
    const mk = (lab, key) => el('input', { class: 'range', type: 'range', min: 0, max: c.duration, step: 0.1, value: c[key], 'aria-label': `${lab} del video ${i + 1} (segundos)` });
    const from = mk('Inicio', 'start'), to = mk('Fin', 'end');
    const paint = () => { info.textContent = `Analiza de ${secs(c.start)} a ${secs(c.end)} · ${VF.framePlan(c.start, c.end).length} cuadros`; from.value = c.start; to.value = c.end; };
    const onRange = (which) => () => {
      const t = VF.clampTrim(which === 'start' ? +from.value : c.start, which === 'end' ? +to.value : c.end, c.duration);
      Object.assign(c, t); paint();
      try { v.pause(); v.currentTime = which === 'start' ? c.start : c.end; } catch { /* vista previa */ }
    };
    from.addEventListener('input', onRange('start')); to.addEventListener('input', onRange('end'));
    paint();
    return el('div', { class: 'tech-clip', 'data-testid': 'tech-clip' },
      el('div', { class: 'row between gap' }, el('strong', { text: `Video ${i + 1}` }),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Quitar video ${i + 1}`, on: { click: () => { URL.revokeObjectURL(c.url); clips.splice(i, 1); form(); } } }, icon('borrar'))),
      v,
      el('label', { class: 'field' }, el('span', { text: 'Ángulo' }), angle),
      el('div', { class: 'tech-trim' }, el('label', { class: 'field' }, el('span', { text: 'Desde' }), from), el('label', { class: 'field' }, el('span', { text: 'Hasta' }), to)),
      info);
  }

  function form(msg = '') {
    if (closed) return;
    clear(body);
    const err = el('p', { class: 'field-err', role: 'alert', text: msg });
    const progress = el('p', { class: 'tech-progress muted small', 'aria-live': 'polite', 'data-testid': 'tech-progress' });
    const go = aiButton(ctx, { label: 'Evaluar técnica', testid: 'tech-go' });
    const full = clips.length >= VF.MAX_VIDEOS;
    const add = (capture) => { const inp = picker(capture); body.append(inp); inp.click(); };
    const hist = techHistory(uid, def.id);
    const serie = buildTechContext({ ex, def, unit: ctx.profile?.unit }).serie;
    put(body,
      el('p', { class: 'muted small', text: 'Sube uno o varios videos de tu serie y la IA revisa tu técnica: qué haces bien, qué corregir y cómo. Más ángulos, evaluación más precisa.' }),
      el('div', { class: 'tech-reco' }, el('strong', { text: `Mejor para este ejercicio: ${rec.angles.map(angleName).join(' y ').toLowerCase()}` }), el('span', { class: 'muted small', text: rec.why })),
      el('details', { class: 'tech-tips' }, el('summary', { text: 'Cómo grabar para que salga bien' }), el('ul', { class: 'tips' }, RECORD_TIPS.map((t) => el('li', { class: 'tip', text: t })))),
      clips.map(clipCard),
      full ? el('p', { class: 'muted tiny', text: `Máximo ${VF.MAX_VIDEOS} videos.` }) : el('div', { class: 'row gap tech-add' },
        el('button', { class: 'btn grow', type: 'button', 'data-testid': 'tech-record', on: { click: () => add(true) } }, icon('camara'), clips.length ? 'Grabar otro ángulo' : 'Grabar video'),
        el('button', { class: 'btn grow', type: 'button', 'data-testid': 'tech-pick', on: { click: () => add(false) } }, icon('video'), 'Elegir video')),
      serie ? el('p', { class: 'muted tiny', text: 'Se toma en cuenta tu última serie con reps de este ejercicio.' }) : null,
      el('label', { class: 'field' }, el('span', { text: '¿Algo que quieras que revise? (opcional)' }), note, el('span', { class: 'muted tiny', text: 'Una molestia, si bajas lo suficiente, tu agarre…' })),
      err, go, progress,
      hist.length ? el('div', { class: 'tech-hist' }, el('h3', { class: 'sub', text: 'Tus evaluaciones de este ejercicio' }),
        el('ul', { class: 'list' }, hist.map((h) => el('li', {}, el('button', { class: 'pick', type: 'button', 'data-testid': 'tech-hist-item', on: { click: () => showResult(h.result, null, { at: h.at, fromHistory: true }) } },
          el('span', { class: `tech-mini v-${h.result.verdict}`, text: String(h.result.score) }),
          el('span', { class: 'grow' }, el('strong', { text: VERDICT_TXT[h.result.verdict] || 'Evaluación' }), el('span', { class: 'muted small block', text: `${h.date ? fmtDate(h.date) : ''}${h.angles?.length ? ` · ${h.angles.map(angleName).join(', ').toLowerCase()}` : ''}` })),
          el('span', { class: 'plus', 'aria-hidden': 'true', text: '›' })))))) : null,
      el('p', { class: 'muted tiny privacy', text: `Tu video no sale de tu teléfono: solo se envían algunos cuadros (sin audio) a Google Gemini para evaluarlos, y no se guardan. ${POWERED}` }),
      last ? el('button', { class: 'btn block', type: 'button', on: { click: () => showResult(last.result, last.videos, { at: last.at }) } }, 'Ver la última evaluación') : null);
    if (!clips.length) go.disabled = true;
    go.addEventListener('click', () => evaluate(go, err, progress));
  }

  async function evaluate(go, err, progress) {
    if (busy || !clips.length) return;
    busy = true; go.disabled = true; err.textContent = '';
    body.querySelectorAll('.tech-clip input, .tech-clip select, .tech-clip button, .tech-add button').forEach((x) => { x.disabled = true; });
    const videos = [];
    try {
      for (let i = 0; i < clips.length; i++) {
        const c = clips[i];
        go.setLabel(`Preparando video ${i + 1} de ${clips.length}…`);
        const frames = await VF.extractFrames(c.video, VF.framePlan(c.start, c.end), { onProgress: (k, n) => { progress.textContent = `Video ${i + 1}: cuadro ${k} de ${n}`; } });
        if (closed) return;
        videos.push({ angle: c.angle, frames, url: c.url });
      }
    } catch (e) { busy = false; const m = String(e?.message || ''); return form(/[áéíóúñ ]/i.test(m) && m.length > 12 ? m : VF.READ_ERROR); } // nunca un error suelto en inglés
    go.setLabel('Analizando tu técnica…');
    const t0 = Date.now();
    const tick = () => { progress.textContent = `La IA está revisando cada cuadro (${Math.round((Date.now() - t0) / 1000)} s). Suele tardar menos de un minuto.`; };
    tick(); const timer = setInterval(tick, 1000);
    const prev = techHistory(uid, def.id)[0];
    let out;
    try {
      const context = buildTechContext({ ex, def, bodyweightKg: currentBodyweight(ctx, date), note: note.value, prev: prevForContext(prev), unit: ctx.profile?.unit });
      out = await callTechnique(ctx, def.id, videos, context);
    } catch { out = { error: 'http', message: 'No se pudo enviar el video. Intenta de nuevo.' }; }
    clearInterval(timer);
    busy = false;
    if (closed) return;
    if (out.error) return form(errText(out));
    saveTechResult(uid, def.id, out.result, { date, angles: videos.map((v) => v.angle) });
    last = { result: out.result, videos, at: new Date().toISOString() };
    showResult(out.result, videos, { at: last.at });
  }

  // Abre el video en el momento de la corrección (1 s antes) y lo reproduce.
  function playAt(v, t) {
    const player = el('video', { class: 'tech-video', controls: true, muted: true, playsinline: true, autoplay: true, src: v.url, 'aria-label': 'Video en el momento de la corrección' });
    player.addEventListener('loadedmetadata', () => { try { player.currentTime = Math.max(0, t - 1); player.play().catch(() => {}); } catch { /* sin vista previa */ } }, { once: true });
    openModal(`${angleName(v.angle)} · ${secs(t)}`, el('div', {}, player));
  }

  function showResult(res, videos, { at = null, fromHistory = false } = {}) {
    if (closed) return;
    clear(body);
    sh.root.scrollTop = 0; sh.body.scrollTop = 0;
    if (res.matches_exercise === false) {
      put(body, el('div', { class: 'tech-nomatch', 'data-testid': 'tech-nomatch' },
        el('h3', { text: `No vimos ${def.name.toLowerCase()} en el video` }),
        res.seen ? el('p', { class: 'muted', text: `Lo que se ve: ${T(res.seen, 200)}` }) : null,
        (res.view_tips || []).length ? el('ul', { class: 'tips' }, res.view_tips.map((t) => el('li', { class: 'tip', text: T(t, 180) }))) : null,
        el('p', { class: 'muted small', text: 'Revisa que el video sea de este ejercicio y que se vea todo tu cuerpo.' })),
      el('button', { class: 'btn primary block', type: 'button', on: { click: () => form() } }, 'Intentar con otro video'));
      return;
    }
    const meta = [CONF_TXT[res.confidence], VIEW_TXT[res.view_quality], res.reps_seen ? `${res.reps_seen} reps vistas` : null, T(res.tempo, 100) || null].filter(Boolean).join(' · ');
    const sec = (title, ...c) => el('section', { class: 'tech-sec' }, el('h3', { class: 'sub', text: title }), ...c);
    const fixes = res.fixes || [];
    put(body,
      el('div', { class: `tech-head v-${res.verdict}`, 'data-testid': 'tech-result' },
        el('div', { class: 'tech-score', 'aria-label': `Calificación ${res.score} de 10` }, el('strong', { text: String(res.score) }), el('span', { text: '/10' })),
        el('div', { class: 'grow' }, el('strong', { class: 'tech-verdict', text: VERDICT_TXT[res.verdict] || '' }), meta ? el('span', { class: 'muted tiny block', text: meta }) : null)),
      res.summary ? el('p', { class: 'tech-summary', text: T(res.summary) }) : null,
      (res.safety || []).length ? el('div', { class: 'tech-safety', role: 'note' }, el('strong', { text: 'Cuidado' }), el('ul', {}, res.safety.map((s) => el('li', { text: T(s, 200) })))) : null,
      (res.strengths || []).length ? sec('Lo que haces bien', el('ul', { class: 'tech-good' }, res.strengths.map((s) => el('li', {}, icon('check'), el('span', { text: T(s, 200) }))))) : null,
      sec('Qué corregir',
        fixes.length ? fixes.map((f, i) => fixCard(f, i, videos)) : el('p', { class: 'muted', text: 'No vimos nada importante que corregir. Sigue así.' })),
      (res.next_set || []).length ? sec('En tu siguiente serie piensa en', el('div', { class: 'tech-cues' }, res.next_set.map((c) => el('span', { class: 'tech-cue', text: T(c, 70) })))) : null,
      res.load ? sec('Peso', el('p', {}, el('strong', { text: `${LOAD_TXT[res.load]}. ` }), T(res.load_note, 200))) : null,
      (res.drills || []).length ? sec('Te ayuda practicar', el('ul', { class: 'list' }, res.drills.map((d) => el('li', { class: 'list-item' }, el('div', { class: 'grow' }, el('strong', { text: T(d.name, 70) }), el('div', { class: 'muted small', text: T(d.why, 200) })))))) : null,
      res.progress ? sec('Contra tu evaluación anterior', el('p', { text: T(res.progress, 220) })) : null,
      (res.view_tips || []).length ? sec('Para grabar mejor', el('ul', { class: 'tips' }, res.view_tips.map((t) => el('li', { class: 'tip', text: T(t, 180) })))) : null,
      el('div', { class: 'tech-actions' },
        fromHistory ? el('button', { class: 'btn block', type: 'button', on: { click: () => form() } }, 'Volver')
          : el('button', { class: 'btn block', type: 'button', 'data-testid': 'tech-again', on: { click: () => form() } }, 'Evaluar otra vez'),
        el('button', { class: 'btn primary block', type: 'button', 'data-testid': 'tech-done', on: { click: () => sh.close() } }, 'Volver a mi entrenamiento')),
      el('p', { class: 'muted tiny privacy', text: `${POWERED}${at ? ` · ${new Date(at).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}. Es una guía: si algo te duele, para y consulta a un profesional.` }));
  }

  function fixCard(f, i, videos) {
    const v = videos && f.video ? videos[f.video - 1] : null;
    const frame = v && f.t != null ? VF.nearestFrame(v.frames, f.t) : null;
    const where = [v ? angleName(v.angle) : null, f.t != null && v ? secs(f.t) : null, PHASE_TXT[f.phase]].filter(Boolean).join(' · ');
    const line = (lab, txt) => (txt ? el('p', { class: 'tech-line' }, el('strong', { text: `${lab}: ` }), T(txt, 260)) : null);
    return el('article', { class: `tech-fix sev-${f.severity}`, 'data-testid': 'tech-fix' },
      el('div', { class: 'row gap wrap' }, el('span', { class: `tech-sev sev-${f.severity}`, text: SEV_TXT[f.severity] || 'A mejorar' }), el('strong', { class: 'grow', text: `${i + 1}. ${T(f.title, 70)}` })),
      frame ? el('button', { class: 'tech-frame', type: 'button', 'aria-label': `Ver en el video: ${T(f.title, 70)}`, on: { click: () => playAt(v, f.t) } },
        el('img', { src: frame.url, alt: `Cuadro del video en ${secs(frame.t)}`, loading: 'lazy' }), el('span', { class: 'tech-frame-cap' }, icon('video'), `Ver en el video · ${where}`)) : where ? el('p', { class: 'muted tiny', text: where }) : null,
      line('Qué pasa', f.what), line('Por qué importa', f.why), line('Cómo corregirlo', f.how),
      f.cue ? el('p', { class: 'tech-cue-line' }, el('span', { class: 'muted small', text: 'Piensa: ' }), el('span', { class: 'tech-cue', text: T(f.cue, 60) })) : null);
  }

  form();
  return sh;
}
