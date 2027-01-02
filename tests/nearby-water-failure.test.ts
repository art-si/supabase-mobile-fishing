import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { platformSfc } from './platform-sfc'
import * as geometry from '../src/utils/reports/water-geometry'

function resolver(indexed: unknown, shoreline: (point: geometry.MapPoint) => Promise<unknown> =
  async () => { throw new Error('upstream unavailable') }, platform = 'MP_WEIXIN') {
  const script = readFileSync(new URL('../src/api/map/nearby-water.ts', import.meta.url), 'utf8')
  const source = platformSfc('<script lang="ts">' + script + '</script>', {
    [platform]: true, APP: platform === 'APP_ANDROID', VUE3_VAPOR: platform === 'APP_ANDROID'
  }).slice('<script lang="ts">'.length, -'</script>'.length)
  const exports: any = {}
  const modules: Record<string, unknown> = {
    '@/utils/reports/water-geometry': geometry,
    './water-index': { lookupMappedWater: async () => indexed },
    './amap': { lookupMapShoreline: shoreline }
  }
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: (id: string) => { assert.ok(id in modules, id); return modules[id] } })
  return exports.resolveNearbyWater
}
test('water resolution preserves actionable quota and network errors instead of disguising them as an unknown failure', async () => {
  for (const code of ['MAP_QUOTA_EXCEEDED', 'NETWORK_ERROR', 'SESSION_CHANGED']) {
    const failure = Object.assign(new Error('safe service message'), { code, status: 429 })
    await assert.rejects(resolver(undefined)([114,30], 2000, async () => { throw failure }), error => error === failure)
  }
})
test('a verified named water survives an unavailable live provider', async () => {
  const water = { surface: { name: 'Known lake' }, point: [114,30], distance: 100, polygon: [[[114,30],[114.1,30],[114,30.1],[114,30]]] }
  const result = await resolver(water)([114,30], 2000, async () => { throw new Error('names unavailable') })
  assert.equal(result.name, 'Known lake')
  assert.equal(result.source, 'index')
})

for (const platform of ['APP_ANDROID', 'MP_WEIXIN']) {
  test(platform + ' keeps a dropped point on verified water instead of snapping to the POI', async () => {
    const origin: geometry.MapPoint = [114.25, 30.51]
    const wgs = geometry.waterQueryPoint(origin)
    const calls: geometry.MapPoint[] = []
    const resolve = resolver(undefined, async point => {
      calls.push(point)
      return { point, distance: 0, name: 'Lake', polygon: [[point]] }
    }, platform)
    await resolve(origin, 200)
    assert.equal(calls.length, 0, 'preview remains local')
    const hit = await resolve(origin, 200, async () => [])
    assert.deepEqual(calls, [wgs])
    assert.equal(hit.source, 'live')
    assert.equal(hit.point, origin)
    assert.ok(geometry.waterDistance(origin, hit.polygon[0][0]) < 0.1)
  })
  test(platform + ' rejects shoreline outside the tap radius even within server search range', async () => {
    const resolve = resolver(undefined, async () => ({ point: [114, 30], distance: 950, name: 'Far' }), platform)
    assert.equal(await resolve([114.01, 30], 150, async () => []), undefined)
  })
}
