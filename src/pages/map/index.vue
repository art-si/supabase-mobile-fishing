<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { computed, ref, watch, watchPostEffect, type ComponentPublicInstance } from 'vue'
import { onLoad, onReady, onUnload } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import MobileGlassToolbar from '@mobile-core/components/MobileGlassToolbar.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
// #ifdef MP-WEIXIN || APP
import MiniWaterMap from './modules/MiniWaterMap.vue'
// #endif
import WaterMapUnavailable from './modules/WaterMapUnavailable.vue'
import WaterMapSelection from './modules/WaterMapSelection.vue'
import MapZones from '@/components/location/MapZones/index.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
// #ifdef H5
import MobileMap from '@mobile-core/components/MobileMap.vue'
import { mapFooterLayout } from '@mobile-core/map-footer-layout'
import {
  bindMapPinDrag,
  createMapPin,
  createMapImagePin,
  type MapFence,
  type MapPoint,
  type MobileMapInstance,
  type MobileMapSdk
} from '@mobile-core/map'
import noFishingPin from '@/assets/brand/no-fishing-pin.png'
// #endif
import { boundaryAnchor, boundaryBounds, boundaryPaths } from '@/utils/map/zones/zone-geometry'
import { useAppearanceStore } from '@/stores/appearance'
import { zoneSourceLabels, type Zone, type ZoneBounds } from '@/utils/map/zones/zones'
import { errorText, validCoordinates } from '@/utils/shared/rules'
import { MapLoadTimeout } from '@mobile-core/map'
import { unknownErrorMessage } from '@/utils/account/user-errors'
import { sameMapBounds } from '@/utils/map/spots/map-spots'
import { useAuthStore } from '@/stores/auth'
import { appForeground } from '@/stores/entry/app-activity'
import { usePageActivity } from '@mobile-core/page-activity'
import { returnMapSelection, type SelectedPlace } from '@/utils/platform/map/map-navigation'
import { placeSelection, waterSelection, waterMapCredits } from '@/utils/map/map'
import type { EntryLocation } from '@/utils/platform/map/entry-location'
// #ifdef H5
import { config } from '@/config/index'
import { readEntryPermission } from '@/utils/platform/map/entry-location'
import { entryPosition } from '@/stores/entry/entry-location'
import { useMapPlaceSearch } from '../../composables/useMapPlaceSearch'
import {
  loadAmap,
  searchPlaces,
  suggestPlaces,
  locate,
  nearbyWaterPlaces,
  reverseGeocode,
  reversePlaceName,
  type AmapMap,
  type PlaceSuggestion
} from '@/utils/platform/map/amap'
import { waterTapRadiusM } from '@/utils/reports/water-geometry'
import { resolveNearbyWater, type NearbyWater } from '@/api/map/nearby-water'
// #endif
const auth = useAuthStore(),
  pageOptionsReady = ref(false),
  pick = ref(false),
  waterPick = ref(false),
  requestId = ref(''),
  error = ref(''),
  loading = ref(false),
  mapReady = ref(false),
  query = ref(''),
  focusedPlace = ref(''),
  selected = ref<SelectedPlace | null>(null),
  locationHint = ref(''),
  waterAttribution = ref<'index' | 'live' | ''>(''),
  zoneAttribution = ref(false),
  locating = ref(false)
