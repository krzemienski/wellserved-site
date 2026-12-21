-- 0001_init.sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,                       -- ULID
  clerk_user_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT, preferred_name TEXT, phone TEXT, zip TEXT, instagram TEXT, dietary TEXT,
  roles TEXT NOT NULL DEFAULT '["applicant"]', -- JSON array; the only source of roles (§3.5)
  notify_json TEXT NOT NULL DEFAULT '{"events":true,"reminders":true,"jobs":true,"news":true}', -- optional emails only (§3.6)
  deletion_scheduled_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('draft','submitted','needs_info','approved','declined','waitlisted','expired')),
  step INTEGER NOT NULL DEFAULT 1,
  answers_json TEXT NOT NULL DEFAULT '{}',   -- steps 2,3,5 answers
  protocol_accepted_at TEXT, docs_consent_at TEXT,
  submitted_at TEXT, decided_at TEXT, decided_by TEXT REFERENCES users(id),
  note_to_applicant TEXT, internal_note TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX applications_status ON applications(status, submitted_at);

CREATE TABLE application_documents (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id),
  kind TEXT NOT NULL CHECK (kind IN ('release_certificate','lone_soldier_certificate','other')),
  r2_key TEXT NOT NULL, filename TEXT NOT NULL, content_type TEXT NOT NULL, bytes INTEGER NOT NULL,
  uploaded_at TEXT NOT NULL, deleted_at TEXT
);

CREATE TABLE application_replies (
  id TEXT PRIMARY KEY, application_id TEXT NOT NULL REFERENCES applications(id),
  author TEXT NOT NULL CHECK (author IN ('applicant','staff')), body TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE members (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  member_no INTEGER NOT NULL UNIQUE,         -- shown as WS-0001
  since TEXT NOT NULL,
  card_status TEXT NOT NULL CHECK (card_status IN ('active','suspended')) DEFAULT 'active',
  card_version INTEGER NOT NULL DEFAULT 1,   -- bump on reissue; old tokens stop verifying
  suspended_reason TEXT
);
CREATE TABLE card_events (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('issued','reissued','suspended','reinstated')),
  reason TEXT, actor_id TEXT, created_at TEXT NOT NULL
);
CREATE TABLE card_checks (
  member_no INTEGER NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (member_no, day)               -- counts only; no IP or venue stored
);

CREATE TABLE events (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, tags_json TEXT NOT NULL DEFAULT '[]',
  visibility TEXT NOT NULL CHECK (visibility IN ('public','members')),
  status TEXT NOT NULL CHECK (status IN ('draft','published','cancelled')),
  starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, venue_name TEXT, address TEXT, neighborhood TEXT,
  capacity INTEGER NOT NULL, max_guests INTEGER NOT NULL DEFAULT 1, rsvp_closes_at TEXT NOT NULL,
  description_md TEXT NOT NULL, host TEXT, cancel_note TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE rsvps (
  event_id TEXT NOT NULL REFERENCES events(id), user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('confirmed','waitlisted','cancelled')),
  guests INTEGER NOT NULL DEFAULT 0, dietary TEXT, waitlist_pos INTEGER,
  checked_in_at TEXT, reminded_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE partners (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('venue','employer','clinician','patron','mentor')),
  category TEXT, neighborhood TEXT, address TEXT, website TEXT, hours_url TEXT, logo_r2_key TEXT,
  contact_name TEXT, contact_email TEXT, is_public INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE perks (
  id TEXT PRIMARY KEY, partner_id TEXT NOT NULL REFERENCES partners(id), offer TEXT NOT NULL,
  terms TEXT, category TEXT NOT NULL, starts_on TEXT, expires_on TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE partner_inquiries (
  id TEXT PRIMARY KEY, org TEXT NOT NULL, contact_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
  type TEXT NOT NULL, message TEXT, status TEXT NOT NULL DEFAULT 'new', partner_id TEXT, created_at TEXT NOT NULL
);

CREATE TABLE mentors (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, title TEXT, company TEXT,
  industries_json TEXT NOT NULL, formats_json TEXT NOT NULL, capacity INTEGER NOT NULL DEFAULT 2,
  bio TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE mentorship_requests (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), industry TEXT NOT NULL, goal TEXT NOT NULL,
  note TEXT, format TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('open','matched','withdrawn')),
  replaces_match_id TEXT, created_at TEXT NOT NULL
);
CREATE TABLE mentorship_matches (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES mentorship_requests(id),
  mentor_id TEXT NOT NULL REFERENCES mentors(id), user_id TEXT NOT NULL REFERENCES users(id),
  started_at TEXT NOT NULL, ended_at TEXT, end_reason TEXT
);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY, partner_id TEXT NOT NULL REFERENCES partners(id), title TEXT NOT NULL,
  location_type TEXT NOT NULL CHECK (location_type IN ('nyc','remote','hybrid')), location TEXT,
  employment_type TEXT NOT NULL, salary_range TEXT, description_md TEXT NOT NULL, contact_email TEXT NOT NULL,
  industry TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('open','closed')), closes_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE intro_requests (
  id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), user_id TEXT NOT NULL REFERENCES users(id),
  note TEXT, resume_r2_key TEXT, status TEXT NOT NULL CHECK (status IN ('new','sent','declined')),
  created_at TEXT NOT NULL, acted_at TEXT, UNIQUE (job_id, user_id)
);

CREATE TABLE care_requests (                 -- readable only by care_coordinator (§3.9 rule 6)
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  language TEXT NOT NULL, format TEXT NOT NULL, urgency TEXT NOT NULL CHECK (urgency IN ('this_week','few_weeks','not_urgent')),
  contact_method TEXT NOT NULL, contact_value TEXT NOT NULL, note TEXT, share_consent_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new','contacted','referred','closed','withdrawn')),
  coordinator_id TEXT, referral_partner TEXT, created_at TEXT NOT NULL, contacted_at TEXT, closed_at TEXT
);

CREATE TABLE announcements (id TEXT PRIMARY KEY, title TEXT NOT NULL, body_md TEXT NOT NULL, published_at TEXT NOT NULL, author_id TEXT REFERENCES users(id));
CREATE TABLE exports (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('pending','ready','expired')),
  r2_key TEXT, requested_at TEXT NOT NULL, ready_at TEXT, expires_at TEXT
);
CREATE TABLE contact_messages (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, topic TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE waitlist (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, city TEXT, reason TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL); -- §4 "settings" values
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, at TEXT NOT NULL, actor_id TEXT, action TEXT NOT NULL,
  entity TEXT NOT NULL, entity_id TEXT, ip_country TEXT, detail_json TEXT   -- never contains care-request content or document bytes
);
CREATE INDEX audit_entity ON audit_log(entity, entity_id, at);
