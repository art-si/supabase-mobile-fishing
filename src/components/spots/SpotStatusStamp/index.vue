<script setup lang="ts">
import noFishingStamp from '@/assets/brand/no-fishing-stamp.png'
import { useAppearanceStore } from '@/stores/appearance'

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'SpotStatusStamp' })
defineProps<{ prohibited?: boolean }>()
const theme = useAppearanceStore()
</script>
<template>
  <view v-if="prohibited" class="spot-status-stamp" :class="{ 'spot-status-stamp--dark': theme.dark }" role="img" aria-label="禁钓">
    <image class="spot-status-stamp__icon" :src="noFishingStamp" mode="aspectFit" aria-hidden="true" />
  </view>
</template>
<style scoped>
.spot-status-stamp {
  display: block;
  flex: 0 0 auto;
  /* #ifndef APP && VUE3-VAPOR */
  width: clamp(52px, 3.8rem, 76px);
  height: clamp(52px, 3.8rem, 76px);
  /* #endif */
  /* #ifdef APP && VUE3-VAPOR */
  width: 61px;
  height: 61px;
  /* #endif */
  transform: rotate(-14deg);
}
.spot-status-stamp__icon {
  display: block;
  width: 100%;
  height: 100%;
}
/* #ifndef APP && VUE3-VAPOR */
.spot-status-stamp--dark .spot-status-stamp__icon {
  filter: brightness(1.75) saturate(0.85);
}
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.spot-status-stamp--dark { background-color: #f5f7f3; border-radius: 31px; }
/* #endif */
</style>
