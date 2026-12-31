<script setup lang="ts">
// #ifdef H5
import { ref, watchPostEffect, type ComponentPublicInstance } from 'vue'
// #endif
import MobileAction from '@mobile-core/components/MobileAction.vue'
import { formatMapCoordinates, type SelectedPlace } from '@/utils/map/map'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
defineProps<{
  selected: SelectedPlace
  pick: boolean
  waterPick: boolean
  disabled: boolean
  compact?: boolean
  dragHint?: string
}>()
defineEmits<{ confirm: [] }>()
// #ifdef H5
const details = ref<HTMLElement | ComponentPublicInstance>()
const scrollable = ref(false)
watchPostEffect(cleanup => {
  const region = details.value instanceof HTMLElement ? details.value : details.value?.$el
  if (!(region instanceof HTMLElement)) return
  const measure = () => { scrollable.value = region.scrollHeight - region.clientHeight > 2 }
  measure()
  if (typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(measure)
  observer.observe(region)
  if (region.firstElementChild) observer.observe(region.firstElementChild)
  cleanup(() => observer.disconnect())
})
// #endif
</script>

<template>
  <view class="map-selection" :class="{ 'map-selection--compact': compact }">
    <!-- #ifdef H5 -->
    <view ref="details" class="map-selection__details" :class="{ 'map-selection__details--compact': compact }" role="region"
      :aria-label="scrollable ? '所选位置详情，可上下滑动' : '所选位置详情'" :tabindex="scrollable ? 0 : undefined">
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <scroll-view class="map-selection__details" :class="{ 'map-selection__details--compact': compact }" direction="vertical" scroll-y role="region" aria-label="所选位置详情">
    <!-- #endif -->
      <view class="map-selection__copy">
        <text class="heading map-selection__name" role="status">{{ selected.name }}</text>
        <text v-if="selected.address && selected.address !== selected.name" class="caption map-selection__line" :class="{ 'map-selection__line--compact': compact }">
          {{ selected.address }}
        </text>
        <text v-if="selected.kind === 'water' || selected.name === '已选位置'" class="caption map-selection__line" :class="{ 'map-selection__line--compact': compact }">
          {{ formatMapCoordinates(selected.longitude, selected.latitude) }}
        </text>
        <text v-if="waterPick && !compact" class="caption map-selection__line map-selection__drag">
          {{ dragHint || '拖动标记可微调位置' }}
        </text>
      </view>
    <!-- #ifndef H5 -->
    </scroll-view>
    <!-- #endif -->
    <!-- #ifdef H5 -->
    </view>
    <text v-if="scrollable" class="map-selection__scroll-cue" aria-hidden="true">上滑查看完整详情</text>
    <!-- #endif -->
    <view v-if="pick" class="map-selection__line map-selection__confirm" :class="{ 'map-selection__line--compact': compact }">
      <MobileAction class="primary" block :disabled="disabled" @click="$emit('confirm')">
        {{ waterPick ? '确认这处水域' : '确认这个位置' }}
      </MobileAction>
    </view>
  </view>
</template>

<style scoped>
.map-selection {
  display: flex;
  flex-direction: column;
  padding: 12px;
  border-radius: var(--fishing-card-radius, 18px);
  background: var(--paper);
  box-shadow: 0 1px 6px #0002;
}
.map-selection__copy { display: flex; flex-direction: column; min-width: 0; }
.map-selection__details { min-width: 0; max-height: 136px; }
/* #ifndef APP && VUE3-VAPOR */
.map-selection__details {
  max-height: min(136px, 20vh);
  overflow-y: auto;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--reed) transparent;
}
.map-selection__details:focus-visible { outline: 2px solid var(--lake); outline-offset: -2px; }
/* #endif */
.map-selection__confirm { flex: none; }
.map-selection__line { margin-top: var(--fishing-gap-small, 8px); }
.map-selection--compact { padding: 8px; }
.map-selection__line--compact { margin-top: 4px; }
.map-selection__details--compact { max-height: 112px; }
/* #ifndef APP && VUE3-VAPOR */
.map-selection__details--compact { max-height: min(112px, 20vh); }
/* #endif */
/* #ifdef H5 */
.map-selection__scroll-cue {
  display: block;
  border-top: 1px solid var(--line);
  margin-top: 4px;
  padding-top: 4px;
  color: var(--reed);
  font-size: var(--fishing-label-size);
  line-height: 1.25;
}
@media (max-height: 650px) {
  .map-selection { padding: 8px; }
  .map-selection__line { margin-top: 4px; }
  .map-selection__drag { display: none; }
}
/* #endif */
</style>
