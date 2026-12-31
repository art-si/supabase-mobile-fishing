<script setup lang="ts">
import { optionLabel } from '@/api/content/dictionaries'
import { computed } from 'vue'
import FishMark from '../../layout/FishMark/index.vue'
defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' }, name: 'FishFacts' })
const props = defineProps<{
  species?: string
  method?: string
  bait?: string
  additives?: string
  weight?: number | null
  count?: number | null
  length?: number | null
  date?: string
  location?: string
  compact?: boolean
}>()
const catchSummary = computed(() => {
  const parts: string[] = []
  if (props.count != null) parts.push(`${props.count} 尾`)
  if (props.weight != null) parts.push(`${props.weight} kg`)
  if (props.length != null) parts.push(`${(props.count ?? 0) > 1 ? '最长 ' : ''}${props.length} cm`)
  return props.species || parts.length ? [optionLabel('fishSpecies', props.species) || '渔获', ...parts].join(' · ') : ''
})
const details = computed(() => [
  props.method && '钓法：' + optionLabel('fishingMethod', props.method),
  props.bait && '饵料：' + optionLabel('fishingBait', props.bait),
  props.additives && '小药：' + optionLabel('fishingAdditive', props.additives),
  props.date, props.location
].filter((detail): detail is string => !!detail))
</script>
<template>
  <view v-if="catchSummary || details.length" class="fish-facts" :class="{ 'fish-facts--compact': compact }">
    <view class="fish-facts__items">
      <view v-if="catchSummary" class="fish-facts__species">
        <FishMark :size="20" /><text class="fish-facts__main">{{ catchSummary }}</text>
      </view>
      <text v-for="(detail, index) in details" :key="index" class="fish-facts__detail">{{ detail }}</text>
    </view>
  </view>
</template>
<style scoped>
.fish-facts__items { display: flex; flex-direction: row; flex-wrap: wrap; min-width: 0; }
/* #ifndef APP && VUE3-VAPOR */
.fish-facts__items { gap: 8px 16px; }
/* #endif */
.fish-facts__main, .fish-facts__detail {
  font-size: var(--mobile-type-caption, 12px);
  line-height: 1.55;
}
/* #ifdef APP && VUE3-VAPOR */
.fish-facts {
  border-left: 3px solid var(--lake);
  padding-top: 8px;
  padding-bottom: 8px;
}
/* A leading gutter cancels the negative row margin on every wrapped line. */
.fish-facts__items { margin-left: -16px; }
.fish-facts__species { flex-direction: row; align-items: center; margin-top: 4px; margin-bottom: 4px; }
.fish-facts__main { flex-shrink: 1; margin-left: 8px; color: var(--ink); }
.fish-facts__detail { margin-top: 4px; margin-bottom: 4px; color: var(--reed); }
.fish-facts__species, .fish-facts__detail { margin-left: 16px; }
/* #endif */
.fish-facts--compact { padding-top: 4px; padding-bottom: 4px; }
</style>
