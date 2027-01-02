import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import { boundaryAnchor, boundaryPaths } from '../src/utils/map/zones/zone-geometry'
import { containsWaterPoint, waterTapRadiusM, waterDistance } from '../src/utils/reports/water-geometry'
import * as projection from '../src/utils/map/map-screen-point'
import { platformSfc } from './platform-sfc'

const component = readFileSync(new URL('../src/pages/map/modules/NativeWaterMap.vue', import.meta.url), 'utf8')
const nativeTargets = ['android', 'harmony'] as const
const region = (lng = 114, lat = 30) => ({ southwest: { longitude: lng - .02, latitude: lat - .01 }, northeast: { longitude: lng + .02, latitude: lat + .01 } })
const detail = (lng = 114, lat = 30, scale = 15) => ({ centerLocation: { longitude: lng, latitude: lat }, scale, region: region(lng, lat) })
function adapter(options: { platform?: 'android' | 'harmony'; defer?: boolean; invalid?: boolean; clearOnInteract?: boolean; projection?: boolean; harmonySimulator?: boolean; overview?: boolean; nativeProjection?: boolean; pendingDrop?: boolean } = {}) {
  const props: any = vue.reactive({ center: { longitude: options.invalid ? NaN : 114, latitude: 30 }, zoom: 15,
    size: { width: 390, height: 693 }, active: true, selected: { longitude: 114, latitude: 30, name: 'Selected water', kind: 'water' },
    water: undefined, zones: [], operationPending: false })
  if (options.overview) Object.assign(props, { overview: true, cameraRequest: 0, selected: null, zoom: 4 })
  const auth = vue.reactive({ context: 1 }), appearance = vue.reactive({ palette: { danger: '#B42331' } })
  const fits: number[][] = []
  const exports: any = {}, events: any[] = [], calls: any[] = [], contexts: any[] = [], timers = new Map<number, () => void>(), stops: (() => void)[] = []
  let mounted: (() => void) | undefined, unmounted: (() => void) | undefined, timer = 0
  const native = { center: { longitude: 114, latitude: 30 }, scale: { scale: 15 }, region: region() }
  const map = {
    getCenterLocation: (callbacks: any) => query('center', callbacks),
    getScale: (callbacks: any) => query('scale', callbacks),
    getRegion: (callbacks: any) => query('region', callbacks),
    ...(options.projection ? {
      toScreenLocation: (callbacks: any) => callbacks.success({ x: 195, y: 300 }),
      fromScreenLocation: (callbacks: any) => {
        calls.push({ method: 'unproject', x: callbacks.x, y: callbacks.y })
        callbacks.success({ longitude: 114.192213, latitude: 30.505830 })
      }
    } : {})
  }
  function query(method: keyof typeof native, callbacks: any) {
    calls.push({ method, ...callbacks })
    if (!options.defer) void Promise.resolve().then(() => callbacks.success(native[method]))
  }
  const target: Record<string, boolean> = options.platform
    ? { APP: true, APP_ANDROID: options.platform === 'android', APP_HARMONY: options.platform === 'harmony', VUE3_VAPOR: true }
    : { MP_WEIXIN: true, VUE3: true }
  const source = platformSfc(component, target).match(/<script setup lang="ts">([\s\S]*?)<\/script>/)![1]!
    + (options.platform ? '\nnativeMap.value = { getMapContext: () => mockMap, fitViewportZoom, ...projectionMock };' : '')
    + '\nexports.api={onRegionChange,onUpdated,onTap,onZoneTap,onError,readViewport,startPinDrag,movePin,endPinDrag,state:()=>({pinPosition:pinPosition.value,pinDragging:pinDragging.value,camera:observedCamera,commandCamera:camera.value,ready:ready.value,error:error.value,busy:busy.value,mapId,mapKey:mapKey.value,markers:markers.value,overlays:overlays.value,generation,readRevision,userGesture,publishingRead,pendingReads:pendingReads.size})};'
  const modules: Record<string, any> = {
    vue: { ...vue, getCurrentInstance: () => ({ uid: 37, proxy: { nativeScope: true } }),
      onMounted: (callback: () => void) => { mounted = callback }, onUnmounted: (callback: () => void) => { unmounted = callback },
      watch: (...args: any[]) => { const stop = (vue.watch as any)(...args); stops.push(stop); return stop } },
    '@/stores/auth': { useAuthStore: () => auth }, '@/stores/appearance': { useAppearanceStore: () => appearance },
    '@/utils/platform/map/map-trace': { traceMap() {} },
    '@mobile-core/native-map': { nativeOverviewZoom: (width: number, zoom: number, west: number, east: number) => {
      assert.deepEqual([width, zoom, west, east], [390, 4, 90, 138])
      return 4.5
    } },
    '@/uni_modules/mobile-pro-harmony': { isX64HarmonyEmulator: () => !!options.harmonySimulator },
    '@/utils/shared/rules': { validCoordinates: (lng: number, lat: number) => Number.isFinite(lng) && Number.isFinite(lat) && lng >= -180 && lng <= 180 && lat > -85 && lat < 85 },
    '@/assets/brand/no-fishing-pin.png': { __esModule: true, default: '/assets/test-no-fishing.png' },
    '@/utils/map/zones/zone-geometry': { boundaryAnchor, boundaryPaths }, '@/utils/reports/water-geometry': { containsWaterPoint, waterTapRadiusM, waterDistance },
    '@/utils/map/map-screen-point':projection
  }
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    fitViewportZoom: () => fits.push([props.center.longitude, props.center.latitude, props.zoom]),
    projectionMock: options.nativeProjection ? {
      viewportSettled: () => calls.push({ method:'viewportSettled' }),
      restoreCenter: () => {
        calls.push({ method:'restoreCenter', ...props.center })
        native.center = { ...props.center }
        return true
      },
      getVisibleRegion: async () => region(113, 31),
      toScreenLocation: async () => ({x:180, y:253}),
      fromScreenLocation: async (point: any) => {
        calls.push({ method:'nativeUnproject', ...point })
        if (options.pendingDrop) return new Promise(() => {})
        return {longitude:114.12, latitude:30.26}
      }
    } : {},
    exports, mockMap: map, require: (id: string) => { assert.ok(id in modules, id); return modules[id] }, defineOptions() {}, defineProps: () => props,
    defineExpose: (exposed: { retry: () => void }) => { exports.exposed = exposed },
    defineEmits: () => (name: string, value: any) => {
      events.push({ name, value })
      if (name === 'interact' && options.clearOnInteract) props.selected = null
    },
    uni: { createMapContext: (id: string, scope: any) => { contexts.push({ id, scope }); return map } },
    setTimeout: (callback: () => void) => { timers.set(++timer, callback); return timer }, clearTimeout: (id: number) => timers.delete(id)
  })
  const drain = async () => { for (let index = 0; index < 14; index++) await Promise.resolve(); await vue.nextTick() }
  const api = { ...exports.api, ...exports.exposed }
  return { api, props, auth, appearance, events, calls, contexts, native, fits, drain,
    expireReads: () => { for (const fire of [...timers.values()]) fire() },
    mount: async () => { mounted?.(); await drain() },
    respond: async (start = 0, value = detail()) => {
      for (const call of calls.slice(start)) call.success(call.method === 'center' ? value.centerLocation : call.method === 'scale' ? { scale: value.scale } : value.region)
      await drain()
    },
    dispose: async () => { unmounted?.(); stops.forEach(stop => stop()); await drain() }
  }
}
const eventsOf = (state: ReturnType<typeof adapter>, name: string) => state.events.filter(event => event.name === name)
function countryView() {
  const view = detail(114, 30, 4)
  view.region.southwest.longitude = 90
  view.region.northeast.longitude = 138
  return view
}
for (const platform of nativeTargets) test(`${platform} only fits the Harmony country overview once after rendering`, async () => {
  const state = adapter({ platform, overview: true, defer: true })
  try {
    await state.mount()
    await state.respond(0, countryView())
    assert.equal(state.api.state().commandCamera.zoom, 4)
    const start = state.calls.length
    state.api.onUpdated()
    await state.respond(start, countryView())
    const command = state.api.state().commandCamera
    assert.equal(command.zoom, platform === 'harmony' ? 4.5 : 4)
    assert.equal(state.api.state().camera.zoom, 4)
    const update = state.calls.length
    state.api.onRegionChange({ type: 'end', causedBy: 'update', detail: countryView() })
    await state.respond(update, countryView())
    assert.equal(state.api.state().commandCamera, command)
    assert.equal(state.api.state().mapKey, 0)
    assert.equal(eventsOf(state, 'interact').length, 0)
    assert.equal(eventsOf(state, 'pan').length, 0)
  } finally { await state.dispose() }
})
test('a late Harmony overview reading preserves user actions and existing targets', async () => {
  for (const change of [{ overview: false }, { previewLabel: '范围' }, { threeDimensional: true },
    { operationPending: true }, { selected: { longitude: 114, latitude: 30 } }, { cameraRequest: 1 }]) {
    const state = adapter({ platform: 'harmony', overview: true, defer: true })
    try {
      await state.mount()
      state.api.onUpdated()
      Object.assign(state.props, change)
      await state.drain()
      await state.respond(0, countryView())
      assert.equal(state.api.state().commandCamera.zoom, 4)
    } finally { await state.dispose() }
  }
})

