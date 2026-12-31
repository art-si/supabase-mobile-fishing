<script setup lang="ts">

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileGlassAccordion from '@mobile-core/components/MobileGlassAccordion.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import { getCurrentWeather } from '@/api/map/weather'
import {
  weatherIsStale,
  weatherTimeLabel,
  type CurrentWeather,
  type WeatherTarget
} from '@/utils/map/weather'
import { serviceErrorMessage } from '@/utils/account/user-errors'
import { useAuthStore } from '@/stores/auth'

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'MapWeather' })
const props = withDefaults(
  defineProps<{
    target: WeatherTarget
    active?: boolean
    staticMode?: boolean
  }>(),
  { active: true, staticMode: false }
)
const auth = useAuthStore()
const expanded = ref(false),
  loading = ref(false),
  error = ref('')
const weather = ref<CurrentWeather | null>(null),
  now = ref(Date.now())
const stale = computed(() => weather.value && weatherIsStale(weather.value, now.value))
const weatherItems = [{ id: 'weather', title: '查看天气', content: '' }]
const openedWeather = computed({
  get: () => expanded.value ? 'weather' : '',
  set: (id: string) => setWeatherExpanded(id === 'weather')
})
let version = 0,
  disposed = false,
  receivedAt = 0
let clock: ReturnType<typeof setInterval> | undefined
function stopClock() {
  clearInterval(clock)
  clock = undefined
}
function reset() {
  version++
  expanded.value = false
  loading.value = false
  error.value = ''
  weather.value = null
  receivedAt = 0
  stopClock()
}
watch(() => JSON.stringify([props.target, props.active, auth.context, props.staticMode]), reset, {
  flush: 'sync'
})
async function load() {
  if (loading.value || disposed || !props.active || !expanded.value) return
  let needsSession = true
  // #ifdef H5
  needsSession = props.staticMode
  // #endif
  if (needsSession && !auth.requireLogin()) {
    reset()
    return
  }
  const current = ++version
  loading.value = true
  error.value = ''
  try {
    const result = await getCurrentWeather(props.target, props.staticMode)
    if (disposed || current !== version || !props.active) return
    weather.value = result
    now.value = receivedAt = Date.now()
  } catch (cause) {
    if (disposed || current !== version) return
    const code = (cause as { code?: string })?.code || (cause as Error)?.message
    error.value = serviceErrorMessage(code?.startsWith('WEATHER_') ? code : 'WEATHER_UNAVAILABLE')!
  } finally {
    if (!disposed && current === version) loading.value = false
  }
}
function setWeatherExpanded(next: boolean) {
  if (next === expanded.value) return
  if (!next) {
    version++
    expanded.value = false
    loading.value = false
    stopClock()
    return
  }
  expanded.value = true
  now.value = Date.now()
  clock = setInterval(() => {
    now.value = Date.now()
  }, 60000)
  if (!weather.value || error.value || now.value - receivedAt > 5 * 60000) void load()
}
onBeforeUnmount(() => {
  disposed = true
  reset()
})
</script>
<template>
  <view class="map-weather stack stack--tight">
    <MobileGlassAccordion v-model="openedWeather" :items="weatherItems" tiles>
      <view class="weather-details stack stack--tight" :aria-busy="loading">
        <text class="caption"
          >{{ staticMode ? '选中地点' : '地图中心' }}所属城市／区县的天气，不是水面实测。</text
        >
        <view v-if="weather" class="stack stack--tight mobile-stack-item">
          <text class="name weather-region">{{ weather.city }}</text>
          <view class="weather-summary row row--wrap mobile-stack-item--tight">
            <text class="weather-temperature">{{
              weather.temperature === null ? '气温暂无' : `${weather.temperature}°C`
            }}</text>
            <text>{{ weather.weather || '天气暂无' }}</text>
          </view>
          <view class="weather-facts mobile-stack-item--tight">
            <text class="weather-wind"
              >{{ weather.windDirection || '风向暂无' }} ·
              {{ weather.windPower === null ? '风力暂无' : `${weather.windPower} 级` }}</text
            >
            <text>{{ weather.humidity === null ? '湿度暂无' : `湿度 ${weather.humidity}%` }}</text>
          </view>
          <text class="caption weather-time mobile-stack-item--tight"
            >高德天气 · {{ weatherTimeLabel(weather) }}（北京时间）</text
          >
          <text v-if="stale" class="notice mobile-stack-item--tight" role="status"
            >这份天气资料已较旧，请刷新核实，勿作为当前天气判断。</text
          >
        </view>
        <MobileSkeleton v-if="loading && !weather" class="mobile-stack-item" bare row="text" label="正在查询天气…" />
        <MobileLoadError v-else-if="error" class="mobile-stack-item" title="天气未能更新" :message="error" @retry="load" />
        <text v-if="error && weather" class="caption mobile-stack-item">上方保留的是上次结果，不是本次更新。</text>
        <MobileAction v-if="weather && !error" class="secondary mobile-stack-item" :disabled="loading" @click="load"
          >{{ loading ? '正在刷新天气…' : '刷新天气' }}</MobileAction
        >
      </view>
    </MobileGlassAccordion>
  </view>
</template>
<style scoped>
.map-weather {
  min-width: 0;
}
.weather-details {
  min-width: 0;
  overflow-wrap: anywhere;
}
.weather-summary {
  /* #ifndef APP && VUE3-VAPOR */
  gap: 12px;
  /* #endif */
}
.weather-temperature {
  font-size: var(--fishing-value-size);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}
.weather-facts {
  display: flex;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px 24px;
  /* #endif */
}
.weather-time {
  font-variant-numeric: tabular-nums;
}
/* #ifdef APP && VUE3-VAPOR */
.weather-summary, .weather-facts { flex-direction: row; }
.weather-temperature { margin-right: 12px; }
.weather-wind { margin-right: 24px; }
/* #endif */
</style>
