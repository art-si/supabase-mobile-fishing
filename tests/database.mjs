import { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { moderationChecks } from './moderation.mjs'
import { authorChecks } from './author-content.mjs'
import { waterReportChecks } from './water-report.mjs'
import { zoneChecks } from './zones.mjs'
import { zoneFeedbackChecks } from './zone-feedback.mjs'
import { mapSpotChecks } from './map-spots.mjs'
import { contentReportChecks } from './content-reports.mjs'
import { accountLoginLimitChecks } from './account-login-limits.mjs'
import { tripCatchChecks } from './trip-catches.mjs'
import { commentChecks } from './comments.mjs'
import { commentModerationChecks } from './comment-moderation.mjs'
import { commentMediaChecks } from './comment-media.mjs'
import { notificationChecks } from './notifications.mjs'
import { compositionChecks } from './composition.mjs'
import { contentUpdateChecks } from './content-updates.mjs'
import { catchMeasurementChecks } from './catch-measurements.mjs'
import { publishingChecks } from './publishing.mjs'
import { spotPhotoChecks } from './spot-photos.mjs'
import { postPublicationChecks } from './post-publication.mjs'
import { profileAvatarChecks } from './profile-avatar.mjs'
import { spotPublicationChecks } from './spot-publication.mjs'
import { spotFishingChecks } from './spot-fishing.mjs'
import { spotDistanceChecks } from './spot-distance.mjs'
import { spotDiscussionMediaChecks } from './spot-discussion-media.mjs'
import { backendCleanupChecks } from './backend-cleanup.mjs'
let publicationMigration, spotPublicationMigration, spotFishingMigration, communityPublicationMigration
let discoveryMigration, automaticFencesMigration
let spotProhibitionMigration
let retireChatMigration, spotCommunityMigration, spotDiscussionMigration, spotReplyMigration
let discussionLikesMigration
let backendCleanupMigration, confirmedPhoneMigration, confirmedPhoneProfileMigration
const db = new PGlite()
const alice = '11111111-1111-4111-8111-111111111111',
  bob = '22222222-2222-4222-8222-222222222222',
  eve = '33333333-3333-4333-8333-333333333333'
const post = 'a1111111-1111-4111-8111-111111111111',
  spot = 'b1111111-1111-4111-8111-111111111111',
  trip = 'c1111111-1111-4111-8111-111111111111'
let assertions = 0
function check(value, message) {
  assert.ok(value, message)
  assertions++
  console.log(`PASS ${message}`)
}
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth to anon,authenticated,service_role;
  grant execute on function auth.uid() to anon,authenticated,service_role;
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon,authenticated,service_role;
  grant select on storage.objects to anon,authenticated;
  -- Test-only stand-in for the managed Realtime table/function. Does NOT simulate WAL delivery.
  create schema realtime;
  create table realtime.messages(id uuid primary key default gen_random_uuid(), payload jsonb,
    event text, topic text, private boolean default false, extension text);
  alter table realtime.messages enable row level security;
  grant usage on schema realtime to anon,authenticated,service_role;
  grant select,insert,update on realtime.messages to anon,authenticated,service_role;
  create function realtime.topic() returns text language sql stable as
    $$select current_setting('realtime.topic',true)$$;
  create function realtime.send(payload jsonb,event text,topic text,private boolean default true)
    returns void language sql as $$
      insert into realtime.messages(payload,event,topic,private,extension)
      values(payload,event,topic,private,'broadcast');
    $$;
`)
const commentSuspensionMigrations = []
let commentSwitchMigration, commentVisibilityMigration
for (const file of (await readdir(new URL('../supabase/migrations/', import.meta.url)))
  .filter((f) => f.endsWith('.sql'))
  .sort()) {
  // Function upgrades compare the previous definition with LF line breaks.
  const migration = (await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'))
    .replace(/\r\n/g, '\n')
  if (file.endsWith('_fishing_comment_switch.sql')) {
    commentSwitchMigration = migration
    continue
  }
  if (file.endsWith('_fishing_comment_visibility.sql')) {
    commentVisibilityMigration = migration
    continue
  }
  if (file.endsWith('_fishing_disable_new_comments.sql') || file.endsWith('_fishing_disable_comment_restore.sql')) {
    commentSuspensionMigrations.push(migration)
    continue
  }
  if (file.endsWith('_fishing_remove_retired_backend.sql')) {
    backendCleanupMigration = migration
    continue
  }
  if (file.endsWith('_fishing_confirmed_phone_publication.sql')) {
    confirmedPhoneMigration = migration
    continue
  }
  if (file.endsWith('_fishing_confirmed_phone_public_profile.sql')) {
    confirmedPhoneProfileMigration = migration
    continue
  }
  if (file.endsWith('_fishing_spot_prohibition_guard.sql')) {
    spotProhibitionMigration = migration
    continue
  }
  // Preserve migration-era review regressions, then exercise the current direct
  // publication policy and upgrade of real pre-policy records at the end.
  if (file.endsWith('_fishing_posts_direct_publish.sql')) {
    publicationMigration = migration
    continue
  }
  if (file.endsWith('_fishing_spots_direct_publish_location.sql')) {
    spotPublicationMigration = migration
    continue
  }
  if (file.endsWith('_fishing_spot_fishing_status.sql')) {
    spotFishingMigration = migration
    continue
  }
  if (file.endsWith('_fishing_community_zones_direct_publish.sql')) {
    communityPublicationMigration = migration
    continue
  }
  if (file.endsWith('_fishing_discovery_connections.sql')) {
    discoveryMigration = migration
    continue
  }
  if (file.endsWith('_fishing_automatic_spot_fences.sql')) {
    automaticFencesMigration = migration
    continue
  }
  if (file.endsWith('_fishing_retire_chat_friend_requests.sql')) {
    retireChatMigration = migration
    continue
  }
  if (file.endsWith('_fishing_spot_community.sql')) {
    spotCommunityMigration = migration
    continue
  }
  if (file.endsWith('_fishing_spot_discussions.sql')) {
    spotDiscussionMigration = migration
    continue
  }
  if (file.endsWith('_fishing_scroll_pages.sql')) continue
  if (file.endsWith('_fishing_discussion_like_previews.sql')) {
    discussionLikesMigration = migration
    continue
  }
  if (file.endsWith('_fishing_spot_comment_replies_media.sql')) {
    spotReplyMigration = migration
    continue
  }
  if (file.endsWith('_fishing_trip_catches.sql')) {
    await db.query('insert into auth.users(id) values($1)', [alice])
    await db.query(
      "insert into public.trips(id,owner_id,title,body,occurred_on,species,count,weight_kg) values($1,$2,'旧日志','升级前已保存','2026-11-19','鲫鱼',0,null)",
      [trip, alice]
    )
  }
  await db.exec(migration)
  if (file.endsWith('_fishing_trip_catches.sql')) {
    const legacy = (
      await db.query(
        'select catch_records,count,weight_kg,revision from public.trips where id=$1',
        [trip]
      )
    ).rows[0]
    check(
      legacy.catch_records[0].count === 0 &&
        legacy.catch_records[0].weight_kg === null &&
        legacy.revision === 1,
      'migration upgrades an existing private log without changing zero, unknown or revision'
    )
    await db.query('delete from auth.users where id=$1', [alice])
    check(
      (
        await db.query(
          'select trip_id from fishing_private.trip_create_receipts where owner_id=$1',
          [alice]
        )
      ).rows.length === 0,
      'account deletion also removes private trip create receipts'
    )
  }
}
await db.query('insert into auth.users(id) values($1),($2),($3)', [alice, bob, eve])
async function as(user, task) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user || ''])
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}`)
  try {
    return await task()
  } finally {
    await db.exec('reset role')
  }
}
const rpc = (kind, action, payload = {}) =>
  db
    .query(`select public.fishing_${kind}($1,$2::jsonb) result`, [action, JSON.stringify(payload)])
    .then((r) => r.rows[0].result)
