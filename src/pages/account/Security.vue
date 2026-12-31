<script setup lang="ts">
import { ref, watch } from 'vue'
import { onShow, onHide } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import { useAuthStore } from '@/stores/auth'
import { accountIdentity } from '@/api/account/account-security'
import { maskPhone } from '@/utils/account/account-security'
import { errorText } from '@/utils/shared/rules'
import { hydrateSession } from '@/api/account/session'
import { read } from '@/api/content/repository'
import type { PersonDetail } from '@/utils/shared/models'
const auth = useAuthStore()
const phone = ref(''),
  handle = ref(''),
  copyFeedback = ref(''),
  loading = ref(true),
  error = ref('')
let version = 0
let active = false
async function load() {
  const current = ++version
  loading.value = true
  error.value = ''
  phone.value = ''
  handle.value = ''
  copyFeedback.value = ''
  try {
    await hydrateSession()
    if (!auth.signedIn) return
    const identity = await accountIdentity()
    if (current !== version) return
    const detail = await read<PersonDetail>('profile', { id: identity.id })
    if (current === version && auth.userId === identity.id) {
      phone.value = identity.phone
      if (detail?.profile?.id === identity.id) handle.value = detail.profile.handle
    }
  } catch (e) {
    if (current === version) error.value = errorText(e)
  } finally {
    if (current === version) loading.value = false
  }
}
onShow(() => {
  active = true
  void load()
})
onHide(() => {
  active = false
  version++
  phone.value = ''
  handle.value = ''
  copyFeedback.value = ''
})
function copyHandle() {
  if (!handle.value) return
  const current = version
  uni.setClipboardData({
    data: handle.value,
    showToast: false,
    success() {
      if (current === version) copyFeedback.value = '钓友号已复制'
    },
    fail() {
      if (current === version) copyFeedback.value = '复制未完成，请长按钓友号复制'
    }
  })
}
watch(
  () => auth.context,
  () => {
    version++
    phone.value = ''
    handle.value = ''
    copyFeedback.value = ''
    error.value = ''
    if (active) void load()
  }
)
</script>
<template>
  <FishingShell title="账号与安全" back narrow>
    <view v-if="!auth.signedIn" class="fishing-content stack">
      <FishingEmptyState icon="shield" show-actions title="登录后管理账号"
        description="查看钓友号，管理手机号、登录邮箱和密码。">
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
    </view>
    <view v-else class="fishing-content account-content mobile-inset-fields">
      <text v-if="loading" class="caption account-section account-caption" role="status">正在读取账号…</text>
      <template v-else>
        <view v-if="handle" class="account-section account-handle-row">
          <view class="account-row-copy">
            <text class="account-description">钓友号</text>
            <text class="account-handle" selectable>{{ handle }}</text>
            <text v-if="copyFeedback" class="caption account-caption" role="status">{{ copyFeedback }}</text>
          </view>
          <MobileAction class="text-action" aria-label="复制钓友号" @click="copyHandle">复制</MobileAction>
        </view>
        <view class="account-heading account-section"
          ><text class="account-title" role="heading" aria-level="1">登录方式</text
          ><text class="account-description">钓友号、手机号和已验证邮箱共用同一个账号。</text></view
        >
        <view v-if="phone" class="account-list account-section mobile-account-card">
          <MobileAction class="list-row account-row" @click="uni.navigateTo({ url: '/pages/account/Phone' })"
            ><view class="account-row-copy"
              ><text class="menu-label">绑定手机号</text
              ><text class="caption account-caption account-row-value">{{ maskPhone(phone) }}</text></view
            ><text class="caption account-caption account-row-tail">更换</text><MobileIcon name="chevron" :size="14"
          /></MobileAction>
          <MobileAction class="list-row account-row" @click="uni.navigateTo({ url: '/pages/account/Email' })">
            <view class="account-row-copy">
              <text class="menu-label">登录邮箱</text>
              <text class="caption account-caption account-row-value">绑定或更换邮箱</text>
            </view>
            <MobileIcon name="chevron" :size="14" />
          </MobileAction>
          <MobileAction
            class="list-row account-row account-row--last"
            @click="uni.navigateTo({ url: '/pages/account/Password?mode=set' })"
            ><view class="account-row-copy"
              ><text class="menu-label">登录密码</text
              ><text class="caption account-caption account-row-value">通过短信验证设置或重置</text></view
            ><MobileIcon name="chevron" :size="14"
          /></MobileAction>
        </view>
        <text v-if="phone" class="caption account-section account-caption">钓友号固定，昵称可在个人资料中修改。更换手机号不影响记录、收藏和关注。</text>
        <view class="account-list account-section mobile-account-card">
          <MobileAction class="list-row account-row account-row--last" @click="uni.navigateTo({ url: '/pages/account/Connections' })">
            <text class="menu-label">第三方账号</text>
            <MobileIcon name="chevron" :size="14" aria-hidden="true" />
          </MobileAction>
        </view>
        <text v-if="phone" class="caption account-section account-caption">登录状态会自动保存。主动退出、登录失效或更换设备后，需要重新登录。</text>
        <text v-if="error" class="error account-section" role="alert">{{ error }}</text>
        <MobileAction v-if="error" class="secondary account-section" @click="load">重新读取</MobileAction>
      </template>
    </view>
  </FishingShell>
</template>
<style scoped>
.account-handle-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  background-color: var(--lake-soft);
  border-radius: var(--fishing-card-radius, 18px);
  padding: 12px;
}
.account-handle {
  font-size: var(--mobile-type-heading, 16px);
  font-weight: 650;
  line-height: 1.45;
  color: var(--ink);
  overflow-wrap: anywhere;
}
/* #ifndef APP */
.account-handle-row .account-row-copy {
  flex: 1;
  min-inline-size: 0;
}
.account-handle-row .caption {
  overflow-wrap: anywhere;
}
/* #endif */
</style>
