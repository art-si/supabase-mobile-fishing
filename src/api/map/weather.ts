import { validCoordinates } from '@/utils/shared/rules'
import { readWeatherResponse, validAdcode, type WeatherTarget } from '@/utils/map/weather'
import { sessionRequest } from '../account/session'
// #ifdef H5
import { currentWeatherAt } from '@/utils/platform/map/amap'
// #endif
export async function getCurrentWeather(target: WeatherTarget, staticMode = false) {
  if (
    'adcode' in target
      ? !validAdcode(target.adcode)
      : !validCoordinates(target.longitude, target.latitude)
  )
    throw new Error('WEATHER_REGION_UNAVAILABLE')
  // #ifdef H5
  if (!staticMode) return currentWeatherAt(target)
  // #endif
  if (!('adcode' in target)) throw new Error('WEATHER_REGION_UNAVAILABLE')
  const data = await sessionRequest<unknown>('/functions/v1/amap', {
    method: 'POST',
    data: { action: 'weather', adcode: target.adcode }
  })
  const weather = readWeatherResponse(data, target.adcode)
  if (!weather) throw new Error('WEATHER_RESPONSE_INVALID')
  return weather
}
