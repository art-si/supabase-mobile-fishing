-- Profile nickname, biography and avatar can be visible to other users too.
do $migration$
declare source text:=pg_get_functiondef('fishing_private.write_api(text,jsonb)'::regprocedure);
  old_guard text:='action in (''save_post'',''save_spot'',''update_content'',''comment'')';
begin
  if (length(source)-length(replace(source,old_guard,'')))<>length(old_guard) then
    raise exception 'Unexpected publication guard';
  end if;
  execute replace(source,old_guard,
    'action in (''save_post'',''save_spot'',''update_content'',''comment'',''update_profile'')');
end $migration$;
