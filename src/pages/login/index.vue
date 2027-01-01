<script setup lang="ts">
import { returnToModule } from '@mobile-core/module-route'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileControlRow from '@mobile-core/components/MobileControlRow.vue'

import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishMark from '@/components/layout/FishMark/index.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobileCheckbox from '@mobile-core/components/MobileCheckbox.vue'
import { revealControl, nativeFieldOf, usePageFieldKeyboard, type ElementTarget } from '@mobile-core/form-focus'
import { useAuthStore } from '@/stores/auth'
import { config, backendReady } from '@/config/index'
import { errorText, normalizePhone } from '@/utils/shared/rules'
import { ApiError } from '@/api/http'
import { operatorPhoneLogin, operatorEntryAvailable } from '@/api/account/phone-login'
import { accountPasswordConfigured, passwordLogin } from '@/api/account/account-security'
import { normalizeLoginIdentifier } from '@/utils/account/account-security'
import {
  rememberedLogin,
  rememberLoginLabel,
  preferPasswordLogin,
  prefersPasswordLogin,
  saveLoginMemory,
  displayLoginIdentifier
} from '@/stores/login/login-memory'
import { sessionNotice } from '@/api/account/session'
import type { LoginReturnState } from '@/stores/login/login-return-state'
// #ifdef H5
import { rememberLoginReturn, takeLoginReturn, clearLoginReturn } from '@/stores/login/login-return-state'
// #endif
const auth = useAuthStore()
const inlineLinkStyle = {
  // #ifdef APP && VUE3-VAPOR
  // Inline links already have their own gap. Override the native text button's insets.
  paddingLeft: '0px', paddingRight: '0px'
  // #endif
}
const forgotLinkStyle = {
  // #ifdef APP && VUE3-VAPOR
  ...inlineLinkStyle, minHeight: '44px'
  // #endif
}
let returning: LoginReturnState | undefined
// #ifdef H5
returning = takeLoginReturn(auth.context)
// #endif
const canPasswordLogin = backendReady && !config.captcha
const rememberLabel = rememberLoginLabel()
const canSendSms = canPasswordLogin && config.phoneAuth
const initialMemory = canPasswordLogin ? rememberedLogin.preference() : null
const initialPasswordPreference = Boolean(initialMemory) || prefersPasswordLogin()
const remember = ref(returning?.remember ?? Boolean(initialMemory)),
  restoringMemory = ref(false),
  memoryError = ref('')
const passwordFieldVersion = ref(0)
const passwordMode = ref(returning?.passwordMode ?? (!canSendSms || initialPasswordPreference)),
  password = ref(''),
  passwordError = ref('')
const phoneControl = ref<ElementTarget>(),
  codeControl = ref<ElementTarget>(),
  passwordControl = ref<ElementTarget>()
const phone = ref(returning?.phone ?? (initialMemory ? displayLoginIdentifier(initialMemory.identifier) : '')),
  code = ref(returning?.code ?? ''),
  agreed = ref(returning?.agreed ?? false),
  sentTo = ref(returning?.sentTo ?? ''),
  until = ref(returning?.until ?? 0),
  now = ref(Date.now())
const operatorEntry = computed(() => operatorEntryAvailable())
const hasOnlineLogin = computed(() => canPasswordLogin || operatorEntry.value)
const credentialsSelected = ref(returning?.credentialsSelected ?? initialPasswordPreference)
const showCredentials = computed(
  () => canPasswordLogin && (!operatorEntry.value || credentialsSelected.value)
)
const { adjustPosition, keyboardInset, fieldKeyboard } = usePageFieldKeyboard(() => showCredentials.value, {
  group: { headingId: 'login-heading', startId: 'login-fields', endId: 'login-submit' }
})
const activity = ref<'' | 'send' | 'login' | 'other'>('')
const busy = computed(() => Boolean(activity.value) || restoringMemory.value)
const error = ref('')
const phoneError = ref('')
const codeError = ref('')
const consentError = ref('')
const focusedField = ref('')
const phoneLoginScope = ref<number | null>(null)
const verifyUntil = ref(returning?.verifyUntil ?? 0)
const remaining = computed(() => Math.max(0, Math.ceil((until.value - now.value) / 1000)))
const verifyRemaining = computed(() =>
  Math.max(0, Math.ceil((verifyUntil.value - now.value) / 1000))
)
const sentMessage = computed(() => {
  if (!sentTo.value) return ''
  try {
    if (normalizePhone(phone.value) !== sentTo.value)
      return '手机号已修改，请填写新号码收到的验证码。'
  } catch {
    return ''
  }
  const number = sentTo.value.slice(3)
  return `验证码已发送至 ${number.slice(0, 3)} **** ${number.slice(-4)}，请留意短信。`
})
let active = true
let pageVersion = 0
let memoryVersion = 0
let restoredFor = '',
  restoredPassword = ''
