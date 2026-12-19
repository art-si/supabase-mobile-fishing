<script setup lang="ts">
defineOptions({ options: { styleIsolation: 'apply-shared' } })
import { computed, ref } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import { entryLocationStatus, retryEntryLocation } from '@/services/entry-location'

let deniedMessage = '打开浏览器的网站设置，允许此网站使用位置，再回来重新检查。'
let actionAfterDenial = '重新检查'
let actionAfterServiceOff = '已开启，重新检查'
// #ifdef APP-HARMONY && VUE3-VAPOR
actionAfterServiceOff = '开启定位服务'
// #endif
let leaveHint = '暂不授权，可以关闭此网页。'
let leave: (() => void) | undefined
const leaveFailed = ref(false)
// #ifdef APP && VUE3-VAPOR
deniedMessage = '在系统设置中允许钓友集使用位置，返回后会自动检查。'
actionAfterDenial = '打开系统设置'
leaveHint = '暂不授权，可以使用系统手势返回主屏幕。'
// #ifdef APP-HARMONY || APP-ANDROID
const runtime = uni as unknown as { exit?: () => void }
if (typeof runtime.exit === 'function') leave = () => {
  try { runtime.exit?.() } catch { leaveFailed.value = true }
}
// #endif
// #endif
// #ifdef H5
import { Capacitor } from '@capacitor/core'
if (Capacitor.isNativePlatform()) {
  deniedMessage = '在系统设置中允许钓友集使用位置，再回来重新检查。'
  leaveHint = '暂不授权，可以使用系统操作返回主屏幕。'
}
// #endif
// #ifdef MP-WEIXIN
declare const wx: { exitMiniProgram?: (options: { fail: () => void }) => void }
deniedMessage = '在小程序设置中允许使用大致位置，返回后即可继续。'
actionAfterDenial = '打开小程序设置'
leaveHint = '暂不授权，可以点右上角的圆形按钮离开小程序。'
if (typeof wx !== 'undefined' && typeof wx.exitMiniProgram === 'function') {
  leave = () => wx.exitMiniProgram?.({ fail: () => { leaveFailed.value = true } })
}
// #endif

const messages: Partial<Record<typeof entryLocationStatus.value, string>> = {
  checking: '正在读取当前位置，成功后会自动进入。',
  denied: deniedMessage,
  insecure: '浏览器不能在这个网页读取位置。请用 HTTPS 安全链接重新打开。',
  unsupported: '这个环境不提供定位。请换用支持定位的手机或浏览器打开。',
  'not-enabled': '附近钓位与水域查询暂时无法使用，请稍后重新检查。',
  'service-off': '请先开启手机的系统定位服务，再回来重新检查。不需要修改个人资料。',
  'devtools-unavailable': '电脑调试器未能提供位置，请使用手机微信扫描预览码验证定位。',
  timeout: '这次没有及时收到位置信号。可以走到窗边或开阔处，再试一次。',
  unavailable: '设备暂时没能确定位置。可以到开阔处再试一次。'
}
const titles: Partial<Record<typeof entryLocationStatus.value, string>> = {
  checking: '正在获取位置',
  denied: '位置权限未开启',
  insecure: '当前链接无法定位',
  unsupported: '当前环境无法定位',
  'not-enabled': '位置服务暂未开放',
  'service-off': '系统定位服务已关闭',
  'devtools-unavailable': '请使用手机验证定位',
  timeout: '这次定位超时',
  unavailable: '暂时无法获取位置'
}
const feedback = computed(
  () => messages[entryLocationStatus.value] || '进入钓友集需要先获取位置，用来查找附近的钓位和水域。'
)
const title = computed(() => titles[entryLocationStatus.value] || '请先开启位置')
const canRetry = computed(() => !['insecure', 'unsupported'].includes(entryLocationStatus.value))
const action = computed(() => {
  switch (entryLocationStatus.value) {
    case 'checking':
      return '正在定位…'
    case 'denied':
      return actionAfterDenial
    case 'prompt':
      return '请求位置权限'
    case 'unavailable':
    case 'timeout':
      return '重新定位'
    case 'service-off':
      return actionAfterServiceOff
    default:
      return '重新检查'
  }
})
</script>

