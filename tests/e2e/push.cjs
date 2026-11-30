// Playwright: Cuenta → Notificaciones push con PushManager/Notification simulados y una función simulada.
// Uso (servidor en :8765): node tests/e2e/push.cjs
const pw = require('playwright');
const KEY = Buffer.alloc(65, 4).toString('base64url');
const fake = `(()=>{ window.__rpc=[]; window.__del=[];
const q=(t)=>{const o={select(){return o},order(){return o},limit(){return o},gte(){return o},eq(){return o},is(){return o},maybeSingle(){return o},upsert(){return o},delete(){window.__del.push(t);return o},
 then(res,rej){return Promise.resolve({data:t==='profiles'?[{user_id:'u1',unit:'kg',birth_year:1990,sex:'F',height_cm:165,goal_weight_kg:58,days_per_week:4,bodyweight:60}]:[],error:null}).then(res,rej)}};return o};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'tok123',user:{id:'u1',email:'a@b.mx'}}}}),onAuthStateChange:()=>({data:{subscription:{}}}),signOut:async()=>{}},from:q,rpc:async(n,a)=>{window.__rpc.push([n,a]);return {error:null}}})};})();`;
const stubs = `(()=>{ window.__perm=0; window.__sub=null; window.__fnCalls=[];
 let perm='default'; Object.defineProperty(navigator,'standalone',{value:window.__standalone===true||location.search.includes('standalone'),configurable:true});
 window.PushManager=function(){}; window.Notification={get permission(){return perm},requestPermission:async()=>{window.__perm++;perm='granted';return perm}};
 const reg={pushManager:{getSubscription:async()=>window.__sub,subscribe:async(o)=>{window.__opts=o;window.__sub={endpoint:'https://web.push.apple.com/abc',toJSON:()=>({keys:{p256dh:'P'.repeat(87),auth:'A'.repeat(22)}}),unsubscribe:async()=>{window.__sub=null;return true}};return window.__sub}}};
 Object.defineProperty(navigator,'serviceWorker',{value:{ready:Promise.resolve(reg),register:async()=>reg,addEventListener(){} },configurable:true}); })();`;
let fail = 0; const ok = (c, m) => { console.log(c ? 'OK  ' : 'FALLA', m); if (!c) fail++; };
(async () => {
  const b = await pw.chromium.launch();
  for (const variant of ['iphone-browser', 'standalone', 'offline']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL='https://x.supabase.co';export const SUPABASE_ANON_KEY='k';export const PHONE_AUTH_ENABLED=true;export const MIN_PASSWORD=10;export const APP_URL='http://localhost:8765/';export const isConfigured=()=>true;" }));
    await page.route('**/index.html*', async (r) => { const res = await r.fetch(); let t = await res.text(); t = t.replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '<script src="/fake-sb.js"></script>'); r.fulfill({ response: res, body: t }); });
    await page.route('**/fake-sb.js', (r) => r.fulfill({ contentType: 'text/javascript', body: fake }));
    const posts = [];
    await page.route('https://x.supabase.co/functions/v1/send-reminders', (r) => { const m = r.request().method(); if (m === 'GET') return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ publicKey: KEY }) }); posts.push([r.request().headers()['authorization'], r.request().postData()]); return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"sent":1}' }); });
    await page.addInitScript(stubs);
    await page.addInitScript(() => localStorage.setItem('gt_profile_u1', JSON.stringify({ unit: 'kg', birth_year: 1990, sex: 'F', height_cm: 165, goal_weight_kg: 58, days_per_week: 4, bodyweight: 60 })));
    await page.goto('http://localhost:8765/index.html' + (variant === 'iphone-browser' ? '' : '?standalone') + '#/cuenta');
    await page.waitForSelector('[data-testid=push-status]', { timeout: 8000 }).catch(async (e) => { console.log((await page.textContent('body')).slice(0, 400), errs); throw e; });
    const status = () => page.textContent('[data-testid=push-status]');
    if (variant === 'iphone-browser') {
      ok(/Compartir → Agregar a inicio/.test(await status()), 'iPhone en navegador: pide agregar a pantalla de inicio');
      ok(await page.locator('[data-testid=push-enable]').count() === 0, 'sin botón de activar');
    } else if (variant === 'standalone') {
      await page.waitForSelector('[data-testid=push-enable]');
      ok(await page.evaluate(() => window.__perm) === 0, 'el permiso NO se pidió al abrir Cuenta');
      await page.click('[data-testid=push-enable]'); await page.waitForSelector('[data-testid=push-test]');
      ok(await page.evaluate(() => window.__perm) === 1, 'el permiso se pidió una vez, al tocar');
      ok((await page.evaluate(() => window.__opts.userVisibleOnly)) === true, 'suscripción con userVisibleOnly');
      const rpc = await page.evaluate(() => window.__rpc.filter((x) => x[0] === 'register_push'));
      ok(rpc.length === 1 && rpc[0][1].p_endpoint === 'https://web.push.apple.com/abc' && rpc[0][1].p_tz.length > 2, 'register_push con endpoint y zona horaria');
      ok(/Activas/.test(await status()), 'estado: activas');
      await page.click('[data-testid=push-test]'); await page.waitForTimeout(400);
      ok(posts.length === 1 && posts[0][0] === 'Bearer tok123' && posts[0][1] === '{"action":"test"}', 'probar: POST con el JWT de la sesión');
      await page.screenshot({ path: require('os').tmpdir() + '/push_active.png' });
      await page.click('[data-testid=push-disable]'); await page.waitForSelector('[data-testid=push-enable]');
      ok(await page.evaluate(() => window.__sub === null && window.__del.includes('push_subscriptions')), 'desactivar: borra la fila y la suscripción');
    } else {
      await page.waitForSelector('[data-testid=push-enable]');
      await ctx.setOffline(true); await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }));
      await page.click('[data-testid=push-enable]'); await page.waitForTimeout(300);
      ok(/Sin conexión/.test(await status()), 'sin red: mensaje claro');
      ok(await page.evaluate(() => window.__perm) === 0, 'sin red no se pide permiso');
    }
    const body = await page.textContent('body'); ok(!/\bnull\b|undefined/.test(body), variant + ': sin "null"/"undefined" visibles');
    ok(errs.length === 0, variant + ': sin errores de página ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); process.exit(fail ? 1 : 0);
})();
