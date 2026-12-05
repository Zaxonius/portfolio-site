const API = 'https://photo-api-d1.keytehipkins.workers.dev';
const escapeHtml = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const pageHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };
async function lookup(kind, slug) {
  const response = await fetch(`${API}/${kind}/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(15000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${kind} unavailable`);
  return response.json();
}
async function template(env, request, path) {
  const response = await env.ASSETS.fetch(new Request(new URL(path, request.url)));
  if (!response.ok) throw new Error('Template unavailable');
  return response.text();
}
// Root links are either a private gallery or a single HD image (slugs are unique across both).
export async function onRequest({ request, params, env }) {
  const slug = params.slug;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return new Response('Gallery not found.', { status: 404 });
  try {
    const [galleryData, hdData] = await Promise.all([lookup('galleries', slug), lookup('hd', slug).catch(() => null)]);
    let html;
    if (galleryData) {
      const name = escapeHtml(galleryData.gallery.name);
      html = (await template(env, request, '/gallery')).replace('<title>Gallery</title>', `<title>${name} | Keyte Hipkins Photography</title>`).replace('<h1 id="category-title"></h1>', `<h1 id="category-title">${name}</h1>`).replace('</head>', '<meta name="robots" content="noindex,nofollow"></head>');
    } else if (hdData) {
      const { title, url } = hdData.image;
      const preview = url.replace('/upload/', '/upload/w_1200,q_auto,f_auto/');
      const json = JSON.stringify({ title, url }).replace(/</g, '\\u003c');
      html = (await template(env, request, '/hd'))
        .replace('<title>Photograph | Keyte Hipkins Photography</title>', `<title>${escapeHtml(title)} | Keyte Hipkins Photography</title><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:image" content="${escapeHtml(preview)}"><meta name="twitter:card" content="summary_large_image">`)
        .replace('<script type="application/json" id="hd-data">null</script>', `<script type="application/json" id="hd-data">${json}</script>`);
    } else return new Response('Gallery not found.', { status: 404 });
    return new Response(request.method === 'HEAD' ? null : html, { headers: pageHeaders });
  } catch {
    return new Response('Gallery temporarily unavailable. Please try again.', { status: 503 });
  }
}
