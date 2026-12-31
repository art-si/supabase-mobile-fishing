<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import { useAuthStore } from '@/stores/auth'
import { socialAccounts, type SocialAccount } from '@/api/content/discovery'
import { errorText } from '@/utils/shared/rules'
import { platforms, type Platform } from '../../../supabase/functions/_shared/discovery-contract'
// #ifdef APP-HARMONY
import { openExternalPage } from '@/utils/platform/open-external-page'
import project from '@/config/project.json'
// #endif

const auth = useAuthStore()
const accounts = ref<SocialAccount[]>([])
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const unlinkError = ref('')
const notice = ref('')
const selection = ref<Platform>()
const confirm = ref(false)
const selectedName = computed(() => selection.value ? platforms[selection.value] : '')
let version = 0
let canBind = false
// #ifdef APP-HARMONY
canBind = true
const webBinding = ref(false)
// OAuth state and its callback have to stay together in the browser tab.
async function continueInBrowser() {
  if (busy.value || !auth.signedIn || !accounts.value.some(row =>
    row.platform === selection.value && row.available && !row.boundAt)) return
  const current = version
  busy.value = true
  error.value = notice.value = ''
  try {
    await openExternalPage(project.webUrl + '#/pages/account/Connections')
  } catch {
    if (current === version) notice.value = '未能打开浏览器，请在钓友集网页版的第三方账号页完成绑定。'
  } finally {
    if (current === version) busy.value = false
  }
}
// #endif
// #ifdef H5
canBind = window.isSecureContext
// #endif

function reset() {
  version++
  loading.value = false
  busy.value = confirm.value = false
  accounts.value = []
  error.value = unlinkError.value = notice.value = ''
  selection.value = undefined
  // #ifdef APP-HARMONY
  webBinding.value = false
  // #endif
}
watch(() => auth.context, reset, { flush: 'sync' })
onScopeDispose(reset)

async function load() {
  if (busy.value) return
  await auth.hydrate()
  const current = ++version
  if (!auth.signedIn) {
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    // #ifdef H5
    try {
      await completeBinding(current)
    } catch (failure) {
      if (current === version) error.value = errorText(failure)
    }
    // #endif
    if (current !== version) return
    const rows = await socialAccounts<SocialAccount[]>('list')
    if (current === version) accounts.value = rows
  } catch (failure) {
    if (current === version) error.value = errorText(failure)
  } finally {
    if (current === version) loading.value = false
  }
}
onShow(() => void load())

// #ifdef H5
const pendingKey = 'dyj.social.pending'
const returnKey = 'dyj.social.return'
const authOrigins: Record<Platform, string> = {
  douyin: 'https://open.douyin.com',
  toutiao: 'https://open.snssdk.com',
  bilibili: 'https://account.bilibili.com'
}
async function completeBinding(current: number) {
  const returned = sessionStorage.getItem(returnKey)
  if (returned === null) return
  sessionStorage.removeItem(returnKey)
  const query = new URLSearchParams(returned)
  const pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null')
  if (!canBind || !pending || pending.owner !== auth.userId || !pending.state ||
      query.get('state') !== pending.state || !Object.hasOwn(platforms, pending.platform))
    throw new Error('本次授权已失效，请重新发起绑定。')
  sessionStorage.removeItem(pendingKey)
  const code = query.get('code')
  if (!code || query.has('error')) throw new Error('本次授权未完成。')
  await socialAccounts('finish', { platform: pending.platform, code, state: pending.state })
  if (current === version) notice.value = '绑定成功。'
}
// #endif

async function bind(platform: Platform) {
  if (busy.value || !canBind) return
  // #ifdef APP-HARMONY
  selection.value = platform
  webBinding.value = true
  // #endif
  // #ifdef H5
  const current = version
  busy.value = true
  error.value = notice.value = ''
  try {
    const { url, state } = await socialAccounts<{ url: string; state: string }>('start', { platform })
    if (current !== version) return
    const target = new URL(url)
    if (target.origin !== authOrigins[platform]) throw new Error('暂时无法打开授权页面。')
    sessionStorage.removeItem(returnKey)
    sessionStorage.setItem(pendingKey, JSON.stringify({ state, platform, owner: auth.userId }))
    window.location.assign(target.href)
  } catch (failure) {
    if (current === version) error.value = errorText(failure)
  } finally {
    if (current === version) busy.value = false
  }
  // #endif
}

