import { distanceMeters } from '@mobile-core/coordinates'
import { validCoordinates } from '../shared/rules'

export function fishingMapPoint(longitude: unknown, latitude: unknown): [number, number] | undefined {
  if (typeof longitude !== 'number' || typeof latitude !== 'number' || !validCoordinates(longitude, latitude) ||
      longitude < 73 || longitude > 136 || latitude < 3 || latitude > 54) return
  return [longitude, latitude]
}

export function fishingDistanceOrigin(point: { longitude: number; latitude: number; accuracyM?: number }) {
  if (point.accuracyM !== undefined &&
      (!Number.isFinite(point.accuracyM) || point.accuracyM < 0 || point.accuracyM > 25_000)) return
  return fishingMapPoint(point.longitude, point.latitude)
}
export function placeDistanceLabel(
  origin: { longitude: number; latitude: number } | null,
  place: { longitude: number; latitude: number }
) {
  if (!origin) return ''
  const metres = distanceMeters(
    [origin.longitude, origin.latitude],
    [place.longitude, place.latitude]
  )
  if (metres === undefined) return ''
  return distanceLabel(metres)
}
function distanceLabel(metres: number) {
  if (!Number.isFinite(metres) || metres < 0) return ''
  if (metres < 10) return '10米内'
  if (metres < 1000) return `${Math.round(metres / 10) * 10}米`
  return `${metres < 10000 ? (metres / 1000).toFixed(1) : Math.round(metres / 1000)}公里`
}

// Cards use the already-authorized point projection, never reconstruct or expose a more precise location.
export function spotDistanceLabel(metres: number | null | undefined) {
  if (metres == null || !Number.isFinite(metres) || metres < 0) return ''
  if (metres < 100) return '距你约百米内'
  const hundreds = Math.round(metres / 100)
  if (hundreds < 10) return '距你约 ' + hundreds * 100 + ' 米'
  const km = metres < 10_000 ? hundreds / 10 : Math.round(metres / 1000)
  return '距你约 ' + km + ' 公里'
}
