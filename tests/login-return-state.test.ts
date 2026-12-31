import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { clearLoginReturn, rememberLoginReturn, takeLoginReturn, type LoginReturnState } from '../src/stores/login/login-return-state'
const fixture: LoginReturnState = { phone: '13800000000', code: '010203', agreed: false, remember: false, passwordMode: false, credentialsSelected: true, sentTo: '+8613800000000', until: 500000, verifyUntil: 600000 }
function browser(t: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const state = { position: 3, current: '/pages/login/index?from=compose' }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { history: { state }, location: { pathname: '/', search: '' } } })
  t.after(() => { clearLoginReturn(); if (original) Object.defineProperty(globalThis, 'window', original); else Reflect.deleteProperty(globalThis, 'window') })
  return state
}
test('help return preserves OTP leading zero, opt-out and cooldown only for the originating login', t => {
  browser(t)
  rememberLoginReturn(fixture)
  assert.deepEqual(takeLoginReturn(), fixture)
  assert.equal(takeLoginReturn(), undefined)
})
test('a different login history entry cannot receive an earlier form', t => {
  const state = browser(t)
  rememberLoginReturn(fixture)
  state.position++
  assert.equal(takeLoginReturn(), undefined)
  state.position--
  assert.equal(takeLoginReturn(), undefined)
})
test('a help visit expires without writing to persistent storage', t => {
  browser(t)
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  rememberLoginReturn(fixture)
  now += 300000
  assert.equal(takeLoginReturn(), undefined)
})

test('an account context change never restores an earlier verification form', t => {
  browser(t)
  rememberLoginReturn(fixture, 'account-A')
  assert.equal(takeLoginReturn('account-B'), undefined)
  assert.equal(takeLoginReturn('account-A'), undefined)
})
