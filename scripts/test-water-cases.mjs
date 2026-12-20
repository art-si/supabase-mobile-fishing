// Run against a local H5 build. Playwright serves every asset and RPC in memory.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright'
import { setH5TextScale } from './h5-text-scale.mjs'

const root = resolve(process.env.H5_BUILD_DIR || 'dist/qa-water-cases-local')
const output = 'artifacts/water-cases'
await mkdir(output, { recursive: true })
const base = 'http://127.0.0.1:45781'
const owner = '11111111-1111-4111-8111-111111111111'
const report = {
  id: '22222222-2222-4222-8222-222222222222',
  revision: 7,
  category: 'net',
  province: '浙江省',
  city: '杭州市',
  district: '西湖区',
  observed_at: '2026-12-05T10:30:00Z',
  created_at: '2026-12-05T11:00:00Z',
  status: 'saved',
  media: [],
  crs: 'GCJ-02',
  description: '仅自己可见的材料原文',
  location_label: '仅自己可见的岸段',
  latitude: 30.25,
  longitude: 120.15
}
const summary = '岸边有一排疑似违规设置的渔网'
const { category, province, city, district, observed_at } = report
const pending = {
  id: '33333333-3333-4333-8333-333333333333',
  status: 'pending',
  self: true,
  revision: 1,
  category,
  province,
  city,
  district,
  observed_at,
  summary,
  created_at: report.created_at,
  resolution: '',
  resolved_at: null
}
const writes = [],
  errors = [],
  escaped = []
let record = null,
  failRead = true,
  failWrite = true,
  stale = false
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({
  viewport: { width: 375, height: 812 },
  reducedMotion: 'reduce',
  serviceWorkers: 'block'
})
await context.addInitScript((id) => {
  if (location.protocol === 'http:')
    localStorage.setItem(
      'dyj.auth.v1',
      JSON.stringify({
        type: 'object',
        data: {
          access_token: 'case-fixture',
          refresh_token: 'fixture',
          expires_at: Date.now() / 1000 + 3600,
          user: { id }
        }
      })
    )
}, owner)
await context.routeWebSocket(/.*/, (socket) => socket.close())
await context.route('**/*', async (route) => {
  const request = route.request(),
    url = new URL(request.url())
  if (url.origin === base) {
    const path = resolve(
      root,
      url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1))
    )
    return path.startsWith(root + sep) ? route.fulfill({ path }) : route.abort()
  }
  if (url.origin !== 'https://jupuypvmgjpnpntfetqv.supabase.co') {
    escaped.push(url.origin)
    return route.abort()
  }
  const reply = (json, status = 200) =>
    route.fulfill({
      json,
      status,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*'
      }
    })
  if (request.method() === 'OPTIONS') return reply({})
  if (url.pathname === '/auth/v1/user') return reply({ id: owner })
  const { action, payload } = request.postDataJSON() || {}
  if (url.pathname.endsWith('/fishing_read') && action === 'water_reports') return reply(report)
  if (!url.pathname.endsWith('/fishing_water_cases')) return reply([])
  if (action === 'mine') {
    assert.deepEqual(payload, { report_id: report.id })
    if (failRead) {
      failRead = false
      return reply({ message: 'NOT_FOUND' }, 404)
    }
  } else {
    writes.push({ action, payload })
    if (failWrite) {
      failWrite = false
      return reply({}, 503)
    }
    if (stale) {
      record = {
        ...pending,
        status: 'actioned',
        revision: 2,
        resolution: '已核实并更新水域提示',
        resolved_at: report.created_at
      }
      return reply({ message: 'REVIEW_CONFLICT' }, 409)
    }
    record = action === 'submit' ? pending : null
  }
  return reply({ case: record })
})

