<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileInlineLabel from '@mobile-core/components/MobileInlineLabel.vue'
import { elementOf, type ElementTarget } from '@mobile-core/form-focus'
import ZoneInfo from '../ZoneInfo/index.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import { zonesNearby } from '@/api/map/zones'
import { ApiError } from '@/api/http'
import { chinaDate, zoneSourceLabel, type Zone, type ZoneBounds } from '@/utils/map/zones/zones'
import { spotReportZone } from '@/utils/map/zones/spot-zone'
import { errorText } from '@/utils/shared/rules'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
import { loadWaterNotices } from '@/api/content/discovery'
import { waterOutline } from '@/utils/reports/water-surfaces'
import { boundaryAnchor, boundaryBounds } from '@/utils/map/zones/zone-geometry'
import { governmentNoticeUrl } from '../../../../supabase/functions/_shared/discovery-contract'
const auth = useAuthStore()

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'MapZones' })
const props = defineProps<{
  bounds: ZoneBounds | null
  focusRequest?: { id: string; request?: number } | null
  active: boolean
}>()
const theme = useAppearanceStore()
const emit = defineEmits<{ overlays: [zones: Zone[]] }>()
const items = ref<Zone[]>([])
const releasedItems = ref<Zone[]>([])
const selected = ref<Zone | null>(null)
const sheetOpen = ref(false)
const sheetView = ref<'list' | 'detail'>('list')
const listOrigin = ref('')
const keyboardHeight = ref(0)
watch([sheetOpen, sheetView, selected], () => { keyboardHeight.value = 0 }, { flush: 'sync' })
const listBody = ref<ElementTarget>()
const backAction = ref<ElementTarget>()
const loading = ref(false)
const refreshing = ref(false)
const error = ref('')
const zoomIn = ref(false)
let version = 0
let timer: ReturnType<typeof setTimeout> | undefined
let expiryTimer: ReturnType<typeof setInterval> | undefined

const zoneKey = (zone: Zone) => `${zone.source}:${zone.id}`

