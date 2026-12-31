import test from 'node:test'
import assert from 'node:assert/strict'
import { createBrowserPasswordStore } from '../src/_mobile-core/browser-passwords'

test('the browser requests silent password lookup and preserves an empty password store', async () => {
  const calls: string[] = []
  const store = createBrowserPasswordStore({
    secure: true, PasswordCredential: class {},
    credentials: {
      get: async options => { assert.equal(options.password, true); calls.push(options.mediation); return null },
      store: async () => assert.fail('Unexpected credential write'),
      preventSilentAccess: async () => { calls.push('remove') },
    },
  })
  assert.equal(await store.read(), null)
  await store.remove()
  assert.deepEqual(calls, ['silent', 'remove'])
  assert.equal(createBrowserPasswordStore({ secure: false }).available(), false)
})
