<script setup lang="ts">
import { computed, getCurrentInstance, onUnmounted, ref, watch } from 'vue'
import { usePageActivity } from '@mobile-core/page-activity'
import { appForeground } from '@/stores/entry/app-activity'
import { config } from '@/config/index'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import { nativeFieldOf, revealControl, type ElementTarget } from '@mobile-core/form-focus'
import { normalizeEmail } from '@/utils/account/account-security'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { hydrateSession } from '@/api/account/session'
import { emailIdentity, requestEmail, verifyEmail } from '@/api/account/account-security'
import { errorText } from '@/utils/shared/rules'

const auth = useAuthStore()
const address = ref(''), verified = ref(''), pending = ref(''), code = ref('')
const error = ref(''), notice = ref(''), busy = ref(false), ready = ref(false)
const addressError = ref(''), codeError = ref('')
const confirmedSide = ref<'' | 'current' | 'new'>('')
const useCode = ref(config.emailChangeCode)
const codeVersion = ref(0)
function clearCode() {
  // Recreate the native input too. A delayed model update can leave the previous OTP visible.
  codeVersion.value++
  code.value = codeError.value = ''
}
const remaining = ref(0)
let retryAt = 0
let timer: ReturnType<typeof setInterval> | undefined
function stopTimer() {
  if (timer !== undefined) clearInterval(timer)
  timer = undefined
}
function cooldown(until: number) {
  stopTimer()
  retryAt = until
  function tick() {
    remaining.value = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
    if (!remaining.value) stopTimer()
  }
  tick()
  if (remaining.value) timer = setInterval(tick, 1000)
}
onUnmounted(stopTimer)
const nativeScope = getCurrentInstance()?.proxy
const addressControl = ref<ElementTarget>(), codeControl = ref<ElementTarget>()
const verifying = computed(() => !!pending.value && address.value.trim().toLowerCase() === pending.value.toLowerCase())
const sendLabel = computed(() => {
  if (remaining.value) return remaining.value + ' 秒后可重新获取'
  if (config.emailChangeCode) return verifying.value ? '重新获取验证码' : '获取邮箱验证码'
  return verifying.value ? '重新发送验证邮件' : '发送验证邮件'
})
function enterCode() {
  useCode.value = true
  void revealControl('login-email-code', { nativeScope, when: () => verifying.value })
}
watch(address, () => {
  addressError.value = ''
  if (!verifying.value) {
    code.value = ''
    codeError.value = ''
  }
})
watch(code, () => { codeError.value = '' })
let version = 0
function clear() {
  version++
  cooldown(0)
  useCode.value = config.emailChangeCode
  confirmedSide.value = ''
  ready.value = false
  busy.value = false
  addressError.value = codeError.value = ''
  verified.value = pending.value = address.value = code.value = error.value = notice.value = ''
}
async function run(action: 'read' | 'send' | 'verify' | 'verifyCurrent') {
  if (busy.value || (action === 'send' && remaining.value > 0)) return
  const submitting = action === 'verify' || action === 'verifyCurrent'
  // #ifdef H5
  // Autofill and a quick submit may precede uni-input's model update.
  if (action !== 'read') address.value = nativeFieldOf(addressControl.value)?.value ?? address.value
  if (submitting) code.value = nativeFieldOf(codeControl.value)?.value ?? code.value
  // #endif
  if (submitting && !verifying.value) return
  const verifyingBeforeRead = verifying.value
  error.value = notice.value = codeError.value = ''
  if (action === 'send') {
    try {
      if (normalizeEmail(address.value) === verified.value.toLowerCase()) {
        addressError.value = '已绑定此邮箱，请填写新邮箱地址'
        await revealControl('login-email', { nativeScope })
        return
      }
    } catch {
      addressError.value = '请输入有效的邮箱地址'
      await revealControl('login-email', { nativeScope })
      return
    }
  }
  const current = ++version
  busy.value = true
  try {
    await hydrateSession()
    if (version !== current || !auth.signedIn) return
    if (action === 'send') {
      const mail = await requestEmail(address.value)
      if (version !== current) return
      pending.value = address.value = mail
      clearCode()
      useCode.value = config.emailChangeCode
      confirmedSide.value = ''
      cooldown(Date.now() + 60000)
      return
    }
    if (submitting) await verifyEmail(action === 'verifyCurrent' ? verified.value : pending.value, code.value)
    if (version !== current) return
    const user = await emailIdentity()
    if (version !== current) return
    if (submitting || pending.value !== user.pending) clearCode()
    if (pending.value && !user.pending && user.email.toLowerCase() === pending.value.toLowerCase()) {
      notice.value = '邮箱已验证。'
    }
    if (pending.value !== user.pending) confirmedSide.value = ''
    if (!user.pending) cooldown(0)
    else if (user.sentAt > 0) cooldown(Math.max(retryAt, Math.min(user.sentAt, Date.now()) + 60000))
    verified.value = user.email
    pending.value = user.pending
    if (!ready.value || !address.value || verifyingBeforeRead) address.value = user.pending
    ready.value = true
    if (submitting && user.pending && user.email) {
      confirmedSide.value = action === 'verifyCurrent' ? 'current' : 'new'
    }
  } catch (e) {
    if (version !== current) return
    if (action === 'send' && e instanceof ApiError && e.status === 429)
      cooldown(Date.now() + (e.retryAfter ?? 60) * 1000)
    if (submitting && e instanceof ApiError && ['INVALID_EMAIL_CODE', 'otp_expired', 'invalid_credentials'].includes(e.code)) {
      codeError.value = e.code === 'INVALID_EMAIL_CODE' ? e.message : '验证码错误或已过期，请核对最新邮件或重新获取'
    } else if (e instanceof ApiError && e.code === 'validation_failed') {
      error.value = submitting ? '请检查邮箱地址和验证码' : '请检查邮箱地址后重试'
    } else error.value = errorText(e)
  } finally {
    if (version === current) {
      busy.value = false
      if (useCode.value && (codeError.value || (action === 'send' && verifying.value && !error.value)))
        await revealControl('login-email-code', { nativeScope, when: () => version === current })
    }
  }
}
watch(() => auth.context, clear)
usePageActivity(appForeground, () => {
  cooldown(retryAt)
  void run('read')
}, () => {
  version++
  stopTimer()
  busy.value = false
  clearCode()
})
</script>