function choose(zone: Zone, fromList = false) {
  listOrigin.value = fromList ? zoneKey(zone) : ''
  selected.value = zone
  sheetView.value = 'detail'
  sheetOpen.value = true
}
function openList() {
  listOrigin.value = ''
  sheetView.value = 'list'
  sheetOpen.value = true
  if (!loading.value || timer) void load()
}
async function refreshList() {
  if (refreshing.value || loading.value || !props.active) return
  refreshing.value = true
  try { await load() } finally { refreshing.value = false }
}
function resetClosedSheet() {
  if (!sheetOpen.value) {
    selected.value = null
    listOrigin.value = ''
  }
}
function removeSelection() {
  selected.value = null
  if (sheetView.value !== 'detail') return
  if (listOrigin.value) sheetView.value = 'list'
  else sheetOpen.value = false
}
const loadFailed = computed(() => Boolean(error.value && !sheetOpen.value))
defineExpose({ openList, loadFailed, retry: () => load() })
// #ifdef H5
watch(sheetView, (view) => {
  if (!sheetOpen.value) return
  if (view === 'detail') {
    elementOf(backAction.value)?.focus({ preventScroll: true })
  } else if (listOrigin.value) {
    const list = elementOf(listBody.value)
    const target = list?.querySelector<HTMLElement>('.zone-sheet__last-row')
      || list?.closest('[role="dialog"]')?.querySelector<HTMLElement>('.mobile-sheet__close')
    target?.focus()
  }
}, { flush: 'post' })
// #endif
function feedbackChanged(zone: Zone) {
  selected.value = zone
  const other = (item: Zone) => item.id !== zone.id || item.source !== zone.source
  items.value = items.value.filter(other)
  releasedItems.value = releasedItems.value.filter(other)
  if (zone.feedback?.released) releasedItems.value.push(zone)
  else items.value.push(zone)
  emit('overlays', items.value)
}
async function addWaterNotices(bounds: ZoneBounds, current: number) {
  if (!auth.signedIn || bounds.east < 114.16 || bounds.west > 114.22 ||
      bounds.north < 30.47 || bounds.south > 30.54) return
  const notices = await loadWaterNotices()
  if (current !== version) return
  const today = chinaDate()
  const added = notices.flatMap((notice): Zone[] => {
    if (!governmentNoticeUrl(notice.sourceUrl) || notice.validFrom > today || notice.validUntil < today ||
        items.value.some(zone => zone.source === 'official' && zone.title.includes(notice.name))) return []
    const boundary = waterOutline(notice.name)
    if (!boundary) return []
    const extent = boundaryBounds(boundary)
    if (extent.east < bounds.west || extent.west > bounds.east ||
        extent.north < bounds.south || extent.south > bounds.north) return []
    const [longitude, latitude] = boundaryAnchor(boundary)
    return [{
      id: 'notice-' + notice.name, source: 'notice', title: notice.name,
      description: notice.evidence, location_label: '武汉市 ' + notice.name,
      longitude, latitude, radius_m: 0, boundary, crs: 'GCJ-02',
      boundary_note: '按公告中所列全水域限制和已收录水面自动显示，实际范围以公告和现场标识为准。',
      water_attribution: '© OpenStreetMap', water_source_url: 'https://www.openstreetmap.org/copyright',
      source_url: notice.sourceUrl, observed_on: notice.validFrom, expires_on: notice.validUntil,
      status: 'published', revision: 1, created_at: notice.validFrom
    }]
  })
  if (!added.length) return
  items.value = [...items.value, ...added]
  emit('overlays', items.value)
}
// The props bridge may reuse an object; each activation still opens the requested zone.
watch(() => props.focusRequest?.request ?? props.focusRequest?.id, () => {
  const zone = items.value.find(item => item.id === props.focusRequest?.id)
  if (zone) choose(zone)
})
async function load(retried = false) {
  clearTimeout(timer)
  timer = undefined
  if (!props.active || !props.bounds) return
  const current = ++version
  loading.value = true
  error.value = ''
  try {
    const result = await zonesNearby(props.bounds)
    if (current !== version) return
    const reported = (result.spot_points || []).flatMap(point => {
      const zone = spotReportZone(point)
      return zone ? [zone] : []
    })
    items.value = [...result.items, ...reported]
    releasedItems.value = result.released || []
    zoomIn.value = result.zoom_in
    emit('overlays', items.value)
    const existing = selected.value
    if (existing) {
      selected.value = [...items.value, ...releasedItems.value].find(
        item => item.id === existing.id && item.source === existing.source
      ) || null
      if (!selected.value) removeSelection()
    }
    if (!result.zoom_in) void addWaterNotices(props.bounds, current)
  } catch (cause) {
    if (current !== version) return
    error.value = errorText(cause)
    if (!retried && cause instanceof ApiError && (cause.code === 'NETWORK_ERROR' || cause.status >= 500)) {
      timer = setTimeout(() => void load(true), 1000)
    }
  } finally {
    if (current === version) loading.value = false
  }
}
watch([() => props.bounds, () => props.active], () => {
  version++
  clearTimeout(timer)
  timer = undefined
  loading.value = !!(props.active && props.bounds)
  error.value = ''
  if (props.active && props.bounds) {
    // Keep the current overlays visible until the next viewport response arrives.
    timer = setTimeout(() => void load(), 250)
  } else {
    items.value = []
    releasedItems.value = []
    zoomIn.value = false
    emit('overlays', [])
    if (!props.active) {
      refreshing.value = false
      selected.value = null
      sheetOpen.value = false
    }
  }
}, { immediate: true, flush: 'sync' })
watch(() => props.active, active => {
  clearInterval(expiryTimer)
  if (!active) return
  expiryTimer = setInterval(() => {
    const current = items.value.filter(zone => !zone.expires_on || zone.expires_on >= chinaDate())
    if (current.length === items.value.length) return
    items.value = current
    emit('overlays', current)
    if (selected.value && !current.some(zone => zone.id === selected.value?.id)) removeSelection()
  }, 60000)
}, { immediate: true })
onBeforeUnmount(() => {
  version++
  clearTimeout(timer)
  clearInterval(expiryTimer)
})
</script>

