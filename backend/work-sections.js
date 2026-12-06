// "My work" page sections. Each section has a title, an optional tag (a short line under the title),
// and a set of images shown as a single-row carousel. The full list is public (it builds the work
// page); creating sections, adding images and deleting are admin-only. Images reuse the same
// Cloudinary upload (and browser-side compression) as the main gallery.
export function sectionTitle(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) throw new Error('Title must be 1–80 characters.');
  return value.trim();
}
export function sectionTag(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > 160) throw new Error('Details must be 160 characters or fewer.');
  return value.trim();
}
export async function workSectionsRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated }) {
  const match = path.match(/^\/work-sections(?:\/([^/]+)(?:\/(photos)(?:\/([^/]+))?)?)?$/);
  if (!match) return null;
  const sectionId = match[1];
  const onPhotos = match[2] === 'photos';
  const photoId = match[3];
  const publicRead = path === '/work-sections' && request.method === 'GET';
  if (!publicRead && !authenticated) return reply({ error: 'Please sign in again.' }, 401);

  // List every section with its images (public: builds the work page; admin: manages them).
  if (path === '/work-sections' && request.method === 'GET') {
    const { results: sections } = await env.DB.prepare('SELECT id, title, tag, created_at FROM work_sections ORDER BY created_at ASC, id ASC').all();
    const { results: images } = await env.DB.prepare('SELECT id, section_id, url, created_at FROM work_section_photos ORDER BY created_at ASC, id ASC').all();
    const bySection = new Map(sections.map(s => [s.id, { ...s, photos: [] }]));
    for (const image of images) bySection.get(image.section_id)?.photos.push({ id: image.id, url: image.url });
    return reply([...bySection.values()]);
  }
  if (path === '/work-sections' && request.method === 'POST') {
    const body = await jsonBody(request);
    const title = sectionTitle(body.title), tag = sectionTag(body.tag);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO work_sections(id, title, tag) VALUES (?, ?, ?)').bind(id, title, tag).run();
    return reply({ ...(await env.DB.prepare('SELECT id, title, tag, created_at FROM work_sections WHERE id = ?').bind(id).first()), photos: [] }, 201);
  }

  if (!sectionId) return reply({ error: 'Not found.' }, 404);
  const section = await env.DB.prepare('SELECT * FROM work_sections WHERE id = ?').bind(sectionId).first();
  if (!section) return reply({ error: 'Section no longer exists.' }, 404);

  if (!onPhotos && request.method === 'PATCH') {
    const body = await jsonBody(request);
    const title = sectionTitle(body.title), tag = sectionTag(body.tag);
    await env.DB.prepare('UPDATE work_sections SET title = ?, tag = ? WHERE id = ?').bind(title, tag, sectionId).run();
    return reply({ ...section, title, tag });
  }
  if (!onPhotos && request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM work_section_photos WHERE section_id = ?').bind(sectionId).run();
    await env.DB.prepare('DELETE FROM work_sections WHERE id = ?').bind(sectionId).run();
    return reply({ success: true });
  }
  if (onPhotos && !photoId && request.method === 'POST') {
    const body = await jsonBody(request);
    const { url } = validatePhoto({ url: body.url, description: '' }, env.CLOUDINARY_CLOUD_NAME);
    // Retrying a save after a lost response must not add the same image twice.
    await env.DB.prepare('INSERT INTO work_section_photos(id, section_id, url) VALUES (?, ?, ?) ON CONFLICT(section_id, url) DO NOTHING').bind(crypto.randomUUID(), sectionId, url).run();
    return reply(await env.DB.prepare('SELECT id, url, created_at FROM work_section_photos WHERE section_id = ? AND url = ?').bind(sectionId, url).first(), 201);
  }
  if (onPhotos && photoId && request.method === 'DELETE') {
    const result = await env.DB.prepare('DELETE FROM work_section_photos WHERE id = ? AND section_id = ?').bind(photoId, sectionId).run();
    return result.meta.changes ? reply({ success: true }) : reply({ error: 'Image no longer exists.' }, 404);
  }
  return reply({ error: 'Not found.' }, 404);
}
