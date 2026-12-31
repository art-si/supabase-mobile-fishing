<script setup lang="ts">
import { optionLabel } from '@/api/content/dictionaries'
import { computed, ref, watch } from 'vue'
import MobileGlassAccordion from '@mobile-core/components/MobileGlassAccordion.vue'
import { catchSummary, tripCatches } from '@/utils/content/trip-catches'
import type { Trip } from '@/utils/shared/models'
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = defineProps<{ trip: Trip }>()
const rows = computed(() => tripCatches(props.trip))
const total = computed(() => catchSummary(rows.value))
const openedCatch = ref('')
const tripHead = computed(() => rows.value.slice(0, 3))
const moreCatches = computed(() => rows.value.slice(3))
const catchItems = computed(() => [{
  id: 'catch-details', title: '查看全部渔获', content: '', meta: rows.value.length + ' 条'
}])
watch([() => props.trip.id, () => moreCatches.value.length > 0], () => { openedCatch.value = '' })
</script>
<template>
  <view v-if="rows.length" class="trip-catch-list">
    <view v-for="(row, index) in tripHead" :key="index" class="trip-catch-list__row" :class="{ 'mobile-stack-item': index > 0 }">
      <text class="name trip-catch-list__species">{{ optionLabel('fishSpecies', row.species) || `渔获 ${index + 1}` }}</text>
      <text class="caption"
        >{{
          row.count === null ? '尾数未记' : row.count === 0 ? '0 尾（空军）' : `${row.count} 尾`
        }}
        · {{ row.weight_kg === null ? '未称重' : `${row.weight_kg} kg` }}</text
      >
    </view>
    <MobileGlassAccordion v-if="moreCatches.length" v-model="openedCatch" :items="catchItems"
      class="trip-catch-list__more mobile-stack-item" tiles>
      <view class="trip-catch-list trip-catch-list__extra">
        <view v-for="(row, index) in moreCatches" :key="index" class="trip-catch-list__row"
          :class="{ 'mobile-stack-item': index > 0 }">
          <text class="name trip-catch-list__species">{{ optionLabel('fishSpecies', row.species) || `渔获 ${index + 4}` }}</text>
          <text class="caption">{{
            row.count === null ? '尾数未记' : row.count === 0 ? '0 尾（空军）' : `${row.count} 尾`
          }} · {{ row.weight_kg === null ? '未称重' : `${row.weight_kg} kg` }}</text>
        </view>
      </view>
    </MobileGlassAccordion>
    <text v-if="rows.length > 1" class="caption trip-catch-list__total mobile-stack-item"
      >{{ total.count === null ? '部分尾数未记录' : `合计 ${total.count} 尾` }} ·
      {{ total.weight_kg === null ? '部分未称重' : `共 ${total.weight_kg} kg` }}</text
    >
  </view>
</template>
<style lang="scss">
.trip-catch-list {
  display: flex; flex-direction: column;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 12px;
  /* #endif */
}
.trip-catch-list__more,
.trip-catch-list__extra { min-width: 0; }
.trip-catch-list__row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px 16px;
  /* #endif */
}
.trip-catch-list__species {
  overflow-wrap: anywhere;
}
.trip-catch-list__total {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
/* #ifdef APP && VUE3-VAPOR */
.trip-catch-list__row { flex-direction: row; }
.trip-catch-list__species { margin-right: 16px; }
/* #endif */
</style>
