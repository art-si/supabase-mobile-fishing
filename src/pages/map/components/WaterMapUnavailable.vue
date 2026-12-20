<script setup lang="ts">
import MobileEmptyState from '@/components/FishingEmptyState.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import { computed } from 'vue'
import { serviceErrorMessage } from '@/domain/user-errors'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
const props = withDefaults(defineProps<{ message: string; signedIn: boolean; retryable?: boolean }>(), { retryable: true })
defineEmits<{ retry: []; staticSearch: [] }>()
const guidance = computed(() => {
  const reason = props.message === serviceErrorMessage('MAP_NOT_CONFIGURED')
    ? '暂时无法连接互动地图服务。' : props.message
  if (!props.signedIn) return reason + ' 地点搜索需要登录。'
  return props.retryable ? reason : reason + ' 可以按名称搜索水域或附近地标。'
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
/* #ifndef APP && VUE3-VAPOR */
.map-unavailable :deep(.map-unavailable__content) {
  width: 100%;
  max-width: 320px;
  margin-block: auto;
  padding: 12px 0;
}
/* #endif */
</style>
