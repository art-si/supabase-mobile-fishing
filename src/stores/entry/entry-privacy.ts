import { computed, nextTick, readonly, ref } from 'vue'
// #ifdef APP && VUE3-VAPOR
import { observeNativePrivacy, type NativePrivacySdk } from '@mobile-core/native-privacy'
import { PRIVACY_VERSION } from '@/utils/account/legal'
// #endif

const status = ref<'checking' | 'required' | 'accepted' | 'error'>('accepted')
const error = ref('')
export const entryPrivacyStatus = readonly(status)
export const entryPrivacyError = readonly(error)
export const entryPrivacyReady = computed(() => status.value === 'accepted')

// #ifdef APP && VUE3-VAPOR
const version = PRIVACY_VERSION, storageKey = 'dyj.privacy.v1'
status.value = 'checking'
let recorded = false, intent = false
const observer = observeNativePrivacy(uni as unknown as NativePrivacySdk, state => {
  error.value = ''
  if (state === 'accepted' && intent) {
    intent = false
    try { uni.setStorageSync(storageKey, version); recorded = true }
    catch {
      error.value = '未能保存你的选择，请重新检查后再次确认。'
      status.value = 'error'
      return
    }
  }
  status.value = state === 'accepted' && !recorded ? 'required' : state
  if (state === 'error') error.value = '暂时无法读取隐私状态，请重新检查。'
})
// #endif

export function startEntryPrivacy() {
  // #ifdef APP && VUE3-VAPOR
  try { recorded = uni.getStorageSync(storageKey) === version } catch { recorded = false }
  observer.start()
  // #endif
}

/** Called only by the real open-type consent button, never by app startup. */
export function confirmEntryPrivacy() {
  // #ifdef APP && VUE3-VAPOR
  intent = true
  void nextTick(() => observer.refresh())
  // #endif
}

export function recheckEntryPrivacy() {
  // #ifdef APP && VUE3-VAPOR
  observer.refresh()
  // #endif
}

export function disposeEntryPrivacy() {
  // #ifdef APP && VUE3-VAPOR
  intent = false
  observer.dispose()
  // #endif
}
