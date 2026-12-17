// Production H5 UI with isolated responses. Real touch gestures, no hosted writes or login.
import assert from 'node:assert/strict'
import { openInteractionSheet } from './interaction-sheet-contract.mjs'
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
const base = process.env.FISHING_H5_URL || 'http://127.0.0.1:5178'
assert.ok(['127.0.0.1', 'localhost', 'fishing.workspace.localhost'].includes(new URL(base).hostname))
const output = process.env.UI_OUTPUT_DIR || 'artifacts/pull-refresh'; await mkdir(output, { recursive: true })
const owner = '11111111-1111-4111-8111-111111111111', postId = '22222222-2222-4222-8222-222222222222'
const profile = { id: owner, nickname: '刷新验收', city: '', bio: '', method: '', handle: '' }
const post = { id: postId, author: profile, title: '下拉刷新鱼情', body: '隔离接口样本。', kind: 'catch', species: '鲫鱼', method: '台钓', bait: '', audience: 'public', status: 'published', created_at: new Date().toISOString(), like_count: 0, comment_count: 0, liked: false, saved: false, review_revision: 0, media: [] }
const spotId = '44444444-4444-4444-8444-444444444444'
const spot = { id: spotId, name: '刷新钓位', city: '武汉市', author: profile, water_type: '自然水域', precision: 'hidden', audience: 'public', status: 'published' }
const summary = { target: 'spot:' + spotId, likes: 19, liked: false, saved: false, comments: 0, status: '' }
const likes = Array.from({ length: summary.likes }, (_, i) => ({
  id: '55555555-5555-4555-8555-' + String(i + 1).padStart(12, '0'), nickname: '点赞钓友' + (i + 1)
}))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: 'zh-CN', permissions: ['geolocation'], geolocation: { longitude: 114.3, latitude: 30.5 } })
const page = await context.newPage(), cdp = await context.newCDPSession(page)
const checks = [], errors = [], escaped = [], calls = []
let release, hold = false, failFeed = 0
let releaseLikes, holdLikes = false
await context.addInitScript(owner => localStorage.setItem('dyj.auth.v1', JSON.stringify({ type: 'object', data: { access_token: 'isolated-pull-refresh', refresh_token: 'fixture', expires_at: Date.now() / 1000 + 3600, user: { id: owner } } })), owner)
await context.routeWebSocket(/.*/, socket => socket.close())
await context.route('**/*', async route => {
  const request = route.request(), url = new URL(request.url())
  if (!url.protocol.startsWith('http') || (url.origin === new URL(base).origin &&
    ['GET', 'HEAD'].includes(request.method()))) return route.continue()
  if (url.origin !== 'https://jupuypvmgjpnpntfetqv.supabase.co') { escaped.push(url.origin); return route.abort() }
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  const reply = json => route.fulfill({ json, headers })
  if (request.method() === 'OPTIONS') return reply({})
  if (url.pathname === '/auth/v1/user') return reply({ id: owner })
  if (url.pathname.endsWith('/fishing_comments_enabled')) return reply(false)
  if (url.pathname.endsWith('fishing_read')) {
    const body = request.postDataJSON() || {}; calls.push(body)
    if (body.action === 'feed') {
      if (hold) await new Promise(resolve => { release = resolve })
      if (failFeed) { failFeed--; return route.fulfill({ status: 503, json: { error: 'temporarily unavailable' }, headers }) }
      return reply({ items: [post], next: null })
    }
    if (body.action === 'post') return reply({ post, comments: [], comments_next: null })
    if (body.action === 'comments') return reply({ items: [], total: 0, next: null })
    if (body.action === 'spot') return reply(spot)
    if (body.action === 'discussion_likes') {
      if (holdLikes && !body.payload.cursor) await new Promise(resolve => { releaseLikes = resolve })
      return reply(body.payload.cursor ? { items: likes.slice(18), next: null } : { items: likes.slice(0, 18), next: likes[17].id })
    }
    if (body.action === 'profile') return reply({ profile, following: false, blocked: false, posts: [post], posts_next: null })
    if (body.action === 'library_posts') return reply({ items: [post], next: null })
    if (body.action === 'library_spots' || body.action === 'library_trips') return reply({ items: [], next: null })
    return reply({ items: [], posts: [], spots: [], trips: [], next: null })
  }
  if (url.pathname.endsWith('fishing_moderation')) return reply({ allowed: false })
  if (url.pathname.endsWith('fishing_spot_community')) {
    const body = request.postDataJSON() || {}; calls.push(body)
    if (body.action === 'summary') return reply([summary])
    if (body.action === 'comments') return reply({ summary, items: [], next: null })
    return reply([])
  }
  if (url.pathname.endsWith('spot-discovery')) return reply({ ok: true })
  escaped.push(`${request.method()} ${url.pathname}`); return route.abort()
})
page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(20000)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const count = action => calls.filter(call => call.action === action).length
async function until(predicate) { for (let n = 0; n < 80; n++) { if (await predicate()) return; await pause(100) } throw new Error('Pull refresh condition timed out') }
async function pull() {
  await page.locator('.uni-page-refresh--restoring,.uni-page-refresh--aborting').waitFor({ state: 'detached' })
  await page.evaluate(() => window.scrollTo(0, 0)); await pause(100)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 8, y: 160 }] })
  for (const y of [190, 230, 280, 340, 410, 480]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 8, y }] }); await pause(25)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