<template>
  <FishingShell narrow title="登录邮箱" back :confirm-back="async () => !busy">
    <view v-if="!auth.signedIn" class="fishing-content stack">
      <FishingEmptyState icon="shield" show-actions title="登录后管理邮箱"
        description="绑定并验证邮箱后，可用邮箱和密码登录。">
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
    </view>
    <view v-else class="fishing-content account-content mobile-inset-fields">
      <view class="account-heading account-section">
        <text class="account-title" role="heading" aria-level="1">{{ verified ? '已绑定邮箱' : '绑定邮箱' }}</text>
        <text v-if="verified" class="account-description break-email" selectable>{{ verified }}</text>
        <text class="account-description">{{ verified ? '修改邮箱需要分别验证新旧邮箱。' : '绑定后可用邮箱和登录密码登录。邮箱仅自己可见。' }}</text>
      </view>
      <template v-if="ready">
        <MobileField :key="verified" ref="addressControl" v-model="address" class="account-section" field="login-email" auth-support
          :label="verified ? '新邮箱' : '邮箱地址'" inputmode="email" autocomplete="email"
          :maxlength="254" placeholder="请输入邮箱地址" :disabled="busy" :error="addressError" no-bottom-space />
        <MobileAction class="account-section" :class="verifying ? 'secondary' : 'primary'"
          :disabled="busy || !address.trim() || remaining > 0" @click="run('send')">{{ sendLabel }}</MobileAction>
        <text v-if="verifying && !useCode" class="account-description account-section" role="status">{{
          verified ? '请分别点击原邮箱和新邮箱收到的确认链接，再回到这里查看结果。'
            : '请点击邮件中的确认链接，再回到这里查看结果。如未收到，请检查垃圾邮件。'
        }}</text>
        <template v-else-if="verifying">
          <text class="caption account-section account-caption break-email" role="status">{{
            confirmedSide === 'new' ? '新邮箱已验证，请输入原邮箱收到的验证码。'
              : confirmedSide === 'current' ? '原邮箱已验证，请输入新邮箱收到的验证码。'
              : verified ? '新旧邮箱各有一个验证码，输入后选择对应邮箱验证。'
              : config.emailChangeCode ? '请输入最新邮件中的 8 位验证码。若只收到旧链接，请重新获取验证码。'
              : '请输入最新邮件中的验证码，或点击邮件中的确认链接。'
          }}</text>
          <MobileField :key="codeVersion" ref="codeControl" v-model="code" class="account-section" field="login-email-code" label="邮箱验证码" auth-support
            inputmode="numeric" autocomplete="one-time-code" :maxlength="8" placeholder="8 位数字验证码"
            :disabled="busy" :error="codeError" no-bottom-space />
          <MobileAction v-if="confirmedSide !== 'new'" class="primary account-section" :disabled="busy || !code.trim()" @click="run('verify')">{{
            verified ? '验证新邮箱' : '验证邮箱'
          }}</MobileAction>
          <MobileAction v-if="verified && confirmedSide !== 'current'" class="account-section"
            :class="confirmedSide === 'new' ? 'primary' : 'secondary'" :disabled="busy || !code.trim()"
            @click="run('verifyCurrent')">验证原邮箱</MobileAction>
        </template>
        <MobileAction v-else-if="pending" class="text-action account-section" :disabled="busy" @click="address = pending">继续验证上次的邮箱</MobileAction>
      </template>
      <text v-if="notice && (!pending || verifying)" class="caption account-section account-caption" role="status">{{ notice }}</text>
      <text v-if="error" class="error account-section" role="alert">{{ error }}</text>
      <MobileAction v-if="!ready || pending || error" class="account-section"
        :class="verifying && !useCode ? 'primary' : 'secondary'" :disabled="busy" @click="run('read')">{{
        busy ? '处理中…' : ready ? '刷新绑定状态' : '重新读取'
      }}</MobileAction>
      <MobileAction v-if="verifying && !useCode" class="text-action account-section" :disabled="busy"
        @click="enterCode">我收到的是数字验证码</MobileAction>
    </view>
  </FishingShell>
</template>
<style scoped>
.break-email { overflow-wrap: anywhere; }
/* #ifdef APP-HARMONY */
.account-content { --mobile-auth-field-inner-gap: 8px; }
/* #endif */
</style>
