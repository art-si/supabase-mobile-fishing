import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import test from 'node:test'

const app = new URL('../../', import.meta.url)
const { transpileModule } = createRequire(new URL('package.json', app))('typescript')
const source = name => process.env.QA_SOURCE_BASELINE === '1'
  ? execFileSync('git', ['show', 'HEAD:' + name], { cwd: fileURLToPath(app), encoding: 'utf-8' })
  : readFileSync(new URL(name, app), 'utf-8')
const navSource = source('src/utils/platform/map/map-navigation.ts')
const composeSource = source('src/pages/post/Compose.vue')
const draft = { draftId: 'fixture-draft-A', scope: 1 }
const b = { draftId: 'fixture-draft-B', scope: 1 }

function navigation() {
  const calls = []
  const uni = { navigateTo(options) { calls.push(options) }, removeStorageSync() {} }
  const linked = transpileModule(navSource.replace(/^(?:import|export type) .+\r?$/gm, '').replace(/^export /gm, ''), {
    compilerOptions: { alwaysStrict: false, target: 9, module: 99 },
  }).outputText
  const api = new Function('uni', 'createId', linked + '\nreturn { pickMap, takeKeyboardMapReturn }')
  let n = 0
  return { ...api(uni, () => 'isolated-' + ++n), calls }
}

test('only a successful keyboard map open queues a one-use draft-specific return', () => {
  const { pickMap, takeKeyboardMapReturn: take, calls } = navigation()
  assert.match(pickMap('water', draft, true), /isolated-1/)
  assert.equal(take(draft), false, 'no focus change before navigation succeeds')
  calls[0].success()
  assert.equal(take(b), false, 'a different active draft cannot consume focus')
  assert.equal(take(draft), true)
  assert.equal(take(draft), false, 'cancel/confirm or duplicate page hooks are consumed once')
  pickMap('water', draft)
  calls[1].success()
  assert.equal(take(draft), false, 'pointer and default callers do not restore keyboard focus')
})

test('superseded opens and a different account session do not restore old focus', () => {
  const { pickMap, takeKeyboardMapReturn: take, calls } = navigation()
  pickMap('water', draft, true)
  pickMap('water', b, true)
  calls[0].success()
  assert.equal(take(draft), false, 'late previous navigation success is stale')
  calls[1].success()
  assert.equal(take({ ...b, scope: 2 }), false)
  assert.equal(take(b), false, 'scope mismatch discards and never revives the previous session')
})

function composer(options = {}) {
  const code = composeSource.match(/async function restorePostLocationFocus\(\) \{[\s\S]*?\r?\n\}/)?.[0]
  assert.ok(code, 'real composer H5 restore function exists')
  const calls = []
  const pageVisible = {value:true}, available = {value:true}, mode = {value:'post'}
  const draftRef = {value:{id:'fixture-draft-A'}}, sessionScope = {value:1}, busy = {value:false}
  const body = {}, document = {
    activeElement: options.anotherFocused ? {} : body,
    body,
    getElementById() {
      if (options.missing) return null
      return { getClientRects: () => options.hidden ? [] : [{}], matches: () => Boolean(options.disabled) }
    },
  }
  const nextTick = async () => { if (options.swapOnTick) sessionScope.value++ }
  const take = () => { calls.push('take');return true }
  const reveal = async (id, conf) => { if (conf.when()) calls.push(id) }
  const run = new Function('pageVisible','available','mode','draft','sessionScope','busy','document','nextTick','takeKeyboardMapReturn','revealControl',code+';return restorePostLocationFocus')
    (pageVisible,available,mode,draftRef,sessionScope,busy,document,nextTick,take,reveal)
  return { run, calls }
}

test('target must still exist, be enabled and visible, and never steals another focus', async () => {
  const good = composer()
  await good.run()
  assert.deepEqual(good.calls, ['take', 'post-location'])
  for (const bad of ['missing','hidden','disabled','anotherFocused','swapOnTick']) {
    const item = composer({[bad]:true})
    await item.run()
    assert.ok(!item.calls.includes('post-location'), bad)
  }
})

test('restore hooks and DOM operations are H5 only; other platforms still call the existing map entry', () => {
  assert.ok(/\/\/ #ifndef H5\s+pickMap\('water', destination\)\s+\/\/ #endif/.test(composeSource))
  assert.ok(/\/\/ #ifdef H5\s+async function restorePostLocationFocus\(/.test(composeSource))
  assert.ok(/receiveLocation\(\)\s+\/\/ #ifdef H5\s+void restorePostLocationFocus\(\)/.test(composeSource))
  assert.ok(/\/\/ #ifdef H5\s+success\(\)/.test(navSource))
})
