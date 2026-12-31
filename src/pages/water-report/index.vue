<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { onLoad, onShow, onHide, onReachBottom } from '@dcloudio/uni-app'
import { useSceneMotion } from '@mobile-core/native-motion'
import { useListRefresh } from '@/composables/lists/useListRefresh'
import { returnToHomeTab } from '@/utils/navigation/primary-navigation'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingPrimaryNav from '@/components/layout/FishingPrimaryNav/index.vue'
import WaterReportPanel from '../../components/reports/WaterReportPanel/index.vue'

const panel = ref<InstanceType<typeof WaterReportPanel>>()
const route = ref<Record<string, string | undefined>>()
const shown = ref(false)
const tabbed = computed(() => route.value?.tabbed === '1')
const sceneMotion = useSceneMotion(() => tabbed.value ? 'reports' : '', { header: true })
const keyboardOpen = ref(false)
// #ifdef H5
import { provide } from 'vue'
import { mobileFieldFocusReporter } from '@mobile-core/field-context'
import { useEditingViewport } from '@mobile-core/visible-viewport'
const fieldFocused = ref(false)
provide(mobileFieldFocusReporter, focused => { fieldFocused.value = focused })
useEditingViewport(() => tabbed.value && fieldFocused.value, height => { keyboardOpen.value = height > 0 })
// #endif

function reportKeyboard(height: number) {
  // #ifdef APP && VUE3-VAPOR
  keyboardOpen.value = height > 0
  // #endif
}
onLoad(options => { route.value = options ?? {} })
onMounted(() => {
  // Native first onShow may precede onLoad. Read a direct link once.
  if (route.value) return
  const page = getCurrentPages().at(-1) as { options?: Record<string, string | undefined> } | undefined
  route.value = page?.options ?? {}
})
onShow(() => { shown.value = true })
onHide(() => { shown.value = false; keyboardOpen.value = false })
onReachBottom(() => panel.value?.reachBottom())
useListRefresh(() => panel.value?.refresh(), () => !!panel.value?.canRefresh())
defineExpose({ reportLocationState: () => panel.value?.reportLocationState() })
</script>
<template>
  <FishingShell :title="tabbed ? '举报' : '线索上报'" :tabbed="tabbed" :back="!tabbed">
    <view class="fishing-content" :class="{ 'mobile-tab-body': tabbed }" :style="sceneMotion">
      <WaterReportPanel v-if="route" ref="panel" :options="route" :shown="shown" @keyboard="reportKeyboard" />
    </view>
    <!-- #ifdef APP-ANDROID && VUE3-VAPOR -->
    <!-- Keep the dock on the workspace overlay just as on the home route.
         The form and its dialogs can replace their native descendants. -->
    <template #overlay>
      <FishingPrimaryNav v-if="tabbed && !keyboardOpen" active="reports" @navigate="returnToHomeTab" />
    </template>
    <!-- #endif -->
    <!-- #ifndef APP-ANDROID && VUE3-VAPOR -->
    <FishingPrimaryNav v-if="tabbed && !keyboardOpen" active="reports" @navigate="returnToHomeTab" />
    <!-- #endif -->
  </FishingShell>
</template>
