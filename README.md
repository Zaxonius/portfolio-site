# Keyte Hipkins Photography

Static portfolio hosted by Cloudflare Pages, with a Cloudflare Worker + D1 photo API and Cloudinary image storage. The admin is at https://keytehipkins.com/admin/ (see Admin security).

## Live architecture

- Website: Cloudflare Pages project `keytehipkins`; `portfolio-site` is a second Pages project connected to the same repository.
- API: `https://photo-api-d1.keytehipkins.workers.dev`.
- D1: `portfolio-photos`, binding `DB`, located in Oceania.
- Images: existing Cloudinary account `do3eq8jz9` and upload preset `portfolio-upload`.
- Admin password: encrypted Worker secret `ADMIN_PASSWORD`, at least 12 characters (shorter passwords cannot log in). Changing it signs out every device.

The initial migration imported 118 photo records: wildlife 46, sport 23, motorsport 36, other 13. Every URL, ID, caption and gallery assignment was verified against the source backup. Supabase and the old `photo-api` Worker remain intact for rollback; the new frontend uses D1 exclusively.

D1 Free allows 500 MB per database, 5 million rows read/day and 100,000 rows written/day. Workers and Cloudinary have separate quotas. D1 has no documented manual inactivity-resume requirement. It uses SQLite rather than Supabase's PostgreSQL platform; this site only needs photo metadata. See https://developers.cloudflare.com/d1/platform/pricing/ and https://developers.cloudflare.com/d1/platform/limits/.

## Build and deploy

The homepage uses the black/white design with Manrope typography and reduced-motion-aware animations, a portrait and name introduction, a contact dialog, a randomized photo gallery limited to eight horizontal rows, and a brief contact section. Replace the portrait placeholder by adding `images/portrait.jpg`, and use `images/khlogo.svg` for the header logo. `images/khfavicon.svg` uses the same mark on a black background for browser tabs. The supplied PNG is used on the homepage and gallery headers and as the favicon. Add verified YouTube Shorts IDs/titles to `work-videos.js` to show up to eight randomized portrait videos in the swipeable carousel on `/work`. Channel figures and social links are maintained in `work-profile.js`.

Run `npm install`, `npm test`, then `npm run build`. The build copies only public website assets into `dist/`; backend code, dependencies, private backups and credentials are excluded.

Both Cloudflare Pages projects use `npm run build` and publish `dist/` from the `main` branch. GitHub changes trigger the connected builds. To deploy manually:

```powershell
npx.cmd wrangler pages deploy dist --project-name keytehipkins --branch main
```

Deploy API changes with `npm run deploy:api`. Wrangler preserves encrypted Worker secrets. Do not put the admin password in source code, GitHub or chat. Manage it with Cloudflare's dashboard or interactive `npx.cmd wrangler secret put ADMIN_PASSWORD --config backend/wrangler.jsonc`.

`ALLOWED_ORIGINS` in `backend/wrangler.jsonc` lists the live website domains and local development origins. Add new website domains there before using admin from them. Public photo reads are available without authentication.

### Admin security

The admin lives in `admin/` (tabs: Photos, Private galleries, HD images, My work, Security) and is never served as public static files. `functions/_middleware.js` handles every path starting with `/admin`:

- Signed out, `/admin/` is a script-free sign-in form; every other admin path (including the old `/admin.html`, `/admin.js`) is a 404.
- Signing in posts the password to the middleware, which calls the API and stores the session token in a `__Host-kh_admin` cookie (`HttpOnly; Secure; SameSite=Strict`, 1 hour). Page scripts can never read it.
- Signed in, the middleware serves only the allow-listed admin files (strict Content-Security-Policy, `no-store`, `noindex`) and relays `/admin/api/*` to the API with the token attached. Relayed requests must be same-site and carry `X-Admin-Request: 1`.
- The API answers admin routes (including `/admin-login`) only when the request carries `ADMIN_PROXY_KEY`, a random secret set on both the Worker and the Pages project. Anything else gets a 404, so the admin API is unreachable from the internet even with a stolen token. If the key is missing, admin is disabled (fails closed).
- `dist/_routes.json` lists public files one by one, so no wildcard can route an `/admin` path around the middleware (the build refuses to produce one that does).
- The Security tab shows the last 100 sign-ins and changes (with location and device) and can sign out every device.

Rotate the proxy key by setting a new random value on both: `npx.cmd wrangler secret put ADMIN_PROXY_KEY --config backend/wrangler.jsonc` and `npx.cmd wrangler pages secret put ADMIN_PROXY_KEY --project-name <project>`.

## Local development

Run `npm run db:local` to initialise local D1. Create gitignored `backend/.dev.vars` with a local `ADMIN_PASSWORD`, then run `npm run dev:api`. Serve the static files at `http://localhost:8080`; temporarily change `config.js` to `apiUrl: 'http://localhost:8787'`. Restore the production URL before publishing.

`npm test` checks authentication, session expiry, origin restrictions, retry-safe publishing and CRUD against real SQLite. The live migration checks additionally verified the deployed Worker, including login, publishing, editing, removal, upload validation, CORS and session revocation. Browser layout QA needs a connected browser.

## Admin behaviour

Private (unlisted) galleries are created by name in the admin. A name such as `Qantas 2026` creates `/qantas-2026`, displaying the original name above the same photo layout as the public galleries. Select a custom gallery under Manage photos to upload photos with captions, edit captions, or remove photos. The Public website option manages the homepage photo grid; private galleries have separate uploads and captions. Open or copy the displayed link to share it.

