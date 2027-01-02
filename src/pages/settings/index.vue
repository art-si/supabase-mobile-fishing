<script setup lang="ts">
import { UserFacingError } from '@/utils/account/user-errors'

import { ref, watch } from 'vue'
import { onShow, onHide, onUnload } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishMark from '@/components/layout/FishMark/index.vue'
import ReportEmailContactSheet from '@/components/reports/ReportEmailContactSheet/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
import { useMutation } from '@/composables/requests/useMutation'
import {
  sessionRequest,
  saveSession,
  clearPrivateDrafts,
  sessionScope,
  sessionNotice
} from '@/api/account/session'
import { moderation } from '@/api/content/moderation'
import { rememberedLogin } from '@/stores/login/login-memory'
const installedVersion = uni.getAppBaseInfo().appVersion || ''
const appearance = useAppearanceStore()
const auth = useAuthStore(),
  { busy, error, run } = useMutation(),
  deletion = ref(false),
  deletionKeyboardHeight = ref(0),
  logoutOpen = ref(false),
  confirmText = ref('')
const emailContactOpen = ref(false), emailContactNotice = ref('')
import { nativeMenuRowStyle as settingsRowStyle } from '@mobile-core/native-style-tokens'
const reviewRow = ref<'hidden' | 'checking' | 'allowed'>('hidden')
let accessVersion = 0
let settingsVisible = false
function suspendAccess() {
  settingsVisible = false
  accessVersion++
  // Keep the existing row's height on return, never its permission.
  if (reviewRow.value === 'allowed') reviewRow.value = 'checking'
}
async function checkAccess() {
  const current = ++accessVersion
  if (!settingsVisible || !auth.signedIn) {
    reviewRow.value = 'hidden'
    return
  }
  if (reviewRow.value === 'allowed') reviewRow.value = 'checking'
  try {
    const result = await moderation<{ allowed: boolean }>('access')
    if (current === accessVersion) reviewRow.value = result.allowed ? 'allowed' : 'hidden'
  } catch {
    if (current === accessVersion) reviewRow.value = 'hidden'
  }
}
function openReview() {
  if (settingsVisible && auth.signedIn && reviewRow.value === 'allowed')
    uni.navigateTo({ url: '/pages/moderation/index' })
}
onShow(() => {
  settingsVisible = true
  void checkAccess()
})
onHide(suspendAccess)
onUnload(suspendAccess)
watch(deletion, (open) => {
  error.value = ''
  confirmText.value = ''
  if (open) return
  deletionKeyboardHeight.value = 0
}, { flush: 'sync' })
watch(
  () => auth.context,
  () => {
    deletion.value = false
    logoutOpen.value = false
    emailContactOpen.value = false
    emailContactNotice.value = ''
    confirmText.value = ''
    reviewRow.value = 'hidden'
    void checkAccess()
  },
  { flush: 'sync' }
)
// Let the native popup finish its fade before reLaunch destroys the settings page.
let confirmedLogoutScope: number | undefined
function confirmLogout() {
  confirmedLogoutScope = sessionScope.value
}
async function afterLogoutClose() {
  const scope = confirmedLogoutScope
  confirmedLogoutScope = undefined
  if (scope !== sessionScope.value) return
  await run(async () => {
    const result = await auth.signOut()
    if (!result.warning && result.scope === sessionScope.value)
      uni.reLaunch({ url: '/pages/home/index' })
  })
}
async function deleteAccount() {
  await run(async () => {
    if (confirmText.value !== '注销') throw new UserFacingError('请填写“注销”确认')
    const owner = auth.userId
    await sessionRequest('/functions/v1/account-delete', {
      method: 'POST',
      data: { confirmation: 'DELETE_MY_ACCOUNT' }
    })
    const draftsCleared = clearPrivateDrafts(owner)
    let memoryCleared = true
    try {
      await rememberedLogin.forgetOwner(owner)
    } catch {
      memoryCleared = false
    }
    const sessionCleared = await saveSession(null)
    if (!draftsCleared || !sessionCleared || !memoryCleared)
      sessionNotice.value = '线上账号已注销，但本机存储未能完全清理。请清除此应用的网站数据。'
    deletion.value = false
    uni.reLaunch({ url: '/pages/home/index' })
  })
}
</script>
<template>
  <FishingShell title="设置与隐私" back
    ><view class="fishing-content stack">
      <view class="panel fishing-menu fishing-menu--inset">
        <MobileAction class="list-row settings-row" :style="settingsRowStyle(true)" aria-label="外观设置"
          @click="uni.navigateTo({ url: '/pages/settings/Appearance' })">
          <MobileIcon name="sliders2" :size="22" :color="appearance.palette.lake" />
          <view class="settings-nav-copy"><text class="menu-label">外观设置</text><text class="caption settings-nav-caption">显示模式、主题色和液态玻璃</text></view>
          <MobileIcon class="settings-link-arrow" name="chevron" :size="14" :color="appearance.palette.reed" />
        </MobileAction>
      </view>
      <view v-if="auth.signedIn" class="panel fishing-menu fishing-menu--inset mobile-stack-item">
        <MobileAction class="list-row settings-row" :style="settingsRowStyle(true)" @click="uni.navigateTo({ url: '/pages/account/Security' })">
          <MobileIcon name="lock" :size="22" :color="appearance.palette.lake" />
          <view class="settings-nav-copy"><text class="menu-label">账号与安全</text><text class="caption settings-nav-caption">手机号、登录邮箱和密码</text></view>
          <MobileIcon class="settings-link-arrow" name="chevron" :size="14" :color="appearance.palette.reed" />
        </MobileAction>
        <view class="fishing-menu__divider" aria-hidden="true" />
        <MobileAction class="list-row settings-row" :style="settingsRowStyle(true)" @click="uni.navigateTo({ url: '/pages/notifications/index?settings=1' })">
          <MobileIcon name="notice" :size="22" :color="appearance.palette.lake" />
          <view class="settings-nav-copy"><text class="menu-label">通知设置</text><text class="caption settings-nav-caption">点赞、评论与回复</text></view>
          <MobileIcon class="settings-link-arrow" name="chevron" :size="14" :color="appearance.palette.reed" />
        </MobileAction>
        <view class="fishing-menu__divider" aria-hidden="true" />
        <MobileAction class="list-row settings-row" :style="settingsRowStyle(true)" @click="emailContactOpen = true">
          <MobileIcon name="person-card" :size="22" :color="appearance.palette.lake" />
          <view class="settings-nav-copy"><text class="menu-label">我的邮箱资料</text><text class="caption settings-nav-caption">官方渠道邮件联系</text></view>
          <MobileIcon class="settings-link-arrow" name="chevron" :size="14" :color="appearance.palette.reed" />
        </MobileAction>
        <view v-if="reviewRow !== 'hidden'" class="fishing-menu__divider" aria-hidden="true" />
        <MobileAction v-if="reviewRow !== 'hidden'" class="list-row settings-row" :style="settingsRowStyle(true)"
          :disabled="reviewRow !== 'allowed'" :aria-busy="reviewRow === 'checking'" @click="openReview">
          <MobileIcon name="shield" :size="22" :color="appearance.palette.lake" />
          <view class="settings-nav-copy"><text class="menu-label">内容审核</text><text class="caption settings-nav-caption">{{ reviewRow === 'checking' ? '正在核实' : '待审内容' }}</text></view>
          <MobileIcon class="settings-link-arrow" name="chevron" :size="14" :color="appearance.palette.reed" />
        </MobileAction>
      </view>
      <text v-if="emailContactNotice" class="notice" role="status">{{ emailContactNotice }}</text>
      <view class="settings-privacy mobile-stack-item">
        <MobileSectionHeading title="位置隐私" icon="location" />
        <text class="muted settings-privacy-copy">新建动态和钓位默认公开，保存前可调整谁可以看。钓位展示精确位置，出钓日志仅自己可见。</text>
      </view>
      <view class="panel fishing-menu fishing-menu--inset mobile-stack-item">
        <MobileAction class="list-row settings-row" :style="settingsRowStyle(true)" @click="uni.navigateTo({ url: '/pages/settings/Legal?type=privacy' })">
          <MobileIcon name="shield-lock" :size="22" :color="appearance.palette.lake" />
          <text class="grow menu-label settings-nav-label">隐私说明</text>
          <MobileIcon class="settings-link-arrow" name="chevron" :size="14" :color="appearance.palette.reed" />
        </MobileAction>
        <view class="fishing-menu__divider" aria-hidden="true" />
        <MobileAction class="list-row settings-row" :style="settingsRowStyle(true)" @click="uni.navigateTo({ url: '/pages/settings/Legal?type=terms' })">
          <MobileIcon name="document" :size="22" :color="appearance.palette.lake" />
          <text class="grow menu-label settings-nav-label">用户协议</text>
          <MobileIcon class="settings-link-arrow" name="chevron" :size="14" :color="appearance.palette.reed" />
        </MobileAction>
        <view class="fishing-menu__divider" aria-hidden="true" />
        <MobileAction class="list-row settings-row" :style="settingsRowStyle(true)" @click="uni.navigateTo({ url: '/pages/contact/index' })">
          <MobileIcon name="message" :size="22" :color="appearance.palette.lake" />
          <text class="grow menu-label settings-nav-label">联系与反馈</text>
          <MobileIcon class="settings-link-arrow" name="chevron" :size="14" :color="appearance.palette.reed" />
        </MobileAction>
      </view>
      <template v-if="auth.signedIn"
        ><MobileAction class="secondary mobile-stack-item" :disabled="busy" @click="logoutOpen = true">退出登录</MobileAction
        ><MobileAction
          id="delete-account-trigger"
          class="text-action settings-delete mobile-stack-item"
          :disabled="busy"
          @click="deletion = true"
          ><text class="settings-delete-label" :style="{ color: busy ? appearance.palette.reed : appearance.palette.danger }"
            >注销账号</text
          ></MobileAction
        ></template
      ><text v-if="error && !deletion" class="error" role="alert">{{ error }}</text
      ><view class="settings-brand mobile-stack-item">
        <FishMark :size="32" tone="muted" />
        <text class="caption settings-brand-label">钓友集{{ installedVersion ? ' ' + installedVersion : '' }}</text>
      </view> </view
    ><MobileBottomSheet
      content-insets v-model="deletion"
      title="注销钓友集账号"
      close-label="取消注销"
      trigger-id="delete-account-trigger"
      :keyboard-height="deletionKeyboardHeight"
      :body-scroll-target="deletionKeyboardHeight > 0 ? 'delete-confirmation' : undefined"
      :busy="busy"
      ><view class="stack fishing-sheet-content"
        ><text class="body"
          >注销将删除你的资料、发布、日志、钓位、上传图片和私密上报材料。此操作不可撤销。对方已保存的截图无法追回。</text
        ><text class="muted mobile-stack-item"
          >为保护账号，需要最近 5 分钟内用手机号重新验证。注销未完成时，账号会保留。</text
        ><MobileField v-if="deletion" no-bottom-space class="mobile-stack-item"
          v-model="confirmText"
          :disabled="busy"
          field="delete-confirmation"
          label="输入“注销”确认"
          :adjust-position="false"
          @keyboard="deletionKeyboardHeight = deletion ? $event : 0"
        /><text v-if="error" class="error mobile-stack-item" role="alert">{{ error }}</text
        ><MobileAction
          class="danger mobile-stack-item"
          :disabled="busy || confirmText !== '注销'"
          @click="deleteAccount"
          >永久注销账号</MobileAction
        ></view
      ></MobileBottomSheet
    ><MobileConfirmDialog
      v-model="logoutOpen"
      title="退出登录？"
      message="退出会清除这台设备上当前账号未提交的鱼情、钓位和水域线索草稿。已保存的记录不会删除，其他设备不受影响。"
      confirm-text="清除草稿并退出"
      @confirm="confirmLogout"
      @after-close="afterLogoutClose"
    />
    <template #overlay>
      <ReportEmailContactSheet v-model="emailContactOpen" native-hosted
        @saved="emailContactNotice = '邮箱资料已保存在本机'"
        @cleared="emailContactNotice = '本机邮箱资料已清除'" />
    </template>
  </FishingShell>
</template>

<style scoped>
.settings-link-arrow {
  flex: none;
}
.settings-nav-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 2px;
  /* #endif */
}
.settings-privacy {
  display: flex;
  flex-direction: column;
  padding: 0 8px;
  /* #ifdef APP-HARMONY */
  --mobile-section-heading-gap: 4px;
  /* #endif */
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px;
  /* #endif */
}
/* #ifdef APP && VUE3-VAPOR */
.settings-nav-caption { margin-top: 2px; }
.settings-brand { flex-direction: row; }
.settings-brand-label { margin-left: 8px; }
.settings-nav-copy, .settings-nav-label { margin-left: 12px; margin-right: 12px; min-width: 0; }
/* #endif */
.settings-delete.mobile-action {
  align-self: stretch;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: var(--danger);
  min-height: 48px;
}
.settings-delete-label {
  font-size: var(--fishing-label-size, 13px);
  font-weight: 400;
}
.settings-brand {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px;
  /* #endif */
  text-align: center;
}
</style>
