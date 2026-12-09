<script setup lang="ts">
import MobileAction from '@mobile-core/components/MobileAction.vue'
defineOptions({ options: { styleIsolation: 'apply-shared' } })

import { computed, ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import { useLongPressAction } from '@mobile-core/long-press-action'
import MobileAvatar from '@mobile-core/components/MobileAvatar.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import DiscussionActions from './DiscussionActions.vue'
import FishFacts from './FishFacts.vue'
import FishingPhotos from './FishingPhotos.vue'
import FishingPlaceLink from './FishingPlaceLink.vue'
import ContentDeleteAction from './ContentDeleteAction.vue'
import { useAuthStore } from '@/stores/auth'
import type { Post } from '@/domain/models'
import { audienceLabels, createId, relativeTime } from '@/domain/rules'
import { postCaption } from '@/domain/composition'
const props = defineProps<{ post: Post; busy?: boolean; full?: boolean }>()
const emit = defineEmits<{ react: [kind: 'like' | 'bookmark']; open: []; deleted: [id: string] }>()
const auth = useAuthStore(), card = ref<unknown>(), deletion = ref<InstanceType<typeof ContentDeleteAction>>()
const authorMetaId = `post-author-meta-${createId()}`
const authorTime = computed(() => relativeTime(props.post.created_at))
const authorMeta = computed(() => [authorTime.value, props.post.author.city].filter(Boolean).join(' · '))
const kindLabel = computed(() => props.post.kind === 'catch' ? '渔获' : '心得')
const previewHasText = computed(() => Boolean(props.post.title.trim() || props.post.body.trim()))
const showDetailLink = computed(() => !props.full && !previewHasText.value)
const longPress = useLongPressAction(() => deletion.value?.open(), () => Boolean(auth.userId) && props.post.author.id === auth.userId && !props.busy, card)
watch(() => [props.post.id, auth.context], longPress.reset, { flush: 'sync' })
onHide(longPress.reset)
function person() {
  if (!longPress.allowClick()) return
  uni.navigateTo({ url: `/pages/people/detail?id=${props.post.author.id}` })
}
function open() { if (longPress.allowClick()) emit('open') }
function react(kind: 'like' | 'bookmark') { if (longPress.allowClick()) emit('react', kind) }
</script>
<template>
  <view ref="card" class="panel post-card" :class="{ 'mobile-list-card': !full }"
    @longpress="longPress.hold" @touchend="longPress.release" @touchcancel="longPress.release">
    <view class="row post-card__header" :class="{ 'post-card__header--textless': showDetailLink }">
      <MobileAction class="post-card__byline"
        :class="{ 'post-card__byline--textless': showDetailLink }"
        :aria-label="`查看${post.author.nickname}的主页`"
        :aria-describedby="authorMeta ? authorMetaId : undefined"
        @click="person"
      >
        <view class="post-card__author">
          <MobileAvatar :src="post.author.avatar?.url" :name="post.author.nickname" />
        </view>
        <view class="stack post-card__identity">
          <text class="name">{{ post.author.nickname }}</text>
          <text v-if="authorMeta" :id="authorMetaId" class="caption post-card__meta">
            <!-- #ifdef APP && VUE3-VAPOR -->
            {{ authorMeta }}
            <!-- #endif -->
            <!-- #ifndef APP && VUE3-VAPOR -->
            {{ authorTime }}<text v-if="post.author.city" class="post-card__city">{{ authorTime ? ' · ' : '' }}{{ post.author.city }}</text>
            <!-- #endif -->
          </text>
        </view>
      </MobileAction>
      <MobileAction v-if="showDetailLink" class="post-card__detail-link"
        :aria-label="`查看${kindLabel}详情：${postCaption(post)}`" @click="open">
        <text class="caption post-card__detail-label">{{ kindLabel }}详情</text>
        <MobileIcon name="chevron" :size="16" color="var(--lake)" />
      </MobileAction>
      <text v-else class="badge">{{ kindLabel }}</text>
    </view>
    <text v-if="full && post.title.trim()" class="heading post-card__section">{{ post.title }}</text>
    <text v-if="full && post.body.trim()" class="body post-card__section">{{ post.body }}</text>
    <MobileAction
      v-else-if="!full && previewHasText"
      class="post-content post-card__section"
      style="min-height: 48px; gap: 4px"
      :aria-label="`${post.body.trim() ? '阅读全文' : '阅读'}：${postCaption(post)}`"
      @click="open"
    >
      <text v-if="post.title.trim()" class="heading">{{ post.title }}</text>
      <text v-if="post.body.trim()" class="body post-card__summary" :class="{ 'post-card__summary--titled': !!post.title.trim() }" :max-lines="3">{{ post.body }}</text>
    </MobileAction>
    <FishingPhotos
      v-if="post.media.length"
      class="post-card__section"
      :media="post.media"
      :label="`${postCaption(post)}的附件`"
      compact
    />
    <FishFacts
      v-if="post.kind === 'catch'"
      class="post-card__section"
      :compact="!full"
      :species="post.species"
      :method="post.method"
      :bait="post.bait"
      :additives="post.additives"
      :weight="post.weight_kg"
      :count="post.count"
      :length="post.length_cm"
    />
    <text v-if="post.kind === 'experience' && post.topic" class="badge post-card__section">{{ post.topic }}</text>
    <view v-if="post.location_label" class="post-card__section">
      <FishingPlaceLink
        :label="post.location_label"
        :longitude="post.location_longitude"
        :latitude="post.location_latitude"
      />
    </view>
    <view v-if="post.audience !== 'public' || post.status === 'hidden'" class="row row--wrap post-card__section">
      <text v-if="post.audience !== 'public'" class="badge">{{
        audienceLabels[post.audience]
      }}</text>
      <text v-if="post.status === 'hidden'" class="badge badge--warm">暂不可见</text>
    </view>
    <DiscussionActions class="post-card__section" :class="{ 'mobile-list-card__actions': !full }"
      :title="postCaption(post)" :likes="post.like_count" :comments="post.comment_count"
      :liked="post.liked" :saved="post.saved" :busy="busy" @react="react" @comments="open" />
    <slot name="management" />
    <ContentDeleteAction ref="deletion" :id="post.id" type="post" :owner="post.author.id" :title="postCaption(post)" compact :show-button="false" :disabled="busy" @deleted="$emit('deleted',$event)" />
  </view>
</template>
<style scoped>
.post-card__header {
  align-items: center;
}
.post-card__header--textless { flex-wrap: wrap; }
.post-card__author {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: var(--fishing-target, 48px);
  min-height: var(--fishing-target, 48px);
  margin-right: var(--fishing-gap, 12px);
}
.post-card__identity {
  flex: 1;
  min-width: 0;
  align-self: center;
  gap: 4px;
}
.post-card__meta { overflow-wrap: anywhere; }
/* #ifndef APP && VUE3-VAPOR */
.post-card__city { display: inline-block; max-width: 100%; overflow-wrap: anywhere; }
/* #endif */
.post-card__detail-label { color: var(--lake); margin-right: 4px; white-space: nowrap; }
/* #ifdef APP && VUE3-VAPOR */
.post-card__section { margin-top: var(--mobile-list-card-gap, 14px); }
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
<style>
/* Pro's virtual-host button needs the flat layout rule on the actual action. */
.post-card__byline {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  justify-content: flex-start;
  flex: 1;
  width: auto;
  min-width: 0;
  min-height: var(--fishing-target, 48px);
  padding: 0;
  border-radius: var(--fishing-control-radius, 12px);
  text-align: left;
  white-space: normal;
}
.post-card__byline--textless {
  flex-basis: 128px;
  /* #ifndef APP && VUE3-VAPOR */
  flex-basis: 8rem;
  /* #endif */
}
.post-card__detail-link {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex: none;
  min-width: 48px;
  min-height: var(--fishing-target, 48px);
  margin-left: auto;
  padding: 0;
}
</style>
