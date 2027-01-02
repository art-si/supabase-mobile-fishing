<script setup lang="ts">
import MobileGlassBadge from '@mobile-core/components/MobileGlassBadge.vue'
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { optionLabel } from '@/api/content/dictionaries'

import { computed, ref, watch } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileAvatar from '@mobile-core/components/MobileAvatar.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import FishFacts from '@/components/trips/FishFacts/index.vue'
import FishingPlaceLink from '@/components/location/FishingPlaceLink/index.vue'
import FishingPhotos from '@/components/media/FishingPhotos/index.vue'
import ContentReviewStatus from '@/components/content/ContentReviewStatus/index.vue'
import ContentOwnerActions from '@/components/content/ContentOwnerActions/index.vue'
import ContentDetailTools from '@/components/content/ContentDetailTools/index.vue'
import SpotStatusStamp from '@/components/spots/SpotStatusStamp/index.vue'
import SpotReactionBar from '@/components/spots/SpotReactionBar/index.vue'
import SpotSourceActions from '@/components/spots/SpotSourceActions/index.vue'
import CommentsSheet from '@/components/discussion/CommentsSheet/index.vue'
import SpotDeleteAction from '@/components/spots/SpotDeleteAction/index.vue'
import ContentReportAction from '@/components/content/ContentReportAction/index.vue'
// #ifdef MP-WEIXIN
import StaticMapPreview from '@/components/location/StaticMapPreview/index.vue'
// #endif
import { read, write } from '@/api/content/repository'
import { useResource } from '@/composables/requests/useResource'
import { useListRefresh } from '@/composables/lists/useListRefresh'
import { useMutation } from '@/composables/requests/useMutation'
import { useLoginAction } from '@/composables/useLoginAction'
import { useSpotCommunity } from '@/composables/content/useSpotCommunity'
import { useAuthStore } from '@/stores/auth'
import { spotCommunityKey } from '@/api/map/spot-community'
import { onContentDeleted } from '@/utils/events/content-deletion'
import { returnToHomeTab } from '@/utils/navigation/primary-navigation'
import { canNavigate, validCoordinates, validDate } from '@/utils/shared/rules'
import { describeSpotLocation } from '@/utils/platform/map/spot-location'
import type { Spot } from '@/utils/shared/models'
import { splitSpotShareText } from '../../../supabase/functions/_shared/discovery-contract'
const id = ref(''),
  auth = useAuthStore(),
  mutation = useMutation()
const { data, error, loading, load, invalidate } = useResource(
  () => id.value ? read<Spot>('spot', { id: id.value }) : Promise.resolve(null),
  null as Spot | null
)
onContentDeleted(value => {
  if (value.type === 'spot' && value.id === id.value) { invalidate(); data.value = null }
})
useListRefresh(load, () => !!id.value && !mutation.busy.value && !commentsOpen.value)
const share = computed(() => splitSpotShareText(data.value?.description || ''))
// A trailing newline adds a blank line on Vapor. Keep the original note for editing.
const accessInstructions = computed(() => data.value?.access_note?.trim() || '')
const discussionTarget = computed(() => data.value && data.value.audience === 'public' &&
  data.value.status === 'published' ? spotCommunityKey(data.value.id) : '')
const { summaries, busy: communityBusy, commentsOpen, commentTarget, applySummary,
  react: reactToCommunity, openComments } = useSpotCommunity(
  computed(() => discussionTarget.value ? [discussionTarget.value] : [])
)
const community = computed(() => summaries.value[discussionTarget.value])
const prohibited = computed(() => community.value?.status === 'prohibited' ||
  (!community.value?.status && data.value?.fishing_status === 'prohibited'))
