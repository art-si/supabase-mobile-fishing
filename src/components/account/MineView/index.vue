<script setup lang="ts">
import { useDisplaySettings } from '@mobile-core/display-settings'
import { showMobileNotice } from '@mobile-core/mobile-notice'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'MineView' })
const props = withDefaults(defineProps<{ panelVisible?: boolean; prepared?: boolean }>(), { panelVisible: true })
import { computed, onMounted, ref, watch } from 'vue'
// #ifdef H5
import { nextTick } from 'vue'
import { elementOf, type ElementTarget } from '@mobile-core/form-focus'
const settingsAction = ref<ElementTarget>()
let returnFocus: HTMLElement | undefined
// #endif
import MobileAction from '@mobile-core/components/MobileAction.vue'

import MobileAvatar from '@mobile-core/components/MobileAvatar.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import FishMark from '../../layout/FishMark/index.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
import { useResource } from '@/composables/requests/useResource'
import { read } from '@/api/content/repository'
import { accountPasswordConfigured } from '@/api/account/account-security'
import type { PersonDetail } from '@/utils/shared/models'
const auth = useAuthStore()
const appearance = useAppearanceStore()
const display = useDisplaySettings()
const largeType = computed(() => (display?.settings.scale || 100) > 100)
// A prepared panel can lay out the guest card before the first visit.
// The resource also reloads on account changes, so guard its loader too.
const activated = ref(!props.prepared || props.panelVisible)
const signedIn = computed(() => activated.value && auth.signedIn)
const needsPassword = ref(false)
watch(() => activated.value && auth.context, () => { needsPassword.value = false })
async function checkPassword() {
  if (!signedIn.value) return
  const scope = auth.context
  // This is a reminder for people who left setup. It must not block their profile.
  const configured = await accountPasswordConfigured().catch(() => undefined)
  if (scope === auth.context) needsPassword.value = configured === false
}
if (activated.value) onMounted(checkPassword)
else watch(() => props.panelVisible, visible => {
  if (!visible || activated.value) return
  activated.value = true
  void checkPassword()
})
const { data, error, loading, load } = useResource(
  () =>
    signedIn.value ? read<PersonDetail>('profile', { id: auth.userId }) : Promise.resolve(null),
  null as PersonDetail | null
)
watch(
  () => activated.value ? auth.userId : undefined,
  id => { if (id !== undefined) void load() },
  { immediate: true }
)
const links = [
  {
    label: '我的收藏',
    icon: 'flag',
    url: '/pages/mine/Library?type=saved'
  },
  {
    label: '我的记录',
    icon: 'journal-text',
    url: '/pages/mine/Library?type=posts'
  },
  {
    label: '我的钓位',
    icon: 'location',
    url: '/pages/mine/Library?type=spots'
  }
]
// #ifdef APP && VUE3-VAPOR
import { inject } from 'vue'
import MobileControlRow from '@mobile-core/components/MobileControlRow.vue'
import { systemInsetsKey, useSystemInsets } from '@mobile-core/system-insets'
const nativeInsets = inject(systemInsetsKey, useSystemInsets, true)
// #endif
// Reserve space for two lines of bio on narrow screens and at larger sizes.
// Vapor needs resolved dimensions. A longer name can still grow the card.
const profileRoom = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  const styles = nativeInsets.value
  const width = Number.parseFloat(styles['--mobile-window-width'] || '375')
  if (signedIn.value && (width <= 360 || largeType.value)) {
    const name = Number.parseFloat(styles['--mobile-type-title'] || '16')
    const bio = Number.parseFloat(styles['--mobile-type-label'] || '13')
    return { '--mobile-skeleton-row-height': Math.ceil(name * 1.35 + 4 + bio * 3) + 'px' }
  }
  // #endif
  return undefined
})
// #ifdef APP && VUE3-VAPOR
const profileIdentityBasis = computed(() => {
  if (!signedIn.value) return 0
  const profile = data.value?.profile
  // Let the text use the remaining width before wrapping the edit action.
  const textUnits = profile?.nickname || profile?.bio ? 4 : 2
  const inputSize = Number.parseFloat(nativeInsets.value['--mobile-type-input'] || '16')
  return 48 + 10 + textUnits * inputSize
})
const profileEditBasis = computed(() => signedIn.value
  ? 4 * Number.parseFloat(nativeInsets.value['--mobile-type-label'] || '13') + 20 : 14)
