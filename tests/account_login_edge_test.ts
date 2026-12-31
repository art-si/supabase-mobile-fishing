import { createAccountLoginHandler } from '../supabase/functions/account-login/handler.ts'

Deno.test('login rejects unsupported methods and content before reaching the backend', async () => {
  const handler = createAccountLoginHandler({ url: '', anonKey: '', serviceKey: '' }, {
    fetch: () => { throw new Error('Invalid requests must not reach a backend') },
  })
  const get = await handler(new Request('http://localhost/'))
  if (get.status !== 405) throw new Error('Expected method rejection')
  const preflight = await handler(new Request('http://localhost/', { method: 'OPTIONS' }))
  if (preflight.status !== 204) throw new Error('Expected CORS preflight')
  const malformed = await handler(new Request('http://localhost/', {
    method: 'POST', body: '',
  }))
  if (malformed.status !== 400) throw new Error('Expected JSON media type requirement')
})
