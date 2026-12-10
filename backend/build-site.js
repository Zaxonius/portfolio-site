import { cp, mkdir, writeFile, rm } from 'node:fs/promises';
// Start clean so files removed from the site (e.g. the old public admin page) can't linger in dist/.
await rm('dist', { recursive: true, force: true });
await mkdir('dist/admin', { recursive: true });
// Public website files.
const PUBLIC = ['index.html', 'work.html', 'work.css', 'work.js', 'work-profile.js', 'contact.js', 'gallery.html', 'hd.html', 'hd.css', 'hd.js', 'style.css', 'script.js', 'homepage.css', 'homepage.js', 'photo-layout.js', 'photo-colour.js', 'photo-viewer.js', 'scroll-motion.js', 'work-videos.js', 'config.js', 'background.js'];
for (const file of PUBLIC) await cp(file, `dist/${file}`);
await cp('images', 'dist/images', { recursive: true });
// Private admin files. They are only ever served by functions/_middleware.js, after sign-in.
for (const file of ['admin/index.html', 'admin/admin.js', 'admin/admin.css']) await cp(file, `dist/${file}`);
for (const file of ['photo-management.js', 'image-preparation.js']) await cp(file, `dist/admin/${file}`);
// Static files are served directly; everything else (/admin/*, private gallery and HD links) goes through
// Functions. The public files are listed one by one, so no wildcard can ever match an /admin path.
const exclude = ['/', '/index', '/work', '/work/', '/gallery', '/gallery/', '/hd', '/hd/', '/images/*', '/favicon.ico', ...PUBLIC.map(file => `/${file}`)];
if (exclude.some(rule => rule.startsWith('/admin'))) throw new Error('Admin paths must never bypass the admin gate.');
await writeFile('dist/_routes.json', JSON.stringify({ version: 1, include: ['/*'], exclude }));
await writeFile('dist/_headers', '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Strict-Transport-Security: max-age=31536000\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n/config.js\n  Cache-Control: no-cache\n');
console.log('Built static website in dist/ (backend code and backups excluded; admin files only reachable after sign-in).');
