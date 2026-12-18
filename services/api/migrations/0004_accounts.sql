-- JOD's own accounts (DECISIONS D20/D21): e-mail + password sign-in; the mobile number is proven once by SMS OTP
-- at sign-up and is also where password-reset codes go. Roles stay in org_members.
ALTER TABLE users
  ADD COLUMN phone text CHECK (phone ~ '^\+66[0-9]{9}$'),            -- E.164, Thai mobile
  ADD COLUMN phone_verified_at timestamptz,
  ADD COLUMN tokens_valid_after timestamptz;                         -- sessions issued before this are refused (password reset)
CREATE UNIQUE INDEX users_verified_phone ON users (phone) WHERE phone_verified_at IS NOT NULL;

CREATE TABLE password_credentials (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(email) AND char_length(email) <= 254),
  password_hash text NOT NULL,                                       -- scrypt$N$r$p$salt$hash (base64url)
  failed_attempts int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX password_credentials_email ON password_credentials (email);

-- One row per code sent. Only an HMAC of the code is stored; the row id is the opaque "verificationId".
-- Rows outlive a restarted sign-up (user_id → NULL) so the per-number sending limits still count them.
CREATE TABLE phone_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  phone text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('verify_phone','reset_password')),
  code_hash bytea NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
CREATE INDEX phone_otps_recent ON phone_otps (phone, created_at);
