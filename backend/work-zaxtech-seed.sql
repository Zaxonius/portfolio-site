-- One-time seed: migrate the previously hard-coded ZaxTech block into a managed work module,
-- so it keeps showing on /work and becomes editable in the admin. Safe to re-run (OR IGNORE).
INSERT OR IGNORE INTO work_sections(id, title, tag) VALUES
  ('zaxtech', 'ZaxTech', 'Tech & camera explainers on YouTube');
INSERT OR IGNORE INTO work_section_links(id, section_id, platform, url, label) VALUES
  ('zaxtech-link-yt', 'zaxtech', 'youtube', 'https://www.youtube.com/@zaxtechnology', 'YouTube');
INSERT OR IGNORE INTO work_section_embeds(id, section_id, platform, url, ref) VALUES
  ('zaxtech-e1', 'zaxtech', 'youtube', 'https://www.youtube.com/shorts/Y6SO87Yj_JE', 'Y6SO87Yj_JE'),
  ('zaxtech-e2', 'zaxtech', 'youtube', 'https://www.youtube.com/shorts/5S6lnm3Yrm8', '5S6lnm3Yrm8'),
  ('zaxtech-e3', 'zaxtech', 'youtube', 'https://www.youtube.com/shorts/jV_fiQQqYFU', 'jV_fiQQqYFU'),
  ('zaxtech-e4', 'zaxtech', 'youtube', 'https://www.youtube.com/shorts/mo7PGpSt1Vw', 'mo7PGpSt1Vw'),
  ('zaxtech-e5', 'zaxtech', 'youtube', 'https://www.youtube.com/shorts/OqzKTKfQTgo', 'OqzKTKfQTgo'),
  ('zaxtech-e6', 'zaxtech', 'youtube', 'https://www.youtube.com/shorts/pWv5nOqMmeM', 'pWv5nOqMmeM');
