<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
// #ifdef APP
import MobileNativeMap from '@mobile-core/components/MobileNativeMap.vue'
import MobileNativeDragHandle from '@mobile-core/components/MobileNativeDragHandle.vue'
import type { DragPoint } from '@mobile-core/native-drag'
import { entryPrivacyReady } from '@/stores/entry/entry-privacy'
const nativeMap = ref<InstanceType<typeof MobileNativeMap>>()
// #endif
import { useAuthStore } from '@/stores/auth'
import { useAppearanceStore } from '@/stores/appearance'
import { validCoordinates } from '@/utils/shared/rules'
import { boundaryAnchor, boundaryPaths } from '@/utils/map/zones/zone-geometry'
import noFishingPin from '@/assets/brand/no-fishing-pin.png'
import { waterTapRadiusM, waterDistance, type MapPoint } from '@/utils/reports/water-geometry'
import type { SelectedPlace } from '@/utils/map/map'
import type { NearbyWater } from '@/api/map/nearby-water'
import type { Zone, ZoneBounds } from '@/utils/map/zones/zones'
import { traceMap } from '@/utils/platform/map/map-trace'
import {mapScreenPoint,mapCoordinate} from '@/utils/map/map-screen-point'
// #ifdef APP-HARMONY
import { isX64HarmonyEmulator } from '@/uni_modules/mobile-pro-harmony'
import { nativeOverviewZoom } from '@mobile-core/native-map'
// #endif
// #ifdef APP-ANDROID || APP-HARMONY
import { containsWaterPoint } from '@/utils/reports/water-geometry'
// #endif

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
const props = defineProps<{ center: { longitude: number; latitude: number }; zoom: number; size: { width: number; height: number }
  previewLabel?: string; selectedZone?: string; staticPin?: boolean; overview?: boolean
  active: boolean; selected: SelectedPlace | null; water?: NearbyWater; zones: Zone[]; operationPending?: boolean; cameraRequest?: number; threeDimensional?:boolean }>()
const emit = defineEmits<{ interact: []; point: [{ longitude: number; latitude: number; radius: number }]; bounds: [ZoneBounds]
  busy: [boolean]; available: [boolean]; zoom: [number]; pan: [{ longitude: number; latitude: number }]; gesture: [boolean]
  pinDrag: [boolean]; pinDrop: [{ longitude: number; latitude: number; radius: number }]; pinError: [string]; zone: [string]; failure: [string] }>()
const auth = useAuthStore()
const appearance = useAppearanceStore()
const instance = getCurrentInstance()
const scope = instance?.proxy
const mapId = `native-water-map-${instance?.uid ?? 0}`
type Location = { longitude: number; latitude: number }
type Camera = Location & { zoom: number }
type Region = { southwest: Location; northeast: Location }
type Detail = { type?: string; causedBy?: string | null; longitude?: number; latitude?: number; scale?: number
  centerLocation?: Location; region?: Region }
