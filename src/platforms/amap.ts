import { locationFailure } from '@mobile-core/location-error'
// Browser provider configuration; SDK loading is owned by Pro.
import { config } from '@/config'
import { serviceErrorMessage, UserFacingError } from '@/domain/user-errors'
import { Capacitor } from '@capacitor/core'
import { amapServiceHost } from './amap-service-host'
import { captureCapacitorGcj02 } from '@mobile-core/location'
import { createAmapSdkLoader } from '@mobile-core/amap-js'
import { normalizeAmapWeather, validAdcode, type WeatherTarget } from '@/domain/weather'
import type { MapPoint, MobileMapInstance, MobileMapSdk } from '@mobile-core/map'
import { validCoordinates } from '@/domain/rules'
import type { MapPlace } from '@/domain/map'
import {
  naturalPlaceType,
  waterPlace,
  type WaterPlace
} from '../../supabase/functions/_shared/water-places'
export interface LngLat {
  getLng(): number
  getLat(): number
}
export interface AmapMap extends MobileMapInstance {
  getPitch?():number
  setPitch?(pitch:number,immediately?:boolean):void
  setCenter(point: MapPoint, immediately?: boolean, duration?: number): void
  setZoomAndCenter?(zoom: number, point: MapPoint, immediately?: boolean, duration?: number): void
}
interface Marker {
  setPosition(point: [number, number]): void
  setContent(content: HTMLElement): void
  on(name: string, callback: (event: { lnglat: LngLat }) => void): void
}
export interface POI {
  id: string
  name: string
  type?: string
  address: string
  location: LngLat
  adcode?: string
  cityname?: string
  adname?: string
}
export interface PlaceSuggestion {
  id: string
  name: string
  address: string
  longitude?: number
  latitude?: number
}
interface AmapNamespace extends MobileMapSdk {
  Browser?: { isWebGL?: boolean }
  Pixel: new (x: number, y: number) => { getX(): number; getY(): number }
  plugin(name: string, callback: () => void): void
  Weather: new () => {
    getLive(adcode: string, callback: (error: unknown, result?: unknown) => void): void
  }
  Map: new (element: string, options: Record<string, unknown>) => AmapMap
  Marker: new (options: Record<string, unknown>) => Marker
  Circle: new (options: Record<string, unknown>) => { on(name: string, callback: () => void): void }
  PlaceSearch: new (options: Record<string, unknown>) => {
    search(
      keyword: string,
      callback: (status: string, result: { poiList?: { pois: POI[] } }) => void
    ): void
    searchNearBy(
      keyword: string,
      center: [number, number],
      radius: number,
      callback: (status: string, result: { poiList?: { pois: POI[]; count?: number } }) => void
    ): void
  }
  AutoComplete: new (options: Record<string, unknown>) => {
    search(
      keyword: string,
      callback: (
        status: string,
        result: {
          tips?: {
            id?: string
            name?: string
            district?: string
            address?: string | []
            location?: LngLat | []
          }[]
        }
      ) => void
    ): void
  }
  Geolocation: new (options: Record<string, unknown>) => {
    getCurrentPosition(
      callback: (
        status: string,
        result: { position?: LngLat; location_type?: string; accuracy?: number }
      ) => void
    ): void
  }
  Geocoder: new (options: Record<string, unknown>) => {
    getAddress(
      point: [number, number],
      callback: (
        status: string,
        result: {
          regeocode?: {
            formattedAddress: string
            pois?: { name: string; distance: number }[]
            addressComponent?: {
              adcode?: string
              citycode?: string
              province?: string
              city?: string | []
              district?: string
            }
          }
        }
      ) => void
    ): void
  }
}
declare global {
  interface Window {
    AMap?: AmapNamespace
    _AMapSecurityConfig?: { serviceHost: string }
  }
}
const loadBrowserAmap = createAmapSdkLoader<AmapNamespace>({
  readSdk: () => window.AMap,
  key: config.amapKey || '',
  plugins: ['AutoComplete', 'PlaceSearch', 'Geolocation', 'Geocoder'],
  prepare: async () => {
    try {
      const serviceHost = await amapServiceHost(config.amapServiceHost, config.supabaseUrl, window.location.href, Capacitor.isNativePlatform())
      window._AMapSecurityConfig = { serviceHost }
    } catch {
      throw new UserFacingError(serviceErrorMessage('MAP_NOT_CONFIGURED')!)
    }
  },
  loadError: () => new UserFacingError(serviceErrorMessage('MAP_LOAD_FAILED')!)
})
export function loadAmap(): Promise<AmapNamespace> {
  if (!config.amapKey) return Promise.reject(new UserFacingError(serviceErrorMessage('MAP_NOT_CONFIGURED')!))
  return loadBrowserAmap()
}
export function timed<T>(operation: Promise<T>, label: string, ms = 10000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new UserFacingError(`${label}超时，请稍后重试`)), ms)
    operation.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}
