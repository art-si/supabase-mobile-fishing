// Exercise the shared sheet through the spot form, with desktop-style scrollbars enabled.
import assert from 'node:assert/strict'
import { openInteractionSheet } from './interaction-sheet-contract.mjs'
import { existingDetailRoute, loginLocalH5 } from './ui-contract-target.mjs'
import { chromium } from 'playwright'
import { setH5TextScale } from './h5-text-scale.mjs'

const base = process.env.FISHING_H5_URL || 'http://127.0.0.1:5178'
assert.ok(['127.0.0.1', 'localhost', 'fishing.workspace.localhost'].includes(new URL(base).hostname))
const browser = await chromium.launch({
  channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar']
})
const context = await browser.newContext({
  serviceWorkers: 'block',
  viewport: { width: 375, height: 812 }, locale: 'zh-CN'
})
const page = await context.newPage()
page.setDefaultTimeout(15000)
try {
  await loginLocalH5(page, base)
  await page.goto(base + '/#/pages/spot/Create')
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
  await page.goto(base + '/#' + existingDetailRoute('spot'))
  const { sheet: discussion, dismiss, enabled, footer } = await openInteractionSheet(page)
  assert.equal(enabled, true)
  const likesTab = discussion.getByRole('button', { name: /^点赞/ })
  await likesTab.focus()
  await likesTab.press('Enter')
  const scroller = discussion.locator('.mobile-sheet__body .uni-scroll-view-scrollbar-hidden')
  await discussion.getByRole('button', { name: /^查看.+的主页$/ }).first().waitFor({ state: 'attached' })
  await likesTab.and(page.locator(':focus')).waitFor()
  await footer.waitFor({ state: 'hidden' })
  await page.waitForTimeout(350)
  assert.ok(await scroller.evaluate(el => el.scrollHeight > el.clientHeight + 300), 'long likes list must overflow')
  await scroller.hover()
  await page.mouse.wheel(0, 480)
  await page.waitForFunction(() => [...document.querySelectorAll('.mobile-sheet__body .uni-scroll-view')].some(el => el.scrollTop > 200))
  assert.ok(await scroller.evaluate(el => el.scrollTop > 200))

  const commentsTab = discussion.getByRole('button', { name: /^评论/ })
  await commentsTab.press('Enter')
  await footer.waitFor()
  await commentsTab.and(page.locator(':focus')).waitFor()
  assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden')
  await dismiss()
  await page.waitForFunction(() => document.body.style.overflow !== 'hidden' && document.body.style.paddingInlineEnd === '')
  console.log('PASS the long likes list scrolls and switching tabs retains focus and the page lock')
} finally {
  await browser.close()
}