const resolvedAddress = ref('')
let addressVersion = 0
const placeLabel = computed(() => {
  const spot = data.value
  if (!spot) return ''
  if (spot.precision !== 'exact') return spot.city ? `${spot.city}附近` : '大致水域'
  return spot.location_label?.trim() || resolvedAddress.value || `${spot.city} · ${spot.name}`
})
watch(
  () => [
    data.value?.id,
    data.value?.location_label,
    data.value?.precision,
    data.value?.longitude,
    data.value?.latitude,
    auth.context
  ],
  async () => {
    const version = ++addressVersion,
      spot = data.value
    resolvedAddress.value = ''
    if (!spot || spot.location_label || !canNavigate(spot)) return
    try {
      const place = await describeSpotLocation({
        longitude: spot.longitude!,
        latitude: spot.latitude!,
        name: '已选位置',
        crs: 'GCJ-02',
        created_at: Date.now()
      })
      if (version === addressVersion) resolvedAddress.value = place.label
    } catch {
      /* Older records can still navigate using their shared exact point. */
    }
  }
)
onLoad((options) => {
  id.value = options?.id?.trim() || ''
  if (id.value) void load()
})
onShow(() => {
  if (id.value && !loading.value) void load()
})
type Bookmark = { id: string; enabled: boolean }
const loginAction = useLoginAction<Bookmark>((intent) => applyBookmark(intent, true))
async function bookmark() {
  if (!data.value || mutation.busy.value) return
  const intent = { id: id.value, enabled: auth.signedIn ? !data.value.saved : true }
  if (!loginAction.requireLogin(intent)) return
  await applyBookmark(intent)
}
async function applyBookmark(intent: Bookmark, resumed = false) {
  if (id.value !== intent.id) return
  await mutation.run(async () => {
    const scope = auth.context
    invalidate()
    try {
      await write('spot_bookmark', intent)
    } finally {
      if (auth.context === scope) await load()
    }
    if (resumed && auth.context === scope) showMobileNotice({ title: '已收藏', icon: 'none' })
  })
}
</script>
<template>
  <FishingShell title="钓位详情" back>
    <view class="fishing-content stack">
      <FishingEmptyState v-if="!id" icon="location" title="钓位链接不完整" show-actions>
        <MobileAction class="secondary" @click="returnToHomeTab('spots')">返回找钓位</MobileAction>
      </FishingEmptyState>
      <MobileLoadError v-else-if="error && !data" title="钓位暂未加载" :message="error" @retry="load" />
      <MobileSkeleton v-else-if="loading && !data" label="正在读取这个钓位…" />
      <FishingEmptyState v-else-if="!data" icon="location" title="暂时无法查看这个钓位" show-actions>
        <MobileAction class="secondary" @click="returnToHomeTab('spots')">返回找钓位</MobileAction>
      </FishingEmptyState>
      <template v-else-if="data"
        ><MobileLoadError v-if="error" inline title="钓位信息未更新" :message="error" @retry="load" />
        <ContentReviewStatus
          v-if="data.status === 'hidden'"
          :id="data.id"
          type="spot"
          :status="data.status"
          :owner="data.author.id"
        />
        <view class="panel stack spot-summary">
          <view class="stack stack--tight spot-summary__facts" :class="{ 'spot-summary__facts--prohibited': prohibited }">
            <text class="heading spot-summary__title" role="heading" aria-level="2">{{ data.name }}</text>
            <view class="row row--wrap spot-summary__meta mobile-stack-item--tight">
              <MobileGlassBadge v-if="data.water_type" class="badge spot-summary__badge" compact :label="optionLabel('waterType', data.water_type)" />
              <text v-if="data.fee_note && data.fee_note !== '未核实'" class="spot-summary__fee">{{ optionLabel('spotFee', data.fee_note) }}</text>
              <text v-if="data.city && data.precision !== 'area'" class="caption spot-summary__city">{{ data.city }}</text>
              <text v-if="community?.status === 'open'" class="caption">钓友反馈可钓</text>
              <text v-else-if="!community?.status && data.fishing_status === 'allowed'" class="caption">记录标为{{ optionLabel('fishingStatus', 'allowed') }}</text>
            </view>
            <MobileGlassBadge v-if="community?.status === 'unavailable'" class="badge mobile-stack-item--tight" compact warm label="钓友反馈点位已失效" />
            <SpotStatusStamp v-if="prohibited" class="spot-summary__stamp" prohibited />
          </view>
          <view v-if="data.precision !== 'hidden'" class="spot-summary__place mobile-stack-item">
            <FishingPlaceLink
              :label="placeLabel"
              :longitude="data.longitude"
              :latitude="data.latitude"
              :approximate="data.precision !== 'exact'"
              :navigation="canNavigate(data)"
            />
          </view>
          <FishFacts v-if="data.species" class="mobile-stack-item spot-summary__fish" :species="data.species" compact />
          <text v-if="share.description" class="body mobile-stack-item">{{ share.description }}</text>
          <SpotSourceActions class="mobile-stack-item" :sources="share.sources" />
          <FishingPhotos class="mobile-stack-item" v-if="data.media?.length" :media="data.media" label="钓位现场照片" full />
          <view v-if="accessInstructions" class="stack stack--tight spot-summary__access mobile-stack-item">
            <text class="name">到达说明</text>
            <text class="body mobile-stack-item--tight spot-summary__instructions">{{ accessInstructions }}</text>
          </view>
          <MobileAction
            class="spot-summary__author mobile-stack-item"
            :aria-label="`查看${data.author.nickname}的主页`"
            @click="uni.navigateTo({ url: `/pages/people/Detail?id=${data.author.id}` })"
          >
            <MobileAvatar :src="data.author.avatar?.url" :name="data.author.nickname" :size="36" />
            <view class="spot-summary__author-copy">
              <text class="name spot-summary__author-name">{{ data.author.nickname }}</text>
              <text v-if="data.observed_on && validDate(data.observed_on)" class="caption spot-summary__author-meta">记录于 {{ data.observed_on }}</text>
              <text v-if="data.audience !== 'public'" class="caption spot-summary__author-meta">{{ optionLabel('audience', data.audience) }}</text>
            </view>
            <MobileIcon name="chevron" :size="16" color="var(--reed)" aria-hidden="true" />
          </MobileAction>
        </view>
        <!-- #ifdef MP-WEIXIN -->
        <view
          v-if="data.precision !== 'hidden' && validCoordinates(data.longitude, data.latitude)"
          class="panel"
        >
          <StaticMapPreview :target="{ spotId: data.id }" :area="data.precision === 'area'" :prohibited="prohibited && data.precision === 'exact'" />
        </view>
        <!-- #endif -->
        <ContentDetailTools class="spot-tools">
          <SpotReactionBar v-if="discussionTarget" :community="community" :title="data.name" :saved="data.saved"
            :busy="communityBusy.has(discussionTarget) || mutation.busy.value"
            @react="kind => kind === 'bookmark' && !community ? bookmark() : reactToCommunity(discussionTarget, kind)"
            @comments="openComments(discussionTarget, data.name)" />
          <view v-else class="spot-tools__primary">
            <MobileAction
              class="text-action spot-tool-action"
              :disabled="mutation.busy.value"
              :aria-pressed="data.saved"
              @click="bookmark"
              ><MobileIcon name="flag" :size="18" color="var(--lake)" /><text class="spot-tool-label">{{
                data.saved ? '已收藏' : '收藏'
              }}</text></MobileAction
            >
          </view>
          <ContentOwnerActions
            class="spot-tools__owner"
            :id="data.id"
            type="spot"
            :owner="data.author.id"
            :audience="data.audience"
            :revision="data.review_revision"
            compact
            @changed="load"
          />
          <SpotDeleteAction class="spot-tools__delete" :id="data.id" :owner="data.author.id" compact />
        </ContentDetailTools>
        <ContentReportAction class="spot-summary__report" :id="data.id" type="spot" :owner="data.author.id" />
        <CommentsSheet v-model="commentsOpen" :target="commentTarget.id" :title="commentTarget.title"
          :likes="summaries[commentTarget.id]?.likes" :comments="summaries[commentTarget.id]?.comments" @summary="applySummary" /> </template
      ><text v-if="mutation.error.value && !error" class="error" role="alert">{{
        mutation.error.value
      }}</text>
    </view></FishingShell
  >
