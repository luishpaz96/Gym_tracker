// GENERADO por tools/build_send_reminders.py (index.ts + core.ts + webpush.ts + js/notify.js y dependencias). No editar a mano.
// @ts-nocheck
// supabase/functions/send-reminders/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";
// js/calc.js
var round = (n, d = 1) => {
  const f = 10 ** d;
  return Math.round((n + Number.EPSILON) * f) / f;
};
var toUTC = (str) => {
  const [y, m, d] = str.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
var fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
var addDays = (str, n) => fromUTC(toUTC(str) + n * 86400000);
var weekdayOf = (str) => new Date(toUTC(str)).getUTCDay();
var weekStart = (str) => addDays(str, -((weekdayOf(str) + 6) % 7));

// js/overload.js
var UPPER = new Set(["Pecho", "Espalda", "Hombro", "Bíceps", "Tríceps", "Antebrazo", "Trapecio"]);
var SMALL = new Set(["Bíceps", "Tríceps", "Antebrazo"]);

// js/recommend.js
function phaseFor(plan, date) {
  return (plan?.phases || []).find((p) => date >= p.from && date <= p.to) || null;
}
function sessionFor(plan, date) {
  const wd = String(weekdayOf(date));
  if (!plan?.days?.[wd])
    return null;
  const phase = phaseFor(plan, date);
  const session = phase?.sessions?.[wd] || null;
  return session ? { date, weekday: +wd, dayLabel: plan.days[wd], phase, session } : null;
}
var MATCH_MIN = 0.5;
var setsDone = (e) => (e?.sets || []).filter((s) => +s.reps > 0).length;
function sessionMatch(w, session, byId) {
  const xs = (w?.exercises || []).map((e) => ({ id: e.exercise_id, n: setsDone(e) })).filter((x) => x.n);
  const total = xs.reduce((a, x) => a + x.n, 0);
  if (!total || !session)
    return 0;
  const ids = new Set((session.exercises || []).map((e) => e.id));
  const mus = new Set((session.exercises || []).flatMap((e) => byId?.[e.id]?.primary || []));
  return xs.filter((x) => ids.has(x.id) || (byId?.[x.id]?.primary || []).some((m) => mus.has(m))).reduce((a, x) => a + x.n, 0) / total;
}
function weekPlan(plan, today, workouts = [], byId = null) {
  const ws = weekStart(today), slots = [];
  for (let i = 0;i < 7; i++) {
    const s = sessionFor(plan, addDays(ws, i));
    if (s)
      slots.push(s);
  }
  const done = slots.map(() => null);
  const wk = (workouts || []).filter((w) => w.performed_on >= ws && w.performed_on <= today).sort((a, b) => a.performed_on.localeCompare(b.performed_on) || String(a.created_at || "").localeCompare(String(b.created_at || "")));
  for (const w of wk) {
    let best = -1, bs = -Infinity;
    slots.forEach((sl, i) => {
      if (done[i])
        return;
      const base = sessionMatch(w, sl.session, byId), named = !!w.plan_day && w.plan_day === sl.session.name;
      if (base < MATCH_MIN && !(named && base >= 0.25))
        return;
      const sc = base + (named ? 0.2 : 0) + (sl.date === w.performed_on ? 0.1 : 0) - i * 0.001;
      if (sc > bs) {
        bs = sc;
        best = i;
      }
    });
    if (best >= 0)
      done[best] = w;
  }
  const trainedToday = wk.some((w) => w.performed_on === today);
  const days = slots.map((_, i) => i).filter((i) => slots[i].date > today || slots[i].date === today && !trainedToday);
  const assign = {}, free = slots.map((_, i) => i).filter((i) => !done[i]);
  for (const i of days)
    if (!done[i]) {
      assign[slots[i].date] = i;
      free.splice(free.indexOf(i), 1);
    }
  for (const i of days)
    if (done[i])
      assign[slots[i].date] = free.length ? free.shift() : null;
  return { today, week: ws, slots, done, assign, pending: slots.filter((_, i) => !done[i]), complete: slots.length > 0 && done.every(Boolean) };
}
function effectiveSession(plan, date, wp) {
  const own = sessionFor(plan, date);
  if (!own || !wp || weekStart(date) !== wp.week || !(date in wp.assign))
    return own;
  const i = wp.assign[date];
  if (i == null)
    return null;
  const sl = wp.slots[i];
  return sl.date === date ? own : { ...own, session: sl.session, phase: sl.phase, movedFrom: sl.date, planned: own.session };
}

// js/nutrition.js
var ACTIVITY = { 2: 1.375, 3: 1.45, 4: 1.5, 5: 1.6, 6: 1.7 };
function bmr({ sex, weight_kg, height_cm, age }) {
  return 10 * weight_kg + 6.25 * height_cm - 5 * age + (sex === "F" ? -161 : 5);
}
function computeTargets({ sex, weight_kg, height_cm, age, days_per_week }, goal) {
  const b = bmr({ sex, weight_kg, height_cm, age });
  const factor = ACTIVITY[Math.min(6, Math.max(2, Math.round(days_per_week) || 3))];
  const tdee = b * factor;
  let kcal = tdee;
  if (goal === "gain")
    kcal = tdee + Math.min(tdee * 0.1, 300);
  else if (goal === "lose")
    kcal = Math.max(tdee * 0.8, b * 1.1);
  const p = (goal === "lose" ? 2.2 : 2) * weight_kg;
  const f = Math.max(0.9 * weight_kg, 0.2 * kcal / 9);
  const c = Math.max(0, (kcal - 4 * p - 9 * f) / 4);
  return {
    kcal: Math.round(kcal),
    p: Math.round(p),
    c: Math.round(c),
    f: Math.round(f),
    fiber: Math.round(14 * Math.round(kcal) / 1000),
    bmr: Math.round(b),
    tdee: Math.round(tdee),
    factor,
    goal
  };
}
var MEAL_DEFAULTS = {
  3: { names: ["Desayuno", "Comida", "Cena"], times: ["08:00", "14:00", "20:00"], shares: [0.3, 0.4, 0.3] },
  4: { names: ["Desayuno", "Colación", "Comida", "Cena"], times: ["08:00", "11:30", "14:30", "20:00"], shares: [0.25, 0.15, 0.35, 0.25] },
  5: { names: ["Desayuno", "Colación", "Comida", "Colación", "Cena"], times: ["08:00", "11:00", "14:00", "17:00", "20:00"], shares: [0.22, 0.1, 0.3, 0.13, 0.25] },
  6: { names: ["Desayuno", "Colación", "Comida", "Colación", "Cena", "Colación nocturna"], times: ["07:30", "10:30", "14:00", "17:00", "20:00", "22:00"], shares: [0.2, 0.1, 0.28, 0.12, 0.18, 0.12] }
};
var clampMeals = (n) => Math.min(6, Math.max(3, Math.round(n) || 4));
function mealPlanOf(profile) {
  const n = clampMeals(profile?.meals_per_day || 4);
  const d = MEAL_DEFAULTS[n];
  const saved = Array.isArray(profile?.meal_plan) ? profile.meal_plan : [];
  return Array.from({ length: n }, (_, i) => ({
    slot: i + 1,
    name: String(saved[i]?.name || d.names[i]).slice(0, 30),
    time: /^\d{2}:\d{2}$/.test(saved[i]?.time || "") ? saved[i].time : d.times[i],
    share: d.shares[i]
  }));
}
function splitMeals(targets, plan) {
  return plan.map((m) => ({ ...m, kcal: Math.round(targets.kcal * m.share), p: Math.round(targets.p * m.share) }));
}
var ZERO = { kcal: 0, p: 0, c: 0, f: 0, fiber: 0 };
function sumEntries(entries) {
  const t = { ...ZERO };
  for (const e of entries)
    for (const k of Object.keys(ZERO))
      t[k] += Number(e[k]) || 0;
  for (const k of Object.keys(t))
    t[k] = round(t[k], 1);
  return t;
}
var dayEntries = (logs, date) => logs.filter((e) => e.logged_on === date);
var mealEntries = (logs, date, slot) => logs.filter((e) => e.logged_on === date && e.meal_slot === slot);
var dayTotals = (logs, date) => sumEntries(dayEntries(logs, date));

// js/notify.js
var toMin = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
};
var hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
var FEM = /^(comida|cena|colaci[oó]n|merienda|botana|colaci)/i;
var articleFor = (name) => FEM.test(String(name).trim()) ? "de la" : "del";
var MEAL_DELAY_MIN = 30;
var WEIGH_EVERY_DAYS = 7;
function buildNotifications({ now, plan, profile, foodLogs = [], workouts = [], weights = [], targets = null, exercises = null }) {
  const { date, minutes } = now;
  const out = [];
  const trainedToday = workouts.some((w) => w.performed_on === date && (w.exercises || []).some((e) => (e.sets || []).some((s) => +s.reps > 0)));
  const byId = exercises ? Object.fromEntries(exercises.map((e) => [e.id, e])) : null;
  const wp = weekPlan(plan, date, workouts, byId);
  const ses = effectiveSession(plan, date, wp);
  const pend = (x) => x?.movedFrom ? " (quedó pendiente de esta semana)" : "";
  if (ses && !trainedToday && minutes >= 5 * 60) {
    out.push({ id: `train:${date}`, kind: "train", title: `Hoy toca: ${ses.session.name.toLowerCase()}${pend(ses)}`, text: "Abre Track para ver tu rutina recomendada y lo que hiciste la última vez.", href: "#/track", at: "05:00" });
  }
  if (ses && !trainedToday && /^\d{2}:\d{2}$/.test(profile?.train_time || "") && minutes >= toMin(profile.train_time)) {
    out.push({ id: `gym:${date}`, kind: "gym", title: "¡Es hora de ir al gym!", text: `Hoy toca ${ses.session.name.toLowerCase()}. Tu rutina recomendada ya está en Track.`, href: "#/track", at: profile.train_time });
  }
  const meals = mealPlanOf(profile);
  const shares = splitMeals(targets || { kcal: 0, p: 0 }, meals);
  for (const m of meals) {
    if (mealEntries(foodLogs, date, m.slot).length)
      continue;
    const start = toMin(m.time), due = start + MEAL_DELAY_MIN;
    if (minutes >= due && due < 24 * 60) {
      out.push({ id: `meal:${date}:${m.slot}`, kind: "meal", title: `No olvides registrar tu ${m.name.toLowerCase()}`, text: `Estaba agendada a las ${m.time}. Regístrala en Comida (puedes usar la cámara).`, href: "#/comida", at: hhmm(due) });
    } else if (minutes >= start) {
      const sh = shares[m.slot - 1];
      const goal = targets && sh?.kcal ? ` Te tocan unas ${sh.kcal} kcal y ${sh.p} g de proteína.` : "";
      out.push({ id: `mealtime:${date}:${m.slot}`, kind: "mealtime", title: `Hora ${articleFor(m.name)} ${m.name.toLowerCase()}`, text: `Son las ${m.time}.${goal} Al terminar, regístrala en Comida.`, href: "#/comida", at: m.time });
    }
  }
  if (targets && meals.length >= 2) {
    const from = toMin(meals[meals.length - 2].time) + MEAL_DELAY_MIN;
    const tot = dayTotals(foodLogs, date);
    if (minutes >= from && tot.kcal > 0) {
      const kcalLeft = Math.round(targets.kcal - tot.kcal), pLeft = Math.round(targets.p - tot.p);
      if (kcalLeft > targets.kcal * 0.1 || pLeft > 10) {
        const parts = [kcalLeft > 0 ? `${kcalLeft} kcal` : null, pLeft > 0 ? `${pLeft} g de proteína` : null].filter(Boolean);
        out.push({ id: `macros:${date}`, kind: "macros", title: `Te faltan ${parts.join(" y ")}`, text: `Llevas ${Math.round(tot.kcal)} de ${targets.kcal} kcal y ${round(tot.p, 0)} de ${targets.p} g de proteína.`, href: "#/comida", at: hhmm(from) });
      } else if (kcalLeft < -targets.kcal * 0.1) {
        out.push({ id: `macros:${date}`, kind: "macros", title: `Hoy te pasaste ${-kcalLeft} kcal`, text: "No pasa nada si es de vez en cuando; mañana retoma tu plan.", href: "#/comida", at: hhmm(from) });
      } else if (pLeft <= 0) {
        out.push({ id: `macros-ok:${date}`, kind: "ok", title: "¡Llegaste a tu meta de proteína!", text: `${round(tot.p, 0)} g de ${targets.p} g. Buen trabajo.`, href: "#/comida", at: hhmm(from) });
      }
    }
  }
  const last = weights.length ? weights[weights.length - 1].measured_on : null;
  const dueWeigh = !last || last <= addDays(date, -WEIGH_EVERY_DAYS);
  if (dueWeigh && minutes >= 6 * 60) {
    out.push({ id: `weigh:${date}`, kind: "weigh", title: "No olvides pesarte", text: last ? `Tu último registro fue el ${last}. Pésate en ayunas y anótalo en Summary.` : "Registra tu peso para calcular tus metas y ver tu progreso.", href: "#/summary", at: "06:00" });
  }
  const tom = effectiveSession(plan, addDays(date, 1), wp);
  if (tom && minutes >= 19 * 60) {
    out.push({ id: `tomorrow:${date}`, kind: "plan", title: `Mañana toca: ${tom.session.name.toLowerCase()}${pend(tom)}`, text: "Deja lista tu comida y tu ropa del gym.", href: "#/track", at: "19:00" });
  }
  const lastW = workouts.map((w) => w.performed_on).filter((d) => d <= date).sort().pop();
  if (plan && lastW && lastW <= addDays(date, -4) && !ses) {
    out.push({ id: `idle:${date}`, kind: "idle", title: `Llevas ${Math.round((Date.parse(date) - Date.parse(lastW)) / 86400000)} días sin entrenar`, text: "Un entrenamiento corto también cuenta. Revisa tu próxima sesión en Track.", href: "#/track", at: "09:00" });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// js/plan-generator.js
var GOAL_TOL = 0.5;
var goalFor = (current, goalWeight) => goalWeight > current + GOAL_TOL ? "gain" : goalWeight < current - GOAL_TOL ? "lose" : "recomp";
var BIG = new Set(["pecho", "dorsales", "cuadriceps", "femoral", "gluteo", "espalda_media"]);

// js/stats.js
function targetsOf(ctx) {
  const p = ctx.profile, w = ctx.weights?.[ctx.weights.length - 1]?.weight_kg;
  if (!p?.birth_year || !p.height_cm || !w)
    return null;
  const goal = p.goal_weight_kg ? goalFor(w, p.goal_weight_kg) : "recomp";
  return computeTargets({ sex: p.sex, weight_kg: w, height_cm: p.height_cm, age: new Date().getFullYear() - p.birth_year, days_per_week: p.days_per_week || 3 }, goal);
}

// supabase/functions/send-reminders/webpush.ts
var b64u = (b) => {
  let s = "";
  for (const x of b)
    s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
var unb64u = (s) => {
  const t = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4);
  const r = atob(t);
  const o = new Uint8Array(r.length);
  for (let i = 0;i < r.length; i++)
    o[i] = r.charCodeAt(i);
  return o;
};
var enc = new TextEncoder;
var cat = (...a) => {
  const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of a) {
    o.set(x, p);
    p += x.length;
  }
  return o;
};
var SUBJECT = "https://luishpaz96.github.io/Gym_tracker/";
var MAX_PAYLOAD = 3072;
async function generateVapid() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey));
  return { publicKey: b64u(pub), privateJwk: await crypto.subtle.exportKey("jwk", k.privateKey) };
}
async function vapidAuthHeader(endpoint, keys, nowSec = Math.floor(Date.now() / 1000), subject = SUBJECT) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: nowSec + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey("jwk", keys.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${body}`)));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.publicKey}`;
}
var hkdf = async (ikm, salt, info, len) => {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
};
var ecJwk = (pub, d) => ({ kty: "EC", crv: "P-256", x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ...d ? { d: b64u(d) } : {}, ext: true });
async function encryptPayload(plain, sub, opts = {}) {
  if (plain.length > MAX_PAYLOAD)
    throw new Error("payload demasiado grande");
  const ua = unb64u(sub.p256dh), authSecret = unb64u(sub.auth);
  if (ua.length !== 65 || ua[0] !== 4 || authSecret.length !== 16)
    throw new Error("suscripción no válida");
  let asPub, asPriv;
  if (opts.ephemeral) {
    asPub = opts.ephemeral.pub;
    asPriv = await crypto.subtle.importKey("jwk", ecJwk(asPub, opts.ephemeral.d), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  } else {
    const k = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    asPub = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey));
    asPriv = k.privateKey;
  }
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPriv, 256));
  const ikm = await hkdf(ecdh, authSecret, cat(enc.encode("WebPush: info\x00"), ua, asPub), 32);
  const salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, enc.encode("Content-Encoding: aes128gcm\x00"), 16);
  const nonce = await hkdf(ikm, salt, enc.encode("Content-Encoding: nonce\x00"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, cat(plain, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return cat(salt, rs, new Uint8Array([65]), asPub, ct);
}
async function sendPush(sub, payload, keys, fetchImpl = fetch) {
  const body = await encryptPayload(enc.encode(JSON.stringify(payload)), sub);
  const r = await fetchImpl(sub.endpoint, { method: "POST", headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal", Authorization: await vapidAuthHeader(sub.endpoint, keys) }, body });
  try {
    await r.arrayBuffer();
  } catch {}
  return r.status;
}

// supabase/functions/send-reminders/core.ts
var ORIGIN = "https://luishpaz96.github.io";
var WINDOW_MIN = 20;
var QUIET_BEFORE = 5 * 60;
var QUIET_AFTER = 22 * 60;
var LOCK_MIN = 4;
var PURGE_DAYS = 30;
var cors = () => ({ "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", Vary: "Origin", "Content-Type": "application/json; charset=utf-8" });
var out = (status, body) => ({ status, headers: cors(), body });
function resolveKeys(env) {
  const pick = (json, legacy) => {
    try {
      const o = JSON.parse(json || "");
      const v = o && typeof o === "object" ? typeof o.default === "string" ? o.default : Object.values(o).find((x) => typeof x === "string") : null;
      if (typeof v === "string" && v)
        return v;
    } catch {}
    return legacy || "";
  };
  const url = env.SUPABASE_URL || "", publishable = pick(env.SUPABASE_PUBLISHABLE_KEYS, env.SUPABASE_ANON_KEY), secret = pick(env.SUPABASE_SECRET_KEYS, env.SUPABASE_SERVICE_ROLE_KEY);
  return url && publishable && secret ? { url, publishable, secret } : null;
}
function localNow(tz, d) {
  const fmt = (zone) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d);
  let parts;
  try {
    parts = fmt(tz);
  } catch {
    parts = fmt("America/Mexico_City");
  }
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, minutes: Number(g("hour")) * 60 + Number(g("minute")) };
}
var toMin2 = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
};
var inQuietHours = (minutes) => minutes < QUIET_BEFORE || minutes > QUIET_AFTER;
function dueNow(list, minutes) {
  if (inQuietHours(minutes))
    return [];
  return list.filter((n) => {
    const d = minutes - toMin2(n.at);
    return d >= 0 && d <= WINDOW_MIN;
  });
}
async function getVapid(store) {
  let v = await store.getConfig("vapid");
  if (!v?.publicKey || !v?.privateJwk) {
    await store.insertConfigIfAbsent("vapid", await generateVapid());
    v = await store.getConfig("vapid");
  }
  return v;
}
var payloadOf = (n) => ({ title: String(n.title).slice(0, 120), body: String(n.text).slice(0, 300), id: String(n.id).slice(0, 80), href: String(n.href).slice(0, 60) });
async function runReminders(d) {
  const now = d.now();
  const last = await d.store.getConfig("last_run");
  if (last?.at && now.getTime() - Date.parse(last.at) < LOCK_MIN * 60000)
    return { skipped: true, subs: 0, sent: 0, deleted: 0, errors: 0 };
  await d.store.setConfig("last_run", { at: now.toISOString() });
  await d.store.purgeSent(new Date(now.getTime() - PURGE_DAYS * 86400000).toISOString());
  const subs = await d.store.listSubscriptions();
  const stats = { subs: subs.length, sent: 0, deleted: 0, errors: 0 };
  if (!subs.length)
    return stats;
  const keys = await getVapid(d.store);
  const byUser = new Map;
  for (const s of subs)
    byUser.set(s.user_id, [...byUser.get(s.user_id) || [], s]);
  for (const [uid, list] of byUser) {
    try {
      const sentOk = new Set;
      const dataCache = new Map;
      for (const sub of list) {
        const ln = localNow(sub.tz, now);
        if (inQuietHours(ln.minutes))
          continue;
        let data = dataCache.get(ln.date);
        if (!data) {
          data = await d.store.loadUserData(uid, ln.date);
          dataCache.set(ln.date, data);
        }
        let targets = null;
        try {
          targets = targetsOf({ profile: data.profile, weights: data.weights });
        } catch {}
        const items = buildNotifications({ now: ln, plan: data.plan, profile: data.profile || {}, foodLogs: data.foodLogs, workouts: data.workouts, weights: data.weights, targets, exercises: data.exercises || null });
        const due = dueNow(items, ln.minutes);
        if (!due.length)
          continue;
        const already = await d.store.sentIds(uid, due.map((n) => n.id));
        for (const n of due) {
          if (already.has(n.id))
            continue;
          let st = 0;
          try {
            st = await d.push(sub, payloadOf(n), keys);
          } catch {
            st = 0;
          }
          if (st === 404 || st === 410) {
            await d.store.deleteSubscription(sub.id);
            stats.deleted++;
            break;
          }
          if (st >= 200 && st < 300) {
            sentOk.add(n.id);
            stats.sent++;
            await d.store.touchOk(sub.id);
          } else
            stats.errors++;
        }
      }
      for (const id of sentOk)
        await d.store.markSent(uid, id);
    } catch {
      stats.errors++;
    }
  }
  return stats;
}
async function handle(req, d) {
  if (req.method === "OPTIONS")
    return { status: 204, headers: cors(), body: null };
  if (req.method === "GET") {
    const k = await getVapid(d.store);
    return out(200, { publicKey: k.publicKey });
  }
  if (req.method !== "POST")
    return out(405, { error: "method" });
  let b = {};
  try {
    b = await req.json();
  } catch {
    b = {};
  }
  if (b && b.action === "test") {
    const origin = req.headers("origin");
    if (origin && origin !== ORIGIN)
      return out(403, { error: "origin" });
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers("authorization") || "")?.[1];
    if (!token)
      return out(401, { error: "auth", message: "Inicia sesión" });
    const user = await d.getUser(token).catch(() => null);
    if (!user)
      return out(401, { error: "auth", message: "Sesión no válida" });
    const subs = await d.store.listUserSubscriptions(user.id);
    if (!subs.length)
      return out(404, { error: "nosub", message: "Este teléfono aún no está activado" });
    const keys = await getVapid(d.store);
    let sent = 0, deleted = 0;
    for (const s of subs) {
      let st = 0;
      try {
        st = await d.push(s, { title: "Notificación de prueba", body: "Si ves esto, los recordatorios llegarán a este teléfono.", id: `test:${d.now().getTime()}`, href: "#/cuenta" }, keys);
      } catch {
        st = 0;
      }
      if (st === 404 || st === 410) {
        await d.store.deleteSubscription(s.id);
        deleted++;
      } else if (st >= 200 && st < 300) {
        sent++;
        await d.store.touchOk(s.id);
      }
    }
    return out(sent ? 200 : 502, { sent, deleted });
  }
  return out(200, await runReminders(d));
}

