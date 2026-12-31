import { LocationError } from '@mobile-core/location-error'
import { runtimeFailure } from '@mobile-core/runtime-failure'
import type { LocationCoordinates } from '@mobile-core/location'
// #ifdef APP && VUE3-VAPOR
import { captureNativeGcj02, nativeLocationPermission } from '@mobile-core/location'
// #endif
// #ifdef H5
import { captureBrowserGcj02 } from '@mobile-core/location'
// #endif
// #ifdef MP-WEIXIN
declare const wx: {
  getDeviceInfo?(): { platform?: string }
  getFuzzyLocation(options: {
    type: 'gcj02'
    success: (location: { longitude: number; latitude: number }) => void
    fail: (error: { errMsg: string }) => void
  }): void
}
// #endif

export type EntryPermission =
  | PermissionState
  | 'unknown'
  | 'insecure'
  | 'unsupported'
  | 'not-enabled'
  | 'devtools-unavailable'
  | 'service-off'
  | 'unavailable'
export type EntryLocation = LocationCoordinates & { crs: 'GCJ-02'; coarse: boolean }

let observedPermission: PermissionStatus | undefined
let permissionListener: (() => void) | undefined

// A native bridge can lose a callback when a system dialog backgrounds the app.
async function boundedLocation<T>(operation: Promise<T>, timeout: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new LocationError('LOCATION_TIMEOUT')), timeout)
    })])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export function releaseEntryPermissionListener() {
  // #ifdef H5
  if (permissionListener) observedPermission?.removeEventListener?.('change', permissionListener)
  observedPermission = undefined
  permissionListener = undefined
  // #endif
}

export async function readEntryPermission(
  onChanged?: (state: PermissionState) => void
): Promise<EntryPermission> {
  // #ifdef H5
  if (!window.isSecureContext) return 'insecure'
  if (!navigator.geolocation) return 'unsupported'
  const permission = await navigator.permissions
    ?.query({ name: 'geolocation' })
    .catch(() => undefined)
  // A one-off check on another page must leave the nearby list subscribed.
  if (!onChanged) return permission?.state ?? 'unknown'
  releaseEntryPermissionListener()
  if (!permission) return 'unknown'
  observedPermission = permission
  permissionListener = () => onChanged(permission.state)
  permission.addEventListener?.('change', permissionListener)
  return permission.state
  // #endif
  // #ifdef MP-WEIXIN
  if (typeof wx === 'undefined' || typeof wx.getFuzzyLocation !== 'function') return 'unsupported'
  const setting = await uni.getSetting()
  const permissions = setting.authSetting as typeof setting.authSetting & {
    'scope.userFuzzyLocation'?: boolean
  }
  const value = permissions['scope.userFuzzyLocation']
  return value === true ? 'granted' : value === false ? 'denied' : 'prompt'
  // #endif
  // #ifdef APP && VUE3-VAPOR
  // A return from system settings must invalidate a cached nearby fix even
  // when the application permission itself has not changed.
  // #ifdef APP-ANDROID
  if (uni.getSystemSetting().locationEnabled === false) return 'service-off'
  // #endif
  return nativeLocationPermission()
  // #endif
}

export async function captureEntryLocation(requestLocationService = false): Promise<EntryLocation> {
  // #ifdef H5
  const result = await captureBrowserGcj02()
  return { ...result, crs: 'GCJ-02', coarse: (result.accuracyM ?? 0) >= 1000 }
  // #endif
  // #ifdef MP-WEIXIN
  if (typeof wx === 'undefined' || typeof wx.getFuzzyLocation !== 'function')
    throw new LocationError('LOCATION_UNSUPPORTED')
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new LocationError('LOCATION_TIMEOUT')), 15_000)
    wx.getFuzzyLocation({
      type: 'gcj02',
      success({ longitude, latitude }) {
        clearTimeout(timeout)
        resolve({ longitude, latitude, crs: 'GCJ-02', coarse: true })
      },
      fail(error) {
        const { errMsg } = error
        const failure = runtimeFailure(error)
        clearTimeout(timeout)
        let devtools = false
        try { devtools = wx.getDeviceInfo?.().platform === 'devtools' } catch { /* optional platform metadata */ }
        if (devtools && /no permission[\s\S]*appId\s*=/i.test(errMsg)) {
          reject(new LocationError('LOCATION_DEVTOOLS_UNAVAILABLE'))
          return
        }
        if (
          /requiredPrivateInfos|api scope is not declared|permission is not open|no permission[\s\S]*appId\s*=/i.test(
            errMsg
          )
        ) {
          reject(new LocationError('LOCATION_NOT_ENABLED'))
        } else if (failure === 'timeout') {
          reject(new LocationError('LOCATION_TIMEOUT'))
        } else if (failure === 'location-off') {
          reject(new LocationError('LOCATION_SERVICE_OFF'))
        } else if (failure === 'permission') {
          reject(new LocationError('LOCATION_DENIED'))
        } else reject(new LocationError('LOCATION_UNAVAILABLE'))
      }
    })
  })
  // #endif
  // #ifdef APP && VUE3-VAPOR
  const fix = await boundedLocation(captureNativeGcj02({ requestLocationService }), 30000)
  const coarse = (fix.accuracyM ?? 0) >= 1000 ||
    (fix.reducedAccuracy ?? (uni.getAppAuthorizeSetting().locationAccuracy === 'reduced'))
  return { longitude: fix.longitude, latitude: fix.latitude, accuracyM: fix.accuracyM, crs: 'GCJ-02', coarse }
  // #endif
}
