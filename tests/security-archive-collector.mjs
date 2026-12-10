import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { collectArchive } from '../supabase/functions/security-log-archive/collector.mjs'
import {
  decryptArchive,
  encryptArchive
} from '../supabase/functions/security-log-archive/encryption.mjs'
import { storeVerifiedArchive } from '../supabase/functions/security-log-archive/storage.mjs'

const start = '2026-12-10T00:00:00.000Z',
  end = '2026-12-10T02:00:00.000Z'
const response = (result) => new Response(JSON.stringify({ result }), { status: 200 })
let requests = []
const fakeFetch = async (url, options) => {
  requests.push({ url: String(url), auth: options.headers.Authorization })
  const sql = new URL(url).searchParams.get('sql')
  return response(
    sql.includes("source='edge_logs'")
      ? [{ id: 'fake-edge', timestamp: start, status_code: '200' }]
      : [{ id: 'fake-auth', timestamp: start, action: 'login' }]
  )
}
const result = await collectArchive({ fetchImpl: fakeFetch, token: 'fake-token', start, end })
const archive = JSON.parse(gunzipSync(result.gzip).toString())
const key = crypto.getRandomValues(new Uint8Array(32))
const sealed = await encryptArchive(result.gzip, key)
assert.deepEqual(await decryptArchive(sealed, key), result.gzip)
const damaged = sealed.slice()
damaged[damaged.length - 1] ^= 1
await assert.rejects(() => decryptArchive(damaged, key))
await assert.rejects(() => decryptArchive(sealed, crypto.getRandomValues(new Uint8Array(32))))
await assert.rejects(() => encryptArchive(result.gzip, new Uint8Array(31)))
let saved
const fakeStorage = async (url, options) => {
  assert.ok(String(url).startsWith('https://jupuypvmgjpnpntfetqv.supabase.co/storage/v1/'))
  assert.ok(!String(url).includes('fake-service-key'))
  assert.equal(options.headers.apikey, 'fake-service-key')
  if (String(url).includes('/bucket/'))
    return Response.json({
      id: 'fishing-security-archive',
      public: false,
      file_size_limit: 20971520,
      allowed_mime_types: ['application/octet-stream']
    })
  if (options.method === 'POST') {
    assert.equal(options.headers['x-upsert'], 'false')
    saved = options.body.slice()
    return new Response('', { status: 200 })
  }
  return new Response(saved, { status: 200 })
}
const savedResult = await storeVerifiedArchive({
  fetchImpl: fakeStorage,
  serviceKey: 'fake-service-key',
  encrypted: sealed,
  start
})
assert.equal(savedResult.stored, true)
assert.equal(savedResult.verified, true)
assert.equal(savedResult.bytes, sealed.length)
assert.match(savedResult.objectName, /^[0-9TZ.-]+-[a-f0-9-]{36}[.]flog$/)
let badRead = 0
await assert.rejects(() =>
  storeVerifiedArchive({
    fetchImpl: async (url) =>
      String(url).includes('/bucket/')
        ? Response.json({
            id: 'fishing-security-archive',
            public: false,
            file_size_limit: 20971520,
            allowed_mime_types: ['application/octet-stream']
          })
        : ++badRead === 1
          ? new Response('', { status: 200 })
          : new Response(new Uint8Array(sealed.length), { status: 200 }),
    serviceKey: 'fake',
    encrypted: sealed,
    start
  })
)
await assert.rejects(() =>
  storeVerifiedArchive({
    fetchImpl: async () =>
      Response.json({
        id: 'fishing-security-archive',
        public: true,
        file_size_limit: 20971520,
        allowed_mime_types: ['application/octet-stream']
      }),
    serviceKey: 'fake',
    encrypted: sealed,
    start
  })
)
await assert.rejects(() =>
  storeVerifiedArchive({
    fetchImpl: async () => new Response('', { status: 403 }),
    serviceKey: 'fake',
    encrypted: sealed,
    start
  })
)
assert.equal(requests.length, 2)
assert.ok(requests.every((r) => r.auth === 'Bearer fake-token' && !r.url.includes('fake-token')))
assert.deepEqual(result.counts, { edge_logs: 1, auth_audit_logs: 1 })
assert.equal(archive.sources.edge_logs[0].id, 'fake-edge')
assert.equal(archive.sources.auth_audit_logs[0].id, 'fake-auth')
await assert.rejects(() => collectArchive({ fetchImpl: fakeFetch, token: '', start, end }))
await assert.rejects(() =>
  collectArchive({ fetchImpl: fakeFetch, token: 'fake', start, end: '2026-12-11T00:00:00Z' })
)
await assert.rejects(() =>
  collectArchive({
    fetchImpl: async () => response([{ id: 'x', password: 'not allowed' }]),
    token: 'fake',
    start,
    end
  })
)
await assert.rejects(() =>
  collectArchive({
    fetchImpl: async () => response([{ id: 'x', path: 'x'.repeat(17 * 1024 * 1024) }]),
    token: 'fake',
    start,
    end
  })
)
await assert.rejects(() =>
  collectArchive({
    fetchImpl: async () => new Response('', { status: 503 }),
    token: 'fake',
    start,
    end
  })
)
await assert.rejects(() =>
  collectArchive({
    fetchImpl: async () => response([{ id: 'x' }, { id: 'x' }]),
    token: 'fake',
    start,
    end
  })
)
let calls = 0
const split = await collectArchive({
  fetchImpl: async (url) => {
    calls++
    const sql = new URL(url).searchParams.get('sql')
    if (sql.includes("source='edge_logs'") && calls === 1)
      return response(Array.from({ length: 1000 }, (_, i) => ({ id: String(i) })))
    return response([])
  },
  token: 'fake',
  start,
  end
})
assert.equal(calls, 4)
assert.equal(split.counts.edge_logs, 0)
await assert.rejects(() =>
  collectArchive({
    fetchImpl: async () => response(Array.from({ length: 1000 }, (_, i) => ({ id: String(i) }))),
    token: 'fake',
    start,
    end: '2026-12-10T00:01:00Z'
  })
)
let clock = 0
await assert.rejects(() =>
  collectArchive({ fetchImpl: fakeFetch, token: 'fake', start, end, now: () => (clock += 60001) })
)
console.log(
  'PASS synthetic archive, encrypted recovery, storage readback, tamper detection, field restrictions, failures and window limits'
)