test('an unsupported Harmony emulator exposes search recovery without retrying the unavailable map', async () => {
  const state = adapter({ platform: 'harmony', harmonySimulator: true })
  try {
    const before = state.api.state()
    assert.match(before.error, /模拟器.*搜索水域/)
    assert.equal(before.busy, false)
    assert.equal(state.api.canRetry, false)
    assert.equal(eventsOf(state, 'failure').at(-1).value, before.error)
    await state.mount()
    state.api.retry()
    await state.drain()
    assert.equal(state.api.state().error, before.error)
    assert.equal(state.api.state().mapKey, before.mapKey)
    assert.equal(state.calls.length, 0)
  } finally { await state.dispose() }
})

test('Android uses the same SDK projection for a tilted marker and its drop, even with bounds', async () => {
  const state = adapter({ platform:'android', nativeProjection:true })
  try {
    state.props.threeDimensional = true
    await state.mount()
    const start = state.api.state().pinPosition
    assert.deepEqual({ ...start }, { x:156, y:205 })
    assert.equal(state.api.state().markers.length, 0)
    state.api.startPinDrag()
    state.api.movePin({ detail: { x:177, y:233, source:'touch' } })
    await state.api.endPinDrag()
    await state.drain()
    assert.deepEqual(state.calls.filter(c => c.method === 'nativeUnproject'), [{ method:'nativeUnproject', x:201, y:281 }])
    const point = eventsOf(state, 'pinDrop')[0].value
    assert.deepEqual([point.longitude, point.latitude], [114.12,30.26])
  } finally { await state.dispose() }
})

