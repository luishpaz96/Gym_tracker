// Punto de entrada Deno (Supabase Edge Function). Toda la lógica vive en core.ts.
// @ts-nocheck
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle, resolveKeys, catalogUrl, exercisesUrl, foodsUrl, cors } from './core.ts';

let catalogCache: { at: number; data: any[] } | null = null;
async function getCatalog() {
  if (catalogCache && Date.now() - catalogCache.at < 6 * 3600_000) return catalogCache.data;
  const r = await fetch(catalogUrl(Deno.env.toObject()));
  if (!r.ok) throw new Error(`catálogo ${r.status}`);
  const data = await r.json();
  catalogCache = { at: Date.now(), data: Array.isArray(data) ? data : [] };
  return catalogCache.data;
}

let foodsCache: { at: number; data: any[] } | null = null;
async function getFoods() {
  if (foodsCache && Date.now() - foodsCache.at < 6 * 3600_000) return foodsCache.data;
  const r = await fetch(foodsUrl(Deno.env.toObject()));
  if (!r.ok) throw new Error(`alimentos ${r.status}`);
  const data = await r.json();
  foodsCache = { at: Date.now(), data: (Array.isArray(data) ? data : []).filter((f) => f && typeof f.id === 'string').map((f) => [f.id, String(f.name || '')]) };
  return foodsCache.data;
}
let exCache: { at: number; data: any[] } | null = null;
async function getExercises() {
  if (exCache && Date.now() - exCache.at < 6 * 3600_000) return exCache.data;
  const r = await fetch(exercisesUrl(Deno.env.toObject()));
  if (!r.ok) throw new Error(`ejercicios ${r.status}`);
  const data = await r.json();
  exCache = { at: Date.now(), data: (Array.isArray(data) ? data : []).filter((e) => e && typeof e.id === 'string').map((e) => [e.id, String(e.name || ''), String(e.group || ''), String(e.equipment || ''), (Array.isArray(e.cues) ? e.cues : []).map(String).join(' / ').slice(0, 400)]) };
  return exCache.data;
}

Deno.serve(async (req) => {
  const keys = resolveKeys(Deno.env.toObject());
  if (!keys) return new Response(JSON.stringify({ error: 'config', message: 'La función no está configurada' }), { status: req.method === 'OPTIONS' ? 204 : 503, headers: cors() });
  const auth = req.headers.get('authorization') || '';
  const client = createClient(keys.url, keys.publishable, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const admin = createClient(keys.url, keys.secret, { auth: { persistSession: false } });
  let uid = null;
  const out = await handle({ method: req.method, headers: (k) => req.headers.get(k), json: () => req.json() }, {
    env: Deno.env.toObject(),
    fetchImpl: fetch,
    getUser: async (token) => { const { data, error } = await client.auth.getUser(token); if (error || !data?.user) return null; uid = data.user.id; return { id: uid }; },
    takeQuota: async (userLimit, globalCap) => { const { data, error } = await admin.rpc('ai_take_quota', { p_user: uid, p_limit: userLimit, p_global: globalCap }); if (error) throw error; return data; },
    refundQuota: async () => { if (uid) await admin.rpc('ai_refund_quota', { p_user: uid }); },
    // Si aún no corres el schema nuevo (sin ai_quota_status) regresa null y la app solo no muestra el contador exacto.
    quotaStatus: async () => { const { data, error } = await admin.rpc('ai_quota_status', { p_user: uid }); if (error) throw error; return data; },
    getCatalog,
    getExercises,
    getFoods,
  });
  return new Response(out.body == null ? null : JSON.stringify(out.body), { status: out.status, headers: out.headers });
});