function askUnlink(platform: Platform) {
  unlinkError.value = ''
  selection.value = platform
  confirm.value = true
}
async function unlink() {
  const platform = selection.value
  if (!platform || busy.value) return
  const current = version
  busy.value = true
  unlinkError.value = notice.value = ''
  try {
    await socialAccounts('unlink', { platform })
    if (current === version) {
      accounts.value = accounts.value.map(row => row.platform === platform
        ? { ...row, boundAt: null }
        : row)
      notice.value = '已解绑' + platforms[platform] + '。'
      confirm.value = false
    }
  } catch (failure) {
    if (current === version) unlinkError.value = errorText(failure)
  } finally {
    if (current === version) busy.value = false
  }
}
</script>

<template>
  <FishingShell title="第三方账号" back narrow>
    <view v-if="!auth.signedIn" class="fishing-content stack">
      <FishingEmptyState icon="user" show-actions title="登录后管理第三方账号"
        description="查看已绑定的平台，或解除不再使用的绑定。">
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
    </view>
    <view v-else class="fishing-content account-content mobile-inset-fields">
      <MobileSkeleton v-if="loading && !accounts.length" class="account-section" row="text" label="正在读取账号绑定…" />
      <template v-else>
        <MobileLoadingStatus v-if="loading" class="account-section" label="正在更新账号绑定…" />
        <text v-if="!canBind && accounts.some(row => row.available)" class="caption account-section account-caption">绑定请在钓友集网页版完成。</text>
        <view v-if="accounts.length" class="account-list account-section mobile-account-card">
          <view v-for="(account, index) in accounts" :class="{ 'account-row--last': index === accounts.length - 1 }" :key="account.platform" class="list-row connection-row account-row">
            <view class="account-row-copy connection-row-copy">
              <text class="menu-label">{{ platforms[account.platform] }}</text>
              <text class="caption account-caption account-row-value">{{ account.boundAt ? '已绑定' : account.available ? '未绑定' : '暂不可绑定' }}</text>
            </view>
            <MobileAction v-if="account.boundAt" class="text-action" :aria-label="'解绑' + platforms[account.platform]"
              :disabled="busy" @click="askUnlink(account.platform)">解绑</MobileAction>
            <MobileAction v-else-if="account.available && canBind" class="text-action"
              :aria-label="'绑定' + platforms[account.platform]" :disabled="busy" @click="bind(account.platform)">绑定</MobileAction>
          </view>
        </view>
        <FishingEmptyState v-if="!loading && !accounts.length && !error && !notice && !busy"
          icon="user" title="暂无可绑定的第三方账号" show-actions>
          <MobileAction class="secondary" @click="load">刷新列表</MobileAction>
        </FishingEmptyState>
        <text v-if="notice" class="caption account-section account-caption" role="status">{{ notice }}</text>
        <MobileLoadError class="account-section" v-if="error && !busy" title="账号绑定暂未加载" :message="error" @retry="load" />
      </template>
    </view>
    <!-- #ifdef APP-HARMONY -->
    <MobileConfirmDialog v-model="webBinding" :title="'绑定' + selectedName"
      :message="'请在浏览器中登录同一个钓友集账号，核对账号后选择“绑定' + selectedName + '”。完成后返回这里查看结果。'"
      confirm-text="前往网页版" @confirm="continueInBrowser" />
    <!-- #endif -->
    <MobileConfirmDialog v-model="confirm" :title="'解除' + selectedName + '绑定？'"
      message="解绑后可以重新授权。仍可使用手机号或钓友号登录钓友集。"
      confirm-text="解绑" busy-text="正在解绑…" keep-open-on-confirm :busy="busy" @confirm="unlink">
      <text v-if="unlinkError" class="error" role="alert">{{ unlinkError }}</text>
    </MobileConfirmDialog>
  </FishingShell>
</template>

<style scoped>
.connection-row { min-height: 56px; flex-wrap: wrap; }
/* #ifndef APP */
.connection-row .account-row-copy { margin-inline-end: auto; }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.connection-row-copy { margin-right: auto; }
/* #endif */
</style>
