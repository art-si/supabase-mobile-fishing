<script setup lang="ts">
import { computed } from 'vue'
import MobileCityPicker from '@mobile-core/components/MobileCityPicker.vue'
import { cityOptions, cityOption } from '@/utils/map/regions/cities'
import { canLocateCity, locateCity } from '@/utils/platform/map/city-location'
import { useAuthStore } from '@/stores/auth'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'FishingCityPicker' })
defineProps<{ label: string; field: string; placeholder?: string; compact?: boolean; clearable?: boolean; disabled?: boolean; guestLocation?: boolean; hint?: string }>()
const auth = useAuthStore()
const model = defineModel<string>({ default: '' })
const selected = computed({ get: () => cityOption(model.value)?.id || '', set: id => { model.value = cityOptions.find(city => city.id === id)?.name || '' } })
</script>
<template>
  <view class="fishing-city-picker" :class="{ 'fishing-city-picker--with-hint': hint }">
    <view class="fishing-city-picker__control" :class="{ 'fishing-city-picker__control--paired': hint }">
      <MobileCityPicker v-model="selected" :cities="cityOptions" :current-label="model" :label="label" :field="field" :placeholder="placeholder" :compact="compact" :clearable="clearable" :disabled="disabled" :locate="canLocateCity && (auth.signedIn || guestLocation) ? locateCity : undefined" />
    </view>
    <text v-if="hint" class="fishing-city-picker__hint caption" role="status">{{ hint }}</text>
  </view>
</template>
<style scoped>
.fishing-city-picker, .fishing-city-picker__control { min-width: 0; }
.fishing-city-picker--with-hint { display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; }
.fishing-city-picker__control--paired { flex-shrink: 1; margin-right: 12px; }
.fishing-city-picker__hint { flex: 1 1 144px; min-width: 0; margin-left: auto; padding: 4px 0; text-align: right; font-size: var(--fishing-caption-size); line-height: 1.5; }
/* #ifndef APP && VUE3-VAPOR */
.fishing-city-picker__control { max-width: 100%; }
.fishing-city-picker__hint { overflow-wrap: anywhere; }
/* #endif */
</style>
