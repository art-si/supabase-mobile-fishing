import assert from 'node:assert/strict'

const sandbox = 'http://127.0.0.1:54321'

export function assertLocalConfig(code) {
  // Assertion failures must not include the compiled bundle or a record ID.
  const local = /\bsupabaseUrl\s*:\s*["']http:\/\/127\.0\.0\.1:54321["']/.test(code)
  assert.ok(local, '请使用连接本地 Supabase 的布局验收构建。')
}

export async function loginLocalH5(page, base) {
  const target = new URL(base)
  assert.ok(target.hostname === '127.0.0.1' && target.origin === base, '请使用本机 H5 服务的来源地址。')
  const { FISHING_UI_ACCOUNT: account, FISHING_UI_PASSWORD: password } = process.env
  assert.ok(account && password, '请通过 FISHING_UI_ACCOUNT 和 FISHING_UI_PASSWORD 指定本机后端已授权的真实账号。')
  await page.context().route('**/*', route => {
    const request = route.request(), url = new URL(request.url())
    const method = request.method()
    if (url.origin === base) return ['GET', 'HEAD'].includes(method) ? route.continue() : route.abort()
    if (url.origin !== sandbox) return route.abort()
    if (method === 'OPTIONS') return route.continue()
    if (['GET', 'HEAD'].includes(method) && !url.pathname.startsWith('/rest/v1/rpc/')) return route.continue()
    if (method !== 'POST') return route.abort()
    if (url.pathname === '/functions/v1/account-login' || (url.pathname === '/auth/v1/token' &&
      ['password', 'refresh_token'].includes(url.searchParams.get('grant_type')))) return route.continue()
    if (url.pathname.startsWith('/storage/v1/object/sign/fishing-media')) return route.continue()
    const rpc = url.pathname.replace('/rest/v1/rpc/', '')
    if (['fishing_read', 'fishing_comments_enabled', 'fishing_comment_access', 'fishing_dictionaries',
      'fishing_list_spot_leads', 'fishing_map_spots', 'fishing_password_configured', 'fishing_zones_read'].includes(rpc)) return route.continue()
    if (!['fishing_spot_community', 'fishing_notifications'].includes(rpc)) return route.abort()
    const action = request.postDataJSON()?.action
    if (rpc === 'fishing_spot_community' && ['summary', 'comments'].includes(action)) return route.continue()
    if (rpc === 'fishing_notifications' && ['list', 'unread'].includes(action)) return route.continue()
    return route.abort()
  })
  await page.goto(`${base}/#/pages/login/index`)
  const heading = page.getByRole('heading', { name: /^(手机号登录|密码登录)$/ })
  await heading.waitFor()
  if (await heading.innerText() !== '密码登录') await page.getByRole('button', { name: '使用密码登录', exact: true }).click()
  // Playwright can include fill arguments in its failure log.
  try {
    await page.locator('#phone-input').fill(account)
    await page.locator('#login-password-input').fill(password)
  } catch {
    throw new Error('填写账号或密码失败，请检查登录表单是否可用。')
  }
  const consent = page.getByRole('checkbox', { name: '同意用户协议与隐私说明' })
  if (await consent.getAttribute('aria-checked') !== 'true') await consent.click()
  const [response] = await Promise.all([
    page.waitForResponse(result => {
      const url = new URL(result.url())
      return result.request().method() === 'POST' && url.origin === sandbox &&
        (url.pathname === '/functions/v1/account-login' ||
          (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password'))
    }),
    page.locator('.login-actions .primary').first().click()
  ])
  const session = response.ok() && await response.json().catch(() => null)
  assert.ok(session?.user?.id && !session.user.is_anonymous && session.access_token, '未观察到真实账号登录成功。')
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
    const claims = JSON.parse(String.fromCharCode(...data))
    return /^http:\/\/(?:127\.0\.0\.1|localhost):54321\/auth\/v1$/.test(claims.iss) &&
      claims.sub === auth.userId && !claims.is_anonymous && claims.exp * 1000 > Date.now()
  })
  assert.ok(localSession, '请先在小程序中登录本地后端已有的真实账号。')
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
  assert.ok(id && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id),
    '请用 ' + key + ' 指定真实后端中当前账号可查看的记录 ID。')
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