// #ifdef H5
const placeSearch = useMapPlaceSearch({ searchPlaces, suggestPlaces })
const { results, suggestions, searchHint, searchError, searchLoading, allowAutoPreview } = placeSearch
// #endif
const appearance = useAppearanceStore()
const placePick = computed(() => pick.value && !waterPick.value)
function openStaticSearch(currentQuery?: string) {
  const keyword = (typeof currentQuery === 'string' ? currentQuery : query.value).trim().slice(0, 80)
  const url = `/pages/map/Search?pick=${pick.value ? '1' : '0'}&requestId=${encodeURIComponent(requestId.value)}${waterPick.value ? '&context=water' : ''}${keyword ? `&query=${encodeURIComponent(keyword)}` : ''}`
  uni.redirectTo({
    url,
    fail: () => showMobileNotice({ title: '无法打开地点搜索，请重试。', icon: 'none' })
  })
}
const waterLookupHint = '正在查找附近水域…'
const waterTapPixels = 160
const fences = ref<MapFence[]>([])
const mapPanel = ref<InstanceType<typeof MobileMap>>()
// Start with an area overview until the device supplies its actual position.
const overview = { center: [104, 34], zoom: 4, viewMode: '3D', pitch: 0, rotateEnable: false }
const threeDimensional = ref(false), perspectiveAvailable = ref(false)
function togglePerspective() {
  // #ifdef H5
  if (!perspectiveAvailable.value || !map?.setPitch || !map.getPitch || pinDragging.value) return
  map.setPitch(threeDimensional.value ? 0 : 40, true)
  threeDimensional.value = map.getPitch() > 0
  // #endif
}
const zonesActive = ref(false)
let pageVisible = false, ready = false
const zonePanel = ref<InstanceType<typeof MapZones>>()
// #ifdef H5
const searchStack = ref<HTMLElement | ComponentPublicInstance>()
const waterCredit = ref<HTMLElement>()
const pinDragging = ref(false)
let cancelPinDrag: (() => void) | undefined
const creditHeight = ref(0)
const showWaterCredit = computed(() => !!(waterAttribution.value || zoneAttribution.value) && mapReady.value && !loading.value && !error.value)
const footerLayout = computed(() => mapFooterLayout(0, showWaterCredit.value, creditHeight.value))
watchPostEffect(cleanup => {
  const credit = waterCredit.value
  const measure = () => { creditHeight.value = credit?.offsetHeight ?? 0 }
  measure()
  if (!credit || typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(measure)
  observer.observe(credit)
  cleanup(() => observer.disconnect())
})
watchPostEffect(cleanup => {
  const element = searchStack.value instanceof HTMLElement ? searchStack.value : searchStack.value?.$el
  if (!(element instanceof HTMLElement)) return
  element.addEventListener('focusin', activateSearch)
  element.addEventListener('click', activateSearch)
  element.addEventListener('keydown', preserveSearchValue, true)
  cleanup(() => {
    element.removeEventListener('focusin', activateSearch)
    element.removeEventListener('click', activateSearch)
    element.removeEventListener('keydown', preserveSearchValue, true)
  })
})
// #endif
const zoneBounds = ref<ZoneBounds | null>(null),
  zoneFocusRequest = ref<{ id: string; request: number } | null>(null)
let zoneFocusRequestId = 0
function focusZone(id: string) {
  zoneFocusRequest.value = { id, request: ++zoneFocusRequestId }
}
let disposed = false,
  selectionVersion = 0,
  locationVersion = 0,
  placePreviewVersion = 0
// #ifdef H5
let map: AmapMap | undefined,
  mapSdk: MobileMapSdk | undefined,
  marker: InstanceType<Awaited<ReturnType<typeof loadAmap>>['Marker']> | undefined,
  locationMarker: InstanceType<Awaited<ReturnType<typeof loadAmap>>['Marker']> | undefined
let selectedWaterOverlay: unknown
const spotPins = new Map<string, {
  marker: InstanceType<MobileMapSdk['Marker']>
  button: HTMLButtonElement
  point: MapPoint
}>()
// #endif
onLoad((options) => {
  pick.value = options?.pick === '1'
  waterPick.value = pick.value && (options?.context === 'water' || options?.context === 'post')
  requestId.value = options?.requestId || ''
  // Native children can mount before this page receives its route options.
  // Start location lookup only after the requested picker mode is known.
  pageOptionsReady.value = true
})
onReady(() => {
  ready = true
})
// A route can remain mounted while the whole app goes to the background.
usePageActivity(appForeground, () => {
  zonesActive.value = true
  pageVisible = true
  updateZoneViewport()
  // #ifdef H5
  if (ready && !mapReady.value && !loading.value) init()
  void placeSearch.resume()
  // #endif
}, () => {
  zonesActive.value = false
  pageVisible = false
  locationVersion++
  selectionVersion++
  // #ifdef H5
  cancelPinDrag?.()
  pinDragging.value = false
  placePreviewVersion++
  placeSearch.suspend()
  // #endif
  if (locating.value || locationHint.value === waterLookupHint) locationHint.value = ''
  locating.value = false
})
onUnload(() => {
  disposed = true
  selectionVersion++
  locationVersion++
  // #ifdef H5
  cancelPinDrag?.()
  cancelPinDrag = undefined
  placeSearch.dismiss()
  map = undefined
  mapSdk = undefined
  selectedWaterOverlay = undefined
  spotPins.clear()
  // #endif
})
watch(
  () => auth.context,
  () => {
    selectionVersion++
    locationVersion++
    selected.value = null
    query.value = ''
    focusedPlace.value = ''
    locationHint.value = ''
    waterAttribution.value = ''
    zoneAttribution.value = false
    locating.value = false
    error.value = ''
    loading.value = false
    mapReady.value = false
    requestId.value = ''
    // Recreate the map so the previous account’s center and area details disappear.
    // #ifdef H5
    cancelPinDrag?.()
    cancelPinDrag = undefined
    dismissSearch()
    map = undefined
    mapSdk = undefined
    spotPins.clear()
    marker = undefined
    locationMarker = undefined
    selectedWaterOverlay = undefined
    fences.value = []
    zoneBounds.value = null
    zoneFocusRequest.value = null
    // #endif
  },
  { flush: 'sync' }
)
function interacted() {
  placePreviewVersion++
  locationVersion++
  locationHint.value = ''
  locating.value = false
}
function mapInteracted() {
  dismissSearch()
  interacted()
}
function openZonesList() {
  interacted()
  zonePanel.value?.openList()
}
function editSearch(value: string) {
  if (!focusedPlace.value && query.value.trim() === value.trim()) {
    query.value = value
    return
  }
  focusedPlace.value = ''
  query.value = value
  interacted()
  dismissSearch()
  if (placePick.value) clearPlacePick()
  else clearWaterSelection()
}
function clearPlacePick() {
  selectionVersion++
  selected.value = null
  // #ifdef H5
  if (marker) map?.remove(marker)
  marker = undefined
  // #endif
}
function clearWaterSelection() {
  if (placePick.value) return
  selected.value = null
  // #ifdef H5
  pinDragging.value = false
  cancelPinDrag?.()
  cancelPinDrag = undefined
  if (locationMarker) map?.remove(locationMarker)
  if (selectedWaterOverlay) map?.remove(selectedWaterOverlay)
  locationMarker = undefined
  selectedWaterOverlay = undefined
  waterAttribution.value = ''
  // #endif
}
// #ifdef H5
function activateSearch(event: Event) {
  const target = event.target
  if (!(target instanceof HTMLInputElement) || target.name !== 'map-search' ||
      !mapReady.value || searchLoading.value || results.value.length) return
  const keyword = (focusedPlace.value || query.value).trim()
  if (keyword) void search(keyword, false, true)
}
function preserveSearchValue(event: KeyboardEvent) {
  if (event.key === 'Escape' && event.target instanceof HTMLInputElement &&
      event.target.name === 'map-search' && (focusedPlace.value || results.value.length)) {
    event.preventDefault()
  }
}
// #endif
function dismissSearch() {
  placePreviewVersion++
  // #ifdef H5
  placeSearch.dismiss()
  // #endif
  if (locationHint.value === waterLookupHint) locationHint.value = ''
}
function init() {
  error.value = ''
  void mapPanel.value?.reload()
}
function mapCreated(instance: MobileMapInstance, sdk: MobileMapSdk) {
  // #ifdef H5
  cancelPinDrag?.()
  cancelPinDrag = undefined
  dismissSearch()
  selectionVersion++
  locationVersion++
  locating.value = false
  locationHint.value = ''
  focusedPlace.value = ''
  waterAttribution.value = ''
  zoneAttribution.value = false
  map = instance
  threeDimensional.value = false
  perspectiveAvailable.value = window.AMap?.Browser?.isWebGL !== false && !!map.setPitch && !!map.getPitch
  mapSdk = sdk
  selected.value = null
  spotPins.clear()
  marker = undefined
  locationMarker = undefined
  selectedWaterOverlay = undefined
  mapReady.value = true
  instance.on('complete', () => {
    if (disposed || map !== instance || !error.value) return
    error.value = ''
    mapReady.value = true
    if (pageVisible && entryPosition.value && !selected.value) void position(entryPosition.value)
  })
  map.on('dragend', updateZoneViewport)
  map.on('click', (event) => {
    if (disposed || map !== instance || !pageVisible) return
    mapInteracted()
    const point: MapPoint = [event.lnglat.getLng(), event.lnglat.getLat()]
    if (placePick.value) void selectPoint(...point)
    else {
      const version = locationVersion
      void focusNearbyWater(point, 'tap').catch(() => {
        if (pageVisible && map === instance && locationVersion === version) locationHint.value = '暂时无法显示附近水域。'
      })
    }
  })
  for (const event of ['moveend', 'zoomend', 'complete']) map.on(event, updateZoneViewport)
  map.on('resize', () => requestAnimationFrame(() => {
    if (map === instance && pageVisible) updateZoneViewport()
  }))
  updateZoneViewport()
  if (pageVisible) void position(entryPosition.value)
  // #endif
}
function mapFailed(cause: unknown) {
  dismissSearch()
  selectionVersion++
  clearWaterSelection()
  mapReady.value = false
  locationVersion++
  locating.value = false
  locationHint.value = ''
  focusedPlace.value = ''
  waterAttribution.value = ''
  // #ifdef H5
  if (!config.amapKey) {
    error.value = '当前版本未启用互动地图。'
    return
  }
  if (navigator.onLine === false) {
    error.value = '网络已断开，请联网后重新加载。'
    return
  }
  if (cause instanceof MapLoadTimeout) {
    error.value = cause.message
    return
  }
  // #endif
  const message = errorText(cause)
  error.value =
    message === unknownErrorMessage ? '地图服务暂时没有响应，请检查网络后重试。' : message
}
function updateZoneViewport() {
  // #ifdef H5
  if (!map) return
  const bounds = map.getBounds?.()
  if (bounds) {
    const sw = bounds.getSouthWest(),
      ne = bounds.getNorthEast()
    const nextBounds = {
      west: Math.max(-180, sw.getLng()),
      south: Math.max(-85, sw.getLat()),
      east: Math.min(180, ne.getLng()),
      north: Math.min(85, ne.getLat())
    }
    if (!sameMapBounds(zoneBounds.value, nextBounds)) {
      zoneBounds.value = nextBounds
    }
  }
  // #endif
}
function drawZoneOverlays(zones: Zone[]) {
  zoneAttribution.value = zones.some(zone => !!zone.water_source_url)
  fences.value = zones
    .filter((zone) => zone.boundary && zone.source !== 'spot')
    .map((zone) => ({
      id: zone.id,
      label: `查看禁钓区域：${zone.title}，${zoneSourceLabels[zone.source]}`,
      paths: boundaryPaths(zone.boundary),
      point: boundaryAnchor(zone.boundary!),
      dashed: zone.source !== 'official'
    }))
  // #ifdef H5
  drawSpotPins(zones)
  // #endif
}
// #ifdef H5
function drawSpotPins(zones: Zone[]) {
  const instance = map, sdk = mapSdk
  if (!instance || !sdk) return

  const visible = new Set<string>()
  for (const zone of zones) {
    if ((zone.source !== 'spot' && zone.boundary) || !validCoordinates(zone.longitude, zone.latitude)) continue
    visible.add(zone.id)
    const point: MapPoint = [zone.longitude, zone.latitude]
    const label = `查看禁钓点位：${zone.title}`
    const existing = spotPins.get(zone.id)
    if (existing) {
      if (point[0] !== existing.point[0] || point[1] !== existing.point[1]) {
        existing.marker.setPosition(point)
        existing.point = point
      }
      existing.button.setAttribute('aria-label', label)
      continue
    }

    const button = createMapImagePin(noFishingPin, label)
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      interacted()
      focusZone(zone.id)
    })
    const pin = new sdk.Marker({
      position: point, content: button, anchor: 'bottom-center', zIndex: 95, bubble: false
    })
    instance.add(pin)
    spotPins.set(zone.id, { marker: pin, button, point })
  }
  for (const [id, pin] of spotPins) {
    if (visible.has(id)) continue
    instance.remove(pin.marker)
    spotPins.delete(id)
  }
}
// #endif
async function selectPoint(longitude: number, latitude: number, place?: PlaceSuggestion) {
  if (!validCoordinates(longitude, latitude)) return
  const version = ++selectionVersion
  selected.value = placeSelection([longitude, latitude], place)
  // #ifdef H5
  const amap = await loadAmap()
  if (disposed || version !== selectionVersion) return
  const pin = createMapPin(selected.value.name)
  if (marker) {
    marker.setPosition([longitude, latitude])
    marker.setContent(pin)
  } else {
    marker = new amap.Marker({
      position: [longitude, latitude],
      content: pin,
      anchor: 'bottom-center',
      offset: new amap.Pixel(0, 0),
      zIndex: 120
    })
    map?.add(marker)
  }
  if (!place) {
    try {
      const label = await reverseGeocode([longitude, latitude])
      if (!disposed && version === selectionVersion && selected.value) {
        selected.value = placeSelection([longitude, latitude], { name: label })
        pin.setAttribute('aria-label', selected.value.name)
      }
    } catch {
      /* Coordinates remain usable when geocoder fails. */
    }
  }
  // #endif
}
// #ifdef H5
async function search(keyword = query.value, exact = false, activated = false) {
  if (disposed || (focusedPlace.value && !activated && !exact)) return
  placePreviewVersion++
  await placeSearch.run(keyword, exact ? 'exact' : placePick.value ? 'place' : 'water')
}
async function suggestionPoint(place: PlaceSuggestion): Promise<MapPoint | undefined> {
  if (validCoordinates(place.longitude, place.latitude)) return [place.longitude!, place.latitude!]
  const match = (await searchPlaces([place.address, place.name].filter(Boolean).join(' ')))
    .find(item => item.location)
  const longitude = match?.location.getLng(),
    latitude = match?.location.getLat()
  if (validCoordinates(longitude, latitude)) return [longitude!, latitude!]
}
async function previewPlace(id: string) {
  if (pick.value) return
  const version = ++placePreviewVersion
  const place = results.value.find((p) => p.id === id)
  if (!place || !pageVisible) return
  const current = () => !disposed && pageVisible && version === placePreviewVersion &&
    results.value.some((result) => result.id === id)
  try {
    const point = await suggestionPoint(place)
    if (!current() || !point) return
    await focusNearbyWater(point, 'preview', current)
  } catch {
    // Preview should not interrupt the current text search.
  }
}
async function choosePlace(id: string) {
  const place = results.value.find((p) => p.id === id)
  if (!place || !pageVisible || disposed) return
  interacted()
  clearWaterSelection()
  const current = placeSearch.beginSelection()
  if (!placePick.value) {
    try {
      const point = await suggestionPoint(place)
      if (!current()) return
      if (point) await focusNearbyWater(point, 'search', current)
      else searchHint.value = '未找到这个地点，请换个关键词。'
    } catch (cause) {
      if (current()) searchError.value = errorText(cause)
    }
    return
  }
  if (!validCoordinates(place.longitude, place.latitude)) {
    await search(place.name, true)
    return
  }
  const longitude = place.longitude!,
    latitude = place.latitude!
  map?.setCenter([longitude, latitude])
  map?.setZoom(14)
  dismissSearch()
  await selectPoint(longitude, latitude, place)
}
// #endif
async function position(initial?: EntryLocation | null) {
  // #ifdef H5
  const instance = map
  if (!instance || !mapReady.value || !pageVisible || locating.value) return
  if (pick.value) {
    dismissSearch()
    if (placePick.value) {
      clearPlacePick()
      focusedPlace.value = ''
    } else clearWaterSelection()
  }
  const version = ++locationVersion
  const current = () => !disposed && pageVisible && version === locationVersion && map === instance
  locating.value = true
  locationHint.value = ''
  try {
    // Opening the map passes the cached fix or null. Only the locate button
    // calls without an argument and may ask the user for a new permission.
    if (initial === null) {
      const permission = await readEntryPermission().catch(() => 'unavailable')
      if (!current() || permission !== 'granted') return
    }
    const { point, accuracyM } = initial
      ? { point: [initial.longitude, initial.latitude] as MapPoint, accuracyM: initial.accuracyM }
      : await locate()
    if (!current()) return
    if (!validCoordinates(...point)) throw new Error('暂时无法取得位置，可以搜索地点或手动选点')
    if (!placePick.value) {
      await focusNearbyWater(point, 'location', current, accuracyM)
      return
    }
    const amap = await loadAmap()
    if (!current()) return
    dismissSearch()
    instance.setCenter(point)
    instance.setZoom(accuracyM !== undefined && accuracyM >= 1000 ? 12 : 15)
    if (locationMarker) locationMarker.setPosition(point)
    else {
      locationMarker = new amap.Marker({
        position: point,
        title: '当前位置',
        content: createMapPin('当前位置'),
        anchor: 'bottom-center',
        offset: new amap.Pixel(0, 0),
        zIndex: 110
      })
      instance.add(locationMarker)
    }
    updateZoneViewport()
    locationHint.value = '已定位到附近。请选点确认，不会自动保存或公开位置。'
    if (typeof accuracyM === 'number' && accuracyM >= 100)
      locationHint.value = `定位误差约 ${Math.ceil(accuracyM)} 米。${locationHint.value}`
    void displayPositionName(point, '当前位置', current)
  } catch (e) {
    if (current()) locationHint.value = errorText(e)
  } finally {
    if (current()) locating.value = false
  }
  // #endif
}
// #ifdef H5
async function displayPositionName(point: MapPoint, fallback: string, isCurrent: () => boolean) {
  query.value = ''
  focusedPlace.value = fallback
  const name = await reversePlaceName(point).catch(() => '')
  if (name && isCurrent()) focusedPlace.value = name
}

