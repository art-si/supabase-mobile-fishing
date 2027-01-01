<script setup lang="ts">
import MobileGlassCardLight from '@mobile-core/components/MobileGlassCardLight.vue'
import { optionLabel, spotTags } from '@/api/content/dictionaries'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileGlassBadge from '@mobile-core/components/MobileGlassBadge.vue'
import { useControlGlass } from '@mobile-core/display-settings'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'SpotCard' })
import { computed, ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import { useLongPressAction } from '@mobile-core/long-press-action'
import { useAuthStore } from '@/stores/auth'
import { useAppearanceStore } from '@/stores/appearance'
import ContentDeleteAction from '../../content/ContentDeleteAction/index.vue'
import type { Spot } from '@/utils/shared/models'
import type { MapPlace } from '@/utils/map/map'
import { spotDistanceLabel } from '@/utils/map/place-distance'
import { validDate } from '@/utils/shared/rules'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileMediaGallery from '@mobile-core/components/MobileMediaGallery.vue'
import { config } from '@/config/index'
import FishingPlaceLink from '../../location/FishingPlaceLink/index.vue'
import FishMark from '../../layout/FishMark/index.vue'
import SpotStatusStamp from '../SpotStatusStamp/index.vue'
import SpotReactionBar from '../SpotReactionBar/index.vue'
import SpotSourceActions from '../SpotSourceActions/index.vue'
import type { SpotCommunitySummary, SpotReaction } from '@/api/map/spot-community'
import { governmentNoticeUrl, leadSourceName, mediaSource, parseShareSource, shareSources,
  type LeadSource, type SpotLead, type SpotLabels } from '../../../../supabase/functions/_shared/discovery-contract'
type CardSpot = Pick<Spot, 'id' | 'city' | 'name' | 'water_type' | 'observed_on'> &
  Partial<Pick<Spot, 'author' | 'description' | 'status' | 'distance_m' | 'distance_approximate' | 'fishing_status' | 'species' | 'fee_note'>>
const props = defineProps<{
  spot: CardSpot
  labels?: SpotLabels
  lead?: LeadSource
  relatedSources?: LeadSource[]
  leadEvidence?: string
  leadVerifiedAt?: string
  catchFrame?: SpotLead['catchFrame']
  locationScope?: SpotLead['locationScope']
  place?: MapPlace
  sourceAddress?: string
  community?: SpotCommunitySummary
  interactive?: boolean
  canUnsave?: boolean
  unsaving?: boolean
  unsaveError?: string
  rank?: number
  busy?: boolean
}>()
const emit = defineEmits<{ react: [kind: SpotReaction]; comments: []; unsave: [] }>()
const auth = useAuthStore(), card = ref<unknown>(), deletion = ref<InstanceType<typeof ContentDeleteAction>>()
const longPress = useLongPressAction(() => deletion.value?.open(), () => !props.lead && Boolean(auth.userId) && props.spot.author?.id === auth.userId && !props.busy, card)
watch(() => [props.spot.id, auth.context], longPress.reset, { flush: 'sync' })
function open() {
  if (!longPress.allowClick()) return
  if (props.lead) { sourcesOpen.value = true; return }
  uni.navigateTo({ url: `/pages/spot/Detail?id=${props.spot.id}` })
}
function react(kind: SpotReaction) { if (longPress.allowClick()) emit('react', kind) }
function comments() { if (longPress.allowClick()) emit('comments') }
function unsave() { if (!props.busy && longPress.allowClick()) emit('unsave') }
const glass = useControlGlass()
const theme = useAppearanceStore()
// Harmony's native labels and bitmap mark cannot inherit the H5 grayscale filter.
const mutedSpot = computed(() => {
  // #ifdef APP-HARMONY && VUE3-VAPOR
  return props.spot.fishing_status === 'prohibited'
  // #endif
  // #ifndef APP-HARMONY && VUE3-VAPOR
  return false
  // #endif
})
const medals = ['🥇', '🥈', '🥉'] as const
const medal = computed(() => props.rank ? medals[props.rank - 1] : undefined)
const recommended = computed(() => Boolean(medal.value) && (props.community?.rank_likes ?? props.community?.likes ?? 0) >= 3)
const tags = computed(() => spotTags.value.filter(tag => props.labels?.[tag.key]))
const sharedPlatforms = computed(() => props.lead ? [] :
  [...new Set(shareSources(props.spot.description || '').map(leadSourceName))])
const distance = computed(() => spotDistanceLabel(props.spot.distance_m))
const statusLabel = computed(() => {
  if (props.spot.fishing_status === 'prohibited')
    return props.community?.status === 'prohibited' ? '钓友标记禁钓' : '记录标为' + optionLabel('fishingStatus', 'prohibited')
  if (props.community?.status === 'open') return '钓友反馈可钓'
  if (props.spot.fishing_status === 'allowed') return '记录标为' + optionLabel('fishingStatus', 'allowed')
  return '开放待核实'
})
const placeHint = computed(() => {
  const place = props.place
  if (!place) return ''
  const source = place.source === 'share' ? '作者分享定位' : '高德地点'
  return `${source} ${place.name} · 经度 ${Number(place.longitude.toFixed(6))} · 纬度 ${Number(place.latitude.toFixed(6))}`
})
const sourcesOpen = ref(false)
const frame = computed(() => {
  const item = props.catchFrame
  if (!item || item.sourceUrl !== props.lead?.url || !/^[a-f0-9]{64}\.jpg$/.test(item.key) ||
      !Number.isInteger(item.seconds) || item.seconds < 0 || item.seconds > 86400) return
  const stamp = [Math.floor(item.seconds / 60), item.seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
  return { stamp, label: '视频鱼获，' + item.description, media: [{ id: item.key,
    url: config.supabaseUrl + '/storage/v1/object/public/fishing-catch-frames/' + item.key }] }
})
function readableSource(source?: LeadSource) {
  if (!source) return null
  return source.platform === 'public' && governmentNoticeUrl(source.url)
    ? source : parseShareSource(source.url) || mediaSource(source.url)
}
const primarySource = computed(() => readableSource(props.lead))
const sources = computed(() => {
  if (!props.lead) return []
  const links = new Map<string, LeadSource>()
  for (const source of [props.lead, ...props.relatedSources || []]) {
    const verified = readableSource(source)
    if (verified) links.set(verified.url.replace(/\/$/, ''), verified)
  }
  return [...links.values()]
})
const canOpen = computed(() => !props.lead || sources.value.length > 0)
// A source check concerns the published material, not whether fishing is permitted today.
const sourceCheckDate = computed(() => {
  const stamp = props.leadVerifiedAt
  if (!primarySource.value || !stamp) return ''
  const date = stamp.slice(0, 10)
  const validStamp = stamp === date || (stamp[10] === 'T' && Number.isFinite(Date.parse(stamp)))
  return validStamp && validDate(date) ? date : ''
})
onHide(() => { sourcesOpen.value = false; longPress.reset() })
</script>
<template>
  <view
    ref="card" @touchstart="longPress.begin" @touchmove="longPress.track"
    @longpress="longPress.hold" @touchend="longPress.release" @touchcancel="longPress.cancel"
    :class="[
      'panel stack spot-card mobile-list-card',
      { 'spot-card--prohibited': spot.fishing_status === 'prohibited' }
    ]"
  >
    <MobileGlassCardLight />
    <!-- #ifdef APP && VUE3-VAPOR -->
    <view v-if="spot.fishing_status === 'prohibited'" class="spot-card__veil" aria-hidden="true" />
    <!-- #endif -->
    <view class="stack spot-card__body" :class="{ 'spot-card__body--prohibited': spot.fishing_status === 'prohibited' }">
      <view class="spot-card__summary" :class="{ 'spot-card__summary--open': canOpen }">
        <MobileAction v-if="canOpen" block class="spot-card__open"
          :aria-label="`查看钓位：${spot.name}`" @click="open" />
        <view class="row spot-card__headline">
          <text class="heading spot-card__title" :class="{ 'spot-card__title--prohibited': spot.fishing_status === 'prohibited', 'spot-card__title--linked': canOpen }" :aria-hidden="canOpen || undefined">{{ spot.name }}</text>
          <MobileIcon v-if="canOpen" name="chevron" :size="16" color="var(--reed)" aria-hidden="true" />
        </view>
        <view v-if="medal || spot.water_type || distance" class="row row--between spot-card__header spot-card__muted-content"
          :class="{ 'spot-card__faded': mutedSpot }">
          <view v-if="medal || spot.water_type" class="spot-card__tags">
            <view class="spot-card__type">
              <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
              <image v-if="medal" class="spot-card__medal" role="img" aria-role="img"
                :aria-label="`第${rank}名`" mode="aspectFit" :src="`/static/medals/${rank}.png`" />
              <!-- #endif -->
              <!-- #ifndef APP-HARMONY && VUE3-VAPOR -->
              <text v-if="medal" class="spot-card__medal" role="img" aria-role="img"
                :aria-label="`第${rank}名`">{{ medal }}</text>
              <!-- #endif -->
              <MobileGlassBadge v-if="spot.water_type" class="badge" compact
                :paint="mutedSpot ? theme.palette.inset : undefined" :ink="mutedSpot ? theme.palette.ink : undefined"
                :label="optionLabel('waterType', spot.water_type)" />
            </view>
            <MobileGlassBadge v-if="recommended && glass" class="spot-card__recommended" flow label="推荐"
              paint="#ffb900" ink="#171717" dot-color="#78350f" />
            <MobileGlassBadge v-else-if="recommended" class="badge spot-card__recommended" compact warm label="推荐" />
          </view>
          <view v-if="distance" class="spot-card__distance">
            <MobileIcon name="locate" :size="14" color="var(--lake)" aria-hidden="true" />
            <text class="spot-card__distance-label">{{ distance }}</text>
          </view>
        </view>
        <view class="row row--between spot-card__status">
          <view class="spot-card__facts">
            <view v-if="spot.species || (spot.fee_note && spot.fee_note !== '未核实')" class="spot-card__footer">
              <view class="fish-facts spot-card__catch" :class="{ 'spot-card__faded': mutedSpot }">
                <view v-if="spot.species" class="spot-card__species">
                  <FishMark :size="19" :tone="mutedSpot ? 'muted' : 'brand'" />
                  <text class="fish-facts__main spot-card__fact">{{ optionLabel('fishSpecies', spot.species) }}</text>
                </view>
                <text v-if="spot.fee_note && spot.fee_note !== '未核实'" class="spot-card__fee">{{ optionLabel('spotFee', spot.fee_note) }}</text>
              </view>
            </view>
            <text class="caption spot-card__availability" :class="{ 'spot-card__availability--spaced': spot.species || (spot.fee_note && spot.fee_note !== '未核实') }">{{ statusLabel }}</text>
          </view>
          <SpotStatusStamp v-if="spot.fishing_status === 'prohibited'" class="spot-card__stamp" prohibited />
        </view>
      </view>
      <view v-if="tags.length || sharedPlatforms.length" class="spot-card__details-tags spot-card__muted-content spot-card__spaced">
        <MobileGlassBadge v-for="tag in tags" :key="tag.key" class="badge spot-card__recommendation-tag spot-card__tag" compact :label="tag.name" />
        <MobileGlassBadge v-for="platform in sharedPlatforms" :key="platform" class="badge spot-card__tag" compact :label="platform" />
      </view>
      <MobileGlassBadge v-if="spot.status === 'hidden'" class="badge spot-card__muted-content spot-card__spaced" compact warm label="暂不可见" />
      <FishingPlaceLink v-if="primarySource && (place || sourceAddress)"
        class="spot-card__muted-content spot-card__spaced"
        :label="sourceAddress || place?.address || place?.name || ''"
        :longitude="place?.longitude" :latitude="place?.latitude"
        :approximate="!place" :hint="placeHint || '按公开资料中的地址搜索。'"
      />
      <text v-if="primarySource" class="caption muted spot-card__provenance spot-card__spaced">来源：{{ leadSourceName(primarySource) }}<text v-if="sourceCheckDate" class="spot-card__source-date"> · 原文核验 {{ sourceCheckDate }}</text></text>
      <MobileMediaGallery v-if="primarySource && frame" class="spot-card__media" :media="frame.media" :label="frame.label" compact />
    </view>
    <text v-if="unsaveError" class="error spot-card__unsave-error" role="alert">未能取消收藏。{{ unsaveError }}</text>
    <SpotReactionBar v-if="interactive" class="spot-card__actions mobile-list-card__actions" :community="community"
      :title="spot.name" :busy="busy" @react="react" @comments="comments" />
    <view v-else-if="canUnsave && !lead" class="spot-card__saved-actions mobile-list-card__actions"
      data-longpress-ignore="true" @longpress.stop>
      <MobileAction class="spot-card__unsave" :aria-label="`取消收藏：${spot.name}`"
        :disabled="busy" :aria-busy="unsaving" @click="unsave">
        <MobileIcon name="flag" :size="18" color="var(--lake)" />
        <text class="caption spot-card__unsave-label">{{ unsaving ? '正在取消…' : '取消收藏' }}</text>
      </MobileAction>
    </view>
    <ContentDeleteAction v-if="!lead && auth.userId && spot.author?.id === auth.userId"
      ref="deletion" :id="spot.id" type="spot" :owner="auth.userId" :title="spot.name"
      compact :show-button="false" :disabled="busy" />
  </view>
  <MobileBottomSheet content-insets v-if="lead && sources.length" v-model="sourcesOpen" :title="spot.name"
    close-label="关闭钓位详情" root-portal>
    <view class="stack stack--tight spot-source-details">
      <text v-if="primarySource && leadEvidence" class="body">{{ leadEvidence }}</text>
      <text v-if="primarySource && locationScope && place" class="caption muted">{{ locationScope === 'entrance' ? '导航入口' : '岸段参考点' }} · {{ place.name }} · 经度 {{ place.longitude }}，纬度 {{ place.latitude }}（{{ place.source === 'share' ? '作者分享定位' : '高德地点' }}）</text>
      <template v-if="primarySource && frame">
        <MobileMediaGallery :media="frame.media" :label="frame.label" compact />
        <text class="caption muted">原视频 {{ frame.stamp }} · {{ catchFrame?.description }}</text>
      </template>
      <text v-if="primarySource && spot.observed_on && validDate(spot.observed_on)" class="caption muted">来源日期 · {{ spot.observed_on }}</text>
      <text v-if="sourceCheckDate" class="caption muted">原文核验 · {{ sourceCheckDate }}，出行前请确认开放情况</text>
      <SpotSourceActions v-if="sourcesOpen" :sources="sources" />
    </view>
  </MobileBottomSheet>
</template>
<style scoped>
.spot-source-details {
  padding: var(--fishing-card-padding, 12px);
}
/* #ifdef H5 */
.spot-source-details { padding-inline: var(--sheet-left, var(--fishing-card-padding, 12px)) var(--sheet-right, var(--fishing-card-padding, 12px)); }
/* #endif */
.spot-card {
  position: relative;
  /* #ifdef APP-ANDROID || APP-HARMONY */
  background-image: none;
  background-color: var(--mobile-glass-card-paper, var(--paper));
  /* #endif */
}
/* The summary shares one 48px target without inserting an empty row.
   Keep metadata outside the button so badges and distance remain readable. */
.spot-card__summary {
  position: relative;
  display: flex;
  flex-direction: column;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px;
  /* #endif */
  min-width: 0;
}
.spot-card__summary--open { min-height: 48px; justify-content: center; }
.spot-card__headline {
  display: flex;
  flex-direction: row;
  align-items: center;
}
.spot-card__title {
  flex: 1;
  min-width: 0;
  text-align: left;
  font-size: var(--fishing-title-size, 18px);
  line-height: 1.35;
  font-weight: 650;
}
.spot-card__body {
  position: relative;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px;
  /* #endif */
  min-width: 0;
}
.spot-card__stamp {
  margin-inline-start: auto;
  margin-right: 8px;
  pointer-events: none;
}
.spot-card__header {
  --spot-tag-height: max(1.375rem, calc(var(--fishing-small-size) * 1.4 + 8px));
  align-items: flex-start;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px 6px;
  /* #endif */
}
.spot-card__tags {
  display: flex;
  /* #ifndef APP && VUE3-VAPOR */
  flex: 1 1 min-content;
  /* #endif */
  /* #ifdef APP && VUE3-VAPOR */
  flex: 1;
  /* #endif */
  align-items: center;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 6px;
  /* #endif */
  /* #ifndef APP && VUE3-VAPOR */
  min-width: min-content;
  /* #endif */
  /* #ifdef APP && VUE3-VAPOR */
  min-width: 0;
  /* #endif */
}
.spot-card__details-tags {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 6px;
  /* #endif */
}
.spot-card__type {
  display: inline-flex;
  flex: none;
  align-items: center;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 6px;
  /* #endif */
  /* #ifndef APP && VUE3-VAPOR */
  min-width: max-content;
  /* #endif */
}
.spot-card__tags .badge {
  white-space: nowrap;
  padding-left: 6px;
  padding-right: 6px;
}
/* #ifdef APP-HARMONY && VUE3-VAPOR */
.spot-card__medal {
  flex-shrink: 0;
  width: var(--fishing-medal-width, 27.47px);
  height: var(--fishing-medal-height, 20px);
}
/* #endif */
/* #ifndef APP-HARMONY && VUE3-VAPOR */
.spot-card__medal {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-height: var(--spot-tag-height);
  font-size: var(--mobile-type-value, 22px);
  line-height: 1;
  font-family: "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif;
}
/* #endif */
.spot-card__recommendation-tag {
  background: var(--inset);
  color: var(--ink);
  font-weight: 650;
}
.spot-card__actions {
  position: relative;
  z-index: 1;
}
.spot-card__saved-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  border-top: 1px solid var(--line);
}
.spot-card__unsave-error { padding-top: 8px; overflow-wrap: anywhere; }
.spot-card__unsave-label { color: var(--lake); margin-left: 6px; }
.spot-card__facts {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 6px;
  /* #endif */
}
.spot-card__availability { min-width: 0; color: var(--reed); }
.spot-card__provenance { overflow-wrap: anywhere; }
.spot-card__distance {
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  min-height: var(--spot-tag-height);
  min-width: 0;
  margin-inline-start: auto;
}
.spot-card__distance-label {
  margin-left: 5px;
  color: var(--lake);
  font-size: var(--fishing-label-size, 14px);
  font-weight: 600;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.spot-card__species {
  display: flex;
  flex-direction: row;
  align-items: center;
  min-width: 0;
}
.spot-card__fact {
  flex-shrink: 1;
  min-width: 0;
  margin-left: 6px;
  font-size: var(--fishing-name-size, 14px);
  overflow-wrap: anywhere;
}
.spot-card__fee { color: var(--reed); font-size: var(--fishing-label-size, 14px); }
.spot-card__catch {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px 12px;
  /* #endif */
  padding: 0;
  border: 0;
  overflow-wrap: anywhere;
}
/* #ifndef APP && VUE3-VAPOR */
.spot-card--prohibited {
  background: transparent;
}
.spot-card--prohibited::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--ink);
  filter: grayscale(1);
  opacity: 0.038;
  pointer-events: none;
}
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
/* The paper layer paints over the host. Keep the H5 veil above it and below the text. */
.spot-card__veil {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  border-radius: var(--fishing-card-radius);
  background-color: var(--ink);
  opacity: 0.038;
  pointer-events: none;
}
.spot-card__spaced,
.spot-card__media { margin-top: 4px; }
.spot-card__availability--spaced { margin-top: 6px; }
.spot-card__header, .spot-card__status, .spot-card__tags, .spot-card__type { flex-direction: row; }
.spot-card__medal, .spot-card__species { margin-right: 6px; }
/* #ifdef APP-HARMONY */
.spot-card__title--linked { margin-right: 10px; }
.spot-card__faded { opacity: 0.72; }
/* The H5 fish-facts line height is inherited by both text nodes. */
.spot-card__fact, .spot-card__fee { line-height: 1.55; }
.spot-card__species { margin-right: 12px; }
/* #endif */
.spot-card__recommended { margin-left: 6px; }
.spot-card__details-tags { margin-left: -6px; margin-top: -2px; }
.spot-card__tag { margin-left: 6px; margin-top: 6px; }
.spot-card__catch { border-left-width: 0; }
.spot-card__header, .spot-card__status { margin-top: 8px; }
.spot-card__actions, .spot-card__saved-actions { margin-top: 8px; }
/* #endif */
.spot-card__body--prohibited {
  --reed: var(--ink);
  --lake: var(--ink);
  z-index: 1;
  color: var(--ink);
}
/* #ifndef APP && VUE3-VAPOR */
.spot-card--prohibited .spot-card__actions {
  filter: grayscale(1);
}
/* #endif */
.spot-card__title--prohibited {
  font-weight: 550;
}
</style>
<style>
/* The virtual-host action needs this selector without a scoped parent. */
.spot-card__open {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 1;
  margin: 0;
  padding: 0;
  height: 100%;
  min-height: 48px;
  background-color: transparent;
}
.spot-card__unsave {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  align-self: flex-end;
  min-width: 48px;
  min-height: var(--fishing-target, 48px);
  margin: 0;
  padding: 0 8px;
  border-radius: var(--fishing-control-radius, 12px);
}
</style>