Custom galleries are omitted from the homepage and public API listings. Only admin sessions can list or create them. Their individual links are accessible without signing in and carry `noindex, nofollow`; they are unlisted rather than password-protected. Pages Functions serve these root links using the existing gallery template. Custom records use separate D1 tables, so uploads never appear in public categories. Apply `backend/custom-galleries.sql` to existing D1 databases before deploying this API version.

## HD images

The admin's HD images section publishes one photo on its own unlisted page. Its title becomes the link (`Bathurst Sunrise` → `/bathurst-sunrise`); HD links and private gallery links share the root and can never clash. The browser resizes the photo to at most 25 megapixels (Cloudinary's free-plan limit) (never enlarging it), at the highest JPEG quality that fits in about 5 MB (typically 3–5 MB; smaller photos get maximum quality). Only extremely detailed photos go above 5 MB, up to Cloudinary's 10 MB file limit. Normal gallery uploads are unaffected. If Cloudinary rejects an upload (for example over a plan's megapixel limit), the admin page shows Cloudinary's reason. The page shows a screen-sized copy and loads the untouched original for the full-resolution view. Records live in the `hd_images` D1 table: apply `backend/hd-images.sql` before deploying the API.

## My work sections

The admin's "My work sections" builds titled modules on the public `/work` page. Each module has a title, an optional tag (a short info line under the title) and any mix of three content kinds: social/profile links (YouTube, Instagram, TikTok, Twitch, X, Facebook or a website), rendered as icon buttons in the header; embedded posts/videos pasted by URL (YouTube, Instagram, TikTok, Twitch), rendered live in a single-row carousel; and uploaded images in a carousel. Embed links are parsed and validated server-side into a `{platform, ref}` the page renders directly (Instagram and TikTok load their official embed scripts; YouTube uses `youtube-nocookie`; Twitch uses the player with the page as `parent`). Images use the same browser-side compression and Cloudinary upload as the main gallery. The public `GET /work-sections` endpoint lists every module with its links, embeds and images and builds the page; all writes are admin-only. ZaxTech is a managed module too (its YouTube Shorts are embeds), seeded once with `backend/work-zaxtech-seed.sql`. Records live in the `work_sections`, `work_section_links`, `work_section_embeds` and `work_section_photos` D1 tables, kept separate from gallery photos so they never appear in public categories: apply `backend/work-sections.sql` before deploying the API.

Live YouTube stats: sections with a YouTube channel link (`youtube.com/@handle` or `/channel/UC…`) show their 3 biggest numbers (subscribers, total views, videos, most-viewed video) from `GET /work-stats`. The Worker reads them with the YouTube Data API v3 using the `YOUTUBE_API_KEY` secret (`npx wrangler secret put YOUTUBE_API_KEY --config backend/wrangler.jsonc`) and caches them in `work_stats_cache` for 6 hours. Without the key, no stats are shown.

The studio supports a multi-photo drop zone with individual captions, sequential compressed uploads, per-photo progress and retry of unpublished items without re-uploading saved images. The destination is fixed once publishing starts until the queue is finished or cleared. Library checkboxes and Select all shown open shared Photo settings for optional bulk captions and explicit Add/Remove private-gallery actions. Gallery membership uses the existing image URL without uploading a second image; removing membership leaves other gallery copies and the public record intact. Captions apply to the currently selected library records; existing copies in other galleries retain their captions. The studio also supports gallery counts, caption search, removal and logout. Writes and upload proxy requests require a one-hour server-backed session. Logout revokes the session. Login attempts are limited to five per IP per 15 minutes. Captions render as text rather than HTML.

Source JPEG, PNG and WebP photos have no application file-size cap. Before any upload, the browser resizes the image to a maximum 1000-pixel long edge, preserves aspect ratio, and encodes a JPEG of at most 200 KB, reducing quality and dimensions further if needed. It never enlarges small photos. Canvas re-encoding removes the original metadata. Only the compressed JPEG is sent to Cloudinary; the full-resolution source stays on the user's computer. Browser image-decoding and memory limits still apply. The API's 256 KB limit is for compressed output rather than source files.

If image storage succeeds but publishing fails, retry publishing reuses the uploaded image. Removing a photograph removes its public database record; its compressed Cloudinary copy remains available. Compression applies to new uploads; existing Cloudinary files are unchanged. Visitors can download the small website copies but do not receive the full-resolution source through this upload flow.

The existing unsigned Cloudinary upload preset is retained for compatibility. It was already exposed by the previous frontend. Restrict its formats, sizes, folders and quotas in Cloudinary, or switch to signed uploads later. Worker authentication protects the new upload route but cannot make the previously exposed unsigned preset private.

## Migration tools and backups

`node backend/export-supabase.js` makes a read-only backup, import SQL and category counts under gitignored `backups/`. `node backend/import-d1.js` imports the latest backup into the configured D1 database through Cloudflare's API without overwriting existing records. These tools exist for recovery; do not re-import stale Supabase records into the live library after editing or removing photos in D1.

`node backend/verify-migration.js <API_URL> <BACKUP_JSON>` verifies record count, IDs, URLs, captions and gallery assignments. Initial source and Worker backups are kept locally under `backups/`; Worker settings backups may contain the old plain-text credentials, so keep this folder private.

Cloudflare inspection/configuration helpers use the local Wrangler OAuth session and do not print credentials. `move-admin-secret.js` and `smoke-test-live.js` are one-time migration helpers using the original private settings backup; their saved password can become outdated if you change it later.

## Rollback

Restore the original frontend Git revision and the Cloudflare Pages build configuration saved in `backups/cloudflare/pages-*.json`; the old frontend still points to the original Worker and Supabase. The original Worker was preserved unchanged. Any photos added or edited after cutover exist only in D1 and must be exported and reconciled before rolling back. Do not delete either database during recovery.
