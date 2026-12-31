<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import { onShow, onHide, onUnload } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import AccountPhoneVerification from '@/components/account/AccountPhoneVerification/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import { accountIdentity, createAccountSecurityFlow } from '@/api/account/account-security'
import { hydrateSession } from '@/api/account/session'
import { maskPhone } from '@/utils/account/account-security'
import { errorText } from '@/utils/shared/rules'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { AccountVerificationState } from '@/stores/login/verification-return-state'
// #ifdef H5
import { rememberVerificationReturn, takeVerificationReturn, clearVerificationReturn } from '@/stores/login/verification-return-state'
// #endif
const auth = useAuthStore()
const verificationControl = ref<InstanceType<typeof AccountPhoneVerification>>()
const savedVerification = shallowRef<AccountVerificationState>()
// #ifdef H5
savedVerification.value = takeVerificationReturn(auth.context)
// #endif
const step = ref(1),
  phone = ref(''),
  oldPhone = ref(''),
  error = ref(''),
  busy = ref(false),
  loading = ref(true),
  active = ref(false)
const flow = shallowRef<ReturnType<typeof createAccountSecurityFlow>>()
let version = 0
let alive = true
watch(
  () => auth.context,
  () => {
    if (!alive) return
    savedVerification.value = undefined
    if (loading.value) return
    version++
    flow.value?.cancel()
    flow.value = undefined
    phone.value = ''
    oldPhone.value = ''
    step.value = 1
    busy.value = false
    error.value = '账号状态已变化，请重新打开页面'
  }
)
async function open() {
  const current = ++version
  active.value = true
  step.value = 1
  loading.value = true
  error.value = ''
  phone.value = ''
  busy.value = false
  try {
    await hydrateSession()
    if (current !== version || !auth.signedIn) return
    const identity = await accountIdentity()
    if (current !== version) return
    oldPhone.value = identity.phone
    phone.value = identity.phone
    flow.value = createAccountSecurityFlow(identity.id, () => alive && current === version)
  } catch (e) {
    if (current === version) error.value = errorText(e)
  } finally {
    if (current === version) loading.value = false
  }
}
onShow(() => {
  // #ifdef H5
  clearVerificationReturn()
  // #endif
  active.value = true
  if (!flow.value && step.value !== 3) void open()
})
onHide(() => {
  active.value = false
})
onUnload(() => {
  alive = false
  version++
  flow.value?.cancel()
  flow.value = undefined
  phone.value = ''
  oldPhone.value = ''
  step.value = 1
})
async function send(number: string) {
  if (!flow.value) throw new ApiError('请重新打开页面后重试', 0, 'ACCOUNT_FLOW_EXPIRED')
  if (step.value === 1) await flow.value.send(oldPhone.value)
  else await flow.value.sendNew(number)
}
async function verify(number: string, token: string) {
  if (!flow.value) throw new ApiError('请重新打开页面后重试', 0, 'ACCOUNT_FLOW_EXPIRED')
  if (step.value === 1) await flow.value.verify(oldPhone.value, token)
  else await flow.value.verifyNew(number, token)
}
function verified() {
  savedVerification.value = undefined
  busy.value = false
  if (step.value === 1) {
    step.value = 2
    phone.value = ''
  } else step.value = 3
}
function openHelp() {
  if (busy.value) return
  // #ifdef H5
  const state = verificationControl.value?.snapshot()
  if (state) rememberVerificationReturn(state, auth.context)
  else clearVerificationReturn()
  // #endif
  uni.navigateTo({ url: '/pages/contact/index', fail() {
    // #ifdef H5
    clearVerificationReturn()
    // #endif
  } })
}
function restart() {
  savedVerification.value = undefined
  flow.value?.cancel()
  flow.value = undefined
  void open()
}
</script>
<template>
  <FishingShell title="更换手机号" back narrow :confirm-back="async () => !busy">
    <view v-if="!auth.signedIn" class="fishing-content stack">
      <FishingEmptyState icon="shield" show-actions title="登录后更换手机号"
        description="先验证原手机号，再绑定新号码。记录和收藏都会保留。">
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
    </view>
    <view v-else class="fishing-content account-content mobile-inset-fields">
      <text v-if="loading" class="caption account-section account-caption" role="status">正在读取手机号…</text>
      <template v-else-if="step === 3">
        <view class="account-heading account-section" role="status"
          ><text class="account-title" role="heading" aria-level="1">手机号已换绑</text
          ><text class="account-description"
            >新手机号 {{ maskPhone(phone) }} 已生效。资料、记录、收藏和关注关系均已保留。</text
          ></view
        >
        <text class="caption account-section account-caption">以后请使用新手机号登录，原手机号将无法进入此账号。</text>
        <MobileAction class="primary account-section" @click="uni.navigateBack()">完成</MobileAction>
      </template>
      <template v-else>
        <view class="account-heading account-section"
          ><text class="account-step">{{
            step === 1 ? '1 / 2 · 验证原手机号' : '2 / 2 · 绑定新手机号'
          }}</text
          ><text class="account-title" role="heading" aria-level="1">{{
            step === 1 ? '确认是你本人' : '验证新手机号'
          }}</text
          ><text class="account-description">{{
            step === 1
              ? '先验证当前绑定的手机号，保护你的账号。'
              : '请在 5 分钟内完成。新手机号生效后，原手机号不再用于登录。'
          }}</text></view
        >
        <AccountPhoneVerification class="account-section"
          ref="verificationControl"
          :initial-state="savedVerification"
          v-if="flow"
          :key="step"
          v-model="phone"
          :readonly-phone="step === 1"
          :send="send"
          :verify="verify"
          :submit-label="step === 2 ? '确认换绑' : '验证并继续'"
          @verified="verified"
          @busy="busy = $event"
        />
        <text v-if="error" class="error account-section" role="alert">{{ error }}</text>
        <MobileAction v-if="!flow" class="secondary account-section" @click="open">重新读取</MobileAction>
        <view v-if="step === 2" class="account-links account-section"
          ><MobileAction class="text-action" :disabled="busy" @click="restart"
            >重新验证原手机号</MobileAction
          ></view
        >
        <MobileAction
          v-if="step === 1"
          class="text-action account-section"
          :disabled="busy"
          @click="openHelp"
          >原手机号无法接收短信？联系运营者</MobileAction
        >
      </template>
    </view>
  </FishingShell>
</template>
