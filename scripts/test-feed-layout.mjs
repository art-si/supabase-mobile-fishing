// Run against a configured H5 build. All requests stay inside Playwright.
// node scripts/test-feed-layout.mjs <build-directory>
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright'

const root = resolve(process.argv[2] || 'dist/build/h5')
const index = await readFile(resolve(root, 'index.html'))
const photo = await readFile(new URL('../tests/fixtures/image-formats/small.webp', import.meta.url))
const author = { id: randomUUID(), nickname: '湖边小林' }
const origin = 'http://localhost:4179'
function post(count, width = 96) {
  const media = Array.from({ length: count }, () => {
    const id = randomUUID()
    return { id, path: author.id + '/' + id + '.webp', kind: 'image', width, height: 64 }
  })
  return { id: randomUUID(), author, media, title: '东岸鱼情', body: '今天沿着东岸走了一圈。',
    kind: 'experience', created_at: new Date().toISOString(), audience: 'public', status: 'published',
    like_count: 12, comment_count: 3, liked: false, saved: false, location_label: '' }
}

// The file is 96 × 64. Include a legacy square thumbnail record and a text-only card.
const items = [post(1), post(4), post(1, 64), post(0)]
let release
const signing = new Promise(resolve => { release = resolve })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true,
    hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' })
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin) {
      if (url.pathname === '/') return route.fulfill({ body: index, contentType: 'text/html' })
      const path = resolve(root, '.' + url.pathname)
      assert.ok(path.startsWith(root + sep))
      return route.fulfill({ path })
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: {
      'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*'
    } })
    if (url.pathname.endsWith('/fishing_read') && request.postDataJSON()?.action === 'feed')
      return route.fulfill({ json: { items, next: null } })
    if (url.pathname.includes('/object/sign/fishing-media')) {
      if (request.method() === 'GET') return route.fulfill({ body: photo, contentType: 'image/webp' })
      await signing
      return route.fulfill({ json: request.postDataJSON().paths.map(path => ({
        path, signedURL: '/object/sign/fishing-media/' + path + '?token=local'
      })) })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  const cards = page.locator('.post-card')
  await cards.nth(3).waitFor()
  await page.evaluate(() => document.fonts.ready)
  const geometry = () => cards.evaluateAll(nodes => nodes.map(node => [
    node.offsetTop, node.offsetHeight, node.querySelector('.post-actions').offsetTop
  ]))
  const pending = await geometry()
  assert.equal(await page.locator('.mobile-media-gallery__item').count(), 6)
  assert.equal(await page.locator('.mobile-media-gallery__retry').count(), 0)
  release()
  for (let i = 0; i < 3; i++) await cards.nth(i).scrollIntoViewIfNeeded()
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.mobile-media-gallery__image img'))
    .filter(img => img.naturalWidth > 0).length === 6)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.deepEqual(await geometry(), pending, 'loading images moved a card or an action')
  await page.evaluate(() => window.scrollTo(0, 0))
  const navigation = page.locator('.bottom-nav__bar:visible .bottom-nav__item:visible')
  await page.locator('.mobile-search:visible').first().tap()
  // Reproduce an adjustResize viewport without assuming focus means a keyboard.
  assert.equal(await navigation.count(), 4)
  await page.setViewportSize({ width: 375, height: 492 })
  await navigation.first().waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 375, height: 812 })
  await navigation.nth(3).waitFor()
  assert.equal(await navigation.count(), 4)
  await page.evaluate(() => document.activeElement?.blur())
  await page.evaluate(() => window.scrollTo(0, 280))
  await navigation.nth(3).tap()
  await page.locator('.mine-settings:visible').waitFor()
  await navigation.first().tap()
  await page.waitForFunction(() => Math.abs(window.scrollY - 280) < 2)
  console.log('Feed layout preserved across delayed signatures and image decoding.')
} finally {
  release()
  await browser.close()
}
