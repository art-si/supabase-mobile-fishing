<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileDocument from '@mobile-core/components/MobileDocument.vue'
import type { MobileDocumentReference } from '@mobile-core/document-content'
import { privacyNoticeForPage, TERMS_SECTIONS } from '@/utils/account/legal'
import { openExternalPage } from '@/utils/platform/open-external-page'
// #ifdef APP && VUE3-VAPOR
import { useSystemInsets } from '@mobile-core/system-insets'
const insets = useSystemInsets()
// #endif

const readingStyle = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  const scale = Number.parseFloat(insets.value['--mobile-type-input'] || '16') / 16
  return {
    '--mobile-type-body': `${16 * scale}px`,
    '--mobile-type-heading': `${17 * scale}px`,
    // #ifdef APP-ANDROID || APP-HARMONY
    '--mobile-type-name': `${Math.min(22, Math.max(14, 15 * scale))}px`,
    '--mobile-document-number-padding-y': '0px',
    '--mobile-document-heading-weight': '600',
    '--mobile-document-numbered-leading': '1.6',
    // #endif
    '--mobile-type-action': `${15 * scale}px`
  }
  // #endif
  return {}
})

const pageType = ref<'privacy' | 'terms' | 'contact'>('privacy')
const privacyPlatform = ref<string>()
const title = computed(
  () =>
    ({
      privacy: '隐私说明',
      terms: '用户协议',
      contact: '联系与反馈'
    })[pageType.value]
)
const privacyNotice = computed(() => privacyNoticeForPage(privacyPlatform.value))
const introduction = computed(() => pageType.value === 'terms'
  ? '在钓友集发布鱼情、分享钓位前，请先了解账号使用、内容分享和社区互动的规则。'
  : '了解钓友集如何使用你的个人信息，哪些内容会公开，以及如何管理权限和删除记录。')
const sections = computed(() => (pageType.value === 'terms' ? TERMS_SECTIONS : privacyNotice.value.sections))
const feedback = ref(''), failedReference = ref('')

async function openReference(reference: MobileDocumentReference) {
  feedback.value = ''
  failedReference.value = ''
  try {
    const result = await openExternalPage(reference.url)
    if (result === 'copied') feedback.value = '链接已复制，可在浏览器打开。'
  } catch {
    feedback.value = '未能打开链接，可长按下方网址复制后在浏览器查看。'
    failedReference.value = reference.url
  }
}

function openContact() {
  uni.redirectTo({ url: '/pages/contact/index' })
}

onLoad((options) => {
  const type = options?.type
  pageType.value = type === 'terms' || type === 'contact' ? type : 'privacy'
  privacyPlatform.value = pageType.value === 'privacy' ? options?.platform : undefined
  if (pageType.value === 'contact') openContact()
})
</script>

<template>
  <FishingShell :title="title" back sticky-header scroll-body-id="fishing-legal-body" without-session-wait without-privacy>
    <view class="fishing-content stack legal-page">
      <MobileAction v-if="pageType === 'contact'" class="secondary" @click="openContact">打开联系与反馈</MobileAction>
      <view v-else class="legal-reading" :style="readingStyle">
        <MobileDocument numbered :intro-icon="pageType === 'terms' ? 'document' : 'shield-lock'"
          :introduction="introduction" :sections="sections"
          :updated-label="pageType === 'privacy' ? privacyNotice.updatedLabel : undefined" @open-reference="openReference" />
      </view>
      <text v-if="feedback" class="legal-feedback mobile-stack-item" role="status" aria-live="polite">{{ feedback }}</text>
      <text v-if="failedReference" class="legal-feedback mobile-stack-item" selectable>{{ failedReference }}</text>
    </view>
  </FishingShell>
</template>

<style scoped>
.legal-feedback {
  color: var(--reed);
  overflow-wrap: anywhere;
  font-size: var(--mobile-type-label, 13px);
  line-height: 1.5;
}

.legal-page {
  max-width: 760px;
  align-self: center;
  width: 100%;
}
/* #ifdef MP-WEIXIN */
.legal-reading {
  --mobile-type-body: calc(6px + 10px * var(--mobile-text-scale, 1));
  --mobile-type-heading: calc(9px + 8px * var(--mobile-text-scale, 1));
  --mobile-type-action: calc(7px + 8px * var(--mobile-text-scale, 1));
}
/* #endif */
/* #ifdef H5 */
.legal-reading {
  --mobile-type-body: clamp(16px, 1rem, 24px);
  --mobile-type-heading: clamp(17px, 1.0625rem, 25.5px);
  --mobile-type-label: clamp(13px, 0.8125rem, 19.5px);
  --mobile-type-action: clamp(15px, 0.9375rem, 22.5px);
}
/* #endif */
</style>
