-- "My work" page sections built in the admin: a title, an optional tag line, and a row of images
-- shown as a carousel. Separate from gallery photos, so they never appear in public categories.
CREATE TABLE IF NOT EXISTS work_sections (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  tag TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS work_sections_created ON work_sections(created_at ASC);
CREATE TABLE IF NOT EXISTS work_section_photos (
  id TEXT PRIMARY KEY,
  section_id TEXT NOT NULL REFERENCES work_sections(id),
  url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(section_id, url)
);
CREATE INDEX IF NOT EXISTS work_section_photos_section_created ON work_section_photos(section_id, created_at ASC);

-- Social/profile links shown as buttons in a section header (YouTube channel, TikTok, Instagram, etc.).
CREATE TABLE IF NOT EXISTS work_section_links (
  id TEXT PRIMARY KEY,
  section_id TEXT NOT NULL REFERENCES work_sections(id),
  platform TEXT NOT NULL,
  url TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(section_id, url)
);
CREATE INDEX IF NOT EXISTS work_section_links_section_created ON work_section_links(section_id, created_at ASC);

-- Pasted posts/videos embedded live in a section carousel (YouTube, Instagram, TikTok, Twitch).
-- platform and ref are derived from the URL on the server so the page can render each embed directly.
CREATE TABLE IF NOT EXISTS work_section_embeds (
  id TEXT PRIMARY KEY,
  section_id TEXT NOT NULL REFERENCES work_sections(id),
  platform TEXT NOT NULL,
  url TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(section_id, url)
);
CREATE INDEX IF NOT EXISTS work_section_embeds_section_created ON work_section_embeds(section_id, created_at ASC);
-- Cached live YouTube channel stats for "My work" sections (refreshed every few hours).
CREATE TABLE IF NOT EXISTS work_stats_cache (
  channel_key TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  fetched_at INTEGER NOT NULL DEFAULT 0
);
