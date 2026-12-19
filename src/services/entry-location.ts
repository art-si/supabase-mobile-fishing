import { computed, readonly, ref, shallowRef } from 'vue'
import { validCoordinates } from '@/domain/rules'
import { entryPrivacyReady } from './entry-privacy'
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

export function startEntryLocation() {
  started = true
}

export function disposeEntryLocation() {
  started = false
  requested = false
  revision++
  position.value = null
  pending = undefined
  releaseEntryPermissionListener()
}

export function suspendEntryLocation() {
  requested = false
  revision++
  position.value = null
  status.value = 'prompt'
  pending = undefined
  releaseEntryPermissionListener()
}

function block(reason: typeof status.value) {
  status.value = reason
  position.value = null
}

function classifyFailure(error: unknown): EntryStatus {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  const message = typeof error === 'string' ? error
    : error && typeof error === 'object' && 'message' in error ? String(error.message) : ''
  if (['OS-PLUG-GLOC-0007', 'OS-PLUG-GLOC-0009', 'OS-PLUG-GLOC-0017'].includes(code) || message.includes('LOCATION_SERVICE_OFF')) return 'service-off'
  if (code === 'OS-PLUG-GLOC-0010' || /LOCATION_TIMEOUT|定位超时/.test(message)) return 'timeout'
  if (code === 'OS-PLUG-GLOC-0003' || /LOCATION_DENIED|权限未开启/.test(message)) return 'denied'
  if (message === 'LOCATION_DEVTOOLS_UNAVAILABLE') return 'devtools-unavailable'
  if (message === 'LOCATION_NOT_ENABLED' || code === 'OS-PLUG-GLOC-0018') return 'not-enabled'
  if (message === 'LOCATION_UNSUPPORTED') return 'unsupported'
  return 'unavailable' // A missing fix is not evidence that permissions or GPS are off.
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
  if (!started || !entryPrivacyReady.value || position.value) return
  requested = true
  return checkEntryLocation()
}

export function checkEntryLocation(interactive = false) {
  if (!started || !entryPrivacyReady.value) return Promise.resolve()
  if (interactive) requested = true
  if (!requested) return Promise.resolve()
  if (pending) return pending
  const attempt = ++revision
  const requestLocationService = interactive && status.value === 'service-off'
  if (!entryLocationReady.value) status.value = 'checking'
  pending = (async () => {
    try {
      const permission = await readEntryPermission(permissionChanged)
      if (attempt !== revision) return
      if (permission !== 'granted' && !(interactive && (permission === 'prompt' || permission === 'unknown'))) {
        block(permission === 'unknown' ? 'prompt' : permission)
        return
      }
      const next = await captureEntryLocation(requestLocationService)
      if (attempt !== revision) return
      if (!validCoordinates(next.longitude, next.latitude)) {
        block('unavailable')
        return
      }
      position.value = next
      status.value = 'ready'
    } catch (error) {
      if (attempt !== revision) return
      block(classifyFailure(error))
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
