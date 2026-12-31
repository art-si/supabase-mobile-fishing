import test from 'node:test'
import assert from 'node:assert/strict'
import { reserveUploadTicket } from '../supabase/functions/_shared/upload-ticket'


test('a reservation without a configured service fails closed', async () => {
  const result = await reserveUploadTicket('', '', '')
  assert.equal(result?.status, 503)
  assert.deepEqual(await result?.json(), { code: 'UPLOAD_UNAVAILABLE', error: 'UPLOAD_UNAVAILABLE' })
})