async function restoreMemory() {
  if (!remember.value || !passwordMode.value || activity.value) return
  const preference = rememberedLogin.preference()
  if (!preference) return
  try {
    if (normalizeLoginIdentifier(phone.value) !== preference.identifier) return
  } catch {
    return
  }
  const current = ++memoryVersion
  restoringMemory.value = true
  try {
    const saved = await rememberedLogin.load()
    if (!active || current !== memoryVersion || !saved || !remember.value || !passwordMode.value)
      return
    if (normalizeLoginIdentifier(phone.value) !== saved.identifier) return
    password.value = saved.password
    restoredFor = saved.identifier
    restoredPassword = saved.password
  } finally {
    if (current === memoryVersion) restoringMemory.value = false
  }
}
async function toggleRemember() {
  if (busy.value) return
  remember.value = !remember.value
  memoryError.value = ''
  memoryVersion++
  if (!remember.value) {
    try {
      await rememberedLogin.forget()
    } catch {
      memoryError.value = '未能完全清除已记住的密码，请再次勾选后取消重试'
    }
  }
}
const timer = setInterval(() => (now.value = Date.now()), 1000)
onUnmounted(() => {
  active = false
  clearInterval(timer)
})
onShow(() => {
  // #ifdef H5
  clearLoginReturn()
  // #endif
  active = true
  void restoreMemory()
})
onHide(() => {
  active = false
  pageVersion++
  memoryVersion++
  restoringMemory.value = false
  password.value = ''
  passwordFieldVersion.value++
  restoredFor = ''
  restoredPassword = ''
})
watch(password, () => {
  passwordError.value = ''
  error.value = ''
})
watch(phone, () => {
  phoneError.value = ''
  codeError.value = ''
  code.value = ''
  error.value = ''
  if (restoredFor) {
    let matches = false
    try {
      matches = normalizeLoginIdentifier(phone.value) === restoredFor
    } catch {
      /* user editing */
    }
    if (!matches) {
      let visiblePassword = password.value
      // #ifdef H5
      visiblePassword = nativeFieldOf(passwordControl.value)?.value ?? visiblePassword
      // #endif
      if (visiblePassword === restoredPassword) password.value = ''
      restoredFor = ''
      restoredPassword = ''
    }
  }
})
watch(code, () => {
  codeError.value = ''
  error.value = ''
})
watch(agreed, () => {
  consentError.value = ''
})
async function focusField(field: string) {
  focusedField.value = ''
  await nextTick()
  focusedField.value = field
  await revealControl(field)
}
function openLoginHelp(url: string) {
  // #ifdef H5
  rememberLoginReturn({
    phone: nativeFieldOf(phoneControl.value)?.value ?? phone.value,
    code: nativeFieldOf(codeControl.value)?.value ?? code.value,
    agreed: agreed.value, remember: remember.value,
    passwordMode: passwordMode.value, credentialsSelected: credentialsSelected.value,
    sentTo: sentTo.value, until: until.value, verifyUntil: verifyUntil.value
  }, auth.context)
  // #endif
  uni.navigateTo({ url, fail() {
    // #ifdef H5
    clearLoginReturn()
    // #endif
  } })
}
function validate(withCode: boolean) {
  const visible = { phone: phone.value, code: code.value, password: password.value }
  // Read system/password-manager AutoFill before Uni's throttled model update.
  // #ifdef H5
  visible.phone = nativeFieldOf(phoneControl.value)?.value ?? visible.phone
  visible.code = nativeFieldOf(codeControl.value)?.value ?? visible.code
  visible.password = nativeFieldOf(passwordControl.value)?.value ?? visible.password
  // #endif
  phoneError.value = ''
  codeError.value = ''
  consentError.value = ''
  error.value = ''
  let normalized = ''
  try {
    normalized = passwordMode.value
      ? normalizeLoginIdentifier(visible.phone)
      : normalizePhone(visible.phone)
  } catch {
    phoneError.value = passwordMode.value
      ? '请输入正确的钓友号、手机号或邮箱'
      : visible.phone.trim()
        ? '请输入正确的中国大陆手机号'
        : '请输入手机号码'
  }
  passwordError.value = ''
  if (withCode && passwordMode.value && !visible.password) passwordError.value = '请输入登录密码'
  if (withCode && !passwordMode.value && !/^\d{6}$/.test(visible.code.trim()))
    codeError.value = '请输入 6 位验证码'
  if (!agreed.value) consentError.value = '请先阅读并同意用户协议与隐私说明'
  const invalid = phoneError.value
    ? 'phone'
    : passwordError.value
      ? 'login-password'
      : codeError.value
        ? 'code'
        : consentError.value
          ? 'login-consent'
          : ''
  if (invalid) {
    void focusField(invalid)
    return null
  }
  return { phone: normalized, code: visible.code.trim(), password: visible.password }
}
function consent() {
  if (agreed.value) return true
  consentError.value = '请先阅读并同意用户协议与隐私说明'
  void focusField('login-consent')
  return false
}
async function run(kind: 'send' | 'login' | 'other', task: () => Promise<void>) {
  if (busy.value) return
  activity.value = kind
  error.value = ''
  try {
    await task()
  } catch (e) {
    if (
      !active ||
      (e instanceof ApiError && ['SESSION_CHANGED', 'AUTH_CANCELLED'].includes(e.code))
    )
      return
    if (passwordMode.value && e instanceof ApiError && e.code === 'PASSWORD_INCORRECT') {
      passwordError.value = canSendSms ? e.message : '账号或密码不正确，请重新填写'
      void focusField('login-password')
      return
    }
    if (e instanceof ApiError && e.status === 429) {
      const deadline = Date.now() + Math.max(1, e.retryAfter ?? 60) * 1000
      if (kind === 'send') until.value = deadline
      if (kind === 'login') verifyUntil.value = deadline
      now.value = Date.now()
    }
    if (
      kind === 'login' &&
      e instanceof ApiError &&
      ['otp_expired', 'invalid_credentials'].includes(e.code)
    ) {
      codeError.value = e.message
      void focusField('code')
    } else error.value = errorText(e)
  } finally {
    activity.value = ''
  }
}
function done() {
  returnToModule('/pages/home/index')
}
async function send() {
  if (
    busy.value ||
    phoneLoginScope.value !== null ||
    remaining.value ||
    !canSendSms ||
    passwordMode.value
  )
    return
  const normalized = validate(false)
  if (!normalized) return
  await run('send', async () => {
    await auth.sendCode(normalized.phone)
    if (!active) return
    sentTo.value = normalized.phone
    until.value = Date.now() + 60000
    now.value = Date.now()
    void focusField('code')
  })
}
async function finishPhoneLogin(started: number) {
  const scope = phoneLoginScope.value
  if (scope === null || auth.context !== scope)
    throw new ApiError('账号状态已变化，请重新登录', 409, 'SESSION_CHANGED')
  const configured = await accountPasswordConfigured()
  if (!active || started !== pageVersion || auth.context !== scope) return
  if (configured) {
    preferPasswordLogin()
    done()
  } else {
    uni.redirectTo({
      url: '/pages/account/Password?mode=set&from=login',
      fail() {
        if (active && started === pageVersion && auth.context === scope)
          error.value = '密码设置页未能打开，请点「继续登录」重试。'
      }
    })
  }
}
async function login() {
  if (busy.value || verifyRemaining.value || !showCredentials.value) return
  if (phoneLoginScope.value !== null) {
    if (auth.context === phoneLoginScope.value) {
      await run('login', () => finishPhoneLogin(pageVersion))
      return
    }
    phoneLoginScope.value = null
  }
  const normalized = validate(true)
  if (!normalized) return
  const token = normalized.code
  const started = pageVersion
  await run('login', async () => {
    // The server validates the OTP. A page refresh or lost send response must not block it.
    if (passwordMode.value)
      await passwordLogin(
        normalized.phone,
        normalized.password,
        () => active && started === pageVersion
      )
    else
      await auth.verify(normalized.phone, token, {
        isActive: () => active && started === pageVersion
      })
    const signedInScope = auth.context
    if (passwordMode.value) {
      await saveLoginMemory(
        { identifier: normalized.phone, password: normalized.password, owner: auth.userId },
        remember.value,
        () => active && started === pageVersion && auth.context === signedInScope
      )
    } else {
      try {
        await rememberedLogin.forgetOtherOwners(auth.userId)
      } catch {
        if (auth.context === signedInScope && !sessionNotice.value)
          sessionNotice.value = '设备未能清除之前保存的登录信息，请检查本机存储。'
      }
    }
    password.value = ''
    if (active && started === pageVersion && auth.context === signedInScope) {
      if (passwordMode.value) done()
      else {
        phoneLoginScope.value = signedInScope
        code.value = ''
        await finishPhoneLogin(started)
      }
    }
  })
}
async function native() {
  if (!consent()) return
  await run('other', async () => {
    await operatorPhoneLogin({ consent: agreed.value, isActive: () => active })
    if (active) done()
  })
}
function switchLoginMethod(credentials: boolean) {
  if (busy.value) return
  focusedField.value = ''
  credentialsSelected.value = credentials
  error.value = ''
  consentError.value = ''
}
let passwordIdentifier = ''
function switchPassword() {
  if (busy.value || phoneLoginScope.value !== null || !canSendSms) return
  let identifier = phone.value
  // #ifdef H5
  const keyboardSwitch = document.activeElement?.matches('.login-method-row .mobile-segmented__option:focus-visible')
  identifier = nativeFieldOf(phoneControl.value)?.value ?? identifier
  // #endif
  // Keep an email or fishing ID in this page only. A numeric keypad cannot edit it.
  if (passwordMode.value && !/^[+\d\s-]*$/.test(identifier)) {
    passwordIdentifier = identifier
    identifier = ''
  } else if (!passwordMode.value) {
    if (!identifier.trim()) identifier = passwordIdentifier
    passwordIdentifier = ''
  }
  passwordMode.value = !passwordMode.value
  focusedField.value = ''
  consentError.value = ''
  phone.value = identifier
  password.value = ''
  code.value = ''
  passwordError.value = ''
  phoneError.value = ''
  codeError.value = ''
  error.value = ''
  if (passwordMode.value) void restoreMemory()
  // #ifdef H5
  // Keep keyboard users in the form without opening
  // a software keyboard for touch users.
  if (keyboardSwitch) void nextTick(() => {
    if (active && !busy.value) nativeFieldOf(phoneControl.value)?.focus()
  })
  // #endif
}
</script>
<template>
  <view class="login-page">
    <FishingShell title="" back narrow without-session-wait hide-session-notice owns-bottom-inset>
      <view class="fishing-content login-content">
        <view class="login-brand">
          <FishMark :size="44" />
          <text class="login-brand-name">钓友集</text>
        </view>

        <view v-if="!hasOnlineLogin" class="login-main login-unavailable">
          <view class="login-heading-group" role="status">
            <text class="login-title" role="heading" aria-level="1">登录暂未开放</text>
            <text class="login-description"
              >可以先浏览钓友圈。登录开放后，即可保存记录、与钓友交流。</text
            >
          </view>
          <MobileAction class="primary" @click="done">先逛逛</MobileAction>
        </view>

        <view v-else class="login-main">
          <view id="login-heading" class="login-heading-group">
            <!-- #ifdef H5 -->
            <text v-if="showCredentials && canSendSms && phoneLoginScope === null" class="login-mode-heading"
              role="heading" aria-level="1">{{ passwordMode ? '密码登录' : '手机号登录' }}</text>
            <!-- #endif -->
            <MobileSegmented surface="hybrid" v-if="showCredentials && canSendSms && phoneLoginScope === null"
              class="login-method-row" label="登录方式" single-row :disabled="busy" keyboard-activation="manual"
              :model-value="passwordMode ? 'password' : 'phone'"
              :options="[{ value: 'phone', label: '手机号登录', actionLabel: '使用短信验证码登录' }, { value: 'password', label: '密码登录', actionLabel: '使用密码登录' }]"
              @update:model-value="switchPassword" />
            <text v-else class="login-title" role="heading" aria-level="1">{{
              showCredentials ? (passwordMode ? '密码登录' : '手机号登录') : '使用本机号码登录'
            }}</text>
            <text class="login-description">{{
              sessionNotice && !auth.signedIn ? sessionNotice : showCredentials
                ? passwordMode
                  ? canSendSms
                    ? '新用户请用短信验证码注册。'
                    : '支持钓友号、手机号或已验证邮箱。'
                  : '新手机号验证后自动注册，再设置登录密码。'
                : '授权后验证本机号码，首次登录自动注册。'
            }}</text>
          </view>

          <view class="login-form-stack">
            <view v-if="showCredentials" id="login-fields" class="login-fields mobile-auth-fields">
              <view class="login-identifier">
                <MobileField
                  :key="passwordMode ? 'password-identifier' : 'sms-phone'"
                  ref="phoneControl"
                  v-model="phone"
                  field="phone"
                  auth-support
                  native-form-layout
                  :label="passwordMode ? '登录账号' : '手机号码'"
                  :inputmode="passwordMode ? 'text' : 'tel'"
                  :autocomplete="passwordMode ? 'username' : 'tel'"
                  :maxlength="passwordMode ? 254 : 16"
                  :placeholder="passwordMode ? '钓友号、手机号或邮箱' : '中国大陆手机号'"
                  :disabled="busy || phoneLoginScope !== null"
                  :error="phoneError"
                  :focus="focusedField === 'phone'"
                  :adjust-position="adjustPosition"
                  @keyboard="fieldKeyboard($event, 'phone')"
                  @confirm="focusField(passwordMode ? 'login-password' : 'code')"
                  :show-required-mark="false"
                  no-bottom-space
                  required
                />
              </view>
              <view v-if="!passwordMode" class="login-code-block">
                <!-- #ifndef APP -->
                <label class="login-code-label" for="code-input" @click="focusField('code')"
                  >短信验证码</label
                >
                <!-- #endif -->
                <!-- #ifdef APP && VUE3-VAPOR -->
                <text class="login-code-label" @click="focusField('code')">短信验证码</text>
                <!-- #endif -->
                <MobileControlRow class="login-code-row">
                  <MobileField
                    ref="codeControl"
                    v-model="code"
                    class="login-code-field"
                    :class="{ 'login-code-field--filled': code.length > 0 }"
                    field="code"
                    auth-support
                    label="短信验证码"
                    :show-label="false"
                    inputmode="numeric"
                    autocomplete="one-time-code"
                    :maxlength="6"
                    placeholder="6 位验证码"
                    :disabled="busy || phoneLoginScope !== null"
                    :error="codeError"
                    :focus="focusedField === 'code'"
                    :adjust-position="adjustPosition"
                    @keyboard="fieldKeyboard($event, 'code')"
                    :show-required-mark="false"
                    no-bottom-space
                    @confirm="login"
                    required
                  />
                  <template #action>
                    <MobileAction
                      class="secondary login-send"
                      :disabled="busy || phoneLoginScope !== null || remaining > 0"
                      @click="send"
                      >{{
                        activity === 'send'
                          ? '正在发送…'
                          : remaining
                            ? `${remaining} 秒后重发`
                            : sentTo
                              ? '重新获取'
                              : '获取验证码'
                      }}</MobileAction>
                  </template>
                </MobileControlRow>
              </view>
              <view v-if="passwordMode" class="login-password-block">
                <MobileField
                  :key="passwordFieldVersion"
                  ref="passwordControl"
                  v-model="password"
                  field="login-password"
                  auth-support
                  label="登录密码"
                  autocomplete="current-password"
                  placeholder="请输入密码"
                  :maxlength="128"
                  password
                  allow-password-reveal
                  :disabled="busy"
                  :error="passwordError"
                  :focus="focusedField === 'login-password'"
                  :adjust-position="adjustPosition"
                  @keyboard="fieldKeyboard($event, 'login-password')"
                  :show-required-mark="false"
                  no-bottom-space
                  @confirm="login"
                  required
                />
                <view class="login-password-options">
                  <MobileCheckbox
                    workbench
                    class="login-remember"
                    :aria-label="rememberLabel"
                    :model-value="remember"
                    :disabled="busy"
                    @update:model-value="toggleRemember"
                  >
                    <text class="login-choice-label">{{ rememberLabel }}</text>
                  </MobileCheckbox>
                  <MobileAction
                    v-if="canSendSms"
                    class="text-action login-forgot"
                    :style="forgotLinkStyle"
                    :disabled="busy"
                    @click="openLoginHelp('/pages/account/Password?mode=reset')"
                    >忘记密码</MobileAction>
                </view>
                <text v-if="restoringMemory" class="caption login-field-status" role="status"
                  >正在读取已记住的登录信息…</text
                >
                <text v-if="memoryError" class="error login-field-status" role="alert">{{ memoryError }}</text>
              </view>
              <text
                v-if="sentMessage && !passwordMode"
                class="caption login-field-status"
                role="status"
                aria-live="polite"
                >{{ sentMessage }}</text
              >
            </view>

            <view class="login-agreement">
              <view class="login-consent-row">
                <MobileCheckbox
                  workbench
                  id="login-consent"
                  class="login-consent"
                  v-model="agreed"
                  :aria-describedby="consentError ? 'consent-error' : undefined"
                  :aria-invalid="Boolean(consentError)"
                  aria-label="同意用户协议与隐私说明"
                  :disabled="busy"
                >
                  <text class="login-choice-label">我已阅读并同意</text>
                </MobileCheckbox>
                <view class="login-consent-copy">
                  <MobileAction
                    class="text-action login-terms-link"
                    :style="inlineLinkStyle"
                    :disabled="busy"
                    @click="openLoginHelp('/pages/settings/Legal?type=terms')"
                    >用户协议</MobileAction>
                  <MobileAction
                    class="text-action login-privacy-link"
                    :style="inlineLinkStyle"
                    :disabled="busy"
                    @click="openLoginHelp('/pages/settings/Legal?type=privacy')"
                    >隐私说明</MobileAction>
                </view>
              </view>
              <text v-if="consentError" id="consent-error" class="error login-field-status" role="alert">{{
                consentError
              }}</text>
            </view>
          </view>

          <view class="login-actions">
            <text v-if="error" class="error login-submit-error" role="alert">{{ error }}</text>
            <MobileAction
              v-if="showCredentials"
              id="login-submit"
              class="primary login-submit" tone="primary" block
              :class="{ 'login-submit--loading': activity === 'login' }"
              :disabled="busy || verifyRemaining > 0"
              :loading="activity === 'login'"
              :aria-busy="activity === 'login' || undefined"
              @click="login"
              ><text class="login-submit__label" :class="{ 'login-submit__label--loading': activity === 'login' }">{{
                activity === 'login'
                  ? '正在登录…'
                  : verifyRemaining
                    ? `${verifyRemaining} 秒后重试`
                    : phoneLoginScope !== null
                      ? '继续登录'
                      : passwordMode
                        ? '登录'
                        : '登录或注册'
              }}</text></MobileAction>
            <text v-if="showCredentials && (!passwordMode || !canSendSms)" class="caption login-privacy-note">{{
              canSendSms ? '手机号不会公开展示' : '短信注册和找回密码暂不可用。'
            }}</text>
            <MobileAction
              v-if="!showCredentials"
              class="primary login-submit" tone="primary" block
              :disabled="busy"
              @click="native"
              ><text class="login-submit__label">{{ activity === 'other' ? '正在验证…' : '本机号码一键登录' }}</text></MobileAction>
            <MobileAction
              v-if="operatorEntry && canPasswordLogin"
              class="text-action login-operator-switch"
              :disabled="busy"
              @click="switchLoginMethod(!showCredentials)"
              >{{
                showCredentials
                  ? '使用本机号码登录'
                  : canSendSms
                    ? '改用短信验证码'
                    : '使用密码登录'
              }}</MobileAction>
          </view>
        </view>

        <view class="login-support">
          <view class="login-support-actions">
            <MobileAction
              v-if="hasOnlineLogin"
              class="text-action"
              :disabled="busy"
              @click="done"
              >先逛逛</MobileAction>
            <MobileAction
              class="text-action login-support-link"
              :disabled="busy"
              @click="openLoginHelp('/pages/contact/index')"
              >联系客服</MobileAction>
          </view>
          <view
            v-if="!hasOnlineLogin"
            class="login-legal-links login-legal-links--standalone"
          >
            <MobileAction
              class="text-action login-terms-link"
              :style="inlineLinkStyle"
              @click="openLoginHelp('/pages/settings/Legal?type=terms')"
              >用户协议</MobileAction>
            <MobileAction
              class="text-action login-privacy-link"
              :style="inlineLinkStyle"
              @click="openLoginHelp('/pages/settings/Legal?type=privacy')"
              >隐私说明</MobileAction>
          </view>
        </view>
      </view>
      <view v-if="keyboardInset" :style="{ height: keyboardInset + 'px', flexShrink: 0 }" aria-hidden="true" />
    </FishingShell>
  </view>
