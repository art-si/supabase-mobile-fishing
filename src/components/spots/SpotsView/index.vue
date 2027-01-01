<script setup lang="ts">
import { waterFilters } from '@/api/content/dictionaries'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'SpotsView' })
defineEmits<{ keyboard: [height: number] }>()
const props = withDefaults(defineProps<{ panelVisible?: boolean; prepared?: boolean }>(), { panelVisible: true })
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import { distanceMeters } from '@mobile-core/coordinates'
import SpotCard from '../SpotCard/index.vue'
import CommentsSheet from '../../discussion/CommentsSheet/index.vue'
import { useSpotCommunity } from '@/composables/content/useSpotCommunity'
import { leadCommunityKey, spotCommunityKey } from '@/api/map/spot-community'
import { useResource } from '@/composables/requests/useResource'
import { useMutation } from '@/composables/requests/useMutation'
import { useAuthStore } from '@/stores/auth'
import { read } from '@/api/content/repository'
import type { Page, Spot } from '@/utils/shared/models'
import type { MapPlace } from '@/utils/map/map'
import { entryLocationStatus, entryPosition, restoreNearbyLocation, retryEntryLocation, suspendEntryLocation } from '@/stores/entry/entry-location'
import { fishingDistanceOrigin, fishingMapPoint } from '@/utils/map/place-distance'
// #ifdef H5
import { describeSpotLocation } from '@/utils/platform/map/spot-location'
// #endif
import { cityOption } from '@/utils/map/regions/cities'
import { onContentDeleted } from '@/utils/events/content-deletion'
import { classifyVisibleSpots, loadPublicSpotLeads, loadSpotLeadPlace } from '@/api/content/discovery'
import type { LeadSource, SpotLabels, SpotLead } from '../../../../supabase/functions/_shared/discovery-contract'
import { evidenceSpotLabels, mentionsFishingRestriction, verifiedSpotLabels } from '../../../../supabase/functions/_shared/spot-labels'
const auth = useAuthStore()
// A prepared panel can lay out the normal guest view before its first visit.
// Expose the current location to the query watchers only on activation.
const activated = ref(!props.prepared || props.panelVisible)
const currentCity = ref('')
const locationCity = ref('')
const listCity = ref('')
const origin = computed(() => {
  if (!activated.value) return null
  const point = entryPosition.value
  if (!point) return null
  const coords = fishingDistanceOrigin(point)
  return coords ? { longitude: coords[0], latitude: coords[1], crs: point.crs } : null
})
const canSearch = computed(() => Boolean(origin.value))
const outsideCoverage = computed(() => {
  const point = entryPosition.value
  return Boolean(point && !fishingMapPoint(point.longitude, point.latitude))
})
const locating = ref(false)
const locationUnsupported = computed(() => ['insecure', 'unsupported'].includes(entryLocationStatus.value))
// This checks an existing grant without prompting. App may not yet be
// foreground during setup on Harmony, so restore at activation instead.
onMounted(() => { if (props.panelVisible) void restoreNearbyLocation() })
function searchByName() {
  if (!props.panelVisible) return
  if (!origin.value) suspendEntryLocation()
  uni.navigateTo({ url: '/pages/map/Search' })
}
const locationTitle = computed(() => {
  if (outsideCoverage.value) return '当前位置超出检索范围'
  if (entryPosition.value) return '定位精度不足'
  if (entryLocationStatus.value === 'service-off') return '系统定位服务已关闭'
  if (entryLocationStatus.value === 'not-enabled') return '附近定位暂未开放'
  if (entryLocationStatus.value === 'devtools-unavailable') return '请在手机上使用定位'
  if (entryLocationStatus.value === 'timeout') return '定位超时'
  if (entryLocationStatus.value === 'unavailable') return '暂时无法定位'
  if (locationUnsupported.value) return '当前页面无法定位'
  return entryLocationStatus.value === 'denied' ? '未授权位置' : '查看附近钓位'
})
const locationDescription = computed(() => {
  if (outsideCoverage.value) return '可按地名查看其他地区的水域。'
  if (entryLocationStatus.value === 'service-off') return '请在手机设置中开启定位服务，返回后会自动检查。也可以按地名搜索。'
  if (entryLocationStatus.value === 'not-enabled' || entryLocationStatus.value === 'devtools-unavailable')
    return '可以先按地名搜索水域。'
  if (entryLocationStatus.value === 'unsupported') return '当前环境不支持定位，可以按地名搜索水域。'
  if (entryPosition.value || ['timeout', 'unavailable'].includes(entryLocationStatus.value))
    return '请到开阔处重试，也可以按地名搜索。'
  // #ifdef H5
  if (entryLocationStatus.value === 'insecure') return '请使用 HTTPS 链接打开，或按地名搜索。'
  // #endif
  if (entryLocationStatus.value === 'denied') {
    // #ifdef H5
    return '可按地名搜索，或在浏览器的网站设置中允许使用位置。'
    // #endif
    return '请在权限设置中允许钓友集使用位置，也可以按地名搜索。'
  }
  return '按地名搜索无需开启定位。'
})
const locationAction = computed(() => {
  if (entryLocationStatus.value === 'service-off') {
    // #ifdef APP-HARMONY && VUE3-VAPOR
    return '开启定位服务'
    // #endif
    return '重新检查'
  }
  if (entryLocationStatus.value === 'not-enabled' || entryLocationStatus.value === 'devtools-unavailable') return '重新检查'
  if (entryLocationStatus.value === 'denied') {
    // #ifdef H5
    return '重新检查'
    // #endif
    return '位置权限设置'
  }
  if (entryPosition.value || ['timeout', 'unavailable'].includes(entryLocationStatus.value)) return '重新定位'
  return '使用当前位置'
})
async function relocate() {
  if (!props.panelVisible || locating.value) return
  locating.value = true
  try { await retryEntryLocation() } finally { locating.value = false }
}
let locationVersion = 0, labelsVersion = 0, leadsVersion = 0, placesVersion = 0
onScopeDispose(() => {
  locationVersion++
  labelsVersion++
  leadsVersion++
  placesVersion++
})
function rememberCity() {
  if (!activated.value) return
  currentCity.value = cityOption(String(uni.getStorageSync('dyj.feed.city') || ''))?.name || ''
}
rememberCity()
async function refresh() {
  if (!activated.value) return
  rememberCity()
  more.error.value = ''
  if (searchPending.value) return
  await Promise.all([refreshLeads(), refreshCommunity(), load()])
}
const query = ref(''),
  submitted = ref(''),
  type = ref('')
