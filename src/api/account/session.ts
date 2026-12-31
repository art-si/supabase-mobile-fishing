import { ref } from 'vue'
import { createSessionTask, exchangeRefresh, needsRefresh, RefreshGrantError, refreshGrantPath } from '@mobile-core/session-snapshot'
import { request, ApiError, type RequestOptions } from '../http'
import { privateStorageKey } from '@/utils/account/private-storage'
import { authSessionFromResponse, authSessionFromStorage } from '@/utils/account/auth-errors'
import { clearTripDraft } from '../../stores/drafts/draft-handoff'
import { clearDraftUploadLogin } from '../../stores/drafts/draft-upload-login'
import { nativeCredentials } from '../../utils/auth/native-credentials'
export interface Session {
  access_token: string
  refresh_token: string
  expires_at: number
  user: { id: string; phone?: string }
}
const storageKey = 'dyj.auth.v1'
const saveWarning = '设备未能保存登录状态。关闭应用后可能需要重新登录。'
const restoreWarning = '暂时无法恢复登录，请稍后重试，或重新登录。'
export const session = ref<Session | null>(null)
export const sessionScope = ref(0)
export const sessionNotice = ref('')
export const sessionReady = ref(!nativeCredentials)
let hydration: Promise<void> | undefined
let restorationFailed = false
const refreshing = createSessionTask<string>()
let generation = 0
export function assertSession(scope: number, isActive?: () => boolean) {
  if (scope !== sessionScope.value)
    throw new ApiError('账号状态已变化，请重新打开页面', 409, 'SESSION_CHANGED')
  if (isActive && !isActive()) throw new ApiError('已取消登录', 0, 'AUTH_CANCELLED')
}
export async function saveSession(value: Session | null, continuing = false) {
  generation++
  const revision = generation
  restorationFailed = false
  if (value) clearDraftUploadLogin(value.user.id)
  session.value = value
  if (!continuing) {
    clearTripDraft()
    sessionScope.value++
  }
  try {
    if (nativeCredentials) {
      if (value) await nativeCredentials.write(JSON.stringify(value))
      else await nativeCredentials.remove()
    } else if (value) uni.setStorageSync(storageKey, value)
    else uni.removeStorageSync(storageKey)
    if (value && revision === generation && (sessionNotice.value === saveWarning || sessionNotice.value === restoreWarning))
      sessionNotice.value = ''
    return true
  } catch {
    if (value) {
      // Don't silently leave an older account's credentials in storage.
      try {
        uni.removeStorageSync(storageKey)
      } catch {
        /* warning remains visible */
      }
      if (revision === generation) sessionNotice.value = saveWarning
    }
    return false
  }
}
export function hydrateSession(): Promise<void> {
  if (hydration) return hydration
  const started = generation
  hydration = (async () => {
    try {
      const stored = nativeCredentials
        ? await nativeCredentials.read()
        : uni.getStorageSync(storageKey)
      if (generation !== started) return
      restorationFailed = false
      if (sessionNotice.value === restoreWarning) sessionNotice.value = ''
      if (stored === null || stored === undefined || stored === '') return
      const data = authSessionFromStorage(typeof stored === 'string' ? JSON.parse(stored) : stored)
      if (data) {
        session.value = data
        sessionScope.value++
      }
    } catch {
      if (generation === started) {
        session.value = null
        restorationFailed = true
        sessionNotice.value = restoreWarning
      }
    }
  })().finally(() => {
    sessionReady.value = true
    if (restorationFailed) hydration = undefined
  })
  return hydration
}
export async function accessToken() {
  if (!sessionReady.value) await hydrateSession()
  if (!session.value) return ''
  if (!needsRefresh(session.value.expires_at)) return session.value.access_token
  return renewSession(session.value)
}

async function expireSession() {
  await saveSession(null)
  sessionNotice.value = '登录已失效，原账号草稿已保留。请重新登录后继续。'
}

