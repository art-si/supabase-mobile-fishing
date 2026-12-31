import { validCoordinates } from '@mobile-core/coordinates'
import { project } from '@mobile-core/map-tiles'
import { boundaryAnchor, boundaryBounds, boundaryPaths } from '@/utils/map/zones/zone-geometry'
import type { Zone } from '@/utils/map/zones/zones'

export const previewHeight = 288

/** Match the H5 fence/point choice. A legacy radius is not a water boundary. */
export function previewGeometry(zone: Zone) {
  if (zone.feedback?.released || !validCoordinates(zone.longitude, zone.latitude)) return
  const boundary = zone.source === 'spot' ? null : zone.boundary
  if (!boundary) return { point: { longitude: zone.longitude, latitude: zone.latitude } }
  const paths = boundaryPaths(boundary)
  if (!paths.length || !paths.every(rings => rings.length && rings.every(ring =>
    ring.length >= 3 && ring.every(([x, y]) => validCoordinates(x, y))))) return
  const [longitude, latitude] = boundaryAnchor(boundary)
  return { point: { longitude, latitude }, bounds: boundaryBounds(boundary) }
}

/** Only compute the camera. The native AMap SDK owns tiles and attribution. */
export function previewCamera(geometry: NonNullable<ReturnType<typeof previewGeometry>>, width: number) {
  if (!Number.isFinite(width) || width <= 64) return
  const bounds = geometry.bounds
  if (!bounds) return { ...geometry.point, zoom: 17 }
  const nw = project(bounds.west, bounds.north, 0)
  const se = project(bounds.east, bounds.south, 0)
  const scale = Math.min((width - 64) / (se.x - nw.x), (previewHeight - 64) / (se.y - nw.y))
  const zoom = Math.max(3, Math.min(17, Math.floor(Math.log2(scale))))
  const latitude = Math.atan(Math.sinh(Math.PI * (1 - (nw.y + se.y) / 256))) * 180 / Math.PI
  return { longitude: (bounds.west + bounds.east) / 2, latitude, zoom }
}
