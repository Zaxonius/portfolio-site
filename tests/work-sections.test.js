import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../backend/worker.js';
const origin = 'http://localhost:8080';
function setup() {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['schema.sql', 'custom-galleries.sql', 'hd-images.sql', 'work-sections.sql', 'audit-log.sql'])
    sqlite.exec(readFileSync(new URL(`../backend/${file}`, import.meta.url), 'utf8'));
  const DB = { prepare(sql) {
    let args = [];
    const stmt = { bind(...values) { args = values; return stmt; }, async first() { return sqlite.prepare(sql).get(...args) || null; }, async all() { return { results: sqlite.prepare(sql).all(...args) }; }, async run() { return { meta: sqlite.prepare(sql).run(...args) }; } };
    return stmt;
  } };
  const env = { DB, ADMIN_PASSWORD: 'test-password-only', ALLOWED_ORIGINS: origin, CLOUDINARY_CLOUD_NAME: 'do3eq8jz9' };
  const request = (path, method = 'GET', body, token, source = origin) => worker.fetch(new Request(`https://example.test${path}`, { method, headers: { Origin: source, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env);
  return { request, sqlite };
}
const image = slug => `https://res.cloudinary.com/do3eq8jz9/image/upload/${slug}.jpg`;

test('work sections: public listing, admin create/add/delete, and isolation from galleries', async () => {
  const { request, sqlite } = setup();
  // Public can read the (empty) list; nobody can write without signing in.
  const emptyResponse = await request('/work-sections');
  assert.equal(emptyResponse.status, 200);
  assert.deepEqual(await emptyResponse.json(), []);
  assert.equal((await request('/work-sections', 'POST', { title: 'Weddings' })).status, 401);

  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();

  // Title validation.
  for (const title of ['', '   ', 'x'.repeat(81)]) assert.equal((await request('/work-sections', 'POST', { title }, token)).status, 400);
  assert.equal((await request('/work-sections', 'POST', { title: 'ok', tag: 'y'.repeat(161) }, token)).status, 400, 'tag length is capped');

  // Create a section with an optional tag.
  const created = await request('/work-sections', 'POST', { title: 'Weddings', tag: 'Shot on film' }, token);
  assert.equal(created.status, 201);
  const section = await created.json();
  assert.equal(section.title, 'Weddings');
  assert.equal(section.tag, 'Shot on film');
  assert.deepEqual(section.photos, []);

  // Add images; only Cloudinary URLs from the right account are accepted.
  assert.equal((await request(`/work-sections/${section.id}/photos`, 'POST', { url: 'https://evil.example/x.jpg' }, token)).status, 400);
  const a = await request(`/work-sections/${section.id}/photos`, 'POST', { url: image('a') }, token);
  assert.equal(a.status, 201);
  const photoA = await a.json();
  await request(`/work-sections/${section.id}/photos`, 'POST', { url: image('b') }, token);
  // Re-adding the same URL is idempotent (retry-safe), not a duplicate.
  const retry = await request(`/work-sections/${section.id}/photos`, 'POST', { url: image('a') }, token);
  assert.equal(retry.status, 201);
  assert.equal((await retry.json()).id, photoA.id);

  // Adding images needs a session.
  assert.equal((await request(`/work-sections/${section.id}/photos`, 'POST', { url: image('c') })).status, 401);

  // Public listing now shows the section and its two images, in upload order.
  const list = await (await request('/work-sections')).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Weddings');
  assert.deepEqual(list[0].photos.map(p => p.url), [image('a'), image('b')]);

  // Editing the title/tag.
  assert.equal((await request(`/work-sections/${section.id}`, 'PATCH', { title: 'Wedding days', tag: '' }, token)).status, 200);
  assert.equal((await (await request('/work-sections')).json())[0].title, 'Wedding days');

  // Remove one image.
  assert.equal((await request(`/work-sections/${section.id}/photos/${photoA.id}`, 'DELETE', undefined, token)).status, 200);
  assert.deepEqual((await (await request('/work-sections')).json())[0].photos.map(p => p.url), [image('b')]);

  // These records never leak into the public gallery API.
  assert.equal((await (await request('/photos')).json()).length, 0);

  // Delete the whole section (and its remaining images).
  assert.equal((await request(`/work-sections/${section.id}`, 'DELETE', undefined, token)).status, 200);
  assert.deepEqual(await (await request('/work-sections')).json(), []);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM work_section_photos').get().n, 0, 'images are removed with the section');

  // A missing section 404s rather than erroring.
  assert.equal((await request('/work-sections/nope/photos', 'POST', { url: image('a') }, token)).status, 404);
  sqlite.close();
});
