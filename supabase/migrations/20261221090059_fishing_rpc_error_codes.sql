-- Upgrade the actual routines in place. Keep signatures, owners, grants, search paths,
-- volatility, security mode, transactions and old client-visible messages intact.
-- Only literal, symbolic business exceptions in fishing-owned PL/pgSQL are eligible.
-- https://docs.postgrest.org/en/stable/references/errors.html#raise-headers
do $upgrade$
declare
  routine record;
  source text;
  original text;
  item text[];
  business_code text;
  http_status integer;
  replacement text;
  -- Accept both RAISE EXCEPTION 'CODE' and RAISE EXCEPTION USING MESSAGE='CODE'.
  pattern constant text := $re$(\mraise\s+exception\s+(?:using\s+message\s*=\s*)?'([^']+)'(?:(?:\s+using\s+|,\s*)errcode\s*=\s*'(P0001|22023|42501|28000)')?\s*;)$re$;
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'fishing_private' and p.proname = 'write_api'
      and p.proowner <> (select oid from pg_roles where rolname = current_user)
  ) then
    raise exception 'Run this migration as the fishing routine owner';
  end if;
  for routine in
    select p.oid, p.proname, p.prosrc, pg_get_functiondef(p.oid) as definition
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'fishing_private' or
          (n.nspname = 'public' and p.proname like 'fishing\_%'))
      and p.prokind = 'f' and p.prolang = (select oid from pg_language where lanname = 'plpgsql')
      and p.proowner = (select oid from pg_roles where rolname = current_user)
      and p.prosrc ~* '\mraise\s+exception\M'
  loop
    original := routine.prosrc;
    source := original;
    -- The nested review lookup deliberately treats a missing target as an empty result.
    -- Inspect the structured PostgREST envelope, rethrow every other failure.
    if routine.proname = 'report_target' then
      source := regexp_replace(source,
        $re$exception\s+when\s+raise_exception\s+then\s+if\s+sqlerrm\s*=\s*'NOT_FOUND'$re$,
        $handler$exception when sqlstate 'PGRST' then
      if (sqlerrm::jsonb ->> 'code') = 'NOT_FOUND'$handler$, 'i');
      if source = original then raise exception 'Unexpected report_target exception handler'; end if;
    end if;
    for item in select distinct regexp_matches(original, pattern, 'gi') loop
      business_code := case when routine.proname = 'guard_community_publication' and item[3] = '42501'
        then 'PUBLICATION_RESTRICTED' else item[2] end;
      if business_code !~ '^[A-Z][A-Z0-9_]*$' then
        raise exception 'Unexpected business error in %', routine.oid::regprocedure;
      end if;
      -- Preserve existing HTTP categories. A 401 would wrongly trigger token refresh.
      http_status := case when item[3] in ('42501', '28000') then 403 else 400 end;
      replacement := format('raise sqlstate ''PGRST'' using message = %L, detail = %L;',
        json_build_object('code', business_code, 'message', item[2])::text,
        json_build_object('status', http_status, 'headers', '{}'::json)::text);
      source := replace(source, item[1], replacement);
    end loop;
    if source ~* '\mraise\s+exception\M' then
      raise exception 'Unhandled exception format in %', routine.oid::regprocedure;
    end if;
    if strpos(routine.definition, original) = 0 then
      raise exception 'Cannot locate body of %', routine.oid::regprocedure;
    end if;
    execute replace(routine.definition, original, source);
  end loop;
end
$upgrade$;
