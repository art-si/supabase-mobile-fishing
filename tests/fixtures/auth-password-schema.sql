-- Minimal managed Auth objects for exercising the phone password migration.
create table auth.users (
  id uuid primary key, encrypted_password text, phone text, phone_confirmed_at timestamptz,
  email text, created_at timestamptz default now(), deleted_at timestamptz
);
create table auth.audit_log_entries (payload jsonb, created_at timestamptz default now());
create table auth.sessions (id uuid primary key, user_id uuid);
create table auth.mfa_amr_claims (session_id uuid, authentication_method text);