</template>
<style scoped>
.spot-summary {
  /* #ifndef APP && VUE3-VAPOR */
  gap: 14px;
  /* #endif */
}
.spot-summary__title {
  font-size: var(--fishing-value-size, 22px);
  line-height: 1.32;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.spot-summary__meta {
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px 12px;
  /* #endif */
}
.spot-summary__fee {
  color: var(--ink);
  font-size: var(--fishing-name-size, 14px);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.spot-summary__badge {
  flex: none;
  white-space: nowrap;
}
.spot-summary__city {
  min-width: 0;
  /* #ifndef APP && VUE3-VAPOR */
  max-width: 100%;
  /* #endif */
  /* #ifdef APP && VUE3-VAPOR */
  flex-shrink: 1;
  /* #endif */
  overflow-wrap: anywhere;
}
.spot-summary__facts {
  position: relative;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px;
  /* #endif */
}
.spot-summary__facts--prohibited {
  /* #ifndef APP && VUE3-VAPOR */
  min-height: clamp(52px, 3.8rem, 76px);
  padding-right: calc(clamp(52px, 3.8rem, 76px) + 12px);
  /* #endif */
  /* #ifdef APP && VUE3-VAPOR */
  min-height: 61px;
  padding-right: 73px;
  /* #endif */
}
.spot-summary__stamp {
  position: absolute;
  right: 0;
  top: 0;
}
/* #ifndef APP && VUE3-VAPOR */
.spot-tools__primary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 6rem), 1fr));
  gap: 8px;
}
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.spot-tools__primary {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
}
.spot-tool-action.mobile-action { flex: 1 1 96px; min-width: 0; }
.spot-tool-label { margin-left: 8px; color: var(--lake); font-size: var(--mobile-type-label, 13px); }
/* #endif */
.spot-summary__place {
  padding: 2px 12px;
  border-radius: var(--fishing-control-radius, 14px);
  background: var(--lake-soft);
}
.spot-summary__access {
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px;
  /* #endif */
}
.spot-summary__author.mobile-action {
  border-top: 1px solid var(--line);
  padding-top: 12px;
  /* #ifdef APP && VUE3-VAPOR */
  /* Vapor adds both insets to the avatar or the taller author stack. */
  min-height: 36px;
  /* #endif */
}
.spot-summary__author-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 2px;
  /* #endif */
  min-width: 0;
  overflow-wrap: anywhere;
}
.spot-summary__author-name {
  font-size: var(--fishing-label-size, 13px);
  line-height: 1.5;
}
/* #ifdef APP && VUE3-VAPOR */
.spot-summary { --mobile-stack-gap: 14px; }
.spot-summary__meta { flex-direction: row; }
.spot-summary__badge, .spot-summary__fee, .spot-summary__city { margin-right: 12px; }
.spot-summary__author-copy { margin-left: 10px; margin-right: 10px; }
.spot-summary__instructions { margin-top: 4px; }
.spot-summary__author-meta { margin-top: 2px; }
.spot-tools__owner { margin-top: 8px; }
.spot-summary__report { margin-top: 12px; }
/* #ifdef APP-ANDROID */
.spot-tools__delete { margin-top: 8px; }
/* #endif */
/* #ifdef APP-HARMONY */
.spot-summary__fish { padding-top: 0; padding-bottom: 0; }
.spot-summary__fee { line-height: 1.45; }
.spot-tools__delete { margin-top: 16px; }
/* #endif */
/* #endif */
</style>
