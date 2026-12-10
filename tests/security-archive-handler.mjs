import assert from 'node:assert/strict'
import { createArchiveHandler } from '../supabase/functions/security-log-archive/handler.mjs'

const hmacKey = '1'.repeat(64),
  archiveKey = new Uint8Array(32).fill(2)
const config = () => ({
  hmacKey,
  archiveKey,
  logToken: 'fake-log-token',
  serviceKey: 'fake-service-key'
})
const getUsage = async () => ({ projectBytes: 100, archiveBytes: 0 })
const leaseDeps = {
  claim: async () => ({ state: 'claimed', lease: '00000000-0000-0000-0000-000000000000' }),
  finish: async () => true
}
const timestamp = '1796907600'
const window = String(Math.floor(Number(timestamp) / 3600) * 3600 - 900)
const key = await crypto.subtle.importKey(
  'raw',
  new TextEncoder().encode(hmacKey),
  { name: 'HMAC', hash: 'SHA-256' },
  false,
  ['sign']
)
const signature = [
  ...new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      key,
      new TextEncoder().encode(`fishing-security-archive.v2.${timestamp}.${window}`)
    )
  )
]
  .map((x) => x.toString(16).padStart(2, '0'))
  .join('')
const request = (signatureValue = signature, time = timestamp) =>
  new Request('https://example.invalid', {
    method: 'POST',
    headers: {
      'x-archive-time': time,
      'x-archive-window': window,
      'x-archive-signature': signatureValue
    }
  })
let calls = 0,
  saved,
  storedUrl,
  lateEvent = false
const windows = []
const fakeFetch = async (url, options = {}) => {
  calls++
  if (String(url).startsWith('https://api.supabase.com/')) {
    windows.push([
      url.searchParams.get('iso_timestamp_start'),
      url.searchParams.get('iso_timestamp_end')
    ])
    return Response.json({
      result:
        lateEvent && url.searchParams.get('sql').includes("source='edge_logs'")
          ? [{ id: 'late-event', timestamp: '2026-12-10T10:00:00.000Z' }]
          : []
    })
  }
  if (String(url).includes('/bucket/'))
    return Response.json({
      id: 'fishing-security-archive',
      public: false,
      file_size_limit: 20971520,
      allowed_mime_types: ['application/octet-stream']
    })
  if (options.method === 'POST') {
    if (storedUrl === String(url)) return new Response('', { status: 409 })
    storedUrl = String(url)
    saved = options.body.slice()
    return new Response('', { status: 200 })
  }
  return new Response(saved, { status: 200 })
}
const handle = createArchiveHandler({
  ...leaseDeps,
  fetchImpl: fakeFetch,
  config,
  getUsage,
  now: () => Number(timestamp) * 1000
})
assert.equal((await handle(new Request('https://example.invalid'))).status, 405)
assert.equal((await handle(request('0'.repeat(64)))).status, 401)
assert.equal((await handle(request(signature, String(Number(timestamp) - 91)))).status, 401)
assert.equal(calls, 0)
const valid = await handle(request())
assert.equal(valid.status, 200)
assert.deepEqual(await valid.json(), { stored: true, counts: { edge_logs: 0, auth_audit_logs: 0 } })
assert.equal(calls, 5)
const expectedEnd = new Date(Math.floor(Number(timestamp) / 3600) * 3600000 - 15 * 60000)
assert.deepEqual(
  windows,
  Array(2).fill([new Date(+expectedEnd - 2 * 3600000).toISOString(), expectedEnd.toISOString()])
)
assert.equal((await handle(request())).status, 200) // Identical retries verify the encrypted existing object.
const firstUrl = storedUrl,
  original = saved.slice()
saved[saved.length - 1] ^= 1
assert.equal((await handle(request())).status, 502) // A corrupted existing object is not accepted.
saved = original
lateEvent = true
assert.equal((await handle(request())).status, 200)
assert.notEqual(storedUrl, firstUrl) // Late events produce a new snapshot, not an overwrite.
const failed = createArchiveHandler({
  ...leaseDeps,
  fetchImpl: async () => new Response('', { status: 503 }),
  config,
  getUsage,
  now: () => Number(timestamp) * 1000
})
assert.equal((await failed(request())).status, 502)
const capacity = createArchiveHandler({
  ...leaseDeps,
  fetchImpl: fakeFetch,
  config,
  getUsage: async () => ({ projectBytes: 500 * 1024 * 1024, archiveBytes: 0 }),
  now: () => Number(timestamp) * 1000
})
assert.equal((await capacity(request())).status, 507)
const invalidUsage = createArchiveHandler({
  ...leaseDeps,
  fetchImpl: fakeFetch,
  config,
  getUsage: async () => ({ projectBytes: -1, archiveBytes: 0 }),
  now: () => Number(timestamp) * 1000
})
assert.equal((await invalidUsage(request())).status, 502)
const unconfigured = createArchiveHandler({
  ...leaseDeps,
  fetchImpl: fakeFetch,
  config: () => ({}),
  getUsage,
  now: () => Number(timestamp) * 1000
})
assert.equal((await unconfigured(request())).status, 503)
let unexpectedFetch = false
const busy = createArchiveHandler({
  ...leaseDeps,
  claim: async () => ({ state: 'busy' }),
  fetchImpl: async () => {
    unexpectedFetch = true
    throw new Error('Unexpected query')
  },
  config,
  getUsage,
  now: () => Number(timestamp) * 1000
})
assert.equal((await busy(request())).status, 409)
assert.equal(unexpectedFetch, false)
const unacknowledged = createArchiveHandler({
  ...leaseDeps,
  finish: async () => false,
  fetchImpl: fakeFetch,
  config,
  getUsage,
  now: () => Number(timestamp) * 1000
})
assert.equal((await unacknowledged(request())).status, 502)
console.log(
  'PASS synthetic HMAC authorization, fixed window, storage readback and failure handling'
)
