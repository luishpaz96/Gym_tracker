import { test, expect } from 'bun:test';
import { b64u, unb64u, encryptPayload, decryptPayload, generateVapid, vapidAuthHeader, verifyVapidJwt, sendPush, SUBJECT, MAX_PAYLOAD } from '../../supabase/functions/send-reminders/webpush.ts';

// Vector de prueba de RFC 8291 §5
const V = {
  plain: 'When I grow up, I want to be a watermelon',
  uaPub: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', uaPriv: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  asPub: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', asPriv: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw', auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  out: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};
test('RFC 8291 §5: el cifrado reproduce el vector exacto', async () => {
  const out = await encryptPayload(new TextEncoder().encode(V.plain), { p256dh: V.uaPub, auth: V.auth }, { ephemeral: { pub: unb64u(V.asPub), d: unb64u(V.asPriv) }, salt: unb64u(V.salt) });
  expect(b64u(out)).toBe(V.out);
});
test('RFC 8291 §5: se descifra el vector con la llave del navegador', async () => {
  const pt = await decryptPayload(unb64u(V.out), { pub: unb64u(V.uaPub), d: unb64u(V.uaPriv) }, unb64u(V.auth));
  expect(new TextDecoder().decode(pt)).toBe(V.plain);
});
test('ida y vuelta con llaves nuevas (salt y llave efímera aleatorios)', async () => {
  const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)); const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const msg = JSON.stringify({ title: 'Hoy toca: pierna', body: 'ñandú 🏋️' });
  const a = await encryptPayload(new TextEncoder().encode(msg), { p256dh: b64u(pub), auth: b64u(auth) }), b = await encryptPayload(new TextEncoder().encode(msg), { p256dh: b64u(pub), auth: b64u(auth) });
  expect(b64u(a)).not.toBe(b64u(b));
  expect(new TextDecoder().decode(await decryptPayload(a, { pub, d: unb64u(jwk.d!) }, auth))).toBe(msg);
});
test('payload ≤ 3 KB: se rechaza más grande', async () => {
  const sub = { p256dh: V.uaPub, auth: V.auth };
  await encryptPayload(new Uint8Array(MAX_PAYLOAD), sub);
  await expect(encryptPayload(new Uint8Array(MAX_PAYLOAD + 1), sub)).rejects.toThrow();
});
test('suscripción mal formada → error', async () => { await expect(encryptPayload(new Uint8Array(3), { p256dh: 'abc', auth: 'x' })).rejects.toThrow(); });
test('VAPID: JWT ES256 verificable con la llave pública, aud/sub/exp correctos', async () => {
  const keys = await generateVapid(); expect(unb64u(keys.publicKey).length).toBe(65);
  const h = await vapidAuthHeader('https://web.push.apple.com/abc/def?x=1', keys, 1_700_000_000);
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(h)!; expect(m[2]).toBe(keys.publicKey);
  const v = await verifyVapidJwt(m[1], keys.publicKey); expect(v.ok).toBe(true);
  expect(v.payload.aud).toBe('https://web.push.apple.com'); expect(v.payload.sub).toBe(SUBJECT); expect(v.payload.sub).not.toContain('@'); expect(v.payload.exp).toBe(1_700_000_000 + 12 * 3600);
  const other = await generateVapid(); expect((await verifyVapidJwt(m[1], other.publicKey)).ok).toBe(false);
  const head = JSON.parse(new TextDecoder().decode(unb64u(m[1].split('.')[0]))); expect(head).toEqual({ typ: 'JWT', alg: 'ES256' });
});
test('sendPush: cabeceras (TTL, Urgency, Content-Encoding) y cuerpo descifrable', async () => {
  const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)); const d = unb64u((await crypto.subtle.exportKey('jwk', k.privateKey)).d!); const auth = crypto.getRandomValues(new Uint8Array(16));
  const keys = await generateVapid(); let seen: any = null;
  const st = await sendPush({ endpoint: 'https://push.example/x', p256dh: b64u(pub), auth: b64u(auth) }, { title: 'hola' }, keys, (async (u: any, i: any) => { seen = { u, i }; return new Response(null, { status: 201 }); }) as any);
  expect(st).toBe(201); expect(seen.u).toBe('https://push.example/x'); const h = seen.i.headers;
  expect(h.TTL).toBe('86400'); expect(h.Urgency).toBe('normal'); expect(h['Content-Encoding']).toBe('aes128gcm'); expect(h.Authorization).toMatch(/^vapid t=.+, k=.+$/);
  expect(JSON.parse(new TextDecoder().decode(await decryptPayload(seen.i.body, { pub, d }, auth)))).toEqual({ title: 'hola' });
});
