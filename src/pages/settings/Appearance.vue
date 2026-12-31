<script setup lang="ts">
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingThemePicker from '@/components/layout/FishingThemePicker/index.vue'
</script>

<template>
  <FishingShell title="外观设置" back>
    <view class="fishing-content" role="main">
      <FishingThemePicker />
    </view>
  </FishingShell>
</template>

<style scoped>
/* #ifdef APP-HARMONY */
.fishing-content { --mobile-grouped-glass-border-width: 1px; }
/* #endif */
</style>
