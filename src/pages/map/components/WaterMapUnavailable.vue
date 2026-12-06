<script setup lang="ts">
import FishingEmptyState from '@/components/FishingEmptyState.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
defineProps<{ message: string }>()
defineEmits<{ retry: []; staticSearch: [] }>()
</script>

<template>
  <view class="map-unavailable">
    <FishingEmptyState class="map-unavailable__content" icon="location" title="地图暂时未能加载"
      :description="message" announce="alert" show-actions>
      <MobileAction class="primary map-unavailable__retry" @click="$emit('retry')">重新加载地图</MobileAction>
      <MobileAction class="text-action" @click="$emit('staticSearch')">改用地点搜索与静态预览</MobileAction>
    </FishingEmptyState>
  </view>
</template>

<style scoped>
.map-unavailable {
  flex: 1;
  min-height: 0;
  display: flex;
  justify-content: center;
  /* #ifndef APP && VUE3-VAPOR */
  overflow-y: auto;
  /* #endif */
}
/* #ifdef APP && VUE3-VAPOR */
.map-unavailable { flex-direction: column; }
/* #endif */
/* #ifndef APP && VUE3-VAPOR */
.map-unavailable :deep(.map-unavailable__content) {
  width: 100%;
  max-width: 320px;
  margin-block: auto;
  padding: 12px 0;
}
@media (orientation: landscape) and (max-height: 500px) {
  .map-unavailable :deep(.fish-scene) { display: none; }
}
/* #endif */
.map-unavailable__retry { width: 100%; }
</style>