function waterDetailZoom(polygon: MapPoint[][]) {
  const { west, east, south, north } = boundaryBounds({ type: 'Polygon', coordinates: polygon })
  const longitudeScale = Math.cos((south + north) * Math.PI / 360)
  const sizeM = 111320 * Math.max((east - west) * longitudeScale, north - south)
  const zoom = Math.ceil(Math.log2(156543.034 * longitudeScale * 48 / sizeM))
  return Math.min(18, Math.max(16, zoom))
}

async function focusNearbyWater(
  point: MapPoint,
  action: 'location' | 'tap' | 'drag' | 'preview' | 'search',
  isCurrent?: () => boolean,
  accuracyM?: number
) {
  const instance = map
  if (!instance || !validCoordinates(...point)) return
  const version = locationVersion
  const current = () =>
    !disposed && map === instance && pageVisible && version === locationVersion && (isCurrent?.() ?? true)
  if (!current()) return
  const previousSelection=selected.value
  if(action==='drag')selected.value=null
  else if (action !== 'preview') clearWaterSelection()
  const zoom = instance.getZoom()
  const overviewTap = action === 'tap' && zoom < 14
  const maxDistanceM = action === 'tap' || action === 'drag'
    ? waterTapRadiusM(point[1], zoom, waterTapPixels)
    : 2000
  let nearby: NearbyWater | undefined
  let indexUnavailable = false
  if (action !== 'preview') locationHint.value = waterLookupHint
  try {
    nearby = await resolveNearbyWater(point, maxDistanceM, action === 'preview' ? undefined : nearbyWaterPlaces)
  } catch {
    indexUnavailable = true
  }
  if (!current()) return
  // At close zoom levels, keep the shoreline within reach of the tap on screen.
  const withinTapReach = () => {
    if (action !== 'tap' && action !== 'drag' || !nearby || nearby.distance === 0) return true
    const tap = instance.lngLatToContainer(point)
    const water = instance.lngLatToContainer(nearby.point)
    return Math.hypot(tap.getX() - water.getX(), tap.getY() - water.getY()) <= waterTapPixels
  }
  if (!nearby || !withinTapReach()) {
    // Looking at a suggestion is not a decision to discard an existing pin.
    if (action === 'preview') return
    if(action==='drag' && previousSelection){
      selected.value=previousSelection
      locationMarker?.setPosition([previousSelection.longitude,previousSelection.latitude])
      locationHint.value='附近未识别到水域，已恢复原选点。'
      return
    }
    clearWaterSelection()
    focusedPlace.value = ''
    if (action === 'location') {
      instance.setCenter(point)
      instance.setZoom(accuracyM !== undefined && accuracyM >= 1000 ? 12 : 15)
      updateZoneViewport()
    }
    dismissSearch()
    locationHint.value = indexUnavailable
        ? '水域数据暂时无法读取，可重试或搜索地点。'
        : action === 'tap'
          ? '附近未识别到水域，可点按水面或搜索名称。'
          : '附近暂无可用的水域边界，可搜索水域名称。'
    return
  }
  const amap = await loadAmap()
  if (!current()) return
  if (action !== 'preview') dismissSearch()
  selectionVersion++
  if (marker) instance.remove(marker)
  marker = undefined
  const animate = action === 'tap' && (overviewTap || nearby.distance > 0) &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const targetZoom = overviewTap ? (nearby.polygon ? waterDetailZoom(nearby.polygon) : 16) : undefined
  if (animate) instance.setStatus?.({ animateEnable: true })
  try {
    if (action === 'drag') {
      // A fine adjustment changes the pin, never the user's map camera.
    } else if (targetZoom !== undefined && instance.setZoomAndCenter) {
      instance.setZoomAndCenter(targetZoom, nearby.point, !animate, 620)
    } else {
      instance.setCenter(nearby.point, !animate, 380)
      if (targetZoom !== undefined) instance.setZoom(targetZoom)
      else if (action !== 'tap') instance.setZoom(15)
    }
  } finally {
    if (animate) instance.setStatus?.({ animateEnable: false })
  }
  if (selectedWaterOverlay) instance.remove(selectedWaterOverlay)
  selectedWaterOverlay = undefined
  if (action !== 'preview') {
    if (nearby.polygon) selectedWaterOverlay = new amap.Polygon({
      path: nearby.polygon, fillColor: '#4195c7', fillOpacity: 0.28, strokeColor: '#287baa',
      strokeWeight: 1, zIndex: 25, bubble: true
    })
    else if (nearby.line) selectedWaterOverlay = new amap.Polyline({
      path: nearby.line, strokeColor: '#287baa', strokeWeight: 3, zIndex: 25, bubble: true
    })
  }
  if (selectedWaterOverlay) instance.add(selectedWaterOverlay)
  cancelPinDrag?.()
  if (locationMarker) instance.remove(locationMarker)
  const chosenPoint = nearby.point
  const water = waterSelection(chosenPoint, nearby.name, nearby.nameUnavailable)
  const pin = document.createElement('span')
  pin.className = 'water-map-drag-pin'
  pin.setAttribute('aria-label', '拖动标记微调位置')
  pin.append(createMapPin(water.name))
  locationMarker = new amap.Marker({
    position: chosenPoint,
    title: water.name,
    content: pin,
    anchor: 'bottom-center',
    offset: new amap.Pixel(0, 8),
    draggable: false,
    bubble: false,
    // Keep interactive fence labels above the water selection marker.
    zIndex: 60
  })
  instance.add(locationMarker)
  const draggableMarker = locationMarker
  const attached = () => !disposed && pageVisible && map === instance && locationMarker === draggableMarker
  cancelPinDrag = bindMapPinDrag(pin, instance, amap, chosenPoint, active => {
    if (!attached()) return
    pinDragging.value = active
    if (active) {
      locationVersion++; selectionVersion++; dismissSearch(); locating.value = false
      locationHint.value = ''
    }
  }, target => {
    if (!attached()) return
    if (!target || !validCoordinates(...target)) {
      locationHint.value = '位置微调未完成，请重试拖动标记。'
      return
    }
    draggableMarker.setPosition(target)
    void focusNearbyWater(target, 'drag')
  })
  selected.value = water
  if (action !== 'preview') {
    query.value = ''
    focusedPlace.value = water.name
  }
  locationHint.value = nearby.nameUnavailable ? '水域名称暂时无法读取，可重新点按水面。' :
    !nearby.name && !waterPick.value && action !== 'preview' ? '已选中附近水面。' : ''
  waterAttribution.value = nearby.source === 'amap' ? '' : nearby.source
  updateZoneViewport()
}
// #endif
function confirm() {
  if (!pick.value || !selected.value || pinDragging.value || locating.value || !requestId.value) return
  // #ifdef H5
  returnMapSelection(requestId.value, selected.value, message => { locationHint.value = message })
  // #endif
}
</script>
<template>
  <FishingShell
    :title="placePick ? '选择地点' : '水域地图'"
    back
    edge-to-bottom
  >
    <!-- #ifdef MP-WEIXIN -->
    <MiniWaterMap v-if="pageOptionsReady" :key="auth.context" :pick="pick" :water-pick="waterPick" :request-id="requestId"
      @static-search="openStaticSearch" />
    <!-- #endif -->
    <!-- #ifdef APP -->
    <MiniWaterMap v-if="pageOptionsReady" :key="auth.context" :pick="pick" :water-pick="waterPick" :request-id="requestId"
      @static-search="openStaticSearch" />
    <!-- #endif -->
    <!-- #ifdef H5 -->
    <view
      class="map-stage"
      :class="{ 'map-stage--failed': !!error && !loading, 'map-stage--pick': pick, 'map-stage--selected': mapReady && selected && !searchLoading && !results.length }"
      :style="{ '--map-bottom-gap': footerLayout.edge + 'px', '--map-credit-space': footerLayout.creditSpace + 'px', '--map-control-bottom': footerLayout.controls + 'px', '--map-selection-bottom': footerLayout.selection + 'px' }"
    >
      <MobileMap
        ref="mapPanel"
        :load="loadAmap"
        :options="overview"
        :reload-key="auth.context"
        :fences="fences"
        :fence-pin-image="noFishingPin"
        :selected-fence="zoneFocusRequest?.id"
        :fence-color="appearance.palette.danger"
        label="高德互动地图"
        @ready="mapCreated"
        @loading="loading = $event"
        @error="mapFailed"
        @fence="focusZone"
        @interact="mapInteracted"
      >
        <template #search>
          <view ref="searchStack" class="map-search-stack">
            <WaterMapUnavailable v-if="error && !loading" :message="error" :signed-in="auth.signedIn"
              :retryable="!!config.amapKey" @retry="init" @static-search="openStaticSearch" />
            <template v-else>
              <MobileSearch
                :key="auth.context"
                :model-value="focusedPlace || query"
                name="map-search"
                liquid
                label="搜索高德地点"
                :placeholder="placePick ? '搜索地点或地标' : '搜索城市或水域'"
                action-label=""
                :live="!focusedPlace"
                :auto-select-first="!focusedPlace && allowAutoPreview"
                floating-suggestions
                suggestion-icon="location-fill"
                :suggestions="suggestions"
                :suggestion-status="searchLoading ? '' : searchHint"
                :loading="loading || searchLoading || locating || locationHint === waterLookupHint"
                :loading-label="loading ? '正在加载地图' : locating ? '正在定位' : locationHint === waterLookupHint ? waterLookupHint : '正在查找地点'"
                :disabled="!mapReady"
                @update:model-value="editSearch"
                @search="search($event)"
                @select="choosePlace"
                @preview="previewPlace"
                @dismiss="dismissSearch"
              />
              <view v-if="searchError" class="map-status map-status--error" role="alert">
                <text class="map-status__message">{{ searchError }}</text>
                <MobileAction v-if="(focusedPlace || query).trim()" class="text-action" @click="search(focusedPlace || query, false, true)">重试</MobileAction>
              </view>
              <text v-else-if="locationHint && locationHint !== waterLookupHint" class="map-status" role="status">{{ locationHint }}</text>
              <view v-if="zonePanel?.loadFailed && !searchError && !searchLoading && !results.length"
                class="zone-error map-status map-status--error" role="status">
                <text class="map-status__message">禁钓区域未加载</text>
                <MobileAction class="text-action" aria-label="重试加载禁钓区域" @click="zonePanel?.retry()">重试</MobileAction>
              </view>
              <text class="map-place-announcement" role="status">{{ focusedPlace }}</text>
            </template>
          </view>
        </template>
        <template #controls>
          <MobileGlassToolbar vertical label="地图工具">
            <MobileAction
              v-if="mapReady && perspectiveAvailable"
              class="map-control" glass-material="clear"
              variant="icon"
              :aria-label="threeDimensional ? '切换二维地图' : '切换三维地图'"
              :aria-pressed="threeDimensional"
              :disabled="pinDragging"
              @click="togglePerspective"
            >{{ threeDimensional ? '2D' : '3D' }}</MobileAction>
            <MobileAction
              v-if="mapReady"
              class="map-control" glass-material="clear"
              variant="icon"
              aria-label="地图内禁钓区域"
              @click="openZonesList"
            ><MobileIcon name="shield" size="22px" /></MobileAction>
            <MobileAction
              v-if="mapReady"
              class="map-control" glass-material="clear"
              variant="icon"
              :aria-label="locating ? '定位中' : placePick ? '回到当前位置' : '定位附近水域'"
              :disabled="locating"
              @click="position()"
            ><MobileIcon name="locate" size="22px" /></MobileAction>
          </MobileGlassToolbar>
        </template>
        <template v-if="mapReady && selected && !searchLoading && !results.length" #selection>
          <WaterMapSelection :selected="selected" :pick="pick" :water-pick="waterPick"
            :disabled="pinDragging || locating || !requestId" @confirm="confirm" />
        </template>
      </MobileMap>
      <div ref="waterCredit" v-if="showWaterCredit"
        class="map-water-credit">
        <a v-for="credit in waterMapCredits(waterAttribution === 'live')" :key="credit.url"
          :href="credit.url" target="_blank" rel="noopener noreferrer">{{ credit.label }}</a>
      </div>
      <MapZones
        ref="zonePanel"
        v-if="mapReady"
        :key="auth.context"
        :bounds="zoneBounds"
        :active="zonesActive"
        :focus-request="zoneFocusRequest"
        @overlays="drawZoneOverlays"
      />
    </view>
    <!-- #endif -->
  </FishingShell>
