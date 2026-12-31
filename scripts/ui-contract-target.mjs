import assert from 'node:assert/strict'

const sandbox = 'http://127.0.0.1:54321'

export function assertLocalConfig(code) {
  assert.match(code, /\bsupabaseUrl\s*:\s*["']http:\/\/127\.0\.0\.1:54321["']/, 'Build the UI contract against local Supabase at 127.0.0.1:54321, not the hosted project')
}

export async function loginLocalH5(page, base) {
  assert.equal(new URL(base).hostname, '127.0.0.1')
  const { FISHING_UI_ACCOUNT: account, FISHING_UI_PASSWORD: password } = process.env
  assert.ok(account && password, 'Set FISHING_UI_ACCOUNT and FISHING_UI_PASSWORD for an existing authorized account on this backend')
  await page.context().route('**/*', route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin === base) return route.continue()
    if (url.origin !== sandbox) return route.abort()
    const method = request.method()
    if (method === 'OPTIONS') return route.continue()
    if (['GET', 'HEAD'].includes(method) && !url.pathname.startsWith('/rest/v1/rpc/')) return route.continue()
    if (method !== 'POST') return route.abort()
    if (url.pathname === '/functions/v1/account-login' || (url.pathname === '/auth/v1/token' &&
      ['password', 'refresh_token'].includes(url.searchParams.get('grant_type')))) return route.continue()
    if (url.pathname.startsWith('/storage/v1/object/sign/fishing-media')) return route.continue()
    const rpc = url.pathname.replace('/rest/v1/rpc/', '')
    if (['fishing_read', 'fishing_comments_enabled', 'fishing_comment_access', 'fishing_dictionaries',
      'fishing_list_spot_leads', 'fishing_map_spots', 'fishing_password_configured', 'fishing_zones_read'].includes(rpc)) return route.continue()
    const action = request.postDataJSON()?.action
    if (rpc === 'fishing_spot_community' && ['summary', 'comments'].includes(action)) return route.continue()
    if (rpc === 'fishing_notifications' && ['list', 'unread'].includes(action)) return route.continue()
    return route.abort()
  })
  await page.goto(`${base}/#/pages/login/index`)
  const heading = page.getByRole('heading', { name: /^(手机号登录|密码登录)$/ })
  await heading.waitFor()
  if (await heading.innerText() !== '密码登录') await page.getByRole('button', { name: '使用密码登录', exact: true }).click()
  await page.locator('#phone-input').fill(account)
  await page.locator('#login-password-input').fill(password)
  const consent = page.getByRole('checkbox', { name: '同意用户协议与隐私说明' })
  if (await consent.getAttribute('aria-checked') !== 'true') await consent.click()
  await page.locator('.login-actions .primary').first().click()
  await page.waitForURL(url => url.hash === '#/' || url.hash.startsWith('#/pages/home'))
}

export async function requireLocalWechat(client, compiled) {
  assertLocalConfig(compiled)
  const localSession = await client.evaluate(() => {
    const auth = getCurrentPages().at(-1)?.$vm?.$pinia?._s.get('fishing-auth')
    if (!auth?.signedIn) return false
    const token = wx.getStorageSync('dyj.auth.v1')?.access_token || ''
    const encoded = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/') || ''
    if (!encoded) return false
    const data = new Uint8Array(wx.base64ToArrayBuffer(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')))
    return /^http:\/\/(?:127\.0\.0\.1|localhost):54321\/auth\/v1$/.test(JSON.parse(String.fromCharCode(...data)).iss)
  })
  assert.ok(localSession, 'Sign in on the local QA mini program first; hosted accounts are not permitted here')
}

export function existingDetailRoute(kind) {
  const config = {
    post: ['FISHING_UI_POST_ID', '/pages/post/Detail'],
    spot: ['FISHING_UI_SPOT_ID', '/pages/spot/Detail'],
    person: ['FISHING_UI_PERSON_ID', '/pages/people/Detail'],
  }[kind]
  if (!config) throw new Error('未知记录类型')
  const [key, route] = config
  const id = process.env[key]?.trim()
  assert.match(id || '', /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i, '请用 ' + key + ' 指定真实后端中当前账号可查看的记录 ID。')
  return route + '?id=' + encodeURIComponent(id)
}

export async function allowDeviceLocation(context, appUrl) {
  if (process.env.FISHING_ALLOW_DEVICE_LOCATION === '1') {
    await context.grantPermissions(['geolocation'], { origin: new URL(appUrl).origin })
  }
}

// Geographic detail is visible in the map when the operator enables location.
export async function savePublicMapScreenshot(page, options) {
  if (process.env.FISHING_ALLOW_DEVICE_LOCATION !== '1') await page.screenshot(options)
}
