<script setup lang="ts">
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'DiscussionActions' })
defineProps<{ title: string; liked?: boolean; likes?: number; comments?: number; saved?: boolean; busy?: boolean }>()
defineEmits<{ react: [kind: 'like' | 'bookmark']; comments: [] }>()
</script>
<template>
  <view class="post-actions">
    <MobileAction class="discussion-action discussion-action--spaced" :aria-label="`${liked ? '取消点赞' : '点赞'}：${title}`" :aria-pressed="!!liked"
      :class="{ 'is-active': liked }" :disabled="busy" @click="$emit('react', 'like')">
      <view class="discussion-action__icon" aria-hidden="true"><MobileIcon :name="liked ? 'heart-fill' : 'heart'" :size="20" :color="liked ? 'var(--lake)' : 'var(--reed)'" /></view><text class="discussion-action__label" :class="{ 'discussion-action__label--active': liked }">{{ likes || '点赞' }}</text>
    </MobileAction>
    <MobileAction class="discussion-action discussion-action--spaced" :aria-label="`查看评论${comments ? '，共 ' + comments + ' 条' : ''}：${title}`" @click="$emit('comments')">
      <view class="discussion-action__icon" aria-hidden="true"><MobileIcon name="message" :size="20" color="var(--reed)" /></view><text class="discussion-action__label">{{ comments || '评论' }}</text>
    </MobileAction>
    <MobileAction class="discussion-action" :aria-label="`${saved ? '取消收藏' : '收藏'}：${title}`" :aria-pressed="!!saved"
      :class="{ 'is-active': saved }" :disabled="busy" @click="$emit('react', 'bookmark')">
      <view class="discussion-action__icon" aria-hidden="true"><MobileIcon name="flag" :size="20" :color="saved ? 'var(--lake)' : 'var(--reed)'" /></view><text class="discussion-action__label" :class="{ 'discussion-action__label--active': saved }">{{ saved ? '已收藏' : '收藏' }}</text>
    </MobileAction>
  </view>
</template>
<style scoped lang="scss">
@use '@mobile-core/styles/actions.scss' as actions;
.discussion-action__icon { @include actions.reaction-icon(); display: flex; flex: 0 0 20px; width: 20px; height: 20px; align-items: center; justify-content: center; line-height: 1; }
.discussion-action__label { color: var(--reed); font-size: var(--fishing-label-size, 14px); line-height: 1.35; }
.discussion-action__label--active { color: var(--lake); font-weight: 600; }
/* #ifdef APP && VUE3-VAPOR */
.discussion-action { align-items: center; justify-content: center; flex: 1; min-width: 0; min-height: 48px; flex-direction: row; flex-wrap: wrap; padding: 8px 4px; }
.discussion-action__label { min-width: 0; flex-shrink: 1; margin-left: 6px; }
/* #ifdef APP-HARMONY */
/* Vapor adds vertical padding outside the 48px touch minimum. */
.discussion-action { padding: 0 4px; }
.discussion-action--spaced { margin-right: 8px; }
/* #endif */
/* #endif */
</style>
