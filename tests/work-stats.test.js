import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../backend/worker.js';
import { parseYouTubeChannel, formatCount, pickTopStats } from '../backend/work-stats.js';

function setup(extraEnv = {}) {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['schema.sql', 'custom-galleries.sql', 'hd-images.sql', 'work-sections.sql', 'audit-log.sql'])
    sqlite.exec(readFileSync(new URL(`../backend/${file}`, import.meta.url), 'utf8'));
  const DB = { prepare(sql) {
    let args = [];
    const stmt = { bind(...values) { args = values; return stmt; }, async first() { return sqlite.prepare(sql).get(...args) || null; }, async all() { return { results: sqlite.prepare(sql).all(...args) }; }, async run() { return { meta: sqlite.prepare(sql).run(...args) }; } };
    return stmt;
  } };
  const env = { DB, ADMIN_PASSWORD: 'test-password-only', ALLOWED_ORIGINS: 'http://localhost:8080', ...extraEnv };
  const stats = () => worker.fetch(new Request('https://example.test/work-stats', { headers: { Origin: 'https://keytehipkins.com' } }), env);
  return { sqlite, stats };
}

test('parseYouTubeChannel', () => {
  assert.deepEqual(parseYouTubeChannel('https://www.youtube.com/@zaxtechnology'), { type: 'handle', value: 'zaxtechnology' });
  assert.deepEqual(parseYouTubeChannel('https://m.youtube.com/@zax/videos'), { type: 'handle', value: 'zax' });
  assert.deepEqual(parseYouTubeChannel('https://youtube.com/channel/UCabcdefghijklmnop'), { type: 'id', value: 'UCabcdefghijklmnop' });
  assert.deepEqual(parseYouTubeChannel('https://www.youtube.com/c/SomeName'), { type: 'name', value: 'SomeName' });
  assert.equal(parseYouTubeChannel('https://www.youtube.com/watch?v=abc'), null);
  assert.equal(parseYouTubeChannel('https://evil.com/@zax'), null);
  assert.equal(parseYouTubeChannel('not a url'), null);
});

test('formatCount', () => {
  assert.equal(formatCount(532), '532');
  assert.equal(formatCount(1234), '1.2K');
  assert.equal(formatCount(12345), '12.3K');
  assert.equal(formatCount(500000), '500K');
  assert.equal(formatCount(1100000), '1.1M');
  assert.equal(formatCount(2000000), '2M');
  assert.equal(formatCount(123456789), '123M');
  assert.equal(formatCount(2500000000), '2.5B');
});

test('pickTopStats keeps the 3 biggest, skipping empty ones', () => {
  const top = pickTopStats([{ label: 'Videos', value: 120 }, { label: 'Total views', value: 5e6 }, { label: 'Subscribers', value: 40000 }, { label: 'Most viewed', value: 1.1e6 }, { label: 'Bad', value: NaN }]);
  assert.deepEqual(top.map(s => s.label), ['Total views', 'Most viewed', 'Subscribers']);
  assert.deepEqual(top.map(s => s.display), ['5M', '1.1M', '40K']);
});

test('/work-stats: no key -> empty; live fetch, cache reuse, stale fallback', async t => {
  const noKey = setup();
  assert.deepEqual(await (await noKey.stats()).json(), {});

  const { sqlite, stats } = setup({ YOUTUBE_API_KEY: 'test-key-only' });
  sqlite.exec(`INSERT INTO work_sections(id, title) VALUES ('zax','ZaxTech'),('mind','Mind Games');
    INSERT INTO work_section_links(id, section_id, platform, url) VALUES ('l1','zax','youtube','https://www.youtube.com/@zaxtechnology'),('l2','zax','tiktok','https://www.tiktok.com/@zax'),('l3','mind','instagram','https://instagram.com/mind');`);
  let calls = 0, fail = false;
  t.mock.method(globalThis, 'fetch', async url => {
    calls++;
    if (fail) return new Response('quota', { status: 403 });
    const u = new URL(url);
    assert.equal(u.searchParams.get('key'), 'test-key-only');
    const body = u.pathname.endsWith('/channels') ? { items: [{ id: 'UCzax', statistics: { subscriberCount: '41000', viewCount: '5200000', videoCount: '180', hiddenSubscriberCount: false } }] }
      : u.pathname.endsWith('/search') ? { items: [{ id: { videoId: 'vid1' } }] }
      : { items: [{ statistics: { viewCount: '1100000' } }] };
    return Response.json(body);
  });
  const first = await (await stats()).json();
  assert.deepEqual(Object.keys(first), ['zax'], 'only sections with a YouTube link get stats');
  assert.deepEqual(first.zax.map(s => `${s.display} ${s.label}`), ['5.2M Total views', '1.1M Most viewed', '41K Subscribers']);
  assert.equal(calls, 3);
  await stats();
  assert.equal(calls, 3, 'second request is served from the cache');
  sqlite.exec('UPDATE work_stats_cache SET fetched_at = 0');
  fail = true;
  assert.deepEqual(await (await stats()).json(), first, 'YouTube errors fall back to the last good numbers');
});
