CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  gallery TEXT NOT NULL CHECK (gallery IN ('wildlife', 'sport', 'motorsport', 'other')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS photos_gallery_created ON photos(gallery, created_at DESC);
CREATE INDEX IF NOT EXISTS photos_created ON photos(created_at DESC);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS login_attempts (ip_hash TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS custom_galleries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS custom_photos (
  id TEXT PRIMARY KEY,
  gallery_id TEXT NOT NULL REFERENCES custom_galleries(id),
  url TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(gallery_id, url)
);
CREATE INDEX IF NOT EXISTS custom_photos_gallery_created ON custom_photos(gallery_id, created_at DESC);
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
