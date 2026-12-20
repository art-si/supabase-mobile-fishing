<script setup lang="ts">
import { computed } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileThemeCards from '@mobile-core/components/MobileThemeCards.vue'
import { FISHING_SKINS } from '@/domain/appearance'
import { useAppearanceStore } from '@/stores/appearance'
// #ifdef APP && VUE3-VAPOR
import { useSystemInsets } from '@mobile-core/system-insets'
const insets = useSystemInsets()
const nativeGutter = computed(() => Number.parseFloat(insets.value['--mobile-window-width'] || '375') <= 350 ? 8 : 12)
// #endif
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const theme = useAppearanceStore()
const options = computed(() => FISHING_SKINS.map(skin => {
  const palette = skin[theme.dark ? 'dark' : 'light']
  return { id: skin.id, name: skin.name, description: skin.description,
    preview: { background: palette.mist, surface: palette.paper, ink: palette.ink, accent: palette.lake } }
}))
function select(value: string) {
  const skin = FISHING_SKINS.find(skin => skin.id === value)
  if (skin) theme.select(skin.id)
}
</script>
<template>
  <view class="stack fishing-theme-picker">
    <view class="section-head"><text class="heading">主题皮肤</text><text class="caption">明暗随系统</text></view>
    <!-- #ifdef APP && VUE3-VAPOR -->
    <MobileThemeCards class="mobile-stack-item" :model-value="theme.skin" label="主题皮肤" :options="options" :native-gutter="nativeGutter" @update:model-value="select" />
    <!-- #endif -->
    <!-- #ifndef APP && VUE3-VAPOR -->
    <MobileThemeCards :model-value="theme.skin" label="主题皮肤" :options="options" @update:model-value="select" />
    <!-- #endif -->
    <view v-if="theme.saveFailed" class="row row--between row--wrap skin-save-status">
      <text class="error" role="alert">皮肤已应用，但未保存。</text>
      <MobileAction class="text-action" @click="theme.select(theme.skin)">重试保存</MobileAction>
    </view>
  </view>
</template>
<style scoped>
.fishing-theme-picker {
  --mobile-theme-gap: 12px;
  --mobile-theme-section-gap: 12px;
  --mobile-theme-name-weight: 650;
  --mobile-theme-name-leading: 1.4;
}
/* #ifdef H5 */
.fishing-theme-picker :deep(.theme-picker__choice--selected) {
  background-color: var(--lake-soft);
}
.fishing-theme-picker :deep(.theme-picker__options) {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
@media (max-width: 304px) {
  .fishing-theme-picker :deep(.theme-picker__options) { grid-template-columns: 1fr; }
}
/* #endif */
/* #ifndef APP && VUE3-VAPOR */
.skin-save-status .error { flex: 1 1 12rem; }
.skin-save-status :deep(.text-action) { margin-inline-start: auto; }
@media (max-width: 350px) {
  .fishing-theme-picker {
    --mobile-theme-gap: 8px;
    --mobile-theme-card-padding: 6px;
  }
}
/* #endif */
</style>
