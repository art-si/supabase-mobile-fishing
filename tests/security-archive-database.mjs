import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
try {
  await db.exec(
    'create schema fishing_private; create schema storage; create table storage.objects(bucket_id text, metadata jsonb); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema storage to service_role; grant select on storage.objects to service_role;'
  )
  const root = new URL('../supabase/migrations/', import.meta.url)
  const file = (await readdir(root)).find((name) =>
    name.endsWith('_fishing_security_archive_runner.sql')
  )
  assert.ok(file)
  await db.exec(await readFile(new URL(file, root), 'utf8'))
  const end = new Date(
    Math.floor((Date.now() - 15 * 60000) / 3600000) * 3600000 - 15 * 60000
  ).toISOString()
  const claim = async () =>
    (await db.query('select public.fishing_archive_claim($1) as result', [end])).rows[0].result
  const finish = async (lease, success = false) =>
    (
      await db.query('select public.fishing_archive_finish($1,$2,$3) as result', [
        end,
        lease,
        success
      ])
    ).rows[0].result
  await db.exec('set role service_role')
  assert.deepEqual(
    (await db.query('select public.fishing_archive_usage() as result')).rows[0].result,
    { projectBytes: 0, archiveBytes: 0 }
  )
  const first = await claim()
  assert.equal(first.state, 'claimed')
  assert.equal((await claim()).state, 'busy')
  const otherEnd = new Date(new Date(end) - 3600000).toISOString()
  assert.equal(
    (await db.query('select public.fishing_archive_claim($1) as result', [otherEnd])).rows[0].result
      .state,
    'busy'
  )
  await db.exec('reset role')
  await db.query(
    "update fishing_private.security_archive_runs set lease_until=clock_timestamp()-interval '1 minute' where window_end=$1",
    [end]
  )
  await db.exec('set role service_role')
  const second = await claim()
  assert.equal(second.state, 'claimed')
  assert.notEqual(second.lease, first.lease)
  assert.equal(await finish(first.lease), false)
  assert.equal(await finish(second.lease), true)
  for (let attempt = 3; attempt <= 5; attempt++) {
    const next = await claim()
    assert.equal(next.state, 'claimed')
    assert.equal(await finish(next.lease), true)
  }
  assert.equal((await claim()).state, 'retry_limit')
  const other = (await db.query('select public.fishing_archive_claim($1) as result', [otherEnd]))
    .rows[0].result
  assert.equal(other.state, 'claimed')
  const objectName = '2026-12-10T11-00-00.000Z-00000000-0000-0000-0000-000000000000.flog'
  assert.equal(
    (
      await db.query('select public.fishing_archive_finish($1,$2,true,$3,100,10,2) as result', [
        otherEnd,
        other.lease,
        objectName
      ])
    ).rows[0].result,
    true
  )
  assert.equal(
    (await db.query('select public.fishing_archive_claim($1) as result', [otherEnd])).rows[0].result
      .state,
    'complete'
  )
  await db.exec('reset role; set role authenticated')
  await assert.rejects(() => db.query('select public.fishing_archive_usage()'))
  await assert.rejects(() => db.query('select fishing_private.dispatch_security_archive()'))
  await assert.rejects(() => claim())
  await assert.rejects(() => db.query('select * from fishing_private.security_archive_runs'))
  await db.exec('reset role; set role anon')
  await assert.rejects(() => claim())
  console.log(
    'PASS isolated PostgreSQL lease, expired worker rejection, bounded retry and client access denial'
  )
} finally {
  await db.close()
}