const page = await context.newPage()
page.setDefaultTimeout(7000)
page.on('pageerror', (error) => errors.push(error.message))
const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const visible = (label) => page.getByText(label, { exact: true }).first().waitFor()
const shot = async (name) => {
  await page.screenshot({ path: output + '/' + name + '.png' })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
}
const dialog = page.getByRole('dialog', { name: '提交平台处理' })
const field = dialog.locator('textarea:visible')
const check = dialog.getByRole('checkbox')
const submit = button('确认提交')
try {
  await page.goto(base + '/#/pages/water-report/index?id=' + report.id)
  await visible('平台进度暂未读取')
  await button(/重试|重新加载/)
    .first()
    .click()
  await button('提交平台处理').click()
  assert.equal(await field.inputValue(), '')
  assert.equal(await check.getAttribute('aria-checked'), 'false')
  assert.ok(await submit.isDisabled())
  const shared = await dialog.innerText()
  for (const value of [
    report.description,
    report.location_label,
    String(report.latitude),
    String(report.longitude)
  ])
    assert.ok(!shared.includes(value))
  assert.ok(shared.includes(report.district))
  await shot('empty')
  await check.click()
  await submit.click()
  await visible('请填写 5 至 500 字的共享说明')
  await field.fill(summary)
  assert.ok(await submit.isDisabled())
  assert.equal(writes.length, 0)
  for (const [name, width, height, dark, size] of [
    ['375', 375, 812, false, 16],
    ['320', 320, 720, false, 16],
    ['440', 440, 926, false, 16],
    ['landscape', 844, 390, false, 16],
    ['wide', 1280, 900, false, 16],
    ['dark-large', 320, 812, true, 24]
  ]) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
    await setH5TextScale(page, size)
    await shot('confirm-' + name)
    await submit.scrollIntoViewIfNeeded()
    const box = await submit.boundingBox()
    assert.ok(box.height >= 48 && box.y >= 0 && box.y + box.height <= height + 1)
  }
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: 'light' })
  await setH5TextScale(page, 16)
  await check.click()
  await submit.click()
  await dialog.getByRole('alert').first().waitFor()
  assert.equal(await field.inputValue(), summary)
  await submit.click()
  await visible('待处理')
  assert.equal(writes.length, 2)
  assert.deepEqual(writes[0], writes[1])
  assert.deepEqual(writes[0], {
    action: 'submit',
    payload: {
      report_id: report.id,
      revision: 7,
      summary,
      request_id: writes[0].payload.request_id
    }
  })
  await shot('pending')
  await button('撤回提交').click()
  await button('确认撤回').click()
  await visible('已撤回，原材料仍仅自己可见')
  assert.deepEqual(writes[2], {
    action: 'withdraw',
    payload: { id: pending.id, revision: 1, request_id: writes[2].payload.request_id }
  })
  await button('提交平台处理').click()
  assert.equal(await check.getAttribute('aria-checked'), 'false')
  assert.equal(await field.inputValue(), '')
  await field.fill(summary)
  await check.click()
  await submit.click()
  await visible('待处理')
  assert.notEqual(writes[3].payload.request_id, writes[0].payload.request_id)
  stale = true
  await button('撤回提交').click()
  await button('确认撤回').click()
  await visible('已核实并更新水域提示')
  await visible('已处理')
  await button('确认撤回').waitFor({ state: 'hidden' })
  assert.equal(await button('撤回提交').count(), 0)
  await shot('actioned')
  record = { ...record, status: 'dismissed', resolution: '线索不足，请补充事发时间段' }
  await page.reload()
  await visible('不予处理')
  await visible(record.resolution)
  await shot('dismissed')
  assert.equal(await button('撤回提交').count(), 0)
  assert.equal(writes.length, 5)
  assert.deepEqual(escaped, [])
  assert.deepEqual(errors, [])
  console.log(
    'PASS isolated H5 water cases: consent, privacy, retry, withdrawal, resubmission, conflict, both outcomes and six viewport checks'
  )
} catch (error) {
  await page.screenshot({ path: output + '/failure.png' })
  throw error
} finally {
  await browser.close()
}