try {
  await page.goto(`${base}/#/pages/home/index`); await page.getByText(post.title, { exact: true }).waitFor()
  await page.getByText('关注', { exact: true }).click()
  await page.locator('.mobile-search input').fill('鲫鱼')
  await until(() => calls.some(call => call.action === 'feed' && call.payload?.query === '鲫鱼'))
  await pause(500)
  hold = true; const previous = count('feed'); await pull(); await until(() => count('feed') > previous)
  await page.locator('.uni-page-refresh--refreshing').waitFor()
  await page.screenshot({ path: `${output}/home-pulling.png` })
  const last = calls.filter(call => call.action === 'feed').at(-1)
  assert.equal(last.payload.filter, 'following'); assert.equal(last.payload.query, '鲫鱼'); assert.equal(last.payload.cursor, undefined)
  checks.push('H5 touch pull performs a fresh first-page query and retains feed filter and submitted text')
  release(); hold = false; await page.locator('.uni-page-refresh--refreshing').waitFor({ state: 'detached' })
  checks.push('native H5 refresh spinner stays visible during the pending query and stops after completion')
  failFeed = 2; const beforeFailure = count('feed'); await pull(); await until(() => count('feed') > beforeFailure)
  const searchError = page.getByText('搜索暂未完成', { exact: true })
  await searchError.waitFor()
  await page.locator('.uni-page-refresh--refreshing').waitFor({ state: 'detached' })
  const beforeRetry = count('feed'); await pull(); await until(() => count('feed') > beforeRetry)
  await page.locator('.uni-page-refresh--refreshing').waitFor({ state: 'detached' })
  await searchError.waitFor({ state: 'hidden' })
  await page.getByText(post.title, { exact: true }).waitFor()
  assert.equal(calls.filter(call => call.action === 'feed').at(-1).payload.query, '鲫鱼')
  checks.push('failed search refresh stops its spinner and a later pull restores results for the same query')
  await page.getByText('我的', { exact: true }).click()
  await page.getByText('我的记录', { exact: true }).click()
  await page.getByRole('heading', { name: '我的记录', exact: true }).waitFor(); await page.getByText(post.title, { exact: true }).waitFor()
  await pause(600)
  const beforeLibrary = count('library_posts'); await pull(); await until(() => count('library_posts') > beforeLibrary)
  await page.locator('.uni-page-refresh--refreshing').waitFor({ state: 'detached' })
  await page.screenshot({ path: `${output}/library-refreshed.png` })
  checks.push('personal long-list pull reloads its current category instead of resetting the selected library')
  await page.getByText(post.title, { exact: true }).click()
  await page.getByRole('heading', { name: '鱼情详情', exact: true }).waitFor()
  await page.getByRole('button', { name: /^查看评论/ }).waitFor()
  await pause(600)
  const beforePost = count('post'); await pull(); await until(() => count('post') > beforePost)
  await page.locator('.uni-page-refresh--refreshing').waitFor({ state: 'detached' })
  const detail = await openInteractionSheet(page)
  assert.equal(detail.enabled, false)
  await page.screenshot({ path: output + '/post-interaction.png' })
  await detail.dismiss()
  checks.push('post-detail pull refresh keeps the interaction sheet available with commenting disabled')
  await page.goto(base + '/#/pages/spot/detail?id=' + spotId)
  const { sheet, dismiss, enabled } = await openInteractionSheet(page)
  assert.equal(enabled, false)
  await sheet.getByRole('button', { name: /^点赞/ }).click()
  await sheet.getByRole('button', { name: '查看点赞钓友1的主页', exact: true }).waitFor()
  await sheet.getByRole('button', { name: '关闭评论', exact: true }).click({ trial: true })
  const firstPageCount = () => calls.filter(call => call.action === 'discussion_likes' && !call.payload.cursor).length
  const beforeLikes = firstPageCount(), beforeComments = count('comments'), body = await sheet.locator('.mobile-sheet__body').boundingBox()
  assert.ok(beforeComments >= 2, 'both post and spot comments are readable when posting is disabled')
  assert.ok(body && body.height > 160)
  holdLikes = true
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 8, y: body.y + 20 }] })
  for (const offset of [45, 70, 95, 125, 155]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 8, y: body.y + offset }] }); await pause(30)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await until(() => firstPageCount() > beforeLikes)
  await sheet.locator('.uni-scroll-view-refresh__spinner').waitFor()
  await page.screenshot({ path: output + '/likes-sheet-pulling.png' })
  releaseLikes(); holdLikes = false
  await sheet.locator('.uni-scroll-view-refresh__spinner').waitFor({ state: 'detached' })
  assert.equal(count('comments'), beforeComments, 'pulling on likes does not refresh comments')
  await sheet.getByRole('button', { name: /^评论/ }).click()
  await sheet.getByText('评论和回复已关闭', { exact: true }).waitFor()
  await dismiss()
  assert.equal(count('comment') + count('delete_comment'), 0, 'refresh never writes comments')
  checks.push('the likes tab refreshes its own first page and returns to the disabled comment tab')
  assert.deepEqual(errors, []); assert.deepEqual(escaped, [])
  await writeFile(`${output}/result.json`, JSON.stringify({ checks, errors, escaped, boundary: 'Actual H5 page pull gestures with isolated HTTP responses. No physical-phone or hosted data-write claim.' }, null, 2))
  console.log(JSON.stringify({ passed: true, checks }, null, 2))
} catch (error) {
  release?.(); releaseLikes?.(); await page.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => {})
  const runtime = await page.evaluate(() => ({ route: location.hash, refresh: [...document.querySelectorAll('uni-page-refresh')].map(node => node.className), pages: typeof getCurrentPages === 'function' ? getCurrentPages().map(page => ({ route: page.route, hook: !!page.$vm?.$?.type?.__name })) : [] })).catch(() => ({}))
  console.error({ error: error.message, errors, escaped, runtime, calls: calls.slice(-10) }); throw error
}
finally { await context.close(); await browser.close() }
