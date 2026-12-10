-- The archive is private; no anonymous or authenticated object policy is added.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('fishing-security-archive', 'fishing-security-archive', false, 20971520, array['application/octet-stream'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'fishing-security-archive'
      and name = 'fishing-security-archive'
      and public = false
      and file_size_limit = 20971520
      and allowed_mime_types = array['application/octet-stream']
  ) then
    raise exception 'Existing security archive bucket does not match the required private configuration';
  end if;
end
$$;
