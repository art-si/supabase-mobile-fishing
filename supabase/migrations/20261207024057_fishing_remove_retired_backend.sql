-- Complete the 20261120163909 retirement. Only current public/private content
-- remains; never turn a former friends-only item into public content.
begin;
set local lock_timeout = '5s';

create or replace function fishing_private.can_view(author uuid,audience text)
returns boolean language sql stable security definer set search_path='' as $$
  select author=(select auth.uid()) or
    (audience='public' and not fishing_private.is_blocked(author,(select auth.uid())));
$$;

-- Blocking still drives profile/feed/notification refreshes on both accounts.
-- Keep the existing trigger and privileges, but remove all chat branches.
create or replace function fishing_private.notify_social_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare a uuid; b uuid;
begin
  if TG_TABLE_SCHEMA<>'public' or TG_TABLE_NAME<>'blocks' or TG_OP not in ('INSERT','DELETE') then
    raise exception 'INVALID_TRIGGER';
  end if;
  if TG_OP='DELETE' then a:=OLD.blocker_id;b:=OLD.blocked_id;
  else a:=NEW.blocker_id;b:=NEW.blocked_id;end if;
  perform fishing_private.notify_social_user(a);
  if b is distinct from a then perform fishing_private.notify_social_user(b);end if;
  return null;
end $$;
alter function fishing_private.notify_social_change() rename to notify_block_change;

-- Preserve each current implementation and its grants. Fail rather than install
-- a partial cleanup if a previously audited dependency has changed.
do $$
declare signature text; source text; updated text;
begin
  foreach signature in array array[
    'fishing_private.can_view_media(uuid)',
    'fishing_private.comment_write(text,jsonb)',
    'fishing_private.content_update_media(uuid,jsonb,boolean)',
    'fishing_private.set_content_media(text,uuid,jsonb)',
    'fishing_private.set_profile_avatar(uuid)',
    'fishing_private.set_spot_photos(uuid,jsonb,boolean)',
    'fishing_private.update_water_report(jsonb)',
    'fishing_private.water_report_write(text,jsonb)',
    'fishing_private.write_spot_discussion(text,uuid,jsonb)'
  ] loop
    source:=pg_get_functiondef(signature::regprocedure);
    updated:=replace(replace(replace(source,' and m.message_id is null',''),
      ' and message_id is null',''),'m.message_id,','');
    if updated=source or position('message_id' in updated)>0 then
      raise exception 'Unexpected media dependency: %',signature;
    end if;
    execute updated;
  end loop;

  source:=pg_get_functiondef('fishing_private.write_api(text,jsonb)'::regprocedure);
  updated:=replace(source,'other uuid;request_row public.friend_requests;conversation public.conversations;message public.messages;item jsonb;','');
  updated:=replace(updated,'seq bigint;','');
  updated:=replace(updated,'      delete from public.friendships where user_a=least(uid,target) and user_b=greatest(uid,target);','');
  updated:=replace(updated,'Pair locks below also synchronize blocks and sends.','Pair locks below synchronize follows and blocks.');
  if updated=source or updated ~ '(public.friend|public.conversation|public.messages)' then
    raise exception 'Unexpected relationship dispatch';
  end if;
  execute updated;

  source:=pg_get_functiondef('fishing_private.read_api(text,jsonb)'::regprocedure);
  updated:=replace(source,'''social'',''messages'',''library''','''library''');
  updated:=replace(updated,'        ''friend'',fishing_private.are_friends(uid,target),','');
  if updated=source or position('are_friends' in updated)>0 then raise exception 'Unexpected profile projection';end if;
  execute updated;

  source:=pg_get_functiondef('fishing_private.capture_notification()'::regprocedure);
  updated:=regexp_replace(source,$pattern$  elsif TG_TABLE_SCHEMA='public' and TG_TABLE_NAME='friend_requests' then[\s\S]*?(?=  elsif TG_TABLE_SCHEMA='fishing_private')$pattern$,'');
  if updated=source then raise exception 'Unexpected notification trigger';end if;
  execute updated;

  source:=pg_get_functiondef('fishing_private.enqueue_notification(uuid,text,uuid,uuid,bigint)'::regprocedure);
  updated:=replace(source,' f uuid;','');
  updated:=regexp_replace(updated,$pattern$  when 'friend_accepted' then[^\n]*\n$pattern$,'');
  updated:=replace(replace(updated,'spot_id,request_id,report_id','spot_id,report_id'),',k,p,c,s,f,r,z,',',k,p,c,s,r,z,');
  if updated=source or updated ~ '(friend_accepted|request_id)' then raise exception 'Unexpected notification producer';end if;
  execute updated;

  source:=pg_get_functiondef('fishing_private.notification_json(fishing_private.notifications)'::regprocedure);
  updated:=regexp_replace(source,$pattern$    when 'friend_accepted' then[\s\S]*?(?=    when 'review' then)$pattern$,'');
  if updated=source then raise exception 'Unexpected notification projection';end if;
  execute updated;

  foreach signature in array array['fishing_private.notification_summary()','fishing_private.notifications_api(text,jsonb)'] loop
    source:=pg_get_functiondef(signature::regprocedure);
    updated:=replace(replace(source,' and n.kind<>''friend_accepted''',''),' and kind<>''friend_accepted''','');
    if updated=source then raise exception 'Unexpected notification reader: %',signature;end if;
    execute updated;
  end loop;

  source:=pg_get_functiondef('fishing_private.content_update_fields(text,jsonb)'::regprocedure);
  updated:=replace(source,'''public'',''friends'',''private''','''public'',''private''');
  if updated=source then raise exception 'Unexpected audience validation';end if;
  execute updated;

  source:=pg_get_functiondef('fishing_private.handle_content_update(text,jsonb)'::regprocedure);
  updated:=replace(source,'case when scope=''public'' and fields->>''audience''=''friends'' then ''friends'' else scope end','scope');
  if updated=source then raise exception 'Unexpected audience update';end if;
  execute updated;
