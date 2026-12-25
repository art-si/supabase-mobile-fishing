import { UserFacingError } from '@/domain/user-errors'
import { canNavigate, createId } from '@/domain/rules'
import { mapSource, validSelection } from '@/domain/map'
import type { SelectedPlace } from '@/domain/map'
import type { Spot } from '@/domain/models'
// #ifdef H5
import { mapLinks } from '@mobile-core/map-links'
import { Capacitor } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
// #endif
export type { SelectedPlace } from '@/domain/map'
type DraftDestination = { draftId: string; scope: number }
// Web Vapor can recreate the editor on a map redirect. Keep only the return token
// in memory and require the same draft and sign-in session before reading a place.
let pending: (DraftDestination & { requestId: string }) | undefined
// #ifdef H5
// Keyboard-only, one-shot return metadata for the publishing editor. The
// picker and editor may be recreated; never retain a DOM node or store focus.
let keyboardMapReturn: DraftDestination | undefined

export function takeKeyboardMapReturn(destination: DraftDestination) {
  if (keyboardMapReturn?.scope !== destination.scope) keyboardMapReturn = undefined
  if (keyboardMapReturn?.draftId !== destination.draftId) return false
  keyboardMapReturn = undefined
  return true
}
// #endif

export function pickMap(context?: 'water', destination?: DraftDestination, keyboardReturn = false) {
  const requestId = createId()
  if (pending) uni.removeStorageSync(`dyj.map.selection.${pending.requestId}`)
  pending = destination ? { ...destination, requestId } : undefined
  const query = `pick=1&requestId=${requestId}${context ? '&context=water' : ''}`
  // #ifdef H5
  keyboardMapReturn = undefined
  // #endif
  uni.navigateTo({
    url: `/pages/map/index?${query}`,
    // #ifdef H5
    success() {
      if (keyboardReturn && destination && pending?.requestId === requestId)
        keyboardMapReturn = destination
    }
    // #endif
  })
  return requestId
}
export function consumeSelection(destination: string | DraftDestination): SelectedPlace | null {
  let requestId: string
  if (typeof destination === 'string') requestId = destination
  else {
    if (pending && pending.scope !== destination.scope) {
      uni.removeStorageSync(`dyj.map.selection.${pending.requestId}`)
      pending = undefined
    }
    if (!pending || pending.draftId !== destination.draftId) return null
    requestId = pending.requestId
  }
  if (!requestId) return null
  const key = `dyj.map.selection.${requestId}`
  const place = uni.getStorageSync(key) as SelectedPlace
  if (!place) return null
  if (pending?.requestId === requestId) pending = undefined
  uni.removeStorageSync(key)
  return validSelection(place) ? place : null
}
export function returnMapSelection(requestId: string, selected: SelectedPlace, notify: (message: string) => void) {
  if (!requestId || getCurrentPages().length < 2) return notify('请从填写地点的页面重新打开地图。')
  const key = `dyj.map.selection.${requestId}`
  const place = { ...selected, created_at: Date.now() }
  if (!validSelection(place)) return notify('地点信息不完整，请重新选点。')
  try {
    uni.setStorageSync(key, place)
  } catch {
    return notify('所选地点未能暂存，请重试确认。')
  }
  uni.navigateBack({ fail: () => {
    uni.removeStorageSync(key)
    notify('返回失败，请重试确认。')
  } })
}
export async function navigateToSpot(spot: Spot) {
  if (!canNavigate(spot)) throw new UserFacingError('作者未开放精确钓点，不能据此导航')
  // #ifdef H5
  const { app: url } = mapLinks('amap', {
    label: spot.name, longitude: spot.longitude, latitude: spot.latitude, navigation: true, source: mapSource
  })
  if (Capacitor.isNativePlatform()) await Browser.open({ url })
  else window.location.assign(url)
  // #endif
  // #ifdef MP-WEIXIN
  uni.showModal({
    title: '精确位置已开放',
    content: '复制钓点位置后，可到高德地图查看路线。',
    confirmText: '复制位置',
    success: (r) => {
      if (r.confirm)
        uni.setClipboardData({
          data: `${spot.name}（高德坐标）：${spot.longitude}, ${spot.latitude}`
        })
    }
  })
  // #endif
}