test('a missing Android projection reply releases the pin without changing its location', async () => {
  const state = adapter({ platform:'android', nativeProjection:true, pendingDrop:true })
  try {
    state.props.threeDimensional = true
    await state.mount()
    state.api.startPinDrag()
    state.api.movePin({ detail: { x:176, y:231, source:'touch' } })
    const done = state.api.endPinDrag()
    await state.drain()
    state.expireReads()
    await done
    await state.drain()
    assert.equal(state.api.state().pinDragging, false)
    assert.equal(eventsOf(state, 'pinDrop').length, 0)
    assert.equal(eventsOf(state, 'pinError').length, 1)
    assert.deepEqual({ ...state.api.state().pinPosition }, { x:156, y:205 })
  } finally { await state.dispose() }
})

test('unavailable tilted projection never guesses a position from the flat map bounds', async () => {
  const state = adapter({ platform:'android' })
  try {
    state.props.threeDimensional = true
    await state.mount()
    assert.equal(state.api.state().pinPosition, undefined)
    state.api.startPinDrag()
    assert.equal(state.api.state().pinDragging, false)
    assert.equal(eventsOf(state,'pinDrop').length, 0)
  } finally { await state.dispose() }
})

for (const platform of nativeTargets) test(`${platform} never makes a device marker, temporary pin or ordinary place draggable`, async () => {
  const state = adapter({ platform, projection: true })
  try {
    state.props.staticPin = true
    await state.mount()
    for (const kind of ['water', undefined]) {
      state.props.selected.kind = kind
      state.props.staticPin = kind === 'water'
      await state.drain()
      state.api.startPinDrag()
      assert.equal(state.api.state().pinDragging, false)
      assert.equal(state.api.state().markers[0].id, 1)
    }
    state.props.selected.kind = 'water'
    await state.drain()
    state.api.startPinDrag()
    assert.equal(state.api.state().pinDragging, true)
  } finally { await state.dispose() }
})

for (const platform of nativeTargets) test(`${platform} routes overlap to the front fence, skips holes and ignores taps on read-only previews`, async () => {
  const state = adapter({ platform })
  try {
    await state.mount()
    const outer = [[113,29], [115,29], [115,31], [113,31], [113,29]]
    const island = [[113.8,29.8], [114.2,29.8], [114.2,30.2], [113.8,30.2], [113.8,29.8]]
    const boundary = { type:'Polygon', coordinates:[outer, island] }
    state.props.zones = [{ id:'rear', boundary }, { id:'front', boundary }, { id:'released', boundary, feedback:{ released:true } }]
    state.props.selectedZone = 'front'
    const tap = (longitude: number) => state.api.onTap({ detail:{ longitude, latitude:30 } })
    await tap(114.5)
    assert.deepEqual(eventsOf(state,'zone').map(e => e.value), ['front'])
    assert.equal(eventsOf(state,'point').length, 0)
    const highlighted = state.api.state().overlays.polygons[1]
    assert.equal(state.api.state().overlays.polygons.length, 2)
    assert.equal(highlighted.strokeWidth, 4)
    assert.equal(highlighted.fillColor, '#00000000')
    await tap(114)
    assert.equal(eventsOf(state,'point').length, 1)
    state.props.previewLabel = '禁钓水域边界地图'
    await tap(114.5)
    await tap(114)
    assert.equal(eventsOf(state,'point').length, 1)
    assert.equal(eventsOf(state,'zone').length, 1)
  } finally { await state.dispose() }
})

test('Android fits each requested projection once and never rewinds pinch or tilt', async () => {
  const state = adapter({ platform: 'android' })
  try {
    await state.mount()
    assert.deepEqual(state.fits, [])
    state.api.onUpdated()
    await state.drain()
    assert.deepEqual(state.fits, [[114, 30, 15]])
    await state.api.readViewport(false)
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' })
    state.native.scale = { scale: 15.4 }
    state.api.onRegionChange({ type: 'end', causedBy: 'scale' })
    await state.drain()
    state.props.size.height += 50
    await state.drain()
    assert.equal(state.fits.length, 1)
    state.props.center = { longitude: 115, latitude: 31 }
    await state.drain()
    await state.api.readViewport(false)
    assert.equal(state.fits.length, 1, 'stale viewport while centering')
    state.native.center = state.props.center
    state.native.scale = { scale: 15 }
    state.native.region = region(115, 31)
    await state.api.readViewport(false)
    assert.equal(state.fits.length, 2)
    state.props.threeDimensional = true
    state.props.cameraRequest = 3
    await state.drain()
    await state.api.readViewport(false)
    assert.equal(state.fits.length, 2)
  } finally { await state.dispose() }
})

