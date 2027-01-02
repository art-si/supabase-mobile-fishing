<script setup lang="ts">
import MobileAction from '@mobile-core/components/MobileAction.vue'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'FishingShell' })
import { computed } from 'vue'
// #ifdef MP-WEIXIN
import { inject, ref } from 'vue'
import { useConfigProvider } from '@wot-ui/ui'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import { listRefreshingKey } from '@/composables/lists/list-refresh-state'
const listRefreshing = inject(listRefreshingKey, ref(false))
// #endif
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'

import { brandAsset } from '@mobile-core/static-asset'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
// #ifdef APP && VUE3-VAPOR
import FishingPrivacyGate from './modules/FishingPrivacyGate.vue'
// #endif
import { entryPrivacyReady } from '@/stores/entry/entry-privacy'
import { compactTypeTokens, useDisplaySettings } from '@mobile-core/display-settings'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
// #ifdef APP && VUE3-VAPOR
import { useSystemInsets } from '@mobile-core/system-insets'
import { nativeReadingStyle, resolveNativeStyleAliases } from '@mobile-core/native-style-tokens'
const nativeInsets = useSystemInsets()
const nativeAliases = {
  '--fishing-title-size': '--mobile-type-title',
  '--fishing-heading-size': '--mobile-type-heading',
  '--fishing-text-size': '--mobile-type-body',
  '--fishing-input-size': '--mobile-type-input',
  '--fishing-action-size': '--mobile-type-action',
  '--fishing-label-size': '--mobile-type-label',
  '--fishing-caption-size': '--mobile-type-caption',
  '--fishing-small-size': '--mobile-type-caption',
  '--fishing-name-size': '--mobile-type-name',
  '--fishing-nav-size': '--mobile-type-nav',
  '--fishing-value-size': '--mobile-type-value',
  '--fishing-card-padding': '--mobile-workspace-card-padding',
  '--fishing-card-radius': '--mobile-workspace-card-radius',
  '--fishing-control-radius': '--mobile-control-radius',
  '--fishing-target': '--mobile-target',
  '--fishing-inset': '--mobile-reading-inset',
  '--fishing-gap': '--mobile-reading-gap'
}
// #endif
import { sessionNotice, sessionReady } from '@/api/account/session'
const theme = useAppearanceStore()
const colorScheme = computed(() => theme.dark ? 'dark' : 'light')
// #ifdef MP-WEIXIN
// Native slots and root portals can lose the component provider's context.
useConfigProvider({ theme: colorScheme, themeVars: computed(() => theme.variables) })
// #endif
const auth = useAuthStore()
const display = useDisplaySettings()
const nativePageStyle = computed(() => {
  const scale = display?.settings.scale
  const type = scale ? compactTypeTokens(scale, true) : {}
  const { mist, paper, inset, ink, reed, lake, lakeRgb, lakeSoft, onLake, line, danger, float, floatSoft, discussionName } = theme.palette
  const tokens = {
    ...type,
    '--mobile-glass-track': theme.dark ? '#34353b' : '#c6c5c9',
    '--mobile-workspace-accent': lake, '--mobile-workspace-accent-surface': lakeSoft,
    '--mobile-workspace-canvas': mist, '--mobile-workspace-surface': paper,
    '--mobile-workspace-ink': ink, '--mobile-workspace-muted': reed, '--mobile-workspace-line': line,
    '--mobile-workspace-on-accent': onLake,
    '--mobile-row-icon-fill': display?.settings.icons === '填充' ? lakeSoft : 'transparent'
  }
  // #ifdef APP && VUE3-VAPOR
  const style = nativeReadingStyle({ ...nativeInsets.value, ...type }, !!props.tabbed, {
    canvas: mist, surface: paper, subtle: inset, ink, muted: reed, line,
    accent: lake, accentRgb: lakeRgb, accentSurface: lakeSoft, onAccent: onLake,
    warning: float, warningSurface: floatSoft, danger
  })
  // #ifdef APP-HARMONY || APP-ANDROID
  // Vapor leaves the page's CSS max() unresolved. Only document-scrolled
  // pages need the outer padding in addition to the content's own inset.
  if (!props.tabbed && !props.edgeToBottom && !props.scrollBodyId && !props.ownsBottomInset) {
    const safeBottom = Number.parseFloat(nativeInsets.value['--mobile-safe-bottom']) || 0
    style.paddingBottom = Math.max(24, safeBottom) + 'px'
  }
  // #endif
  // #ifdef APP-HARMONY
  // The H5 medal occupies 1.3735 em. Space for the badge stays independent
  // of the artwork and follows changes to the value text size.
  const medalSize = parseFloat(style['--mobile-type-value'])
  style['--fishing-medal-width'] = medalSize * 1.3735 + 'px'
  style['--fishing-medal-height'] = medalSize + 'px'
  // #endif
  return {
    ...style, ...tokens,
    ...resolveNativeStyleAliases({ ...nativeInsets.value, ...style, ...tokens }, nativeAliases),
    // #ifdef APP-HARMONY || APP-ANDROID
    '--mobile-header-back-color': lake,
    // #endif
    '--mist': mist, '--paper': paper, '--inset': inset, '--ink': ink, '--reed': reed,
    '--lake': lake, '--lake-rgb': lakeRgb, '--lake-soft': lakeSoft, '--on-lake': onLake,
    '--line': line, '--danger': danger, '--float': float, '--float-soft': floatSoft,
    '--discussion-name': discussionName,
  }
  // #endif
  return tokens
})
const props = defineProps<{
  title: string
  subtitle?: string
  back?: boolean
  tabbed?: boolean
  narrow?: boolean
  edgeToBottom?: boolean
  ownsBottomInset?: boolean
  action?: string
  actionIcon?: string
  confirmBack?: () => Promise<boolean>
  withoutSessionWait?: boolean
  withoutPrivacy?: boolean
  entryPending?: boolean
  hideSessionNotice?: boolean
  scrollBodyId?: string
  stickyHeader?: boolean
}>()
const entryBlocked = computed(() => !!props.entryPending || (!entryPrivacyReady.value && !props.withoutPrivacy))
const appMark = brandAsset('app-mark.png')
defineEmits<{ action: [] }>()
</script>
<template>
  <wd-config-provider :theme="colorScheme" :theme-vars="theme.variables">
    <MobileWorkspace
      appearance-managed brand-display
      :native-style="nativePageStyle"
      :scroll-body-id="entryBlocked ? undefined : scrollBodyId"
      :container-class="[
        'page',
        'fishing-page',
          theme.dark ? 'mobile-appearance-dark' : 'mobile-appearance-light',
        `fishing-skin-${theme.skin}`,
        narrow ? 'fishing-page--narrow' : '',
        edgeToBottom ? 'fishing-page--edge-to-bottom' : '',
        tabbed && !entryBlocked ? 'fishing-page--tabbed mobile-scene-feed' : ''
      ]"
    >
      <template #header>
        <MobileTopBar
          :title="entryBlocked ? '钓友集' : title"
          :subtitle="entryBlocked ? undefined : subtitle"
          :show-back="!entryBlocked && back"
          :sticky="stickyHeader"
          :guard-system-back="!!back && !!confirmBack"
          capsule="always"
          back-fallback="/pages/home/index"
          :confirm-back="confirmBack"
          :show-menu="!entryBlocked && !!action"
          :menu-label="action"
          :menu-icon="actionIcon || 'add'"
          @menu="$emit('action')"
        >
          <!-- #ifdef APP && VUE3-VAPOR -->
          <template #departing-title="{ title: previous }">
            <view v-if="previous === '钓友集'" class="fishing-wordmark">
              <image class="fishing-wordmark__mark" :src="appMark" mode="aspectFit" alt="" aria-hidden="true" />
              <text class="fishing-wordmark__name">钓友集</text>
            </view>
            <text v-else class="fishing-shell-title">{{ previous }}</text>
          </template>
          <!-- #endif -->
          <template #title>
            <view v-if="entryBlocked || title === '钓友集'" class="fishing-wordmark" role="heading" aria-level="1">
              <image class="fishing-wordmark__mark" :src="appMark" mode="aspectFit" alt="" aria-hidden="true" />
              <text class="fishing-wordmark__name">钓友集</text>
            </view>
            <text v-else-if="title" class="fishing-shell-title" role="heading" aria-level="1">{{ title }}</text>
            <view v-else aria-hidden="true" />
          </template>
        </MobileTopBar>
      </template>
      <!-- #ifdef MP-WEIXIN -->
      <view v-if="listRefreshing && !entryBlocked" class="fishing-refresh-indicator" role="status" aria-label="正在刷新列表">
        <MobileLoadingStatus label="" />
      </view>
      <!-- #endif -->
      <!-- #ifdef APP && VUE3-VAPOR -->
      <FishingPrivacyGate v-if="entryBlocked" />
      <!-- #endif -->
      <template v-if="!entryBlocked">
        <view v-if="!hideSessionNotice && sessionNotice" class="session-notice notice stack stack--tight" role="status">
          <text>{{ sessionNotice }}</text>
          <view class="session-notice__actions mobile-stack-item--tight">
            <MobileAction v-if="!auth.signedIn" class="text-action session-notice__login"
              @click="auth.requireLogin()"
             >重新登录</MobileAction>
            <MobileAction class="text-action"
              @click="sessionNotice = ''"
             >知道了</MobileAction>
          </view>
        </view>
        <view v-if="!sessionReady && !withoutSessionWait" class="fishing-content">
          <MobileSkeleton label="正在恢复登录…" />
        </view>
        <slot v-else />
      </template>
      <template #overlay><slot v-if="!entryBlocked" name="overlay" /></template>
    </MobileWorkspace>
  </wd-config-provider>
