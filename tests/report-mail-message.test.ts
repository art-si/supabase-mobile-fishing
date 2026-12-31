import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reportMailto } from '../src/utils/reports/report-mail-message'

test('a mail link encodes one reply address and defers sender and attachments to the mail app', () => {
  const contact = { name: '', email: 'a+b@example.invalid' }
  const recipient = 'b@example.invalid'
  const url = new URL(reportMailto(recipient, contact))
  assert.equal(decodeURIComponent(url.pathname), recipient)
  assert.ok(url.searchParams.get('body')?.includes(contact.email))
  assert.match(url.searchParams.get('body') || '', /另行添加原始附件/)
  assert.equal(url.searchParams.get('from'), null)
  assert.equal(url.searchParams.get('attach'), null)
  assert.throws(() => reportMailto(recipient + '\nBcc:', contact))
  assert.throws(() => reportMailto(recipient, { ...contact, email: contact.email + '\r\n' }))
})