type MapEvent = { type?: string; causedBy?: string | null; detail?: Detail }
const validLocation = (point?: Location): point is Location => !!point && validCoordinates(point.longitude, point.latitude)
const nativeZoom = (zoom: number) => Number.isFinite(zoom) ? Math.max(3, Math.min(20, zoom)) : undefined
function targetCamera(): Camera | undefined {
  const zoom = nativeZoom(props.zoom)
  return validLocation(props.center) && zoom !== undefined ? { ...props.center, zoom } : undefined
}
const camera = shallowRef<Camera | undefined>(targetCamera())
// The native surface owns its camera during gestures. Writing its fractional
// scale back through the map attribute rounds it on Android (14.65 -> 14).
let observedCamera = targetCamera(), gestureOrigin = observedCamera
// Props describe explicit navigation, not the camera observed after a gesture.
// Comparing them with the live camera makes a layout/size update rewind a pinch.
let requestedCamera = targetCamera()
let requestVersion = props.cameraRequest
// #ifdef APP-ANDROID
let pendingZoomFit = true, movedByUser = false, scaledByUser = false
// #endif
let incompatibleSimulator = false
// #ifdef APP-HARMONY
incompatibleSimulator = isX64HarmonyEmulator()
let pendingOverview = !!props.overview
// #endif
const simulatorMessage = '当前模拟器不支持地图，可搜索水域或地点。'
const ready = ref(false), error = ref(incompatibleSimulator ? simulatorMessage : ''), mapKey = ref(0)
watch(error, value => emit('failure', value), { immediate: true })
const busy = computed(() => props.active && !ready.value && !error.value)
watch(busy, value => emit('busy', value), { immediate: true })
watch(() => props.active && ready.value && !error.value, value => emit('available', value), { immediate: true })
let mounted = false, disposed = false, generation = 0, readRevision = 0, tapRevision = 0, userGesture = false, needsViewportRead = true
let publishingRead: number | undefined
let context: ReturnType<typeof uni.createMapContext> | undefined, owner = auth.context, wasActive = props.active
let width = props.size.width, height = props.size.height
const pendingReads = new Set<() => void>()
// WeChat markers have no draggable option. Let the native movable-view track
// the finger, then ask MapContext to convert the pin tip to GCJ-02 once on release.
type ScreenPoint = { x: number; y: number }
// The pin tip sits above the bottom padding of the draggable area.
const pinTip = { x: 24, y: 48 }
const pinBottomPadding = 8
function isScreenPoint(point: unknown): point is ScreenPoint {
  return !!point && typeof point === 'object' && 'x' in point && 'y' in point &&
    Number.isFinite(point.x) && Number.isFinite(point.y)
}
const pinPosition = shallowRef<ScreenPoint>(), pinDragging = ref(false)
let pinRevision = 0, pinOffset: ScreenPoint | undefined, pinOrigin: ScreenPoint | undefined
let observedRegion: Region | undefined
const canDrag = computed(() => {
  // #ifdef APP-ANDROID
  return !props.staticPin && props.selected?.kind === 'water'
  // #endif
  // #ifdef APP-HARMONY
  return !props.staticPin && props.selected?.kind === 'water' && !props.threeDimensional
  // #endif
  // #ifndef APP-ANDROID || APP-HARMONY
  return !props.threeDimensional
  // #endif
})
const pinVisible = computed(() => !!pinPosition.value && props.active && !!props.selected && canDrag.value)
// Share the native read deadline so losing a view during a camera transition
// cannot keep drag enabled indefinitely. Disposal also cancels queued reads.
function projectionRead<T>(pending?: Promise<T | undefined>) {
  if (!pending) return Promise.resolve(undefined)
  return read<T>((success, fail) => {
    void pending.then(value => value == null ? fail() : success(value), fail)
  })
}
async function projectPin(selected: Location, map: ReturnType<typeof nativeContext>) {
  // #ifdef APP-ANDROID
  // A tilted camera cannot be projected from its axis-aligned bounding box.
  const projected = await projectionRead(nativeMap.value?.toScreenLocation?.(selected))
  if (projected || props.threeDimensional) return projected
  // #endif
  // DevTools may expose projection methods without calling their callbacks.
  if (observedRegion) return mapScreenPoint(selected, observedRegion, props.size)
  if (map?.toScreenLocation) return read<unknown>((success, fail) => map.toScreenLocation!({
    longitude: selected.longitude, latitude: selected.latitude, success, fail
  }))
}
async function unprojectPin(tip: ScreenPoint, map: ReturnType<typeof nativeContext>) {
  // #ifdef APP-ANDROID
  const position = await projectionRead(nativeMap.value?.fromScreenLocation?.(tip))
  if (position || props.threeDimensional) return position
  // #endif
  if (observedRegion) return mapCoordinate(tip, observedRegion, props.size)
  if (map?.fromScreenLocation) return read<Location>((success, fail) => map.fromScreenLocation!({ ...tip, success, fail }))
}
async function syncPin() {
  if (pinDragging.value) return
  const version = ++pinRevision, map = nativeContext(), selected = props.selected
  if (!props.active || disposed || userGesture || !selected || !validLocation(selected) || !canDrag.value) {
    pinPosition.value = undefined
    return
  }
  const point = await projectPin(selected, map)
  if (version !== pinRevision || disposed || userGesture || pinDragging.value || !props.active) return
  if (!isScreenPoint(point) || point.x < pinTip.x || point.x > props.size.width - pinTip.x ||
    point.y < pinTip.y || point.y > props.size.height - pinBottomPadding) {
    pinPosition.value = undefined
    return
  }
  pinPosition.value = { x: point.x - pinTip.x, y: point.y - pinTip.y }
}
function startPinDrag() {
  if (!pinVisible.value || !pinPosition.value || props.operationPending || disposed) return
  pinRevision++; tapRevision++; pinOrigin = pinOffset = { ...pinPosition.value }
  pinDragging.value = true; emit('pinDrag', true)
}
function movePin(event: { detail?: ScreenPoint & { source?: string } }) {
  const point = event.detail
  if (!pinDragging.value || !point || !['touch', 'touch-out-of-bounds'].includes(point.source ?? '')) return
  if (isScreenPoint(point)) pinOffset = { x: point.x, y: point.y }
}
async function endPinDrag(cancelled = false) {
  if (!pinDragging.value) return
  const drag = pinRevision
  await nextTick()
  if (drag !== pinRevision || disposed || !pinDragging.value) return
  const offset = pinOffset, origin = pinOrigin, map = nativeContext(), version = ++pinRevision
  const moved = offset && origin && Math.hypot(offset.x - origin.x, offset.y - origin.y) >= 2
  if (cancelled || !moved) {
    pinDragging.value = false; emit('pinDrag', false); void syncPin(); return
  }
  const tip = { x: offset.x + pinTip.x, y: offset.y + pinTip.y }
  const point = await unprojectPin(tip, map)
  if (version !== pinRevision || disposed || !props.active) return
  pinDragging.value = false; emit('pinDrag', false)
  if (!validLocation(point)) {
    emit('pinError', '位置微调未完成，请重试拖动标记。'); void syncPin(); return
  }
  pinPosition.value = offset
  emit('pinDrop', { ...point, radius: waterTapRadiusM(point.latitude, observedCamera?.zoom ?? props.zoom, 160) })
}
const sameCamera = (one?: Camera, two?: Camera) => !!one && !!two && Math.abs(one.longitude - two.longitude) < 1e-7 &&
  Math.abs(one.latitude - two.latitude) < 1e-7 && Math.abs(one.zoom - two.zoom) < 0.001
