import { DISPLAY_STORAGE_KEY } from '@/utils/account/appearance'
import { appForeground } from '@/stores/entry/app-activity'
import { entryPrivacyReady } from '@/stores/entry/entry-privacy'
import { refreshDictionaries } from '@/api/content/dictionaries'
import { createSSRApp, watch } from 'vue'
import App from './App.vue'
import { installMobilePlugins } from '@mobile-core/app'

// #ifdef H5
import { installWebClipboardCleanup } from '@mobile-core/web-clipboard'

function normalizeLoginLink() {
  const hash = window.location.hash
  const canonical = hash.replace(/^#\/login\/?(?=[?#]|$)/, '#/pages/login/index')
  if (canonical !== hash) window.history.replaceState(window.history.state, '', canonical)
}

// Run before Uni's hash router reads the initial URL or handles browser navigation.
normalizeLoginLink()
window.addEventListener('popstate', normalizeLoginLink)
installWebClipboardCleanup()
// #endif

// #ifdef APP-HARMONY && VUE3-VAPOR
import { installHarmonyServices } from '@mobile-core/harmony-services'
// #endif

export function createApp() {
  // #ifdef APP-HARMONY && VUE3-VAPOR
  installHarmonyServices()
  // #endif
  const app = createSSRApp(App)
  installMobilePlugins(app, { glassStorage: DISPLAY_STORAGE_KEY })
  watch([appForeground, entryPrivacyReady], ([active, approved]) => {
    if (active && approved) void refreshDictionaries()
  }, { immediate: true })
  app.config.globalProperties.uni = uni
  return { app }
}
