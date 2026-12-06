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
