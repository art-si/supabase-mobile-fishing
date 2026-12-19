<script setup lang="ts">
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = withDefaults(defineProps<{ panelVisible?: boolean }>(), { panelVisible: true })
import { watch } from 'vue'
// #ifdef H5
import { nextTick, ref } from 'vue'
import { elementOf, type ElementTarget } from '@mobile-core/form-focus'
const settingsAction = ref<ElementTarget>()
let returnFromSettings = false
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
import type { PersonDetail } from '@/domain/models'
const auth = useAuthStore()
const appearance = useAppearanceStore()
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
    subtitle: '把喜欢的心得和钓位留住',
    icon: 'flag',
    url: '/pages/mine/library?type=saved'
  },
  {
    label: '我的记录',
    subtitle: '渔获与心得，都是经验',
    icon: 'photo',
    url: '/pages/mine/library?type=posts'
  },
  {
    label: '我的钓位',
    subtitle: '私人位置，由你决定分享范围',
    icon: 'location',
    url: '/pages/mine/library?type=spots'
  },
  {
    label: '我的社区举报',
    subtitle: '查看社区内容与钓位纠错进度',
    icon: 'flag',
    url: '/pages/content-report/index'
  }
]
// #ifdef APP && VUE3-VAPOR
import { computed, inject } from 'vue'
import MobileControlRow from '@mobile-core/components/MobileControlRow.vue'
import { systemInsetsKey, useSystemInsets } from '@mobile-core/system-insets'
import { nativeInsetRowStyle } from '@mobile-core/native-style-tokens'
const nativeInsets = inject(systemInsetsKey, useSystemInsets, true)
const profileIdentityBasis = computed(() => {
  if (!auth.signedIn) return 0
  const profile = data.value?.profile
  // Let the text use the remaining width before wrapping the edit action.
  const textUnits = profile?.nickname || profile?.bio ? 4 : 2
  const inputSize = Number.parseFloat(nativeInsets.value['--mobile-type-input'] || '16')
  return 56 + 12 + textUnits * inputSize
})
const profileEditBasis = computed(() => auth.signedIn
  ? 6 * Number.parseFloat(nativeInsets.value['--mobile-type-label'] || '13') + 22 : 16)
