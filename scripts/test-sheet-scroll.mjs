// Exercise the shared sheet through the spot form, with desktop-style scrollbars enabled.
import assert from 'node:assert/strict'
import { openInteractionSheet } from './interaction-sheet-contract.mjs'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { setH5TextScale } from './h5-text-scale.mjs'

const base = process.env.FISHING_H5_URL || 'http://127.0.0.1:5178'
assert.ok(['127.0.0.1', 'localhost', 'fishing.workspace.localhost'].includes(new URL(base).hostname))
const output = process.env.UI_OUTPUT_DIR || 'artifacts/sheet-scroll'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar']
})
const context = await browser.newContext({
  serviceWorkers: 'block',
  viewport: { width: 375, height: 812 }, locale: 'zh-CN', permissions: ['geolocation'],
  geolocation: { longitude: 114.1859, latitude: 30.5189, accuracy: 12 }
})
const owner = '11111111-1111-4111-8111-111111111111'
const spot = { id: '22222222-2222-4222-8222-222222222222', name: '弹层验收钓位', city: '武汉市',
  status: 'published', audience: 'public', precision: 'hidden', water_type: '自然水域', author: { id: owner, nickname: '钓友' } }
const likes = Array.from({ length: 26 }, (_, i) => ({
  id: '33333333-3333-4333-8333-' + String(i + 1).padStart(12, '0'), nickname: '点赞钓友' + (i + 1)
}))
await context.addInitScript(owner => {
  localStorage.setItem('dyj.auth.v1', JSON.stringify({ type: 'object', data: {
    access_token: 'isolated-scroll-test', refresh_token: 'fixture', expires_at: Date.now() / 1000 + 3600, user: { id: owner }
  } }))
}, owner)
await context.routeWebSocket(/.*/, socket => socket.close())
await context.route('**/*', route => {
  const url = new URL(route.request().url()), path = url.pathname
  if (!url.protocol.startsWith('http') || (url.origin === new URL(base).origin &&
    ['GET', 'HEAD'].includes(route.request().method()))) return route.continue()
  if (url.origin !== 'https://jupuypvmgjpnpntfetqv.supabase.co') return route.abort()
  if (route.request().method() === 'POST') {
    const { action, payload } = route.request().postDataJSON() || {}
    if (path.endsWith('/fishing_comment_access')) return route.fulfill({
      json: { enabled: true, read: true, write: true, reply: true }
    })
    if (path.endsWith('/fishing_read') && action === 'spot') return route.fulfill({ json: spot })
    if (path.endsWith('/fishing_read') && action === 'discussion_likes') {
      return route.fulfill({ json: payload.cursor ? { items: likes.slice(18), next: null } : { items: likes.slice(0, 18), next: likes[17].id } })
    }
    if (path.endsWith('/fishing_spot_community')) {
      const summary = { target: 'spot:' + spot.id, comments: 0, likes: likes.length, liked: false, saved: false, status: '' }
      if (action === 'comments') return route.fulfill({ json: { summary, items: [], next: null } })
      return route.fulfill({ json: [summary] })
    }
  }
  return route.fulfill({ json: path === '/auth/v1/user' ? { id: owner } : { items: [] } })
})
const page = await context.newPage()
page.setDefaultTimeout(15000)
try {
  await page.goto(base + '/#/pages/spot/create')
  const trigger = page.locator('#water-type')
  const sheet = page.getByRole('dialog', { name: '水域类型', exact: true })
  for (const [label, width, height, dark, textSize] of [
    ['375', 375, 812, false, 16], ['320', 320, 680, false, 16], ['440', 440, 956, false, 16],
    ['landscape', 844, 390, false, 16], ['wide', 1100, 780, false, 16], ['dark-large', 375, 740, true, 24]
  ]) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
    await setH5TextScale(page, textSize)
    await trigger.focus()
    await page.evaluate(() => {
      const samples = window.sheetFrames = []
      const sample = () => {
        const anchor = document.querySelector('#water-type').getBoundingClientRect()
        const dialog = [...document.querySelectorAll('.mobile-sheet-frame')].find(el => el.getClientRects().length)
        const body = dialog?.querySelector('.mobile-sheet__body .uni-scroll-view-scrollbar-hidden')
        samples.push({
          x: anchor.x, width: anchor.width, frame: dialog?.getBoundingClientRect().width,
          gutter: body ? body.offsetWidth - body.clientWidth : null,
          style: body ? getComputedStyle(body).scrollbarWidth : null,
          bodyWidth: body?.clientWidth, locked: document.body.style.overflow === 'hidden'
        })
        window.sheetSampling = requestAnimationFrame(sample)
      }
      sample()
    })
    await trigger.press('Enter')
    await sheet.waitFor()
    await sheet.getByText('水库', { exact: true }).waitFor()
    await page.waitForTimeout(340)
    await page.screenshot({ path: output + '/' + label + '.png' })
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden' })
    await page.waitForTimeout(250)
    const frames = await page.evaluate(() => { cancelAnimationFrame(window.sheetSampling); return window.sheetFrames })
    const visible = frames.filter(f => f.gutter !== null)
    assert.ok(visible.length > 2)
    for (const f of frames) {
      assert.ok(Math.abs(f.x - frames[0].x) < 1 && Math.abs(f.width - frames[0].width) < 1, label + ': background moved')
    }
    assert.ok(visible.every(f => f.gutter === 0 && f.style === 'none' && f.locked), label + ': transient scrollbar or early unlock')
    assert.equal(new Set(visible.map(f => f.bodyWidth)).size, 1, label + ': list width changed')
    assert.ok(await trigger.evaluate(el => el.contains(document.activeElement)))
    console.log('PASS', label, visible.length, 'visible frames, zero scrollbar width or horizontal shift')
  }
  await page.setViewportSize({ width: 375, height: 740 })
  await setH5TextScale(page, 16)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(base + '/#/pages/spot/detail?id=' + spot.id)
  const { sheet: discussion, dismiss, enabled, footer } = await openInteractionSheet(page)
  assert.equal(enabled, true)
  const likesTab = discussion.getByRole('button', { name: /^点赞/ })
  await likesTab.focus()
  await likesTab.press('Enter')
  const scroller = discussion.locator('.mobile-sheet__body .uni-scroll-view-scrollbar-hidden')
  await discussion.getByRole('button', { name: '查看点赞钓友18的主页', exact: true }).waitFor({ state: 'attached' })
  await likesTab.and(page.locator(':focus')).waitFor()
  await footer.waitFor({ state: 'hidden' })
  await page.waitForTimeout(350)
  assert.ok(await scroller.evaluate(el => el.scrollHeight > el.clientHeight + 300), 'long likes list must overflow')
  await scroller.hover()
  await page.mouse.wheel(0, 480)
  await page.waitForFunction(() => [...document.querySelectorAll('.mobile-sheet__body .uni-scroll-view')].some(el => el.scrollTop > 200))
  assert.ok(await scroller.evaluate(el => el.scrollTop > 200))
  await page.screenshot({ path: output + '/likes-tab.png' })
  const commentsTab = discussion.getByRole('button', { name: /^评论/ })
  await commentsTab.press('Enter')
  await footer.waitFor()
  await commentsTab.and(page.locator(':focus')).waitFor()
  assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden')
  await dismiss()
  await page.waitForFunction(() => document.body.style.overflow !== 'hidden' && document.body.style.paddingInlineEnd === '')
  console.log('PASS the long likes list scrolls and switching tabs retains focus and the page lock')
} catch (error) {
  await page.screenshot({ path: output + '/failure.png' }).catch(() => {})
  throw error
} finally {
  await browser.close()
}
