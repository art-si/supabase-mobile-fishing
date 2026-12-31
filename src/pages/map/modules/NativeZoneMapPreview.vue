<script setup lang="ts">
import { computed, inject, ref, shallowRef, watch } from 'vue'
import { systemInsetsKey, useSystemInsets } from '@mobile-core/system-insets'
import MobileGlassButtonGroup from '@mobile-core/components/MobileGlassButtonGroup.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
// #ifdef APP-HARMONY
import { isX64HarmonyEmulator } from '@/uni_modules/mobile-pro-harmony'
import StaticMapPreview from '@/components/location/StaticMapPreview/index.vue'
// #endif
import { entryPrivacyReady } from '@/stores/entry/entry-privacy'
import type { Zone } from '@/utils/map/zones/zones'
import NativeWaterMap from './NativeWaterMap.vue'
import { previewCamera, previewGeometry, previewHeight } from '../../../utils/map/zones/native-zone-preview'

const props = defineProps<{ zone: Zone }>()
// #ifdef APP-HARMONY
const unsupported = isX64HarmonyEmulator()
// #endif
const geometry = computed(() => previewGeometry(props.zone))
const insets = inject(systemInsetsKey, useSystemInsets, true)
const stage = shallowRef<{ getBoundingClientRect?: () => { width: number } }>()
const width = ref(0)
const frame = computed(() => geometry.value && previewCamera(geometry.value, width.value))
const camera = shallowRef<ReturnType<typeof previewCamera>>()
const available = ref(false), error = ref(''), request = ref(0)
const zoom = ref(0)
let center: { longitude: number; latitude: number } | undefined
watch([stage, () => insets.value['--mobile-window-width']], (_, __, cleanup) => {
  if (!stage.value) return
  // The opening disclosure can report width zero before the first layout.
  let timer: ReturnType<typeof setTimeout> | undefined
  function measure(attempt: number) {
    const measured = Math.floor(stage.value?.getBoundingClientRect?.().width ?? 0)
    if (measured > 64) width.value = measured
    else if (attempt < 6) timer = setTimeout(() => measure(attempt + 1), 80)
    else error.value = '地图显示区域暂不可用，请重试。'
  }
  cleanup(() => clearTimeout(timer))
  measure(0)
}, { flush: 'post' })
function fit() {
  if (!frame.value) return
  center = { longitude: frame.value.longitude, latitude: frame.value.latitude }
  zoom.value = frame.value.zoom
  camera.value = frame.value
  request.value++
}
watch(frame, fit, { immediate: true })
const tools = computed(() => [
  { id: 'out', label: '缩小', ariaLabel: '缩小范围地图', disabled: !available.value || zoom.value <= 8 },
  { id: 'in', label: '放大', ariaLabel: '放大范围地图', disabled: !available.value || zoom.value >= 19 },
  { id: 'fit', label: '完整范围', disabled: !available.value }
])
function adjust(id: string) {
  if (!available.value || !center) return
  if (id === 'fit') return fit()
  zoom.value = Math.min(19, Math.max(8, zoom.value + (id === 'in' ? 1 : -1)))
  camera.value = { ...center, zoom: zoom.value }
  request.value++
}
function pan(point: { longitude: number; latitude: number }) {
  // Keep observations separate from navigation commands during native gestures.
  center = point
}
function retry() {
  error.value = ''
  fit()
}
</script>

<template>
  <view class="zone-preview">
    <text v-if="zone.feedback?.released" class="caption">这处禁钓标记已解除。</text>
    <text v-else-if="!geometry" class="caption">这条记录缺少有效坐标。</text>
    <text v-else-if="!entryPrivacyReady" class="caption">同意隐私政策后可查看地图。</text>
    <!-- #ifdef APP-HARMONY -->
    <template v-else-if="unsupported">
      <text class="caption">当前模拟器不支持互动地图，静态预览仅标明位置。</text>
      <StaticMapPreview class="mobile-stack-item--tight" :target="geometry.point" prohibited />
    </template>
    <!-- #endif -->
    <MobileLoadError v-else-if="error" inline title="范围地图未加载" :message="error" @retry="retry" />
    <template v-else>
      <view ref="stage" class="zone-preview__map" :style="{ height: previewHeight + 'px' }" :aria-busy="!available">
        <NativeWaterMap v-if="camera" :center="camera" :zoom="camera.zoom" :camera-request="request"
          :size="{ width, height: previewHeight }" :zones="[zone]" :selected="null" active
          :preview-label="geometry.bounds ? '禁钓水域边界地图' : '禁钓点位地图'"
          @available="available = $event" @failure="error = $event" @zoom="zoom = $event" @pan="pan" />
      </view>
      <MobileGlassButtonGroup class="zone-preview__controls" label="调整范围地图" material="clear"
        native-button-keys :items="tools" @action="adjust" />
    </template>
  </view>
</template>

<style scoped>
.zone-preview { display: flex; flex-direction: column; min-width: 0; }
.zone-preview__map { position: relative; width: 100%; overflow: hidden; border-radius: 12px; background-color: var(--mist); }
.zone-preview__controls { margin-top: 8px; }
</style>
