<script setup lang="ts">
import MobilePrivacyNotice from '@mobile-core/components/MobilePrivacyNotice.vue'
import { confirmEntryPrivacy, entryPrivacyError, entryPrivacyStatus, recheckEntryPrivacy } from '@/stores/entry/entry-privacy'

function openPolicy(type: 'privacy' | 'terms') {
  uni.navigateTo({ url: `/pages/settings/Legal?type=${type}` })
}
function decline() {
  // #ifdef APP-HARMONY || APP-ANDROID
  const runtime = uni as unknown as { exit?: () => void }
  try { if (typeof runtime.exit === 'function') { runtime.exit(); return } } catch { /* retain the blocked view */ }
  // #endif
  uni.showToast({ title: '尚未启用位置与账号功能，可使用系统操作离开应用', icon: 'none' })
}
</script>

<template>
  <MobilePrivacyNotice title="了解你的隐私选择" description="钓友集使用位置查找附近钓位和水域，账号功能用于保存与分享内容。使用前，请阅读隐私说明和用户协议，了解信息用途、地图服务和管理方式。"
    :busy="entryPrivacyStatus === 'checking' || entryPrivacyStatus === 'accepted'" :error="entryPrivacyError"
    @agree="confirmEntryPrivacy" @decline="decline" @privacy="openPolicy('privacy')" @terms="openPolicy('terms')" @retry="recheckEntryPrivacy" />
</template>
