import { locationFailure } from '@mobile-core/location-error'
import { computed, readonly, ref, shallowRef } from 'vue'
import { validCoordinates } from '@/domain/rules'
import { entryPrivacyReady } from './entry-privacy'
import { appForeground } from './app-activity'
// #ifdef H5
import { openAndroidLocationSettings } from '@/platforms/entry-location'
// #endif
import {
  captureEntryLocation,
  readEntryPermission,
  releaseEntryPermissionListener,
  type EntryLocation,
  type EntryPermission
} from '@/platforms/entry-location'

const position = shallowRef<EntryLocation | null>(null)
type EntryStatus = Exclude<EntryPermission, 'granted' | 'unknown'> | 'checking' | 'ready' | 'timeout'
const status = ref<EntryStatus>('prompt')
export const entryPosition = readonly(position)
export const entryLocationStatus = readonly(status)
export const entryLocationReady = computed(() => Boolean(position.value))
let started = false
let revision = 0
let pending: Promise<void> | undefined
let requested = false
const reuseWithin = 5 * 60_000
let locatedAt = 0

function hasFreshPosition() {
  const age = Date.now() - locatedAt
  return position.value !== null && age >= 0 && age < reuseWithin
}

export function startEntryLocation() {
  started = true
}

export function disposeEntryLocation() {
  started = false
  suspendEntryLocation()
}

export function suspendEntryLocation() {
  requested = false
  revision++
  position.value = null
  locatedAt = 0
  status.value = 'prompt'
  pending = undefined
  releaseEntryPermissionListener()
}

function block(reason: typeof status.value) {
  status.value = reason
  position.value = null
  locatedAt = 0
}

function permissionChanged(next: PermissionState) {
  if (!requested) return
  if (next === 'granted') {
    void checkEntryLocation()
    return
  }
  revision++
  pending = undefined
  block(next)
}

/** Opening nearby spots can restore a granted permission, never request a new one. */
export function restoreNearbyLocation() {
  if (hasFreshPosition()) return
  // A cold tab mount can precede App.onLaunch/onShow. Record the visible
  // page's intent; checkEntryLocation still gates privacy and foreground.
  requested = true
  return checkEntryLocation()
}

export function checkEntryLocation(interactive = false) {
  if (!started || !entryPrivacyReady.value) return Promise.resolve()
  if (interactive) requested = true
  if (!requested || !appForeground.value) return Promise.resolve()
  if (pending) return pending
  const attempt = ++revision
  const requestLocationService = interactive && status.value === 'service-off'
  if (position.value && !hasFreshPosition()) block('checking')
  if (!entryLocationReady.value) status.value = 'checking'
  pending = (async () => {
    try {
      const permission = await readEntryPermission(permissionChanged)
      if (attempt !== revision || !appForeground.value) return
      // Recheck permission/switch on return, but do not request a new fix for
      // a recent valid location in the same session. Unknown bridge states
      // alone are not revocations; an OS prompt/denial or switched-off GPS is.
      if (!interactive && hasFreshPosition() &&
          (permission === 'granted' || permission === 'unknown' || permission === 'unavailable')) return
      if (permission !== 'granted' && !(interactive && (permission === 'prompt' || permission === 'unknown' ||
          (permission === 'service-off' && requestLocationService)))) {
        block(permission === 'unknown' ? 'prompt' : permission)
        return
      }
      const next = await captureEntryLocation(requestLocationService)
      if (attempt !== revision || !appForeground.value) return
      if (!validCoordinates(next.longitude, next.latitude)) {
        if (!hasFreshPosition()) block('unavailable')
        return
      }
      locatedAt = Date.now()
      position.value = next
      status.value = 'ready'
    } catch (error) {
      if (attempt !== revision || !appForeground.value) return
      const reason = locationFailure(error)
      if ((reason === 'timeout' || reason === 'unavailable') && hasFreshPosition()) return
      block(reason)
    } finally {
      if (attempt === revision) pending = undefined
    }
  })()
  return pending
}

export async function retryEntryLocation() {
  if (!started || !entryPrivacyReady.value) return
  // #ifdef H5
  if ((status.value === 'denied' || status.value === 'service-off') && await openAndroidLocationSettings(status.value)) return
  // #endif
  if (status.value === 'denied') {
    // #ifdef APP && VUE3-VAPOR
    uni.openAppAuthorizeSetting({
      fail: () => uni.showToast({ title: '请在系统设置中允许钓友集访问位置', icon: 'none' })
    })
    return
    // #endif
    // #ifdef MP-WEIXIN
    try {
      await uni.openSetting()
    } catch {
      return
    }
    // #endif
  }
  await checkEntryLocation(true)
}
