/*
  DRAFT RU-ONLY TARGET SCHEMA. DO NOT APPLY TO GLOBAL SUPABASE.

  Preserves the canonical Supabase auth.users UUID and bcrypt password hash,
  but intentionally does not copy Supabase sessions or refresh tokens.
*/

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS app;
CREATE SCHEMA IF NOT EXISTS app_identity;

CREATE TABLE app_identity.users (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  encrypted_password text NOT NULL,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  disabled_at timestamptz,
  CONSTRAINT app_identity_users_email_shape
    CHECK (email = lower(btrim(email)) AND email <> ''),
  CONSTRAINT app_identity_users_password_hash_shape
    CHECK (encrypted_password LIKE '$2%')
);

CREATE UNIQUE INDEX app_identity_users_email_idx
  ON app_identity.users (lower(email));

CREATE TABLE app_identity.refresh_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_identity.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  family_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  rotated_at timestamptz,
  revoked_at timestamptz,
  user_agent text,
  ip_hash text,
  CONSTRAINT app_identity_refresh_expiry CHECK (expires_at > created_at)
);

CREATE INDEX app_identity_refresh_sessions_user_idx
  ON app_identity.refresh_sessions (user_id, created_at DESC);

CREATE TABLE app_identity.password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_identity.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CONSTRAINT app_identity_reset_expiry CHECK (expires_at > created_at)
);

CREATE INDEX app_identity_password_reset_user_idx
  ON app_identity.password_reset_tokens (user_id, created_at DESC);

CREATE FUNCTION app.current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $current_user_id$
  SELECT nullif(pg_catalog.current_setting('app.user_id', true), '')::uuid
$current_user_id$;

REVOKE ALL ON SCHEMA app_identity FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA app_identity FROM PUBLIC;
REVOKE ALL ON FUNCTION app.current_user_id() FROM PUBLIC;

COMMENT ON FUNCTION app.current_user_id() IS
  'Returns the trainer UUID set with SET LOCAL by the authenticated RU API transaction.';

