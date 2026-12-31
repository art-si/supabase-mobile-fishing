<script setup lang="ts">
defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' }, name: 'FishMark' })
import { computed } from 'vue'
import { useAppearanceStore } from '@/stores/appearance'
// #ifdef APP && VUE3-VAPOR
import { fishingPalette } from '@/utils/account/appearance'
// #endif
const props = withDefaults(
  defineProps<{ size?: number; swimming?: boolean; tone?: 'brand' | 'muted' }>(),
  {
    size: 48,
    swimming: false,
    tone: 'brand'
  }
)
const theme = useAppearanceStore()
let staticRoot = '/static'
// #ifdef H5
staticRoot = `${import.meta.env.BASE_URL}static`
// #endif
// Platform-safe bitmap layers, exported together from assets/brand/fish-symbol.svg.
const source = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  if (props.size === 28) {
    // Match the exported H5 mark for this skin, including its shared muted colors.
    const palette = fishingPalette(theme.skin, theme.dark)
    const color = props.tone === 'brand' ? palette.lake : palette.reed
    return `${staticRoot}/app/brand/nav-fish-${color.slice(1)}`
  }
  // #endif
  return `${staticRoot}/brand/${theme.markName}-${props.tone}`
})
const dimensions = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  return { width: props.size + 'px', height: props.size * 0.6 + 'px' }
  // #endif
  // #ifndef APP && VUE3-VAPOR
  return { '--fish-size': props.size + 'px' }
  // #endif
})
</script>
<template>
  <view
    class="fish-mark"
    :class="{ 'fish-mark--swimming': swimming }"
    :style="dimensions"
    aria-hidden="true"
  >
    <!-- #ifdef H5 -->
    <!-- Native browser images avoid Uni's late loader callback after a loading state unmounts. -->
    <img class="fish-mark__tail" :src="`${source}-tail.png`" alt="" :draggable="false" />
    <img class="fish-mark__body" :src="`${source}-body.png`" alt="" :draggable="false" />
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <image
      class="fish-mark__tail"
      :src="`${source}-tail.png`"
      mode="aspectFit"
      :draggable="false"
    />
    <image
      class="fish-mark__body"
      :src="`${source}-body.png`"
      mode="aspectFit"
      :draggable="false"
    />
    <!-- #endif -->
  </view>
</template>
<style scoped>
/* #ifdef APP && VUE3-VAPOR */
.fish-mark { position: relative; flex-shrink: 0; }
.fish-mark__body, .fish-mark__tail {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
}
/* #endif */
</style>