const searchPending = ref(false)
const hasFilters = computed(() => Boolean(submitted.value.trim() || type.value))
function spotPage(cursor: string | null) {
  const point = origin.value
  const filters = { query: submitted.value, type: type.value, cursor }
  if (!point) return Promise.resolve({ items: [], next: null } as Page<Spot>)
  const approximate = auth.signedIn ? point : {
    ...point,
    longitude: Math.round(point.longitude / .02) * .02,
    latitude: Math.round(point.latitude / .02) * .02
  }
  return read<Page<Spot>>('spots', {
    ...filters, origin: approximate
  })
}
watch(
  () => auth.context,
  () => {
    listCity.value = ''
    query.value = ''
    submitted.value = ''
    searchPending.value = false
  },
  { flush: 'sync' }
)
const { data, loading, error, load, invalidate } = useResource(() => spotPage(null), {
  items: [], next: null
})
const more = useMutation()
let active = true
onHide(() => { active = false })
onShow(() => { active = true })
onContentDeleted(value => {
  if (value.type !== 'spot') return
  const reload = loading.value
  invalidate()
  data.value = { ...data.value, items: data.value.items.filter(spot => spot.id !== value.id) }
  if (reload && active) void load()
})
const searchScope = computed(() => JSON.stringify([auth.context, query.value.trim(), submitted.value, type.value, origin.value]))
watch(searchScope, () => { more.error.value = '' }, { flush: 'sync' })
async function loadMore() {
  const previous = data.value, scope = searchScope.value
  if (searchPending.value || !previous.next || loading.value || error.value) return
  await more.run(async () => {
    try {
      const page = await spotPage(previous.next)
      if (data.value !== previous || searchScope.value !== scope || loading.value) return
      const ids = new Set(previous.items.map(spot => spot.id))
      data.value = { items: [...previous.items, ...page.items.filter(spot => !ids.has(spot.id))], next: page.next }
    } catch (cause) {
      if (data.value === previous && searchScope.value === scope) throw cause
    }
  })
}
function reachBottom() {
  if (activated.value && !more.error.value) void loadMore()
}
watch(origin, (point, previous) => {
  if (point?.longitude === previous?.longitude && point?.latitude === previous?.latitude) return
  if (previous !== undefined) reloadForFilters()
  locationCity.value = ''
  const version = ++locationVersion
  if (!point) return
  // #ifdef H5
  void describeSpotLocation({ ...point, name: '当前位置', created_at: Date.now() }).then(({ city }) => {
    if (version === locationVersion) locationCity.value = cityOption(city)?.name || ''
  }, () => {})
  // #endif
}, { immediate: true })
const aiLabels = shallowRef<Record<string, SpotLabels>>({})
const catalogLeads = shallowRef<SpotLead[]>([])
const catalogLoading = ref(false)
function recommendable(spot: Spot) {
  return spot.audience === 'public' && (!spot.status || spot.status === 'published') &&
    spot.fishing_status !== 'prohibited' && spot.precision !== 'hidden' &&
    !mentionsFishingRestriction(spot.description || '')
}
watch([() => data.value.items, () => auth.context], ([items]) => {
  if (!activated.value) return
  if (!submitted.value && !type.value) {
    const cities = new Set(items.filter(spot => spot.audience === 'public')
      .map(spot => cityOption(spot.city || '')?.name).filter(Boolean))
    listCity.value = cities.size === 1 ? [...cities][0] || '' : ''
  }
  const version = ++labelsVersion
  if (!auth.signedIn) {
    aiLabels.value = {}
    return
  }
  void classifyVisibleSpots(items.filter(spot => recommendable(spot) && spot.description))
    .then(labels => {
      if (version === labelsVersion) aiLabels.value = labels
    })
})
const recommendCity = computed(() =>
  origin.value ? cityOption(submitted.value)?.name || locationCity.value || currentCity.value || listCity.value : ''
)
async function refreshLeads(reset = false) {
  const city = recommendCity.value
  const version = ++leadsVersion
  if (reset) catalogLeads.value = []
  catalogLoading.value = Boolean(city)
  if (!catalogLoading.value) return
  const leads = await loadPublicSpotLeads(city)
  if (version !== leadsVersion) return
  catalogLeads.value = leads ?? catalogLeads.value
  catalogLoading.value = false
}
watch([recommendCity, () => auth.context], () => void refreshLeads(true), { immediate: true })
const normalizedName = (value: string) => value.replace(/[\s·（）()]/g, '')
const leadKey = (lead: SpotLead) => lead.source.url + '#' + lead.name
const cityLeads = computed(() => !recommendCity.value ? [] :
  catalogLeads.value.filter(lead => lead.city === recommendCity.value))
