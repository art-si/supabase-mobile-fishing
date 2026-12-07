// Actual WeChat simulator layout; no account, location or provider fixtures.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { confirmedAppId } from './miniapp-release-config.mjs'

const require = createRequire(resolve('artifacts/miniapp-official-sdk/package.json'))
const client = await require('miniprogram-automator').connect({
  wsEndpoint: process.env.WECHAT_AUTOMATOR_WS || 'ws://127.0.0.1:9455'
})
const output = resolve(process.env.MINIAPP_NAV_OUTPUT || 'artifacts/weixin-release-20261207/navigation')
const watchdog = setTimeout(() => { console.error('Navigation observation timed out'); process.exit(2) }, 55000)
await mkdir(output, { recursive: true })
try {
  assert.equal(await client.evaluate(() => wx.getAccountInfoSync().miniProgram.appId), confirmedAppId)
  await client.callWxMethod('reLaunch', { url: '/pages/home/index' })
  let measured
  const deadline = Date.now() + 20000
  do {
    await new Promise(done => setTimeout(done, 500))
    measured = await client.evaluate(async () => {
      const all = [], seen = new Set()
      function visit(vm) {
        if (!vm || seen.has(vm)) return
        seen.add(vm); all.push(vm)
        for (const child of vm.$children || []) visit(child)
      }
      visit(getCurrentPages().at(-1)?.$vm)
      const read = (name, selector) => new Promise(done => {
        const vm = all.find(item => item.$options?.__name === name)
        if (!vm) return done(null)
        const timer = setTimeout(() => done(null), 2500)
        wx.createSelectorQuery().in(vm.$scope).selectAll(selector).boundingClientRect().exec(items => {
          clearTimeout(timer); done(items?.[0] || [])
        })
      })
      const [bar, tabs, accessory] = await Promise.all([
        read('MobileBottomNav', '.bottom-nav__bar'),
        read('MobileBottomNav', '.bottom-nav__item'),
        read('MobileTopBar', '.top-bar__icon')
      ])
      return { bar: bar?.[0], tabs, accessory }
    })
    if (measured.tabs?.length && measured.accessory?.length) break
  } while (Date.now() < deadline)
  await writeFile(resolve(output, 'geometry.json'), JSON.stringify({
    checkedAt: new Date().toISOString(), environment: 'WeChat DevTools simulator', measured
  }, null, 2) + '\n')
  assert.equal(measured.tabs?.length, 4, 'All four primary destinations are rendered')
  for (const tab of measured.tabs) {
    assert.ok(Math.abs(tab.width - measured.bar.width / 4) < 1, 'Tabs divide the actual bar equally')
    assert.ok(tab.height >= 44, 'Each destination keeps a full touch target')
  }
  assert.ok(Math.abs(measured.tabs[0].left - measured.bar.left) < 1)
  assert.ok(Math.abs(measured.tabs.at(-1).right - measured.bar.right) < 1)
  assert.equal(measured.accessory?.length, 1)
  assert.ok(measured.accessory[0].width >= 44 && measured.accessory[0].height >= 44)
  await client.screenshot({ path: resolve(output, 'feed.png') })
  console.log('PASS real WeChat tab geometry and header touch target; screenshot requires visual review')
} catch (error) {
  await client.screenshot({ path: resolve(output, 'failure.png') }).catch(() => {})
  throw error
} finally {
  clearTimeout(watchdog)
  await client.disconnect()
}
