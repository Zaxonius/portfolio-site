// Private admin area. Every request whose path starts with /admin is handled here, on the server:
//  - Signed out: /admin/ shows a plain sign-in form (no scripts, no admin code). Every other admin file is a 404.
//  - Signing in posts the password here; we pass it to the API and keep the session token in a
//    __Host- cookie that is HttpOnly (page scripts can never read it), Secure and SameSite=Strict.
//  - Signed in: the admin files are served, and /admin/api/* is relayed to the API with the token attached.
// The API only accepts admin requests carrying ADMIN_PROXY_KEY, a secret known to this site and the API
// alone, so the admin API can't be reached directly from the internet even with a stolen token.
const DEFAULT_API = 'https://photo-api-d1.keytehipkins.workers.dev';
const COOKIE = '__Host-kh_admin';
const SESSION_SECONDS = 3600;
// The only files the admin area serves (after sign-in). Anything else under /admin is a 404.
const FILES = new Set(['/admin/', '/admin/admin.js', '/admin/admin.css', '/admin/photo-management.js', '/admin/image-preparation.js']);

const SECURITY = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin', // never sent to other sites; same-site posts keep a real Origin
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
};
const APP_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data: https://res.cloudinary.com; connect-src 'self' blob:; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const LOGIN_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tokenFrom = request => request.headers.get('Cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})(?:;|$)`))?.[1] || '';
const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
const withHeaders = (response, extra = {}) => {
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries({ ...SECURITY, ...extra })) out.headers.set(k, v);
  return out;
};
const notFound = () => new Response('Not found.', { status: 404, headers: { ...SECURITY, 'Content-Type': 'text/plain; charset=utf-8' } });
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...SECURITY, 'Content-Type': 'application/json', ...extra } });
// Requests that change anything must come from a page on this same site.
function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (origin) return origin === url.origin;
  return request.headers.get('Sec-Fetch-Site') === 'same-origin';
}

function callApi(env, request, path, init = {}, token = '') {
  const headers = new Headers(init.headers);
  headers.set('X-Admin-Proxy', env.ADMIN_PROXY_KEY);
  headers.set('X-Admin-Client-IP', request.headers.get('CF-Connecting-IP') || '');
  headers.set('X-Admin-Client-Country', request.cf?.country || '');
  headers.set('X-Admin-Client-City', encodeURIComponent(request.cf?.city || ''));
  headers.set('X-Admin-Client-UA', (request.headers.get('User-Agent') || '').slice(0, 300));
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(`${env.ADMIN_API_URL || DEFAULT_API}${path}`, { ...init, headers, redirect: 'manual' });
}