end $$;

-- Committed index deletion uses the existing bounded Storage cleanup queue.
-- Dropping a table alone would not execute its rows' cascading DELETE actions.
delete from public.media_assets where message_id is not null;
delete from fishing_private.notifications where kind='friend_accepted';
drop trigger video_parent_guard on public.media_assets;
drop function fishing_private.video_parent_guard();
alter table public.media_assets drop constraint media_single_parent,drop column message_id;
alter table public.media_assets add constraint media_single_parent check (
  num_nonnulls(post_id,trip_id,report_id,spot_id,avatar_profile_id,comment_id,spot_discussion_id)<=1
);

alter table fishing_private.notifications drop column request_id,
  drop constraint notifications_kind_check,drop constraint notifications_check1;
alter table fishing_private.notifications
  add constraint notifications_kind_check check (kind in ('like','comment','reply','review','report_result','zone_review')),
  add constraint notifications_check1 check ((kind in ('like','comment','reply'))=(actor_id is not null));
alter table fishing_private.notifications alter column category set expression as
  (case when kind in ('like','comment','reply') then 'interaction' else 'system' end);

-- Legacy items/draft updates stay owner-only if any exist on another checkout.
update fishing_private.content_updates set fields=jsonb_set(fields,'{audience}','"private"'::jsonb)
  where fields->>'audience'='friends';
update public.posts set audience='private' where audience='friends';
update public.fishing_spots set audience='private' where audience='friends';
-- Finish deferred spot-prohibition checks before changing the table definition.
set constraints all immediate;
alter table public.posts drop constraint posts_audience_check;
alter table public.posts add constraint posts_audience_check check (audience in ('public','private'));
alter table public.fishing_spots drop constraint fishing_spots_audience_check;
alter table public.fishing_spots add constraint fishing_spots_audience_check check (audience in ('public','private'));

drop function fishing_private.is_member(uuid);
drop function fishing_private.are_friends(uuid,uuid);
-- Replaced by fishing_enqueue_spot_sources in both local and deployed import workers.
drop function public.fishing_publish_spot_leads(jsonb);
-- RESTRICT is intentional: an unexpected external dependency must abort the migration.
drop table public.conversation_members,public.messages,public.conversations,
  public.friend_requests,public.friendships;
drop table if exists fishing_migration_archive.realtime_messages_20261119;
drop schema if exists fishing_migration_archive;
notify pgrst,'reload schema';
commit;
