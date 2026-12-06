// "My work" page modules. Each module ("section") has a title, an optional tag (a short line under
// the title), and three kinds of content, all optional and combinable:
//   - links:  social/profile buttons (YouTube channel, TikTok, Instagram, Twitch, X, …)
//   - embeds: pasted posts/videos embedded live (YouTube, Instagram, TikTok, Twitch)
//   - photos: uploaded images in a carousel (compressed + stored like the main gallery)
// The full list is public (it builds the work page); all writes are admin-only.
export function sectionTitle(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) throw new Error('Title must be 1–80 characters.');
  return value.trim();
}
export function sectionTag(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > 160) throw new Error('Details must be 160 characters or fewer.');
  return value.trim();
}

// Social/profile links shown as buttons. Platform decides the icon; the URL just has to be https.
const LINK_PLATFORMS = new Set(['youtube', 'instagram', 'tiktok', 'twitch', 'x', 'facebook', 'website']);
export function linkInput(body) {
  const platform = typeof body.platform === 'string' ? body.platform.trim().toLowerCase() : '';
  if (!LINK_PLATFORMS.has(platform)) throw new Error('Choose a link type.');
  let url;
  try { url = new URL(body.url); } catch { throw new Error('Enter a valid link starting with https://.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Enter a valid link starting with https://.');
  const label = typeof body.label === 'string' ? body.label.trim() : '';
  if (label.length > 40) throw new Error('Label must be 40 characters or fewer.');
  return { platform, url: url.href, label };
}

// Turn a pasted post/video link into { platform, url (normalised), ref } the page can embed directly.
export function parseEmbed(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Paste a full post or video link.'); }
  if (url.protocol !== 'https:') throw new Error('Paste a full post or video link.');
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '');
  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
    let id = '';
    if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
    else if (url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/embed/')) id = url.pathname.split('/')[2];
    else id = url.searchParams.get('v') || '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error('That does not look like a YouTube video link.');
    // Keep /shorts/ in the stored URL so the page can show portrait Shorts upright.
    const short = url.pathname.startsWith('/shorts/');
    return { platform: 'youtube', url: short ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, ref: id };
  }
  if (host === 'instagram.com') {
    const m = url.pathname.match(/^\/(?:[^/]+\/)?(p|reel|tv)\/([A-Za-z0-9_-]+)/);
    if (!m) throw new Error('That does not look like an Instagram post link.');
    return { platform: 'instagram', url: `https://www.instagram.com/${m[1]}/${m[2]}/`, ref: m[2] };
  }
  if (host === 'tiktok.com') {
    const m = url.pathname.match(/\/video\/(\d+)/);
    if (!m) throw new Error('Paste the full TikTok video link (the one containing /video/…).');
    return { platform: 'tiktok', url: `https://www.tiktok.com${url.pathname.replace(/\/$/, '')}`, ref: m[1] };
  }
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') throw new Error('Open the TikTok and paste its full link (the one containing /video/…).');
  if (host === 'twitch.tv' || host === 'clips.twitch.tv') {
    if (host === 'clips.twitch.tv') {
      const slug = url.pathname.slice(1).split('/')[0];
      if (slug) return { platform: 'twitch', url: `https://clips.twitch.tv/${slug}`, ref: `clip:${slug}` };
    }
    const parts = url.pathname.slice(1).split('/').filter(Boolean);
    if (parts[0] === 'videos' && /^\d+$/.test(parts[1] || '')) return { platform: 'twitch', url: url.href, ref: `video:${parts[1]}` };
    if (parts[1] === 'clip' && parts[2]) return { platform: 'twitch', url: url.href, ref: `clip:${parts[2]}` };
    if (parts[0]) return { platform: 'twitch', url: `https://www.twitch.tv/${parts[0]}`, ref: `channel:${parts[0]}` };
    throw new Error('That does not look like a Twitch link.');
  }
  throw new Error('Supported embeds are YouTube, Instagram, TikTok and Twitch links.');
}

