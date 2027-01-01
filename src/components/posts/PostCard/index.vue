<script setup lang="ts">
import MobileGlassBadge from '@mobile-core/components/MobileGlassBadge.vue'
import MobileGlassCardLight from '@mobile-core/components/MobileGlassCardLight.vue'
import { optionLabel } from '@/api/content/dictionaries'
import MobileAction from '@mobile-core/components/MobileAction.vue'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'PostCard' })

import { computed, ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import { useLongPressAction } from '@mobile-core/long-press-action'
import MobileAvatar from '@mobile-core/components/MobileAvatar.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import CommentsSheet from '../../discussion/CommentsSheet/index.vue'
import DiscussionActions from '../../discussion/DiscussionActions/index.vue'
import FishFacts from '../../trips/FishFacts/index.vue'
import FishingPhotos from '../../media/FishingPhotos/index.vue'
import FishingPlaceLink from '../../location/FishingPlaceLink/index.vue'
import ContentDeleteAction from '../../content/ContentDeleteAction/index.vue'
import { useAuthStore } from '@/stores/auth'
import type { Post } from '@/utils/shared/models'
import { createId, relativeTime } from '@/utils/shared/rules'
import { postCaption } from '@/utils/content/composition'
import { isPublished, postReviewLabel } from '@/utils/content/moderation'
const props = defineProps<{ post: Post; busy?: boolean; full?: boolean; mediaPending?: boolean }>()
const emit = defineEmits<{ react: [kind: 'like' | 'bookmark']; open: []; deleted: [id: string] }>()
const auth = useAuthStore(), card = ref<unknown>(), deletion = ref<InstanceType<typeof ContentDeleteAction>>()
// Mount on first use, then let the sheet finish dismissal and restore focus.
const commentsOpen = ref<boolean>()
const commentCount = ref<number>()
const reviewLabel = computed(() => props.full ? '' : postReviewLabel(props.post))
watch(() => [props.post.id, props.post.comment_count, auth.context], () => { commentCount.value = undefined })
// #ifdef APP-ANDROID && VUE3-VAPOR
import { inject } from 'vue'
import { feedCommentsKey } from '@/utils/events/feed-comments'
const openHosted = inject(feedCommentsKey, undefined)
// #endif
function showComments() {
  if (!longPress.allowClick()) return
  // #ifdef APP-ANDROID && VUE3-VAPOR
  if (openHosted) {
    openHosted({ post: props.post, onCount: count => { commentCount.value = count } })
    return
  }
  // #endif
  commentsOpen.value = true
}
const authorMetaId = `post-author-meta-${createId()}`
const authorTime = computed(() => relativeTime(props.post.created_at))
const authorMeta = computed(() => [authorTime.value, props.post.author.city].filter(Boolean).join(' · '))
const kindLabel = computed(() => props.post.kind === 'catch' ? '渔获' : '心得')
const previewHasText = computed(() => Boolean(props.post.title.trim() || props.post.body.trim()))
const showDetailLink = computed(() => !props.full && !previewHasText.value)
const inlineMethod = computed(() => {
  const p = props.post
  return !props.full && p.kind === 'catch' && p.method && p.location_label && !p.species &&
    !p.bait && !p.additives && p.count == null && p.weight_kg == null && p.length_cm == null
})
const longPress = useLongPressAction(() => deletion.value?.open(), () => Boolean(auth.userId) && props.post.author.id === auth.userId && !props.busy, card)
watch(() => [props.post.id, auth.context], () => { commentsOpen.value = undefined; longPress.reset() }, { flush: 'sync' })
onHide(longPress.reset)
function person() {
  if (!longPress.allowClick()) return
  uni.navigateTo({ url: `/pages/people/Detail?id=${props.post.author.id}` })
}
function open() { if (longPress.allowClick()) emit('open') }
function react(kind: 'like' | 'bookmark') { if (longPress.allowClick()) emit('react', kind) }
</script>
<template>
  <view ref="card" class="panel post-card" :class="{ 'mobile-list-card': !full }"
    @touchstart="longPress.begin" @touchmove="longPress.track"
    @longpress="longPress.hold" @touchend="longPress.release" @touchcancel="longPress.cancel">
    <MobileGlassCardLight />
    <view class="row post-card__header" :class="{ 'post-card__header--textless': showDetailLink }">
      <MobileAction class="post-card__byline"
        :class="{ 'post-card__byline--textless': showDetailLink }"
        :aria-label="`查看${post.author.nickname}的主页`"
        :aria-describedby="authorMeta ? authorMetaId : undefined"
        @click="person"
      >
        <view class="post-card__author">
          <MobileAvatar :size="36" :src="post.author.avatar?.url" :name="post.author.nickname" />
        </view>
        <view class="stack post-card__identity">
          <text class="name">{{ post.author.nickname }}</text>
          <!-- #ifdef APP && VUE3-VAPOR -->
          <text v-if="authorMeta" :id="authorMetaId" class="caption post-card__meta">{{ authorMeta }}</text>
          <!-- #endif -->
          <!-- #ifndef APP && VUE3-VAPOR -->
          <text v-if="authorMeta" :id="authorMetaId" class="caption post-card__meta">
            {{ authorTime }}<text v-if="post.author.city" class="post-card__city">{{ authorTime ? ' · ' : '' }}{{ post.author.city }}</text>
          </text>
          <!-- #endif -->
        </view>
      </MobileAction>
      <MobileAction v-if="showDetailLink" class="post-card__detail-link"
        :aria-label="`查看${kindLabel}详情：${postCaption(post)}`" @click="open">
        <text class="caption post-card__detail-label">{{ kindLabel }}详情</text>
        <MobileIcon name="chevron" :size="16" color="var(--lake)" />
      </MobileAction>
      <MobileAction v-else-if="!full" class="post-card__open" :aria-label="`查看${kindLabel}详情：${postCaption(post)}`" @click="open">
        <text class="post-card__kind">{{ kindLabel }}</text>
        <MobileIcon name="chevron" :size="14" color="var(--lake)" />
      </MobileAction>
      <MobileGlassBadge v-else class="badge" compact :label="kindLabel" />
    </view>
    <text v-if="full && post.title.trim()" class="heading post-card__headline post-card__headline--full post-card__section" role="heading" aria-level="2">{{ post.title }}</text>
    <text v-if="full && post.body.trim()" class="body post-card__section">{{ post.body }}</text>
    <MobileAction
      v-else-if="!full && previewHasText"
      class="post-content post-card__section"
      style="min-height: 48px; gap: 4px"
      :aria-label="`${post.body.trim() ? '阅读全文' : '阅读'}：${postCaption(post)}`"
      @click="open"
    >
      <text v-if="post.title.trim()" class="heading post-card__headline">{{ post.title }}</text>
      <text v-if="post.body.trim()" class="body post-card__summary" :class="{ 'post-card__summary--titled': !!post.title.trim() }" :max-lines="3">{{ post.body }}</text>
    </MobileAction>
    <FishingPhotos
      v-if="post.media.length"
      :pending="mediaPending"
      class="post-card__section"
      :media="post.media"
      :label="`${postCaption(post)}的附件`"
      :compact="post.media.length > 1"
    />
    <FishFacts
      v-if="post.kind === 'catch' && !inlineMethod"
      class="post-card__section post-card__facts"
      :class="{ 'post-card__facts--compact': !full }"
      :compact="!full"
      :species="post.species"
      :method="post.method"
      :bait="post.bait"
      :additives="post.additives"
      :weight="post.weight_kg"
      :count="post.count"
      :length="post.length_cm"
    />
    <MobileGlassBadge v-if="post.kind === 'experience' && post.topic" class="badge post-card__section" compact :label="optionLabel('experienceTopic', post.topic)" />
    <view v-if="post.location_label" class="post-card__section post-card__place">
      <text v-if="inlineMethod" class="post-card__method">钓法：{{ optionLabel('fishingMethod', post.method) }}</text>
      <view class="post-card__place-link">
        <FishingPlaceLink
          :label="post.location_label"
          :longitude="post.location_longitude"
          :latitude="post.location_latitude"
        />
      </view>
    </view>
    <view v-if="post.audience !== 'public' || reviewLabel" class="row row--wrap post-card__section">
      <MobileGlassBadge v-if="post.audience !== 'public'" class="badge" compact :label="optionLabel('audience', post.audience)" />
      <MobileGlassBadge v-if="reviewLabel" class="badge" compact warm :label="reviewLabel" />
    </view>
    <DiscussionActions v-if="isPublished(post.status)" class="post-card__section" :class="{ 'mobile-list-card__actions': !full }"
      :title="postCaption(post)" :likes="post.like_count" :comments="commentCount ?? post.comment_count"
      :liked="post.liked" :saved="post.saved" :busy="busy" @react="react" @comments="showComments" />
    <slot name="management" />
    <ContentDeleteAction ref="deletion" :id="post.id" type="post" :owner="post.author.id" :title="postCaption(post)" compact :show-button="false" :disabled="busy" @deleted="$emit('deleted',$event)" />
    <CommentsSheet v-if="commentsOpen !== undefined && isPublished(post.status)" v-model="commentsOpen"
      :target="'post:' + post.id" :private-post="post.audience === 'private'"
      :title="postCaption(post)" :likes="post.like_count" :author-id="post.author.id" @count="commentCount = $event" />
  </view>
</template>
<style scoped>
.post-card__place { display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; }
.post-card__place-link { flex: 1 1 132px; min-width: 0; }
.post-card__method {
  flex-shrink: 1;
  padding: 5px 9px;
  margin-right: 12px;
  background-color: var(--inset);
  border-radius: 8px;
  font-size: var(--fishing-label-size);
  color: var(--reed);
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.post-card__header {
  align-items: center;
}
/* #ifdef H5 */
.post-card__identity .name,
.post-card__headline.heading {
  text-wrap: balance;
  overflow-wrap: anywhere;
}
/* #endif */
.post-card__headline.heading {
  font-size: var(--fishing-title-size, 17px);
  line-height: 1.45;
  font-weight: 700;
}
.post-card__headline--full.heading { font-size: var(--mobile-header-title-size, 19px); }
.post-card__kind {
  margin-right: 3px;
  color: var(--lake);
  font-size: var(--fishing-label-size, 14px);
  font-weight: 600;
}
.post-card__header--textless { flex-wrap: wrap; }
.post-card__author {
  display: flex;
  align-self: flex-start;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 36px;
  min-height: var(--fishing-target, 44px);
  margin-right: 8px;
}
.post-card__identity {
  flex: 1;
  min-width: 0;
  align-self: center;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px;
  /* #endif */
}
.post-card__meta { overflow-wrap: anywhere; }
/* #ifndef APP && VUE3-VAPOR */
.post-card__city { display: inline-block; max-width: 100%; overflow-wrap: anywhere; }
/* #endif */
.post-card__detail-label { color: var(--lake); margin-right: 4px; white-space: nowrap; }
/* #ifdef APP && VUE3-VAPOR */
/* #ifndef APP-HARMONY */
.post-card__section { margin-top: var(--mobile-list-card-gap, 14px); }
/* #endif */
/* #ifdef APP-ANDROID || APP-HARMONY */
.post-card {
  position: relative;
  /* MobileGlassCardLight already draws the reflection. */
  background-image: none;
  background-color: var(--mobile-glass-card-paper, var(--paper));
}
/* #endif */
/* #ifdef APP-HARMONY */
.post-card__byline { margin-right: 10px; }
.post-card__kind { line-height: 1.45; }
/* Detail cards use the 10px content gap. Feed cards supply their own gap. */
.post-card__section { margin-top: var(--mobile-list-card-gap, 10px); }
/* #endif */
.post-card__header { flex-direction: row; }
.post-card__meta { margin-top: 4px; color: var(--reed); font-size: var(--mobile-type-caption, 12px); }
.post-card__summary--titled { margin-top: 4px; }
/* #endif */
.post-card__header > .badge {
  flex: none;
  white-space: nowrap;
}
.post-card > .badge {
  align-self: flex-start;
}
</style>