const leadPlaces = shallowRef(new Map<string, MapPlace | null>())
watch(cityLeads, (leads) => {
  const version = ++placesVersion
  const keys = new Set(leads.map(leadKey))
  const existing = new Map([...leadPlaces.value].filter(([key]) => keys.has(key)))
  leadPlaces.value = existing
  const queue = leads.filter(lead => !existing.has(leadKey(lead)))
  async function locateNext() {
    while (queue.length && version === placesVersion) {
      const lead = queue.shift()!
      const place = await loadSpotLeadPlace(lead)
      if (version === placesVersion) leadPlaces.value = new Map(leadPlaces.value).set(leadKey(lead), place || null)
    }
  }
  for (let i = 0, parallel = Math.min(3, queue.length); i < parallel; i++) void locateNext()
}, { immediate: true })
const readingSpots = computed(() => searchPending.value || loading.value || catalogLoading.value ||
  cityLeads.value.some(lead => !leadPlaces.value.has(leadKey(lead))))

const candidateCards = computed(() => {
  const point = origin.value
  if (!canSearch.value || searchPending.value) return []
  const from = point ? [point.longitude, point.latitude] as const : undefined
  const coarse = entryPosition.value?.coarse
  const rows: {
    spot: InstanceType<typeof SpotCard>['$props']['spot']
    labels?: SpotLabels
    score: number
    lead?: LeadSource
    relatedSources?: LeadSource[]
    leadEvidence?: string
    leadVerifiedAt?: string
    catchFrame?: SpotLead['catchFrame']
    locationScope?: SpotLead['locationScope']
    place?: MapPlace
    sourceAddress?: string
    target: string
  }[] = []
  for (const record of data.value.items) {
    const point = fishingMapPoint(record.longitude, record.latitude)
    const distance = from && point ? distanceMeters(from, point) : undefined
    if (from && distance === undefined) continue
    const spot = {
      ...record,
      distance_m: distance,
      distance_approximate: coarse || record.distance_approximate ||
        (record.precision === 'area' && record.author.id !== auth.userId)
    }
    if (!recommendable(spot)) {
      rows.push({ spot, score: 0, target: spotCommunityKey(spot.id) })
      continue
    }
    const description = spot.description || ''
    const labels = { ...evidenceSpotLabels(description), ...verifiedSpotLabels(description, aiLabels.value[spot.id]) }
    const nearby = recommendCity.value && cityOption(spot.city || '')?.name === recommendCity.value
    rows.push({ spot, labels, score: 1 + (nearby ? 4 : 0) + Object.keys(labels).length, target: spotCommunityKey(spot.id) })
  }
  if (!from) return rows
  for (const lead of cityLeads.value) {
    if ((type.value && lead.waterType !== type.value) ||
        (query.value && ![lead.name, lead.displayName, lead.poiQuery, lead.city, lead.district, lead.sourceAddress]
          .some(value => value?.includes(query.value.trim())))) continue
    const name = normalizedName(lead.displayName || lead.name)
    const key = leadKey(lead)
    const place = leadPlaces.value.get(key)
    if (!place) continue
    const point = fishingMapPoint(place.longitude, place.latitude)
    if (!point) continue
    const distance = distanceMeters(from, point)
    if (distance === undefined) continue
    const duplicate = rows.find(row => cityOption(row.spot.city)?.name === lead.city &&
        (row.place?.id === place.id || normalizedName(row.spot.name) === name ||
          (name.length >= 5 && normalizedName(row.spot.name).includes(name))))
    if (duplicate) {
      if (duplicate.lead) duplicate.relatedSources = [
        ...duplicate.relatedSources || [], lead.source, ...lead.relatedSources || []
      ]
      continue
    }
    rows.push({
      spot: {
        id: key, city: lead.city, name: lead.displayName || lead.name,
        water_type: lead.waterType, observed_on: lead.sourceDate,
        distance_m: distance, distance_approximate: true
      },
      labels: lead.labels, lead: lead.source, target: leadCommunityKey(lead),
      relatedSources: lead.relatedSources, leadEvidence: lead.evidence, leadVerifiedAt: lead.verifiedAt,
      catchFrame: lead.catchFrame, locationScope: lead.locationScope,
      place,
      sourceAddress: lead.sourceAddress,
      score: 6 + Object.keys(lead.labels).length
    })
  }
  return rows
})
const {
  summaries, busy: communityBusy, commentsOpen, commentTarget, applySummary,
  react, openComments, refresh: refreshCommunity
} = useSpotCommunity(computed(() => candidateCards.value.map(card => card.target)))
const cards = computed(() => {
  const rows = candidateCards.value.flatMap(card => {
    const community = summaries.value[card.target]
    if (community?.status === 'unavailable') return []
    const fishing_status = community?.status === 'prohibited' ? 'prohibited' as const
      : community?.status === 'open' ? 'allowed' as const : card.spot.fishing_status
    return [{ ...card, community, spot: { ...card.spot, fishing_status } }]
  })
  const likes = (row: typeof rows[number]) => row.spot.fishing_status === 'prohibited' ? 0
    : row.community?.rank_likes ?? row.community?.likes ?? 0
  const distance = (row: typeof rows[number]) => row.spot.distance_m ?? Number.MAX_VALUE
  rows.sort((left, right) => likes(right) - likes(left) ||
    distance(left) - distance(right) || right.score - left.score)
  return rows.map((row, index) => ({ ...row, rank: index < 3 && likes(row) ? index + 1 : undefined }))
})
const listRevision = ref(0)
// #ifdef APP-HARMONY && VUE3-VAPOR
// Remount the Harmony list when existing positions change. An unchanged prefix
// keeps native cards mounted during pagination and summary-only updates.
watch(() => cards.value.map(card => card.spot.id), (next, previous) => {
  if (next.some((id, index) => index < previous.length && id !== previous[index]))
    listRevision.value++
})
// #endif
watch([() => cards.value.length, () => data.value.next, loading, more.busy], ([count, next]) => {
  if (!count && next && !more.error.value) void loadMore()
})
// Keep the existing list for a same-scope refresh only. A different phrase,
// water type or location must never expose the previous locations on failure.
function reloadForFilters() {
  data.value = { items: [], next: null }
  if (!searchPending.value) void load()
}
watch(type, reloadForFilters, { immediate: activated.value })
watch(
  () => query.value.trim(),
  () => {
    searchPending.value = true
    invalidate()
  },
  { flush: 'sync' }
)
function search(value: string) {
  submitted.value = value
  searchPending.value = false
  reloadForFilters()
}
function clearFilters() {
  query.value = ''
  type.value = ''
}
// Vapor re-creates the search field after a tab switch. Its debounce timer
// may have been disposed before the last edit was submitted.
watch(() => props.panelVisible, visible => {
  if (!visible) return
  if (!activated.value) {
    activated.value = true
    rememberCity()
  }
  void restoreNearbyLocation()
  if (searchPending.value) search(query.value.trim())
})
defineExpose({ refresh, reachBottom, rememberCity })
</script>
<template>
  <view v-if="props.panelVisible || props.prepared" class="stack fishing-spots">
    <MobileSearch
      v-if="canSearch"
      :key="auth.context"
      v-model="query"
      :native-trigger="!props.panelVisible"
      name="spot-search"
      fit-keyboard
      :clear-focus-active="props.panelVisible && canSearch"
      @keyboard="$emit('keyboard', $event)"
      liquid
      label="按水域、城市或鱼种搜索钓位"
      placeholder="水域、城市或鱼种"
      action-label=""
      live
      dismiss-on-submit
      @search="search"
    />
    <MobileAction v-else class="spots-search-link" block glass-material="clear" @click="searchByName">
      <MobileIcon name="search" :size="18" color="var(--reed)" />
      <text class="spots-search-label">按地名搜索</text>
    </MobileAction>
    <MobileLoadingStatus v-if="!canSearch && entryLocationStatus === 'checking'" class="mobile-stack-item--tight" block label="正在获取当前位置…" />
    <FishingEmptyState
      v-else-if="!canSearch"
      class="mobile-stack-item--tight"
      icon="location"
      :title="locationTitle"
      :description="locationDescription"
      :show-actions="!locationUnsupported"
    >
      <MobileAction v-if="!locationUnsupported" class="secondary" glass-material="clear" :disabled="locating" @click="relocate">
        <MobileIcon name="locate" :size="18" color="var(--lake)" />
        <text class="spots-locate-label" :class="{ 'spots-locate-label--busy': locating }">{{ locationAction }}</text>
      </MobileAction>
    </FishingEmptyState>
    <template v-else>
      <MobileSegmented
        v-model="type"
        class="mobile-stack-item spots-filters"
        label="水域类型"
        surface="hybrid"
        keyboard-activation="automatic"
        content-width
        :options="waterFilters"
      />
      <MobileLoadError v-if="error && !searchPending" class="mobile-stack-item spots-results" title="钓位暂未加载" :message="error" @retry="refresh" />
      <MobileLoadingStatus v-if="readingSpots && !cards.length && query.trim()" class="mobile-stack-item spots-results" block label="正在搜索钓位…" />
      <MobileSkeleton v-else-if="readingSpots && !cards.length" class="mobile-stack-item spots-results" label="正在读取钓位…" />
      <view v-else-if="cards.length > 0" :key="listRevision" class="stack mobile-stack-item spots-results">
        <view v-for="(card, index) in cards" :key="card.spot.id" :class="{ 'mobile-stack-item': index > 0 }">
          <SpotCard :spot="card.spot"
            :labels="card.labels" :lead="card.lead" :place="card.place" :source-address="card.sourceAddress"
            :related-sources="card.relatedSources" :lead-evidence="card.leadEvidence" :lead-verified-at="card.leadVerifiedAt"
            :catch-frame="card.catchFrame" :location-scope="card.locationScope"
            :interactive="Boolean(card.lead) || ('audience' in card.spot && card.spot.audience === 'public' && card.spot.status === 'published')"
            :community="card.community" :rank="card.rank" :busy="communityBusy.has(card.target)"
            @react="kind => react(card.target, kind)" @comments="openComments(card.target, card.spot.name)" />
        </view>
      </view>
      <MobileListFooter
        v-if="!searchPending"
        class="mobile-stack-item"
        :loading="more.busy.value || (readingSpots && !!cards.length && !more.error.value)"
        :error="more.error.value"
        :can-load-more="!!data.next && !loading && !error"
        :finished="!readingSpots && !data.next && !error"
        :count="cards.length"
        loading-label="正在加载更多钓位…"
        error-title="更多钓位暂未加载"
        @more="loadMore"
      />
      <CommentsSheet v-model="commentsOpen" :target="commentTarget.id" :title="commentTarget.title"
        :likes="summaries[commentTarget.id]?.likes" @summary="applySummary" />
      <FishingEmptyState
        class="mobile-stack-item spots-results"
        v-if="!readingSpots && !more.busy.value && !error && !cards.length && !data.next"
        icon="location"
        :title="hasFilters ? '没有匹配的钓位' : '附近暂无钓位'"
        :description="hasFilters ? '换个关键词或水域类型试试。' : '可以按地名查找其他水域。'"
        show-actions
      >
        <MobileAction v-if="hasFilters" class="secondary" @click="clearFilters">清除筛选</MobileAction>
        <MobileAction v-else class="secondary" @click="searchByName">按地名搜索</MobileAction>
      </FishingEmptyState>
    </template>
  </view>
