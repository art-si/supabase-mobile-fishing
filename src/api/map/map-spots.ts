import type { MapSpots } from '@/utils/map/spots/map-spots'
import type { ZoneBounds } from '@/utils/map/zones/zones'
import { sessionRequest } from '../account/session'

export function readMapSpots(bounds: ZoneBounds): Promise<MapSpots> {
  return sessionRequest<MapSpots>(
    '/rest/v1/rpc/fishing_map_spots',
    { method: 'POST', data: { payload: { ...bounds } } },
    false
  )
}