function invalidate() {
  pinRevision++; pinPosition.value = undefined
  if (pinDragging.value) { pinDragging.value = false; emit('pinDrag', false) }
  generation++; readRevision++; userGesture = false; publishingRead = undefined; needsViewportRead = true
  pendingReads.forEach(cancel => cancel()); pendingReads.clear()
}
function nativeContext() {
  if (incompatibleSimulator) return
  if (!context && mounted && !disposed && camera.value) {
    try {
      // #ifdef APP
      context = nativeMap.value?.getMapContext()
      // #endif
      // #ifndef APP
      context = uni.createMapContext(mapId, scope)
      // #endif
    } catch { /* The native updated event can retry context creation. */ }
  }
  return context
}
function read<T>(invoke: (success: (value: T) => void, fail: () => void) => void): Promise<T | undefined> {
  return new Promise(resolve => {
    let settled = false
    const finish = (value?: T) => {
      if (settled) return
      settled = true; clearTimeout(timer); pendingReads.delete(cancel); resolve(value)
    }
    const cancel = () => finish()
    const timer = setTimeout(cancel, 2000)
    pendingReads.add(cancel)
    try { invoke(value => finish(value), cancel) } catch { finish() }
  })
}
function regionBounds(region?: Region): ZoneBounds | undefined {
  if (!region || !validLocation(region.southwest) || !validLocation(region.northeast)) return
  const { southwest, northeast } = region
  if (southwest.longitude >= northeast.longitude || southwest.latitude >= northeast.latitude) return
  return { west: southwest.longitude, south: southwest.latitude, east: northeast.longitude, north: northeast.latitude }
}
function readRegion(map: NonNullable<ReturnType<typeof nativeContext>>, detail: Detail) {
  // #ifdef APP-ANDROID
  const visible = props.threeDimensional && nativeMap.value?.getVisibleRegion?.()
  if (visible) return projectionRead<Region>(visible)
  // #endif
  return regionBounds(detail.region) ? Promise.resolve(detail.region)
    : read<Region>((success, fail) => map.getRegion({ success, fail }))
}
async function readViewport(publish: boolean, detail: Detail = {}) {
  // A passive tile/render notification cannot discard an in-flight user-end
  // capture, otherwise the parent could retain the camera from before the drag.
  if (!publish && publishingRead !== undefined) return
  const map = nativeContext()
  if (!map || !props.active || disposed) return
  const version = ++readRevision, epoch = generation
  // #ifdef APP-ANDROID || APP-HARMONY
  const beforeFirstRender = !publish && !ready.value
  // #endif
  if (publish) publishingRead = version
  needsViewportRead = false
  pendingReads.forEach(cancel => cancel()); pendingReads.clear()
  const [center, scale, region] = await Promise.all([
    read<Location>((success, fail) => map.getCenterLocation({ success, fail }))
      .then(value => validLocation(value) ? value : detail.centerLocation),
    read<{ scale: number }>((success, fail) => map.getScale({ success, fail }))
      .then(value => nativeZoom(value?.scale ?? NaN) !== undefined ? value : { scale: detail.scale ?? NaN }),
    readRegion(map, detail)
  ])
  if (publishingRead === version) publishingRead = undefined
  if (disposed || !props.active || epoch !== generation || version !== readRevision) return
  traceMap('viewport', { publish, nativeScale: scale?.scale, eventScale: detail.scale, boundScale: camera.value?.zoom, centerChanged: validLocation(center) && !sameCamera(camera.value, { ...center, zoom: scale?.scale ?? 0 }) })
  const bounds = regionBounds(region)
  // #ifdef APP-ANDROID || APP-HARMONY
  // AMap can expose its camera before its projection. Retry once on the first
  // rendered frame, including when it arrived while this read was pending.
  if (!bounds && beforeFirstRender) {
    if (ready.value) { void readViewport(false); return }
    needsViewportRead = true
  }
  // #endif
  if(bounds)observedRegion=region
  if (bounds) emit('bounds', bounds)
  // #ifndef APP
  // WeChat sometimes reports viewport readiness before emitting updated.
  if (!error.value && (bounds || validLocation(center))) ready.value = true
  // #endif
  if (!validLocation(center)) { if (publish) emit('gesture', false); return }
  const zoom = nativeZoom(scale?.scale ?? NaN) ?? camera.value?.zoom
  if (zoom === undefined) { if (publish) emit('gesture', false); return }
  const next = { longitude: center.longitude, latitude: center.latitude, zoom }
  observedCamera = next
  // #ifdef APP-ANDROID
  if (centered(next, camera.value)) nativeMap.value?.viewportSettled?.()
  // Fit an explicitly requested viewport only once. A gesture owns its
  // own fractional zoom, even if a later resize triggers a passive read.
  if (publish) pendingZoomFit = false
  if (pendingZoomFit && bounds && camera.value && !userGesture && !pinDragging.value) {
    if (!ready.value) needsViewportRead = true
    else if (Math.abs(zoom - camera.value.zoom) < .01 &&
        Math.abs(center.longitude - camera.value.longitude) < .00005 &&
        Math.abs(center.latitude - camera.value.latitude) < .00005) {
      pendingZoomFit = false
      nativeMap.value?.fitViewportZoom?.()
    }
  }
  // #endif
  // #ifdef APP-HARMONY
  // Measure only the first rendered country view. A programmatic update must
  // never cause a second fit or turn into a new user navigation request.
  if (pendingOverview && bounds && camera.value && !publish) {
    if (!ready.value) needsViewportRead = true
    else {
      pendingOverview = false
      if (props.overview && !props.cameraRequest && !props.previewLabel && !props.selected &&
          !props.operationPending && !props.threeDimensional && !userGesture && !generation && !tapRevision &&
          !error.value && Math.abs(center.longitude - props.center.longitude) < .01 &&
          Math.abs(center.latitude - props.center.latitude) < .01 && Math.abs((scale?.scale ?? NaN) - props.zoom) < .02) {
        const fit = nativeOverviewZoom(props.size.width, props.zoom, bounds.west, bounds.east)
        if (fit !== props.zoom) camera.value = { ...camera.value, zoom: fit }
      }
    }
  }
  // #endif
  if (!publish) { void syncPin(); return }
  const moved = !gestureOrigin || waterDistance([gestureOrigin.longitude, gestureOrigin.latitude],
    [next.longitude, next.latitude]) > 8 * 156543.034 * Math.cos(next.latitude * Math.PI / 180) / 2 ** next.zoom ||
    Math.abs(next.zoom - gestureOrigin.zoom) > 0.02
  // Native touch jitter also produces begin/end drag events. Only a real change
  // may cancel the water lookup; tapping with slight finger movement must work.
  // #ifdef APP-ANDROID
  if (moved) movedByUser = true
  // #endif
  if (moved) { tapRevision++; emit('interact') }
  emit('zoom', zoom); emit('pan', { longitude: next.longitude, latitude: next.latitude })
  emit('gesture', false)
  void syncPin()
}
function onRegionChange(event: MapEvent) {
  if (!props.active || disposed) return
  const detail = event.detail ?? {}, phase = detail.type ?? event.type, cause = event.causedBy ?? detail.causedBy
  traceMap('region', { phase, cause, scale: detail.scale, gesture: userGesture })
  if (phase === 'begin') {
    if (['gesture', 'drag', 'scale'].includes(cause ?? '') && !userGesture) {
      gestureOrigin = observedCamera; invalidate(); userGesture = true; emit('gesture', true)
    }
    return
  }
  if (phase !== 'end') return
  if (cause === 'update') {
    if (!userGesture) void readViewport(false, detail)
    return
  }
  // Current supported native libraries send a gesture begin/end pair. An orphan
  // old end after a new programmatic camera must not overwrite that newer intent.
  if (!userGesture || cause && cause !== 'drag' && cause !== 'scale' && cause !== 'gesture') return
  // #ifdef APP-ANDROID
  if (cause === 'scale') scaledByUser = true
  // #endif
  userGesture = false
  void readViewport(true, detail)
}
function onUpdated() {
  if (!props.active || disposed) return
  ready.value = true; error.value = ''
  if (!userGesture && needsViewportRead) void readViewport(false)
}
async function onTap(event: MapEvent) {
  traceMap('tap', { type: event.type, keys: Object.keys(event.detail ?? {}), valid: validLocation(event.detail as Location) })
  if (!props.active || disposed || pinDragging.value || !validLocation(event.detail as Location)) return
  // #ifdef APP-ANDROID || APP-HARMONY
  if (props.previewLabel || incompatibleSimulator) return
  // AMap's native polygon has no click handler. Resolve the topmost visible
  // fence from the real GCJ-02 tap, excluding islands and released notices.
  const { longitude, latitude } = event.detail as Location
  for (let i = props.zones.length - 1; i >= 0; i--) {
    const zone = props.zones[i]!
    if (zone.source === 'spot' || !zone.boundary || zone.feedback?.released) continue
    if (boundaryPaths(zone.boundary).some(rings => (rings[0]?.length ?? 0) >= 3 && containsWaterPoint([longitude, latitude], rings))) {
      tapRevision++
      emit('zone', zone.id)
      return
    }
  }
  // #endif
  invalidate(); emit('interact'); emit('gesture', false)
  const point = event.detail as Location
  const version = ++tapRevision, map = nativeContext()
  // Some native engines do not emit regionchange for mouse-wheel zoom, and a
  // camera animation can report an intermediate scale. Read the tap's real scale.
  const actual = map ? await read<{ scale: number }>((success, fail) => map.getScale({ success, fail })) : undefined
  if (version !== tapRevision || disposed || !props.active) return
  const zoom = nativeZoom(actual?.scale ?? NaN) ?? observedCamera?.zoom ?? props.zoom
  if (observedCamera) observedCamera = { ...observedCamera, zoom }
  emit('zoom', zoom)
  emit('point', { longitude: point.longitude, latitude: point.latitude,
    radius: waterTapRadiusM(point.latitude, zoom, 160) })
}
function onError() {
  // Initialization may time out while the app is backgrounded. Keep the error
  // for the next foreground frame rather than leaving a permanently blank map.
  if (disposed) return
  tapRevision++; invalidate(); emit('gesture', false); ready.value = false; error.value = '地图未能加载，请重试。'
}
function retry() {
  if (incompatibleSimulator) return
  // #ifdef APP-ANDROID
  pendingZoomFit = true
  // #endif
  tapRevision++; invalidate(); context = undefined; ready.value = false; error.value = ''; mapKey.value++
  void nextTick(() => { if (props.active && !disposed) void readViewport(false) })
}
defineExpose({ retry, canRetry: !incompatibleSimulator })
// #ifdef APP-ANDROID
function centered(observed?: Location, target?: Location) {
  // AMap quantizes the camera center. Allow the sub-pixel round trip,
  // without comparing its fitted fractional zoom to the integer prop.
  return !!observed && !!target && Math.abs(observed.longitude - target.longitude) < .000003 &&
    Math.abs(observed.latitude - target.latitude) < .000003
}
function restoreCenter() {
  if (!ready.value || !props.active) return false
  const epoch = generation
  return nativeMap.value?.restoreCenter?.(() => {
    if (!disposed && props.active && generation === epoch) retry()
  }) ?? false
}
// #endif
function syncProps() {
  const next = targetCamera(), changed = requestVersion !== props.cameraRequest || !sameCamera(requestedCamera, next)
  const boundary = owner !== auth.context || wasActive !== props.active
  const resized = width !== props.size.width || height !== props.size.height
  if (!changed && !boundary && !resized) return
  traceMap('props', { changed, boundary, resized, scale: next?.zoom, gesture: userGesture })
  width = props.size.width; height = props.size.height
  // Resizing a native surface is not a request to restore its initial coordinates.
  if (!changed && !boundary) {
    if (!userGesture) void readViewport(false)
    return
  }
  tapRevision++; invalidate(); owner = auth.context; wasActive = props.active; requestedCamera = next; requestVersion = props.cameraRequest
  if (!next) { ready.value = false; error.value = '地图位置无效，请重新定位。'; camera.value = undefined; return }
  let remounting = false, repeat = false
  if (changed) {
    // Recover invalid input once valid coordinates arrive. A failure of an
    // existing native surface still requires its render update or retry.
    if (!camera.value) error.value = ''
    // #ifdef APP-ANDROID || APP-HARMONY
    // After a pan, "完整范围" can request the original target again. AMap
    // receives no prop change for that request, so restore the viewport here.
    const repeatedTarget = sameCamera(camera.value, next)
    let restoreViewport = repeatedTarget && !sameCamera(observedCamera, next)
    // #ifdef APP-ANDROID
    // A fitted zoom differs from the integer prop even when the map has
    // never moved. Reuse that surface and reproject the newly selected pin.
    // A pan only needs the centre restored. Recreating the SDK surface would
    // also reset the calibrated zoom and pitch, and interrupt toolbar actions.
    // A size change or an interrupted animation can also leave the map
    // off target. It does not always arrive as a user gesture.
    const offCenter = movedByUser || !centered(observedCamera, next)
    restoreViewport = repeatedTarget && (scaledByUser || (offCenter && !restoreCenter()))
    repeat = repeatedTarget && !restoreViewport
    pendingZoomFit = !repeat
    movedByUser = scaledByUser = false
    // #endif
    // #ifdef APP-HARMONY
    // Harmony can also retain its initial viewport after a new search target.
    if (!repeatedTarget) restoreViewport = true
    // #endif
    if (camera.value && restoreViewport) {
      context = undefined
      observedRegion = undefined
      remounting = true
      ready.value = false
      mapKey.value++
    }
    // #endif
    camera.value = next; observedCamera = next
  }
  emit('gesture', false)
  // A Vue tick can still read the previous SDK surface after a key change.
  // invalidate() requested a fresh read on the replacement map's first update.
  if (!remounting && props.active && mounted && (!changed || repeat || !ready.value))
    void nextTick(() => { if (!disposed && props.active) void readViewport(false) })
}
function points(path?: MapPoint[]) {
  if (!path || !path.every(point => Array.isArray(point) && validCoordinates(point[0], point[1]))) return []
  return path.map(([longitude, latitude]) => ({ longitude, latitude }))
}
let nextZoneId = 2, visibleZoneIds = new Map<string, number>()
const zonePins = computed(() => {
  const next = new Map<string, number>()
  const pins = props.zones.flatMap(zone => {
    // #ifdef APP-ANDROID || APP-HARMONY
    if (zone.feedback?.released) return []
    // #endif
    const point = zone.source !== 'spot' && zone.boundary && boundaryPaths(zone.boundary)[0]?.[0]?.length
      ? boundaryAnchor(zone.boundary) : [zone.longitude, zone.latitude]
    if (!zone.id || !validCoordinates(point[0], point[1])) return []
    const key = `${zone.source}:${zone.id}`, id = visibleZoneIds.get(key) ?? nextZoneId++
    next.set(key, id)
    return [{ zoneId: zone.id, marker: { id, longitude: point[0]!, latitude: point[1]!, iconPath: noFishingPin,
      width: 48, height: 48, anchor: { x: 0.5, y: 1 }, zIndex: 95, title: `查看禁钓区域：${zone.title}` } }]
  })
  visibleZoneIds = next
  return pins
})
function onZoneTap(event: { detail?: { markerId?: number }; markerId?: number }) {
  if (!props.active || disposed || props.previewLabel) return
  const pin = zonePins.value.find(item => item.marker.id === (event.detail?.markerId ?? event.markerId))
  if (pin) {
    // #ifdef APP-ANDROID || APP-HARMONY
    tapRevision++
    // #endif
    emit('zone', pin.zoneId)
  }
}
const markers = computed(() => [...zonePins.value.map(pin => pin.marker), ...(!pinVisible.value && validLocation(props.selected ?? undefined) ? [{ id: 1,
  longitude: props.selected!.longitude, latitude: props.selected!.latitude, iconPath: '/static/map/water-pin.png',
  width: 32, height: 42, anchor: { x: 0.5, y: 1 }, zIndex: 40 }] : [])])
