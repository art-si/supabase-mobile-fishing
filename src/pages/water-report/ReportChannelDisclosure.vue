<script setup lang="ts">
import MobileGlassDisclosure from '@mobile-core/components/MobileGlassDisclosure.vue'

defineProps<{ compact?: boolean; area: string }>()
const expanded = defineModel<boolean>({ default: false })
</script>

<template>
  <MobileGlassDisclosure v-if="compact" v-model="expanded" title="举报联系方式" :meta="area">
    <slot />
  </MobileGlassDisclosure>
  <slot v-else />
</template>
