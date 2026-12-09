import { randomUUID } from 'node:crypto'

export async function backendCleanupChecks({ db, as, read, write, check, rejects, alice, bob, base, migration }) {
  const one = async (sql, args = []) => (await db.query(sql, args)).rows[0]
  const post = randomUUID(), asset = randomUUID(), photo = randomUUID(), chatAsset = randomUUID()
  await db.exec('delete from fishing_private.rate_events')
  // Only this migration regression creates retired rows; no removed workflow is exercised.
  const conversation = await one(`insert into public.conversations(user_a,user_b)
    values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid)) returning id`, [alice,bob])
  const message = await one(`insert into public.messages(conversation_id,sender_id,client_id,sequence,body,kind)
    values($1,$2,$3,1,'[图片]','image') returning id`, [conversation.id,alice,randomUUID()])
  const request = await one(`insert into public.friend_requests(sender_id,recipient_id,status)
    values($1,$2,'accepted') returning id`, [alice,bob])
  await db.query(`insert into public.friendships(user_a,user_b) values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid))
    on conflict do nothing`, [alice,bob])
  await db.query(`insert into fishing_private.notifications(recipient_id,actor_id,kind,event_key,request_id)
    values($1,$2,'friend_accepted',$3,$4)`, [alice,bob,randomUUID(),request.id])
  check(Boolean(migration), 'cleanup is tested against stored legacy rows')
  await db.query(`insert into public.media_assets(id,owner_id,path,width,height,message_id)
    values($1,$2,$3,1,1,$4)`, [chatAsset,alice,`${alice}/${chatAsset}.jpg`,message.id])
  await db.query(`insert into public.posts(id,author_id,title,body,kind,occurred_on,audience,status)
    values($1,$2,'旧可见范围','保留正文','experience',current_date,'friends','published')`, [post, alice])
  await db.exec(`create schema fishing_migration_archive;
    create table fishing_migration_archive.realtime_messages_20261119(id int);
    insert into fishing_migration_archive.realtime_messages_20261119 values(1)`)
  const before = await one(`select (select count(*) from public.posts)::int posts,
    (select count(*) from public.fishing_spots)::int spots,(select count(*) from public.profiles)::int profiles`)
  await db.exec(migration)
  for (const table of ['messages', 'conversations', 'conversation_members', 'friend_requests', 'friendships'])
    check((await one('select to_regclass($1) absent', ['public.' + table])).absent === null, table + ' is physically removed')
  check(!(await one("select 1 present from pg_namespace where nspname='fishing_migration_archive'")), 'obsolete migration archive schema is removed')
  const leftovers = await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','fishing_private') and
      (p.prosrc ~ '(public\\.(friend_requests|friendships|messages|conversations|conversation_members)|message_id|are_friends|friend_accepted)'
       or p.proname in ('is_member','video_parent_guard','fishing_publish_spot_leads','notify_social_change'))`)
  check(leftovers.rows.length === 0, 'no stored function retains a removed table, field or workflow')
  check((await one('select state from fishing_private.media_deletions where id=$1', [chatAsset])).state === 'pending', 'chat media uses the existing cleanup queue')
  check(!(await one('select 1 present from public.media_assets where id=$1', [chatAsset])), 'chat attachment index is removed before dropping its parent')
  check((await one("select count(*)::int count from fishing_private.notifications where kind='friend_accepted'")).count === 0, 'old friend notifications are deleted')
  const ownerPost = (await read(alice, 'post', { id: post })).post
  check(ownerPost.audience === 'private' && ownerPost.body === '保留正文', 'legacy friends content stays intact and becomes owner-only')
  await rejects(() => read(bob, 'post', { id: post }), /NOT_FOUND/, 'former friends cannot access retired audience content')
  const profile = await read(alice, 'profile', { id: bob, cursor: null })
  check(!('friend' in profile) && 'following' in profile && 'blocked' in profile, 'profile projection keeps only current relationships')
  for (const action of ['friend_request','friend_respond','conversation','send_message','read_conversation','unfriend'])
    await rejects(() => write(alice, action, { id: bob }), /INVALID_INPUT/, 'removed write action stays unavailable: ' + action)
  await write(alice, 'block', { id: bob, enabled: false })
  await write(alice, 'follow', { id: bob, enabled: true })
  check((await read(alice, 'profile', { id: bob })).following, 'following still works after table removal')
  const broadcasts = (await one('select count(*)::int count from realtime.messages')).count
  await write(alice, 'block', { id: bob, enabled: true })
  check((await one('select count(*)::int count from realtime.messages')).count >= broadcasts + 2, 'blocking still invalidates both account channels')
  await write(alice, 'block', { id: bob, enabled: false })
  await rejects(() => write(alice, 'save_post', { ...base, id: randomUUID(), audience: 'friends' }), /check constraint/, 'new content cannot recreate the retired audience')
  for (const id of [asset, photo])
    await db.query(`insert into public.media_assets(id,owner_id,path,width,height,size) values($1,$2,$3,2,2,100)`, [id, alice, `${alice}/${id}.jpg`])
  const published = await write(alice, 'save_post', { ...base, id: randomUUID(), audience: 'public', media: [{ id: asset }] })
  check(published.media[0]?.id === asset, 'publishing still attaches media without the chat field')
  const commentId = randomUUID()
  await write(alice, 'comment', { id: commentId, post_id: published.id, body: '清理后评论', media: [{ id: photo }] })
  check((await read(alice, 'comments', { id: published.id })).items.find(item => item.id === commentId)?.media[0]?.id === photo, 'comment attachments still work')
  const avatar = randomUUID()
  await db.query(`insert into public.media_assets(id,owner_id,path,width,height,size) values($1,$2,$3,2,2,100)`, [avatar, alice, `${alice}/${avatar}.jpg`])
  await write(alice, 'update_profile', { avatar_id: avatar })
  check((await one('select avatar_profile_id from public.media_assets where id=$1', [avatar])).avatar_profile_id === alice, 'avatar selection still checks current attachment parents')
  await write(bob, 'reaction', { id: published.id, kind: 'like', enabled: true })
  const inbox = await as(alice, async () => (await one("select public.fishing_notifications('page','{\"category\":\"interaction\"}'::jsonb) value")).value)
  check(JSON.stringify(inbox).includes(published.id), 'like notifications still render after removing the request column')
  await as(alice, () => db.query("select public.fishing_notifications('summary','{}'::jsonb)"))
  const addPhoto = async (owner = alice) => {
    const id = randomUUID()
    await db.query(`insert into public.media_assets(id,owner_id,path,width,height,size)
      values($1,$2,$3,2,2,100)`, [id, owner, `${owner}/${id}.jpg`])
    return { id }
  }
  const editedPhoto = await addPhoto()
  const editable = await write(alice, 'save_post', { ...base, id: randomUUID(), audience: 'private' })
  await write(alice, 'update_content', { ...base, id: editable.id, type: 'post', revision: editable.review_revision,
    request_id: randomUUID(), audience: 'private', media: [editedPhoto] })
  check((await read(alice, 'post', { id: editable.id })).post.media[0]?.id === editedPhoto.id, 'content editing still attaches media')
  const spotPhoto = await addPhoto(), spotId = randomUUID()
  const spot = await write(alice, 'save_spot', { id: spotId, name: '清理回归钓位', city: '苏州', water_type: '其他',
    description: '本地接口测试', observed_on: '2026-11-19', audience: 'public', precision: 'exact',
    longitude: 120.51, latitude: 31.25, media: [spotPhoto] })
  check(spot.media[0]?.id === spotPhoto.id, 'spot publication still attaches photos')
  const discussionPhoto = await addPhoto(bob), discussionId = randomUUID()
  await as(bob, () => db.query("select public.fishing_spot_community('comment',$1::jsonb)",
    [JSON.stringify({ target: 'spot:' + spotId, id: discussionId, body: '清理后钓位讨论', media: [discussionPhoto] })]))
  check((await one('select spot_discussion_id from public.media_assets where id=$1', [discussionPhoto.id])).spot_discussion_id === discussionId, 'spot discussion attachments still work')
  const reportPhoto = await addPhoto()
  const reportPayload = { id: randomUUID(), category: 'electric', province: '湖北省', city: '黄石市', district: '阳新县',
    location_label: '回归测试水域', longitude: 120.1, latitude: 31.1, observed_at: '2026-11-18T10:00:00+08:00',
    description: '本地记录测试', media: [reportPhoto] }
  const report = await write(alice, 'save_water_report', reportPayload)
  const replacement = await addPhoto()
  const revisedReport = await write(alice, 'update_water_report', { ...reportPayload, request_id: randomUUID(),
    expected_revision: report.revision, media: [replacement] })
  check(revisedReport.media[0]?.id === replacement.id, 'private report save and edit still attach evidence')
  await rejects(() => write(bob, 'save_post', { ...base, id: randomUUID(), media: [replacement] }), /FORBIDDEN/, 'another account still cannot reuse private evidence')
  await db.query("insert into storage.objects(bucket_id,name) values('fishing-media',$1)", [`${alice}/${avatar}.jpg`])
  check((await as(alice, () => db.query('select 1 from storage.objects where name=$1', [`${alice}/${avatar}.jpg`]))).rows.length === 1, 'current media remains signable through Storage RLS')
  const after = await one(`select (select count(*) from public.posts)::int posts,
    (select count(*) from public.fishing_spots)::int spots,(select count(*) from public.profiles)::int profiles`)
  check(after.posts === before.posts + 2 && after.spots === before.spots + 1 && after.profiles === before.profiles, 'cleanup preserves current content and accounts')
}
