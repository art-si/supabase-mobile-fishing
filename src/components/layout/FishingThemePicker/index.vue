<script setup lang="ts">
import { computed } from 'vue'
import MobileAppearanceSettings from '@mobile-core/components/MobileAppearanceSettings.vue'
import { FISHING_SKINS } from '@/utils/account/appearance'
import { useAppearanceStore } from '@/stores/appearance'

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'FishingThemePicker' })
const theme = useAppearanceStore()
const presets = computed(() => FISHING_SKINS.map(skin => ({
  id: skin.id, name: skin.name, description: skin.description,
  color: (theme.dark ? skin.dark : skin.light).lake, seed: skin.light.lake
})))
function persist(id: string) {
  const skin = FISHING_SKINS.find(option => option.id === id)
  if (!skin) return false
  theme.select(skin.id)
  return !theme.saveFailed
}
</script>

<template>
  <MobileAppearanceSettings show-preview show-mode :show-hint="false" :presets="presets"
    :model-value="theme.skin" :persist-preset="persist" />
</template>