const overlays = computed(() => {
  const polygons: { points: Location[]; strokeWidth: number; strokeColor: string; fillColor: string; zIndex: number }[] = []
  const polyline: { points: Location[]; color: string; width: number; zIndex: number }[] = []
  const danger = appearance.palette.danger
  const polygon = (rings: MapPoint[][], color: string, fill: string, zIndex: number, selected = false) => {
    const outer = points(rings[0])
    if (outer.length < 3) return
    // Native polygons have no hole field. Keep outlines and a transparent fill
    // when islands/holes exist instead of painting those land areas as water.
    let strokeWidth = 2
    // #ifdef APP-ANDROID || APP-HARMONY
    strokeWidth = selected ? 4 : zIndex === 20 ? 1 : 2
    // #endif
    polygons.push({ points: outer, strokeWidth, strokeColor: color, fillColor: rings.length > 1 ? '#00000000' : fill, zIndex })
    for (const ring of rings.slice(1)) {
      const inner = points(ring)
      if (inner.length > 2) polyline.push({ points: inner, color, width: strokeWidth, zIndex })
    }
  }
  if (props.water?.polygon) polygon(props.water.polygon, '#287baa', '#4195c747', 20)
  const line = points(props.water?.line)
  if (line.length > 1) polyline.push({ points: line, color: '#287baa', width: 3, zIndex: 20 })
  for (const zone of props.zones) {
    if (zone.source === 'spot' || !zone.boundary) continue
    let selected = false, alpha = '1f'
    // #ifdef APP-ANDROID || APP-HARMONY
    if (zone.feedback?.released) continue
    selected = props.selectedZone === zone.id
    alpha = selected ? '3b' : '21'
    // #endif
    for (const rings of boundaryPaths(zone.boundary)) polygon(rings, danger, danger + alpha, 30, selected)
  }
  return { polygons, polyline }
})
watch(() => [props.center.longitude, props.center.latitude, props.zoom, props.cameraRequest, props.size.width, props.size.height, props.active, auth.context],
  syncProps, { immediate: true, flush: 'post' })
