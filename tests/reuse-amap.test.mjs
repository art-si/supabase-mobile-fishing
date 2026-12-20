import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { parseEnv } from 'node:util'

const key = 'a'.repeat(32), code = 'b'.repeat(32)
const pair = `VITE_AMAP_KEY=${key}\nVITE_AMAP_SECURITY_JS_CODE=${code}\nUNRELATED=never-copy\n`

function fixture(t, standalone, current, driver) {
  const root = mkdtempSync(join(tmpdir(), 'fishing-reuse-amap-'))
  t.after(() => {
    assert.equal(dirname(root), resolve(tmpdir()))
    rmSync(root, { recursive: true, force: true })
  })
  const pro = join(root, 'supabase-mobile-pro')
  const fishing = join(standalone ? root : join(pro, 'modules'), 'supabase-mobile-fishing')
  const source = join(pro, 'modules', 'supabase-mobile-tms-driver', '.env.local')
  const target = join(fishing, '.env.local')
  const script = join(fishing, 'scripts', 'reuse-amap.mjs')
  mkdirSync(dirname(script), { recursive: true })
  mkdirSync(join(pro, 'scripts'), { recursive: true })
  writeFileSync(join(pro, 'scripts', 'mobile-cli.mjs'), '')
  copyFileSync(new URL('../scripts/reuse-amap.mjs', import.meta.url), script)
  writeFileSync(target, current)
  if (driver) {
    mkdirSync(dirname(source), { recursive: true })
    writeFileSync(source, driver)
  }
  const result = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8', windowsHide: true })
  if (driver) assert.equal(readFileSync(source, 'utf8'), driver)
  for (const value of [key, code, 'never-copy']) assert.ok(!(result.stdout + result.stderr).includes(value))
  return { status: result.status, text: readFileSync(target, 'utf8') }
}

for (const standalone of [false, true]) {
  test(`reuse only missing map fields in ${standalone ? 'standalone' : 'workspace'} checkout`, t => {
    const prior = 'VITE_AMAP_SERVICE_HOST=https://example.org/_AMapService\r\nOTHER=preserved\r\n'
    const result = fixture(t, standalone, prior + 'VITE_AMAP_KEY = \r\n', pair)
    assert.equal(result.status, 0)
    assert.ok(result.text.startsWith(prior))
    assert.deepEqual(parseEnv(result.text), { ...parseEnv(prior), VITE_AMAP_KEY: key, AMAP_SECURITY_JS_CODE: code })
  })
}
test('never mix an existing key with a different pair', t => {
  const prior = `VITE_AMAP_KEY=${'c'.repeat(32)}\n`
  assert.deepEqual(fixture(t, false, prior, pair), { status: 1, text: prior })
})
test('a complete local configuration needs no other checkout', t => {
  const prior = 'VITE_AMAP_KEY=own\nAMAP_SECURITY_JS_CODE=paired\nVITE_AMAP_SERVICE_HOST=/_AMapService\n'
  assert.deepEqual(fixture(t, false, prior), { status: 0, text: prior })
})
