// Punto de entrada Deno (Supabase Edge Function). Toda la lógica vive en core.ts.
// @ts-nocheck
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle, ORIGIN } from './core.ts';

const SITE = Deno.env.get('SITE_URL') || ORIGIN;
let catalogCache: { at: number; data: any[] } | null = null;
async function getCatalog() {
  if (catalogCache && Date.now() - catalogCache.at < 6 * 3600_000) return catalogCache.data;
  const r = await fetch(`${SITE}/data/dishes_index.json`);
  if (!r.ok) throw new Error('catalogo');
  const data = await r.json();
  catalogCache = { at: Date.now(), data: Array.isArray(data) ? data : [] };
  return catalogCache.data;
}

Deno.serve(async (req) => {
  const url = Deno.env.get('SUPABASE_URL'), anon = Deno.env.get('SUPABASE_ANON_KEY');
  const auth = req.headers.get('authorization') || '';
  const client = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  let uid = null;
  const out = await handle({ method: req.method, headers: (k) => req.headers.get(k), json: () => req.json() }, {
    env: Deno.env.toObject(),
    fetchImpl: fetch,
    getUser: async (token) => { const { data, error } = await client.auth.getUser(token); if (error || !data?.user) return null; uid = data.user.id; return { id: uid }; },
    takeQuota: async (userLimit, globalCap) => { const { data, error } = await client.rpc('ai_take_quota', { p_limit: userLimit, p_global: globalCap }); if (error) throw error; return data; },
    refundQuota: async () => { if (!uid) return; await admin.rpc('ai_refund_quota', { p_user: uid }); },
    getCatalog,
  });
  return new Response(out.body == null ? null : JSON.stringify(out.body), { status: out.status, headers: out.headers });
});
