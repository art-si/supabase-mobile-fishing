-- Suspend new comments, including replies and attachment-only posts, for every client.
-- Keep history, owner deletion and moderation available.
create function fishing_private.reject_new_comment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'COMMENTS_DISABLED' using errcode = '42501';
end;
$$;

revoke all on function fishing_private.reject_new_comment() from public, anon, authenticated, service_role;

create trigger fishing_disable_post_comments
before insert on public.comments
for each statement execute function fishing_private.reject_new_comment();

create trigger fishing_disable_spot_comments
before insert on fishing_private.spot_discussions
for each statement execute function fishing_private.reject_new_comment();
