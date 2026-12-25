<script setup lang="ts">
import MobileBottomNav from '@mobile-core/components/MobileBottomNav.vue'
import { computed } from 'vue'
// #ifdef MP-WEIXIN
import { useAppearanceStore } from '@/stores/appearance'
const theme = useAppearanceStore()
// #endif
// #ifndef MP-WEIXIN
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import FishMark from './FishMark.vue'
// #endif

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
const props = defineProps<{ active: string }>()
defineEmits<{ navigate: [key: string] }>()
// FishMark draws at 28 × 16.8 in the floating dock. Match its optical height.
const iconSize = 20
const tabs = computed(() => {
  // #ifdef MP-WEIXIN
  // Keep all icons inside the actual tab loop. WeChat can lose the scoped
  // slot's item when the parent page restores a hidden tab.
  const fish = `/static/brand/${theme.markName}-${props.active === 'feed' ? 'brand' : 'muted'}`
  // #endif
  return [
    {
      key: 'feed', label: '钓友圈', icon: 'home',
      // #ifdef MP-WEIXIN
      iconLayers: [`${fish}-tail.png`, `${fish}-body.png`]
      // #endif
    },
    { key: 'spots', label: '找钓位', icon: 'location', iconSize },
    { key: 'reports', label: '举报', icon: 'shield', iconSize },
    { key: 'mine', label: '我的', icon: 'user', iconSize }
  ] as const
})
</script>

<template>
  <MobileBottomNav :items="tabs" :active="props.active" in-place liquid @navigate="$emit('navigate', $event)">
    <!-- #ifndef MP-WEIXIN -->
    <template #icon="{ item, active: selected, size }">
      <FishMark v-if="item.key === 'feed'" :size="size" :tone="selected ? 'brand' : 'muted'" />
      <MobileIcon v-else :name="item.icon" :size="size" :tone="selected ? 'accent' : 'muted'" />
    </template>
    <!-- #endif -->
  </MobileBottomNav>
</template>
