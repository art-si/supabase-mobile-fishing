-- Phone OTP signup can create an unusable random password. Keep only a pending
-- user ID, never a credential. This flag drives onboarding, not authentication.
create table fishing_private.phone_password_pending (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table fishing_private.phone_password_pending enable row level security;
revoke all on fishing_private.phone_password_pending from public, anon, authenticated, service_role;

create function fishing_private.track_phone_password() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if nullif(new.phone, '') is not null and new.phone_confirmed_at is null
       and nullif(new.email, '') is null then
      insert into fishing_private.phone_password_pending(user_id)
      values (new.id) on conflict do nothing;
    end if;
  elsif old.phone_confirmed_at is not null
    and new.encrypted_password is distinct from old.encrypted_password
    and nullif(new.encrypted_password, '') is not null then
    delete from fishing_private.phone_password_pending where user_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function fishing_private.track_phone_password() from public, anon, authenticated, service_role;

create trigger fishing_phone_password_setup after insert or update of encrypted_password
on auth.users for each row execute function fishing_private.track_phone_password();

-- Recover only documented phone signups with no subsequent account change or
-- password login. Preserve the existing result for incomplete historical data.
insert into fishing_private.phone_password_pending(user_id)
select u.id
from auth.users u
where nullif(u.phone, '') is not null and nullif(u.email, '') is null
  and u.deleted_at is null
  and exists (
    select 1 from auth.audit_log_entries a
    where a.payload->>'actor_id' = u.id::text
      and a.payload->>'action' = 'user_confirmation_requested'
      and a.payload->'traits'->>'provider' = 'phone'
      and a.created_at between u.created_at - interval '5 seconds' and u.created_at + interval '5 seconds'
  )
  and not exists (
    select 1 from auth.audit_log_entries a
    where a.payload->>'actor_id' = u.id::text and a.payload->>'action' in ('user_modified', 'login')
  )
  and not exists (
    select 1 from auth.sessions s join auth.mfa_amr_claims m on m.session_id = s.id
    where s.user_id = u.id and m.authentication_method = 'password'
  )
on conflict do nothing;

-- The hosted project adds its own disabled-account guard to this function.
-- Amend only the state expression, preserving that guard and the original ACL.
do $$
declare
  source text := pg_get_functiondef('fishing_private.password_configured()'::regprocedure);
  previous text := $expr$coalesce(u.encrypted_password <> '', false)$expr$;
begin
  if strpos(source, previous) = 0 then
    raise exception 'Unexpected password_configured definition';
  end if;
  execute replace(source, previous, previous || $expr$
    and not exists (select 1 from fishing_private.phone_password_pending p where p.user_id = u.id)$expr$);
end;
$$;