watch(() => [props.selected?.longitude, props.selected?.latitude, props.operationPending, props.threeDimensional, canDrag.value], () => { if (!pinDragging.value) void syncPin() }, { flush: 'post' })
onMounted(() => { mounted = true; if (props.active && camera.value) void readViewport(false) })
onUnmounted(() => { disposed = true; invalidate(); context = undefined })
// #ifdef APP
function moveNativePin(point: DragPoint) {
  if (!pinDragging.value) return
  pinOffset = point
  pinPosition.value = point
}
// #endif
</script>

<template>
  <view class="native-water-map">
    <!-- #ifndef APP -->
    <map v-if="!!camera" :id="mapId" :key="mapKey" class="native-water-map__surface"
      :style="{ width: size.width + 'px', height: size.height + 'px' }"
      :longitude="camera.longitude" :latitude="camera.latitude" :scale="camera.zoom"
      :markers="markers" :polygons="overlays.polygons" :polyline="overlays.polyline" @markertap.stop="onZoneTap" @callouttap.stop="onZoneTap"
      :show-location="false" :enable-scroll="active && !pinDragging" :enable-zoom="active && !pinDragging" :enable-rotate="false" :enable-overlooking="false"
      :enable-3D="!!threeDimensional" :skew="threeDimensional ? 40 : 0" :show-compass="false" :enable-traffic="false" aria-label="水域地图"
      @regionchange="onRegionChange" @updated="onUpdated" @tap="onTap" @poitap="onTap" @error="onError" />
    <movable-area v-if="pinVisible" class="native-water-map__pin-area" :style="{ width: size.width + 'px', height: size.height + 'px' }">
      <movable-view class="native-water-map__pin" direction="all" :x="pinPosition!.x" :y="pinPosition!.y"
        :animation="false" :inertia="false" :disabled="operationPending" :scale="false" aria-label="拖动标记微调位置"
        @touchstart.stop="startPinDrag" @change="movePin" @touchend.stop="endPinDrag()" @touchcancel.stop="endPinDrag(true)" @tap.stop>
        <image class="native-water-map__pin-image" src="/static/map/water-pin.png" mode="aspectFit" />
      </movable-view>
    </movable-area>
    <!-- #endif -->
    <!-- #ifdef APP -->
    <MobileNativeMap v-if="!!camera && !incompatibleSimulator" ref="nativeMap" :key="mapKey" :map-id="mapId + '-' + mapKey"
      :width="size.width" :height="size.height" :longitude="camera.longitude" :latitude="camera.latitude" :scale="camera.zoom"
      :markers="markers" :polygons="overlays.polygons" :polylines="overlays.polyline"
      :interactive="active && !pinDragging" :three-dimensional="!!threeDimensional" :privacy-allowed="entryPrivacyReady" :label="previewLabel || '水域地图'"
      @marker="onZoneTap" @regionchange="onRegionChange" @updated="onUpdated" @point="onTap" @error="onError" />
    <MobileNativeDragHandle v-if="pinVisible" :model-value="pinPosition!" :bounds="size" :disabled="operationPending"
      label="拖动标记微调位置" @start="startPinDrag" @update:model-value="moveNativePin" @end="endPinDrag($event)">
      <image class="native-water-map__pin-image" src="/static/map/water-pin.png" mode="aspectFit" />
    </MobileNativeDragHandle>
    <!-- #endif -->
  </view>
</template>

<style scoped>
.native-water-map { position: absolute; /* #ifndef APP && VUE3-VAPOR */
inset: 0;
/* #endif */ overflow: hidden; background: var(--lake-soft); }
/* #ifndef APP */
.native-water-map__surface { position: absolute; inset: 0; width: 100%; height: 100%; }
.native-water-map__pin-area { position: absolute; inset: 0; z-index: 60; pointer-events: none; }
.native-water-map__pin { width: 48px; height: 56px; pointer-events: auto; touch-action: none; }
/* #endif */
.native-water-map__pin-image { position: absolute; left: 8px; top: 6px; width: 32px; height: 42px; pointer-events: none; }
/* #ifdef APP && VUE3-VAPOR */
.native-water-map { left: 0; top: 0; right: 0; bottom: 0; }
/* #endif */
</style>
