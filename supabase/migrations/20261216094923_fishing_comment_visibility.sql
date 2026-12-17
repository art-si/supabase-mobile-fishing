-- Retain history, author deletion and the existing moderation workflow. A later
-- operator change to this single flag restores the previous visibility rules.
update fishing_private.comment_settings set enabled = false where singleton;

create policy comments_switch_read on public.comments
  as restrictive for select to anon, authenticated
  using ((select public.fishing_comments_enabled()));

-- The read RPCs run as their owner. Guard the source queries before pagination,
-- not just their JSON output. Keep the existing grants, signatures, audience
-- rules and cursor logic, and reject unexpected definitions rather than applying
-- only part of the visibility change.
do $visibility$
declare
  item record;
  source text;
  available text := '(select public.fishing_comments_enabled())';
  notice_filter text := 'recipient_id=uid and (comment_id is null or ' || available || ')';
begin
  for item in select * from (values
    ('comments_page(uuid,text)', 'from public.comments c where', 2,
      'from public.comments c where ' || available || ' and'),
    ('post_json(uuid)', 'from public.comments c where', 1,
      'from public.comments c where ' || available || ' and'),
    ('spot_discussion_list(text,uuid,text,integer)', 'where d.target=p_target', 1,
      'where ' || available || ' and d.target=p_target'),
    ('community_spot_summary(text,uuid)', 'from fishing_private.spot_discussions where', 2,
      'from fishing_private.spot_discussions where ' || available || ' and'),
    -- Both media_assets and storage.objects already check can_view_media.
    ('can_view_media(uuid)', 'case when m.spot_discussion_id is not null', 1,
      'case when (m.comment_id is not null or m.spot_discussion_id is not null) and not '
        || available || ' then false when m.spot_discussion_id is not null'),
    -- Comment, reply and comment review notifications all carry comment_id.
    ('notification_summary()', 'recipient_id=uid', 2, notice_filter),
    ('notifications_api(text,jsonb)', 'recipient_id=uid', 6, notice_filter),
    -- Existing BEFORE INSERT triggers cover new rows. Block idempotent retries
    -- and parent lookups too, before they disclose an existing comment.
    ('write_api(text,jsonb)', 'when ''comment'', ''delete_comment'' then', 1,
      'when ''comment'', ''delete_comment'' then if action=''comment'' and not public.fishing_comments_enabled() then raise exception ''COMMENTS_DISABLED'' using errcode=''42501''; end if;'),
    ('spot_community(text,jsonb)', 'return fishing_private.write_spot_discussion', 1,
      'if not public.fishing_comments_enabled() then raise exception ''COMMENTS_DISABLED'' using errcode=''42501''; end if; return fishing_private.write_spot_discussion'),
    ('content_reports_api(text,jsonb)', 'elsif kind=''comment'' then', 1,
      'elsif kind=''comment'' then if not public.fishing_comments_enabled() then raise exception ''NOT_FOUND''; end if;')
  ) as guards(signature, anchor, expected, replacement) loop
    source := pg_get_functiondef(('fishing_private.' || item.signature)::regprocedure);
    if (length(source) - length(replace(source, item.anchor, ''))) / length(item.anchor) <> item.expected
       or position('public.fishing_comments_enabled()' in source) > 0 then
      raise exception 'Unexpected comment visibility definition: %', item.signature;
    end if;
    execute replace(source, item.anchor, item.replacement);
  end loop;
end $visibility$;
