// Actual WeChat renderer, using the existing comment and selected theme.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { readBuildFiles } from './miniapp-package.mjs'
import { existingDetailRoute, assertLocalConfig, requireLocalWechat } from './ui-contract-target.mjs'
import { openWechatComments } from './interaction-sheet-contract.mjs'

const build = resolve(process.env.MINIAPP_UI_BUILD_DIR || 'dist/ui-local/mp-weixin')
const configuration = [...readBuildFiles(build).values()].map(data => data.toString())
  .find(text => text.includes('supabaseUrl:') && text.includes('phoneAuth:'))
assertLocalConfig(configuration || '')
const require = createRequire(resolve('artifacts/miniapp-tools/package.json'))
const client = await require('miniprogram-automator').connect({ wsEndpoint: process.env.MINIAPP_ENDPOINT || 'ws://127.0.0.1:9423' })
const output = resolve(process.env.UI_OUTPUT_DIR || 'artifacts/ui-polish/native-states')
await mkdir(output, { recursive: true })
const pause = ms => new Promise(done => setTimeout(done, ms))
const results = [], exceptions = []
client.on('exception', () => exceptions.push('页面运行异常'))
const watchdog = setTimeout(() => { console.error('Native state capture timed out'); process.exit(2) }, 120000)
async function go(url) {
  await client.callWxMethod('reLaunch', { url })
  await pause(900)
  assert.equal(await client.evaluate(() => getCurrentPages().at(-1).route), url.split('?')[0].slice(1))
}
async function recordState(name) {
  await pause(350)
  results.push({ name, reached: true })
}
try {
  await go('/pages/home/index')
  await requireLocalWechat(client, configuration)
  for (const skin of ['lake', 'stone', 'ocean']) {
    for (const dark of [false, true]) {
      await client.evaluate(({ skin, dark }) => {
        const theme = getCurrentPages().at(-1).$vm.$pinia._s.get('fishing-appearance')
        theme.skin = skin; theme.dark = dark
        return true
      }, { skin, dark })
      await recordState(`feed-${skin}-${dark ? 'dark' : 'light'}`)
    }
  }
  await go(existingDetailRoute('post'))
  await openWechatComments(client)
  const geometry = await client.evaluate(async () => {
    const all = [], seen = new Set()
    const visit = vm => { if (!vm || seen.has(vm)) return; seen.add(vm); all.push(vm); for (const child of vm.$children || []) visit(child) }
    visit(getCurrentPages().at(-1).$vm)
    const theme = getCurrentPages().at(-1).$vm.$pinia._s.get('fishing-appearance')
    theme.skin = 'lake'; theme.dark = true
    const comment = all.find(vm => vm.$options?.__name === 'DiscussionComment')
    if (!comment) throw Error('当前帖子没有可测量的真实评论')
    await new Promise(done => setTimeout(done, 250))
    return new Promise(done => {
      const query = wx.createSelectorQuery().in(comment.$scope)
      for (const selector of ['.discussion-comment__identity', '.discussion-comment__text', '.discussion-comment__footer', '.discussion-comment__management', '.discussion-option--reply']) query.selectAll(selector).boundingClientRect()
      query.exec(items => done(items.map(rows => { const { left, top, right, bottom, width, height } = rows[0]; return { left, top, right, bottom, width, height } })))
    })
  })
  const [identity, message, footer, management, reply] = geometry
  assert.ok(message.top >= identity.bottom - 1 && footer.top >= message.bottom - 1)
  assert.ok(management.right <= footer.right + 1 && management.bottom <= footer.bottom + 1)
  assert.ok(reply.right <= management.left || reply.bottom <= management.top)
  await recordState('comments-dark')
  results.push({ name: 'comment-layout', geometry, passed: true })
  for (const pick of [false, true]) {
    await go(pick ? '/pages/map/index?pick=1&requestId=ui-polish' : '/pages/map/index')
    const bounds = await client.evaluate(() => {
      const find = vm => vm?.$options?.__name === 'MiniWaterMap' ? vm : vm?.$children?.map(find).find(Boolean)
      const map = find(getCurrentPages().at(-1).$vm)
      return new Promise(done => {
        const query = wx.createSelectorQuery().in(map.$scope)
        query.select('.mini-water-map__canvas').boundingClientRect()
        query.select('.mini-water-map__controls').boundingClientRect()
        query.exec(([canvas, controls]) => done({ canvas, controls }))
      })
    })
    assert.ok(bounds.canvas?.height > 0 && bounds.controls?.height > 0)
    await recordState(pick ? 'map-pick' : 'map-browse')
  }
  assert.deepEqual(exceptions, [])
} finally {
  await client.evaluate(() => {
    const theme = getCurrentPages().at(-1)?.$vm?.$pinia?._s.get('fishing-appearance')
    if (theme) { theme.skin = 'lake'; theme.refreshSystem() }
    return true
  }).catch(() => {})
  clearTimeout(watchdog)
  await writeFile(resolve(output, 'manifest.json'), JSON.stringify({ scope: 'existing backend records rendered in WeChat DevTools', results, exceptions }, null, 2))
  await client.disconnect()
}
