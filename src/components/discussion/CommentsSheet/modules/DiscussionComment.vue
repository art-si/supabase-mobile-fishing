<script setup lang="ts">
import { computed } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'

import DiscussionAvatar from '../../DiscussionAvatar/index.vue'
import FishingPhotos from '../../../media/FishingPhotos/index.vue'
import { relativeTime } from '@/utils/shared/rules'
import type { DiscussionPerson, Media } from '@/utils/shared/models'
// #ifdef APP && VUE3-VAPOR
import { useAppearanceStore } from '@/stores/appearance'
const appearance = useAppearanceStore()
// #endif
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = withDefaults(defineProps<{
  item: { author: DiscussionPerson | null; created_at: string; body: string; media?: Media[];
    reply_to_id?: string | null; reply_to?: { author: DiscussionPerson | null } | null }
  replyLabel: string; mediaLabel: string; disabled?: boolean; canReply?: boolean; management?: boolean; inactive?: boolean
  nested?: boolean; rootId?: string; authorId?: string
}>(), { management: undefined })
defineEmits<{ reply: [] }>()
const message = computed(() => {
  if (props.item.body) return props.item.body
  if (!props.item.media?.length) return ''
  return props.item.media.some(asset => asset.kind === 'video') ? '[附件]' : '[图片]'
})
const nativeInk = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  return { color: appearance.palette.ink }
  // #endif
})
</script>
<template>
  <view class="discussion-comment post-comments__item">
    <DiscussionAvatar :person="item.author" :size="nested ? 28 : 36" />
    <view class="discussion-comment__content">
      <view class="discussion-comment__identity">
        <text class="discussion-comment__name">{{ item.author?.nickname || '钓友' }}</text>
        <text v-if="authorId && authorId === item.author?.id" class="discussion-comment__badge">作者</text>
      </view>
      <MobileAction v-if="canReply" class="discussion-comment__message" :aria-label="replyLabel" :disabled="disabled" @click="$emit('reply')">
        <text class="discussion-comment__text">
          <text v-if="item.reply_to_id && (!nested || item.reply_to_id !== rootId || !item.reply_to)" class="post-comments__quote"><template v-if="item.reply_to"><text :style="nativeInk">回复</text><text class="discussion-comment__mention">{{ item.reply_to.author?.nickname || '钓友' }}</text><text :style="nativeInk">：</text></template><text v-else class="discussion-comment__time">原评论已删除或不可见 · </text></text><text :style="nativeInk">{{ message }}</text>
        </text>
      </MobileAction>
      <text v-else-if="item.body" class="discussion-comment__text" :style="nativeInk">{{ message }}</text>
      <FishingPhotos v-if="item.media?.length" :media="item.media" :label="mediaLabel" :inactive="inactive" compact />
      <view class="discussion-comment__footer">
        <text class="discussion-comment__time">{{ relativeTime(item.created_at) }}</text>
        <MobileAction v-if="canReply" class="discussion-option discussion-option--reply" :disabled="disabled" @click="$emit('reply')"><text class="discussion-comment__reply">回复</text></MobileAction>
        <view v-if="management ?? !!$slots.management" class="discussion-comment__management"><slot name="management" /></view>
      </view>
      <slot />
    </view>
  </view>
</template>
<style scoped>
.discussion-comment { display: flex; flex-direction: row; align-items: flex-start; padding-top: 12px; }
.discussion-comment__content { flex: 1; min-width: 0; margin-left: 10px; }
.discussion-comment__identity, .discussion-comment__footer { display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; min-width: 0; }
.discussion-comment__identity { min-height: 24px; }
.discussion-comment__badge { margin-left: 6px; padding: 1px 5px; border-radius: 5px; background-color: var(--lake-soft); color: var(--lake); font-size: var(--fishing-caption-size); }
.discussion-comment__footer { min-height: 44px; }
.discussion-comment__reply { font-size: var(--fishing-label-size); color: var(--ink); font-weight: 600; }
.discussion-comment__management { flex: none; margin-left: auto; }
.discussion-comment__name, .discussion-comment__mention { color: var(--discussion-name); font-weight: 600; }
.discussion-comment__name { min-width: 0; overflow-wrap: anywhere; font-size: var(--fishing-name-size); line-height: 1.5; }
.discussion-comment__time { flex: none; /* #ifndef APP && VUE3-VAPOR */
max-width: 100%;
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
flex-shrink: 1;
/* #endif */ overflow-wrap: anywhere; font-size: var(--fishing-caption-size); line-height: 1.5; color: var(--reed); font-weight: 400; }
.discussion-comment__text { display: block; color: var(--ink); white-space: pre-wrap; overflow-wrap: anywhere; font-size: var(--fishing-text-size); font-weight: 400; line-height: 1.5; }
/* #ifndef APP && VUE3-VAPOR */
.discussion-comment__content :deep(.mobile-media-gallery) { margin-top: 4px; }
.discussion-comment__content :deep(.mobile-media-gallery__grid) { max-width: 290px; }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.discussion-comment__message.mobile-action { display: flex; flex-direction: row; justify-content: flex-start; align-items: center; }
.discussion-comment__text { text-align: left; }
/* #endif */
</style>
