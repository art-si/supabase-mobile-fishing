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
      const [bar, tabs, icons, layers, accessory] = await Promise.all([
        read('MobileBottomNav', '.bottom-nav__bar'),
        read('MobileBottomNav', '.bottom-nav__item'),
        read('MobileBottomNav', '.bottom-nav__icon-box'),
        read('MobileBottomNav', '.bottom-nav__layer'),
        read('MobileTopBar', '.top-bar__icon')
      ])
      return { bar: bar?.[0], tabs, icons, layers, accessory, width: wx.getWindowInfo().windowWidth }
    })
    if (measured.tabs?.length && measured.layers?.length === 2 && measured.accessory?.length) break
  } while (Date.now() < deadline)
  await writeFile(resolve(output, 'geometry.json'), JSON.stringify({
    checkedAt: new Date().toISOString(), environment: 'WeChat DevTools simulator', measured
  }, null, 2) + '\n')
  assert.equal(measured.tabs?.length, 4, 'All four primary destinations are rendered')
  assert.equal(measured.icons?.length, 4)
  assert.equal(measured.layers?.length, 2, 'Both fish image layers should be rendered')
  assert.ok(Math.abs(measured.bar.width - Math.min(480, measured.width - 24)) < 1)
  assert.ok(Math.abs(measured.bar.left + measured.bar.right - measured.width) < 2)
  const inset = measured.tabs[0].left - measured.bar.left
  assert.ok(inset >= 3 && inset <= 6, 'Rounded rail keeps a small inner inset')
  assert.ok(Math.abs(measured.bar.right - measured.tabs.at(-1).right - inset) < 1)
  for (const [index, tab] of measured.tabs.entries()) {
    assert.ok(Math.abs(tab.width - (measured.bar.width - 2 * inset) / 4) < 1, 'Tabs divide the inner bar equally')
    assert.ok(tab.height >= 44, 'Each destination keeps a full touch target')
    const icon = measured.icons[index]
    assert.ok(Math.abs(icon.left + icon.right - tab.left - tab.right) < 2)
  }
  const fish = measured.icons[0]
  for (const layer of measured.layers) {
    assert.ok(Math.abs(layer.width - 24) < 1 && Math.abs(layer.height - 24) < 1)
    assert.ok(Math.abs(layer.left + layer.right - fish.left - fish.right) < 2)
    assert.ok(Math.abs(layer.top + layer.bottom - fish.top - fish.bottom) < 2)
  }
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