// #endif
function menuRowStyle(last: boolean) {
  // #ifdef APP && VUE3-VAPOR
  return nativeInsetRowStyle(56, 12, last ? 0 : 1)
  // #endif
}
function open(url: string) {
  if (auth.requireLogin()) uni.navigateTo({ url })
}
function openSettings() {
  // #ifdef H5
  returnFromSettings = true
  // #endif
  uni.navigateTo({
    url: '/pages/settings/index',
    fail() {
      // #ifdef H5
      returnFromSettings = false
      // #endif
    }
  })
}
async function restoreSettingsFocus() {
  // #ifdef H5
  if (!returnFromSettings) return
  returnFromSettings = false
  await nextTick()
  const target = elementOf(settingsAction.value)
  if (!target?.isConnected || !target.getClientRects().length) return
  if (!document.activeElement || document.activeElement === document.body)
    target.focus({ preventScroll: true })
  // #endif
}
defineExpose({ refresh: load, restoreSettingsFocus })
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
      variant="card"
      :wrap="auth.signedIn"
      :class="{ 'mine-profile--guest': !auth.signedIn, 'mobile-stack-item': !!error }"
      :aria-label="auth.signedIn ? '编辑钓友资料' : '手机号登录 / 注册'"
      @click="open('/pages/mine/profile')"
    >
      <!-- #ifdef APP && VUE3-VAPOR -->
      <MobileControlRow class="mine-profile__layout" :field-basis="profileIdentityBasis" :action-basis="profileEditBasis"
        :field-grow="1" :action-grow="0" :scale-basis="false" action-align="end" :gap="12" :row-gap="4" align="center">
      <!-- #endif -->
      <view class="mine-profile__identity" :class="{ 'mine-profile__identity--guest': !auth.signedIn }">
        <MobileAvatar :src="data?.profile.avatar?.url" :name="data?.profile.nickname" :size="56">
          <FishMark v-if="!data?.profile.nickname" :size="36" />
          <text v-else>{{ Array.from(data.profile.nickname.trim())[0] }}</text>
        </MobileAvatar>
        <view class="mine-profile__copy" :class="{ 'mine-profile__copy--guest': !auth.signedIn }">
          <text class="heading mine-profile__name">{{
            auth.signedIn ? data?.profile.nickname || '钓友' : '登录/注册'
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
        <text v-if="auth.signedIn" class="mine-profile__edit-label">编辑钓友资料</text>
        <MobileIcon name="chevron" :size="16" :color="appearance.palette.lake" />
      </view>
      <!-- #ifdef APP && VUE3-VAPOR -->
      </template>
      </MobileControlRow>
      <!-- #endif -->
    </MobileAction>
    <MobileAction class="primary mine-record-action mobile-stack-item" @click="uni.navigateTo({ url: '/pages/post/compose' })">
      <MobileIcon name="add" :size="20" :color="appearance.palette.onLake" />
      <text class="mine-record-action__label">记录鱼情</text>
    </MobileAction>
    <view class="panel fishing-menu mobile-stack-item"
      ><MobileAction v-for="(link, index) in links" :key="link.url" class="list-row mine-menu__entry"
        :style="menuRowStyle(index === links.length - 1)" @click="open(link.url)"
        ><view class="fishing-menu__icon"><MobileIcon :name="link.icon" :size="20" :color="appearance.palette.lake" /></view><view class="grow stack stack--tight mine-menu__copy"
          :class="{ 'mine-menu__copy--with-caption': link.url.includes('report') }"
          ><text class="menu-label">{{ link.label }}</text>
          <text v-if="link.url.includes('report')" class="caption mine-menu__caption">{{ link.subtitle }}</text></view
        ><MobileIcon name="chevron" :size="16" :color="appearance.palette.reed" /></MobileAction
    ></view>
    <MobileAction ref="settingsAction" class="panel list-row mine-settings mobile-stack-item" @click="openSettings"
      ><view class="fishing-menu__icon"><MobileIcon name="settings" :size="20" :color="appearance.palette.lake" /></view><text class="grow menu-label mine-menu__copy">设置与隐私</text
      ><MobileIcon name="chevron" :size="16" :color="appearance.palette.reed"
    /></MobileAction>
  </view>
</template>
<style scoped>
.mine-view {
  --mobile-action-card-gap: var(--fishing-gap);
  --mobile-action-card-inset: var(--fishing-inset);
}
.mine-profile__identity {
  --mine-profile-identity-gap: var(--fishing-gap);
  display: flex;
  flex-direction: row;
  flex: 1 1 calc(56px + var(--fishing-gap) + 8rem);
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
.mine-profile__name {
  overflow-wrap: anywhere;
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
  gap: 4px;
  /* #endif */
}
/* #ifdef APP && VUE3-VAPOR */
.mine-profile__layout { width: 100%; }
.mine-profile__identity { flex: none; width: 100%; }
.mine-settings.mobile-action.panel.list-row { padding-top: 0; padding-bottom: 0; }
.mine-record-action__label { margin-left: 8px; color: var(--on-lake); font-size: var(--fishing-action-size, 14px); font-weight: 650; line-height: 1.45; }
.mine-menu__copy { margin-left: 12px; margin-right: 12px; }
.mine-profile__copy { margin-left: 12px; }
.mine-profile__copy--guest { margin-left: 8px; }
.mine-profile__bio, .mine-menu__caption { margin-top: 4px; }
.mine-profile__edit-label {
  margin-right: 6px;
  color: var(--lake);
  font-size: var(--fishing-label-size);
  line-height: 1.5;
}
/* #endif */
</style>