test('Android reselects a fitted, tilted target without replacing the map or losing its draggable pin', async () => {
  const state = adapter({ platform:'android', nativeProjection:true })
  try {
    state.props.threeDimensional = true
    await state.mount()
    state.api.onUpdated()
    await state.drain()
    assert.deepEqual(state.fits, [[114, 30, 15]])
    state.native.scale = { scale: 15.086 }
    await state.api.readViewport(false, detail(115, 32))
    const bounds = eventsOf(state, 'bounds').at(-1).value
    assert.deepEqual({ ...bounds }, { west:112.98, east:113.02, south:30.99, north:31.01 })
    state.props.cameraRequest = 1
    await state.drain()
    assert.equal(state.api.state().mapKey, 0)
    assert.equal(state.fits.length, 1)
    assert.deepEqual({ ...state.api.state().pinPosition }, { x:156, y:205 })
    state.api.onRegionChange({ type: 'begin', causedBy:'gesture' })
    state.native.center = { longitude:115, latitude:30 }
    state.api.onRegionChange({ type: 'end', causedBy:'drag' })
    await state.drain()
    state.props.cameraRequest = 2
    await state.drain()
    assert.equal(state.api.state().mapKey, 0, 'repeat after a pan reuses the fitted surface')
    assert.deepEqual(state.calls.filter(call => call.method === 'restoreCenter'), [
      { method:'restoreCenter', longitude:114, latitude:30 }
    ])
    assert.equal(state.native.scale.scale, 15.086)
    assert.deepEqual({ ...state.api.state().pinPosition }, { x:156, y:205 })
  } finally { await state.dispose() }
})

test('Android verifies the center after an interrupted programmatic pan before releasing a pending tilt', async () => {
  const state = adapter({ platform:'android', nativeProjection:true })
  try {
    await state.mount()
    state.api.onUpdated()
    await state.drain()
    state.calls.length = 0
    state.native.center = { longitude:114.0088, latitude:30 }
    state.native.scale = { scale:15.086 }
    await state.api.readViewport(false)
    const settled = () => state.calls.filter(call => call.method === 'viewportSettled')
    assert.equal(settled().length, 0, 'the interrupted pan is still off target')
    state.props.cameraRequest = 1
    await state.drain()
    assert.deepEqual(state.calls.filter(call => call.method === 'restoreCenter'), [
      { method:'restoreCenter', longitude:114, latitude:30 }
    ])
    assert.equal(state.api.state().mapKey, 0)
    assert.ok(settled().length >= 1)
    state.native.center = { longitude:113.999999, latitude:30.000001 }
    await state.api.readViewport(false)
    state.props.cameraRequest = 2
    await state.drain()
    assert.equal(state.calls.filter(call => call.method === 'restoreCenter').length, 1, 'subpixel differences must not restart a move')
  } finally { await state.dispose() }
})

test('Android awaits the rendered map and keeps its native surface when the requested camera changes', async () => {
  const state = adapter({ platform: 'android', harmonySimulator: true })
  try {
    await state.mount()
    assert.equal(state.api.state().ready, false)
    assert.equal(state.api.state().error, '')
    state.api.onUpdated()
    await state.drain()
    assert.equal(state.api.state().ready, true)
    state.props.center = { longitude: 115, latitude: 31 }
    state.props.zoom = 16
    await state.drain()
    assert.equal(state.api.state().mapKey, 0)
    assert.equal(state.api.state().commandCamera.longitude, 115)
    assert.equal(eventsOf(state, 'interact').length, 0)
  } finally { await state.dispose() }
})

test('pin drag converts its tip once on release without moving or rounding the native camera', async () => {
  const state = adapter({ projection: true })
  try {
    await state.mount()
    const projected=projection.mapScreenPoint(state.props.selected,state.native.region,state.props.size)!
    assert.equal(state.api.state().pinPosition.x,projected.x-24)
    const camera = { ...state.api.state().commandCamera }
    state.api.startPinDrag()
    for (let x = 172; x <= 201; x++) state.api.movePin({ detail: { x, y: 282, source: 'touch' } })
    assert.equal(state.calls.filter(call => call.method === 'unproject').length, 0)
    await state.api.endPinDrag(); await state.drain()
    const conversion = state.calls.filter(call => call.method === 'unproject')
    assert.equal(conversion.length, 0)
    const dropped=eventsOf(state,'pinDrop')[0].value
    const screen=projection.mapScreenPoint(dropped,state.native.region,state.props.size)!
    assert.ok(Math.abs(screen.x-225)<1e-6);assert.ok(Math.abs(screen.y-330)<1e-6)
    assert.deepEqual({ ...state.api.state().commandCamera }, camera)
    assert.equal(eventsOf(state, 'interact').length, 0)
    assert.equal(state.api.state().pinDragging, false)
  } finally { await state.dispose() }
})
test('cancelled pin gesture and simple pin tap keep the previous selection', async () => {
  const state = adapter({ projection: true })
  try {
    await state.mount(); state.api.startPinDrag(); await state.api.endPinDrag(); await state.drain()
    state.api.startPinDrag(); state.api.movePin({ detail: { x: 240, y: 300, source: 'touch' } })
    await state.api.endPinDrag(true); await state.drain()
    assert.equal(eventsOf(state, 'pinDrop').length, 0)
    assert.equal(state.calls.filter(call => call.method === 'unproject').length, 0)
    assert.equal(state.props.selected.longitude, 114)
    assert.equal(state.api.state().pinDragging, false)
  } finally { await state.dispose() }
})
async function initialized(options: Parameters<typeof adapter>[0] = {}) {
  const state = adapter(options); await state.mount()
  if (options.defer) await state.respond()
  return state
}