</template>

<style scoped>
.login-content {
  /* #ifdef H5 */
  /* Uni H5 may derive rem from the viewport even without a font preference. */
  --mobile-type-input: clamp(16px, 1rem, 24px);
  --mobile-type-label: clamp(13px, 0.8125rem, 19.5px);
  --fishing-input-size: var(--mobile-type-input);
  --fishing-label-size: var(--mobile-type-label);
  --fishing-name-size: clamp(14px, 0.875rem, 21px);
  --fishing-action-size: var(--fishing-name-size);
  --fishing-caption-size: clamp(12px, 0.75rem, 18px);
  --mobile-auth-title-size: clamp(18px, 1.125rem, 27px);
  /* #endif */
  /* #ifndef APP && VUE3-VAPOR */
  --tms-control-radius: var(--fishing-auth-control-radius);
  /* #endif */
  display: flex;
  flex-direction: column;
  width: 100%;
  padding-block: 4px 20px;
}
/* #ifdef H5 */
.login-mode-heading { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* #endif */
.login-brand {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  min-height: 40px;
}
.login-brand-name {
  color: var(--lake);
  font-size: var(--mobile-auth-title-size, var(--mobile-type-title, 18px));
  font-weight: 700;
  line-height: 1.3;
  /* #ifndef APP */
  letter-spacing: 0.02em;
  /* #endif */
}
.login-main,
.login-fields,
.login-heading-group,
.login-actions,
.login-agreement,
.login-support {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.login-heading-group {
  text-align: center;
}
.login-title {
  color: var(--ink);
  font-size: var(--mobile-auth-title-size, var(--mobile-type-title, 18px));
  font-weight: var(--fishing-title-weight);
  line-height: 1.3;
  /* #ifndef APP */
  letter-spacing: -0.025em;
  /* #endif */
  overflow-wrap: anywhere;
}
.login-description {
  color: var(--reed);
  font-size: var(--fishing-name-size);
  line-height: 1.5;
  text-align: center;
  overflow-wrap: anywhere;
}

.login-form-stack {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.login-password-block {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.login-password-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}
.login-choice-label {
  color: var(--mobile-workspace-ink, var(--ink));
  font-size: var(--mobile-type-name, 14px);
  line-height: 1.45;
}
.login-code-block {
  display: flex;
  flex-direction: column;
}
.login-code-label {
  color: var(--ink);
  font-size: var(--fishing-label-size);
  font-weight: 650;
  line-height: 1.4;
}
/* #ifndef APP */
.login-code-row :deep(.mobile-field__label) {
  display: none;
}
/* #endif */

/* #ifndef APP */
.login-actions :deep(.login-operator-switch) {
  align-self: center;
  min-inline-size: 160px;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
}
/* #endif */
.login-privacy-note {
  text-align: center;
}

.login-consent-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
}
.login-consent-copy {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
  min-height: 48px;
}
.login-legal-links,
.login-support-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
}

.login-support-actions,
.login-legal-links--standalone {
  justify-content: center;
}

/* #ifndef APP && VUE3-VAPOR */
.login-content { gap: 14px; }
.login-brand { gap: 8px; }
.login-main { gap: 12px; }
.login-heading-group { gap: 8px; }
.login-fields { gap: 14px; }
.login-form-stack { gap: 8px; }
.login-password-block { gap: 4px; }
.login-password-options { gap: 0 12px; }
.login-code-block { gap: 6px; }
.login-actions { gap: 8px; }
.login-agreement { gap: 4px; }
.login-consent-row { gap: 0 8px; }
.login-consent-copy { gap: 0 8px; }
.login-legal-links,
.login-support-actions { gap: 0 8px; }
.login-support { gap: 8px; }
.login-support-actions { gap: 0 24px; }
/* #endif */
/* #ifndef APP */
.login-content :deep(.mobile-action) {
  white-space: normal;
  overflow-wrap: anywhere;
}
.login-content :deep(.primary),
.login-content :deep(.secondary) {
  border-radius: var(--tms-control-radius);
  font-size: var(--fishing-action-size);
}
.login-content .caption,
.login-content :deep(.text-action) {
  font-size: var(--fishing-label-size);
}
.login-content .error,
.login-content :deep(.mobile-field__error) {
  font-size: var(--fishing-caption-size);
}
@media (max-height: 500px) {
  .login-content {
    padding-top: 0;
    gap: 12px;
  }
  .login-brand { min-height: 36px; }
}
/* #endif */
/* #ifdef H5 || MP-WEIXIN || APP && VUE3-VAPOR */
.login-content, .login-main, .login-form-stack, .login-fields,
.login-identifier, .login-password-block, .login-code-block {
  overflow: visible;
}
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.login-content {
  --tms-control-radius: 12px;
  padding-top: 4px;
  padding-bottom: 20px;
}
.login-brand { margin-bottom: 14px; }
.login-brand-name { margin-left: 8px; font-size: var(--mobile-auth-title-size, 18px); font-weight: 700; }
.login-heading-group { margin-bottom: 12px; }
.login-title { font-size: var(--mobile-auth-title-size, 18px); font-weight: 600; letter-spacing: -.5px; }
.login-description { margin-top: 8px; font-size: var(--mobile-type-name, 14px); }
/* The login groups own the space below each field, including the code row. */
.login-fields { --mobile-auth-field-gap: 0px; }
.login-identifier { margin-bottom: 14px; }
.login-password-options { flex-direction: row; margin-top: 4px; }
.login-forgot { margin-left: auto; }
.login-code-label { margin-bottom: 6px; font-size: var(--mobile-type-label, 13px); }
.login-send {
  min-height: var(--tms-control-height, 48px);
  margin-bottom: 0;
  padding-left: 12px;
  padding-right: 12px;
  border-radius: 12px;
  background-color: var(--lake-soft);
}
.login-agreement { margin-top: 8px; }
.login-consent-row, .login-consent-copy, .login-legal-links, .login-support-actions { flex-direction: row; }
.login-consent-copy { margin-left: 8px; }
.login-terms-link, .login-privacy-link { min-height: var(--tms-control-height, 48px); }
.login-privacy-link { margin-left: 8px; }
.login-actions { margin-top: 12px; }
.login-field-status { margin-top: 4px; }
.login-submit-error { margin-bottom: 8px; }
.caption { color: var(--reed); font-size: var(--mobile-type-label, 13px); line-height: 1.45; }
.error { color: var(--danger); font-size: var(--mobile-type-caption, 12px); line-height: 1.45; }
.login-operator-switch { align-self: center; min-width: 160px; margin-top: 8px; }
.login-submit { min-height: var(--tms-control-height, 48px); border-radius: 12px; background-color: var(--lake); }
.login-submit__label { color: var(--on-lake); font-size: var(--fishing-action-size, 14px); font-weight: 650; line-height: 1.45; }
.login-privacy-note { margin-top: 8px; font-size: var(--mobile-type-label, 13px); }
.login-support { margin-top: 14px; }
.login-support-link { margin-left: 24px; }
/* #endif */
/* #ifdef APP-HARMONY */
.login-fields { --mobile-auth-field-inner-gap: 8px; }
/* Match the H5 disabled primary action and its gap next to the spinner. */
.login-submit--loading { background-color: var(--inset); opacity: 1; }
.login-submit__label--loading { margin-left: 8px; color: var(--reed); }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
/* The native checkbox paints its rim and shadow beyond the indicator. */
.login-agreement, .login-consent-row, .login-consent,
.login-password-options, .login-remember,
.login-heading-group, .login-actions { overflow: visible; }
/* #endif */
</style>
