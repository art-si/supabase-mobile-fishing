import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const upgrade = new URL('../supabase/migrations/20261221090059_fishing_rpc_error_codes.sql', import.meta.url)

test('fishing RPCs expose structured errors, preserve privileges, and roll back failed writes', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create schema fishing_private;
      create table public.events(value text);
      create function fishing_private.review_item(kind text,target text)
        returns jsonb language plpgsql as $$
      begin
        if kind = 'missing' then raise exception 'NOT_FOUND'; end if;
        raise exception 'FORBIDDEN';
      end $$;
      create function fishing_private.report_target(kind text,target text)
        returns jsonb language plpgsql as $$
      begin
        if kind is null then raise exception 'INVALID_INPUT';end if;
        begin return fishing_private.review_item(kind,target);
        exception when raise_exception then
          if sqlerrm='NOT_FOUND' then return null;else raise;end if;
        end;
      end $$;
      create function public.fishing_write(action text) returns text
        language plpgsql security definer set search_path = '' as $$
      begin
        insert into public.events values(action);
        if action='quota' then raise exception 'RATE_LIMIT';end if;
        if action='comment' then raise exception 'COMMENTS_DISABLED' using errcode = '42501';end if;
        if action='auth' then raise exception using message='NOT_AUTHENTICATED', errcode='28000';end if;
        if action='input' then raise exception 'INVALID_INPUT' using errcode='22023';end if;
        if action='sql' then perform 1/0;end if;
        return action;
      end $$;
      revoke execute on function public.fishing_write(text) from public;
      create function public.other_app() returns void language plpgsql as $$
      begin raise exception 'UNCHANGED';end $$;
    `)
    const properties = () => db.query("select oid,proowner,proacl,proconfig,prosecdef from pg_proc where proname='fishing_write'")
    const before = await properties()
    const migration = await readFile(upgrade, 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    assert.deepEqual(await properties(), before)
    const rpc = (action: string) => db.query('select public.fishing_write($1) as result', [action])
    for (const [action, code, status] of [
      ['quota', 'RATE_LIMIT', 400], ['comment', 'COMMENTS_DISABLED', 403],
      ['auth', 'NOT_AUTHENTICATED', 403], ['input', 'INVALID_INPUT', 400]
    ] as const) {
      await assert.rejects(rpc(action), (e: unknown) => {
        assert.ok(e instanceof Error && 'code' in e && 'detail' in e && typeof e.detail === 'string')
        assert.equal(e.code, 'PGRST')
        assert.deepEqual(JSON.parse(e.message), { code, message: code })
        assert.deepEqual(JSON.parse(e.detail), { status, headers: {} })
        return true
      })
    }
    await assert.rejects(rpc('sql'), { code: '22012' })
    await assert.rejects(db.query('select public.other_app()'), { code: 'P0001' })
    assert.deepEqual((await db.query('select * from public.events')).rows, [])
    assert.deepEqual((await rpc('ok')).rows, [{ result: 'ok' }])
    const target = (kind: string) => db.query("select fishing_private.report_target($1,'id') as result", [kind])
    assert.deepEqual((await target('missing')).rows, [{ result: null }])
    await assert.rejects(target('denied'), { code: 'PGRST' })
  } finally {
    await db.close()
  }
})
