-- 0002 Operator onboarding & catalog review support.
ALTER TABLE claims ADD COLUMN evidence_note text;
ALTER TABLE claims ADD COLUMN reviewed_at timestamptz;
ALTER TABLE site_versions ADD COLUMN submitted_at timestamptz;
-- At most one open (draft or submitted) version per site.
CREATE UNIQUE INDEX site_versions_one_open ON site_versions(site_id) WHERE state IN ('draft','submitted');
CREATE INDEX site_versions_queue_idx ON site_versions(state, submitted_at) WHERE state = 'submitted';
CREATE INDEX audit_target_idx ON audit_log(target_id, created_at DESC);
CREATE INDEX audit_org_idx ON audit_log(org_id, created_at DESC);
