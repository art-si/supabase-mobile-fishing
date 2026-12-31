<script setup lang="ts">

import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
// #ifdef APP-ANDROID || APP-HARMONY
import MobileGlassCardLight from '@mobile-core/components/MobileGlassCardLight.vue'
// #endif
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileImagePreview from '@mobile-core/components/MobileImagePreview.vue'
import { LEGAL_CONTACT } from '@/utils/account/legal'
import { useSystemInsets } from '@mobile-core/system-insets'

const systemInsets = useSystemInsets()
const nativeCodeStyle = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  const width = Number.parseFloat(systemInsets.value['--mobile-window-width'])
  if (width > 0) return { height: Math.min(224, Math.max(168, width * 0.56)) + 'px' }
  // #endif
  return undefined
})

let imageRoot = '/pages/contact/static'
// #ifdef H5
imageRoot = `${import.meta.env.BASE_URL}${import.meta.env.DEV ? 'src/' : ''}pages/contact/static`
// #endif
const group = { title: '钓友集微信群', detail: '11 月 28 日前有效', image: `${imageRoot}/wechat-group.png` }
const personal = { title: '个人微信', detail: '12345上山打老虎', image: `${imageRoot}/wechat-personal.jpg` }
const groupExpiresAt = Date.parse('2026-11-28T00:00:00+08:00')
const groupAvailable = ref(Date.now() < groupExpiresAt)
const codes = computed(() => groupAvailable.value ? [group, personal] : [personal])
const viewer = ref<InstanceType<typeof MobileImagePreview>>()
const feedback = ref('')

function refreshGroupValidity() {
  groupAvailable.value = Date.now() < groupExpiresAt
}
onShow(refreshGroupValidity)

function preview(code: typeof group) {
  refreshGroupValidity()
  if (code.image === group.image && !groupAvailable.value) return
  viewer.value?.open([code.image], `${code.title}二维码`)
}

function copyNumber(label: string, value: string) {
  feedback.value = ''
  uni.setClipboardData({
    data: value,
    showToast: false,
    success: () => { feedback.value = `${label}已复制` },
    fail: () => { feedback.value = '未能复制，请长按号码手动复制' }
  })
}
</script>

<template>
  <FishingShell title="联系与反馈" back narrow without-session-wait without-privacy>
    <view class="fishing-content stack contact-page">
      <view class="panel contact-details">
        <text class="heading">联系运营者 · {{ LEGAL_CONTACT.operator }}</text>
        <text class="muted contact-intro">可咨询使用问题、提出隐私请求或申诉内容。</text>
        <view class="contact-detail-row">
          <text class="body" selectable>微信：{{ LEGAL_CONTACT.wechat }}</text>
          <MobileAction variant="link" aria-label="复制运营者微信号" @click="copyNumber('微信号', LEGAL_CONTACT.wechat)">复制微信号</MobileAction>
        </view>
        <view class="contact-detail-row">
          <text class="body" selectable>QQ：{{ LEGAL_CONTACT.qq }}</text>
          <MobileAction variant="link" aria-label="复制运营者QQ号" @click="copyNumber('QQ号', LEGAL_CONTACT.qq)">复制QQ号</MobileAction>
        </view>
        <text v-if="feedback" class="contact-feedback" role="status" aria-live="polite">{{ feedback }}</text>
        <text class="caption mobile-stack-item--tight">请勿向任何联系人发送短信验证码、密码或无关的身份证明材料。</text>
      </view>
      <view class="contact-codes mobile-stack-item">
        <MobileAction
          v-for="code in codes"
          :key="code.image"
          class="panel contact-code"
          :class="{ 'contact-code--single': !groupAvailable }"
          :aria-label="`查看${code.title}二维码`"
          @click="preview(code)"
        >
          <!-- #ifdef APP-ANDROID || APP-HARMONY -->
          <MobileGlassCardLight />
          <!-- #endif -->
          <view class="row">
            <text class="grow menu-label">{{ code.title }}</text>
            <MobileIcon name="chevron" :size="16" />
          </view>
          <image class="contact-code__image mobile-stack-item--tight" :style="nativeCodeStyle" :src="code.image" mode="aspectFit" show-menu-by-longpress aria-hidden="true" />
          <text class="caption mobile-stack-item--tight contact-code__caption">{{ code.detail }} · 点击放大二维码</text>
        </MobileAction>
      </view>
      <text v-if="!groupAvailable" class="caption mobile-stack-item">群二维码已到期，可通过个人微信联系入群。</text>

      <MobileImagePreview ref="viewer" />
    </view>
  </FishingShell>
</template>

<style scoped>
/* #ifndef APP && VUE3-VAPOR */
.contact-codes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.25rem), 1fr));
  gap: var(--fishing-gap);
}
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.contact-codes {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  margin-left: -5px;
  margin-right: -5px;
}
.contact-code { position: relative; flex: 1 1 132px; min-width: 0; margin: 5px; background-image: none; }
/* #ifdef APP-HARMONY */
.contact-code--single { margin-top: 0; margin-bottom: 0; }
/* #endif */
/* #endif */
.contact-code__caption { text-align: center; }
.contact-intro { margin-top: 6px; margin-bottom: 8px; }
.contact-feedback {
  margin-top: 8px;
  color: var(--lake);
  font-size: var(--fishing-name-size, 14px);
  font-weight: 600;
}
.contact-code__image {
  display: block;
  width: 100%;
  /* #ifndef APP && VUE3-VAPOR */
  height: clamp(168px, 56vw, 224px);
  /* #endif */
  /* #ifdef APP && VUE3-VAPOR */
  height: 158px;
  /* #endif */
}
.contact-details {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: var(--fishing-inset);
}
.contact-detail-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 0 var(--fishing-gap);
  /* #endif */
  border-bottom: 1px solid var(--line);
}
/* #ifdef APP && VUE3-VAPOR */
.contact-detail-row {
  /* MobileAction supplies the same 44px minimum as H5. Let a wrapped
     label grow the row and keep the 1px divider outside the target. */
  flex-direction: row;
}
/* #endif */
.contact-details > .caption:last-child {
  margin-top: var(--fishing-gap-small);
}
</style>
