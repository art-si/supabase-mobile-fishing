import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { setH5TextScale } from './h5-text-scale.mjs'

const base = process.env.FISHING_H5_URL || 'http://127.0.0.1:5179'
const origin = new URL(base).origin
const output = 'artifacts/location-entry'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })

try {
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 375, height: 812 }
  })
  const page = await context.newPage()
  const errors = []
  const reads = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path === '/rest/v1/rpc/fishing_read' || path.endsWith('/fishing_list_spot_leads') ||
        path.endsWith('/spot-discovery')) reads.push(path)
  })
  const cdp = await context.newCDPSession(page)
  const { targetInfo: { browserContextId } } = await cdp.send('Target.getTargetInfo')
  function permission(setting) {
    return cdp.send('Browser.setPermission', {
      permission: { name: 'geolocation' }, setting, origin, browserContextId
    })
  }
  const gate = page.getByText('请先开启位置', { exact: true })
  await page.goto(base + '/#/pages/home/index?tab=spots', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '请求位置权限', exact: true }).waitFor({ timeout: 25000 })
  assert.equal(await page.getByText('水域地图', { exact: true }).count(), 0)
  assert.deepEqual(reads, [])
  await page.getByRole('button', { name: '请求位置权限', exact: true }).focus()
  await page.screenshot({ path: output + '/prompt-focus-375.png' })

  await permission('denied')
  const retry = page.getByRole('button', { name: '重新检查', exact: true })
  await retry.waitFor()
  await retry.click()
  await retry.waitFor()
  await page.keyboard.press('Escape')
  await gate.waitFor()
  assert.equal(await page.locator('.spot-card').count(), 0)
  for (const [name, width, height] of [
    ['320', 320, 720], ['375', 375, 812], ['440', 440, 956],
    ['landscape', 844, 390], ['wide', 1280, 900], ['dark-large', 320, 812]
  ]) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: name === 'dark-large' ? 'dark' : 'light' })
    await setH5TextScale(page, name === 'dark-large' ? 24 : 16)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name)
    await page.screenshot({ path: output + '/denied-' + name + '.png' })
  }

  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: 'light' })
  await setH5TextScale(page, 16)
  await page.getByRole('button', { name: '查看隐私说明', exact: true }).click()
  await page.getByText('位置、照片与设备权限', { exact: true }).waitFor()
  await page.goBack({ waitUntil: 'domcontentloaded' })
  await gate.waitFor()

  await page.goto(base + '/#/pages/spot/Detail')
  await gate.waitFor()
  assert.deepEqual(reads, [], 'No data request while the entry and a direct route are denied')
  await page.goto(base + '/#/pages/home/index?tab=spots', { waitUntil: 'domcontentloaded' })
  await gate.waitFor()

  assert.deepEqual(errors, [])
  console.log('PASS location prompt, denial, deep-link and privacy entry')
} finally {
  await browser.close()
}
