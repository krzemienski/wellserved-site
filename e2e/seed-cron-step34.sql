-- Step 3/4 cron fixtures (staging only): ids prefixed g7-.
DELETE FROM rsvps WHERE event_id LIKE 'g7-%' OR user_id LIKE 'g7-%';
DELETE FROM events WHERE id LIKE 'g7-%';
DELETE FROM card_checks WHERE member_no IN (9801, 9802, 9803, 9804, 9805);
DELETE FROM card_events WHERE user_id LIKE 'g7-%';
DELETE FROM members WHERE user_id LIKE 'g7-%';
DELETE FROM application_documents WHERE application_id LIKE 'g7-%';
DELETE FROM application_replies WHERE application_id LIKE 'g7-%';
DELETE FROM applications WHERE user_id LIKE 'g7-%';
DELETE FROM mentorship_requests WHERE user_id LIKE 'g7-%';
DELETE FROM care_requests WHERE user_id LIKE 'g7-%';
DELETE FROM exports WHERE user_id LIKE 'g7-%';
DELETE FROM audit_log WHERE action = 'g7_fixture';
DELETE FROM users WHERE id LIKE 'g7-%';
INSERT INTO users (id, clerk_user_id, email, full_name, roles, notify_json, deletion_scheduled_at, created_at, updated_at) VALUES
 ('g7-u-DEL','test_g7DEL','g7del+clerk_test@example.com','Dee Lete','["member"]','{"events":true,"reminders":true,"jobs":true,"news":true}', strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hours'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-14 days')),
 ('g7-u-KEEP','test_g7KEEP','g7keep+clerk_test@example.com','Kee Pme','["member"]','{"events":true,"reminders":true,"jobs":true,"news":true}', strftime('%Y-%m-%dT%H:%M:%fZ','now','+5 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-9 days')),
 ('g7-u-R1','test_g7R1','g7r1+clerk_test@example.com','Rem One','["member"]','{"events":true,"reminders":true,"jobs":true,"news":true}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')),
 ('g7-u-R2','test_g7R2','g7r2+clerk_test@example.com','Rem Two','["member"]','{"events":true,"reminders":false,"jobs":true,"news":true}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')),
 ('g7-u-R3','test_g7R3','g7r3+clerk_test@example.com','Rem Three','["member"]','{"events":true,"reminders":true,"jobs":true,"news":true}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days'));
INSERT INTO members (user_id, member_no, since, card_status, card_version) VALUES
 ('g7-u-DEL',9801,'2026-02-01T00:00:00.000Z','active',1), ('g7-u-KEEP',9802,'2026-02-01T00:00:00.000Z','active',1),
 ('g7-u-R1',9803,'2026-02-01T00:00:00.000Z','active',1), ('g7-u-R2',9804,'2026-02-01T00:00:00.000Z','active',1), ('g7-u-R3',9805,'2026-02-01T00:00:00.000Z','active',1);
INSERT INTO card_events (id, user_id, kind, created_at) VALUES ('g7-ce-1','g7-u-DEL','issued', strftime('%Y-%m-%dT%H:%M:%fZ','now','-50 days'));
INSERT INTO card_checks (member_no, day, count) VALUES (9801, '2026-12-01', 3);
INSERT INTO applications (id, user_id, status, step, answers_json, submitted_at, decided_at, created_at, updated_at) VALUES
 ('g7-a-DEL','g7-u-DEL','approved',5,'{"fullName":"Dee Lete"}', strftime('%Y-%m-%dT%H:%M:%fZ','now','-55 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-50 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-58 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-50 days'));
INSERT INTO application_replies (id, application_id, author, body, created_at) VALUES ('g7-r-1','g7-a-DEL','applicant','reply', strftime('%Y-%m-%dT%H:%M:%fZ','now','-52 days'));
INSERT INTO application_documents (id, application_id, kind, r2_key, filename, content_type, bytes, uploaded_at, deleted_at) VALUES
 ('g7-d-1','g7-a-DEL','release_certificate','applications/g7-a-DEL/g7-d-1','r.pdf','application/pdf',1000, strftime('%Y-%m-%dT%H:%M:%fZ','now','-56 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-20 days'));
INSERT INTO mentorship_requests (id, user_id, industry, goal, note, format, status, created_at) VALUES ('g7-mr-1','g7-u-DEL','Tech','Find a job',NULL,'Either','open', strftime('%Y-%m-%dT%H:%M:%fZ','now','-20 days'));
INSERT INTO care_requests (id, user_id, language, format, urgency, contact_method, contact_value, share_consent_at, status, created_at) VALUES ('g7-cr-1','g7-u-DEL','English','Either','not_urgent','Email','g7del+clerk_test@example.com', strftime('%Y-%m-%dT%H:%M:%fZ','now','-20 days'),'new', strftime('%Y-%m-%dT%H:%M:%fZ','now','-20 days'));
INSERT INTO exports (id, user_id, status, requested_at) VALUES ('g7-x-1','g7-u-DEL','pending', strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 days'));
INSERT INTO audit_log (id, at, actor_id, action, entity, entity_id) VALUES ('g7-al-1', strftime('%Y-%m-%dT%H:%M:%fZ','now','-20 days'), 'g7-u-DEL', 'g7_fixture', 'user', 'g7-u-DEL');
INSERT INTO events (id, title, category, tags_json, visibility, status, starts_at, ends_at, venue_name, address, neighborhood, capacity, max_guests, rsvp_closes_at, description_md, host, created_at, updated_at) VALUES
 ('g7-e-R','Reminder Dinner','dinners','[]','members','published', strftime('%Y-%m-%dT%H:%M:%fZ','now','+10 hours'), strftime('%Y-%m-%dT%H:%M:%fZ','now','+13 hours'),'Kitchen','1 Example St','SoHo',12,1, strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 hours'),'Dinner.','Chef', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('g7-e-LATER','Later Dinner','dinners','[]','members','published', strftime('%Y-%m-%dT%H:%M:%fZ','now','+3 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','+3 days','+3 hours'),'Kitchen','1 Example St','SoHo',12,1, strftime('%Y-%m-%dT%H:%M:%fZ','now','+2 days'),'Dinner.','Chef', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT INTO rsvps (event_id, user_id, status, guests, waitlist_pos, reminded_at, created_at, updated_at) VALUES
 ('g7-e-R','g7-u-R1','confirmed',0,NULL,NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')),
 ('g7-e-R','g7-u-R2','confirmed',1,NULL,NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')),
 ('g7-e-R','g7-u-R3','confirmed',0,NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hours'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')),
 ('g7-e-R','g7-u-KEEP','waitlisted',0,1,NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')),
 ('g7-e-R','g7-u-DEL','confirmed',0,NULL,NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')),
 ('g7-e-LATER','g7-u-R1','confirmed',0,NULL,NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days'));
