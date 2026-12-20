import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('password state is authoritative, scoped to the caller, and never exposes credentials', async () => {
  const db = new PGlite()
  const a = '11111111-1111-4111-8111-111111111111'
  const b = '22222222-2222-4222-8222-222222222222'
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema fishing_private;
      ${await readFile(new URL('./fixtures/auth-password-schema.sql', import.meta.url), 'utf8')}
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth,fishing_private to authenticated;
      grant execute on function auth.uid() to authenticated;
    `)
    await db.exec(
      await readFile(
        new URL(
          '../supabase/migrations/20261123012610_fishing_account_password_status.sql',
          import.meta.url
        ),
        'utf8'
      )
    )
    await db.query('insert into auth.users(id,encrypted_password) values ($1,null),($2,$3)', [
      a,
      b,
      'fixture-hash-never-returned'
    ])
    const waiting = '44444444-4444-4444-8444-444444444444'
    const recent = '55555555-5555-4555-8555-555555555555'
    const modified = '66666666-6666-4666-8666-666666666666'
    const established = '77777777-7777-4777-8777-777777777777'
    for (const id of [waiting, modified, established]) {
      await db.query(`insert into auth.users(id, phone, phone_confirmed_at, encrypted_password)
        values ($1, 'fixture-number', now(), 'existing')`, [id])
      await db.query(`insert into auth.audit_log_entries(payload,created_at)
        select jsonb_build_object('actor_id',id,'action','user_confirmation_requested',
          'traits',jsonb_build_object('provider','phone')),created_at from auth.users where id=$1`, [id])
    }
    await db.query(`insert into auth.audit_log_entries(payload)
      values(jsonb_build_object('actor_id',$1::text,'action','user_modified'))`, [modified])
    await db.query("insert into auth.sessions values($1,$1)", [established])
    await db.query("insert into auth.mfa_amr_claims values($1,'password')", [established])
    await db.exec(await readFile(new URL(
      '../supabase/migrations/20261219120859_fishing_phone_password_setup.sql', import.meta.url
    ), 'utf8'))
    await db.query(`insert into auth.users(id,phone,encrypted_password)
      values($1,'fixture-number','generated-at-signup')`, [recent])
    await db.query("update auth.users set encrypted_password='reissued' where id=$1", [recent])
    await db.query("update auth.users set phone_confirmed_at=now() where id=$1", [recent])
    const configured = async (owner: string) => {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner])
      return (
        await db.query<{ value: boolean }>('select public.fishing_password_configured() as value')
      ).rows[0].value
    }
    await db.exec('set role anon')
    await assert.rejects(configured(a), /permission denied/)
    await db.exec('reset role; set role authenticated')
    await assert.rejects(configured(''), /NOT_AUTHENTICATED/)
    await assert.rejects(configured('33333333-3333-4333-8333-333333333333'), /NOT_AUTHENTICATED/)
    assert.equal(await configured(a), false, 'SMS registration has no password')
    assert.equal(await configured(b), true, 'existing password is preserved on another device')
    assert.equal(await configured(waiting), false, 'known OTP-only signup can finish onboarding')
    assert.equal(await configured(recent), false, 'a generated signup password is not user-configured')
    assert.equal(await configured(modified), true, 'ambiguous historical changes are preserved')
    assert.equal(await configured(established), true, 'a password login rules out backfill')
    await assert.rejects(db.query('select user_id from fishing_private.phone_password_pending'), /permission denied/)
    await assert.rejects(db.query('delete from fishing_private.phone_password_pending'), /permission denied/)
    await assert.rejects(db.query('select encrypted_password from auth.users'), /permission denied/)
    await db.exec('reset role')
    await db.query(`update auth.users set email='fixture@example.test',
      encrypted_password=encrypted_password where id=$1`, [recent])
    assert.equal(await configured(recent), false, 'email binding cannot skip password setup')
    await db.query("update auth.users set encrypted_password='configured' where id=$1", [recent])
    assert.equal(await configured(recent), true, 'verified password setup clears the flag')
    await db.query("delete from auth.users where id=$1", [waiting])
    assert.equal((await db.query('select user_id from fishing_private.phone_password_pending')).rows.length, 0)
    await db.exec('set role authenticated')
    assert.equal(await configured(recent), true, 'later SMS sign-ins do not restart setup')
    await db.exec('reset role')
    await db.query('update auth.users set encrypted_password=$2 where id=$1', [a, ''])
    await db.exec('set role authenticated')
    assert.equal(await configured(a), false)
    await db.exec('reset role')
    await db.query('update auth.users set encrypted_password=$2 where id=$1', [
      a,
      'fixture-new-hash'
    ])
    await db.exec('set role authenticated')
    assert.equal(await configured(a), true, 'setting the password immediately changes the state')
    assert.equal(typeof (await configured(b)), 'boolean')
    await db.exec('reset role')
    const flags = (
      await db.query<{ proname: string; prosecdef: boolean }>(`
      select proname,prosecdef from pg_proc
      where oid in ('public.fishing_password_configured()'::regprocedure,'fishing_private.password_configured()'::regprocedure)
    `)
    ).rows
    assert.equal(flags.find((f) => f.proname === 'fishing_password_configured')?.prosecdef, false)
    assert.equal(flags.find((f) => f.proname === 'password_configured')?.prosecdef, true)
  } finally {
    await db.close()
  }
})
