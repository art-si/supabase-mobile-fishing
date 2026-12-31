import test from 'node:test'
import assert from 'node:assert/strict'
import { passwordIssue, maskPhone } from '../src/utils/account/account-security'
import { normalizePhone } from '../src/utils/shared/rules'

const phone = '+8613800000000'

test('password validation and phone masking preserve user input and enforce the service limits', () => {
  for (const bad of ['short1', '12345678', 'onlyletters', 'A1' + '中'.repeat(30), 'a1'.repeat(33)])
    assert.ok(passwordIssue(bad))
  assert.equal(passwordIssue(' fishing1 '), '', 'do not trim or alter a password')
  assert.equal(maskPhone(phone), '138 **** 0000')
  assert.equal(maskPhone('8613800000000'), '138 **** 0000')
  assert.equal(normalizePhone('8613800000000'), phone, 'Auth returns numbers without a plus prefix')
  assert.equal(maskPhone('invalid'), '未绑定手机号')
})
