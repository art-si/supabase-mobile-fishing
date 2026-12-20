import { appForeground } from '@/services/app-activity'
import { entryPrivacyReady } from '@/services/entry-privacy'
import { refreshDictionaries } from '@/services/dictionaries'
import { createSSRApp, watch } from 'vue'
import App from './App.vue'
import { installMobilePlugins } from '@mobile-core/app'

// #ifdef H5
function normalizeLoginLink() {
  const hash = window.location.hash
  const canonical = hash.replace(/^#\/login\/?(?=[?#]|$)/, '#/pages/login/index')
  if (canonical !== hash) window.history.replaceState(window.history.state, '', canonical)
}

// Run before Uni's hash router reads the initial URL or handles browser navigation.
normalizeLoginLink()
window.addEventListener('popstate', normalizeLoginLink)
// #endif

// #ifdef APP-HARMONY && VUE3-VAPOR
import { installHarmonyServices } from '@mobile-core/harmony-services'
// #endif

export function createApp() {
  // #ifdef APP-HARMONY && VUE3-VAPOR
  installHarmonyServices()
  // #endif
  const app = createSSRApp(App)
  // #ifdef H5 || APP-ANDROID && VUE3-VAPOR
  app.provide('mobile-fluid-motion', true)
  // #endif
  installMobilePlugins(app)
  watch([appForeground, entryPrivacyReady], ([active, approved]) => {
    if (active && approved) void refreshDictionaries()
  }, { immediate: true })
  app.config.globalProperties.uni = uni
  return { app }
}