// #endif
import { nativeMenuRowStyle as menuRowStyle, nativeInsetRowStyle } from '@mobile-core/native-style-tokens'
// The password reminder is a separate card. The grouped menu owns its own insets.
const passwordRowStyle =
  // #ifdef APP-HARMONY
  { ...nativeInsetRowStyle(72, 14, 0), padding: '14px 20px' }
  // #endif
  // #ifndef APP-HARMONY
  menuRowStyle(true)
  // #endif
function open(url: string, requiresLogin = true) {
  if (requiresLogin && !auth.requireLogin()) return
  // #ifdef H5
  const trigger = document.activeElement
  returnFocus = trigger instanceof HTMLElement && trigger.closest('.mine-view')
    ? trigger : url === '/pages/settings/index' ? elementOf(settingsAction.value) ?? undefined : undefined
  // #endif
  uni.navigateTo({
    url,
    fail() {
      // #ifdef H5
      returnFocus = undefined
      // #endif
      showMobileNotice({ title: '页面未能打开，请重试', icon: 'none' })
    }
  })
}
async function restoreSettingsFocus() {
  // #ifdef H5
  const target = returnFocus
  if (!target) return
  returnFocus = undefined
  await nextTick()
  if (!target?.isConnected || !target.getClientRects().length) return
  if (!document.activeElement || document.activeElement === document.body)
    target.focus({ preventScroll: true })
  // #endif
}
async function refresh() {
  if (!activated.value) return
  await Promise.all([load(), checkPassword()])
}
defineExpose({ refresh, restoreSettingsFocus })
</script>
<template>
  <view v-if="props.panelVisible || props.prepared" class="stack mine-view"
    :class="{ 'mine-view--large': largeType }" :style="profileRoom">
    <MobileLoadError
      v-if="signedIn && error"
      :title="data ? '钓友资料暂未更新' : '钓友资料暂未加载'"
      :message="data ? '仍显示上次读取的资料。收藏、记录和设置可以照常使用。' : '暂时无法显示头像和昵称。收藏、记录和设置可以照常使用。'"
      retry-text="重试读取资料"
      @retry="load"
    />
    <MobileSkeleton v-if="loading && signedIn && !data" row="profile" label="正在读取你的出钓资料…" />
    <MobileAction
      v-if="!signedIn || data"
      class="panel mine-profile"
      :style="{ '--mobile-avatar-background': appearance.palette.lakeSoft }"
      variant="card"
      :wrap="signedIn"
      :class="{ 'mine-profile--guest': !signedIn, 'mobile-stack-item': !!error }"
      :aria-label="signedIn ? '编辑钓友资料' : '登录或注册'"
      @click="open('/pages/mine/Profile')"
    >
      <!-- #ifdef APP && VUE3-VAPOR -->
      <MobileControlRow class="mine-profile__layout" :field-basis="profileIdentityBasis" :action-basis="profileEditBasis"
        :field-grow="1" :action-grow="0" :scale-basis="false" action-align="end" :gap="10" :row-gap="4" align="center">
      <!-- #endif -->
      <view class="mine-profile__identity" :class="{ 'mine-profile__identity--guest': !signedIn }">
        <MobileAvatar :src="data?.profile.avatar?.url" :name="data?.profile.nickname" :size="48"
          :style="{ backgroundColor: appearance.palette.lakeSoft }">
          <FishMark v-if="!data?.profile.nickname" :size="34" />
          <text v-else class="mine-profile__initial">{{ Array.from(data.profile.nickname.trim())[0] }}</text>
        </MobileAvatar>
        <view class="mine-profile__copy" :class="{ 'mine-profile__copy--guest': !signedIn }">
          <text class="heading mine-profile__name">{{
            signedIn ? data?.profile.nickname || '钓友' : '登录或注册'
          }}</text>
          <text v-if="data?.profile.bio || !signedIn" class="muted mine-profile__bio" :max-lines="2">{{
            data?.profile.bio || '同步收藏、钓位与出钓记录'
          }}</text>
        </view>
      </view>
      <!-- #ifdef APP && VUE3-VAPOR -->
      <template #action>
      <!-- #endif -->
      <view class="mine-profile__edit">
        <text v-if="signedIn" class="mine-profile__edit-label">编辑资料</text>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.lake" />
      </view>
      <!-- #ifdef APP && VUE3-VAPOR -->
      </template>
      </MobileControlRow>
      <!-- #endif -->
    </MobileAction>
    <MobileAction v-if="signedIn && needsPassword" class="panel list-row mine-menu__entry mobile-stack-item"
      aria-label="设置登录密码" :style="passwordRowStyle" @click="open('/pages/account/Password?mode=set')">
      <MobileIcon name="key" :size="22" :color="appearance.palette.lake" />
      <view class="grow stack stack--tight mine-menu__copy">
        <text class="menu-label">设置登录密码</text>
        <text class="caption mine-menu__caption">下次可用钓友号或手机号和密码登录</text>
      </view>
      <MobileIcon name="chevron" :size="14" :color="appearance.palette.reed" />
    </MobileAction>
    <view class="panel mine-shortcuts mobile-equal-actions mobile-stack-item" role="group" aria-label="我的内容">
      <MobileAction v-for="link in links" :key="link.url" class="mine-shortcut" @click="open(link.url)">
        <view class="mine-shortcut__content">
          <MobileIcon :name="link.icon" :size="20" :color="appearance.palette.lake" />
          <text class="mine-shortcut__label">{{ link.label }}</text>
        </view>
      </MobileAction>
    </view>
    <MobileAction class="primary mine-record-action mobile-stack-item" tone="primary" @click="open('/pages/post/Compose', false)">
      <MobileIcon name="add" :size="18" :color="appearance.palette.onLake" />
      <text class="mine-record-action__label">记录鱼情</text>
    </MobileAction>
    <view class="panel fishing-menu fishing-menu--inset mobile-stack-item">
      <MobileAction class="list-row mine-inbox" aria-label="通知" :style="menuRowStyle(true)" @click="open('/pages/notifications/index', false)">
        <MobileIcon name="notice" :size="22" :color="appearance.palette.lake" />
        <text class="grow menu-label mine-menu__copy">通知</text>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.reed" />
      </MobileAction>
      <view class="fishing-menu__divider" aria-hidden="true" />
      <MobileAction class="list-row mine-map" aria-label="水域地图" :style="menuRowStyle(true)" @click="open('/pages/map/index', false)">
        <MobileIcon name="globe" :size="22" :color="appearance.palette.lake" />
        <text class="grow menu-label mine-menu__copy">水域地图</text>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.reed" />
      </MobileAction>
      <view class="fishing-menu__divider" aria-hidden="true" />
      <MobileAction class="list-row mine-menu__entry" :style="menuRowStyle(true)" @click="open('/pages/content-report/index')">
        <MobileIcon name="shield" :size="22" :color="appearance.palette.lake" />
        <view class="grow stack stack--tight mine-menu__copy mine-menu__copy--with-caption">
          <text class="menu-label">我的社区举报</text>
          <text class="caption mine-menu__caption">查看社区内容与钓位纠错进度</text>
        </view>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.reed" />
      </MobileAction>
      <view class="fishing-menu__divider" aria-hidden="true" />
      <MobileAction ref="settingsAction" class="list-row mine-settings" :style="menuRowStyle(true)" @click="open('/pages/settings/index', false)">
        <MobileIcon name="settings" :size="22" :color="appearance.palette.lake" />
        <text class="grow menu-label mine-menu__copy">设置与隐私</text>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.reed" />
      </MobileAction>
    </view>
  </view>