test('native context readiness uses the actual map API without requesting device location or static rasters', async () => {
  const state = adapter({ defer: true })
  try {
    assert.equal(state.api.state().busy, true)
    await state.mount(); assert.equal(state.calls.length, 3)
    assert.equal(state.contexts[0].id, 'native-water-map-37')
    assert.equal(state.contexts[0].scope.nativeScope, true)
    await state.respond()
    assert.equal(state.api.state().ready, true); assert.equal(state.api.state().busy, false)
    assert.equal(eventsOf(state, 'bounds').length, 1)
    assert.equal(eventsOf(state, 'pan').length, 0)
    assert.match(component, /:show-location="false"/)
    assert.ok(!/getLocation|getFuzzyLocation|moveToLocation|staticmap|<canvas|\.wxs/.test(component))
    assert.match(component, /:enable-scroll="active && !pinDragging"/); assert.match(component, /:enable-zoom="active && !pinDragging"/)
  } finally { await state.dispose() }
})

test('programmatic camera update preserves selection and never emits user interaction or camera feedback', async () => {
  const state = await initialized()
  try {
    const selected = state.props.selected
    state.events.length = 0; state.props.center = { longitude: 115, latitude: 31 }; state.props.zoom = 16
    await state.drain()
    state.native.center = { longitude: 115, latitude: 31 }; state.native.scale = { scale: 16 }
    state.api.onRegionChange({ type: 'begin', causedBy: 'update' })
    state.api.onRegionChange({ type: 'end', causedBy: 'update', detail: detail(115, 31, 16) }); await state.drain()
    assert.equal(state.props.selected, selected)
    assert.equal(eventsOf(state, 'interact').length, 0); assert.equal(eventsOf(state, 'pan').length, 0); assert.equal(eventsOf(state, 'zoom').length, 0)
    assert.equal(state.api.state().camera.longitude, 115); assert.equal(state.api.state().camera.zoom, 16)
    assert.equal(eventsOf(state, 'bounds').at(-1).value.west, 114.98)
  } finally { await state.dispose() }
})

test('one native user drag clears selection once and publishes camera only at end, without a reactive update loop', async () => {
  const state = await initialized({ clearOnInteract: true })
  try {
    state.events.length = 0; state.props.operationPending = true
    state.api.onRegionChange({ detail: { type: 'begin', causedBy: 'gesture' } })
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' })
    assert.equal(eventsOf(state, 'interact').length, 0); assert.equal(eventsOf(state, 'gesture').at(-1).value, true)
    assert.equal(state.api.state().camera.longitude, 114); assert.equal(eventsOf(state, 'pan').length, 0)
    state.native.center = { longitude: 115, latitude: 31 }; state.native.scale = { scale: 15.5 }
    state.api.onRegionChange({ detail: { type: 'end', causedBy: 'drag', ...detail(115, 31, 15.5) } }); await state.drain()
    assert.equal(eventsOf(state, 'pan').length, 1); assert.equal(eventsOf(state, 'zoom').length, 1); assert.equal(eventsOf(state, 'interact').length, 1); assert.equal(state.props.selected, null); assert.equal(state.api.state().commandCamera.zoom, 15)
    assert.equal(state.api.state().camera.longitude, 115); assert.equal(state.api.state().camera.zoom, 15.5)
    state.api.onRegionChange({ type: 'begin', causedBy: 'update' })
    state.api.onRegionChange({ type: 'end', causedBy: 'update', detail: detail(115, 31, 15.5) }); await state.drain()
    assert.equal(eventsOf(state, 'interact').length, 1); assert.equal(eventsOf(state, 'pan').length, 1)
    assert.equal(state.api.state().userGesture, false)
  } finally { await state.dispose() }
})

test('updated and programmatic region events cannot supersede an in-flight user-end camera read', async () => {
  const state = await initialized({ defer: true })
  try {
    state.events.length = 0
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' })
    state.api.onRegionChange({ type: 'end', causedBy: 'drag' })
    const count = state.calls.length
    state.api.onUpdated()
    state.api.onRegionChange({ type: 'end', causedBy: 'update' })
    assert.equal(state.calls.length, count, 'passive notifications must not replace the higher-priority user capture')
    await state.respond(3, detail(115, 31, 16))
    assert.equal(eventsOf(state, 'pan').length, 1); assert.equal(eventsOf(state, 'pan')[0].value.longitude, 115)
    assert.equal(state.api.state().camera.zoom, 16)
  } finally { await state.dispose() }
})

test('a newer programmatic target invalidates old asynchronous native coordinates and orphan user ends', async () => {
  const state = await initialized({ defer: true })
  try {
    state.events.length = 0
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' }); state.api.onRegionChange({ type: 'end', causedBy: 'drag' })
    const old = state.calls.slice(3)
    state.props.center = { longitude: 116, latitude: 32 }; state.props.zoom = 14; await state.drain()
    for (const call of old) call.success(call.method === 'center' ? { longitude: 115, latitude: 31 } : call.method === 'scale' ? { scale: 16 } : region(115, 31))
    state.api.onRegionChange({ type: 'end', causedBy: 'drag', detail: detail(115, 31, 16) }); await state.drain()
    assert.equal(eventsOf(state, 'pan').length, 0)
    assert.equal(state.api.state().camera.longitude, 116); assert.equal(state.api.state().camera.zoom, 14)
  } finally { await state.dispose() }
})

