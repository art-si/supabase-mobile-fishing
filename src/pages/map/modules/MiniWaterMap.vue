<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
// #ifdef APP && VUE3-VAPOR
import { inject } from 'vue'
import { systemInsetsKey, useSystemInsets } from '@mobile-core/system-insets'
const systemInsets = inject(systemInsetsKey, useSystemInsets, true)
// #endif
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileGlassToolbar from '@mobile-core/components/MobileGlassToolbar.vue'
import { mapFooterLayout, mapWindowBottomInset } from '@mobile-core/map-footer-layout'
import MapZones from '@/components/location/MapZones/index.vue'
import NativeWaterMap from './NativeWaterMap.vue'
import WaterMapUnavailable from './WaterMapUnavailable.vue'
import WaterMapSelection from './WaterMapSelection.vue'
import { useAuthStore } from '@/stores/auth'
// #ifdef APP-ANDROID || APP-HARMONY
import { mapSuggestionAddress, waterMapCredits } from '@/utils/map/map'
import { openExternalPage } from '@/utils/platform/open-external-page'
import { useControlGlass } from '@mobile-core/display-settings'
import { sameMapBounds } from '@/utils/map/spots/map-spots'
import { boundaryBounds } from '@/utils/map/zones/zone-geometry'
// #endif
// #ifdef APP-HARMONY
import { useAppearanceStore } from '@/stores/appearance'
// #endif
import { entryPosition } from '@/stores/entry/entry-location'
// #ifdef APP-ANDROID
import { restoreNearbyLocation } from '@/stores/entry/entry-location'
// #endif
import { captureEntryLocation, type EntryLocation } from '@/utils/platform/map/entry-location'
import { searchMapPlaces, searchMapWaterPlaces, lookupMapRegion } from '@/api/map/amap'
import { resolveNearbyWater, type NearbyWater } from '@/api/map/nearby-water'
import { errorText, validCoordinates } from '@/utils/shared/rules'
import { placeSelection, waterSelection, type MapPlace, type SelectedPlace } from '@/utils/map/map'
import { returnMapSelection } from '@/utils/platform/map/map-navigation'
import { containsWaterPoint, waterTapRadiusM, type MapPoint } from '@/utils/reports/water-geometry'
import { circleBounds, type Zone, type ZoneBounds } from '@/utils/map/zones/zones'
import { traceMap } from '@/utils/platform/map/map-trace'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
const props = defineProps<{ pick: boolean; waterPick: boolean; requestId: string }>()
defineEmits<{ staticSearch: [query: string] }>()
const surface = ref<InstanceType<typeof NativeWaterMap>>()
const auth = useAuthStore()
const signedIn = computed(() => auth.signedIn)
const scope = getCurrentInstance()?.proxy
const initial = entryPosition.value && validCoordinates(entryPosition.value.longitude, entryPosition.value.latitude) ? entryPosition.value : null
// An overview is only a map camera, never a substitute for a device position.
const center = ref({ longitude: initial?.longitude ?? 104, latitude: initial?.latitude ?? 34 })
let overviewZoom = 8
// #ifdef APP-ANDROID || APP-HARMONY
overviewZoom = 4
// #endif
const scale = ref(initial ? 15 : overviewZoom)
const viewportScale = ref(scale.value)
const viewportCenter = ref({ ...center.value })
const cameraRequest = ref(0)
function moveCamera(point: { longitude: number; latitude: number }, zoom: number, preserveNativeZoom = false) {
  center.value = { ...point }
  if (!preserveNativeZoom) scale.value = zoom
  viewportCenter.value = { ...point }; viewportScale.value = zoom
  cameraRequest.value++
}
const selected = ref<SelectedPlace | null>(null)
const positionMarker = ref<SelectedPlace | null>(null)
const water = ref<NearbyWater>()
// A transient pin can never satisfy confirm() or change a saved selection.
const suggestionWater = ref<NearbyWater>()
const suggestionPin = computed(() => {
  const preview = suggestionWater.value
  return preview ? waterSelection(preview.point, preview.name, preview.nameUnavailable) : null
})
// Public geometry already verified in this map session, never a guessed POI.
// An inside-water tap has distance zero and does not need another network lookup.
const knownWaters: NearbyWater[] = []
const query = ref(''), focusedPlace = ref(''), places = ref<MapPlace[]>([]), searching = ref(false)
const recoveringSearch = ref(false)
const selecting = ref(false), locating = ref(false), hint = ref(''), searchHint = ref(''), searchIsLandmark = ref(false), surfaceError = ref('')
const pinDragging = ref(false)
// During a drop keep the visible pin under the finger. Only a verified result
// may replace the confirmed selection, including after a cancelled request.
const pendingDrop = ref<SelectedPlace | null>(null)
const movingPin = computed(() => selecting.value ? pendingDrop.value : null)
const threeDimensional=ref(false)
const dragHint = computed(() => {
  // #ifndef APP-ANDROID
  if (threeDimensional.value) return '切回 2D 可拖动标记微调位置'
  // #endif
  return undefined
})
const visible = ref(true), mapBusy = ref(true)
const mapAvailable = ref(false)
const zonesActive = computed(() => {
  // #ifdef APP-ANDROID || APP-HARMONY
  return visible.value && mapAvailable.value && !surfaceError.value
  // #endif
  // #ifndef APP-ANDROID || APP-HARMONY
  return visible.value
  // #endif
})
let gestureActive = false
const idleWaiters = new Set<() => void>()
function gestureChanged(active: boolean) {
  gestureActive = active
  if (!active) { idleWaiters.forEach(resolve => resolve()); idleWaiters.clear() }
}
function waitForMapIdle() {
  return gestureActive ? new Promise<void>(resolve => idleWaiters.add(resolve)) : Promise.resolve()
}
const size = ref({ width: uni.getWindowInfo().windowWidth, height: 320 })
const frameHeight = ref(Math.max(220, uni.getWindowInfo().windowHeight - 160))
const zones = ref<Zone[]>([]), bounds = ref<ZoneBounds | null>(null)
const zonePanel = ref<InstanceType<typeof MapZones>>()
const zoneFocus = ref<{ id: string; request: number } | null>(null)
function updateBounds(next: ZoneBounds) {
  // #ifdef APP-ANDROID || APP-HARMONY
  if (sameMapBounds(bounds.value, next)) return
  // #endif
  bounds.value = next
}
let zoneFocusRequestId = 0
function focusZone(id: string) {
  // #ifdef APP-ANDROID || APP-HARMONY
  interactMap()
  // #endif
  zoneFocus.value = { id, request: ++zoneFocusRequestId }
}
function openZonesList() {
  // #ifdef APP-ANDROID || APP-HARMONY
  interactMap()
  // #endif
  zonePanel.value?.openList()
}
// #ifdef APP-ANDROID || APP-HARMONY
const glass = useControlGlass()
const searchError = ref('')
let interruptedSearch = ''
function detailZoom(polygon?: MapPoint[][]) {
  if (!polygon?.[0]?.length) return 16
  const { west, east, south, north } = boundaryBounds({ type: 'Polygon', coordinates: polygon })
  const scale = Math.cos((south + north) * Math.PI / 360)
  const metres = 111320 * Math.max((east - west) * scale, north - south)
  return metres > 0 ? Math.min(18, Math.max(16, Math.ceil(Math.log2(156543.034 * scale * 48 / metres)))) : 16
}
// #endif
let fitSearchKeyboard = false
// #ifdef APP-HARMONY
const appearance = useAppearanceStore()
fitSearchKeyboard = true
// #endif
const searchSurfaceColor = computed(() => {
  // #ifdef APP-HARMONY
  return appearance.palette.paper
  // #endif
  // #ifndef APP-HARMONY
  return undefined
  // #endif
})
const searchPlaceholder = computed(() => {
  // #ifdef APP-ANDROID || APP-HARMONY
  return props.pick && !props.waterPick ? '搜索地点或地标' : '搜索城市或水域'
  // #endif
  // #ifndef APP-ANDROID || APP-HARMONY
  return '城市或水域'
  // #endif
})
const suggestions = computed(() => places.value.map(place => {
  let address = place.address
  // #ifdef APP-ANDROID || APP-HARMONY
  address = mapSuggestionAddress(place, places.value)
  // #endif
  return {
    id: place.id, label: place.name,
    description: [searchIsLandmark.value ? '相关地点' : '', address].filter(Boolean).join(' · ')
  }
}))
const waterCredit = computed(() => !!suggestionWater.value || water.value?.source === 'index' || water.value?.source === 'live' || zones.value.some(zone => !!zone.water_attribution))
// #ifdef APP-ANDROID || APP-HARMONY
const credits = computed(() => waterMapCredits((suggestionWater.value || water.value)?.source === 'live'))
async function openCredit(url: string) {
  try {
    await openExternalPage(url)
  } catch {
    hint.value = '暂时无法打开地图来源链接。'
  }
}
// #endif
const creditHeight = ref(0)
const windowBottom = ref(mapWindowBottomInset(uni.getWindowInfo()))
const windowHeight = ref(uni.getWindowInfo().windowHeight)
const showSelection = computed(() => mapAvailable.value && !movingPin.value && !!selected.value && !searching.value && !places.value.length)
const compactSelection = computed(() => windowHeight.value <= 650)
const shortLandscape = computed(() => {
  const width = size.value.width, height = windowHeight.value
  // #ifdef MP-WEIXIN
  return height <= 500 && width > height && width >= 500
  // #endif
  // #ifndef MP-WEIXIN
  return height <= 500 && width >= 640
  // #endif
})
const layout = computed(() => {
  let bottom = windowBottom.value
  let toolSize = 48
  let roundTools = false
  let start: string | undefined, end: string | undefined
  // #ifdef APP && VUE3-VAPOR
  start = systemInsets.value['--mobile-page-inset-left'] ?? '16px'
  end = systemInsets.value['--mobile-page-inset-right'] ?? '16px'
  bottom = Number.parseFloat(systemInsets.value['--mobile-safe-bottom'] || '') || 0
  // #endif
  // #ifdef APP-ANDROID || APP-HARMONY
  // The selection and the toolbar share the same target and gap as the H5 map.
  toolSize = Number.parseFloat(systemInsets.value['--mobile-target'] || '') || 44
  roundTools = glass.value
  // #endif
  const footer = mapFooterLayout(bottom, waterCredit.value, creditHeight.value)
  const sideWidth = showSelection.value && shortLandscape.value
    ? `${size.value.width / 2 - 56}px` : undefined
  let searchAside = props.pick && sideWidth
  // #ifdef MP-WEIXIN
  searchAside = sideWidth
  // #endif
  return {
    search: searchAside
      ? { left: 'auto', right: end || 'var(--fishing-page-end)', width: sideWidth, top: '6px' }
      : start && end ? { left: start, right: end, top: '6px' } : undefined,
    recovery: start && end ? { paddingLeft: start, paddingRight: end, paddingBottom: Math.max(12, bottom) + 'px' } : undefined,
    controls: {
      right: end, bottom: footer.controls + 'px',
      // #ifdef MP-WEIXIN
      flexDirection: shortLandscape.value ? 'row' as const : undefined,
      // #endif
    },
    roundTools,
    selection: { left: start, right: sideWidth ? 'auto' : end ? Number.parseFloat(end) + toolSize + 8 + 'px' : undefined, width: sideWidth, bottom: footer.canvas + footer.selection + 'px' },
    canvas: { bottom: footer.canvas + 'px' },
    credit: {
      bottom: footer.edge + 'px',
      // #ifdef APP-ANDROID || APP-HARMONY
      maxWidth: Math.max(0, Math.floor(size.value.width) - 72) + 'px'
      // #endif
    }
  }
})
const status = computed(() => selecting.value ? (props.pick && !props.waterPick ? '正在识别地点…' : '正在识别水域…') : locating.value ? '正在定位…' : hint.value || (selected.value ? '' : props.waterPick || !props.pick ? '拖动或缩放地图，点按要选择的水面。' : '拖动或缩放地图，点按要选择的位置。'))
let disposed = false, revision = 0, searchRevision = 0, placePreviewRevision = 0
let initialState: 'waiting' | 'running' | 'done' = 'waiting', initialRevision = 0
// #ifdef APP-ANDROID
let checkedMapPermission = false
// #endif
// Both interactive engines use their native camera; no static-image zoom conversion.
const waterFocusZoom = 15
const current = (version: number) => !disposed && visible.value && version === revision
function clearSelection() { pendingDrop.value = null; suggestionWater.value = undefined; selected.value = null; positionMarker.value = null; water.value = undefined }
function interacted() { initialState = 'done'; initialRevision++ }
function measure() {
  void nextTick(() => {
    const selector = uni.createSelectorQuery().in(scope)
    selector.select('.mini-water-map').boundingClientRect()
    selector.select('.mini-water-map__canvas').boundingClientRect()
    selector.select('.mini-water-map__water-credit').boundingClientRect()
    selector.exec(([frame, canvas, credit]) => {
      if (disposed || !frame || !canvas) return
      const windowInfo = uni.getWindowInfo()
      windowHeight.value = windowInfo.windowHeight
      const height = Math.max(0, Math.floor(windowInfo.windowHeight - frame.top))
      const nextBottom = mapWindowBottomInset(windowInfo), nextCredit = waterCredit.value ? Math.ceil(credit?.height ?? 0) : 0
      if (height !== frameHeight.value || nextBottom !== windowBottom.value || nextCredit !== creditHeight.value) {
        frameHeight.value = height
        windowBottom.value = nextBottom
        creditHeight.value = nextCredit
        measure()
        return
      }
      const width = Math.round(canvas.width), heightPx = Math.round(canvas.height)
      if (width > 0 && heightPx > 0 && (width !== size.value.width || heightPx !== size.value.height))
        size.value = { width, height: heightPx }
    })
  })
}
async function selectPoint(point: MapPoint, action: 'tap' | 'drag' | 'location' | 'search' = 'tap', { tapRadius, place }: { tapRadius?: number; place?: MapPlace } = {}) {
  if (!validCoordinates(...point) || !auth.requireLogin()) return
  const version = ++revision
  const dragging = action === 'drag' && selected.value?.kind === 'water'
  traceMap('select-start', { action, version, tapRadius, zoom: viewportScale.value })
  placePreviewRevision++
  if (dragging && selected.value) {
    pendingDrop.value = { ...selected.value, longitude: point[0], latitude: point[1] }
  } else clearSelection()
  hint.value = ''; selecting.value = true
  try {
    if (props.pick && !props.waterPick) {
      const label = place ?? await lookupMapRegion(...point).then(region => ({
        name: [region.city, region.district].filter(Boolean).join(' '), adcode: region.adcode
      })).catch(() => undefined)
      await waitForMapIdle()
      if (!current(version)) return
      selected.value = placeSelection(point, label)
    } else {
      const manual = action === 'tap' || action === 'drag'
      const radius = manual ? tapRadius ?? waterTapRadiusM(point[1], viewportScale.value, 160) : 2000
      const known = manual && knownWaters.find(item => item.name && item.polygon && containsWaterPoint(point, item.polygon))
      const result = known ? { ...known, point, distance: 0 } : await resolveNearbyWater(point, radius, searchMapWaterPlaces)
      await waitForMapIdle()
      traceMap('select-result', { action, version, current: current(version), found: !!result, distance: result?.distance, geometry: !!result?.polygon || !!result?.line })
      if (!current(version)) return
      if (!result) {
        if (!dragging) focusedPlace.value = ''
        hint.value = dragging ? '附近未识别到水域，已恢复原选点。' : '附近未识别到水域，请放大后点按水面，或搜索水域名称。'
        return
      }
      if (!known && result.polygon && result.name) {
        knownWaters.unshift(result)
        if (knownWaters.length > 8) knownWaters.pop()
      }
      water.value = result
      selected.value = waterSelection(result.point, result.name, result.nameUnavailable)
      if (result.nameUnavailable) hint.value = '水域名称暂未识别，可重新点选或保存时填写名称。'
      let zoom = 16
      // #ifdef APP-ANDROID || APP-HARMONY
      if (action === 'tap' && viewportScale.value < 14) zoom = detailZoom(result.polygon)
      // #endif
      // Match H5: move to the nearest actual water, retaining the user's detail
      // zoom unless this was a city-level overview. Gesture reads never drive this.
      if (action !== 'drag') moveCamera({ longitude: result.point[0], latitude: result.point[1] },
        action === 'tap' ? (viewportScale.value < 14 ? zoom : viewportScale.value) : waterFocusZoom,
        action === 'tap' && viewportScale.value >= 14)
    }
    if (selected.value) query.value = ''
    focusedPlace.value = selected.value?.name || ''
  } catch (error) {
    traceMap('select-error', { action, version, current: current(version) })
    if (current(version)) {
      if (!dragging) focusedPlace.value = ''
      hint.value = errorText(error)
    }
  } finally {
    if (current(version)) { pendingDrop.value = null; selecting.value = false; locating.value = false; measure() }
  }
}
function tapMap(event: { longitude: number; latitude: number; radius: number }) {
  interacted()
  const { longitude, latitude } = event
  dismissSearch()
  if (typeof longitude === 'number' && typeof latitude === 'number') void selectPoint([longitude, latitude], 'tap', { tapRadius: event.radius })
}
function dragPin(active: boolean) {
  pinDragging.value = active
  if (!active) return
  // Keep the pin and outline visible under the finger, but invalidate older work.
  interacted(); revision++; placePreviewRevision++; dismissSearch()
  selecting.value = locating.value = false; hint.value = ''
}
function dropPin(event: { longitude: number; latitude: number; radius: number }) {
  void selectPoint([event.longitude, event.latitude], 'drag', { tapRadius: event.radius })
}
function interactMap() {
  // Only a committed tap or meaningful native movement cancels older work.
  interacted(); revision++; placePreviewRevision++; dismissSearch()
  selecting.value = locating.value = false; hint.value = ''
  // #ifndef APP-ANDROID || APP-HARMONY
  clearSelection()
  // #endif
}
async function position() {
  if (locating.value || !auth.requireLogin()) return
  interacted(); dismissSearch()
  const version = ++revision
  clearSelection(); hint.value = ''; locating.value = true; selecting.value = false
  try {
    const point = await captureEntryLocation()
    if (!current(version)) return
    await focusDevicePoint(point)
  } catch (error) { if (current(version)) hint.value = errorText(error) }
  finally { if (!disposed && visible.value && (version === revision || !selecting.value)) locating.value = false }
}
async function focusDevicePoint(point: EntryLocation) {
  if (!validCoordinates(point.longitude, point.latitude)) throw new Error('暂时无法取得位置，请重新定位。')
  let overview = 11
  // #ifdef APP-ANDROID
  overview = 12
  // #endif
  moveCamera({ longitude: point.longitude, latitude: point.latitude }, point.coarse ? overview : waterFocusZoom)
  bounds.value = circleBounds({ ...center.value, radius_m: 5000 })
  if (props.pick && !props.waterPick) {
    // H5's general-place picker marks the device, but leaves the choice to the user.
    const label = point.coarse ? '当前位置附近' : '当前位置'
    positionMarker.value = { longitude: point.longitude, latitude: point.latitude, name: label, crs: 'GCJ-02', created_at: Date.now() }
    focusedPlace.value = label
    hint.value = '已定位到附近。请选点确认，不会自动保存或公开位置。'
    return
  }
  const version = revision + 1
  await selectPoint([point.longitude, point.latitude], 'location')
  if (current(version) && point.coarse && selected.value && !hint.value) hint.value = '大致定位，请核对水域。'
}
async function initializePosition() {
  // #ifdef APP-ANDROID || APP-HARMONY
  if (!zonesActive.value) return
  // #endif
  if (initialState !== 'waiting' || disposed || !visible.value || !auth.signedIn) return
  // An existing choice or input owns the map, including a result restored before readiness.
  if (selected.value || positionMarker.value || query.value.trim() || focusedPlace.value || places.value.length) {
    initialState = 'done'; return
  }
  const point = entryPosition.value
  // #ifdef APP-ANDROID
  // Entering from My bypasses nearby spots. As on H5, only restore a grant
  // that already exists. The entry watcher ignores fixes after a user gesture.
  if (!point && !checkedMapPermission) {
    checkedMapPermission = true
    const intent = initialRevision
    locating.value = true
    try { await restoreNearbyLocation() }
    finally {
      if (!disposed && intent === initialRevision && initialState === 'waiting') locating.value = false
    }
  }
  // #endif
  if (!point || !validCoordinates(point.longitude, point.latitude)) return
  initialState = 'running'
  const version = ++initialRevision
  const selectionVersion = ++revision
  locating.value = true
  try {
    // Native AMap reuses the authorized fix, as H5 does. Only the locate
    // button requests a fresh fix.
    let fresh = point
    // #ifndef APP-ANDROID || APP-HARMONY
    fresh = await captureEntryLocation()
    // #endif
    await waitForMapIdle()
    traceMap('first-location', { coarse: fresh.coarse, accuracyM: fresh.accuracyM, current: version === initialRevision && current(selectionVersion) })
    if (version !== initialRevision || !current(selectionVersion)) return
    await focusDevicePoint(fresh)
  } catch (error) {
    if (version === initialRevision && current(selectionVersion)) hint.value = errorText(error)
  } finally {
    if (version === initialRevision && initialState === 'running') { initialState = 'done'; locating.value = false }
  }
}
function editSearch(value: string) {
  // #ifdef APP-ANDROID || APP-HARMONY
  interruptedSearch = ''; recoveringSearch.value = false; searchError.value = ''
  // #endif
  interacted()
  query.value = value; focusedPlace.value = ''; searchRevision++; placePreviewRevision++; revision++
  places.value = []; searchHint.value = ''; hint.value = ''; searching.value = selecting.value = locating.value = false
  clearSelection()
}
function dismissSearch() {
  // #ifdef APP-ANDROID || APP-HARMONY
  interruptedSearch = ''; recoveringSearch.value = false; searchError.value = ''
  // #endif
  suggestionWater.value = undefined; searchRevision++; placePreviewRevision++; places.value = []; searching.value = false; searchHint.value = ''
}
async function search() {
  // A resolved label is a map selection, not a new query from the input watcher.
  if (focusedPlace.value || !query.value.trim() || !auth.signedIn) return
  // #ifdef APP-ANDROID || APP-HARMONY
  if (!zonesActive.value || searching.value) return
  searchError.value = ''
  recoveringSearch.value = interruptedSearch === query.value
  interruptedSearch = ''
  // #endif
  const version = ++searchRevision
  searching.value = true; searchHint.value = ''; searchIsLandmark.value = false
  try {
    const waterMode = !props.pick || props.waterPick
    let result = await searchMapPlaces(query.value, '', 1, waterMode ? 'water' : 'all')
    if (disposed || !visible.value || version !== searchRevision) return
    const noWater = waterMode && !result.items.length && !result.hasMore
    if (noWater) result = await searchMapPlaces(query.value, '')
    if (!disposed && visible.value && version === searchRevision) {
      places.value = result.items
      searchIsLandmark.value = noWater && !!result.items.length
      searchHint.value = !result.items.length ? '没有找到地点，试试附近的桥、公园或补充城市名。'
        : noWater ? '未找到同名水域，以下是相关地点。' : ''
    }
  } catch (error) {
    if (version !== searchRevision) return
    // #ifdef APP-ANDROID || APP-HARMONY
    searchError.value = errorText(error)
    // #endif
    // #ifndef APP-ANDROID || APP-HARMONY
    searchHint.value = errorText(error)
    // #endif
  }
  finally { if (version === searchRevision) searching.value = false }
}
async function previewPlace(id: string) {
  if (props.pick) return
  // #ifdef APP-ANDROID || APP-HARMONY
  if (recoveringSearch.value) return
  // #endif
  const place = places.value.find(item => item.id === id)
  if (!place || !validCoordinates(place.longitude, place.latitude) || !visible.value) return
  const previewVersion = ++placePreviewRevision, searchVersion = searchRevision, selectionVersion = revision
  const isCurrent = () => !disposed && visible.value && previewVersion === placePreviewRevision &&
    searchVersion === searchRevision && selectionVersion === revision && places.value.some(item => item.id === id)
  try {
    // Match H5's quiet, local preview. Committing a result below verifies live geometry/names.
    const result = await resolveNearbyWater([place.longitude, place.latitude], 2000)
    if (!isCurrent() || !result) return
    // #ifdef APP-ANDROID || APP-HARMONY
    suggestionWater.value = result
    // #endif
    // #ifndef APP-ANDROID || APP-HARMONY
    water.value = result
    selected.value = waterSelection(result.point, result.name, result.nameUnavailable)
    // #endif
    moveCamera({ longitude: result.point[0], latitude: result.point[1] }, waterFocusZoom)
  } catch { /* A suggestion preview must not interrupt text search. */ }
}
function choosePlace(id: string) {
  const place = places.value.find(item => item.id === id)
  if (!place || !validCoordinates(place.longitude, place.latitude) || !auth.requireLogin()) return
  interacted()
  dismissSearch()
  // Once a result replaces the input, a later map miss must not run that old search again.
  query.value = ''
  focusedPlace.value = place.name
  moveCamera({ longitude: place.longitude, latitude: place.latitude }, props.pick && !props.waterPick ? 14 : waterFocusZoom)
  void selectPoint([place.longitude, place.latitude], 'search', { place })
}
function panMap(point: { longitude: number; latitude: number }) {
  // Native viewport observations are not navigation commands. In particular an
  // end notification must not cancel a water lookup started by the following tap.
  viewportCenter.value = point
}
function confirm() {
  if (!props.pick || !selected.value || pinDragging.value || selecting.value || locating.value || mapBusy.value || !mapAvailable.value || !props.requestId || !auth.signedIn) return
  returnMapSelection(props.requestId, selected.value, message => { hint.value = message })
}
onMounted(() => {
  measure()
  // #ifndef APP-ANDROID || APP-HARMONY
  bounds.value = circleBounds({ ...center.value, radius_m: initial ? 5000 : 500000 })
  // #endif
  // #ifndef APP && VUE3-VAPOR
  uni.onWindowResize(measure)
  // #endif
  void initializePosition()
})
onHide(() => {
  // #ifdef APP-ANDROID || APP-HARMONY
  if (searching.value && !focusedPlace.value) interruptedSearch = query.value
  // #endif
  suggestionWater.value = undefined
  visible.value = false; revision++; searchRevision++; placePreviewRevision++
  pinDragging.value = false
  gestureChanged(false)
  if (initialState === 'running') { initialState = 'waiting'; initialRevision++ }
  selecting.value = locating.value = searching.value = false
})
onShow(() => { visible.value = true; measure(); void initializePosition() })
onUnmounted(() => {
  disposed = true; revision++; searchRevision++; placePreviewRevision++; initialRevision++; gestureChanged(false)
  // #ifndef APP && VUE3-VAPOR
  uni.offWindowResize(measure)
  // #endif
})
// #ifdef APP && VUE3-VAPOR
watch(systemInsets, measure, { flush: 'post' })
// #endif
watch([selected, status, waterCredit], measure, { flush: 'post' })
watch([entryPosition, signedIn], () => { void initializePosition() }, { flush: 'post' })
// #ifdef APP-ANDROID || APP-HARMONY
watch(zonesActive, active => {
  if (!active) return
  if (interruptedSearch && interruptedSearch === query.value) void search()
  else void initializePosition()
}, { flush: 'post' })
watch(surfaceError, message => {
  if (!message) return
  revision++; initialRevision++
  selecting.value = locating.value = false
  gestureChanged(false)
  dismissSearch()
  clearSelection()
  focusedPlace.value = hint.value = ''
})
// #endif
</script>