function renewSession(previous: Session) {
  const started = generation
  return refreshing(started, async () => {
    const data = await exchangeRefresh(previous.refresh_token, token =>
      request<Session>(refreshGrantPath, { method: 'POST', data: { refresh_token: token } })
    ).catch(async error => {
      if (!(error instanceof RefreshGrantError)) throw error
      if (generation === started && error.rejected) await expireSession()
      throw error.cause
    })
    if (generation !== started)
      throw new ApiError('账号状态已变化，请重新打开页面', 409, 'SESSION_CHANGED')
    const next = authSessionFromResponse(data)
    if (!next || next.user.id !== previous.user.id) {
      await expireSession()
      throw new ApiError('登录服务返回异常，请重新登录', 401, 'AUTH_RESPONSE_INVALID')
    }
    await saveSession(next, true)
    return next.access_token
  })
}
export async function resumeSession() {
  if (!sessionReady.value || restorationFailed) await hydrateSession()
  if (!session.value || !needsRefresh(session.value.expires_at)) return
  try {
    // Share the generation-bound refresh with any foreground data request.
    await accessToken()
  } catch {
    // Only an explicitly invalid session is cleared by accessToken. Offline,
    // rate-limited and unavailable services can recover on the next request/show.
  }
}
export async function sessionRequest<T>(
  path: string,
  options: Omit<RequestOptions, 'token'> = {},
  required = true
): Promise<T> {
  if (!sessionReady.value) await hydrateSession()
  const scope = sessionScope.value
  const token = await accessToken()
  assertSession(scope)
  if (required && !token) throw new ApiError('请先登录，原账号草稿会保留', 401, 'NOT_AUTHENTICATED')
  try {
    const result = await request<T>(path, { ...options, token })
    assertSession(scope)
    return result
  } catch (error) {
    assertSession(scope)
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      token &&
      session.value?.access_token === token
    ) {
      // Ask Auth about the grant. Never replay a possibly mutating business request.
      await renewSession(session.value)
    }
    throw error
  }
}
export function clearPrivateDrafts(userId: string) {
  clearDraftUploadLogin()
  clearTripDraft()
  let cleared = true
  try {
    const keys = uni.getStorageInfoSync().keys
    for (const key of keys) {
      if (!privateStorageKey(key, userId)) continue
      try {
        uni.removeStorageSync(key)
      } catch {
        cleared = false
      }
    }
    return cleared
  } catch {
    return false
  }
}
export async function signOut() {
  const previous = session.value
  const owner = previous?.user.id || ''
  const clearing = saveSession(null)
  const draftsCleared = clearPrivateDrafts(owner)
  const scope = sessionScope.value
  const cleared = await clearing
  const cleanupWarning =
    !cleared || !draftsCleared
      ? '本次页面已退出，但设备存储未能完全清理。请清除此应用的网站数据后再交给他人使用。'
      : ''
  if (scope === sessionScope.value)
    sessionNotice.value = cleanupWarning || '已退出本机，正在结束服务器会话…'
  let revoked = true
  if (previous) {
    try {
      await request('/auth/v1/logout?scope=local', { method: 'POST', token: previous.access_token })
    } catch {
      revoked = false
    }
  }
  const warning = [
    cleanupWarning,
    !revoked && '已退出本机，但未能确认服务器会话撤销。已签发的访问令牌仍可能在到期前有效。'
  ]
    .filter(Boolean)
    .join(' ')
  if (scope === sessionScope.value) sessionNotice.value = warning
  return { warning, scope }
}
let watchingStorage = false
export function watchExternalSessions() {
  // #ifdef H5
  if (watchingStorage) return
  watchingStorage = true
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== storageKey) return
    try {
      const next = authSessionFromStorage(uni.getStorageSync(storageKey))
      if (next?.refresh_token === session.value?.refresh_token) return
      const changed = next?.user.id !== session.value?.user.id
      generation++
      session.value = next
      if (changed) {
        clearDraftUploadLogin()
        clearTripDraft()
        sessionScope.value++
        sessionNotice.value = next
          ? '账号已在另一页面切换，旧账号内容已清空。'
          : '已在另一页面退出登录。'
      }
    } catch {
      generation++
      clearDraftUploadLogin()
      session.value = null
      sessionScope.value++
      sessionNotice.value = '无法读取设备登录状态，请重新登录。'
    }
  })
  // #endif
}
