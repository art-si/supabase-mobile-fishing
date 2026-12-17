-- One operator-owned switch for posts, fishing spots and replies.
-- Only the project operator updates this row. Clients can read the state.
create table fishing_private.comment_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null
);
alter table fishing_private.comment_settings enable row level security;
revoke all on fishing_private.comment_settings from public, anon, authenticated;
grant select (enabled) on fishing_private.comment_settings to anon, authenticated, service_role;
create policy comment_state_read on fishing_private.comment_settings
  for select to anon, authenticated using (true);

insert into fishing_private.comment_settings(enabled) values (true);

create function public.fishing_comments_enabled()
returns boolean language sql stable security invoker set search_path = ''
as $$
  select coalesce((select enabled from fishing_private.comment_settings), false)
$$;
revoke all on function public.fishing_comments_enabled() from public;
grant execute on function public.fishing_comments_enabled() to anon, authenticated, service_role;

-- Retain the existing insert and moderation triggers. A BEFORE UPDATE row
-- trigger must return NEW when enabled or the moderator's edit is discarded.
create or replace function fishing_private.reject_new_comment()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if not public.fishing_comments_enabled() then
    raise exception 'COMMENTS_DISABLED' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function fishing_private.reject_new_comment() from public, anon, authenticated, service_role;
