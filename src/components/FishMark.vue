<script setup lang="ts">
defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
import { computed } from 'vue'
import { useAppearanceStore } from '@/stores/appearance'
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
const source = computed(
  () => `${staticRoot}/brand/fish-${theme.skin}-${theme.dark ? 'dark' : 'light'}-${props.tone}`
)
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