<template>
  <view class="location-gate">
    <view class="panel location-gate__content stack">
      <view class="location-gate__description stack stack--tight" role="status" aria-live="polite">
        <view class="location-gate__heading">
          <MobileIcon name="location" class="location-gate__icon" tone="accent" :size="24" aria-hidden="true" />
          <text class="location-gate__title" role="heading" aria-level="2">{{ title }}</text>
        </view>
        <text class="body muted location-gate__message">{{ feedback }}</text>
      </view>
      <text class="body location-gate__boundary">本次定位不公开、不写入个人资料。</text>
      <MobileAction
        v-if="canRetry"
        class="primary location-gate__primary"
        :disabled="entryLocationStatus === 'checking'"
        @click="retryEntryLocation"
        ><text class="location-gate__primary-label">{{ action }}</text></MobileAction>
      <view class="location-gate__links">
        <MobileAction class="text-action location-gate__link" @click="uni.navigateTo({ url: '/pages/settings/legal?type=privacy' })"
          ><text class="location-gate__link-label">查看隐私说明</text></MobileAction>
        <MobileAction class="text-action location-gate__link" @click="uni.navigateTo({ url: '/pages/contact/index' })"
          ><text class="location-gate__link-label">联系与反馈</text></MobileAction>
      </view>
      <MobileAction v-if="leave && !leaveFailed" class="secondary location-gate__leave" @click="leave"
        ><text class="location-gate__leave-label">暂不使用，退出</text></MobileAction>
      <text v-else class="caption location-gate__exit-hint">{{ leaveHint }}</text>
    </view>
  </view>
</template>

<style scoped>
.location-gate {
  /* #ifndef APP */
  display: grid;
  justify-items: center;
  /* #endif */
  padding: var(--fishing-page-top) var(--fishing-page-end) var(--fishing-page-top) var(--fishing-page-start);
  box-sizing: border-box;
  min-width: 0;
}
.location-gate__content {
  width: 100%;
  max-width: 420px;
  box-sizing: border-box;
  overflow-wrap: anywhere;
}
.location-gate__title {
  min-width: 0;
  font-size: var(--fishing-title-size);
  font-weight: var(--fishing-title-weight);
  line-height: 1.3;
}
.location-gate__heading, .location-gate__links { display: flex; flex-direction: row; align-items: center; }
.location-gate__heading { gap: 10px; }
.location-gate__icon { flex: none; color: var(--lake); }
.location-gate__links { flex-wrap: wrap; gap: 0 16px; }
.location-gate__boundary, .location-gate__exit-hint { color: var(--reed); }
/* #ifdef APP && VUE3-VAPOR */
.location-gate {
  display: flex;
  flex-direction: column;
  flex-grow: 0;
  flex-shrink: 0;
  justify-content: flex-start;
  align-items: center;
  padding: 12px 16px;
}
.location-gate__content, .location-gate__description { display: flex; flex-direction: column; gap: 0; }
.location-gate__content { align-self: center; padding: var(--fishing-card-padding, 16px); }
.location-gate__heading, .location-gate__links { gap: 0; }
.location-gate__icon, .location-gate__link { margin-right: 10px; }
.location-gate__title { color: var(--ink, #182d27); font-size: var(--mobile-type-title, 17px); font-weight: 600; line-height: 1.3; }
.location-gate__message { margin-top: 8px; color: var(--ink, #182d27); font-size: var(--mobile-type-body, 15px); line-height: 1.55; }
.location-gate__boundary { margin-top: 8px; font-size: var(--mobile-type-body, 15px); }
.location-gate__primary, .location-gate__links, .location-gate__exit-hint, .location-gate__leave { margin-top: 12px; }
.location-gate__primary-label { color: var(--on-lake, #ffffff); font-size: var(--mobile-type-action, 15px); font-weight: 650; }
.location-gate__link-label { color: var(--lake, #0f6b5b); font-size: var(--mobile-type-label, 13px); font-weight: 400; }
.location-gate__leave-label { color: var(--ink); font-size: var(--mobile-type-action, 15px); }
/* #endif */
</style>
