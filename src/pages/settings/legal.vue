<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import FishingShell from '@/components/FishingShell.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileDocument from '@mobile-core/components/MobileDocument.vue'
// #ifdef APP && VUE3-VAPOR
import { useSystemInsets } from '@mobile-core/system-insets'
const nativeInsets = useSystemInsets()
// #endif
import type { MobileDocumentReference } from '@mobile-core/document-content'
import { privacyNoticeForPage, TERMS_SECTIONS } from '@/domain/legal'
import { openExternalPage } from '@/platforms/open-external-page'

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
const readingStyle = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  return { '--mobile-type-body': nativeInsets.value['--mobile-type-name'] || '14px' }
  // #endif
  // #ifndef APP && VUE3-VAPOR
  return { '--mobile-type-body': 'var(--mobile-type-name)' }
  // #endif
})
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
  <FishingShell :title="title" back without-session-wait without-privacy>
    <view class="fishing-content stack legal-page">
      <MobileAction v-if="pageType === 'contact'" class="secondary" @click="openContact">打开联系与反馈</MobileAction>
      <view v-else class="panel legal-reading" :style="readingStyle">
        <MobileDocument :sections="sections" :updated-label="pageType === 'privacy' ? privacyNotice.updatedLabel : undefined" @open-reference="openReference" />
      </view>
      <text v-if="feedback" class="legal-feedback" role="status" aria-live="polite">{{ feedback }}</text>
      <text v-if="failedReference" class="legal-feedback" selectable>{{ failedReference }}</text>
    </view>
  </FishingShell>
</template>

<style scoped>
.legal-feedback {
  color: var(--muted);
  font-size: var(--mobile-type-label, 13px);
  line-height: 1.5;
}

.legal-page {
  max-width: 760px;
}
</style>
