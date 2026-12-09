// Isolated public feed and location callbacks: UI evidence, no hosted writes or device GPS.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { setH5TextScale } from './h5-text-scale.mjs'

const base = process.env.FISHING_H5_URL || 'http://127.0.0.1:5178'
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname))
const output = 'artifacts/feed-city-row'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'zh-CN', reducedMotion: 'reduce', permissions: ['geolocation'], geolocation: { longitude: 114.3, latitude: 30.6, accuracy: 20 } })
const errors = [], escaped = [], feeds = [], checks = [], metrics = []
await context.addInitScript(() => {
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'granted' }) } })
  class Geolocation { getCurrentPosition(callback) { callback('complete', { position: { getLng: () => 114.3, getLat: () => 30.6 }, location_type: 'html5', accuracy: 20 }) } }
  class Geocoder { getAddress(point, callback) { callback('complete', { regeocode: { addressComponent: { province: '湖北省', city: '武汉市', district: '江汉区' } } }) } }
  window.AMap = { Geolocation, Geocoder }
})
await context.routeWebSocket(/supabase\.co/, socket => socket.close())
await context.route('**/*', route => {
  const request = route.request(), url = new URL(request.url())
  if (url.origin === base || !url.protocol.startsWith('http')) return route.continue()
  if (url.origin !== 'https://jupuypvmgjpnpntfetqv.supabase.co') { escaped.push(url.origin); return route.abort() }
  const reply = json => route.fulfill({ json, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
  if (request.method() === 'OPTIONS') return reply({})
  if (url.pathname.endsWith('fishing_read')) { const body = request.postDataJSON(); if (body.action === 'feed') feeds.push(body.payload); return reply({ items: [], next: null }) }
  if (url.pathname.endsWith('fishing_moderation')) return reply({ allowed: false })
  escaped.push(url.pathname); return route.abort()
})
const page = await context.newPage()
const resourceFailures = []
page.on('requestfailed', request => {
  const url = new URL(request.url())
  resourceFailures.push({ path: url.origin + url.pathname, error: request.failure()?.errorText })
})
page.on('pageerror', error => errors.push(error.message))
const pass = message => { checks.push(message); console.log('PASS', message) }
const measureRow = field => page.evaluate(field => {
  const button = document.getElementById(field), row = button.closest('.fishing-city-picker'), hint = row.querySelector('.fishing-city-picker__hint')
  return { button: button.getBoundingClientRect().toJSON(), row: row.getBoundingClientRect().toJSON(), hint: hint.getBoundingClientRect().toJSON(), background: getComputedStyle(button).backgroundColor, overflow: document.documentElement.scrollWidth > innerWidth + 1 }
}, field)
try {
  await page.goto(`${base}/#/pages/home/index`)
  await page.getByRole('button', { name: '同城', exact: true }).click()
  const trigger = page.getByRole('button', { name: '切换同城城市', exact: true })
  await trigger.getByText('武汉市', { exact: true }).waitFor()
  const views = [['375',375,812,false,16],['320',320,740,false,16],['440',440,956,false,16],['landscape',844,390,false,16],['wide',1280,900,false,16],['dark-large',320,812,true,32]]
  for (const [name,width,height,dark,scale] of views) {
    await page.setViewportSize({ width, height }); await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await setH5TextScale(page, scale)
    await page.waitForFunction(scheme => document.documentElement.style.colorScheme === scheme, dark ? 'dark' : 'light')
    const measure = await measureRow('feed-city')
    assert.ok(measure.button.height >= 48, `${name}: touch target is at least 48px`)
    assert.notEqual(measure.background, 'rgba(0, 0, 0, 0)', `${name}: city uses the shared compact picker surface`)
    assert.equal(measure.overflow, false, `${name}: page fits horizontally`)
    const navigation = await page.evaluate(() => {
      const bar = document.querySelector('.bottom-nav__bar').getBoundingClientRect()
      const tabs = Array.from(document.querySelectorAll('.bottom-nav__item')).map(node => node.getBoundingClientRect().toJSON())
      const action = document.querySelector('.top-bar__icon--trailing'), box = action.getBoundingClientRect(), style = getComputedStyle(action)
      return { width: bar.width, tabs, action: { width: box.width, height: box.height, background: style.backgroundColor, radius: style.borderTopLeftRadius } }
    })
    assert.equal(navigation.tabs.length, 4)
    assert.ok(navigation.tabs.every(tab => Math.abs(tab.width - navigation.width / 4) < 1 && tab.height >= 44), `${name}: navigation is equally divided with full touch targets`)
    assert.ok(navigation.action.width >= 44 && navigation.action.height >= 44)
    assert.notEqual(navigation.action.background, 'rgba(0, 0, 0, 0)', `${name}: header action keeps its surface`)
    assert.ok(navigation.action.radius === '50%' || Number.parseFloat(navigation.action.radius) >= navigation.action.width / 2, `${name}: header action remains circular`)
    assert.ok(measure.hint.right <= width + 1 && measure.row.right <= width + 1)
    assert.ok(Math.abs(measure.button.x - measure.row.x) < 1, `${name}: selector aligns with the leading edge`)
    assert.ok(Math.abs(measure.hint.right - measure.row.right) < 1, `${name}: explanation aligns with the trailing edge`)
    if (scale === 16) {
      assert.ok(Math.abs((measure.button.y + measure.button.height / 2) - (measure.hint.y + measure.hint.height / 2)) < 2, `${name}: city and description share the row`)
      assert.ok(measure.hint.x >= measure.button.right, `${name}: description is beside city`)
      assert.ok(measure.row.height <= 50, `${name}: row stays compact`)
    }
    metrics.push({ name, ...measure })
    await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  }
  pass('city selector and trailing explanation align to both edges in six layouts, including 200% dark text')
  await page.setViewportSize({ width: 375, height: 812 }); await page.emulateMedia({ colorScheme: 'light' }); await setH5TextScale(page, 16)
  await trigger.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab')
  assert.equal(await trigger.evaluate(node => node === document.activeElement), true)
  assert.equal(await trigger.evaluate(node => getComputedStyle(node).outlineStyle), 'solid')
  await page.screenshot({ path: `${output}/focus.png`, fullPage: true })
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '切换同城城市', exact: true })
  await dialog.waitFor()
  await dialog.locator('input[aria-label="搜索城市"]').fill('杭州市')
  await dialog.getByRole('button', { name: '选择杭州市', exact: true }).click()
  await trigger.getByText('杭州市', { exact: true }).waitFor()
  assert.ok(feeds.some(input => input.filter === 'city' && input.city === '杭州市'))
  pass('keyboard focus opens the existing city picker and selection still filters the feed')
  await trigger.click({ position: { x: 8, y: 24 } })
  await dialog.waitFor()
  await page.screenshot({ path: `${output}/picker.png` })
  await page.getByRole('button', { name: '关闭城市选择', exact: true }).click()
  pass('the full city selector opens the same city sheet')
  await trigger.click(); await dialog.waitFor()
  await dialog.locator('input[aria-label="搜索城市"]').fill('巴音郭楞蒙古自治州')
  await dialog.getByRole('button', { name: '选择巴音郭楞蒙古自治州', exact: true }).click()
  await page.setViewportSize({ width: 320, height: 812 }); await page.emulateMedia({ colorScheme: 'dark' }); await setH5TextScale(page, 32)
  await trigger.getByText('巴音郭楞蒙古自治州', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
  await page.screenshot({ path: `${output}/long-city-dark-large.png`, fullPage: true })
  pass('long city names wrap within the same accessible action at 200% text')
  await page.goto(`${base}/#/pages/map/search`)
  await page.getByRole('heading', { name: '搜索水域', exact: true }).waitFor()
  await page.getByRole('button', { name: '登录后搜索地点', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '选择搜索城市', exact: true }).count(), 0)
  await page.evaluate(() => localStorage.setItem('dyj.auth.v1', JSON.stringify({
    type: 'object', data: {
      access_token: 'isolated-city-picker', refresh_token: 'isolated',
      expires_at: Date.now() / 1000 + 3600, user: { id: '11111111-1111-4111-8111-111111111111' }
    }
  })))
  await page.reload()
  await page.getByText('全国搜索，可切换城市', { exact: true }).waitFor()
  for (const [name,width,height,dark,scale] of views) {
    await page.setViewportSize({ width, height }); await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await setH5TextScale(page, scale)
    await page.waitForFunction(scheme => document.documentElement.style.colorScheme === scheme, dark ? 'dark' : 'light')
    const feedBackground = metrics.find(item => item.name === name).background
    await page.waitForFunction(color => getComputedStyle(document.getElementById('map-city')).backgroundColor === color, feedBackground)
    const measure = await measureRow('map-city')
    const searchTop = await page.locator('[name="static-map-search"]').evaluate(node => node.closest('.mobile-search-group').getBoundingClientRect().top)
    const searchGap = searchTop - measure.row.bottom
    assert.ok(Math.abs(searchGap - 16) < 1, `${name}: city selector leaves 16px before search`)
    assert.equal(measure.overflow, false, `${name}: map city row fits horizontally`)
    assert.ok(Math.abs(measure.button.x - measure.row.x) < 1 && Math.abs(measure.hint.right - measure.row.right) < 1, `${name}: map selector and hint align to both edges`)
    assert.equal(measure.background, feedBackground, `${name}: map and feed share the same selector surface`)
    metrics.push({ name: `map-${name}`, ...measure, searchGap })
    await page.screenshot({ path: `${output}/map-${name}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 375, height: 812 }); await page.emulateMedia({ colorScheme: 'light' }); await setH5TextScale(page, 16)
  await page.getByRole('button', { name: '选择搜索城市', exact: true }).click()
  const mapDialog = page.getByRole('dialog', { name: '选择搜索城市', exact: true })
  await mapDialog.locator('input[aria-label="搜索城市"]').fill('武汉市')
  await mapDialog.getByRole('button', { name: '选择武汉市', exact: true }).click()
  await page.getByText('仅搜索当前城市', { exact: true }).waitFor()
  await page.screenshot({ path: `${output}/map-selected-city.png` })
  pass('map search shares the city selector style, scope hint and 16px spacing in six layouts')
  assert.deepEqual(errors, []); assert.deepEqual(escaped, [])
  await writeFile(`${output}/result.json`, JSON.stringify({ checks, metrics, errors, escaped, boundary: 'Isolated feed and location callbacks; no device GPS or hosted writes.' }, null, 2))
} catch (error) {
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true })
  console.error((await page.locator('body').innerText()).slice(0, 1200))
  console.error('Failed resources', resourceFailures)
  throw error
} finally { await browser.close() }