</template>
<style scoped>
/* #ifdef APP && VUE3-VAPOR */
.spots-locate-label {
  margin-left: 8px;
  color: var(--lake);
  font-size: var(--mobile-type-action, 14px);
  line-height: 1.45;
  font-weight: 600;
  flex-shrink: 1;
}
.spots-locate-label--busy { color: var(--reed); }
/* #ifdef APP-HARMONY */
/* The segmented buttons contribute 2px to each 8px outer gap. */
.spots-filters, .spots-results { margin-top: 6px; }
/* #endif */
/* #endif */
.fishing-spots { gap: var(--fishing-gap-small); }
.spots-search-link.mobile-action {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  min-height: var(--fishing-target, 48px);
  padding: 0 14px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: var(--mobile-pill-radius, 24px);
}
.spots-search-label {
  margin-left: 8px;
  color: var(--reed);
  font-size: var(--fishing-input-size, 16px);
}
.spots-filters {
  --mobile-segmented-background: transparent;
  --mobile-segmented-selection: var(--lake-soft);
  padding: 0;
}
/* #ifndef APP && VUE3-VAPOR */
.spots-filters :deep(.mobile-action.mobile-segmented__option) {
  flex: 1 1 auto;
  min-width: 48px;
  min-height: var(--fishing-target, 48px);
  box-shadow: none;
  border-radius: var(--fishing-control-radius, 14px);
}
/* #endif */
</style>
