import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createJsMapHandler,
  jsMapAllowedOrigins
} from '../supabase/functions/_shared/amap-js'

test('Pages proxy preserves configured origins and permits only the exact Pages host', () => {
  const origins = jsMapAllowedOrigins(
    ' http://localhost:5179,capacitor://localhost,https://existing.example, '
  )
  assert.deepEqual(origins, [
    'http://localhost:5179',
    'capacitor://localhost',
    'https://existing.example',
    'https://art-si.github.io'
  ])
})

function fixture() {
  const requests: URL[] = []
  let reservations = 0
  const handler = createJsMapHandler({
    key: 'public-js-key',
    securityCode: 'server-only-security-code',
    allowedOrigins: ['http://localhost:5179', 'capacitor://localhost'],
    reserve: async () => {
      reservations++
      return assert.fail('Unexpected quota reservation')
    },
    fetch: (async (url) => {
      requests.push(new URL(String(url)))
      return assert.fail('Unexpected provider request')
    }) as typeof fetch,
  })
  const call = (path = '/v3/place/text?key=public-js-key', options: RequestInit = {}) =>
    handler(
      new Request(`https://proxy.invalid/functions/v1/amap-js/_AMapService${path}`, {
        headers: { Origin: 'http://localhost:5179' },
        ...options
      })
    )
  return { call, requests, reservations: () => reservations }
}
test('JS map proxy refuses unknown origins, missing provenance, methods and routes before spending', async () => {
  const f = fixture()
  for (const origin of ['https://evil.invalid', 'http://localhost:5179.evil.invalid', 'null'])
    assert.equal((await f.call(undefined, { headers: { Origin: origin } })).status, 403)
  assert.equal((await f.call(undefined, { headers: {} })).status, 403)
  assert.equal((await f.call(undefined, { method: 'POST' })).status, 405)
  for (const path of [
    '/v3/staticmap?key=public-js-key',
    '/v3/direction/driving?key=public-js-key',
    '//evil.invalid/?key=public-js-key'
  ])
    assert.equal((await f.call(path)).status, 404)
  assert.equal(f.reservations(), 0)
  assert.equal(f.requests.length, 0)
})
test('JS map proxy rejects substituted/duplicate keys, code injection, oversized queries and unsafe JSONP', async () => {
  const f = fixture()
  for (const query of [
    'key=other-key',
    'key=public-js-key&key=other-key',
    'key=public-js-key&jscode=evil',
    'key=public-js-key&callback=alert(1)',
    'key=public-js-key&callback=safe&callback=alert(1)',
    `key=public-js-key&q=${'x'.repeat(4100)}`
  ])
    assert.equal((await f.call(`/v3/place/text?${query}`)).status, 400)
  assert.equal(f.requests.length, 0)
  assert.equal(f.reservations(), 0)
})
