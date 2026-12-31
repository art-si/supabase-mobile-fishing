// Validate complete emulator evidence from the Vapor QA build. This reader never
// discovers devices, installs a package or establishes a WebView connection.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
const path = process.argv[2]
assert.ok(path, '请传入 Android Vapor 模拟器的 report.json。')
const report = read(path)
const digest = /^[a-f0-9]{64}$/i
const { device, plan, results } = report
assert.equal(report.platform, 'android-vapor-avd')
assert.ok(device?.emulator && /^emulator-\d+$/.test(device.serial))
assert.equal(device.transport, 'Android Emulator')
assert.equal(device.pkg, 'com.diaoyouji.fishing.parity.walkqa')
assert.ok(digest.test(device.sha256) && digest.test(report.recipeHash))
assert.ok(report.finished && !report.issues?.length, '未完成的验收批次')
assert.ok(Array.isArray(plan) && Array.isArray(results) && plan.length > 0)
const pages = read(resolve(import.meta.dirname, '../src/pages.json'))
const expected = new Set(pages.pages.map(page => page.path))
for (const module of pages.subPackages ?? pages.subpackages ?? []) {
  for (const page of module.pages) expected.add(module.root + '/' + page.path)
}
assert.equal(report.registered, expected.size)
const rows = new Map(results.map(row => [row.id, row]))
assert.equal(rows.size, results.length)
assert.equal(new Set(plan.map(row => row.id)).size, plan.length)
let keyboard = false
for (const entry of plan) {
  const item = rows.get(entry.id)
  assert.ok(item?.captured && !item.errors?.length, '缺少有效终图 ' + entry.id)
  assert.equal(item.requested, entry.requested)
  assert.equal(item.fixture, entry.fixture)
  assert.equal(item.action, entry.action)
  assert.equal(!!item.dark, !!entry.dark)
  assert.equal(item.file, entry.id + '.png')
  assert.equal(item.sha256, device.sha256)
  assert.equal(item.session, device.session)
  assert.equal(item.recipeHash, report.recipeHash)
  assert.ok(item.vapor && item.vapor.offset != null, '缺少原生控件位置 ' + entry.id)
  const files = [item.file, ...(item.taps || []).flatMap(tap => [tap.before, tap.after]),
    ...(item.scroll?.samples || []).map(step => step.file)]
  for (const name of files) {
    assert.match(name, /^(?:traces\/)?[\w-]+\.png$/)
    const file = resolve(dirname(path), name)
    const frame = read(file.replace(/\.png$/, '.json'))
    assert.equal(frame.file, name)
    assert.equal(frame.session, device.session)
    assert.equal(frame.sha256, device.sha256)
    assert.equal(frame.recipeHash, report.recipeHash)
    const sha = createHash('sha256').update(readFileSync(file)).digest('hex')
    assert.equal(frame.pngSHA256, sha)
    if (name === item.file) assert.equal(sha, item.pngSHA256)
    if (frame.imeShown) keyboard = true
  }
  if (entry.group === 'pages') {
    const route = entry.route.split('?')[0].replace(/^\//, '')
    if (item.state?.route?.replace(/^\//, '') === route) expected.delete(route)
  }
}
assert.deepEqual([...expected], [], '缺少真实到达的注册页')
assert.ok(keyboard, '需要包含真实软键盘的模拟器截图记录')
console.log(JSON.stringify({ renderer: 'Vapor', emulator: device.serial, routes: report.registered,
  cases: plan.length, keyboard, visualAcceptance: 'requires-review' }))
