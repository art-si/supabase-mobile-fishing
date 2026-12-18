<script setup lang="ts">
import { ref, watch } from 'vue'
import { onShow, onHide } from '@dcloudio/uni-app'
import FishingShell from '@/components/FishingShell.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import { useAuthStore } from '@/stores/auth'
import { hydrateSession } from '@/services/session'
import { emailIdentity, requestEmail, verifyEmail } from '@/services/account-security'
import { errorText } from '@/domain/rules'

const auth = useAuthStore()
const address = ref(''), verified = ref(''), pending = ref(''), code = ref('')
const error = ref(''), notice = ref(''), busy = ref(false), ready = ref(false)
let version = 0
function clear() {
  version++
  ready.value = false
  busy.value = false
  verified.value = pending.value = address.value = code.value = error.value = notice.value = ''
}
async function run(action: 'read' | 'send' | 'verify' | 'verifyCurrent') {
  if (busy.value) return
  const current = ++version
  busy.value = true
  error.value = notice.value = ''
  try {
    await hydrateSession()
    if (version !== current) return
    if (!auth.signedIn) throw new Error('请先登录后再绑定邮箱')
    if (action === 'send') {
      const mail = await requestEmail(address.value)
      if (version !== current) return
      pending.value = address.value = mail
      code.value = ''
      notice.value = '验证邮件已发送。如同时收到两封确认邮件，请分别确认。'
      return
    }
    const submitting = action === 'verify' || action === 'verifyCurrent'
    if (submitting) await verifyEmail(action === 'verifyCurrent' ? verified.value : pending.value, code.value)
    if (version !== current) return
    const user = await emailIdentity()
    if (version !== current) return
    if (submitting || pending.value !== user.pending) code.value = ''
    if (pending.value && !user.pending && user.email.toLowerCase() === pending.value.toLowerCase()) {
      address.value = ''
      notice.value = '邮箱已验证，可使用原登录密码。'
    }
    verified.value = user.email
    pending.value = user.pending
    if (!ready.value || !address.value) address.value = user.pending
    ready.value = true
    if (submitting && user.pending) notice.value = '请继续验证另一个邮箱。'
  } catch (e) {
    if (version === current) error.value = errorText(e)
  } finally {
    if (version === current) busy.value = false
  }
}
watch(() => auth.context, clear)
onShow(() => { void run('read') })
onHide(() => { version++; busy.value = false; code.value = '' })
</script>

<template>
  <FishingShell narrow title="登录邮箱" back :confirm-back="async () => !busy">
    <view class="fishing-content account-content">
      <view class="account-heading account-section">
        <text class="account-title" role="heading" aria-level="1">{{ verified ? '已绑定邮箱' : '绑定邮箱' }}</text>
        <text v-if="verified" class="account-description break-email" selectable>{{ verified }}</text>
        <text class="account-description">验证后，可在手机和网页使用邮箱与当前账号密码登录。邮箱仅自己可见。</text>
      </view>
      <template v-if="ready">
        <MobileField v-model="address" class="account-section" field="login-email"
          :label="verified ? '新邮箱' : '邮箱地址'" inputmode="email" autocomplete="email"
          :maxlength="254" placeholder="请输入自己的邮箱地址" :disabled="busy" no-bottom-space />
        <MobileAction class="account-section" :class="pending ? 'secondary' : 'primary'"
          :disabled="busy || !address.trim()" @click="run('send')">{{
            pending && address.trim().toLowerCase() === pending ? '重新发送验证邮件' : '发送验证邮件'
          }}</MobileAction>
        <template v-if="pending">
          <text class="caption account-section account-caption break-email">待验证邮箱 {{ pending }}。收到验证码请在下方填写。若邮件只有链接，请点击后返回刷新，即使跳转失败也可核对结果。</text>
          <MobileField v-model="code" class="account-section" field="login-email-code" label="邮箱验证码"
            inputmode="numeric" autocomplete="one-time-code" :maxlength="10" placeholder="请输入邮件中的验证码"
            :disabled="busy" no-bottom-space />
          <MobileAction class="primary account-section" :disabled="busy || !code.trim()" @click="run('verify')">{{
            verified ? '验证新邮箱' : '验证邮箱'
          }}</MobileAction>
          <MobileAction v-if="verified" class="secondary account-section" :disabled="busy || !code.trim()"
            @click="run('verifyCurrent')">验证原邮箱</MobileAction>
        </template>
      </template>
      <text v-if="notice" class="caption account-section account-caption" role="status">{{ notice }}</text>
      <text v-if="error" class="error account-section" role="alert">{{ error }}</text>
      <MobileAction class="secondary account-section" :disabled="busy" @click="run('read')">{{
        busy ? '处理中…' : ready ? '刷新绑定状态' : '重新读取'
      }}</MobileAction>
    </view>
  </FishingShell>
</template>
<style scoped>
.break-email { overflow-wrap: anywhere; }
</style>
