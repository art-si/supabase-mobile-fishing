<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = withDefaults(defineProps<{ panelVisible?: boolean }>(), { panelVisible: true })
import { onMounted, ref, watch } from 'vue'
// #ifdef H5
import { nextTick } from 'vue'
import { elementOf, type ElementTarget } from '@mobile-core/form-focus'
const settingsAction = ref<ElementTarget>()
let returnFocus: HTMLElement | undefined
// #endif
import MobileAction from '@mobile-core/components/MobileAction.vue'

import MobileAvatar from '@mobile-core/components/MobileAvatar.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import FishMark from './FishMark.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
import { useResource } from '@/composables/useResource'
import { read } from '@/services/repository'
import { accountPasswordConfigured } from '@/services/account-security'
import type { PersonDetail } from '@/domain/models'
const auth = useAuthStore()
const appearance = useAppearanceStore()
const needsPassword = ref(false)
watch(() => auth.context, () => { needsPassword.value = false })
async function checkPassword() {
  if (!auth.signedIn) return
  const scope = auth.context
  // This is a reminder for people who left setup. It must not block their profile.
  const configured = await accountPasswordConfigured().catch(() => undefined)
  if (scope === auth.context) needsPassword.value = configured === false
}
onMounted(checkPassword)
const { data, error, loading, load } = useResource(
  () =>
    auth.signedIn ? read<PersonDetail>('profile', { id: auth.userId }) : Promise.resolve(null),
  null as PersonDetail | null
)
watch(
  () => auth.userId,
  () => void load(),
  { immediate: true }
)
const links = [
  {
    label: '我的收藏',
    icon: 'flag',
    url: '/pages/mine/library?type=saved'
  },
  {
    label: '我的记录',
    icon: 'photo',
    url: '/pages/mine/library?type=posts'
  },
  {
    label: '我的钓位',
    icon: 'location',
    url: '/pages/mine/library?type=spots'
  }
]
// #ifdef APP && VUE3-VAPOR
import { computed, inject } from 'vue'
import MobileControlRow from '@mobile-core/components/MobileControlRow.vue'
import { systemInsetsKey, useSystemInsets } from '@mobile-core/system-insets'
const nativeInsets = inject(systemInsetsKey, useSystemInsets, true)
const profileIdentityBasis = computed(() => {
  if (!auth.signedIn) return 0
  const profile = data.value?.profile
  // Let the text use the remaining width before wrapping the edit action.
  const textUnits = profile?.nickname || profile?.bio ? 4 : 2
  const inputSize = Number.parseFloat(nativeInsets.value['--mobile-type-input'] || '16')
  return 48 + 10 + textUnits * inputSize
})
const profileEditBasis = computed(() => auth.signedIn
  ? 4 * Number.parseFloat(nativeInsets.value['--mobile-type-label'] || '13') + 20 : 14)
