-- Staging-only settings: every staff inbox is a Clerk test address (+clerk_test@example.com) so staging never emails a real person.
INSERT INTO settings (key, value_json, updated_by, updated_at) VALUES
  ('inbox.membership', '"membership+clerk_test@example.com"', NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('inbox.partnerships', '"partnerships+clerk_test@example.com"', NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('inbox.admin', '"admin+clerk_test@example.com"', NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('inbox.care', '"care+clerk_test@example.com"', NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at;