export async function searchPlaces(query: string, waterOnly = false) {
  if (!query.trim()) return []
  const amap = await loadAmap()
  return timed(
    new Promise<POI[]>((resolve, reject) =>
      new amap.PlaceSearch({ pageSize: 10, ...(waterOnly ? { type: naturalPlaceType } : {}) }).search(query, (status, result) => {
        if (status === 'complete') resolve((result.poiList?.pois || []).filter(poi => !waterOnly ||
          !!waterPlace(poi.name, poi.type, poi.location?.getLng?.(), poi.location?.getLat?.())))
        else if (status === 'no_data') resolve([])
        else reject(new UserFacingError('地点搜索失败，请稍后重试'))
      })
    ),
    '地点搜索'
  )
}
export async function suggestPlaces(query: string): Promise<PlaceSuggestion[]> {
  if (!query.trim()) return []
  const amap = await loadAmap()
  return timed(
    new Promise((resolve, reject) => {
      new amap.AutoComplete({ city: '全国', datatype: 'all' }).search(
        query.trim(),
        (status, result) => {
          if (status === 'no_data') return resolve([])
          if (status !== 'complete') return reject(new UserFacingError('地点联想暂不可用，请稍后重试'))
          const seen = new Set<string>()
          const items: PlaceSuggestion[] = []
          for (const [index, tip] of (result.tips || []).entries()) {
            if (typeof tip.name !== 'string' || !tip.name.trim()) continue
            const location = tip.location && !Array.isArray(tip.location) ? tip.location : undefined
            const item: PlaceSuggestion = {
              id: `${tip.id || 'keyword'}-${index}`,
              name: tip.name,
              address: [tip.district, typeof tip.address === 'string' ? tip.address : '']
                .filter(Boolean)
                .join(' · '),
              longitude: location?.getLng(),
              latitude: location?.getLat()
            }
            const identity = `${item.name}|${item.address}`
            if (seen.has(identity)) continue
            seen.add(identity)
            items.push(item)
          }
          resolve(items.slice(0, 8))
        }
      )
    }),
    '地点联想'
  )
}
export async function locate(): Promise<{ point: [number, number]; accuracyM?: number }> {
  if (Capacitor.isNativePlatform()) {
    try {
      if (!Capacitor.isPluginAvailable('Geolocation')) throw new Error('MAP_LOCATION_UNAVAILABLE')
      const { Geolocation } = await import('@capacitor/geolocation')
      const location = await captureCapacitorGcj02(Geolocation)
      return { point: [location.longitude, location.latitude], accuracyM: location.accuracyM }
    } catch (error) {
      if (locationFailure(error) === 'denied')
        throw new UserFacingError('定位权限已关闭。可在浏览器或系统设置中开启，也可以搜索地点。')
      throw new UserFacingError(serviceErrorMessage('MAP_LOCATION_UNAVAILABLE')!)
    }
  }
  if (!window.isSecureContext)
    throw new UserFacingError('局域网 HTTP 无法获取当前位置。请使用 HTTPS，或搜索地点。')
  const permission = await navigator.permissions
    ?.query({ name: 'geolocation' })
    .catch(() => undefined)
  if (permission?.state === 'denied')
    throw new UserFacingError('定位权限已关闭。可在浏览器或系统设置中开启，也可以搜索地点。')
  const amap = await loadAmap()
  return timed(
    new Promise<{ point: [number, number]; accuracyM?: number }>((resolve, reject) =>
      new amap.Geolocation({
        enableHighAccuracy: true,
        timeout: 10000,
        convert: true,
        noIpLocate: 3,
        getCityWhenFail: false,
        panToLocation: false,
        zoomToAccuracy: false,
        showMarker: false,
        showCircle: false
      }).getCurrentPosition((status, result) => {
        if (
          status === 'complete' &&
          result.position &&
          !['ip', 'ipcity'].includes(result.location_type || '')
        )
          resolve({
            point: [result.position.getLng(), result.position.getLat()],
            accuracyM: result.accuracy
          })
        else reject(new UserFacingError(serviceErrorMessage('MAP_LOCATION_UNAVAILABLE')!))
      })
    ),
    '定位',
    12000
  )
}
export async function reverseGeocode(point: [number, number]) {
  const amap = await loadAmap()
  return timed(
    new Promise<string>((resolve) =>
      new amap.Geocoder({}).getAddress(point, (status, result) =>
        resolve(
          status === 'complete' ? result.regeocode?.formattedAddress || '已选位置' : '已选位置'
        )
      )
    ),
    '地址识别'
  )
}
export async function reversePlaceName(point: MapPoint) {
  const amap = await loadAmap()
  return timed(
    new Promise<string>((resolve) =>
      new amap.Geocoder({ extensions: 'all', radius: 250 }).getAddress(point, (status, result) => {
        const address = result?.regeocode
        if (status !== 'complete' || !address) return resolve('')
        let nearestName = ''
        let nearestDistance = Infinity
        for (const poi of address.pois ?? []) {
          const name = poi.name?.trim()
          if (
            !name ||
            !Number.isFinite(poi.distance) ||
            poi.distance < 0 ||
            poi.distance >= nearestDistance
          )
            continue
          nearestName = name
          nearestDistance = poi.distance
        }
        resolve(nearestName || address.formattedAddress?.trim() || '')
      })
    ),
    '地点识别'
  )
}

