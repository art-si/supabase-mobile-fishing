<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { resolvePhotos } from '@/api/content/media'
import MobileAvatar from '@mobile-core/components/MobileAvatar.vue'
import type { DiscussionPerson, Media } from '@/utils/shared/models'
// #ifdef APP && VUE3-VAPOR
import { useAppearanceStore } from '@/stores/appearance'
const appearance = useAppearanceStore()
// #endif
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'DiscussionAvatar' })
const props = withDefaults(defineProps<{ person?: DiscussionPerson | null; size?: number; decorative?: boolean }>(), { size: 36, decorative: true })
// The post can stay on screen longer than its one-minute avatar URL.
// Renew only on presentation, without changing the cached post or its session.
const avatarUrl = ref<string>()
watch([() => props.person?.avatar, () => props.person?.avatar?.url], async ([avatar], _, cleanup) => {
  if (!avatar?.url || avatar.urlExpiresAt == null || avatar.urlExpiresAt > Date.now() + 5000) {
    avatarUrl.value = avatar?.url
    return
  }
  avatarUrl.value = undefined
  let active = true
  cleanup(() => { active = false })
  const fresh: Media = { ...avatar, url: undefined }
  try {
    await resolvePhotos([{ media: [fresh] }])
    if (active) avatarUrl.value = fresh.url
  } catch {
    // The session changed or the asset is unavailable. Keep the initial.
  }
}, { immediate: true })
const initialColor = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  return appearance.palette.discussionName
  // #endif
  return 'var(--discussion-name)'
})
</script>
<template>
  <view class="discussion-avatar">
    <MobileAvatar :src="avatarUrl" :name="person?.nickname || '钓友'" :size="size" :decorative="decorative" :initial-color="initialColor" />
  </view>
</template>
<style scoped>
.discussion-avatar { display: inline-flex; flex: none; }
</style>
