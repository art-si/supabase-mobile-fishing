import { authenticate, service, settings } from '../supabase/functions/_shared/http.ts'
import { reserveUploadTicket } from '../supabase/functions/_shared/upload-ticket.ts'
import { createMediaUploadHandler } from '../supabase/functions/media-upload/handler.ts'

Deno.test('upload rejects a request without credentials before reading its body', async () => {
  const handler = createMediaUploadHandler({ authenticate, service, settings, reserveUploadTicket })
  const response = await handler(new Request('http://localhost/', { method: 'POST' }))
  if (response.status !== 401) throw new Error('Anonymous upload must require authentication')
})