async function fetchWaterPlaces(point: MapPoint, radius: number) {
  const amap = await loadAmap()
  return timed(
    new Promise<WaterPlace[]>((resolve, reject) => {
      const search = new amap.PlaceSearch({
        type: naturalPlaceType,
        pageSize: 25,
        extensions: 'base'
      })
      search.searchNearBy('', point, radius, (status, result) => {
        if (status === 'no_data') return resolve([])
        if (status !== 'complete') return reject(new UserFacingError('水域名称暂时无法读取'))
        const places: WaterPlace[] = []
        for (const poi of result.poiList?.pois ?? []) {
          const place = waterPlace(
            poi.name,
            poi.type,
            poi.location?.getLng?.(),
            poi.location?.getLat?.()
          )
          if (place) places.push(place)
        }
        resolve(places)
      })
    }),
    '水域名称识别',
    7000
  )
}

const waterPlaceCache = new Map<string, { expires: number; request: Promise<WaterPlace[]> }>()

export function nearbyWaterPlaces(point: MapPoint, radius: number) {
  // GPS and an immediate tap can ask for the same labels. The caller checks
  // each candidate against the actual selected geometry, even on a cache hit.
  const key = [point[0].toFixed(4), point[1].toFixed(4), radius].join('/')
  const cached = waterPlaceCache.get(key)
  if (cached && cached.expires > Date.now()) return cached.request
  const request = fetchWaterPlaces(point, radius).catch((error) => {
    if (waterPlaceCache.get(key)?.request === request) waterPlaceCache.delete(key)
    throw error
  })
  waterPlaceCache.delete(key)
  waterPlaceCache.set(key, { expires: Date.now() + 120_000, request })
  if (waterPlaceCache.size > 24) waterPlaceCache.delete(waterPlaceCache.keys().next().value!)
  return request
}
/** A new post defaults to an area name, never an automatically disclosed street address. */
export async function reverseAreaName(point: [number, number]) {
  const amap = await loadAmap()
  return timed(
    new Promise<string>((resolve, reject) =>
      new amap.Geocoder({ extensions: 'base' }).getAddress(point, (status, result) => {
        const address = result.regeocode?.addressComponent
        const city =
          typeof address?.city === 'string' && address.city ? address.city : address?.province
        const area = [
          ...new Set(
            [city, address?.district].filter(
              (v): v is string => typeof v === 'string' && !!v.trim()
            )
          )
        ].join(' · ')
        if (status === 'complete' && area) resolve(area.slice(0, 80))
        else reject(new UserFacingError(serviceErrorMessage('MAP_LOCATION_UNAVAILABLE')!))
      })
    ),
    '地址识别'
  )
}
/** Public place information via the existing JS key/proxy; no account session is needed. */
export async function searchPlacePage(
  query: string,
  city = '',
  page = 1,
  nearby?: [number, number]
) {
  if (!query.trim() && !nearby) return { items: [] as MapPlace[], hasMore: false }
  const amap = await loadAmap()
  return timed(
    new Promise<{ items: MapPlace[]; hasMore: boolean }>((resolve, reject) => {
      const search = new amap.PlaceSearch({
        pageSize: 20,
        pageIndex: Math.max(1, Math.min(10, page)),
        city: city.trim() || '全国',
        citylimit: Boolean(city.trim()),
        extensions: 'base'
      })
      const complete = (status: string, result: { poiList?: { pois: POI[]; count?: number } }) => {
        if (status === 'no_data') return resolve({ items: [], hasMore: false })
        if (status !== 'complete') return reject(new UserFacingError('地点搜索失败，请稍后重试'))
        const items: MapPlace[] = []
        for (const poi of result.poiList?.pois || []) {
          const longitude = poi.location?.getLng?.(),
            latitude = poi.location?.getLat?.()
          if (!poi.name?.trim() || !validCoordinates(longitude, latitude)) continue
          const id = poi.id || `${longitude},${latitude}:${poi.name}`
          if (items.some((item) => item.id === id)) continue
          items.push({
            id,
            name: poi.name.trim().slice(0, 120),
            address: [poi.cityname, poi.adname, typeof poi.address === 'string' ? poi.address : '']
              .filter(Boolean)
              .join(' · ')
              .slice(0, 240),
            longitude,
            latitude,
            crs: 'GCJ-02',
            ...(validAdcode(poi.adcode) ? { adcode: poi.adcode } : {})
          })
        }
        resolve({ items, hasMore: (result.poiList?.count || 0) > page * 20 && page < 10 })
      }
      if (nearby) search.searchNearBy(query.trim(), nearby, 3000, complete)
      else search.search(query.trim(), complete)
    }),
    '地点搜索'
  )
}
export async function currentWeatherAt(target: WeatherTarget) {
  const amap = await loadAmap()
  const adcode =
    'adcode' in target
      ? target.adcode
      : await timed(
          new Promise<string>((resolve, reject) => {
            new amap.Geocoder({ extensions: 'base' }).getAddress(
              [target.longitude, target.latitude],
              (status, result) => {
                const code = result.regeocode?.addressComponent?.adcode
                if (status === 'complete' && validAdcode(code)) resolve(code)
                else reject(new Error('WEATHER_REGION_UNAVAILABLE'))
              }
            )
          }),
          '天气区域识别'
        )
  if (!validAdcode(adcode)) throw new Error('WEATHER_REGION_UNAVAILABLE')
  await timed(new Promise<void>((resolve) => amap.plugin('AMap.Weather', resolve)), '天气加载')
  return timed(
    new Promise<NonNullable<ReturnType<typeof normalizeAmapWeather>>>((resolve, reject) => {
      new amap.Weather().getLive(adcode, (error, result) => {
        if (error) return reject(new Error('WEATHER_UNAVAILABLE'))
        const weather = normalizeAmapWeather(result, adcode)
        if (!weather) return reject(new Error('WEATHER_RESPONSE_INVALID'))
        resolve(weather)
      })
    }),
    '天气查询'
  )
}
