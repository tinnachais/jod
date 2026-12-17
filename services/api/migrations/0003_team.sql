-- O08 team management: single-use invitation links (no e-mail infrastructure yet).
-- Only the SHA-256 of the token is stored; the link is shown once to the inviter.
CREATE TABLE org_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  role text NOT NULL CHECK (role IN ('owner','org_admin','site_manager','integration_engineer','analyst')),
  site_ids uuid[] NOT NULL DEFAULT '{}',
  label text CHECK (char_length(label) <= 120),          -- inviter's note, e.g. who it is for
  token_hash bytea NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_by uuid REFERENCES users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  CHECK (accepted_at IS NULL OR revoked_at IS NULL)
);
CREATE INDEX org_invitations_open ON org_invitations (org_id) WHERE accepted_at IS NULL AND revoked_at IS NULL;

ALTER TABLE org_members ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE org_members ADD COLUMN revoked_at timestamptz;
CREATE INDEX org_members_org ON org_members (org_id) WHERE status = 'active';
