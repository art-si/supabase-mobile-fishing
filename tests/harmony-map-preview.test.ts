import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { project } from '../src/_mobile-core/map-tiles'
import { previewCamera, previewGeometry, previewHeight } from '../src/utils/map/zones/native-zone-preview'
import type { Zone } from '../src/utils/map/zones/zones'
import { platformSfc } from './platform-sfc'

const point: Zone = {
  id: 'one', crs: 'GCJ-02', longitude: 114.1, latitude: 30.5, radius_m: 500,
  title: '范围预览', description: '', location_label: '', source: 'community',
  observed_on: '', expires_on: '', source_url: '', status: 'pending', revision: 1, created_at: ''
}
const source = (name: string) => readFileSync(new URL('../src/pages/map/' + name + '.vue', import.meta.url), 'utf8')
const harmony = { APP:true, APP_HARMONY:true, VUE3_VAPOR:true }
const android = { APP:true, APP_ANDROID:true, VUE3_VAPOR:true }

test('Android and Harmony mount an interactive mark preview only after expansion and privacy consent', () => {
  const marks = source('Marks')
  const preview = source('modules/NativeZoneMapPreview')
  for (const platform of [android, harmony]) {
    const page = platformSfc(marks, platform)
    assert.match(page, /<NativeZoneMapPreview v-if="expanded === zone.id"/)
    assert.doesNotMatch(page, /StaticMapPreview/)
    const native = platformSfc(preview, platform)
    assert.match(native, /v-else-if="!entryPrivacyReady"[\s\S]*<NativeWaterMap v-if="camera"/)
    assert.match(native, /<MobileGlassButtonGroup [^>]*native-button-keys/)
    assert.doesNotMatch(native, /captureEntryLocation|MiniWaterMap|radiusM|automatic/)
  }
  assert.match(platformSfc(preview, harmony), /isX64HarmonyEmulator\(\)[\s\S]*<StaticMapPreview/)
  assert.doesNotMatch(platformSfc(preview, android), /isX64HarmonyEmulator|mobile-pro-harmony|StaticMapPreview|unsupported/)
  assert.doesNotMatch(platformSfc(source('modules/NativeWaterMap'), android), /isX64HarmonyEmulator|mobile-pro-harmony/)
  assert.match(platformSfc(marks, { H5:true }), /<ZoneMapPreview /)
  for (const platform of [{ MP_WEIXIN:true }, { APP:true, APP_IOS:true, VUE3_VAPOR:true }]) {
    const result = platformSfc(marks, platform)
    assert.match(result, /<StaticMapPreview/)
    assert.doesNotMatch(result, /NativeZoneMapPreview/)
  }
})

test('released and invalid marks cannot start a map and a legacy radius never creates a boundary', () => {
  assert.equal(previewGeometry({ ...point, longitude:NaN }), undefined)
  assert.equal(previewGeometry({ ...point, feedback:{ released:true } as Zone['feedback'] }), undefined)
  assert.equal(previewGeometry({ ...point, boundary:{ type:'Polygon', coordinates:[] } }), undefined)
  const geometry = previewGeometry(point)!
  assert.equal(geometry.bounds, undefined)
  assert.deepEqual(previewCamera(geometry, 260), { longitude:114.1, latitude:30.5, zoom:17 })
})

test('the native preview fits every polygon with the H5 32px margin and caps fit zoom at 17', () => {
  const geometry = previewGeometry({ ...point, boundary: { type:'MultiPolygon', coordinates:[
    [[[114,30.4], [114.1,30.5], [114.1,30.4], [114,30.4]]],
    [[[114.2,30.6], [114.3,30.7], [114.3,30.6], [114.2,30.6]]]
  ] } })!
  assert.equal(previewCamera(geometry, 0), undefined)
  for (const width of [180, 260, 390]) {
    const { zoom, longitude, latitude } = previewCamera(geometry, width)!
    assert.ok(zoom <= 17)
    const center = project(longitude, latitude, zoom)
    for (const corner of [project(114,30.4,zoom), project(114.3,30.7,zoom)]) {
      assert.ok(Math.abs(corner.x - center.x) <= width / 2 - 32)
      assert.ok(Math.abs(corner.y - center.y) <= previewHeight / 2 - 32)
    }
  }
})
