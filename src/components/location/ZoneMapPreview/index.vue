<script setup lang="ts">
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'ZoneMapPreview' })
// H5/Capacitor: the same shared map renders saved boundaries and browsing maps.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MobileMap from '@mobile-core/components/MobileMap.vue'
import MobileGlassButtonGroup from '@mobile-core/components/MobileGlassButtonGroup.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import { loadAmap, type AmapMap } from '@/utils/platform/map/amap'
import { boundaryPaths, boundaryAnchor } from '@/utils/map/zones/zone-geometry'
import { errorText, validCoordinates } from '@/utils/shared/rules'
import type { Zone } from '@/utils/map/zones/zones'
import noFishingPin from '@/assets/brand/no-fishing-pin.png'
import { useAppearanceStore } from '@/stores/appearance'
const props = defineProps<{ circle: Zone }>()
const theme = useAppearanceStore()
const panel = ref<InstanceType<typeof MobileMap>>()
const error = ref('')
const zoomLevel = ref<number | null>(null)
let map: AmapMap | undefined
function resetPreview() {
  map = undefined
  zoomLevel.value = null
  error.value = ''
}
watch(() => props.circle.id, resetPreview)
function failed(cause: unknown) {
  resetPreview()
  error.value = errorText(cause)
}
const fences = computed(() => {
  const zone = props.circle
  if (zone.feedback?.released || !validCoordinates(zone.longitude, zone.latitude)) return []
  const boundary = zone.source === 'spot' ? null : zone.boundary
  return [{
    id: zone.id, label: zone.title, paths: boundaryPaths(boundary),
    point: boundary ? boundaryAnchor(boundary) : [zone.longitude, zone.latitude] as [number, number],
    dashed: zone.source !== 'official'
  }]
})
function fit() {
  if (!map) return
  panel.value?.fitFences()
  zoomLevel.value = map.getZoom()
}
function ready(instance: AmapMap) {
  map = instance
  zoomLevel.value = null
  instance.on('complete', () => {
    if (map === instance && zoomLevel.value === null) fit()
  })
  instance.on('zoomend', () => {
    if (map === instance && zoomLevel.value !== null) zoomLevel.value = instance.getZoom()
  })
}
const tools = computed(() => [
  { id: 'out', label: '缩小', ariaLabel: '缩小范围地图', disabled: zoomLevel.value === null || zoomLevel.value <= 8 },
  { id: 'in', label: '放大', ariaLabel: '放大范围地图', disabled: zoomLevel.value === null || zoomLevel.value >= 19 },
  { id: 'fit', label: '完整范围' }
])
function adjust(id: string) {
  if (!map || zoomLevel.value === null) return
  if (id === 'fit') return fit()
  const delta = id === 'in' ? 1 : -1
  map.setZoom(Math.max(8, Math.min(19, map.getZoom() + delta)))
}
onBeforeUnmount(() => { map = undefined })
</script>
<template>
  <view class="zone-preview stack stack--tight">
    <template v-if="fences.length">
      <MobileLoadError v-if="error" inline title="范围地图未加载" :message="error" @retry="resetPreview" />
      <MobileMap v-else ref="panel" class="zone-preview__map" :load="loadAmap" :reload-key="circle.id"
        :fences="fences" :fence-pin-image="noFishingPin" :fence-color="theme.palette.danger"
        :options="{ center: [circle.longitude, circle.latitude], zoom: 14, scrollWheel: false }"
        :label="circle.boundary ? '禁钓水域边界地图' : '禁钓点位地图'"
        :aria-busy="zoomLevel === null" @ready="ready" @error="failed" />
      <MobileGlassButtonGroup v-if="zoomLevel !== null && !error" class="zone-preview__controls"
        label="调整范围地图" material="clear" native-button-keys :items="tools" @action="adjust" />
    </template>
    <text v-else class="caption">{{ circle.feedback?.released ? '这处禁钓标记已解除。' : '这条记录缺少有效坐标。' }}</text>
  </view>
</template>
<style scoped>
.zone-preview { min-width: 0; }
.zone-preview__controls { margin-top: 8px; }
.zone-preview__map { --mobile-map-height: 288px; border-radius: 12px; --mobile-map-fence-color: var(--danger); }
</style>
