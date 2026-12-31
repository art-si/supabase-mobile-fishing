import { waterSelection } from '@/utils/map/map'
import { resolveNearbyWater } from '@/api/map/nearby-water'
import { searchMapWaterPlaces } from '@/api/map/amap'
import type { MapPoint } from '@/utils/reports/water-geometry'
import { captureEntryLocation } from './entry-location'
// #ifdef H5
import { nearbyWaterPlaces } from './amap'
// #endif

export class WaterNotFound extends Error {}

export async function waterAt(point: MapPoint) {
  let readPlaces = searchMapWaterPlaces
  // #ifdef H5
  readPlaces = nearbyWaterPlaces
  // #endif
  const water = await resolveNearbyWater(point, 2000, readPlaces)
  if (!water) throw new WaterNotFound('附近未找到水域，请在水域地图选点。')
  return waterSelection(water.point, water.name, water.nameUnavailable)
}

export async function locateWaterPlace() {
  const { longitude, latitude } = await captureEntryLocation()
  return waterAt([longitude, latitude])
}
