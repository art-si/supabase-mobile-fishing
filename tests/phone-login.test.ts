import test from 'node:test'
import assert from 'node:assert/strict'
import * as capability from '../src/utils/account/phone-login-capability'

test('Phone capability rejects personal/unknown WeChat subjects and wrong runtimes', () => {
  const base = { backendReady: true, enabled: true, platform: 'wechat' as const }
  for (const subject of ['personal', '', 'unknown'])
    assert.equal(capability.wechatPhoneCapability({ ...base, subject }).available, false)
  assert.equal(
    capability.wechatPhoneCapability({ ...base, subject: 'organization' }).available,
    true
  )
  assert.equal(
    capability.wechatPhoneCapability({ ...base, subject: 'organization', platform: 'web' })
      .available,
    false
  )
  for (const value of [undefined, null, true, {}, { available: 'true' }, { available: false }])
    assert.equal(capability.operatorCapabilityFromCheck(value).available, false)
})
