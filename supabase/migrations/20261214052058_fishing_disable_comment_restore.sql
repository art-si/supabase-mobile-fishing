-- A comment retained for an unresolved report must not become public during suspension.
create trigger fishing_disable_comment_restore
before update of status on public.comments
for each row when (new.status = 'published' and old.status is distinct from new.status)
execute function fishing_private.reject_new_comment();