const read = (user, action, payload) => as(user, () => rpc('read', action, payload))
const write = (user, action, payload) => as(user, () => rpc('write', action, payload))
async function rejects(task, pattern, message) {
  await assert.rejects(task, pattern)
  assertions++
  console.log(`PASS ${message}`)
}
const base = {
  id: post,
  title: '芦苇边的鲫鱼',
  body: '测试鱼情',
  kind: 'catch',
  species: '鲫鱼',
  method: '台钓',
  bait: '蚯蚓',
  weight: '0',
  count: '0',
  occurred_on: '2026-11-19',
  location_label: '测试水域',
  location_longitude: 120.62,
  location_latitude: 31.32,
  audience: 'private',
  media: []
}
try {
  check(
    (await db.query('select count(*)::int n from public.profiles')).rows[0].n === 3,
    'auth user creates exactly one profile'
  )
  const defaultNames = []
  for (const id of [alice, bob, eve]) {
    const { profile } = await read(null, 'profile', { id })
    defaultNames.push(profile.nickname)
  }
  check(
    new Set(defaultNames).size === 3 && defaultNames.every((name) => /^钓友\d{6,}$/.test(name)),
    'new accounts have distinct numbered nicknames in their public profiles'
  )
  await accountLoginLimitChecks({ db, check, rejects, alice })
  const firstTicket = await write(alice, 'upload_ticket', {})
  const secondTicket = await write(alice, 'upload_ticket', {})
  check(
    /^[0-9a-f-]{36}$/.test(firstTicket) && firstTicket !== secondTicket,
    'new user can reserve upload tickets without ambiguous SQL columns'
  )
  await db.query(
    "insert into fishing_private.rate_events(user_id,action,created_at) select $1,'upload_ticket',now()-interval '2 minutes' from generate_series(1,98)",
    [alice]
  )
  await rejects(
    () => write(alice, 'upload_ticket', {}),
    /RATE_LIMIT/,
    'daily upload limit still denies the 101st ticket'
  )
  check(
    !!(await write(bob, 'upload_ticket', {})),
    'upload quota belongs to each user, not the whole community'
  )
  await db.query('delete from fishing_private.rate_events where user_id in ($1,$2)', [alice, bob])
  await rejects(
    () => write(null, 'save_post', base),
    /permission denied/,
    'anonymous cannot call write endpoint'
  )
  await write(alice, 'save_post', base)
  check(
    (await read(alice, 'post', { id: post })).post.weight_kg === 0,
    'zero catch weight remains zero, not null'
  )
  await rejects(
    () => read(bob, 'post', { id: post }),
    /NOT_FOUND/,
    'private post hidden from other users'
  )
  check(
    (await as(bob, () => db.query('select * from public.posts'))).rows.length === 0,
    'direct table read also enforces private post RLS'
  )
  await rejects(
    () => as(alice, () => db.query("update public.posts set status='published'")),
    /permission denied/,
    'client cannot self-approve through direct table update'
  )
  const shared = { ...base, id: 'a2222222-2222-4222-8222-222222222222', audience: 'public' }
  await write(alice, 'save_post', shared)
  check(
    (await read(null, 'feed', {})).items.length === 0,
    'pending public post is not visible to visitors'
  )
  await rejects(
    () =>
      write(alice, 'moderate', {
        id: shared.id,
        type: 'post',
        decision: 'published',
        reason: 'review'
      }),
    /FORBIDDEN/,
    'author cannot grant themselves moderation authority'
  )
  await db.query('insert into fishing_private.moderators values($1)', [eve])
  await write(eve, 'moderate', {
    id: shared.id,
    type: 'post',
    decision: 'published',
    reason: 'test approval',
    revision: 1,
    request_id: crypto.randomUUID()
  })
  const publicPosts = (await read(null, 'feed', {})).items
  check(publicPosts.length === 1, 'approved public post visible to guests')
  check(publicPosts[0].author.nickname === defaultNames[0], 'feed shows the author’s assigned nickname')
  await write(bob, 'reaction', { id: shared.id, kind: 'like', enabled: true })
  await write(bob, 'reaction', { id: shared.id, kind: 'like', enabled: true })
  check(
    (await read(null, 'post', { id: shared.id })).post.like_count === 1,
    'repeated desired-state like is idempotent'
  )
  await rejects(
    () => write(bob, 'save_post', base),
    /FORBIDDEN/,
    'idempotency key cannot overwrite another author'
  )
  await write(alice, 'save_trip', { ...base, id: trip })
  check((await read(bob, 'library', {})).trips.length === 0, 'trip is owner-only')
  await write(alice, 'save_spot', {
    id: spot,
    name: '私人草窝',
    city: '苏州',
    water_type: '自然水域',
    species: '鲫鱼',
    description: '记录',
    fee_note: '未核实',
    observed_on: '2026-11-19',
    audience: 'public',
    precision: 'area',
    longitude: 120.523456,
    latitude: 31.287654,
    access_note: '私人入口精确说明'
  })
  await write(eve, 'moderate', {
    id: spot,
    type: 'spot',
    decision: 'published',
    reason: 'test',
    revision: 1,
    request_id: crypto.randomUUID()
  })
  const publicSpot = await read(bob, 'spot', { id: spot })
  check(
    publicSpot.longitude === 120.52 &&
      publicSpot.latitude === 31.28 &&
      publicSpot.access_note === '',
    'area projection rounds coordinates and strips arrival instructions'
  )
  check(
    (await as(bob, () => db.query('select * from public.spot_locations'))).rows.length === 0,
    'public viewers cannot read raw exact coordinates'
  )
  check(
    (await read(alice, 'spot', { id: spot })).longitude === 120.523456,
    'owner can recover their exact coordinates'
  )
  const media = 'f1111111-1111-4111-8111-111111111111'
  await db.query(
    'insert into public.media_assets(id,owner_id,path,width,height,post_id) values($1,$2,$3,800,600,$4)',
    [media, alice, `${alice}/${media}.jpg`, shared.id]
  )
  await db.query('insert into storage.objects(bucket_id,name) values($1,$2)', [
    'fishing-media',
    `${alice}/${media}.jpg`
  ])
  check(
    (await as(bob, () => db.query('select * from storage.objects'))).rows.length === 1,
    'public parent authorizes private-bucket media read'
  )
  await write(alice, 'block', { id: bob, enabled: true })
  check(
    (await as(bob, () => db.query('select * from storage.objects'))).rows.length === 0,
    'block also revokes new media access'
  )
  check((await read(bob, 'feed', {})).items.length === 0, 'block removes author content from feed')
  await write(alice, 'block', { id: bob, enabled: false })
  await write(alice, 'delete_content', { id: shared.id, type: 'post' })
  check(
    (await read(null, 'feed', {})).items.length === 0,
    'deleted post disappears from public reads'
  )
  check(
    (await as(null, () => db.query('select * from storage.objects'))).rows.length === 0,
    'deleted parent revokes new storage access'
  )
  const exposed = await db.query(
    "select tablename from pg_tables where schemaname='public' and not rowsecurity"
  )
  check(exposed.rows.length === 0, 'all public business tables enable RLS')
  await db.query(
    'insert into public.media_assets(owner_id,path,width,height,trip_id) values($1,$2,100,100,$3)',
    [alice, `${alice}/trip.jpg`, trip]
  )
  await db.query("insert into storage.objects(bucket_id,name) values('fishing-media',$1)", [
    `${alice}/trip.jpg`
  ])
  check(
    (await read(alice, 'library', { type: 'trips' })).trips[0].media.length === 1,
    'private trip recovers its uploaded photo metadata'
  )
  check(
    (
      await as(bob, () =>
        db.query('select * from storage.objects where name=$1', [`${alice}/trip.jpg`])
      )
    ).rows.length === 0,
    'private trip photos are not readable by another member'
  )
  const mapTicket = (user) => as(user, () => db.query('select public.fishing_map_ticket() result'))
  await rejects(() => mapTicket(null), /permission denied/, 'anonymous cannot spend AMap quota')
  await rejects(
    () => mapTicket('44444444-4444-4444-8444-444444444444'),
    /NOT_AUTHENTICATED/,
    'deleted or absent user cannot reserve map quota'
  )
  for (let i = 0; i < 20; i++) await mapTicket(alice)
  await rejects(
    () => mapTicket(alice),
    /RATE_LIMIT/,
    'per-user map minute quota cannot be exceeded'
  )
  check((await mapTicket(bob)).rows[0].result.ok, 'another user has an independent minute quota')
  await db.exec("delete from fishing_private.rate_events where action='amap'")
  await db.query(
    "insert into fishing_private.rate_events(user_id,action,created_at) select $1::uuid,'amap',now()-interval '2 hours' from generate_series(1,120)",
    [alice]
  )
  check((await mapTicket(alice)).rows[0].result.ok, 'a full feature review can continue beyond the old 120-request allowance')
  await db.exec("delete from fishing_private.rate_events where action='amap'")
  await db.query(
    "insert into fishing_private.rate_events(user_id,action,created_at) select $1::uuid,'amap',now()-interval '2 hours' from generate_series(1,500)",
    [alice]
  )
  await rejects(() => mapTicket(alice), /RATE_LIMIT/, 'per-user map rolling day quota is enforced')
  await db.exec("delete from fishing_private.rate_events where action='amap'")
  await db.query(
    "insert into fishing_private.rate_events(user_id,action,created_at) select $1::uuid,'amap',now()-interval '2 hours' from generate_series(1,1000)",
    [eve]
  )
  await rejects(() => mapTicket(bob), /RATE_LIMIT/, 'project-wide map rolling day cap is enforced')
  await db.exec(
    "update fishing_private.rate_events set created_at=now()-interval '2 days' where action='amap'"
  )
  await mapTicket(alice)
  check(
    (await db.query("select count(*)::int n from fishing_private.rate_events where action='amap'"))
      .rows[0].n === 1,
    'expired map quota is cleaned and recovers'
  )
  await moderationChecks({ db, as, rpc, read, write, check, rejects, alice, bob, eve, base })
  // Stage historical privacy/review migrations against legacy records, then apply
  // retirement and verify the current schema in backendCleanupChecks below.
  await contentReportChecks({ db, as, rpc, read, write, check, rejects, alice, bob, eve, base })
  await authorChecks({ db, as, read, write, check, rejects, alice, bob, eve, base })
  await compositionChecks({ db, as, read, write, check, rejects, alice, bob, eve, base })
  await tripCatchChecks({ db, as, read, write, check, rejects, alice, bob, eve, base })
  await commentChecks({ db, as, read, write, check, rejects, alice, bob, eve, base })
  await commentModerationChecks({ db, as, rpc, read, write, check, rejects, base })
  await commentMediaChecks({ db, as, rpc, read, write, check, rejects, base })
  await waterReportChecks({ db, as, read, write, check, rejects, alice, bob, eve, base })
  await zoneChecks({ db, as, check, rejects, alice, bob, eve })
  await zoneFeedbackChecks({ db, as, check, rejects, alice })
  await mapSpotChecks({ db, as, check, rejects, alice, bob })
  await notificationChecks({ db, as, rpc, read, write, check, rejects, base })
  await contentUpdateChecks({ db, as, rpc, read, write, check, rejects, base })
  await catchMeasurementChecks({ db, as, rpc, read, write, check, rejects, base })
  await publishingChecks({ db, as, rpc, read, write, check, rejects, base })
  await spotPhotoChecks({ db, as, rpc, read, write, check, rejects, base })
  check(Boolean(publicationMigration), 'direct publication migration is present')
  await postPublicationChecks({ db, as, rpc, read, write, check, rejects, base, migration: publicationMigration })
  check(Boolean(spotPublicationMigration), 'spot direct publication migration is present')
  await spotPublicationChecks({ db, as, rpc, read, write, check, rejects, migration: spotPublicationMigration })
  await spotFishingChecks({
    db, as, read, write, check, rejects, migration: spotFishingMigration,
    communityMigration: communityPublicationMigration, automaticFencesMigration
  })
  await db.exec(discoveryMigration)
  await spotDistanceChecks({ db, read, check, rejects })
  await profileAvatarChecks({ db, as, read, write, check, rejects, base })
  await db.exec(retireChatMigration)
  // This upgrade uses the spot status column and fence functions installed by the staged checks above.
  await db.exec(spotCommunityMigration)
  await db.exec(spotDiscussionMigration)
  // Match the migration loader above when Git checks SQL out with CRLF on Windows.
  await db.exec((await readFile(new URL('../supabase/migrations/20261121092639_fishing_scroll_pages.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  await db.query(`
    with added as (
      insert into public.fishing_spots(id,author_id,name,city,water_type,observed_on,audience,precision,status)
      select gen_random_uuid(),$1,'分页钓位 '||n,'武汉市','自然水域',current_date,'public','exact','published'
      from generate_series(1,27) n returning id,name
    )
    insert into public.spot_locations(spot_id,longitude,latitude)
    select id,case when name='分页钓位 26' then 0 else 114.18 end,30.50
    from added where name<>'分页钓位 27'
  `, [alice])
  const spotQuery = { query: '分页钓位', origin: { longitude: 114.17, latitude: 30.50, crs: 'GCJ-02' } }
  const visibleSpots = await read(alice, 'spots', { ...spotQuery, cursor: null })
  const finalSpots = await read(alice, 'spots', { ...spotQuery, cursor: visibleSpots.next })
  check(visibleSpots.items.length === 24 && Boolean(visibleSpots.next) &&
    finalSpots.items.length === 1 && !finalSpots.next &&
    new Set([...visibleSpots.items, ...finalSpots.items].map(item => item.id)).size === 25,
  'nearby spot pages exclude missing or invalid coordinates and resolve ties without duplicates')
  const profilePage = await read(alice, 'profile', { id: alice, cursor: null })
  check(Array.isArray(profilePage.posts) && 'posts_next' in profilePage, 'profile keeps metadata and returns a post cursor')
  const target = 'spot:' + visibleSpots.items[0].id
  await db.query(`
    insert into fishing_private.spot_discussions(id,target,author_id,body)
    select gen_random_uuid(),$1,$2,'分页评论 '||n from generate_series(1,22) n
  `, [target, alice])
  await db.exec(spotReplyMigration)
  await db.exec(discussionLikesMigration)
  await spotDiscussionMediaChecks({ db, as, rpc, write, base, check, rejects, target: 'spot:' + visibleSpots.items[1].id, other: target })
  const discussionPage = async cursor => (await as(alice, () => db.query(
    'select public.fishing_spot_community($1,$2::jsonb) as value', ['comments', JSON.stringify({ target, cursor })]
  ))).rows[0].value
  const firstDiscussion = await discussionPage(null)
  const lastDiscussion = await discussionPage(firstDiscussion.next)
  check(firstDiscussion.items.length === 20 && Boolean(firstDiscussion.next) &&
    lastDiscussion.items.length === 2 && !lastDiscussion.next &&
    new Set([...firstDiscussion.items, ...lastDiscussion.items].map(item => item.id)).size === 22,
  'discussion cursor appends all comments once even with identical timestamps')
  for (const action of ['library_posts', 'library_spots', 'library_trips', 'water_reports']) {
    const page = await read(alice, action, { cursor: null })
    check(Array.isArray(page.items) && page.items.length <= 20, action + ' returns a scoped page')
    await rejects(() => read(null, action, { cursor: null }), /NOT_AUTHENTICATED/, action + ' rejects guest reads')
  }
  await db.exec(spotProhibitionMigration)
  check(typeof (await db.query("select (public.fishing_spot_creation_check(114.3,30.5)->>'blocked')::boolean as blocked")).rows[0].blocked === 'boolean',
    'current prohibition guard installs after the historical publication checks')
  await backendCleanupChecks({ db, as, read, write, check, rejects, alice, bob, base, migration: backendCleanupMigration })
  // Managed Auth columns are represented explicitly for the current policy.
  await db.exec("alter table auth.users add column phone text, add column phone_confirmed_at timestamptz; update auth.users set phone='+12025550100',phone_confirmed_at=now()")
  await db.exec(confirmedPhoneMigration)
  await db.exec(confirmedPhoneProfileMigration)
  await db.query('update auth.users set phone=null,phone_confirmed_at=null where id=$1', [eve])
  for (const action of ['save_post', 'save_spot', 'update_content', 'comment', 'update_profile']) {
    await rejects(() => write(eve, action, {}), /PHONE_CONFIRMATION_REQUIRED/, `unconfirmed phone cannot ${action}`)
  }
  await rejects(() => as(eve, () => rpc('spot_community', 'comment', {})), /PHONE_CONFIRMATION_REQUIRED/, 'unconfirmed phone cannot post spot comments')
  await rejects(() => as(eve, () => rpc('zones_write', 'submit', {})), /PHONE_CONFIRMATION_REQUIRED/, 'unconfirmed phone cannot publish a water zone')
  await rejects(() => as(eve, () => rpc('zone_feedback', 'vote', {})), /PHONE_CONFIRMATION_REQUIRED/, 'unconfirmed phone cannot post zone feedback')
  await rejects(() => write(alice, 'comment', {}), /NOT_FOUND|INVALID_INPUT/, 'confirmed phone reaches the normal comment validation')
  await rejects(() => write(eve, 'withdraw_content', {}), /INVALID_INPUT|NOT_FOUND/, 'unconfirmed account can still access withdrawal validation')
  check(Array.isArray(await as(null, () => rpc('spot_community', 'summary', { targets: [] }))), 'guest spot summaries remain readable')
  await rejects(() => as(eve, () => db.query('select fishing_private.require_confirmed_phone()')), /permission denied/, 'phone check cannot expose auth data to clients')
  // Apply suspension after the upgrade checks that create historical comments.
  for (const sql of commentSuspensionMigrations) await db.exec(sql)
  for (const table of ['public.comments', 'fishing_private.spot_discussions']) {
    await rejects(() => db.exec('insert into ' + table + ' default values'), /COMMENTS_DISABLED/, table + ' rejects new comments')
  }
  check((await db.query("select 1 from pg_trigger where tgname='fishing_disable_comment_restore' and tgenabled='O'")).rows.length === 1,
    'unresolved reports cannot be republished during suspension')
  await db.exec(commentSwitchMigration)
  const enabled = user => as(user, async () => (await db.query('select public.fishing_comments_enabled() as state')).rows[0].state)
  for (const user of [null, alice]) {
    check(await enabled(user), 'comment switch readable by clients')
    await rejects(() => as(user, () => db.exec('update fishing_private.comment_settings set enabled=false')), /permission denied/, 'only operators can switch comments')
  }
  for (const state of [true, false, true]) {
    await db.query('update fishing_private.comment_settings set enabled=$1', [state])
    check(await enabled(null) === state, 'read-only switch matches the database')
    for (const table of ['public.comments', 'fishing_private.spot_discussions']) {
      const insert = () => db.exec('insert into ' + table + ' select * from ' + table + ' where false')
      if (state) await insert()
      else await rejects(insert, /COMMENTS_DISABLED/, table + ' respects the comment switch')
    }
  }
  // Existing discussions, notifications and media survive the migration. The
  // same RPCs must hide them from guests, their authors and other members.
  const owner = crypto.randomUUID(), author = crypto.randomUUID(), historyPost = crypto.randomUUID()
  await db.query("insert into auth.users(id,phone,phone_confirmed_at) values($1,'+12025550181',now()),($2,'+12025550182',now())", [owner, author])
  await write(owner, 'save_post', { ...base, id: historyPost, title: '开关历史可见性', audience: 'public' })
  const photo = async () => {
    const id = crypto.randomUUID(), path = author + '/' + id + '.jpg'
    await db.query("insert into public.media_assets(id,owner_id,path,width,height,kind,size) values($1,$2,$3,320,180,'image',100)", [id, author, path])
    await db.query("insert into storage.objects(bucket_id,name) values('fishing-media',$1)", [path])
    return { id }
  }
  const original = { id: crypto.randomUUID(), post_id: historyPost, body: '原评论', media: [await photo()] }
  const spotOriginal = { id: crypto.randomUUID(), target, body: '钓位评论', media: [await photo()] }
  await write(author, 'comment', original)
  await write(owner, 'comment', { id: crypto.randomUUID(), post_id: historyPost, body: '历史回复', reply_to_id: original.id })
  await as(author, () => rpc('spot_community', 'comment', spotOriginal))
  const inbox = (user, action, payload) => as(user, () => rpc('notifications', action, payload))
  const notice = (await inbox(owner, 'page')).items.find(row => row.kind === 'comment')
  check(!!notice && (await inbox(author, 'page')).items.some(row => row.kind === 'reply'), 'comment and reply notifications exist before closing')
  await db.exec(commentVisibilityMigration)
  check(!await enabled(null), 'new installations and upgrades start with comments closed')
  await rejects(() => write(author, 'comment', original), /COMMENTS_DISABLED/, 'closed post cannot reveal a previous request by replay')
  await rejects(() => as(author, () => rpc('spot_community', 'comment', spotOriginal)), /COMMENTS_DISABLED/, 'closed spot cannot reveal a previous request by replay')
  await rejects(() => inbox(owner, 'open', { id: notice.id }), /NOT_FOUND/, 'closed comment notification cannot open')
  const hiddenRefresh = await inbox(owner, 'mark_read', { ids: [notice.id] })
  check(!hiddenRefresh.items.length && hiddenRefresh.latest === null, 'hidden notifications have no refresh data or cursor')
  for (const state of [false, true, false]) {
    await db.query('update fishing_private.comment_settings set enabled=$1', [state])
    const expected = state ? 2 : 0
    for (const user of [null, owner, author]) {
      const thread = await read(user, 'comments', { id: historyPost })
      const detail = await read(user, 'post', { id: historyPost })
      const feed = await read(user, 'feed', { query: '开关历史可见性' })
      check(thread.total === expected && thread.items.length === expected && !thread.next &&
        detail.comments.length === expected && detail.post.comment_count === expected &&
        feed.items[0].comment_count === expected, 'post detail, list, replies and counts obey visibility')
      const spots = await as(user, () => rpc('spot_community', 'comments', { target, cursor: null }))
      check(spots.items.length === (state ? 20 : 0) && !!spots.next === state &&
        spots.summary.comments === (state ? 23 : 0) && !!spots.summary.pending_analysis === state,
      'spot list, summary, pagination and pending analysis obey visibility')
      const raw = await as(user, () => db.query(`
        select (select count(*)::int from public.comments where post_id=$1) as comments,
          (select count(*)::int from public.media_assets where id in ($2,$3)) as assets,
          (select count(*)::int from storage.objects where name in ($4,$5)) as objects`,
        [historyPost, original.media[0].id, spotOriginal.media[0].id, author + '/' + original.media[0].id + '.jpg', author + '/' + spotOriginal.media[0].id + '.jpg']))
      check(Object.values(raw.rows[0]).every(count => count === expected), 'table and storage RLS protect both kinds of media')
    }
    for (const user of [owner, author]) {
      const page = await inbox(user, 'page')
      check(page.items.length === (state ? 1 : 0) && page.summary.interaction === page.items.length, 'notification previews and unread counts obey visibility without losing read state')
    }
  }
  console.log(
    `\n${assertions} database checks passed (PGlite PostgreSQL; not a hosted Supabase integration test).`
  )
} finally {
  await db.close()
}