</template>
<style scoped>
.mine-view {
  /* #ifdef APP-HARMONY */
  overflow: visible;
  /* #endif */
  /* #ifndef APP && VUE3-VAPOR */
  --mobile-action-card-gap: var(--fishing-gap);
  --mobile-action-card-inset: var(--fishing-card-padding);
  /* #endif */
}
.mine-profile {
  --mobile-workspace-accent-soft: var(--paper);
  /* #ifndef APP && VUE3-VAPOR */
  min-height: 76px;
  /* #endif */
}
.mine-shortcuts.panel {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  padding: 4px;
}
.mine-shortcut {
  flex: 1;
  min-width: 0;
  border-radius: var(--fishing-control-radius, 14px);
}
.mine-shortcut__content {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  padding: 8px 0;
}
.mine-shortcut__label {
  color: var(--ink);
  margin-top: 6px;
  font-size: var(--fishing-label-size, 13px);
  line-height: 1.4;
  font-weight: 500;
  text-align: center;
}
/* #ifdef H5 */
.mine-view {
  --mine-two-lines: calc(var(--mobile-type-title, 16px) * 1.35 + 4px + var(--mobile-type-label, 13px) * 3);
}
.mine-view--large { --mobile-skeleton-row-height: var(--mine-two-lines); }
@media (max-width: 360px) {
  .mine-view { --mobile-skeleton-row-height: var(--mine-two-lines); }
}
/* #endif */
.mine-profile__identity {
  min-height: var(--mobile-skeleton-row-height, 48px);
  --mine-profile-identity-gap: var(--fishing-gap);
  display: flex;
  flex-direction: row;
  flex: 1 1 calc(48px + var(--fishing-gap) + 5rem);
  min-width: 0;
  /* #ifndef APP && VUE3-VAPOR */
  column-gap: var(--mine-profile-identity-gap);
  /* #endif */
  align-items: flex-start;
}
.mine-profile__identity--guest {
  min-height: 48px;
  --mine-profile-identity-gap: var(--fishing-gap-small);
}
.mine-profile__copy {
  display: flex;
  flex: 1;
  align-self: center;
  flex-direction: column;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px;
  /* #endif */
  min-width: 0;
}
.mine-profile__name.heading {
  font-size: var(--mobile-type-title, 16px);
  font-weight: 600;
  line-height: 1.35;
  overflow-wrap: anywhere;
  /* #ifdef H5 */
  text-wrap: balance;
  /* #endif */
}
.mine-profile__bio {
  /* #ifndef APP && VUE3-VAPOR */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  /* #endif */
  overflow: hidden;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.mine-profile__edit {
  display: flex;
  flex-direction: row;
  align-items: center;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 6px;
  /* #endif */
  margin-left: auto;
  /* #ifndef APP && VUE3-VAPOR */
max-width: 100%;
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
flex-shrink: 1;
/* #endif */
  font-size: var(--fishing-label-size);
  line-height: 1.5;
  color: var(--lake);
}

.mine-menu__copy {
  /* #ifndef APP && VUE3-VAPOR */
  gap: 2px;
  /* #endif */
}
/* #ifdef APP && VUE3-VAPOR */
.mine-profile__initial { color: var(--lake); font-size: var(--mobile-type-subtitle, 15px); font-weight: 650; }
.mine-profile__layout { width: 100%; justify-content: center; }
.mine-profile__identity { flex: none; width: 100%; }
.mine-shortcut { justify-content: center; align-items: center; }
.mine-record-action__label { margin-left: 8px; color: var(--on-lake); font-size: var(--fishing-action-size, 14px); font-weight: 650; line-height: 1.45; }
.mine-menu__copy { margin-left: 12px; margin-right: 12px; }
.mine-profile__copy { margin-left: 10px; }
.mine-profile__copy--guest { margin-left: 8px; }
.mine-profile__bio { margin-top: 4px; }
.mine-menu__caption { margin-top: 2px; }
.mine-profile__edit-label {
  margin-right: 6px;
  color: var(--lake);
  font-size: var(--fishing-label-size);
  line-height: 1.5;
}
/* #endif */
</style>
