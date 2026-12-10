-- Ops-only metadata. Encrypted log bodies stay in the private Storage bucket.
create table fishing_private.security_archive_runs (
  window_end timestamptz primary key,
  state text not null check (state in ('running','succeeded','failed')),
  lease uuid,
  lease_until timestamptz,
  attempts integer not null check (attempts between 1 and 5),
  object_name text,
  archive_bytes bigint,
  edge_count integer,
  audit_count integer,
  updated_at timestamptz not null default clock_timestamp(),
  check ((state = 'running') = (lease is not null and lease_until is not null))
);
alter table fishing_private.security_archive_runs enable row level security;
revoke all on fishing_private.security_archive_runs from public, anon, authenticated;
grant usage on schema fishing_private to service_role;
grant select, insert, update on fishing_private.security_archive_runs to service_role;

create function public.fishing_archive_claim(p_window_end timestamptz)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare job fishing_private.security_archive_runs; stamp timestamptz := clock_timestamp();
begin
  if p_window_end is null or p_window_end > stamp - interval '5 minutes'
    or p_window_end < stamp - interval '21 hours'
    or date_trunc('hour',p_window_end + interval '15 minutes') <> p_window_end + interval '15 minutes'
  then raise exception 'INVALID_ARCHIVE_WINDOW'; end if;
  lock table fishing_private.security_archive_runs in share row exclusive mode;
  select * into job from fishing_private.security_archive_runs where window_end=p_window_end;
  if found and job.state='succeeded' then return jsonb_build_object('state','complete'); end if;
  if exists(select 1 from fishing_private.security_archive_runs where state='running' and lease_until > stamp)
  then return jsonb_build_object('state','busy'); end if;
  update fishing_private.security_archive_runs set state='failed',lease=null,lease_until=null,updated_at=stamp
    where state='running' and lease_until <= stamp;
  if job.attempts >= 5 then return jsonb_build_object('state','retry_limit'); end if;
  insert into fishing_private.security_archive_runs(window_end,state,lease,lease_until,attempts)
    values(p_window_end,'running',gen_random_uuid(),stamp + interval '3 minutes',1)
  on conflict(window_end) do update set state='running',lease=gen_random_uuid(),lease_until=stamp + interval '3 minutes',
    attempts=security_archive_runs.attempts+1,updated_at=stamp
  returning * into job;
  return jsonb_build_object('state','claimed','lease',job.lease);
end $$;

create function public.fishing_archive_finish(p_window_end timestamptz,p_lease uuid,p_succeeded boolean,
  p_object_name text default null,p_bytes bigint default null,p_edge_count integer default null,p_audit_count integer default null)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if p_succeeded is null then raise exception 'INVALID_ARCHIVE_RESULT'; end if;
  if p_succeeded and (p_object_name is null or p_object_name !~ '^[0-9TZ.:-]+-[a-f0-9-]{36}[.]flog$'
    or p_bytes is null or p_bytes < 33 or p_bytes > 20971520
    or p_edge_count is null or p_edge_count < 0 or p_audit_count is null or p_audit_count < 0)
  then raise exception 'INVALID_ARCHIVE_RESULT'; end if;
  update fishing_private.security_archive_runs set state=case when p_succeeded then 'succeeded' else 'failed' end,
    lease=null,lease_until=null,object_name=case when p_succeeded then p_object_name end,
    archive_bytes=case when p_succeeded then p_bytes end,edge_count=case when p_succeeded then p_edge_count end,
    audit_count=case when p_succeeded then p_audit_count end,updated_at=clock_timestamp()
    where window_end=p_window_end and state='running' and lease=p_lease and lease_until > clock_timestamp();
  get diagnostics changed = row_count;
  return changed=1;
end $$;

revoke all on function public.fishing_archive_claim(timestamptz) from public,anon,authenticated;
revoke all on function public.fishing_archive_finish(timestamptz,uuid,boolean,text,bigint,integer,integer) from public,anon,authenticated;
grant execute on function public.fishing_archive_claim(timestamptz) to service_role;
grant execute on function public.fishing_archive_finish(timestamptz,uuid,boolean,text,bigint,integer,integer) to service_role;

create function public.fishing_archive_usage() returns jsonb
language sql stable security invoker set search_path='' as $$
  select case when count(*) filter(where metadata->>'size' is null or metadata->>'size' !~ '^[0-9]{1,16}$')>0 then null else jsonb_build_object(
    'projectBytes',coalesce(sum(case when metadata->>'size' ~ '^[0-9]{1,16}$' then (metadata->>'size')::bigint else 0 end),0),
    'archiveBytes',coalesce(sum(case when bucket_id='fishing-security-archive' and metadata->>'size' ~ '^[0-9]{1,16}$' then (metadata->>'size')::bigint else 0 end),0)
  ) end from storage.objects;
$$;
revoke all on function public.fishing_archive_usage() from public,anon,authenticated;
grant execute on function public.fishing_archive_usage() to service_role;

-- Only postgres/cron may dispatch; pg_net stores short-lived HMAC proofs, not keys.
create function fishing_private.dispatch_security_archive() returns bigint
language plpgsql security invoker set search_path='' as $$
declare secret text; stamp text; selected_end timestamptz; window_stamp text; signature text; request_id bigint;
  latest timestamptz := date_trunc('hour',clock_timestamp()) - interval '15 minutes';
begin
  select candidate into selected_end
  from generate_series(
    greatest(coalesce((select min(window_end) from fishing_private.security_archive_runs),latest),latest-interval '19 hours'),
    latest,interval '1 hour') candidate
  left join fishing_private.security_archive_runs r on r.window_end=candidate
  where (r.window_end is null or r.state<>'succeeded') and coalesce(r.attempts,0)<5
    and (r.lease_until is null or r.lease_until<=clock_timestamp())
  order by candidate limit 1;
  if selected_end is null then return null; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='fishing_security_archive_hmac';
  if secret is null or secret !~ '^[a-f0-9]{64}$' then raise exception 'ARCHIVE_NOT_CONFIGURED'; end if;
  stamp:=floor(extract(epoch from clock_timestamp()))::bigint::text;
  window_stamp:=floor(extract(epoch from selected_end))::bigint::text;
  signature:=encode(extensions.hmac('fishing-security-archive.v2.'||stamp||'.'||window_stamp,secret,'sha256'),'hex');
  select net.http_post(
    url:='https://jupuypvmgjpnpntfetqv.supabase.co/functions/v1/security-log-archive',
    headers:=jsonb_build_object('Content-Type','application/json','x-archive-time',stamp,'x-archive-window',window_stamp,'x-archive-signature',signature),
    body:='{}'::jsonb,timeout_milliseconds:=120000) into request_id;
  return request_id;
end $$;
revoke all on function fishing_private.dispatch_security_archive() from public,anon,authenticated,service_role;

-- Real managed schedule is activated only after deployment and restoration checks.
do $$ declare job bigint;
begin
  if not exists(select 1 from pg_namespace where nspname='cron') then return; end if;
  select cron.schedule('fishing-security-archive','*/5 * * * *','select fishing_private.dispatch_security_archive();') into job;
  perform cron.alter_job(job,active:=false);
end $$;
