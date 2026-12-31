<script setup lang="ts">
import MobileGlassBadge from '@mobile-core/components/MobileGlassBadge.vue'
import { searchScopes } from '@/api/content/dictionaries'
import { computed, ref, watch } from 'vue'
// #ifdef H5
import { nextTick } from 'vue'
// #endif
import { onHide, onLoad, onReachBottom, onShow, onUnload } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import StaticMapPreview from '@/components/location/StaticMapPreview/index.vue'
import MapZones from '@/components/location/MapZones/index.vue'
import MapWeather from '@/components/location/MapWeather/index.vue'
import { circleBounds } from '@/utils/map/zones/zones'
import FishingCityPicker from '@/components/location/FishingCityPicker/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import { useAuthStore } from '@/stores/auth'
import { appForeground } from '@/stores/entry/app-activity'
import { usePageActivity } from '@mobile-core/page-activity'
import { useListRefresh } from '@/composables/lists/useListRefresh'
import { searchMapPlaces, searchMapWaterPlaces } from '@/api/map/amap'
import { resolveNearbyWater, type NearbyWater } from '@/api/map/nearby-water'
import { errorText } from '@/utils/shared/rules'
import { formatMapCoordinates, placeSelection, waterSelection, type MapPlace, type SelectedPlace } from '@/utils/map/map'
import { returnMapSelection } from '@/utils/platform/map/map-navigation'
const auth = useAuthStore(),
  pick = ref(false),
  waterPick = ref(false),
  requestId = ref(''),
  query = ref(''),
  city = ref(''),
  allResults = ref(false),
  scope = ref<'water' | 'all'>('water')
const waterContext = computed(() => !pick.value || waterPick.value)
const items = ref<MapPlace[]>([]),
  selected = ref<MapPlace | null>(null),
  page = ref(1)
const error = ref(''),
  retryMore = ref(false),
  loading = ref(false),
  searched = ref(false),
  hasMore = ref(false)
onReachBottom(() => {
  if (allResults.value && !selected.value && !error.value && hasMore.value) void search(true)
})
useListRefresh(async () => {
  if (!query.value.trim() || selected.value || !auth.signedIn) return
  version++; loading.value = false
  await search()
})
const suggestions = computed(() =>
  selected.value
    ? []
    : (allResults.value ? items.value : items.value.slice(0, 3)).map((p) => ({ id: p.id, label: p.name, description: p.address }))
)
const weatherVisible = ref(true)
const zonesActive = ref(false)
const waterTarget = ref<SelectedPlace>()
const waterSource = ref<NearbyWater['source']>()
const waterLoading = ref(false)
const waterHint = ref('')
const selectionHint = ref('')
const previewTarget = computed(() => waterTarget.value ?? (waterPick.value ? null : selected.value))
let waterVersion = 0
usePageActivity(
  appForeground,
  () => {
    zonesActive.value = true
  },
  () => {
    zonesActive.value = false
  }
)
onShow(() => {
  weatherVisible.value = true
  if (query.value.trim() && !searched.value && !loading.value && auth.signedIn) void search()
  if (waterPick.value && selected.value && !waterTarget.value && !waterHint.value) void findNearbyWater()
})
onHide(() => {
  weatherVisible.value = false
  waterVersion++
  waterLoading.value = false
})
const zonePanel = ref<InstanceType<typeof MapZones>>()
const zoneBounds = computed(() =>
  previewTarget.value ? circleBounds({ ...previewTarget.value, radius_m: 5000 }) : null
)
let version = 0,
  disposed = false
