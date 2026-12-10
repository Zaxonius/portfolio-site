import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker, { validatePhoto } from '../backend/worker.js';
const origin = 'http://localhost:8080';
function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../backend/schema.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../backend/custom-galleries.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../backend/hd-images.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../backend/work-sections.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../backend/audit-log.sql', import.meta.url), 'utf8'));
  const DB = { prepare(sql) {
    let args = [];
    const stmt = { bind(...values) { args = values; return stmt; }, async first() { return sqlite.prepare(sql).get(...args) || null; }, async all() { return { results: sqlite.prepare(sql).all(...args) }; }, async run() { return { meta: sqlite.prepare(sql).run(...args) }; } };
    return stmt;
  } };
  const env = { DB, ADMIN_PASSWORD: 'test-password-only', ADMIN_PROXY_KEY: 'p'.repeat(48), ALLOWED_ORIGINS: origin, CLOUDINARY_CLOUD_NAME: 'do3eq8jz9' };
  const request = (path, method = 'GET', body, token, source = origin) => worker.fetch(new Request(`https://example.test${path}`, { method, headers: { Origin: source, 'X-Admin-Proxy': 'p'.repeat(48), 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env);
  return { request, sqlite, env };
}
const photo = { url: 'https://res.cloudinary.com/do3eq8jz9/image/upload/test.jpg', description: "A bird's portrait <script>", gallery: 'wildlife' };
test('custom galleries are admin-created, link-only and isolated from public categories', async () => {
  const { request, sqlite } = setup();
  assert.equal((await request('/galleries')).status, 401);
  assert.equal((await request('/galleries', 'POST', { name: 'Qantas' })).status, 401);
  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  for (const name of ['Admin', 'images', '   ', 'x'.repeat(81), '!!!']) assert.equal((await request('/galleries', 'POST', { name }, token)).status, 400);
  const created = await request('/galleries', 'POST', { name: 'Qantas 2026' }, token); assert.equal(created.status, 201); const q = (await created.json()).slug; assert.match(q, /^qantas-2026-[a-z2-9]{8}$/, 'private links end in a random code');
  assert.equal((await request('/galleries', 'POST', { name: 'qantas 2026' }, token)).status, 409);
  assert.equal((await request('/galleries/qantas-2026')).status, 404, 'the bare name is not a link');
  const pq = (await (await request('/galleries', 'POST', { name: 'Photos Qantas' }, token)).json()).slug;
  assert.equal((await request('/galleries/' + pq)).status, 200);
  assert.equal((await request('/galleries/missing')).status, 404);
  const empty = await (await request(`/galleries/${q}`)).json(); assert.equal(empty.gallery.name, 'Qantas 2026'); assert.equal(empty.photos.length, 0);
  const an = (await (await request('/galleries', 'POST', { name: 'Another' }, token)).json()).slug;
  assert.equal((await request(`/galleries/${q}/photos`, 'POST', photo)).status, 401);
  const saved = await request(`/galleries/${q}/photos`, 'POST', { url: photo.url, description: photo.description }, token); assert.equal(saved.status, 201); const customPhoto = await saved.json(); assert.ok(!('gallery' in customPhoto));
  const retry = await (await request(`/galleries/${q}/photos`, 'POST', photo, token)).json(); assert.equal(retry.id, customPhoto.id);
  assert.equal((await (await request('/photos')).json()).length, 0);
  assert.equal((await (await request(`/galleries/${an}`)).json()).photos.length, 0);
  assert.equal((await request(`/galleries/${an}/photos/${customPhoto.id}`, 'PATCH', { description: 'Wrong gallery' }, token)).status, 404);
  assert.equal((await request(`/galleries/${q}/photos/${customPhoto.id}`, 'PATCH', { description: 'New caption' }, token)).status, 200);
  assert.equal((await (await request(`/galleries/${q}`)).json()).photos[0].description, 'New caption');
  await request('/photos', 'POST', photo, token); assert.equal((await (await request('/photos')).json()).length, 1);
  assert.equal((await request(`/galleries/${q}/photos/${customPhoto.id}`, 'DELETE', undefined, token)).status, 200);
  assert.equal((await (await request(`/galleries/${q}`)).json()).photos.length, 0);
  assert.equal((await (await request('/photos')).json()).length, 1);
  sqlite.close();
});
test('login, photo CRUD, idempotent publishing and logout use the real SQLite schema', async () => {
  const { request, sqlite } = setup();
  assert.equal((await request('/photos', 'POST', photo)).status, 401);
  assert.equal((await request('/admin-login', 'POST', { password: 'wrong' })).status, 401);
  const login = await request('/admin-login', 'POST', { password: 'test-password-only' }); assert.equal(login.status, 200);
  const { token } = await login.json(); assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal((await request('/session', 'GET', undefined, token)).status, 200);
  const created = await request('/photos', 'POST', photo, token); assert.equal(created.status, 201); const record = await created.json();
  assert.equal((await request('/photos', 'POST', photo, token)).status, 201);
  assert.equal((await (await request('/photos?gallery=wildlife')).json()).length, 1);
  assert.equal((await (await request('/photos?gallery=sport')).json()).length, 0);
  const updated = await request(`/photos/${record.id}`, 'PATCH', { description: 'Changed caption', gallery: 'sport' }, token); assert.equal(updated.status, 200);
  assert.equal((await (await request('/photos?gallery=sport')).json())[0].description, 'Changed caption');
  assert.equal((await request(`/photos/${record.id}`, 'DELETE', undefined, token)).status, 200);
  assert.equal((await request(`/photos/${record.id}`, 'DELETE', undefined, token)).status, 404);
  assert.equal((await request('/logout', 'POST', undefined, token)).status, 200);
  assert.equal((await request('/photos', 'POST', photo, token)).status, 401);
  sqlite.close();
});
test('invalid gallery and untrusted origins are rejected', async () => {
  const { request, sqlite } = setup();
  assert.equal((await request('/photos?gallery=bad')).status, 400);
  assert.equal((await request('/admin-login', 'POST', { password: 'test-password-only' }, undefined, 'https://evil.test')).status, 403);
  const response = await request('/photos', 'OPTIONS'); assert.equal(response.status, 204); assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
  sqlite.close();
});
test('login brute force is limited and expired sessions cannot write', async () => {
  const { request, sqlite } = setup();
  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  sqlite.exec('UPDATE sessions SET expires_at = 0');
  assert.equal((await request('/photos', 'POST', photo, token)).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await request('/admin-login', 'POST', { password: 'wrong' })).status, 401);
  assert.equal((await request('/admin-login', 'POST', { password: 'test-password-only' })).status, 429);
  sqlite.close();
});
test('photo validation rejects foreign URLs and oversized captions', () => {
  assert.throws(() => validatePhoto({ ...photo, url: 'javascript:alert(1)' }, 'do3eq8jz9'));
  assert.throws(() => validatePhoto({ ...photo, url: 'https://res.cloudinary.com/another/image/upload/a.jpg' }, 'do3eq8jz9'));
  assert.throws(() => validatePhoto({ ...photo, description: 'x'.repeat(501) }, 'do3eq8jz9'));
  assert.throws(() => validatePhoto({ ...photo, gallery: "wildlife'; DROP TABLE photos" }, 'do3eq8jz9'));
});

test('public photos can be published and edited without a category', async () => {
  const { request, sqlite } = setup();
  try {
    const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
    const created = await request('/photos', 'POST', { url: photo.url, description: 'Anywhere, any subject' }, token);
    assert.equal(created.status, 201);
    const record = await created.json();
    assert.equal((await (await request('/photos')).json())[0].id, record.id);
    const updated = await request(`/photos/${record.id}`, 'PATCH', { description: 'Updated description' }, token);
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).description, 'Updated description');
  } finally { sqlite.close(); }
});


