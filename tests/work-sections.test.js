import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../backend/worker.js';
import { parseEmbed, linkInput } from '../backend/work-sections.js';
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
  const env = { DB, ADMIN_PASSWORD: 'test-password-only', ADMIN_PROXY_KEY: 'p'.repeat(48), ALLOWED_ORIGINS: origin, CLOUDINARY_CLOUD_NAME: 'do3eq8jz9' };
  const request = (path, method = 'GET', body, token, source = origin) => worker.fetch(new Request(`https://example.test${path}`, { method, headers: { Origin: source, 'X-Admin-Proxy': 'p'.repeat(48), 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env);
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

test('work sections: social links add/list/validate/delete', async () => {
  const { request } = setup();
  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  const section = await (await request('/work-sections', 'POST', { title: 'ZaxTech' }, token)).json();

  // Invalid platform and non-https URLs are rejected.
  assert.equal((await request(`/work-sections/${section.id}/links`, 'POST', { platform: 'myspace', url: 'https://x.com/z' }, token)).status, 400);
  assert.equal((await request(`/work-sections/${section.id}/links`, 'POST', { platform: 'x', url: 'http://x.com/z' }, token)).status, 400);
  assert.equal((await request(`/work-sections/${section.id}/links`, 'POST', { platform: 'x', url: 'https://x.com/z', label: 'y'.repeat(41) }, token)).status, 400, 'label length capped');

  // Add two links; a signed-in session is required.
  assert.equal((await request(`/work-sections/${section.id}/links`, 'POST', { platform: 'youtube', url: 'https://www.youtube.com/@zaxtechnology' })).status, 401);
  const yt = await request(`/work-sections/${section.id}/links`, 'POST', { platform: 'youtube', url: 'https://www.youtube.com/@zaxtechnology' }, token);
  assert.equal(yt.status, 201);
  const ytLink = await yt.json();
  assert.equal(ytLink.platform, 'youtube');
  await request(`/work-sections/${section.id}/links`, 'POST', { platform: 'tiktok', url: 'https://www.tiktok.com/@zaxtech', label: 'TikTok' }, token);

  const list = await (await request('/work-sections')).json();
  assert.deepEqual(list[0].links.map(l => l.platform), ['youtube', 'tiktok']);
  assert.equal(list[0].links[1].label, 'TikTok');

  // Re-adding the same URL updates in place (no duplicate).
  await request(`/work-sections/${section.id}/links`, 'POST', { platform: 'youtube', url: 'https://www.youtube.com/@zaxtechnology', label: 'Subscribe' }, token);
  const relisted = await (await request('/work-sections')).json();
  assert.equal(relisted[0].links.length, 2);
  assert.equal(relisted[0].links.find(l => l.platform === 'youtube').label, 'Subscribe');

  // Delete a link.
  assert.equal((await request(`/work-sections/${section.id}/links/${ytLink.id}`, 'DELETE', undefined, token)).status, 200);
  assert.deepEqual((await (await request('/work-sections')).json())[0].links.map(l => l.platform), ['tiktok']);
});

test('work sections: embeds add/list/parse/delete and section cascade', async () => {
  const { request, sqlite } = setup();
  const { token } = await (await request('/admin-login', 'POST', { password: 'test-password-only' })).json();
  const section = await (await request('/work-sections', 'POST', { title: 'Feed' }, token)).json();

  // A signed-in session is required; unsupported and malformed links are rejected.
  assert.equal((await request(`/work-sections/${section.id}/embeds`, 'POST', { url: 'https://www.youtube.com/shorts/Y6SO87Yj_JE' })).status, 401);
  assert.equal((await request(`/work-sections/${section.id}/embeds`, 'POST', { url: 'https://example.com/post/1' }, token)).status, 400);
  assert.equal((await request(`/work-sections/${section.id}/embeds`, 'POST', { url: 'https://vm.tiktok.com/abc' }, token)).status, 400, 'short TikTok links rejected');

  const short = await request(`/work-sections/${section.id}/embeds`, 'POST', { url: 'https://www.youtube.com/shorts/Y6SO87Yj_JE' }, token);
  assert.equal(short.status, 201);
  const shortEmbed = await short.json();
  assert.equal(shortEmbed.platform, 'youtube');
  assert.equal(shortEmbed.ref, 'Y6SO87Yj_JE');
  await request(`/work-sections/${section.id}/embeds`, 'POST', { url: 'https://www.instagram.com/reel/CxyZ123/' }, token);
  await request(`/work-sections/${section.id}/embeds`, 'POST', { url: 'https://www.tiktok.com/@zaxtech/video/7412345678901234567' }, token);

  const list = await (await request('/work-sections')).json();
  assert.deepEqual(list[0].embeds.map(e => e.platform), ['youtube', 'instagram', 'tiktok']);

  // Delete one embed.
  assert.equal((await request(`/work-sections/${section.id}/embeds/${shortEmbed.id}`, 'DELETE', undefined, token)).status, 200);
  assert.equal((await (await request('/work-sections')).json())[0].embeds.length, 2);

  // Deleting the section removes its links and embeds too.
  await request(`/work-sections/${section.id}/links`, 'POST', { platform: 'x', url: 'https://x.com/zaxtech' }, token);
  assert.equal((await request(`/work-sections/${section.id}`, 'DELETE', undefined, token)).status, 200);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM work_section_embeds').get().n, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM work_section_links').get().n, 0);
  sqlite.close();
});

test('parseEmbed detects each platform; linkInput validates', () => {
  assert.deepEqual(parseEmbed('https://youtu.be/Y6SO87Yj_JE'), { platform: 'youtube', url: 'https://www.youtube.com/watch?v=Y6SO87Yj_JE', ref: 'Y6SO87Yj_JE' });
  assert.equal(parseEmbed('https://www.youtube.com/watch?v=Y6SO87Yj_JE').ref, 'Y6SO87Yj_JE');
  assert.equal(parseEmbed('https://www.youtube.com/shorts/Y6SO87Yj_JE').url, 'https://www.youtube.com/shorts/Y6SO87Yj_JE');
  assert.deepEqual(parseEmbed('https://instagram.com/p/CxyZ123/'), { platform: 'instagram', url: 'https://www.instagram.com/p/CxyZ123/', ref: 'CxyZ123' });
  assert.equal(parseEmbed('https://www.tiktok.com/@u/video/7412345678901234567').ref, '7412345678901234567');
  assert.equal(parseEmbed('https://www.twitch.tv/zaxtech').ref, 'channel:zaxtech');
  assert.equal(parseEmbed('https://clips.twitch.tv/SomeClipSlug').ref, 'clip:SomeClipSlug');
  assert.equal(parseEmbed('https://www.twitch.tv/videos/123456789').ref, 'video:123456789');
  assert.throws(() => parseEmbed('https://example.com/x'));
  assert.throws(() => parseEmbed('not a url'));
  assert.deepEqual(linkInput({ platform: 'Website', url: 'https://keytehipkins.com' }), { platform: 'website', url: 'https://keytehipkins.com/', label: '' });
  assert.throws(() => linkInput({ platform: 'nope', url: 'https://x.com' }));
  assert.throws(() => linkInput({ platform: 'x', url: 'ftp://x.com' }));
});