</template>
<style scoped>
/* #ifdef H5 */
.map-stage {
  position: relative;
  flex: 1 0 220px;
  min-height: 220px;
  margin-bottom: calc(var(--mobile-safe-bottom, 0px) + var(--map-bottom-gap));
  --mobile-map-fence-color: var(--danger);
  --mobile-map-search-max-width: none;
  --mobile-search-selection: var(--lake-soft);
}
.map-stage :deep(.mobile-map__search) {
  top: var(--fishing-page-top);
  inset-inline: var(--fishing-page-start) var(--fishing-page-end);
}
.map-stage :deep(.mobile-map__loading) {
  display: none;
}
.map-stage :deep(.mobile-map) { height: calc(100% - var(--map-credit-space)); }
.map-stage :deep(.mobile-map__controls) {
  inset-inline-end: var(--fishing-page-end);
  bottom: var(--map-control-bottom);
  gap: var(--fishing-gap-small);
}
.map-stage :deep(.mobile-map__selection) {
  inset-inline-start: var(--fishing-page-start);
  inset-inline-end: calc(var(--fishing-page-end) + var(--fishing-target) + var(--fishing-gap-small));
  bottom: var(--map-selection-bottom);
}
@media (min-width: 640px) and (max-height: 500px) and (orientation: landscape) {
  .map-stage--pick.map-stage--selected :deep(.mobile-map__search) {
    inset-inline-start: auto;
    width: calc(50% - 56px);
  }
  .map-stage--selected :deep(.mobile-map__selection) {
    inset-inline-end: auto;
    width: calc(50% - 56px);
  }
}
.map-control {
  width: var(--fishing-target);
  height: var(--fishing-target);
  border: 1px solid var(--line);
  border-radius: var(--fishing-control-radius);
  background: var(--paper);
  color: var(--ink);
  box-shadow: 0 1px 6px #0002;
}
.map-search-stack {
  display: flex;
  flex-direction: column;
  gap: var(--fishing-gap-small);
  overflow: visible;
}
.map-water-credit {
  position: absolute;
  display: flex;
  flex-wrap: wrap;
  column-gap: 6px;
  max-inline-size: calc(100% - 72px);
  inset-inline-start: 4px;
  inset-block-end: 0;
  z-index: 1;
  padding: 0 4px;
  background: var(--paper);
  color: var(--muted);
  font-size: var(--mobile-type-caption, 12px);
  line-height: 1.3;
}
.map-stage :deep(.water-map-drag-pin) { display: flex; align-items: flex-start; justify-content: center; width: 48px; height: 56px; padding-top: 6px; box-sizing: border-box; cursor: grab; touch-action: none; }
.map-stage :deep(.water-map-drag-pin:active) { cursor: grabbing; }
.map-water-credit a {
  color: inherit;
}
.map-place-announcement {
  position: absolute;
  clip-path: inset(50%);
  white-space: nowrap;
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.map-status {
  display: block;
  padding: 10px 12px;
  border-radius: var(--fishing-control-radius, 14px);
  background: var(--paper);
  color: var(--ink);
  font-size: var(--fishing-label-size);
  overflow-wrap: anywhere;
}
.map-status--error { display: flex; align-items: center; gap: 8px; padding-block: 4px; }
.map-status__message { flex: 1; min-width: 0; }
.map-stage--failed :deep(.mobile-map__canvas) {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}
.map-stage--failed :deep(.mobile-map__search) {
  bottom: var(--fishing-gap-small);
}
.map-stage--failed .map-search-stack {
  height: 100%;
}
/* #endif */
</style>
