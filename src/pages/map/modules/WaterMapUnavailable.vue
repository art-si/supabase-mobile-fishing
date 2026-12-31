<script setup lang="ts">
import MobileEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import { computed } from 'vue'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
const props = withDefaults(defineProps<{ message: string; signedIn: boolean; retryable?: boolean }>(), { retryable: true })
defineEmits<{ retry: []; staticSearch: [] }>()
const guidance = computed(() => {
  const reason = props.message
  if (!props.signedIn) return reason + ' 地点搜索需要登录。'
  return props.retryable || reason.includes('搜索水域') ? reason : reason + ' 可以按名称搜索水域或附近地标。'
})
</script>

<template>
  <view class="map-unavailable">
    <MobileEmptyState class="map-unavailable__content" icon="location" title="地图暂时未能加载"
      :description="guidance" announce="alert" show-actions>
      <MobileAction class="primary map-unavailable__retry" @click="$emit('staticSearch')">搜索水域或地点</MobileAction>
      <MobileAction v-if="retryable" class="text-action" @click="$emit('retry')">重新加载地图</MobileAction>
    </MobileEmptyState>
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
/* #ifdef APP-HARMONY */
.map-unavailable__content {
  align-self: center;
  width: 100%;
  max-width: 320px;
  padding: 12px 0;
  --mobile-workspace-card-padding: 0px;
}
/* #endif */
/* #ifndef APP && VUE3-VAPOR */
.map-unavailable :deep(.map-unavailable__content) {
  width: 100%;
  max-width: 320px;
  margin-block: auto;
  padding: 12px 0;
}
/* #endif */
</style>