test('hidden, account-changed and disposed maps reject late native callbacks', async () => {
  for (const boundary of ['hidden', 'owner', 'disposed']) {
    const state = await initialized({ defer: true })
    try {
      state.events.length = 0
      state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' }); state.api.onRegionChange({ type: 'end', causedBy: 'scale' })
      const old = state.calls.slice(3)
      if (boundary === 'hidden') state.props.active = false
      else if (boundary === 'owner') state.auth.context = 2
      else await state.dispose()
      await state.drain()
      for (const call of old) call.success(call.method === 'center' ? { longitude: 115, latitude: 31 } : call.method === 'scale' ? { scale: 18 } : region(115, 31))
      await state.drain()
      assert.equal(eventsOf(state, 'pan').length, 0, boundary)
      assert.equal(state.api.state().pendingReads, boundary === 'owner' ? 3 : 0,
        'only the new owner may start a fresh native read; hidden/disposed maps retain none')
      assert.equal(state.api.state().camera.longitude, 114, boundary)
    } finally { if (boundary !== 'disposed') await state.dispose() }
  }
})

test('a newer gesture wins when native responses arrive out of order', async () => {
  const state = await initialized({ defer: true })
  try {
    state.events.length = 0
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' }); state.api.onRegionChange({ type: 'end', causedBy: 'drag' })
    const old = state.calls.slice(3)
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' }); state.api.onRegionChange({ type: 'end', causedBy: 'drag' })
    await state.respond(6, detail(116, 32, 17))
    for (const call of old) call.success(call.method === 'center' ? { longitude: 115, latitude: 31 } : call.method === 'scale' ? { scale: 16 } : region(115, 31))
    await state.drain()
    assert.equal(eventsOf(state, 'pan').length, 1); assert.equal(state.api.state().camera.longitude, 116); assert.equal(state.api.state().camera.zoom, 17)
  } finally { await state.dispose() }
})

test('native tap coordinates use the current native zoom and remain usable during water lookup', async () => {
  const state = await initialized()
  try {
    state.events.length = 0; state.props.operationPending = true
    state.api.onTap({ detail: { longitude: 114.25, latitude: 30.5 } })
    await state.drain()
    const point = eventsOf(state, 'point')[0].value
    assert.equal(point.longitude, 114.25); assert.equal(point.latitude, 30.5)
    assert.equal(point.radius, waterTapRadiusM(30.5, 15, 160))
    assert.equal(eventsOf(state, 'interact').length, 1)
    state.api.onTap({ detail: { longitude: NaN, latitude: 30 } }); state.props.active = false; await state.drain()
    state.api.onTap({ detail: { longitude: 114, latitude: 30 } })
    assert.equal(eventsOf(state, 'point').length, 1)
  } finally { await state.dispose() }
})

test('real geometry is passed in GCJ-02 unchanged and multi-ring holes are never filled', async () => {
  const state = await initialized()
  const outer: [number, number][] = [[114, 30], [114.1, 30], [114.1, 30.1], [114, 30]]
  const inner: [number, number][] = [[114.02, 30.02], [114.03, 30.02], [114.03, 30.03], [114.02, 30.02]]
  try {
    state.props.water = { polygon: [outer, inner], line: [[114.2, 30.2], [114.3, 30.3]] }
    state.props.zones = [
      { id: 'core', source: 'official', title: '核心区', boundary: { type: 'MultiPolygon', coordinates: [[outer, inner], [outer]] } },
      { id: 'point', source: 'spot', title: '现场提醒', longitude: 114.4, latitude: 30.4, radius_m: 500 }
    ]
    const value = state.api.state()
    assert.ok(value.pinPosition); assert.equal(value.markers.length, 2)
    const [core, point] = value.markers
    assert.ok(core.id > 1 && point.id !== core.id); assert.equal(core.iconPath, '/assets/test-no-fishing.png')
    assert.deepEqual([core.longitude, core.latitude], boundaryAnchor(state.props.zones[0].boundary))
    assert.deepEqual([point.longitude, point.latitude, point.width, point.height], [114.4, 30.4, 48, 48])
    assert.match(component, /@markertap\.stop="onZoneTap"/); assert.match(component, /@callouttap\.stop="onZoneTap"/)
    state.api.onZoneTap({ detail: { markerId: core.id } }); state.api.onZoneTap({ markerId: point.id }); state.api.onZoneTap({ markerId: 1 })
    assert.deepEqual(eventsOf(state, 'zone').map(event => event.value), ['core', 'point']); assert.equal(eventsOf(state, 'point').length, 0)
    assert.equal(value.overlays.polygons.length, 3); assert.equal(value.overlays.polyline.length, 3)
    assert.equal(value.overlays.polygons[0].fillColor, '#00000000'); assert.equal(value.overlays.polygons[1].fillColor, '#00000000')
    assert.deepEqual(JSON.parse(JSON.stringify(value.overlays.polygons[0].points)), outer.map(([longitude, latitude]) => ({ longitude, latitude })))
    assert.ok(!('circles' in value.overlays))
    state.appearance.palette.danger = '#FFADB5'
    assert.equal(state.api.state().overlays.polygons[1].strokeColor, '#FFADB5')
    state.props.zones.reverse(); assert.deepEqual(Array.from(state.api.state().markers, (marker: any) => marker.id), [point.id, core.id])
    state.props.water = { polygon: [[[NaN, 30], [114, 30], [114.1, 30.1]]] }; state.props.zones = []; state.props.selected = null
    state.api.onZoneTap({ markerId: core.id }); assert.equal(eventsOf(state, 'zone').length, 2)
    assert.equal(state.api.state().overlays.polygons.length, 0); assert.equal(state.api.state().markers.length, 0)
  } finally { await state.dispose() }
})

