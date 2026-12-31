import test from 'node:test'
import assert from 'node:assert/strict'
import {
  authErrorMessage,
  authSessionFromResponse,
  authSessionFromStorage,
  parseRetryAfter,
  retryAfterFromHeaders,
  smsLoginUnavailable
} from '../src/utils/account/auth-errors'

test('Auth errors explain expired codes, limits and temporary failure without technical details', () => {
  assert.match(authErrorMessage('otp_expired', 403), /验证码错误或已过期/)
  assert.match(authErrorMessage('invalid_credentials', 400), /手机号或验证码不正确/)
  assert.match(authErrorMessage('over_sms_send_rate_limit', 429), /发送过于频繁/)
  assert.match(authErrorMessage('captcha_failed', 400), /安全验证未通过/)
  for (const code of ['phone_provider_disabled', 'sms_send_failed', 'hook_timeout', 'unknown']) {
    const message = authErrorMessage(code, 503)
    assert.match(message, /稍后/)
    assert.doesNotMatch(message, /配置|Supabase|provider|hook|Key|CAPTCHA/)
  }
  assert.match(authErrorMessage('unknown', 429), /频繁/)
  assert.match(authErrorMessage('unknown', 401), /重新登录/)
})

test('Retry-After supports seconds, HTTP dates and case-insensitive response headers', () => {
  const now = Date.parse('2026-11-19T04:00:00Z')
  assert.equal(parseRetryAfter('60', now), 60)
  assert.equal(parseRetryAfter(0, now), 0)
  assert.equal(parseRetryAfter('Thu, 19 Nov 2026 04:01:00 GMT', now), 60)
  assert.equal(parseRetryAfter('Thu, 19 Nov 2026 03:59:00 GMT', now), 0)
  assert.equal(retryAfterFromHeaders({ 'rEtRy-AfTeR': '45' }, now), 45)
  for (const value of ['', '-1', '1.5', 'not-a-date', Infinity, {}, null, undefined])
    assert.equal(parseRetryAfter(value, now), undefined)
  assert.equal(parseRetryAfter('999999999999999999999'), undefined)
  assert.equal(retryAfterFromHeaders(null), undefined)
})

test('SMS guard refuses disabled phone auth and unsupported CAPTCHA', () => {
  assert.equal(
    smsLoginUnavailable({ phoneAuth: false, captcha: false })?.code,
    'PHONE_AUTH_UNAVAILABLE'
  )
  assert.equal(
    smsLoginUnavailable({ phoneAuth: true, captcha: true })?.code,
    'AUTH_SECURITY_UNAVAILABLE'
  )
  assert.equal(smsLoginUnavailable({ phoneAuth: true, captcha: false }), null)
})

test('missing credentials cannot establish or restore a session', () => {
  for (const value of [undefined, null, {}, { user: {} }]) {
    assert.equal(authSessionFromResponse(value), null)
    assert.equal(authSessionFromStorage(value), null)
  }
})
