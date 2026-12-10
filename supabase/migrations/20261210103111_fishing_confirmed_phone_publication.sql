-- Protect content-producing RPCs even if a different Auth provider is enabled.
-- Existing deletion, withdrawal, reads and private reporting remain available.
create function fishing_private.require_confirmed_phone() returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (
    select 1 from auth.users u
    where u.id=auth.uid() and nullif(btrim(u.phone),'') is not null
      and u.phone_confirmed_at is not null
  ) then raise exception 'PHONE_CONFIRMATION_REQUIRED'; end if;
end $$;
revoke all on function fishing_private.require_confirmed_phone() from public,anon,authenticated,service_role;

-- Preserve the existing implementations and grants. Abort the whole migration if
-- a dispatcher has drifted, instead of silently installing an incomplete guard.
do $migration$
declare item record; source text; anchor text:=E'\nbegin\n'; position_at integer;
begin
  for item in select * from (values
    ('fishing_private.write_api(text,jsonb)', 'action in (''save_post'',''save_spot'',''update_content'',''comment'')'),
    ('fishing_private.spot_community(text,jsonb)', 'p_action=''comment'''),
    ('fishing_private.zones_write(text,jsonb)', 'action=''submit'''),
    ('fishing_private.zone_feedback_api(text,jsonb)', 'action=''vote''')
  ) as guarded(signature, condition) loop
    source:=pg_get_functiondef(item.signature::regprocedure);
    position_at:=strpos(source,anchor);
    if position_at=0 or position('fishing_private.require_confirmed_phone()' in source)>0 then
      raise exception 'Unexpected publication dispatcher: %',item.signature;
    end if;
    source:=substr(source,1,position_at+length(anchor)-1)
      || '  if ' || item.condition || E' then perform fishing_private.require_confirmed_phone(); end if;\n'
      || substr(source,position_at+length(anchor));
    execute source;
  end loop;
end $migration$;