for (const platform of nativeTargets) test(`${platform} retries a zero-width initial region once when the map first renders`, async () => {
  const state = adapter({ platform, defer: true })
  try {
    await state.mount()
    const empty = detail()
    empty.region.northeast.longitude = empty.region.southwest.longitude
    await state.respond(0, empty)
    assert.equal(state.calls.length, 3)
    assert.equal(eventsOf(state, 'bounds').length, 0)
    assert.equal(state.api.state().ready, false)
    for (let i = 0; i < 100; i++) state.api.onUpdated()
    assert.deepEqual(state.calls.slice(3).map(call => call.method), ['center', 'scale', 'region'])
    await state.respond(3)
    state.api.onUpdated()
    assert.equal(state.calls.length, 6)
    assert.equal(eventsOf(state, 'bounds').length, 1)
    assert.equal(state.api.state().mapKey, 0)
    assert.equal(eventsOf(state, 'interact').length, 0)
    assert.equal(eventsOf(state, 'zoom').length, 0)
  } finally { await state.dispose() }
})

for (const platform of nativeTargets) test(`${platform} handles the first render during a pending read and stops after one failed retry`, async () => {
  const state = adapter({ platform, defer: true })
  try {
    await state.mount()
    state.api.onUpdated()
    assert.equal(state.calls.length, 3, 'keep the pending read')
    for (const call of state.calls) call.fail()
    await state.drain()
    assert.equal(state.calls.length, 6, 'the only render event already arrived')
    for (const call of state.calls.slice(3)) call.fail()
    await state.drain()
    for (let i = 0; i < 100; i++) state.api.onUpdated()
    await state.drain()
    assert.equal(state.calls.length, 6)
    assert.equal(state.api.state().pendingReads, 0)
    assert.equal(eventsOf(state, 'bounds').length, 0)
    assert.equal(state.api.state().ready, true)
  } finally { await state.dispose() }
})

for (const platform of nativeTargets) test(`${platform} discards a late initial failure after a gesture owns the camera`, async () => {
  const state = adapter({ platform, defer: true })
  try {
    await state.mount()
    state.api.onUpdated()
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' })
    state.api.onRegionChange({ type: 'end', causedBy: 'scale' })
    for (const call of state.calls.slice(0, 3)) call.fail()
    await state.drain()
    assert.equal(state.calls.length, 6)
    await state.respond(3, detail(115, 31, 16.5))
    assert.equal(eventsOf(state, 'bounds').length, 1)
    assert.equal(eventsOf(state, 'zoom').at(-1)?.value, 16.5)
    assert.equal(state.api.state().commandCamera.zoom, 15)
  } finally { await state.dispose() }
})

test('WeChat keeps its existing render notification behavior after a failed initial read', async () => {
  const state = adapter({ defer: true })
  try {
    await state.mount()
    for (const call of state.calls) call.fail()
    await state.drain()
    state.api.onUpdated()
    await state.drain()
    assert.equal(state.calls.length, 3)
    assert.equal(state.api.state().ready, true)
  } finally { await state.dispose() }
})

test('tile updates do not produce continuous viewport reads after readiness; native errors remain retryable', async () => {
  const state = await initialized()
  try {
    const count = state.calls.length
    for (let index = 0; index < 100; index++) state.api.onUpdated()
    await state.drain(); assert.equal(state.calls.length, count)
    state.api.onError(); assert.equal(state.api.state().busy, false); assert.match(state.api.state().error, /重试/)
    state.api.retry(); await state.drain()
    assert.equal(state.api.state().mapKey, 1); assert.equal(state.api.state().error, '')
    assert.equal(state.contexts.length, 2); assert.equal(state.api.state().ready, true)
  } finally { await state.dispose() }
})

test('invalid initial coordinates are recoverable and never create an arbitrary map location', async () => {
  const state = adapter({ invalid: true })
  try {
    await state.mount()
    assert.equal(state.api.state().camera, undefined); assert.equal(state.contexts.length, 0)
    assert.equal(state.api.state().busy, false); assert.match(state.api.state().error, /无效/)
    state.props.center = { longitude: 114, latitude: 30 }; await state.drain()
    assert.equal(state.api.state().camera.longitude, 114); assert.equal(state.api.state().ready, true)
  } finally { await state.dispose() }
})

test('a failed map keeps its recovery state across hide/show until retry or a render update', async () => {
  const state = adapter({ defer: true })
  try {
    await state.mount()
    state.api.onError()
    const error = state.api.state().error
    await state.drain()
    assert.ok(eventsOf(state, 'failure').some(event => event.value === error))
    state.props.active = false; await state.drain()
    state.props.active = true; await state.drain()
    assert.equal(state.api.state().error, error)
    assert.equal(state.api.state().busy, false)
    state.api.retry(); await state.drain()
    assert.equal(state.api.state().error, '')
    assert.equal(state.api.state().mapKey, 1)
  } finally { await state.dispose() }
})

