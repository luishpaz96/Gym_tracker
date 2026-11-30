// Web Push sin dependencias (solo WebCrypto): cifrado aes128gcm (RFC 8291) y firma VAPID ES256 (RFC 8292).
export const b64u = (b: Uint8Array): string => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = (s: string): Uint8Array => { const t = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4); const r = atob(t); const o = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; };
const enc = new TextEncoder();
const cat = (...a: Uint8Array[]): Uint8Array => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
export const SUBJECT = 'https://luishpaz96.github.io/Gym_tracker/'; // nunca el correo del usuario
export const MAX_PAYLOAD = 3072;

export interface VapidKeys { publicKey: string; privateJwk: JsonWebKey }
export async function generateVapid(): Promise<VapidKeys> {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey));
  return { publicKey: b64u(pub), privateJwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
}
export async function vapidAuthHeader(endpoint: string, keys: VapidKeys, nowSec = Math.floor(Date.now() / 1000), subject = SUBJECT): Promise<string> {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: nowSec + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`))); // r||s (64 bytes), formato JWS
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.publicKey}`;
}
export async function verifyVapidJwt(jwt: string, publicKeyB64u: string): Promise<{ ok: boolean; payload: any }> {
  const [h, p, s] = jwt.split('.');
  const key = await crypto.subtle.importKey('raw', unb64u(publicKeyB64u), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64u(s), enc.encode(`${h}.${p}`));
  return { ok, payload: JSON.parse(new TextDecoder().decode(unb64u(p))) };
}

const hkdf = async (ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> => {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
};
const ecJwk = (pub: Uint8Array, d?: Uint8Array): JsonWebKey => ({ kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ...(d ? { d: b64u(d) } : {}), ext: true });

export interface Sub { p256dh: string; auth: string }
// opts.ephemeral / opts.salt solo para el vector de prueba del RFC 8291 §5.
export async function encryptPayload(plain: Uint8Array, sub: Sub, opts: { ephemeral?: { pub: Uint8Array; d: Uint8Array }; salt?: Uint8Array } = {}): Promise<Uint8Array> {
  if (plain.length > MAX_PAYLOAD) throw new Error('payload demasiado grande');
  const ua = unb64u(sub.p256dh), authSecret = unb64u(sub.auth);
  if (ua.length !== 65 || ua[0] !== 4 || authSecret.length !== 16) throw new Error('suscripción no válida');
  let asPub: Uint8Array, asPriv: CryptoKey;
  if (opts.ephemeral) { asPub = opts.ephemeral.pub; asPriv = await crypto.subtle.importKey('jwk', ecJwk(asPub, opts.ephemeral.d), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']); }
  else { const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); asPub = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)); asPriv = k.privateKey; }
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPriv, 256));
  const ikm = await hkdf(ecdh, authSecret, cat(enc.encode('WebPush: info\0'), ua, asPub), 32);
  const salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, cat(plain, new Uint8Array([2])))); // delimitador del último registro
  const rs = new Uint8Array([0, 0, 0x10, 0]); // 4096
  return cat(salt, rs, new Uint8Array([65]), asPub, ct);
}
// Descifrado (lo hace el navegador; aquí para probar la ida y vuelta y el vector del RFC).
export async function decryptPayload(body: Uint8Array, uaPriv: { pub: Uint8Array; d: Uint8Array }, authSecret: Uint8Array): Promise<Uint8Array> {
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  const priv = await crypto.subtle.importKey('jwk', ecJwk(uaPriv.pub, uaPriv.d), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, priv, 256));
  const ikm = await hkdf(ecdh, authSecret, cat(enc.encode('WebPush: info\0'), uaPriv.pub, asPub), 32);
  const cek = await hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aes, ct));
  let end = pt.length; while (end > 0 && pt[end - 1] === 0) end--; // quita relleno y el delimitador 0x02
  return pt.slice(0, end - 1);
}

// Envía un aviso a una suscripción. Devuelve el status HTTP del servicio push (201 = aceptado; 404/410 = suscripción muerta).
export async function sendPush(sub: Sub & { endpoint: string }, payload: unknown, keys: VapidKeys, fetchImpl: typeof fetch = fetch): Promise<number> {
  const body = await encryptPayload(enc.encode(JSON.stringify(payload)), sub);
  const r = await fetchImpl(sub.endpoint, { method: 'POST', headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal', Authorization: await vapidAuthHeader(sub.endpoint, keys) }, body });
  try { await r.arrayBuffer(); } catch { /* sin cuerpo */ }
  return r.status;
}