<template>
  <view class="map-zones">
    <!-- #ifndef H5 -->
    <view v-if="loadFailed" class="zone-error" role="status">
      <text>禁钓区域未加载</text>
      <MobileAction class="text-action" @click="load()">重试</MobileAction>
    </view>
    <!-- #endif -->
    <MobileBottomSheet
      content-insets native-surface-behind v-model="sheetOpen"
      :hide-toolbar="sheetView !== 'detail' || !listOrigin"
      :keyboard-height="keyboardHeight"
      :body-scroll-target="keyboardHeight > 0 ? 'zone-sheet-feedback' : undefined"
      :title="sheetView === 'list' ? '地图内禁钓区域' : selected?.feedback?.released ? '已解除区域' : '禁钓提醒'"
      :close-label="sheetView === 'list' ? '关闭区域列表' : '关闭区域详情'"
      :z-index="150"
      root-portal
      :refreshable="sheetView === 'list' && props.active && (!loading || refreshing)"
      :refreshing="refreshing" :refresh-style="theme.dark ? 'white' : 'black'" @refresh="refreshList"
      @after-leave="resetClosedSheet"
    >
      <template #toolbar>
        <MobileAction ref="backAction" class="text-action zone-sheet__back" @click="sheetView = 'list'">
          <MobileInlineLabel icon="back" label="返回区域列表" />
        </MobileAction>
      </template>
      <view class="zone-sheet stack">
        <MobileLoadError v-if="error" inline title="禁钓区域未加载" :message="error" @retry="load()" />
        <view v-if="sheetView === 'list'" ref="listBody" class="zone-sheet__list">
          <MobileSkeleton v-if="loading && !refreshing && !items.length && !releasedItems.length" bare row="text" label="正在读取禁钓区域…" />
          <text v-else-if="!error && !items.length && !releasedItems.length" class="muted">{{
            zoomIn ? '请放大地图查看。' : '暂未收录此范围的禁钓区域，请核对现场标识和最新公告。'
          }}</text>
          <MobileAction v-for="(zone, index) in items" :key="zoneKey(zone)" class="zone-sheet__row"
            :class="{ 'zone-sheet__last-row': listOrigin === zoneKey(zone), 'zone-sheet__row--separated': index > 0 }" @click="choose(zone, true)">
            <view class="zone-sheet__row-copy">
              <text class="name zone-sheet__row-title">{{ zone.title }}</text>
              <text class="caption zone-sheet__row-meta">{{ zoneSourceLabel(zone) }}</text>
            </view>
            <view class="zone-sheet__indicator" aria-hidden="true"><MobileIcon name="chevron" :size="16" color="var(--reed)" /></view>
          </MobileAction>
          <text v-if="releasedItems.length" class="name zone-sheet__group-heading">钓友反馈已解除</text>
          <MobileAction v-for="(zone, index) in releasedItems" :key="zoneKey(zone)" class="zone-sheet__row"
            :class="{ 'zone-sheet__last-row': listOrigin === zoneKey(zone), 'zone-sheet__row--separated': index > 0 }" @click="choose(zone, true)">
            <view class="zone-sheet__row-copy">
              <text class="name zone-sheet__row-title">{{ zone.title }}</text>
              <text class="caption zone-sheet__row-meta">
                {{ zone.feedback?.can_fish }} / {{ zone.feedback?.total }} · {{ zone.feedback?.percent }}%
              </text>
            </view>
            <view class="zone-sheet__indicator" aria-hidden="true"><MobileIcon name="chevron" :size="16" color="var(--reed)" /></view>
          </MobileAction>
        </view>
        <ZoneInfo v-else-if="selected" :zone="selected" in-sheet @feedback="feedbackChanged" @refresh="load()"
          @keyboard="keyboardHeight = sheetOpen && sheetView === 'detail' ? $event : 0" />
      </view>
    </MobileBottomSheet>
  </view>
</template>

<style scoped>
.map-zones {
  position: absolute;
  /* #ifndef APP && VUE3-VAPOR */
  inset: 0;
  /* #endif */
  /* #ifdef APP && VUE3-VAPOR */
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  /* #endif */
  z-index: 120;
  pointer-events: none;
}
/* #ifndef APP && VUE3-VAPOR */
.map-zones :deep(.mobile-sheet),
.map-zones :deep(.wd-overlay) {
  pointer-events: auto;
}
/* #endif */
/* #ifndef H5 */
.zone-error {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin: 8px 16px;
  padding: 0 12px;
  border-radius: 12px;
  pointer-events: auto;
  background-color: var(--paper);
  color: var(--ink);
  font-size: var(--fishing-label-size);
}
/* #endif */
.zone-sheet {
  /* #ifdef APP && VUE3-VAPOR */
  padding: 12px var(--mobile-page-inset-right, 16px) 16px var(--mobile-page-inset-left, 16px);
  /* #endif */
  /* #ifndef APP && VUE3-VAPOR */
  padding: 12px max(16px, var(--mobile-safe-right, 0px)) 16px max(16px, var(--mobile-safe-left, 0px));
  /* #endif */
  pointer-events: auto;
}
/* #ifdef H5 */
.zone-sheet { padding-inline: var(--sheet-left, max(16px, var(--mobile-safe-left, 0px))) var(--sheet-right, max(16px, var(--mobile-safe-right, 0px))); }
/* #endif */
.zone-sheet__list {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.zone-sheet__row-copy {
  display: flex;
  flex-direction: column;
  flex: 1;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px;
  /* #endif */
  min-width: 0;
  /* #ifndef APP && VUE3-VAPOR */
  overflow-wrap: anywhere;
  /* #endif */
}
.zone-sheet__row-title {
  font-size: var(--fishing-text-size);
  color: var(--ink);
  font-weight: 600;
  line-height: 1.42;
}
.zone-sheet__indicator {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  /* #ifdef APP && VUE3-VAPOR */
  margin-left: 12px;
  /* #endif */
}
/* #ifdef APP && VUE3-VAPOR */
.zone-sheet__row-meta { margin-top: 4px; font-size: var(--fishing-caption-size, 12px); color: var(--reed); line-height: 1.45; }
/* #endif */
.zone-sheet__group-heading {
  margin-top: 12px;
}
</style>