onLoad((options) => {
  pick.value = options?.pick === '1'
  waterPick.value = pick.value && (options?.context === 'water' || options?.context === 'post')
  requestId.value = options?.requestId || ''
  scope.value = pick.value && !waterPick.value ? 'all' : 'water'
  query.value = typeof options?.query === 'string' ? options.query.slice(0, 80) : ''
})
onUnload(() => {
  disposed = true
  version++
  waterVersion++
})
function reset() {
  allResults.value = false
  selectionHint.value = ''
  version++
  items.value = []
  selected.value = null
  searched.value = false
  loading.value = false
  hasMore.value = false
  error.value = ''
  retryMore.value = false
  page.value = 1
}
// MobileSearch de-duplicates trimmed terms. Preserve results when the term is unchanged.
watch([() => query.value.trim(), city, scope], reset, { flush: 'sync' })
watch(selected, clearWater, { flush: 'sync' })
watch([city, scope], liveSearch)
watch(
  () => auth.context,
  () => {
    query.value = ''
    city.value = ''
    requestId.value = ''
    reset()
  },
  { flush: 'sync' }
)
async function search(more = false) {
  if (loading.value || (more && !hasMore.value)) return
  if (!query.value.trim()) {
    error.value = '先输入水域、地标或地点名称'
    return
  }
  if (!auth.requireLogin()) return
  const current = ++version,
    nextPage = more ? page.value + 1 : 1
  loading.value = true
  error.value = ''
  retryMore.value = false
  if (!more) {
    items.value = []
    selected.value = null
    hasMore.value = false
  }
  try {
    const result = await searchMapPlaces(query.value, city.value, nextPage, scope.value)
    if (disposed || current !== version) return
    const combined = more ? [...items.value, ...result.items] : result.items
    items.value = combined.filter(
      (place, index) => combined.findIndex((p) => p.id === place.id) === index
    )
    hasMore.value = result.hasMore
    page.value = nextPage
    searched.value = true
  } catch (e) {
    if (!disposed && current === version) {
      error.value = errorText(e)
      retryMore.value = more
    }
  } finally {
    if (!disposed && current === version) loading.value = false
  }
}
function liveSearch() {
  // Typing must never redirect a guest to login or interrupt the IME.
  if (!query.value.trim()) {
    reset()
    return
  }
  if (auth.signedIn) void search()
}
function toggleResults() {
  allResults.value = !allResults.value
  // When the first page fits in the preview, expanding it must still reveal new places.
  if (allResults.value && items.value.length <= 3 && hasMore.value && !retryMore.value) void search(true)
}
function choose(id: string) {
  selectionHint.value = ''
  selected.value = items.value.find((p) => p.id === id) || null
  if (waterPick.value) void findNearbyWater()
}
function backToResults() {
  if (!selected.value) return
  // Keep the input, city, scope and loaded pages; only abandon the current candidate.
  // #ifdef H5
  const index = items.value.findIndex(item => item.id === selected.value?.id)
  // #endif
  selected.value = null
  selectionHint.value = ''
  // #ifdef H5
  void nextTick(() => {
    const listId = document.querySelector('input[name="static-map-search"]')?.getAttribute('aria-controls')
    if (listId) document.getElementById(listId)?.querySelectorAll<HTMLElement>('[role="option"]')[index]?.focus()
  })
  // #endif
}
function clearWater() {
  waterVersion++
  waterTarget.value = undefined
  waterSource.value = undefined
  waterLoading.value = false
  waterHint.value = ''
}
async function findNearbyWater() {
  const place = selected.value
  if (!place || waterLoading.value) return
  const current = ++waterVersion
  waterLoading.value = true
  waterHint.value = ''
  try {
    const match = await resolveNearbyWater([place.longitude, place.latitude], 2000, searchMapWaterPlaces)
    if (current !== waterVersion) return
    if (match) {
      waterTarget.value = waterSelection(match.point, match.name, match.nameUnavailable)
      waterSource.value = match.source
      if (match.nameUnavailable) waterHint.value = '水域名称暂时无法读取，可重试。'
    } else {
      waterHint.value = '附近暂无已收录的水域，可换个地点搜索。'
    }
  } catch {
    if (current === waterVersion) waterHint.value = '水域数据暂时无法读取，可重试。'
  } finally {
    if (current === waterVersion) waterLoading.value = false
  }
}
function confirm() {
  const target = waterPick.value ? waterTarget.value : selected.value
  if (!target || !requestId.value || !auth.signedIn) return
  const place = placeSelection([target.longitude, target.latitude], target)
  if (waterPick.value) place.kind = 'water'
  returnMapSelection(requestId.value, place, message => { selectionHint.value = message })
}
</script>
<template>
  <FishingShell :title="waterContext ? '搜索水域' : '选择地点'" back>
    <view class="fishing-content stack">
      <FishingEmptyState v-if="!auth.signedIn" icon="location" show-actions
        :title="pick ? '选择记录地点' : '按地名查找水域'"
        :description="pick ? '登录后可搜索地点，并将选中的位置填回表单。' : '登录后可按城市搜索水域和附近地点。'">
        <MobileAction class="primary" @click="auth.requireLogin()">登录后搜索地点</MobileAction>
      </FishingEmptyState>
      <view v-else :key="auth.context" class="stack">
        <MobileSearch
          v-model="query"
          name="static-map-search"
          liquid
          label="搜索高德地点"
          :placeholder="scope === 'water' ? '搜索水域名称' : '搜索地点或地标'"
          :maxlength="80"
          action-label=""
          live
          fit-keyboard
          dismiss-on-submit
          compact-suggestions
          restore-selection
          :suggestions="suggestions"
          @search="liveSearch"
          @select="choose"
          @dismiss="reset"
        >
          <template #filters>
            <view class="map-search__filters">
              <FishingCityPicker class="map-search__city" v-model="city" field="map-city" label="选择搜索城市" placeholder="全国" compact clearable />
              <MobileSegmented v-if="waterContext" class="map-search__scope" v-model="scope" label="搜索范围" :options="searchScopes" />
            </view>
          </template>
        </MobileSearch>
        <MobileAction v-if="!selected && (items.length > 3 || hasMore)" class="secondary mobile-stack-item"
          glass-material="clear" :aria-expanded="allResults" aria-controls="static-map-search-suggestions" @click="toggleResults"
          >{{ allResults ? '收起结果' : '查看全部结果' }}</MobileAction>
      </view>
      <MobileLoadError
        v-if="error && (!retryMore || selected)"
        class="mobile-stack-item"
        title="地点搜索未完成"
        :message="error"
        @retry="search(retryMore)"
      />
      <MobileSkeleton v-if="loading && !items.length" class="mobile-stack-item" row="text" label="正在查找地点…" />
      <MobileAction v-if="selected" class="secondary mobile-stack-item" @click="backToResults">返回搜索结果</MobileAction>
      <view v-if="selected" class="panel stack mobile-stack-item">
        <text v-if="waterPick" class="caption">搜索地点：{{ selected.name }}</text>
        <view v-else class="stack stack--tight"
          ><MobileGlassBadge class="badge" compact :label="pick ? '待回填的位置' : '选中地点'" /><text class="heading">{{ selected.name }}</text
          ><text class="caption">{{ selected.address }}</text></view
        >
        <text v-if="waterTarget" class="mobile-stack-item" :class="waterPick ? 'heading' : 'name'" role="status">{{
          waterTarget.name
        }}</text>
        <text v-if="waterPick && waterTarget" class="caption mobile-stack-item map-search__coordinates">{{ formatMapCoordinates(waterTarget.longitude, waterTarget.latitude) }}</text>
        <text v-if="waterPick && waterLoading" class="caption mobile-stack-item" role="status">正在查找附近水域…</text>
        <MobileAction v-if="waterPick && waterHint" class="secondary mobile-stack-item" @click="findNearbyWater">重新查找水域</MobileAction>
        <template v-if="!pick">
          <MobileAction
            class="secondary mobile-stack-item"
            :aria-disabled="waterLoading || undefined"
            @click="waterTarget ? clearWater() : findNearbyWater()"
            >{{ waterTarget ? '查看原地点' : waterLoading ? '正在查找附近水域…' : '查找附近水域' }}</MobileAction
          >
        </template>
        <text v-if="waterHint" class="caption mobile-stack-item" role="status">{{ waterHint }}</text>
        <template v-if="pick">
          <text class="muted mobile-stack-item">确认后返回上一页，不会自动保存或公开。</text>
          <MobileAction class="primary mobile-stack-item" :disabled="!requestId || (waterPick && !waterTarget)" @click="confirm"
            >{{ waterPick ? '确认这处水域' : '确认这个位置' }}</MobileAction
          >
          <text v-if="!requestId" class="error mobile-stack-item">请返回表单，重新进入地图选点。</text>
          <text v-else-if="selectionHint" class="caption mobile-stack-item" role="status">{{ selectionHint }}</text>
        </template>
        <StaticMapPreview
          v-if="previewTarget"
          class="mobile-stack-item"
          :target="{ longitude: previewTarget.longitude, latitude: previewTarget.latitude }"
          automatic
        />
        <template v-if="!pick">
          <MobileAction class="secondary mobile-stack-item" @click="zonePanel?.openList()">查看附近禁钓区域</MobileAction>
        </template>
        <text v-if="waterSource === 'index'" class="caption mobile-stack-item">岸线数据 © OpenStreetMap</text>
        <text v-if="waterSource === 'live'" class="caption mobile-stack-item">OpenFreeMap · © OpenMapTiles · © OpenStreetMap</text>
      </view>
      <MapZones
        ref="zonePanel"
        v-if="selected && !pick"
        class="mobile-stack-item"
        :key="auth.context"
        :bounds="zoneBounds"
        :active="zonesActive"
      />
      <MapWeather
        v-if="selected && !pick"
        class="mobile-stack-item"
        :target="{ adcode: selected.adcode || '' }"
        :active="weatherVisible"
        static-mode
      />
      <MobileListFooter v-if="!selected && (allResults || (!hasMore && items.length <= 3))" class="mobile-stack-item" :loading="loading && (!!items.length || hasMore)"
        :error="retryMore ? error : ''" :can-load-more="hasMore && !loading"
        :finished="searched && !hasMore && !loading && !error" :count="items.length"
        loading-label="正在加载更多地点…" more-text="加载更多地点"
        error-title="更多地点暂未加载" @more="search(true)" />
      <view v-if="searched && !items.length && !hasMore && !loading && !error" class="stack mobile-stack-item">
        <text class="notice" role="status">{{ scope === 'water' ? '没有找到相关水域，试试完整名称或切换到全部地点。' : '没有找到相关地点，试试附近的桥、公园或更换城市。' }}</text>
        <MobileAction v-if="scope === 'water'" class="secondary mobile-stack-item" @click="scope = 'all'">在全部地点中搜索</MobileAction>
        <MobileAction v-else-if="city" class="secondary mobile-stack-item" @click="city = ''">在全国搜索</MobileAction>
      </view>
    </view>
  </FishingShell>
</template>

<style scoped>
.map-search__filters {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px;
  /* #endif */
  min-width: 0;
  margin-top: 10px;
}
.map-search__city { min-width: 0; flex-shrink: 1; }
/* #ifdef APP-HARMONY */
.map-search__city { --mobile-picker-compact-inset: 11px; }
/* #endif */
.map-search__scope {
  flex: 1 1 178px;
  min-width: 0;
  --mobile-segmented-selection: var(--lake-soft);
  --mobile-segmented-background: var(--paper);
}
/* #ifdef H5 */
.map-search__coordinates { text-wrap: balance; }
@supports (width: 1ic) {
  .map-search__scope {
    font-size: var(--fishing-label-size, 13px);
    flex-basis: max(178px, 10ic);
  }
}
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.map-search__city { margin-right: 8px; }
/* #endif */
</style>
