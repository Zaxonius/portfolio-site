// Single unlisted HD images. Each one has its own root link (keytehipkins.com/<slug>), shared with
// private galleries, so a slug can belong to either a gallery or an HD image, never both.
import { galleryIdentity } from './custom-galleries.js';
export const HD_MAX_BYTES = 10 * 1024 * 1024; // Cloudinary's free-plan limit per image
export async function slugInUse(env, slug) {
  const [gallery, image] = await Promise.all([
    env.DB.prepare('SELECT 1 FROM custom_galleries WHERE slug = ?').bind(slug).first(),
    env.DB.prepare('SELECT 1 FROM hd_images WHERE slug = ?').bind(slug).first()
  ]);
  return Boolean(gallery || image);
}
export async function hdImageRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated }) {
  const match = path.match(/^\/hd\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if (path !== '/hd' && path !== '/hd-uploads' && !match) return null;
  const publicRead = match && request.method === 'GET';
  if (!publicRead && !authenticated) return reply({ error: 'Please sign in again.' }, 401);
  if (publicRead) {
    const image = await env.DB.prepare('SELECT title, slug, url, created_at FROM hd_images WHERE slug = ?').bind(match[1]).first();
    return image ? reply({ image }) : reply({ error: 'Image not found.' }, 404);
  }
  if (path === '/hd' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM hd_images ORDER BY created_at DESC, id DESC').all();
    return reply(results);
  }
  if (path === '/hd' && request.method === 'POST') {
    const body = await jsonBody(request);
    let identity;
    try { identity = galleryIdentity(body.title); }
    catch (error) { throw new Error(error.message.replace('Gallery name', 'Title').replace('gallery name', 'title').replace('its link', 'the link')); }
    const { url } = validatePhoto({ url: body.url, description: '' }, env.CLOUDINARY_CLOUD_NAME);
    // A retried save after a lost response returns the image it already created.
    const existing = await env.DB.prepare('SELECT * FROM hd_images WHERE slug = ?').bind(identity.slug).first();
    if (existing && existing.url === url) return reply(existing, 201);
    if (await slugInUse(env, identity.slug)) return reply({ error: 'That link is already used by another gallery or image. Choose another title.' }, 409);
    const id = crypto.randomUUID();
    const result = await env.DB.prepare('INSERT INTO hd_images(id, title, slug, url) VALUES (?, ?, ?, ?) ON CONFLICT(slug) DO NOTHING').bind(id, identity.name, identity.slug, url).run();
    if (!result.meta.changes) return reply({ error: 'That link is already used by another gallery or image. Choose another title.' }, 409);
    return reply(await env.DB.prepare('SELECT * FROM hd_images WHERE id = ?').bind(id).first(), 201);
  }
  if (path === '/hd-uploads' && request.method === 'POST') {
    if (Number(request.headers.get('Content-Length')) > HD_MAX_BYTES + 64 * 1024) return reply({ error: 'The HD image is too large. Please try again.' }, 413);
    const form = await request.formData();
    const file = form.get('file');
    if (file instanceof File && file.size > HD_MAX_BYTES) return reply({ error: 'The HD image is too large. Please try again.' }, 413);
    if (!(file instanceof File) || !file.size || file.type !== 'image/jpeg') return reply({ error: 'Upload an HD JPEG using the admin page.' }, 400);
    const upload = new FormData();
    upload.set('file', file);
    upload.set('upload_preset', env.CLOUDINARY_UPLOAD_PRESET);
    const response = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`, { method: 'POST', body: upload });
    const data = await response.json();
    if (!response.ok || !data.secure_url) {
      // Pass Cloudinary's reason through (e.g. a plan's megapixel or file-size limit) so it can be acted on.
      const reason = typeof data?.error?.message === 'string' ? data.error.message.slice(0, 300) : '';
      return reply({ error: reason ? `Image storage rejected the upload: ${reason}` : 'Image storage could not complete the upload. Please try again.' }, 502);
    }
    return reply({ url: data.secure_url, width: data.width, height: data.height, bytes: data.bytes }, 201);
  }
  if (match && request.method === 'DELETE') {
    const result = await env.DB.prepare('DELETE FROM hd_images WHERE slug = ?').bind(match[1]).run();
    return result.meta.changes ? reply({ success: true }) : reply({ error: 'Image no longer exists.' }, 404);
  }
  return reply({ error: 'Not found.' }, 404);
}
