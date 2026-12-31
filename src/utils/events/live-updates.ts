import { watch } from 'vue'
import { RealtimeClient, type RealtimeClientOptions } from '@supabase/realtime-js'
import { createLiveUpdates } from '@/utils/content/live-updates'
import { config, backendReady } from '@/config/index'
import { accessToken, session, sessionScope } from '@/api/account/session'
import { appForeground } from '../../stores/entry/app-activity'
import { entryPrivacyReady } from '../../stores/entry/entry-privacy'
// #ifdef MP-WEIXIN || APP
import 'core-js/actual/url'
import { createUniWebSocket } from '@mobile-core/uni-websocket'
// #endif

const updates = createLiveUpdates((userId, current, notify) => {
  let client: RealtimeClient | undefined
  let stopped = false
  const valid = () => !stopped && current() && session.value?.user.id === userId
  const close = () => {
    stopped = true
    // Callback guards take effect immediately, even while the SDK finishes its close handshake.
    if (client) {
      void client.removeAllChannels().catch(() => {})
      void client.disconnect().catch(() => {})
    }
  }
  void (async () => {
    try {
      const token = await accessToken()
      if (!valid() || !token) return
      const options: RealtimeClientOptions = {
        params: { apikey: config.supabaseKey },
        vsn: '1.0.0', // JSON wire format also works without TextEncoder/Decoder in mini programs.
        timeout: 10000,
        heartbeatIntervalMs: 25000,
        reconnectAfterMs: (attempt) => Math.min(30000, 1000 * 2 ** Math.min(attempt - 1, 5)),
        accessToken: async () => {
          if (!valid()) return null
          try {
            const next = await accessToken()
            return valid() ? next || null : null
          } catch {
            close()
            return null
          }
        },
        // Receive-only: never fall back to HTTP broadcast or transmit a Presence state.
        fetch: async () => {
          throw new Error('Realtime client is receive-only')
        }
      }
      // #ifdef MP-WEIXIN || APP
      options.transport = createUniWebSocket((options) => uni.connectSocket(options))
      // #endif
      client = new RealtimeClient(`${config.supabaseUrl}/realtime/v1`, options)
      await client.setAuth(token)
      if (!valid()) {
        close()
        return
      }
      client
        .channel(`fishing:user:${userId}`, {
          config: { private: true, presence: { enabled: false } }
        })
        .on('broadcast', { event: 'invalidate' }, () => {
          if (valid()) notify()
        })
        .subscribe((status) => {
          // Every (re)join catches up through authorized reads. No payload is used as business data.
          if (status === 'SUBSCRIBED' && valid()) notify()
        })
    } catch {
      close()
    } // Existing polling/error recovery remains available without noisy banners.
  })()
  return close
})
function updateForeground() {
  let visible = appForeground.value && entryPrivacyReady.value
  // #ifdef H5
  visible = visible && document.visibilityState !== 'hidden'
  // #endif
  updates.setForeground(visible)
}
// Only the notifications page imports this module. Keep the transport and its
// URL polyfill out of the launch bundle, including on the first consent screen.
if (backendReady) {
  watch(
    [sessionScope, () => session.value?.access_token],
    () => {
      updates.setIdentity(
        session.value ? { userId: session.value.user.id, scope: sessionScope.value } : null,
        true
      )
    },
    { immediate: true, flush: 'sync' }
  )
  watch([appForeground, entryPrivacyReady], updateForeground, { immediate: true, flush: 'sync' })
  // #ifdef H5
  document.addEventListener('visibilitychange', updateForeground)
  // #endif
}
export const onSocialUpdate = updates.subscribe
