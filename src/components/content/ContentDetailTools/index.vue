<script setup lang="ts">
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'ContentDetailTools' })
</script>
<template>
  <view class="panel stack stack--tight content-detail-tools"><slot /></view>
</template>
<style scoped>
/* #ifndef APP && VUE3-VAPOR */
.content-detail-tools { gap: 8px; padding-block: 8px; }
.content-detail-tools :deep(.mobile-action) { min-height: 48px; }
.content-detail-tools :deep(.content-owner-actions--compact) { padding-top: 8px; border-top: 1px solid var(--line); }
.content-detail-tools :deep(.mobile-action-group) {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 6rem), 1fr));
  gap: 8px;
}
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.content-detail-tools { margin-top: 12px; --tms-control-height: 48px; padding-top: 8px; padding-bottom: 8px; }
/* #endif */
</style>