<template>
  <view class="mini-water-map" :style="{ height: frameHeight + 'px' }">
    <view v-if="!surfaceError" class="mini-water-map__search" :style="layout.search">
      <MobileSearch v-if="signedIn" :model-value="focusedPlace || query" name="water-map-search" liquid label="搜索高德地点" :placeholder="searchPlaceholder" :harmony-surface-color="searchSurfaceColor"
        :fit-keyboard="fitSearchKeyboard" :clear-focus-active="zonesActive && signedIn"
        action-label="" :live="!focusedPlace" :auto-select-first="!focusedPlace && !recoveringSearch" suggestion-icon="location-fill"
        :maxlength="80" :suggestions="suggestions" :suggestion-status="searching ? '' : searchHint"
        :loading="mapBusy || searching || selecting || locating" :disabled="!zonesActive"
        :loading-label="searching ? '正在查找城市或水域' : locating ? '正在定位' : mapBusy ? '正在加载地图' : status"
        floating-suggestions @update:model-value="editSearch" @search="search" @select="choosePlace" @preview="previewPlace" @dismiss="dismissSearch" />
      <template v-else>
        <!-- #ifdef APP-ANDROID || APP-HARMONY -->
        <view role="button" aria-label="登录后搜索地点" @click="auth.requireLogin()">
          <MobileSearch native-trigger aria-hidden="true" model-value="" name="water-map-search" liquid
            label="登录后搜索地点" :placeholder="searchPlaceholder" :harmony-surface-color="searchSurfaceColor"
            action-label="" floating-suggestions />
        </view>
        <!-- #endif -->
        <!-- #ifndef APP-ANDROID || APP-HARMONY -->
        <MobileAction class="secondary" @click="auth.requireLogin()">登录后搜索地点</MobileAction>
        <!-- #endif -->
      </template>
      <!-- #ifdef APP-ANDROID || APP-HARMONY -->
      <view v-if="searchError" class="mini-water-map__hint mini-water-map__error" role="alert">
        <text class="mini-water-map__message">{{ searchError }}</text>
        <MobileAction class="text-action" @click="search()">重试</MobileAction>
      </view>
      <!-- #endif -->
      <text v-if="hint" class="mini-water-map__hint" role="status">{{ hint }}</text>
    </view>
    <view v-else class="mini-water-map__recovery" :style="layout.recovery">
      <WaterMapUnavailable :message="surfaceError" :signed-in="signedIn" :retryable="surface?.canRetry !== false" @retry="surface?.retry()"
        @static-search="$emit('staticSearch', query)" />
    </view>
    <view class="mini-water-map__canvas" :style="layout.canvas">
      <NativeWaterMap ref="surface" :center="center" :zoom="scale" :camera-request="cameraRequest" :size="size" :active="visible" :selected="suggestionPin || movingPin || selected || positionMarker" :water="water" :zones="zones" :operation-pending="selecting || locating" :three-dimensional="threeDimensional"
        :overview="!initial && cameraRequest === 0 && !query && !searching"
        :static-pin="!!suggestionPin || !!positionMarker" :selected-zone="zoneFocus?.id"
        @interact="interactMap" @point="tapMap" @bounds="updateBounds" @busy="mapBusy = $event" @available="mapAvailable = $event" @zoom="viewportScale = $event"
        @pan="panMap" @gesture="gestureChanged" @pin-drag="dragPin" @pin-drop="dropPin" @pin-error="hint = $event" @zone="focusZone" @failure="surfaceError = $event" />
      <MobileGlassToolbar v-if="mapAvailable" vertical label="地图工具" class="mini-water-map__controls" :style="layout.controls">
        <MobileAction class="mini-water-map__control mini-water-map__control--first" variant="icon" glass-material="clear"
          :native-round-icon="layout.roundTools" :class="{ 'mini-water-map__control--glass': layout.roundTools }"
          :aria-label="threeDimensional ? '切换二维地图' : '切换三维地图'" :aria-pressed="threeDimensional"
          :disabled="pinDragging" @click="threeDimensional = !threeDimensional">
          <text class="mini-water-map__control-label">{{ threeDimensional ? '2D' : '3D' }}</text>
        </MobileAction>
        <MobileAction class="mini-water-map__control" variant="icon" glass-material="clear"
          :native-round-icon="layout.roundTools" :class="{ 'mini-water-map__control--glass': layout.roundTools }"
          aria-label="地图内禁钓区域" @click="openZonesList">
          <MobileIcon name="shield" :size="22" color="var(--ink)" />
        </MobileAction>
        <MobileAction class="mini-water-map__control" variant="icon" glass-material="clear"
          :native-round-icon="layout.roundTools" :class="{ 'mini-water-map__control--glass': layout.roundTools }"
          :aria-label="locating ? '定位中' : pick && !waterPick ? '回到当前位置' : '定位附近水域'"
          :disabled="locating" @click="position">
          <MobileIcon name="locate" :size="22" color="var(--ink)" />
        </MobileAction>
      </MobileGlassToolbar>
      <MapZones ref="zonePanel" class="mini-water-map__zones" :bounds="bounds" :active="zonesActive" :focus-request="zoneFocus" @overlays="zones = $event" />
    </view>
    <view v-if="showSelection && selected" class="mini-water-map__selection" :style="layout.selection">
      <WaterMapSelection :selected="selected" :pick="pick" :water-pick="waterPick" :compact="compactSelection"
        :drag-hint="dragHint"
        :disabled="pinDragging || selecting || locating || mapBusy || !mapAvailable || !requestId"
        @confirm="confirm" />
    </view>
    <!-- #ifdef APP-ANDROID || APP-HARMONY -->
    <view v-if="mapAvailable && waterCredit" class="mini-water-map__water-credit" :style="layout.credit">
      <text v-for="credit in credits" :key="credit.url" class="mini-water-map__source" role="link"
        @click.stop="openCredit(credit.url)">{{ credit.label }}</text>
    </view>
    <!-- #endif -->
    <!-- #ifndef APP-ANDROID || APP-HARMONY -->
    <text v-if="mapAvailable && waterCredit" class="mini-water-map__water-credit" :style="layout.credit">© OpenStreetMap</text>
    <!-- #endif -->
    <text v-if="!surfaceError" class="mini-water-map__announcement" role="status">{{ status }}</text>
  </view>