test('retired public category names are available for private galleries', async () => {
  const { request, sqlite } = setup();
  try {
    const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
    for (const name of ['Wildlife', 'Sport', 'Motorsport', 'Other']) {
      const created = await request('/galleries', 'POST', { name }, token);
      assert.equal(created.status, 201);
      const gallery = await created.json();
      assert.ok(gallery.slug.startsWith(name.toLowerCase() + '-'));
      const page = await request('/galleries/' + gallery.slug);
      assert.equal(page.status, 200);
      assert.equal((await page.json()).gallery.name, name);
      assert.equal((await request('/galleries', 'POST', { name }, token)).status, 409);
    }
    for (const name of ['Admin', 'Work', 'Gallery', 'Images', 'Photos']) {
      assert.equal((await request('/galleries', 'POST', { name }, token)).status, 400);
    }
  } finally { sqlite.close(); }
});

test('HD images are admin-created, link-only, and never clash with gallery links', async () => {
  const { request, sqlite } = setup();
  const url = 'https://res.cloudinary.com/do3eq8jz9/image/upload/v1/hd-sunrise.jpg';
  assert.equal((await request('/hd')).status, 401);
  assert.equal((await request('/hd', 'POST', { title: 'Sunrise', url })).status, 401);
  assert.equal((await request('/hd/sunrise', 'DELETE')).status, 401);
  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  for (const title of ['Admin', 'hd', '   ', 'x'.repeat(81), '!!!']) assert.equal((await request('/hd', 'POST', { title, url }, token)).status, 400);
  assert.equal((await request('/hd', 'POST', { title: 'Sunrise', url: 'https://example.com/x.jpg' }, token)).status, 400);
  const created = await request('/hd', 'POST', { title: 'Bathurst Sunrise', url }, token); assert.equal(created.status, 201);
  const image = await created.json(); assert.match(image.slug, /^bathurst-sunrise-[a-z2-9]{8}$/); assert.equal(image.title, 'Bathurst Sunrise');
  assert.equal((await (await request('/hd', 'POST', { title: 'Bathurst Sunrise', url }, token)).json()).id, image.id, 'retry returns the same image');
  const publicRead = await request(`/hd/${image.slug}`, 'GET', undefined, undefined, 'https://anyone.example');
  assert.equal(publicRead.status, 200); assert.equal(publicRead.headers.get('Access-Control-Allow-Origin'), '*');
  assert.deepEqual(Object.keys((await publicRead.json()).image).sort(), ['created_at', 'slug', 'title', 'url']);
  assert.equal((await request('/hd/missing')).status, 404);
  assert.equal((await (await request('/hd', 'GET', undefined, token)).json()).length, 1);
  assert.equal((await (await request('/photos')).json()).length, 0, 'HD images stay off the public website');
  const other = await (await request('/hd', 'POST', { title: 'Bathurst Sunrise', url: url.replace('sunrise', 'other') }, token)).json();
  assert.notEqual(other.slug, image.slug, 'same title, different photo: its own link');
  assert.equal((await request(`/hd/${image.slug}`, 'DELETE', undefined, token)).status, 200);
  assert.equal((await request(`/hd/${image.slug}`)).status, 404);
  sqlite.close();
});
test('HD uploads require a signed-in admin and a JPEG under 10 MB', async () => {
  const { request, env } = setup();
  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  const upload = (file, auth = token) => { const form = new FormData(); form.set('file', file); return worker.fetch(new Request('https://example.test/hd-uploads', { method: 'POST', headers: { Origin: origin, 'X-Admin-Proxy': 'p'.repeat(48), ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: form }), env); };
  assert.equal((await upload(new File([new Uint8Array(10)], 'a.jpg', { type: 'image/jpeg' }), '')).status, 401);
  assert.equal((await upload(new File([new Uint8Array(10)], 'a.png', { type: 'image/png' }))).status, 400);
  assert.equal((await upload(new File([new Uint8Array(11 * 1024 * 1024)], 'a.jpg', { type: 'image/jpeg' }))).status, 413);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { assert.match(String(url), /api\.cloudinary\.com/); assert.equal(init.body.get('file').size, 3 * 1024 * 1024); return Response.json({ secure_url: 'https://res.cloudinary.com/do3eq8jz9/image/upload/v1/big.jpg', width: 4000, height: 2667, bytes: 3145728 }); };
  try {
    const response = await upload(new File([new Uint8Array(3 * 1024 * 1024)], 'a.jpg', { type: 'image/jpeg' }));
    assert.equal(response.status, 201); assert.equal((await response.json()).width, 4000);
    globalThis.fetch = async () => Response.json({ error: { message: 'Image exceeds maximum megapixels' } }, { status: 400 });
    const rejected = await upload(new File([new Uint8Array(1024)], 'a.jpg', { type: 'image/jpeg' }));
    assert.equal(rejected.status, 502); assert.match((await rejected.json()).error, /maximum megapixels/);
  } finally { globalThis.fetch = originalFetch; }
});

test('uploads are signed when the Cloudinary API secret is configured', async () => {
  const { signUpload } = await import('../backend/cloudinary.js');
  // Cloudinary's documented example: sorted params joined with &, secret appended, SHA-1.
  assert.equal(await signUpload({ timestamp: '1315060510', public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' }, 'abcd'), 'bfd09f95f331f558cbd1320e67aa8d488770583e');
  const { uploadToCloudinary } = await import('../backend/cloudinary.js');
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(init.body); return new Response('{}'); };
  try {
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    await uploadToCloudinary({ CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_UPLOAD_PRESET: 'p' }, file);
    await uploadToCloudinary({ CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_UPLOAD_PRESET: 'p', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' }, file);
  } finally { globalThis.fetch = realFetch; }
  assert.equal(sent[0].get('signature'), null);
  assert.equal(sent[1].get('api_key'), 'k'); assert.match(sent[1].get('signature'), /^[a-f0-9]{40}$/); assert.equal(sent[1].get('upload_preset'), 'p');
});

test('weak admin passwords are refused and changing the password signs everyone out', async () => {
  const { request, env, sqlite } = setup();
  try {
    const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
    assert.equal((await request('/session', 'GET', undefined, token)).status, 200);
    env.ADMIN_PASSWORD = 'a-brand-new-password';
    assert.equal((await request('/session', 'GET', undefined, token)).status, 401, 'old sessions stop working');
    assert.equal((await request('/photos', 'POST', photo, token)).status, 401);
    env.ADMIN_PASSWORD = '0000';
    assert.equal((await request('/admin-login', 'POST', { password: '0000' })).status, 503, 'short passwords cannot log in');
  } finally { sqlite.close(); }
});

test('sign-ins and changes are recorded', async () => {
  const { request, sqlite } = setup();
  try {
    await request('/admin-login', 'POST', { password: 'wrong' });
    const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
    await request('/photos', 'POST', photo, token);
    await request('/photos', 'POST', photo); // no token: rejected with no database write at all
    await request('/photos', 'POST', photo, 'f'.repeat(64)); // a presented but invalid token is recorded
    assert.deepEqual(sqlite.prepare('SELECT action FROM audit_log ORDER BY id').all().map(r => r.action), ['login failed', 'login ok', 'POST /photos', 'refused POST /photos']);
  } finally { sqlite.close(); }
});

test('wrong passwords from many places lock login for an hour', async () => {
  const { request, sqlite, env } = setup();
  try {
    for (let i = 0; i < 15; i++) sqlite.prepare("INSERT INTO audit_log(action, ip) VALUES ('login failed', ?)").run('ip' + i);
    assert.equal((await request('/admin-login', 'POST', { password: 'test-password-only' })).status, 429);
  } finally { sqlite.close(); }
});
test('admin API is invisible without the site proxy key, even with a valid token', async () => {
  const { request, sqlite, env } = setup();
  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  const direct = (path, method = 'GET', headers = {}, body) => worker.fetch(new Request(`https://example.test${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), env);
  for (const [path, method, body] of [['/session', 'GET'], ['/galleries', 'GET'], ['/photos', 'POST', photo], ['/security', 'GET'], ['/admin-login', 'POST', { password: 'test-password-only' }], ['/work-sections', 'POST', { title: 'x' }]]) {
    assert.equal((await direct(path, method, {}, body)).status, 404, `${method} ${path} without key`);
    assert.equal((await direct(path, method, { 'X-Admin-Proxy': 'q'.repeat(48) }, body)).status, 404, `${method} ${path} wrong key`);
  }
  // Public pages still work directly.
  assert.equal((await direct('/photos')).status, 200);
  assert.equal((await direct('/work-sections')).status, 200);
  // A missing or short proxy key on the server disables admin entirely (fail closed).
  for (const key of [undefined, 'short']) {
    env.ADMIN_PROXY_KEY = key;
    assert.equal((await direct('/session', 'GET', { 'X-Admin-Proxy': key || '' })).status, 404);
  }
  sqlite.close();
});
test('security endpoint lists activity; revoke-all signs every device out', async () => {
  const { request, sqlite } = setup();
  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  const { token: other } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  const info = await (await request('/security', 'GET', undefined, token)).json();
  assert.equal(info.activeSessions, 2);
  assert.ok(info.activity.some(a => a.action === 'login ok'));
  assert.equal((await request('/sessions/revoke-all', 'POST', undefined, token)).status, 200);
  assert.equal((await request('/session', 'GET', undefined, other)).status, 401);
  assert.equal((await request('/session', 'GET', undefined, token)).status, 401);
  sqlite.close();
});