function loginPage(message = '', status = 200, extra = {}) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Sign in | Admin</title><link rel="icon" type="image/svg+xml" href="/images/khfavicon.svg?v=1">
<style>
*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#05070c;color:#f4f6fb;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
body{display:grid;place-items:center;min-height:100vh;padding:24px}
main{width:min(380px,100%);padding:36px 32px;border:1px solid #ffffff1c;border-radius:18px;background:#0b0f18}
h1{margin:0 0 4px;font-size:1.5rem}p.sub{margin:0 0 26px;color:#9aa3b4;font-size:.92rem}
label{display:block;font-size:.85rem;color:#c5cbd8;margin-bottom:6px}
input{width:100%;padding:12px 14px;border-radius:10px;border:1px solid #ffffff2e;background:#05070c;color:#fff;font:inherit}
input:focus{outline:2px solid #fff;outline-offset:1px}
button{width:100%;margin-top:16px;padding:12px;border:0;border-radius:10px;background:#fff;color:#000;font:inherit;font-weight:600;cursor:pointer}
.msg{margin:16px 0 0;padding:10px 12px;border-radius:10px;background:#3a1418;color:#ffb4b4;font-size:.9rem}
a{color:#9aa3b4;font-size:.85rem}footer{margin-top:22px;text-align:center}
</style></head><body><main><h1>Admin</h1><p class="sub">Sign in to manage your website.</p>
<form method="post" action="/admin/login"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256" autofocus><button type="submit">Sign in</button></form>
${message ? `<p class="msg" role="alert">${escapeHtml(message)}</p>` : ''}<footer><a href="/">Back to website</a></footer></main></body></html>`;
  return new Response(html, { status, headers: { ...SECURITY, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': LOGIN_CSP, ...extra } });
}

async function admin(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === '/admin') return Response.redirect(`${url.origin}/admin/`, 308);
  if (!path.startsWith('/admin/')) return notFound(); // /admin.html, /admin.js, old copies: gone
  if (!env.ADMIN_PROXY_KEY || env.ADMIN_PROXY_KEY.length < 32) return new Response('Admin is not configured.', { status: 503, headers: { ...SECURITY, 'Content-Type': 'text/plain; charset=utf-8' } });
  const token = tokenFrom(request);

  if (path === '/admin/login') {
    if (request.method !== 'POST') return Response.redirect(`${url.origin}/admin/`, 303);
    if (!sameOrigin(request, url)) return loginPage('Please sign in from this page.', 403);
    let password = '';
    try { password = String((await request.formData()).get('password') || ''); } catch { /* empty */ }
    if (!password || password.length > 256) return loginPage('Enter your password.', 400);
    const response = await callApi(env, request, '/admin-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !/^[a-f0-9]{64}$/.test(data.token || '')) return loginPage(data.error || 'Could not sign in. Please try again.', response.status === 429 ? 429 : 401);
    return new Response(null, { status: 303, headers: { ...SECURITY, Location: '/admin/', 'Set-Cookie': cookie(data.token, SESSION_SECONDS) } });
  }

  if (path === '/admin/logout') {
    if (request.method !== 'POST' || !sameOrigin(request, url)) return notFound();
    if (token) await callApi(env, request, '/logout', { method: 'POST' }, token).catch(() => {});
    return new Response(null, { status: 303, headers: { ...SECURITY, Location: '/admin/', 'Set-Cookie': cookie('', 0) } });
  }

  if (path.startsWith('/admin/api/')) {
    const rest = path.slice('/admin/api'.length);
    if (!/^\/[A-Za-z0-9_\-/]+$/.test(rest) || rest.includes('//') || rest === '/admin-login') return json({ error: 'Not found.' }, 404);
    if (!sameOrigin(request, url) || request.headers.get('X-Admin-Request') !== '1') return json({ error: 'Not allowed.' }, 403);
    if (!token) return json({ error: 'Please sign in again.' }, 401);
    const init = { method: request.method, headers: {} };
    const type = request.headers.get('Content-Type');
    if (type) init.headers['Content-Type'] = type;
    if (!['GET', 'HEAD'].includes(request.method)) {
      if (Number(request.headers.get('Content-Length')) > 12 * 1024 * 1024) return json({ error: 'That file is too large.' }, 413);
      init.body = await request.arrayBuffer(); // largest admin upload (an HD image) is capped at 10 MB
      if (init.body.byteLength > 12 * 1024 * 1024) return json({ error: 'That file is too large.' }, 413);
    }
    const response = await callApi(env, request, rest + url.search, init, token);
    const signedOut = response.status === 401 || (rest === '/sessions/revoke-all' && response.ok);
    return withHeaders(new Response(response.body, { status: response.status, headers: { 'Content-Type': response.headers.get('Content-Type') || 'application/json' } }), signedOut ? { 'Set-Cookie': cookie('', 0) } : {});
  }

  // Pages and files: only for a live session.
  if (request.method !== 'GET' && request.method !== 'HEAD') return notFound();
  const signedIn = token && (await callApi(env, request, '/session', {}, token)).ok;
  if (!signedIn) {
    if (path !== '/admin/') return notFound();
    const expired = token || url.searchParams.has('expired');
    return loginPage(expired ? 'Your session has ended. Please sign in again.' : '', 200, token ? { 'Set-Cookie': cookie('', 0) } : {});
  }
  if (!FILES.has(path)) return notFound();
  const asset = await env.ASSETS.fetch(new Request(new URL(path + url.search, url.origin), { method: request.method }));
  if (!asset.ok) return notFound();
  return withHeaders(asset, { 'Content-Security-Policy': APP_CSP });
}

export async function onRequest(context) {
  const path = new URL(context.request.url).pathname;
  if (!path.startsWith('/admin')) return context.next();
  try { return await admin(context); }
  catch (error) {
    console.error('admin request failed', error?.message);
    return new Response('Admin is temporarily unavailable. Please try again.', { status: 503, headers: { ...SECURITY, 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}