</template>

<style scoped>
.mini-water-map { position: relative; flex: 1; min-width: 0; /* #ifndef APP && VUE3-VAPOR */
isolation: isolate;
/* #endif */ overflow: hidden; }
.mini-water-map__search { position: absolute; z-index: 130; top: var(--fishing-page-top); overflow: visible; /* #ifndef APP && VUE3-VAPOR */
inset-inline: var(--fishing-page-start) var(--fishing-page-end);
/* #endif */ --mobile-search-selection: var(--lake-soft); }
.mini-water-map__recovery {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 120;
  display: flex;
  flex-direction: column;
  padding: 12px var(--fishing-page-end, 12px) 12px var(--fishing-page-start, 12px);
  background: var(--mist);
}
.mini-water-map__canvas { position: absolute; left: 0; top: 0; right: 0; overflow: hidden; background: var(--mist); }
.mini-water-map__selection { position: absolute; z-index: 101; /* #ifndef APP && VUE3-VAPOR */
inset-inline-start: var(--fishing-page-start);
/* #endif */ /* #ifndef APP && VUE3-VAPOR */
inset-inline-end: calc(var(--fishing-page-end) + var(--fishing-target) + var(--fishing-gap-small));
/* #endif */ max-width: 420px; }
.mini-water-map__controls { position: absolute; z-index: 100; right: var(--fishing-page-end); display: flex; flex-direction: column; /* #ifndef APP && VUE3-VAPOR */
gap: var(--fishing-gap-small);
/* #endif */ }
.mini-water-map__control { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; min-height: 48px; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--fishing-control-radius); background: var(--paper); color: var(--ink); box-shadow: 0 1px 6px #0002; }
.mini-water-map__water-credit { position: absolute; z-index: 1; left: 4px; /* #ifndef APP && VUE3-VAPOR */
max-width: calc(100% - 100px);
/* #endif */ padding: 0 3px; background: var(--paper); color: var(--muted); font-size: var(--mobile-type-caption, 12px); line-height: 1.3; }
.mini-water-map__hint { display: block; margin-top: var(--fishing-gap-small); padding: 10px 12px; border-radius: 12px; background: var(--paper); color: var(--ink); font-size: var(--fishing-label-size); /* #ifndef APP && VUE3-VAPOR */
overflow-wrap: anywhere;
/* #endif */ }
.mini-water-map__announcement { position: absolute; width: 1px; height: 1px; /* #ifndef APP && VUE3-VAPOR */
clip-path: inset(50%);
/* #endif */ overflow: hidden; white-space: nowrap; }
/* #ifndef APP && VUE3-VAPOR */
@media (orientation: landscape) and (max-height: 500px) { .mini-water-map__search { --mobile-search-suggestions-height: 38vh; } }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
/* Vapor can paint native text outside the clipped 1px live region. */
.mini-water-map__announcement { color: transparent; font-size: 1px; }
.mini-water-map { display: flex; flex-direction: column; }
.mini-water-map__controls { display: flex; flex-direction: column; }
.mini-water-map__control { margin-top: var(--fishing-gap-small, 8px); }
.mini-water-map__control--first { margin-top: 0; }
.mini-water-map__control-label { color: var(--ink); font-size: var(--fishing-text-size); line-height: 1.25; }
/* #endif */
/* #ifdef APP-ANDROID || APP-HARMONY */
.mini-water-map__water-credit { display: flex; flex-direction: row; flex-wrap: wrap; padding: 0 1px; }
.mini-water-map__source { padding: 0 3px; color: var(--ink); font-size: var(--mobile-type-caption, 12px); line-height: 1.3; text-decoration-line: underline; }
.mini-water-map__control {
  width: var(--fishing-target, 44px);
  height: var(--fishing-target, 44px);
  min-height: var(--fishing-target, 44px);
}
.mini-water-map__control--glass { border-radius: 999px; border-width: 0; }
.mini-water-map__error { display: flex; flex-direction: row; align-items: center; }
.mini-water-map__message { flex: 1; min-width: 0; color: var(--ink); font-size: var(--fishing-label-size); }
/* Keep MapZones' native retry row below the floating search control. */
.mini-water-map__zones { top: 62px; }
/* #endif */
</style>