test('a background initialization failure survives readable camera coordinates on return', async () => {
  const state = await initialized()
  try {
    state.props.active = false; await state.drain()
    state.api.onError(); await state.drain()
    const error = state.api.state().error
    assert.match(error, /重试/)
    state.props.active = true; await state.drain()
    assert.equal(state.api.state().error, error)
    assert.equal(state.api.state().ready, false)
    assert.equal(state.api.state().busy, false)
    assert.equal(eventsOf(state, 'available').at(-1)?.value, false)
    state.api.onUpdated(); await state.drain()
    assert.equal(state.api.state().error, '')
    assert.equal(state.api.state().ready, true)
  } finally { await state.dispose() }
})

for (const platform of nativeTargets) test(`${platform} keeps pinch zoom across layout changes until an explicit request restores the same target`, async () => {
  const state = await initialized({ platform })
  try {
    state.api.onUpdated()
    await state.drain()
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' })
    state.props.size.height = 700; await state.drain()
    assert.equal(state.api.state().userGesture, true)
    state.native.center = { longitude: 114.3, latitude: 30.2 }; state.native.scale = { scale: 18.25 }
    // Android can deliver the scale from the previous render in event.detail.
    state.api.onRegionChange({ type: 'end', causedBy: 'scale', detail: detail(114, 30, 15) }); await state.drain()
    assert.equal(state.api.state().camera.zoom, 18.25)
    assert.equal(state.api.state().camera.longitude, 114.3)
    state.props.size.height = 710; await state.drain()
    assert.equal(state.api.state().camera.zoom, 18.25, 'size changes must not replay initial zoom 15')
    assert.equal(state.api.state().camera.longitude, 114.3)
    assert.equal(state.props.zoom, 15, 'observed scale is not fed back as a new navigation request')
    assert.equal(state.api.state().mapKey, 0)
    const reads = state.calls.length
    state.props.cameraRequest = 1; await state.drain()
    assert.equal(state.api.state().mapKey, 1)
    assert.equal(state.api.state().camera.longitude, 114, 'an explicit recenter to the same original target still works')
    assert.equal(state.api.state().camera.zoom, 15)
    assert.equal(state.calls.length, reads, 'do not sample the old native surface while the new one mounts')
    state.native.center = { longitude:114, latitude:30 }
    state.native.scale = { scale:15 }
    state.api.onUpdated(); await state.drain()
    assert.equal(state.calls.length, reads + 3, 'the replacement map supplies its center, zoom and bounds')
    assert.equal(state.api.state().camera.longitude, 114)
    assert.equal(state.api.state().camera.zoom, 15)
  } finally { await state.dispose() }
})

test('a tap supersedes an in-flight gesture read; its late end cannot clear the new water selection', async () => {
  const state = await initialized({ defer: true })
  try {
    state.events.length = 0
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' })
    state.api.onRegionChange({ type: 'end', causedBy: 'drag' })
    state.api.onTap({ detail: { longitude: 114.25, latitude: 30.5 } })
    await state.respond(3, detail(114.2, 30.4, 17))
    state.api.onRegionChange({ type: 'end', causedBy: 'drag', detail: detail(114.2, 30.4, 17) })
    await state.drain()
    assert.equal(eventsOf(state, 'point').length, 1)
    assert.equal(eventsOf(state, 'pan').length, 0)
  } finally { await state.dispose() }
})

test('phone fractional zoom remains native-owned and never travels back through the rounding scale attribute', async () => {
  const state = await initialized()
  try {
    const command = state.api.state().commandCamera
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' })
    state.native.scale = { scale: 14.65 }
    state.api.onRegionChange({ type: 'end', causedBy: 'scale', detail: detail(114, 30, 14.65) })
    await state.drain()
    assert.equal(state.api.state().camera.zoom, 14.65)
    assert.equal(state.api.state().commandCamera, command, 'no property update that makes Android round 14.65 to 14')
    state.api.onUpdated(); await state.drain()
    assert.equal(state.api.state().commandCamera, command)
  } finally { await state.dispose() }
})

test('tap uses actual native scale when wheel zoom emits no region event', async () => {
  const state = await initialized()
  try {
    state.native.scale = { scale: 16.65 }
    await state.api.onTap({ detail: { longitude: 114.2, latitude: 30.4 } })
    const point = eventsOf(state, 'point').at(-1).value
    assert.equal(point.radius, waterTapRadiusM(30.4, 16.65, 160))
    assert.equal(eventsOf(state, 'zoom').at(-1).value, 16.65)
    assert.equal(state.api.state().commandCamera.zoom, 15)
  } finally { await state.dispose() }
})

test('a phone tap followed by tiny native drag jitter does not cancel its water lookup', async () => {
  const state = await initialized()
  try {
    state.events.length = 0
    state.api.onTap({ detail: { longitude: 114.1, latitude: 30.1 } })
    state.api.onRegionChange({ type: 'begin', causedBy: 'gesture' })
    state.native.center = { longitude: 114.000001, latitude: 30.000001 }
    state.api.onRegionChange({ type: 'end', causedBy: 'drag' })
    await state.drain()
    assert.equal(eventsOf(state, 'interact').length, 1, 'only the tap, not subsequent touch jitter, starts a new user intent')
    assert.equal(eventsOf(state, 'gesture').at(-1).value, false)
  } finally { await state.dispose() }
})
