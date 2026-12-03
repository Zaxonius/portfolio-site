import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/[slug].js';
const assets = expectedPath => ({ ASSETS: { fetch: async request => {
  assert.equal(new URL(request.url).pathname, expectedPath);
  return new Response(expectedPath === '/gallery'
    ? '<head></head><section class="gallery" id="gallery-container"></section>'
    : '<head><title>Photograph | Keyte Hipkins Photography</title></head><script type="application/json" id="hd-data">null</script>');
} } });
async function withApi(routes, run) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => { const key = Object.keys(routes).find(path => url.endsWith(path)); return key ? Response.json(routes[key]) : new Response('', { status: 404 }); };
  try { await run(); } finally { globalThis.fetch = originalFetch; }
}
test('custom links use the same gallery template, keep the URL and prevent indexing', async () => {
  await withApi({ '/galleries/qantas': { gallery: { name: 'Qantas' }, photos: [] } }, async () => {
    const response = await onRequest({ request: new Request('https://keytehipkins.com/qantas'), params: { slug: 'qantas' }, env: assets('/gallery') });
    assert.equal(response.status, 200); assert.ok(!response.headers.has('Location')); assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow'); assert.ok((await response.text()).includes('class="gallery"'));
  });
  await withApi({}, async () => {
    assert.equal((await onRequest({ request: new Request('https://keytehipkins.com/missing'), params: { slug: 'missing' }, env: {} })).status, 404);
  });
});
test('HD image links render the standalone page with escaped details', async () => {
  const url = 'https://res.cloudinary.com/do3eq8jz9/image/upload/v1/hd.jpg';
  await withApi({ '/hd/sunrise': { image: { title: 'Sunrise </script><b>"&', slug: 'sunrise', url } } }, async () => {
    const response = await onRequest({ request: new Request('https://keytehipkins.com/sunrise'), params: { slug: 'sunrise' }, env: assets('/hd') });
    assert.equal(response.status, 200); assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    const html = await response.text();
    assert.ok(html.includes('<title>Sunrise &lt;/script&gt;&lt;b&gt;&quot;&amp; | Keyte Hipkins Photography</title>'));
    assert.ok(!html.includes('</script><b>'), 'title cannot break out of the page');
    const data = JSON.parse(html.match(/id="hd-data">(.*?)<\/script>/)[1]);
    assert.equal(data.url, url); assert.equal(data.title, 'Sunrise </script><b>"&');
  });
});
