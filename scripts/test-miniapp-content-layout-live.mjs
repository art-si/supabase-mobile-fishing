// Read-only geometry regression against real, loaded WeChat content.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { confirmedAppId } from './miniapp-release-config.mjs'

const require = createRequire(resolve('artifacts/miniapp-official-sdk/package.json'))
const client = await require('miniprogram-automator').connect({
  wsEndpoint: process.env.WECHAT_AUTOMATOR_WS || 'ws://127.0.0.1:9455'
})
const output = resolve(process.env.MINIAPP_CONTENT_OUTPUT || 'artifacts/weixin-release-20261207/content-layout')
const watchdog = setTimeout(() => { console.error('Content observation timed out'); process.exit(2) }, 55000)
await mkdir(output, { recursive: true })
try {
  assert.equal(await client.evaluate(() => wx.getAccountInfoSync().miniProgram.appId), confirmedAppId)
  await client.callWxMethod('reLaunch', { url: '/pages/water-report/index?tabbed=1&tab=records' })
  let lines = []
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    await new Promise(done => setTimeout(done, 500))
    lines = await client.evaluate(() => new Promise(done => {
      const seen = new Set()
      function find(vm) {
        if (!vm || seen.has(vm)) return null
        seen.add(vm)
        if (vm.$options?.__name === 'ReportRecords') return vm
        for (const child of vm.$children || []) { const found = find(child); if (found) return found }
      }
      const vm = find(getCurrentPages().at(-1)?.$vm)
      if (!vm) return done([])
      const timer = setTimeout(() => done([]), 2000)
      wx.createSelectorQuery().in(vm.$scope).selectAll('.report-records__line').boundingClientRect().exec(items => {
        clearTimeout(timer); done(items?.[0] || [])
      })
    }))
    if (lines.length >= 4) break
  }
  assert.ok(lines.length >= 4, 'Real private report content must be loaded; a skeleton is not acceptance')
  assert.equal(lines.length % 4, 0)
  for (let index = 0; index < lines.length; index += 4) {
    for (let row = 0; row < 4; row++) {
      assert.ok(lines[index + row].width > 0 && lines[index + row].height > 0)
      if (row) assert.ok(lines[index + row].top >= lines[index + row - 1].bottom + 5,
        'Report category, timestamp, place and description occupy separate rows with the H5 spacing')
    }
  }
  await writeFile(resolve(output, 'geometry.json'), JSON.stringify({
    checkedAt: new Date().toISOString(), environment: 'WeChat DevTools simulator', lines
  }, null, 2) + '\n')
  await client.screenshot({ path: resolve(output, 'report-records.png') })
  console.log(`PASS ${lines.length / 4} real report cards: four separate rows; screenshot still requires visual review`)
} finally {
  clearTimeout(watchdog)
  await client.disconnect()
}
