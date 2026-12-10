// End-to-end: the site's admin gate (functions/_middleware.js) in front of the real API worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../backend/worker.js';
import { onRequest } from '../functions/_middleware.js';

const SITE = 'https://keytehipkins.com';
const API = 'https://api.test';
const KEY = 'k'.repeat(64);

function setup(t, pagesEnv = {}) {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['schema.sql', 'custom-galleries.sql', 'hd-images.sql', 'work-sections.sql', 'audit-log.sql'])
    sqlite.exec(readFileSync(new URL(`../backend/${file}`, import.meta.url), 'utf8'));
  const DB = { prepare(sql) {
    let args = [];
    const stmt = { bind(...values) { args = values; return stmt; }, async first() { return sqlite.prepare(sql).get(...args) || null; }, async all() { return { results: sqlite.prepare(sql).all(...args) }; }, async run() { return { meta: sqlite.prepare(sql).run(...args) }; } };
    return stmt;
  } };
  const apiEnv = { DB, ADMIN_PASSWORD: 'test-password-only', ADMIN_PROXY_KEY: KEY, ALLOWED_ORIGINS: SITE, CLOUDINARY_CLOUD_NAME: 'do3eq8jz9' };
  const served = [];
  const env = {
    ADMIN_PROXY_KEY: KEY, ADMIN_API_URL: API,
    ASSETS: { fetch: async req => { served.push(new URL(req.url).pathname); return new Response(`asset ${new URL(req.url).pathname}`, { headers: { 'Content-Type': 'text/plain' } }); } },
    ...pagesEnv
  };
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    assert.ok(String(url).startsWith(API), `unexpected outbound request to ${url}`);
    return worker.fetch(new Request(url, init), apiEnv);
  });
  let nextCalled = 0;
  const visit = (path, { method = 'GET', headers = {}, body, cookie } = {}) => onRequest({
    request: new Request(SITE + path, { method, headers: { 'CF-Connecting-IP': '203.0.113.9', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0', ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(body ? { body } : {}) }),
    env, next: async () => { nextCalled++; return new Response('public page'); }
  });
  return { sqlite, visit, served, env, apiEnv, nexts: () => nextCalled };
}
const form = fields => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
async function signIn(visit) {
  const response = await visit('/admin/login', { method: 'POST', headers: { Origin: SITE }, body: form({ password: 'test-password-only' }) });
  assert.equal(response.status, 303);
  const set = response.headers.get('Set-Cookie');
  return set.split(';')[0];
}

test('signed out: only a script-free sign-in page; every admin file is a 404', async t => {
  const { visit, served } = setup(t);
  const login = await visit('/admin/');
  assert.equal(login.status, 200);
  const html = await login.text();
  assert.match(html, /<form method="post" action="\/admin\/login">/);
  assert.doesNotMatch(html, /<script/i, 'sign-in page has no scripts');
  assert.match(login.headers.get('Content-Security-Policy'), /default-src 'none'/);
  assert.equal(login.headers.get('Cache-Control'), 'no-store');
  assert.equal(login.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  for (const path of ['/admin/admin.js', '/admin/admin.css', '/admin/photo-management.js', '/admin/image-preparation.js', '/admin/index.html', '/admin.html', '/admin.js', '/admin.css', '/admin-black-v3.css', '/admin/api/galleries', '/admin/anything'])
    assert.ok([401, 403, 404].includes((await visit(path)).status), `${path} must not be served`);
  assert.deepEqual(served, [], 'no admin asset was ever read while signed out');
  assert.equal((await visit('/admin')).status, 308);
});

test('sign in: wrong password, cross-site posts and good sign-in', async t => {
  const { visit, sqlite } = setup(t);
  const wrong = await visit('/admin/login', { method: 'POST', headers: { Origin: SITE }, body: form({ password: 'nope' }) });
  assert.equal(wrong.status, 401); assert.equal(wrong.headers.get('Set-Cookie'), null); assert.match(await wrong.text(), /Incorrect password/);
  const crossSite = await visit('/admin/login', { method: 'POST', headers: { Origin: 'https://evil.test' }, body: form({ password: 'test-password-only' }) });
  assert.equal(crossSite.status, 403); assert.equal(crossSite.headers.get('Set-Cookie'), null);
  const ok = await visit('/admin/login', { method: 'POST', headers: { Origin: SITE }, body: form({ password: 'test-password-only' }) });
  assert.equal(ok.status, 303); assert.equal(ok.headers.get('Location'), '/admin/');
  const set = ok.headers.get('Set-Cookie');
  assert.match(set, /^__Host-kh_admin=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=3600$/);
  // The real visitor's IP and device are what the audit log records, not the proxy's.
  const audit = sqlite.prepare("SELECT ip, user_agent FROM audit_log WHERE action = 'login ok'").get();
  assert.equal(audit.ip, '203.0.113.9'); assert.match(audit.user_agent, /Chrome/);
});

test('signed in: allow-listed files only, API relay needs same-site + header, logout ends the session', async t => {
  const { visit, served } = setup(t);
  const cookie = await signIn(visit);
  const page = await visit('/admin/', { cookie });
  assert.equal(page.status, 200); assert.equal(await page.text(), 'asset /admin/');
  assert.match(page.headers.get('Content-Security-Policy'), /script-src 'self'/);
  assert.equal((await visit('/admin/admin.js?v=20', { cookie })).status, 200);
  assert.equal((await visit('/admin/secret.txt', { cookie })).status, 404);
  assert.equal((await visit('/admin/index.html', { cookie })).status, 404);
  assert.deepEqual(served, ['/admin/', '/admin/admin.js']);

  const apiHeaders = { Origin: SITE, 'X-Admin-Request': '1' };
  assert.equal((await visit('/admin/api/galleries', { cookie })).status, 403, 'missing header');
  assert.equal((await visit('/admin/api/galleries', { cookie, headers: { Origin: 'https://evil.test', 'X-Admin-Request': '1' } })).status, 403, 'cross-site');
  assert.equal((await visit('/admin/api/galleries', { headers: apiHeaders })).status, 401, 'no cookie');
  assert.equal((await visit('/admin/api/admin-login', { cookie, headers: apiHeaders, method: 'POST' })).status, 404);
  assert.equal((await visit('/admin/api/galleries%2F..', { cookie, headers: apiHeaders })).status, 404);
  const list = await visit('/admin/api/galleries', { cookie, headers: apiHeaders });
  assert.equal(list.status, 200); assert.deepEqual(await list.json(), []);
  const created = await visit('/admin/api/photos', { cookie, method: 'POST', headers: { ...apiHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://res.cloudinary.com/do3eq8jz9/image/upload/a.jpg', description: 'Hi' }) });
  assert.equal(created.status, 201);
  const security = await (await visit('/admin/api/security', { cookie, headers: apiHeaders })).json();
  assert.ok(security.activity.some(a => a.action === 'POST /photos'));

  // Log out: cookie cleared, and the old token is dead on the server too.
  const out = await visit('/admin/logout', { cookie, method: 'POST', headers: { Origin: SITE } });
  assert.equal(out.status, 303); assert.match(out.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal((await visit('/admin/api/session', { cookie, headers: apiHeaders })).status, 401);
  const after = await visit('/admin/admin.js', { cookie });
  assert.equal(after.status, 404);
});

test('revoke-all signs every device out; other paths pass through; missing key fails closed', async t => {
  const { visit, nexts } = setup(t);
  const a = await signIn(visit), b = await signIn(visit);
  const apiHeaders = { Origin: SITE, 'X-Admin-Request': '1' };
  const revoke = await visit('/admin/api/sessions/revoke-all', { cookie: a, method: 'POST', headers: apiHeaders });
  assert.equal(revoke.status, 200); assert.match(revoke.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal((await visit('/admin/api/session', { cookie: b, headers: apiHeaders })).status, 401);
  assert.equal((await (await visit('/qantas-abc')).text()), 'public page');
  assert.equal(nexts(), 1);

  const off = setup(t, { ADMIN_PROXY_KEY: '' });
  assert.equal((await off.visit('/admin/')).status, 503);
});
