import { customGalleryRoute } from './custom-galleries.js';
import { hdImageRoute } from './hd-images.js';
import { workSectionsRoute } from './work-sections.js';
import { workStatsRoute } from './work-stats.js';
import { uploadToCloudinary } from './cloudinary.js';
const categories = new Set(['wildlife', 'sport', 'motorsport', 'other']);
const encoder = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);
export async function hash(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))), b => b.toString(16).padStart(2, '0')).join('');
}
const MIN_PASSWORD = 12;
// Sessions are tied to the current password: changing the password signs every device out.
const sessionHash = (token, env) => hash(`${token}:${env.ADMIN_PASSWORD}`);
export function validatePhoto(body, cloudName) {
  if (!body || (body.gallery !== undefined && !categories.has(body.gallery))) throw new Error('Choose a valid gallery.');
  if (typeof body.description !== 'string' || body.description.length > 500) throw new Error('Captions must be 500 characters or fewer.');
  let url;
  try { url = new URL(body.url); } catch { throw new Error('Invalid image URL.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' || !url.pathname.startsWith(`/${cloudName}/image/upload/`) || url.username || url.password) throw new Error('Use an image from your Cloudinary account.');
  return { url: url.href, description: body.description.trim(), gallery: body.gallery ?? 'other' };
}
// Record sign-ins and changes (who, from where) so any unexpected change can be traced.
async function audit(env, request, action) {
  try {
    const who = client(request);
    console.log(JSON.stringify({ audit: action, ip: who.ip, country: who.country, city: who.city }));
    await env.DB.prepare('INSERT INTO audit_log(action, ip, country, city, user_agent) VALUES (?, ?, ?, ?, ?)').bind(action.slice(0, 200), who.ip, who.country, who.city, who.userAgent).run();
  } catch (error) { console.error('audit failed', error.message); }
}
// Admin requests only ever come from the site's own server-side proxy (functions/_middleware.js), which
// proves itself with a shared secret. Anything else asking for an admin route gets a plain 404, so the
// admin API can't be reached from the internet at all - even with a stolen session token.
export function fromAdminProxy(request, env) {
  const key = env.ADMIN_PROXY_KEY || '', given = request.headers.get('X-Admin-Proxy') || '';
  if (key.length < 32 || given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
// The proxy passes on who is really signing in (its own request comes from Cloudflare's network).
const client = request => ({
  ip: (request.headers.get('X-Admin-Client-IP') || request.headers.get('CF-Connecting-IP') || '').slice(0, 64),
  country: (request.headers.get('X-Admin-Client-Country') || request.cf?.country || '').slice(0, 8) || null,
  city: (() => { try { return decodeURIComponent(request.headers.get('X-Admin-Client-City') || ''); } catch { return ''; } })().slice(0, 80) || request.cf?.city || null,
  userAgent: (request.headers.get('X-Admin-Client-UA') || request.headers.get('User-Agent') || '').slice(0, 300)
});
async function jsonBody(request) {
  if (!request.headers.get('Content-Type')?.includes('application/json')) throw new Error('Send JSON data.');
  const text = await request.text();
  if (text.length > 4096) throw new Error('Request is too large.');
  try { return JSON.parse(text); } catch { throw new Error('Invalid JSON.'); }
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin' };
    if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
    const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
    const path = new URL(request.url).pathname.replace(/\/$/, '') || '/';
    if (request.method === 'OPTIONS') {
      if (!allowed.includes(origin)) return reply({ error: 'Origin not allowed.' }, 403);
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400' } });
    }
    if (request.method !== 'GET' && origin && !allowed.includes(origin)) return reply({ error: 'Origin not allowed.' }, 403);
    try {
      if (path === '/health' && request.method === 'GET') {
        await env.DB.prepare('SELECT 1').first();
        return reply({ ready: (env.ADMIN_PASSWORD || '').length >= MIN_PASSWORD, database: 'd1' });
      }
      if (path === '/admin-login' && request.method === 'POST') {
        if (!fromAdminProxy(request, env)) return reply({ error: 'Not found.' }, 404);
        if (!env.ADMIN_PASSWORD) return reply({ error: 'Admin login is not configured yet.' }, 503);
        // A short password can be guessed; refuse to log in until a strong one is set.
        if (env.ADMIN_PASSWORD.length < MIN_PASSWORD) return reply({ error: `The admin password is too weak. Set a new one of at least ${MIN_PASSWORD} characters (see README).` }, 503);
        const body = await jsonBody(request);
        if (typeof body.password !== 'string' || body.password.length > 256) return reply({ error: 'Enter your password.' }, 400);
        const time = now();
        const ip = await hash(client(request).ip || 'local');
        await env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(time).run();
        await env.DB.prepare('DELETE FROM login_attempts WHERE reset_at <= ?').bind(time).run();
        await env.DB.prepare("DELETE FROM audit_log WHERE at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-90 days')").run();
        const attempt = await env.DB.prepare(`INSERT INTO login_attempts(ip_hash, attempts, reset_at) VALUES (?, 1, ?) ON CONFLICT(ip_hash) DO UPDATE SET attempts = attempts + 1 RETURNING attempts`).bind(ip, time + 900).first();
        if (attempt.attempts > 5) return reply({ error: 'Too many login attempts. Try again in 15 minutes.' }, 429);
        // Across all devices: more than 15 wrong passwords in an hour locks login for everyone, so guessing from many places doesn't work.
        const recentFailures = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'login failed' AND at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour')").first();
        if (recentFailures && recentFailures.n >= 15) return reply({ error: 'Too many login attempts. Try again in an hour.' }, 429);
        const [actual, expected] = await Promise.all([hash(body.password), hash(env.ADMIN_PASSWORD)]);
        let mismatch = 0;
        for (let i = 0; i < actual.length; i++) mismatch |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
        if (mismatch) { await audit(env, request, 'login failed'); return reply({ error: 'Incorrect password.' }, 401); }
        await env.DB.prepare('DELETE FROM login_attempts WHERE ip_hash = ?').bind(ip).run();
        await audit(env, request, 'login ok');
        const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
        await env.DB.prepare('INSERT INTO sessions(token_hash, expires_at) VALUES (?, ?)').bind(await sessionHash(token, env), time + 3600).run();
        return reply({ success: true, token, expiresAt: (time + 3600) * 1000 });
      }
      if ((path === '/photos' || path === '/') && request.method === 'GET') {
        headers['Access-Control-Allow-Origin'] = '*';
        const category = new URL(request.url).searchParams.get('gallery');
        if (category && !categories.has(category)) return reply({ error: 'Unknown gallery.' }, 400);
        const stmt = category ? env.DB.prepare('SELECT * FROM photos WHERE gallery = ? ORDER BY created_at DESC, id DESC').bind(category) : env.DB.prepare('SELECT * FROM photos ORDER BY created_at DESC, id DESC');
        const { results } = await stmt.all();
        return reply(results);
      }
      if (/^\/galleries\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path) && request.method === 'GET') {
        headers['Access-Control-Allow-Origin'] = '*';
        return await customGalleryRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated: false });
      }
      if (/^\/hd\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path) && request.method === 'GET') {
        headers['Access-Control-Allow-Origin'] = '*';
        return await hdImageRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated: false });
      }
      if (path === '/work-sections' && request.method === 'GET') {
        headers['Access-Control-Allow-Origin'] = '*';
        return await workSectionsRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated: false });
      }
      if (path === '/work-stats' && request.method === 'GET') {
        headers['Access-Control-Allow-Origin'] = '*';
        return await workStatsRoute({ env, reply });
      }
      if (!fromAdminProxy(request, env)) return reply({ error: 'Not found.' }, 404);
      const bearer = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      const tokenHash = bearer ? await sessionHash(bearer, env) : '';
      const session = bearer && await env.DB.prepare('SELECT expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?').bind(tokenHash, now()).first();
      if (!session || !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < MIN_PASSWORD) {
        if (request.method !== 'GET' && bearer) await audit(env, request, `refused ${request.method} ${path}`);
        return reply({ error: 'Please sign in again.' }, 401);
      }
      if (request.method !== 'GET') await audit(env, request, `${request.method} ${path}`);
      const customResponse = await customGalleryRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated: true });
      if (customResponse) return customResponse;
      const hdResponse = await hdImageRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated: true });
      if (hdResponse) return hdResponse;
      const workResponse = await workSectionsRoute({ request, path, env, reply, jsonBody, validatePhoto, authenticated: true });
      if (workResponse) return workResponse;
      if (path === '/session' && request.method === 'GET') return reply({ success: true, expiresAt: session.expires_at * 1000 });
      if (path === '/security' && request.method === 'GET') {
        const [{ results: activity }, active] = await Promise.all([
          env.DB.prepare('SELECT at, action, ip, country, city, user_agent FROM audit_log ORDER BY id DESC LIMIT 100').all(),
          env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE expires_at > ?').bind(now()).first()
        ]);
        return reply({ activity, activeSessions: active?.n || 0 });
      }
      if (path === '/sessions/revoke-all' && request.method === 'POST') {
        await env.DB.prepare('DELETE FROM sessions').run();
        return reply({ success: true });
      }
      if (path === '/logout' && request.method === 'POST') {
        await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
        return reply({ success: true });
      }
      if (path === '/uploads' && request.method === 'POST') {
        if (Number(request.headers.get('Content-Length')) > 300 * 1024) return reply({ error: 'The compressed image is too large. Please try again.' }, 413);
        const form = await request.formData();
        const file = form.get('file');
        if (!(file instanceof File) || !file.size || file.size > 256 * 1024 || file.type !== 'image/jpeg') return reply({ error: 'Upload a compressed JPEG using the admin page.' }, 400);
        const response = await uploadToCloudinary(env, file);
        const data = await response.json();
        if (!response.ok || !data.secure_url) return reply({ error: 'Image storage could not complete the upload. Please try again.' }, 502);
        return reply({ url: data.secure_url }, 201);
      }
      if ((path === '/photos' || path === '/') && request.method === 'POST') {
        const photo = validatePhoto(await jsonBody(request), env.CLOUDINARY_CLOUD_NAME);
        // Retrying a save after a lost response must not create duplicate photos.
        await env.DB.prepare('INSERT INTO photos(id, url, description, gallery) VALUES (?, ?, ?, ?) ON CONFLICT(url) DO NOTHING').bind(crypto.randomUUID(), photo.url, photo.description, photo.gallery).run();
        return reply(await env.DB.prepare('SELECT * FROM photos WHERE url = ?').bind(photo.url).first(), 201);
      }
      const match = path.match(/^\/photos\/([^/]+)$/);
      if (match && request.method === 'PATCH') {
        const existing = await env.DB.prepare('SELECT * FROM photos WHERE id = ?').bind(match[1]).first();
        if (!existing) return reply({ error: 'Photo no longer exists.' }, 404);
        const body = await jsonBody(request);
        const photo = validatePhoto({ ...body, url: existing.url }, env.CLOUDINARY_CLOUD_NAME);
        await env.DB.prepare('UPDATE photos SET description = ?, gallery = ? WHERE id = ?').bind(photo.description, photo.gallery, match[1]).run();
        return reply({ ...existing, ...photo });
      }
      if (match && request.method === 'DELETE') {
        const result = await env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(match[1]).run();
        return result.meta.changes ? reply({ success: true }) : reply({ error: 'Photo no longer exists.' }, 404);
      }
      return reply({ error: 'Not found.' }, 404);
    } catch (error) {
      if (/Choose|Captions|Invalid|Use an image|Send JSON|Request is|Gallery name|gallery name is reserved|Title must|Details must|title is reserved|Enter a valid link|Label must|Paste |That does not look|Open the TikTok|Supported embeds/.test(error.message)) return reply({ error: error.message }, 400);
      console.error('API request failed:', error.message);
      return reply({ error: 'The photo service is temporarily unavailable. Please try again.' }, 503);
    }
  }
};
