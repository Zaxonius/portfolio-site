-- Every sign-in attempt and every change, with where it came from.
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  action TEXT NOT NULL,
  ip TEXT, country TEXT, city TEXT, user_agent TEXT
);
CREATE INDEX IF NOT EXISTS audit_log_at ON audit_log(at DESC);
