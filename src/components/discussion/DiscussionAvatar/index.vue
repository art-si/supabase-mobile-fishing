<script setup lang="ts">
import { computed } from 'vue'
import MobileAvatar from '@mobile-core/components/MobileAvatar.vue'
import type { DiscussionPerson } from '@/utils/shared/models'
// #ifdef APP && VUE3-VAPOR
import { useAppearanceStore } from '@/stores/appearance'
const appearance = useAppearanceStore()
// #endif
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'DiscussionAvatar' })
withDefaults(defineProps<{ person?: DiscussionPerson | null; size?: number; decorative?: boolean }>(), { size: 36, decorative: true })
const initialColor = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  return appearance.palette.discussionName
  // #endif
  return 'var(--discussion-name)'
})
</script>
<template>
  <view class="discussion-avatar">
    <MobileAvatar :src="person?.avatar?.url" :name="person?.nickname || '钓友'" :size="size" :decorative="decorative" :initial-color="initialColor" />
  </view>
</template>
<style scoped>
.discussion-avatar { display: inline-flex; flex: none; }
</style>
