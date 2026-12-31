<script setup lang="ts">
import { optionLabel, zoneFeedbackOptions } from '@/api/content/dictionaries'
import { ref, watch, onBeforeUnmount } from 'vue'
import MobileGlassDisclosure from '@mobile-core/components/MobileGlassDisclosure.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import { useAuthStore } from '@/stores/auth'
import { zoneFeedback } from '@/api/map/zones'
import type { Zone, ZoneFeedback } from '@/utils/map/zones/zones'
import { errorText } from '@/utils/shared/rules'
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = defineProps<{ zone: Zone; inSheet?: boolean }>()
const emit = defineEmits<{ change: [zone: Zone]; refresh: []; keyboard: [height: number] }>()
const auth = useAuthStore(),
  state = ref<ZoneFeedback | null>(null),
  busy = ref(false),
  loading = ref(false),
  error = ref(''),
  stale = ref(false),
  note = ref(''),
  expanded = ref(false)
watch(expanded, visible => {
  if (!visible && props.inSheet) emit('keyboard', 0)
})
let requestVersion = 0
async function load() {
  const current = ++requestVersion
  error.value = ''
  loading.value = true
  try {
    const result = await zoneFeedback(props.zone)
    if (current !== requestVersion) return
    if (props.zone.feedback && props.zone.feedback.version !== result.version) {
      stale.value = true
      error.value = '范围或依据已更新，请刷新区域信息后重新反馈。'
      return
    }
    state.value = result
    note.value = result.note
  } catch (cause) {
    if (current === requestVersion) error.value = errorText(cause)
  } finally {
    if (current === requestVersion) loading.value = false
  }
}
watch(
  () => [
    props.zone.id,
    props.zone.source,
    props.zone.revision,
    auth.context,
    props.zone.feedback?.version
  ],
  (current, previous) => {
    requestVersion++
    busy.value = loading.value = expanded.value = stale.value = false
    error.value = note.value = ''
    state.value = previous && current[3] !== previous[3] ? null : props.zone.feedback || null
    if (state.value) note.value = state.value.note
    void load()
  },
  { immediate: true }
)
onBeforeUnmount(() => requestVersion++)
async function vote(choice: 'can_fish' | 'cannot_fish') {
  if (busy.value || loading.value || stale.value || !state.value || !auth.requireLogin()) return
  const current = requestVersion
  busy.value = true
  error.value = ''
  try {
    const result = await zoneFeedback(props.zone, choice, note.value.trim(), state.value.version)
    if (current !== requestVersion) return
    state.value = result
    emit('change', { ...props.zone, feedback: result })
  } catch (cause) {
    if (current === requestVersion) {
      stale.value = (cause as { code?: string }).code === 'REVIEW_CONFLICT'
      error.value = stale.value ? '范围或依据已更新，请刷新区域信息后重新反馈。' : errorText(cause)
    }
  } finally {
    if (current === requestVersion) busy.value = false
  }
}
</script>
<template>
  <view class="zone-feedback stack stack--tight">
    <text class="name">这里能垂钓吗？</text>
    <template v-if="state">
      <text class="body"
        >{{ state.can_fish }} / {{ state.total }} 位钓友认为可以垂钓<text v-if="state.total">
          · {{ state.percent }}%</text
        ></text
      >
      <text v-if="zone.source !== 'official' && state.released" class="notice" role="status"
        >已按钓友反馈解除地图围栏。原标注与来源保留，不代表管理规定已变更。</text
      >
      <text v-if="zone.source === 'official'" class="caption">
        钓友反馈用于补充现场信息，不能解除生效的官方禁钓范围。
      </text>
      <text v-else class="caption"
        >至少 {{ state.minimum }} 个不同账号反馈，认为可以垂钓达到 {{ state.threshold }}%
        时自动解除围栏。每个账号只计一票，可修改。</text
      >
      <view class="mobile-action-group" role="group" aria-label="水域垂钓反馈">
        <MobileAction
          v-for="option in zoneFeedbackOptions" :key="option.value"
          :class="state.mine === option.value ? 'primary' : 'secondary'"
          :aria-pressed="state.mine === option.value"
          :disabled="busy || loading || stale"
          @click="vote(option.value)"
          >{{ option.label }}</MobileAction
        >
      </view>
      <text v-if="state.mine" class="caption" role="status"
        >你的反馈：{{ optionLabel('zoneFeedback', state.mine)
        }}{{ busy ? ' · 正在保存…' : ' · 已计入' }}</text
      >
      <MobileGlassDisclosure v-model="expanded" title="补充依据（选填）" :disabled="busy">
        <MobileField no-bottom-space
          v-model="note"
          :field="inSheet ? 'zone-sheet-feedback' : `zone-feedback-${zone.source}-${zone.id}`"
          :adjust-position="!inSheet"
          @keyboard="inSheet && emit('keyboard', expanded ? $event : 0)"
          label="补充依据"
          multiline
          :maxlength="500"
          :disabled="busy"
          hint="可说明现场标牌、允许垂钓的具体范围或最新公告；随后点选上方反馈保存。"
        />
      </MobileGlassDisclosure>
      <text v-if="zone.source !== 'official'" class="caption"
        >解除后仍可在区域列表中查看和反馈；若至少 10 个账号中有 60%
        认为仍需禁钓，将恢复围栏。范围或依据更新后重新计票。</text
      >
    </template>
    <MobileSkeleton v-else-if="loading" label="正在读取钓友反馈…" :block="false" />
    <text v-if="error" class="error" role="alert">{{ error }}</text>
    <MobileAction
      v-if="error"
      class="secondary"
      :disabled="loading || busy"
      @click="stale ? emit('refresh') : load()"
      >{{ stale ? '刷新区域信息' : '重新读取反馈' }}</MobileAction
    >
  </view>
</template>
<style scoped>
.zone-feedback {
  margin-top: 12px;
  padding-top: 20px;
  border-top: 1px solid var(--line);
}
</style>