</template>
<style scoped>
/* #ifdef MP-WEIXIN */
.fishing-refresh-indicator {
  --mobile-loading-gap: 0px;
  position: fixed;
  top: calc(var(--mobile-capsule-top, 88px) + 8px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 140;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--paper);
  color: var(--lake);
  box-shadow: 0 2px 6px #0002;
  pointer-events: none;
}
/* #endif */
.session-notice {
  flex: none;
  margin: var(--fishing-page-top) var(--fishing-page-end) 0 var(--fishing-page-start);
}
.session-notice__actions {
  display: flex;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 0 12px;
  /* #endif */
}
.fishing-wordmark {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink);
  font-size: var(--mobile-header-title-size);
  font-weight: var(--fishing-title-weight);
  line-height: 1.25;
}
.fishing-wordmark__mark {
  flex-shrink: 0;
  width: var(--mobile-space-6, 24px);
  height: var(--mobile-space-6, 24px);
  margin-right: var(--mobile-space-2, 8px);
}
.fishing-shell-title {
  min-width: 0;
  /* #ifndef APP */
  max-width: 100%;
  /* #endif */
  flex-shrink: 1;
  overflow-wrap: anywhere;
  text-wrap: balance;
  color: var(--ink);
  font-size: var(--mobile-header-title-size);
  font-weight: var(--fishing-title-weight);
  line-height: 1.25;
  letter-spacing: var(--mobile-header-title-spacing, normal);
}
.fishing-wordmark__name {
  color: var(--lake);
  font-size: var(--mobile-header-title-size);
  font-weight: 700;
}
/* #ifdef APP && VUE3-VAPOR */
.session-notice__actions { flex-direction: row; }
.session-notice__login { margin-right: 12px; }
.fishing-wordmark { min-height: 44px; align-self: stretch; flex-direction: row; justify-content: flex-start; align-items: center; }
/* #endif */
</style>