export async function workSectionsRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated }) {
  const match = path.match(/^\/work-sections(?:\/([^/]+)(?:\/(photos|links|embeds)(?:\/([^/]+))?)?)?$/);
  if (!match) return null;
  const sectionId = match[1];
  const kind = match[2];          // 'photos' | 'links' | 'embeds' | undefined
  const itemId = match[3];
  const publicRead = path === '/work-sections' && request.method === 'GET';
  if (!publicRead && !authenticated) return reply({ error: 'Please sign in again.' }, 401);

  // List every section with its content (public: builds the work page; admin: manages it).
  if (path === '/work-sections' && request.method === 'GET') {
    const [sections, photos, links, embeds] = await Promise.all([
      env.DB.prepare('SELECT id, title, tag, created_at FROM work_sections ORDER BY created_at ASC, rowid ASC').all(),
      env.DB.prepare('SELECT id, section_id, url FROM work_section_photos ORDER BY created_at ASC, rowid ASC').all(),
      env.DB.prepare('SELECT id, section_id, platform, url, label FROM work_section_links ORDER BY created_at ASC, rowid ASC').all(),
      env.DB.prepare('SELECT id, section_id, platform, url, ref FROM work_section_embeds ORDER BY created_at ASC, rowid ASC').all()
    ]);
    const bySection = new Map(sections.results.map(s => [s.id, { ...s, links: [], embeds: [], photos: [] }]));
    for (const row of links.results) bySection.get(row.section_id)?.links.push({ id: row.id, platform: row.platform, url: row.url, label: row.label });
    for (const row of embeds.results) bySection.get(row.section_id)?.embeds.push({ id: row.id, platform: row.platform, url: row.url, ref: row.ref });
    for (const row of photos.results) bySection.get(row.section_id)?.photos.push({ id: row.id, url: row.url });
    return reply([...bySection.values()]);
  }
  if (path === '/work-sections' && request.method === 'POST') {
    const body = await jsonBody(request);
    const title = sectionTitle(body.title), tag = sectionTag(body.tag);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO work_sections(id, title, tag) VALUES (?, ?, ?)').bind(id, title, tag).run();
    return reply({ ...(await env.DB.prepare('SELECT id, title, tag, created_at FROM work_sections WHERE id = ?').bind(id).first()), links: [], embeds: [], photos: [] }, 201);
  }

  if (!sectionId) return reply({ error: 'Not found.' }, 404);
  const section = await env.DB.prepare('SELECT * FROM work_sections WHERE id = ?').bind(sectionId).first();
  if (!section) return reply({ error: 'Section no longer exists.' }, 404);

  if (!kind && request.method === 'PATCH') {
    const body = await jsonBody(request);
    const title = sectionTitle(body.title), tag = sectionTag(body.tag);
    await env.DB.prepare('UPDATE work_sections SET title = ?, tag = ? WHERE id = ?').bind(title, tag, sectionId).run();
    return reply({ ...section, title, tag });
  }
  if (!kind && request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM work_section_photos WHERE section_id = ?').bind(sectionId).run();
    await env.DB.prepare('DELETE FROM work_section_links WHERE section_id = ?').bind(sectionId).run();
    await env.DB.prepare('DELETE FROM work_section_embeds WHERE section_id = ?').bind(sectionId).run();
    await env.DB.prepare('DELETE FROM work_sections WHERE id = ?').bind(sectionId).run();
    return reply({ success: true });
  }

  // Images.
  if (kind === 'photos' && !itemId && request.method === 'POST') {
    const body = await jsonBody(request);
    const { url } = validatePhoto({ url: body.url, description: '' }, env.CLOUDINARY_CLOUD_NAME);
    await env.DB.prepare('INSERT INTO work_section_photos(id, section_id, url) VALUES (?, ?, ?) ON CONFLICT(section_id, url) DO NOTHING').bind(crypto.randomUUID(), sectionId, url).run();
    return reply(await env.DB.prepare('SELECT id, url, created_at FROM work_section_photos WHERE section_id = ? AND url = ?').bind(sectionId, url).first(), 201);
  }
  if (kind === 'photos' && itemId && request.method === 'DELETE') {
    const result = await env.DB.prepare('DELETE FROM work_section_photos WHERE id = ? AND section_id = ?').bind(itemId, sectionId).run();
    return result.meta.changes ? reply({ success: true }) : reply({ error: 'Image no longer exists.' }, 404);
  }

  // Links.
  if (kind === 'links' && !itemId && request.method === 'POST') {
    const { platform, url, label } = linkInput(await jsonBody(request));
    await env.DB.prepare('INSERT INTO work_section_links(id, section_id, platform, url, label) VALUES (?, ?, ?, ?, ?) ON CONFLICT(section_id, url) DO UPDATE SET platform = excluded.platform, label = excluded.label').bind(crypto.randomUUID(), sectionId, platform, url, label).run();
    return reply(await env.DB.prepare('SELECT id, platform, url, label FROM work_section_links WHERE section_id = ? AND url = ?').bind(sectionId, url).first(), 201);
  }
  if (kind === 'links' && itemId && request.method === 'DELETE') {
    const result = await env.DB.prepare('DELETE FROM work_section_links WHERE id = ? AND section_id = ?').bind(itemId, sectionId).run();
    return result.meta.changes ? reply({ success: true }) : reply({ error: 'Link no longer exists.' }, 404);
  }

  // Embeds (pasted posts/videos).
  if (kind === 'embeds' && !itemId && request.method === 'POST') {
    const body = await jsonBody(request);
    const { platform, url, ref } = parseEmbed(body.url);
    await env.DB.prepare('INSERT INTO work_section_embeds(id, section_id, platform, url, ref) VALUES (?, ?, ?, ?, ?) ON CONFLICT(section_id, url) DO NOTHING').bind(crypto.randomUUID(), sectionId, platform, url, ref).run();
    return reply(await env.DB.prepare('SELECT id, platform, url, ref FROM work_section_embeds WHERE section_id = ? AND url = ?').bind(sectionId, url).first(), 201);
  }
  if (kind === 'embeds' && itemId && request.method === 'DELETE') {
    const result = await env.DB.prepare('DELETE FROM work_section_embeds WHERE id = ? AND section_id = ?').bind(itemId, sectionId).run();
    return result.meta.changes ? reply({ success: true }) : reply({ error: 'Embed no longer exists.' }, 404);
  }

  return reply({ error: 'Not found.' }, 404);
}
