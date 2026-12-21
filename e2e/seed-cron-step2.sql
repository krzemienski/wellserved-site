-- Retention-job fixtures (staging only): ids prefixed g6-.
DELETE FROM application_documents WHERE application_id LIKE 'g6-a-%';
DELETE FROM application_replies WHERE application_id LIKE 'g6-a-%';
DELETE FROM applications WHERE id LIKE 'g6-a-%';
DELETE FROM users WHERE id LIKE 'g6-u-%';
INSERT INTO users (id, clerk_user_id, email, roles, created_at, updated_at) VALUES
 ('g6-u-A','test_g6A','g6a+clerk_test@example.com','["member"]', datetime('now','-60 days'), datetime('now','-60 days')),
 ('g6-u-B','test_g6B','g6b+clerk_test@example.com','["applicant"]', datetime('now','-20 days'), datetime('now','-20 days')),
 ('g6-u-C','test_g6C','g6c+clerk_test@example.com','["applicant"]', datetime('now','-50 days'), datetime('now','-50 days')),
 ('g6-u-D','test_g6D','g6d+clerk_test@example.com','["applicant"]', datetime('now','-10 days'), datetime('now','-10 days')),
 ('g6-u-E','test_g6E','g6e+clerk_test@example.com','["applicant"]', datetime('now','-120 days'), datetime('now','-120 days')),
 ('g6-u-F','test_g6F','g6f+clerk_test@example.com','["applicant"]', datetime('now','-12 days'), datetime('now','-12 days'));
INSERT INTO applications (id, user_id, status, step, answers_json, submitted_at, decided_at, created_at, updated_at) VALUES
 ('g6-a-A','g6-u-A','approved',5,'{}', strftime('%Y-%m-%dT%H:%M:%fZ','now','-45 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-40 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-50 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-40 days')),
 ('g6-a-B','g6-u-B','declined',5,'{}', strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-20 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 days')),
 ('g6-a-C','g6-u-C','needs_info',5,'{}', strftime('%Y-%m-%dT%H:%M:%fZ','now','-40 days'), NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-45 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-35 days')),
 ('g6-a-D','g6-u-D','needs_info',5,'{}', strftime('%Y-%m-%dT%H:%M:%fZ','now','-8 days'), NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-5 days')),
 ('g6-a-E','g6-u-E','draft',2,'{}', NULL, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-120 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-100 days')),
 ('g6-a-F','g6-u-F','draft',3,'{}', NULL, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now','-12 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 days'));
INSERT INTO application_replies (id, application_id, author, body, created_at) VALUES
 ('g6-r-C','g6-a-C','staff','Please upload a clearer release certificate.', strftime('%Y-%m-%dT%H:%M:%fZ','now','-35 days')),
 ('g6-r-D','g6-a-D','staff','Please upload a clearer release certificate.', strftime('%Y-%m-%dT%H:%M:%fZ','now','-5 days'));
INSERT INTO application_documents (id, application_id, kind, r2_key, filename, content_type, bytes, uploaded_at) VALUES
 ('g6-d-A1','g6-a-A','release_certificate','applications/g6-a-A/g6-d-A1','release.pdf','application/pdf',1000, strftime('%Y-%m-%dT%H:%M:%fZ','now','-46 days')),
 ('g6-d-A2','g6-a-A','lone_soldier_certificate','applications/g6-a-A/g6-d-A2','lone.pdf','application/pdf',1000, strftime('%Y-%m-%dT%H:%M:%fZ','now','-46 days')),
 ('g6-d-B1','g6-a-B','release_certificate','applications/g6-a-B/g6-d-B1','release.pdf','application/pdf',1000, strftime('%Y-%m-%dT%H:%M:%fZ','now','-16 days')),
 ('g6-d-C1','g6-a-C','release_certificate','applications/g6-a-C/g6-d-C1','release.pdf','application/pdf',1000, strftime('%Y-%m-%dT%H:%M:%fZ','now','-41 days')),
 ('g6-d-E1','g6-a-E','release_certificate','applications/g6-a-E/g6-d-E1','release.pdf','application/pdf',1000, strftime('%Y-%m-%dT%H:%M:%fZ','now','-100 days'));