// #endif
import { nativeMenuRowStyle as menuRowStyle } from '@mobile-core/native-style-tokens'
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
  await Promise.all([load(), checkPassword()])
}
defineExpose({ refresh, restoreSettingsFocus })
</script>
<template>
  <view v-if="props.panelVisible" class="stack mine-view">
    <MobileLoadError
      v-if="auth.signedIn && error"
      :title="data ? '钓友资料暂未更新' : '钓友资料暂未加载'"
      :message="data ? '仍显示上次读取的资料。收藏、记录和设置可以照常使用。' : '暂时无法显示头像和昵称。收藏、记录和设置可以照常使用。'"
      retry-text="重试读取资料"
      @retry="load"
    />
    <MobileSkeleton v-if="loading && auth.signedIn && !data" label="正在读取你的出钓资料…" />
    <MobileAction
      v-if="!auth.signedIn || data"
      class="panel mine-profile"
      :style="{ '--mobile-avatar-background': appearance.palette.lakeSoft }"
      variant="card"
      :wrap="auth.signedIn"
      :class="{ 'mine-profile--guest': !auth.signedIn, 'mobile-stack-item': !!error }"
      :aria-label="auth.signedIn ? '编辑钓友资料' : '手机号登录或注册'"
      @click="open('/pages/mine/profile')"
    >
      <!-- #ifdef APP && VUE3-VAPOR -->
      <MobileControlRow class="mine-profile__layout" :field-basis="profileIdentityBasis" :action-basis="profileEditBasis"
        :field-grow="1" :action-grow="0" :scale-basis="false" action-align="end" :gap="10" :row-gap="4" align="center">
      <!-- #endif -->
      <view class="mine-profile__identity" :class="{ 'mine-profile__identity--guest': !auth.signedIn }">
        <MobileAvatar :src="data?.profile.avatar?.url" :name="data?.profile.nickname" :size="48"
          :style="{ backgroundColor: appearance.palette.lakeSoft }">
          <FishMark v-if="!data?.profile.nickname" :size="34" />
          <text v-else class="mine-profile__initial">{{ Array.from(data.profile.nickname.trim())[0] }}</text>
        </MobileAvatar>
        <view class="mine-profile__copy" :class="{ 'mine-profile__copy--guest': !auth.signedIn }">
          <text class="heading mine-profile__name">{{
            auth.signedIn ? data?.profile.nickname || '钓友' : '登录或注册'
          }}</text>
          <text v-if="data?.profile.bio || !auth.signedIn" class="muted mine-profile__bio" :max-lines="2">{{
            data?.profile.bio || '同步收藏、钓位与出钓记录'
          }}</text>
        </view>
      </view>
      <!-- #ifdef APP && VUE3-VAPOR -->
      <template #action>
      <!-- #endif -->
      <view class="mine-profile__edit">
        <text v-if="auth.signedIn" class="mine-profile__edit-label">编辑资料</text>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.lake" />
      </view>
      <!-- #ifdef APP && VUE3-VAPOR -->
      </template>
      </MobileControlRow>
      <!-- #endif -->
    </MobileAction>
    <MobileAction v-if="auth.signedIn && needsPassword" class="panel list-row mine-menu__entry mobile-stack-item"
      aria-label="设置登录密码" :style="menuRowStyle(true)" @click="open('/pages/account/password?mode=set')">
      <view class="fishing-menu__icon"><MobileIcon name="shield" :size="18" :color="appearance.palette.lake" /></view>
      <view class="grow stack stack--tight mine-menu__copy">
        <text class="menu-label">设置登录密码</text>
        <text class="caption">下次可用钓友号或手机号和密码登录</text>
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
    <MobileAction class="primary mine-record-action mobile-stack-item" tone="primary" @click="open('/pages/post/compose', false)">
      <MobileIcon name="add" :size="18" :color="appearance.palette.onLake" />
      <text class="mine-record-action__label">记录鱼情</text>
    </MobileAction>
    <view class="panel fishing-menu mobile-stack-item">
      <MobileAction class="list-row mine-inbox" aria-label="通知" :style="menuRowStyle(false)" @click="open('/pages/notifications/index', false)">
        <view class="fishing-menu__icon"><MobileIcon name="notice" :size="18" :color="appearance.palette.lake" /></view>
        <text class="grow menu-label mine-menu__copy">通知</text>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.reed" />
      </MobileAction>
      <MobileAction class="list-row mine-map" aria-label="水域地图" :style="menuRowStyle(false)" @click="open('/pages/map/index', false)">
        <view class="fishing-menu__icon"><MobileIcon name="location-fill" :size="18" :color="appearance.palette.lake" /></view>
        <text class="grow menu-label mine-menu__copy">水域地图</text>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.reed" />
      </MobileAction>
      <MobileAction class="list-row mine-menu__entry" :style="menuRowStyle(false)" @click="open('/pages/content-report/index')">
        <view class="fishing-menu__icon"><MobileIcon name="shield" :size="18" :color="appearance.palette.lake" /></view>
        <view class="grow stack stack--tight mine-menu__copy mine-menu__copy--with-caption">
          <text class="menu-label">我的社区举报</text>
          <text class="caption mine-menu__caption">查看社区内容与钓位纠错进度</text>
        </view>
        <MobileIcon name="chevron" :size="14" :color="appearance.palette.reed" />
      </MobileAction>
      <MobileAction ref="settingsAction" class="list-row mine-settings" :style="menuRowStyle(true)" @click="open('/pages/settings/index', false)">
        <view class="fishing-menu__icon"><MobileIcon name="settings" :size="18" :color="appearance.palette.lake" /></view>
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
  --mobile-action-card-gap: var(--fishing-gap);
  --mobile-action-card-inset: var(--fishing-card-padding);
}
.mine-profile {
  --mobile-workspace-accent-soft: var(--paper);
  min-height: 76px;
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
.mine-profile__identity {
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
  /* #ifdef H5 */
  font-size: clamp(16px, 1rem, 24px);
  /* #endif */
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
/* Vapor adds the two 12px card insets outside its content minimum. */
.mine-view { --mobile-action-card-inset: 12px; }
.mine-profile { min-height: 52px; }
.mine-profile__initial { color: var(--lake); font-size: var(--mobile-type-subtitle, 15px); font-weight: 650; }
.mine-profile__layout { width: 100%; min-height: 52px; justify-content: center; }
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
