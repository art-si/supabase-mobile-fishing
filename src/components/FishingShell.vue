<script setup lang="ts">
import MobileAction from '@mobile-core/components/MobileAction.vue'
defineOptions({ options: { styleIsolation: 'apply-shared' } })
import { computed } from 'vue'
// #ifdef MP-WEIXIN
import { inject, ref } from 'vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import { listRefreshingKey } from '@/composables/list-refresh-state'
const listRefreshing = inject(listRefreshingKey, ref(false))
// #endif
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'

import FishMark from './FishMark.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import FishingLocationGate from './FishingLocationGate.vue'
import { entryLocationReady } from '@/services/entry-location'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
import { sessionNotice, sessionReady } from '@/services/session'
const theme = useAppearanceStore()
const auth = useAuthStore()
const nativePageStyle = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  const { mist, paper, inset, ink, reed, lake, lakeRgb, lakeSoft, onLake, line, danger, float, floatSoft, discussionName } = theme.palette
  return {
    backgroundColor: mist, color: ink,
    '--mist': mist, '--paper': paper, '--inset': inset, '--ink': ink, '--reed': reed,
    '--lake': lake, '--lake-rgb': lakeRgb, '--lake-soft': lakeSoft, '--on-lake': onLake,
    '--line': line, '--danger': danger, '--float': float, '--float-soft': floatSoft,
    '--discussion-name': discussionName,
    '--tms-primary': lake, '--tms-primary-strong': lake, '--tms-primary-soft': lakeSoft,
    '--tms-bg': mist, '--tms-surface': paper, '--tms-surface-soft': inset,
    '--tms-text': ink, '--tms-text-strong': ink, '--tms-muted': reed,
    '--tms-line': line, '--tms-line-subtle': line, '--tms-red-strong': danger,
    '--mobile-workspace-canvas': mist, '--mobile-workspace-surface': paper,
    '--mobile-workspace-ink': ink, '--mobile-workspace-muted': reed,
    '--mobile-workspace-accent': lake, '--mobile-workspace-on-accent': onLake,
    '--mobile-workspace-line': line,
    '--mobile-segmented-background': inset, '--mobile-segmented-selection': paper,
    '--mobile-segmented-touch-height': '48px',
    '--mobile-header-background': mist,
    '--mobile-header-foreground': ink, '--mobile-header-meta-color': reed,
    '--mobile-header-accessory-background': paper, '--mobile-header-accessory-color': lake,
    '--mobile-header-accessory-border': line, '--mobile-header-pressed-background': lakeSoft,
    '--mobile-field-background': paper, '--mobile-field-line': line,
    '--mobile-field-error': danger, '--tms-control-height': '48px'
  }
  // #endif
  return {}
})
const props = defineProps<{
  title: string
  subtitle?: string
  back?: boolean
  tabbed?: boolean
  narrow?: boolean
  edgeToBottom?: boolean
  action?: string
  actionIcon?: string
  confirmBack?: () => Promise<boolean>
  withoutLocation?: boolean
  hideSessionNotice?: boolean
}>()
const locationBlocked = computed(() => !entryLocationReady.value && !props.withoutLocation)
defineEmits<{ action: [] }>()
</script>
<template>
  <wd-config-provider :theme="theme.dark ? 'dark' : 'light'" :theme-vars="theme.variables">
    <MobileWorkspace
      :style="nativePageStyle"
      :container-class="[
        'page',
        'fishing-page',
        `fishing-skin-${theme.skin}`,
        narrow ? 'fishing-page--narrow' : '',
        edgeToBottom ? 'fishing-page--edge-to-bottom' : '',
        tabbed && !locationBlocked ? 'fishing-page--tabbed' : ''
      ]"
    >
      <MobileTopBar
        :title="locationBlocked ? '钓友集' : title"
        :subtitle="locationBlocked ? undefined : subtitle"
        :show-back="!locationBlocked && back"
        capsule="always"
        back-fallback="/pages/home/index"
        :confirm-back="confirmBack"
        :show-menu="!locationBlocked && !!action"
        :menu-label="action"
        :menu-icon="actionIcon || 'add'"
        @menu="$emit('action')"
      >
        <template #title>
          <view v-if="locationBlocked || title === '钓友集'" class="fishing-wordmark" role="heading" aria-level="1">
            <FishMark :size="28" /><text class="fishing-wordmark__name">钓友集</text>
          </view>
          <text v-else-if="title" class="fishing-shell-title" role="heading" aria-level="1">{{
            title
          }}</text>
          <view v-else aria-hidden="true" />
        </template>
      </MobileTopBar>
      <!-- #ifdef MP-WEIXIN -->
      <view v-if="listRefreshing && !locationBlocked" class="fishing-refresh-indicator" role="status" aria-label="正在刷新列表">
        <MobileLoadingStatus label="" />
      </view>
      <!-- #endif -->
      <FishingLocationGate v-if="locationBlocked" />
      <template v-else>
        <view v-if="!hideSessionNotice && entryLocationReady && sessionNotice" class="session-notice notice stack stack--tight" role="status">
          <text>{{ sessionNotice }}</text>
          <view class="session-notice__actions">
            <MobileAction v-if="!auth.signedIn" class="text-action"
              @click="auth.requireLogin()"
             >重新登录</MobileAction>
            <MobileAction class="text-action"
              @click="sessionNotice = ''"
             >知道了</MobileAction>
          </view>
        </view>
        <view v-if="!sessionReady && !withoutLocation" class="fishing-content">
          <MobileSkeleton label="正在恢复登录…" />
        </view>
        <slot v-else />
      </template>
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
  gap: 0 12px;
}
.fishing-wordmark {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--ink);
  font-size: var(--mobile-header-title-size);
  font-weight: var(--fishing-title-weight);
  line-height: 1.25;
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
  color: var(--ink);
  font-size: var(--mobile-header-title-size);
  font-weight: var(--fishing-title-weight);
}
/* #ifdef APP && VUE3-VAPOR */
.fishing-wordmark { min-height: 44px; align-self: stretch; flex-direction: row; justify-content: flex-start; align-items: center; gap: 0; }
.fishing-wordmark__name { margin-left: 10px; }
.fishing-wordmark__name, .fishing-shell-title { font-size: var(--mobile-type-title, 20px); font-weight: 700; }
/* #endif */
</style>
