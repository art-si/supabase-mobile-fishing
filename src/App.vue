<script setup lang="ts">
// #ifdef APP && VUE3-VAPOR
import { useNativeIconFont } from '@mobile-core/native-icon-font'
useNativeIconFont()
// #endif
import { onUnmounted, watch } from 'vue'
import { onLaunch, onShow, onHide } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { resumeSession, session, sessionScope, watchExternalSessions } from '@/api/account/session'
import { config } from '@/config/index'
import { useBusinessAppearance } from '@mobile-core/business-appearance'
import { useAppearanceStore, watchSystemAppearance } from '@/stores/appearance'
import { appForeground, setAppForeground } from '@/stores/entry/app-activity'
import { checkEntryLocation, disposeEntryLocation, startEntryLocation, suspendEntryLocation } from '@/stores/entry/entry-location'
import { disposeEntryPrivacy, entryPrivacyReady, startEntryPrivacy } from '@/stores/entry/entry-privacy'
import { createAppForeground } from '@mobile-core/app-foreground'
import { useAppBack } from '@mobile-core/app-back'
import { refreshSystemInsets } from '@mobile-core/system-insets'
useAppBack()
useBusinessAppearance(() => entryPrivacyReady.value ? session.value : null, config.supabaseUrl, config.supabaseKey)
let activity: ReturnType<typeof createAppForeground> | undefined
let launched = false, privateServicesStarted = false
function startApprovedServices() {
  if (!launched || !entryPrivacyReady.value || privateServicesStarted) return
  privateServicesStarted = true
  void useAuthStore().hydrate()
  watchExternalSessions()
}
watch(entryPrivacyReady, approved => {
  if (!launched) return
  if (!approved) { suspendEntryLocation(); return }
  startApprovedServices()
  if (appForeground.value) { void resumeSession(); void checkEntryLocation() }
}, { flush: 'sync' })
// A point and an in-flight request belong to the current in-memory session.
watch(sessionScope, suspendEntryLocation, { flush: 'sync' })
onLaunch(() => {
  launched = true
  startEntryLocation()
  watchSystemAppearance()
  startEntryPrivacy()
  startApprovedServices()
  activity = createAppForeground((foreground) => {
    setAppForeground(foreground)
    if (foreground && entryPrivacyReady.value) {
      refreshSystemInsets()
      useAppearanceStore().refreshSystem()
      void resumeSession()
      void checkEntryLocation()
    }
  })
})
onShow(() => activity?.setVisible(true))
onHide(() => activity?.setVisible(false))
onUnmounted(() => {
  activity?.dispose()
  disposeEntryPrivacy()
  disposeEntryLocation()
})
</script>
<style lang="scss">
@use 'sass:meta';
@use '@mobile-core/styles/global.scss' as mobile;
@use '@mobile-core/styles/business-appearance.scss' as appearance;
@use '@mobile-core/styles/workspace.scss' as workspace;
@use '@mobile-core/styles/grouped-list.scss' as grouped;
@use './styles/fishing-tokens.scss' as theme;
@use './styles/fishing.scss';
@use './styles/fish-identity.css';
@use './styles/account.scss';
// Use the same platform font stack on H5 and WeChat. The shared icon font remains embedded.
@include mobile.apply('tms', $embed-body-font: false);
@include workspace.apply('fishing', $glass-error-panels: true);
@include grouped.styles();
@include theme.tokens();
@include fishing.components();
@if meta.mixin-exists('fluid-tabs', 'appearance') {
  @include appearance.fluid-tabs('.fishing-page');
}
// Independent checkouts may still be using the older pinned Pro package.
@if meta.mixin-exists('list-card-density', 'workspace') {
  @include workspace.list-card-density(var(--fishing-card-padding, 14px), 8px);
}

@if meta.mixin-exists('glass-panels', 'workspace') {
  @include workspace.glass-panels('fishing', '.panel');
}
/* #ifdef APP-ANDROID || APP-HARMONY */
// Reading panels keep their paper under the reflection, including dark mode.
// Lists without a canvas retain the shared gradient on the same surface.
.panel { background-color: var(--mobile-glass-card-paper, var(--paper)); }
/* #endif */
</style>
