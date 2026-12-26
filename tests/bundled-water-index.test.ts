import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { buildBundledWaterIndex } from '../scripts/bundled-water-index.ts'

const directory = join(import.meta.dirname, '../src/static/web/water-index')

test('the offline WeChat index preserves every licensed tile and every coordinate in order', async t => {
  const bundle = buildBundledWaterIndex(directory)
  Object.assign(globalThis, { __FISHING_WATER_INDEX__: bundle })
  t.after(() => { Reflect.deleteProperty(globalThis, '__FISHING_WATER_INDEX__') })
  const { readBundledWaterIndex } = await import('../src/services/bundled-water-index.ts')
  const manifest = JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8'))
  assert.deepEqual(readBundledWaterIndex('manifest.json'), manifest)

  const unique = new Set<string>()
  let bytes = 0
  for (const key of manifest.tiles) {
    const path = `${manifest.version}/${key}.json`
    const tile = JSON.parse(readFileSync(join(directory, path), 'utf8'))
    assert.deepEqual(readBundledWaterIndex(path), tile)
    for (const surface of tile) unique.add(JSON.stringify(surface))
    bytes += Buffer.byteLength(JSON.stringify(tile))
  }
  assert.equal(bundle.surfaces.length, unique.size)
  assert.ok(Buffer.byteLength(JSON.stringify(bundle)) < bytes)
  for (const path of ['missing.json', 'constructor', '__proto__', '../manifest.json']) {
    assert.equal(readBundledWaterIndex(path), undefined)
  }
})