// supabase/functions/send-reminders/index.ts
var dayAdd = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
var SITE = (Deno.env.get("SITE_URL") || "https://luishpaz96.github.io/Gym_tracker").replace(/\/+$/, "");
var exCache = { at: 0, data: null };
async function getExercises() {
  if (exCache.data && Date.now() - exCache.at < 6 * 3600000)
    return exCache.data;
  try {
    const r = await fetch(`${SITE}/data/exercises.json`);
    if (!r.ok)
      return exCache.data;
    const d = await r.json();
    exCache = { at: Date.now(), data: (Array.isArray(d) ? d : []).filter((e) => e && typeof e.id === "string").map((e) => ({ id: e.id, group: e.group, primary: Array.isArray(e.primary) ? e.primary : [] })) };
  } catch {}
  return exCache.data;
}
function makeStore(admin) {
  const one = async (q) => {
    const { data, error } = await q;
    if (error)
      throw error;
    return data;
  };
  return {
    listSubscriptions: () => one(admin.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth,tz").limit(5000)),
    listUserSubscriptions: (uid) => one(admin.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth,tz").eq("user_id", uid)),
    async loadUserData(uid, date) {
      const [profile, plan, food, wk, w] = await Promise.all([
        one(admin.from("profiles").select("*").eq("user_id", uid).maybeSingle()),
        one(admin.from("user_plans").select("plan").eq("user_id", uid).maybeSingle()),
        one(admin.from("food_logs").select("*").eq("user_id", uid).gte("logged_on", dayAdd(date, -1)).is("deleted_at", null).limit(500)),
        one(admin.from("workouts").select("performed_on,plan_day,created_at,workout_exercises(exercise_id,sets(reps))").eq("user_id", uid).gte("performed_on", dayAdd(date, -10)).is("deleted_at", null).limit(100)),
        one(admin.from("body_weights").select("measured_on,weight_kg").eq("user_id", uid).order("measured_on", { ascending: false }).limit(1))
      ]);
      return { profile, plan: plan?.plan ?? null, foodLogs: food || [], workouts: (wk || []).map((x) => ({ performed_on: x.performed_on, plan_day: x.plan_day, created_at: x.created_at, exercises: (x.workout_exercises || []).map((e) => ({ exercise_id: e.exercise_id, sets: e.sets || [] })) })), weights: (w || []).reverse(), exercises: await getExercises() };
    },
    async sentIds(uid, ids) {
      const d = await one(admin.from("push_sent").select("notif_id").eq("user_id", uid).in("notif_id", ids));
      return new Set((d || []).map((r) => r.notif_id));
    },
    async markSent(uid, id) {
      await one(admin.from("push_sent").upsert({ user_id: uid, notif_id: id }, { onConflict: "user_id,notif_id", ignoreDuplicates: true }));
    },
    async deleteSubscription(id) {
      await one(admin.from("push_subscriptions").delete().eq("id", id));
    },
    async touchOk(id) {
      await one(admin.from("push_subscriptions").update({ last_ok_at: new Date().toISOString() }).eq("id", id));
    },
    async purgeSent(iso) {
      await one(admin.from("push_sent").delete().lt("sent_at", iso));
    },
    async getConfig(key) {
      const d = await one(admin.from("push_config").select("value").eq("key", key).maybeSingle());
      return d?.value ?? null;
    },
    async setConfig(key, value) {
      await one(admin.from("push_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" }));
    },
    async insertConfigIfAbsent(key, value) {
      await one(admin.from("push_config").upsert({ key, value }, { onConflict: "key", ignoreDuplicates: true }));
    }
  };
}
Deno.serve(async (req) => {
  const keys = resolveKeys(Deno.env.toObject());
  if (!keys)
    return new Response(JSON.stringify({ error: "config", message: "La función no está configurada" }), { status: req.method === "OPTIONS" ? 204 : 503, headers: cors() });
  const admin = createClient(keys.url, keys.secret, { auth: { persistSession: false } });
  const client = createClient(keys.url, keys.publishable, { auth: { persistSession: false } });
  try {
    const out = await handle({ method: req.method, headers: (k) => req.headers.get(k), json: () => req.json() }, {
      env: Deno.env.toObject(),
      store: makeStore(admin),
      now: () => new Date,
      push: (sub, payload, vapid) => sendPush(sub, payload, vapid),
      getUser: async (token) => {
        const { data, error } = await client.auth.getUser(token);
        return error || !data?.user ? null : { id: data.user.id };
      }
    });
    return new Response(out.body == null ? null : JSON.stringify(out.body), { status: out.status, headers: out.headers });
  } catch (e) {
    const detail = String(e?.message || e?.code || e).replace(/sb_secret_[\w-]+|eyJ[\w.-]{20,}/g, "[llave]").replace(/[<>`{}]/g, " ").slice(0, 200);
    console.error("send-reminders:", detail);
    return new Response(JSON.stringify({ error: "internal", detail }), { status: 500, headers: cors() });
  }
});
