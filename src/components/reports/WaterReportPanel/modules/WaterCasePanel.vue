<script setup lang="ts">
import MobileGlassBadge from '@mobile-core/components/MobileGlassBadge.vue'
import { onMounted, onScopeDispose, ref, watch } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileActionPair from '@mobile-core/components/MobileActionPair.vue'
import { useReportExplanation } from '@/composables/review/useReportExplanation'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileCheckbox from '@mobile-core/components/MobileCheckbox.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import { useMutation } from '@/composables/requests/useMutation'
import { useResource } from '@/composables/requests/useResource'
import { regionLabel } from '@/utils/map/regions/regions'
import {
  waterCaseAttempt,
  waterCaseStatus,
  waterCaseSummaryError,
  type WaterCaseMutation,
  type WaterCaseSource
} from '@/utils/reports/water-case'
import { localReportTime } from '@/utils/reports/water-report'
import { optionLabel } from '@/api/content/dictionaries'
import { ApiError } from '@/api/http'
import { sessionScope } from '@/api/account/session'
import { waterCases } from '@/api/map/water-cases'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
const props = defineProps<{ source: WaterCaseSource }>()
const emit = defineEmits<{ reload: [] }>()
const scope = sessionScope.value
let active = true
const {
  data: current,
  loading,
  load,
  error
} = useResource(
  async () =>
    scope === sessionScope.value
      ? waterCases({ action: 'mine', payload: { report_id: props.source.id } })
      : null,
  null
)
const { busy, error: saveError, run } = useMutation()
const open = ref(false)
const { focus, focusExplanation, keyboardHeight, reportKeyboard } = useReportExplanation(open)
const withdrawing = ref(false),
  agreed = ref(false)
const summary = ref(''),
  fieldError = ref(''),
  notice = ref('')
let attempt: WaterCaseMutation | undefined

onMounted(load)
onScopeDispose(() => {
  active = false
})
watch(summary, () => {
  agreed.value = false
  if (fieldError.value) fieldError.value = waterCaseSummaryError(summary.value)
})
function prepare() {
  if (busy.value || loading.value || error.value) return
  notice.value = saveError.value = fieldError.value = ''
  agreed.value = false
  if (!current.value) open.value = true
  else if (current.value.status === 'pending') withdrawing.value = true
}
async function save() {
  if (busy.value || loading.value || error.value || scope !== sessionScope.value) return
  if (current.value) {
    if (!withdrawing.value || current.value.status !== 'pending') return
  } else {
    if (!open.value || !agreed.value) return
    fieldError.value = waterCaseSummaryError(summary.value)
    if (fieldError.value) {
      await focusExplanation()
      return
    }
  }
  await run(async () => {
    attempt = waterCaseAttempt(props.source, current.value, summary.value, attempt)
    try {
      const result = await waterCases(attempt)
      if (!active || scope !== sessionScope.value) return
      current.value = result
      notice.value = result ? '已提交平台处理' : '已撤回，原材料仍仅自己可见'
      summary.value = ''
    } catch (failure) {
      if (!active || scope !== sessionScope.value) return
      if (
        !(failure instanceof ApiError) ||
        !['REPORT_ALREADY_SUBMITTED', 'REVIEW_CONFLICT', 'EDIT_CONFLICT', 'NOT_FOUND'].includes(
          failure.code
        )
      )
        throw failure
      notice.value = '记录已有变化，请核对最新进度。'
      emit('reload')
      await load()
    }
    attempt = undefined
    open.value = withdrawing.value = agreed.value = false
  })
}
</script>

<template>
  <view class="panel stack water-case">
    <view class="row row--between row--wrap">
      <text class="heading">平台处理</text>
      <MobileGlassBadge v-if="current && !error" class="badge" compact :label="waterCaseStatus[current.status]" />
    </view>
    <MobileLoadError v-if="error" class="mobile-stack-item" inline title="平台进度暂未读取" :message="error" @retry="load" />
    <MobileLoadingStatus v-else-if="loading" class="mobile-stack-item" label="正在读取平台处理进度…" />
    <template v-else-if="current">
      <text class="caption mobile-stack-item water-case__submitted"
        >{{ localReportTime(new Date(current.created_at)) }} 提交 ·
        平台处理不代表主管部门受理。</text
      >
      <view v-if="current.status !== 'pending'" class="notice stack stack--tight mobile-stack-item">
        <text class="name">处理结果</text>
        <text class="body mobile-stack-item--tight" selectable>{{ current.resolution }}</text>
        <text v-if="current.resolved_at" class="caption mobile-stack-item--tight">{{
          localReportTime(new Date(current.resolved_at))
        }}</text>
      </view>
      <view class="stack stack--tight mobile-stack-item">
        <text class="name">已共享的线索</text>
        <text class="caption mobile-stack-item--tight"
          >{{ optionLabel('waterReportCategory', current.category) }} ·
          {{ regionLabel(current) }}</text
        >
        <text class="caption mobile-stack-item--tight">事发时间 {{ localReportTime(new Date(current.observed_at)) }}</text>
        <text class="body mobile-stack-item--tight" selectable>{{ current.summary }}</text>
      </view>
      <MobileActionPair v-if="current.status === 'pending'" class="mobile-stack-item">
        <template #leading><MobileAction class="secondary" :disabled="busy" @click="load">刷新进度</MobileAction></template>
        <template #trailing><MobileAction class="text-action" :disabled="busy" @click="prepare">撤回提交</MobileAction></template>
      </MobileActionPair>
    </template>
    <template v-else>
      <text class="caption mobile-stack-item"
        >可另写一份说明给钓友集处理。原材料仅自己可见，平台不会代你向主管部门举报。</text
      >
      <MobileAction
        id="water-case-start"
        class="secondary mobile-stack-item"
        block
        aria-haspopup="dialog"
        @click="prepare"
        >提交平台处理</MobileAction
      >
    </template>
    <text v-if="notice" class="caption mobile-stack-item" role="status">{{ notice }}</text>
    <MobileBottomSheet
      content-insets v-model="open"
      :keyboard-height="keyboardHeight"
      :body-scroll-target="keyboardHeight > 0 ? 'water-case-summary' : undefined"
      title="提交平台处理"
      close-label="关闭平台提交表单"
      trigger-id="water-case-start"
      :busy="busy"
      root-portal
    >
      <view class="stack fishing-sheet-content">
        <text class="body">仅共享给钓友集平台，不发送给主管部门。</text>
        <view class="notice stack stack--tight mobile-stack-item">
          <text class="name">{{ optionLabel('waterReportCategory', source.category) }}</text>
          <text class="caption mobile-stack-item--tight">事发地区 {{ regionLabel(source) }}</text>
          <text class="caption mobile-stack-item--tight">事发时间 {{ localReportTime(new Date(source.observed_at)) }}</text>
        </view>
        <MobileField
          class="mobile-stack-item"
          v-model="summary"
          field="water-case-summary"
          label="共享说明"
          required
          multiline
          show-count
          :maxlength="500"
          :disabled="busy"
          :focus="focus"
          :adjust-position="false"
          @keyboard="reportKeyboard"
          :error="fieldError"
          no-bottom-space
          placeholder="另写 5 至 500 字，请勿填写姓名、联系方式或精确位置"
        />
        <text class="caption mobile-stack-item">不附带原文、具体地点、坐标或附件。待处理时可撤回。</text>
        <MobileCheckbox
          class="mobile-stack-item"
          v-model="agreed"
          :disabled="busy"
          shape="square"
          unchecked-color="var(--reed)"
          checked-color="var(--lake)"
          aria-label="同意将以上内容共享给钓友集平台"
        >
          <text class="body">同意将以上内容共享给钓友集平台</text>
        </MobileCheckbox>
        <text v-if="saveError" class="error mobile-stack-item" role="alert">{{ saveError }}</text>
      </view>
      <template #footer>
        <MobileAction class="primary" block :disabled="busy || !agreed" @click="save">{{
          busy ? '正在提交…' : '确认提交'
        }}</MobileAction>
      </template>
    </MobileBottomSheet>
    <MobileConfirmDialog
      root-portal
      v-model="withdrawing"
      title="撤回平台提交？"
      message="平台将停止处理这份线索，原材料仍保存在我的上报记录中。之后可以重新提交。"
      confirm-text="确认撤回"
      busy-text="正在撤回…"
      :busy="busy"
      keep-open-on-confirm
      @confirm="save"
    >
      <text v-if="saveError" class="error" role="alert">{{ saveError }}</text>
    </MobileConfirmDialog>
  </view>
</template>

<style scoped>
/* #ifdef APP-HARMONY */
/* On the web the closed portal still contributes one row gap below the actions. */
.water-case { padding-bottom: calc(var(--fishing-card-padding, 14px) + var(--mobile-stack-gap, 12px)); }
/* Keep natural wrapping at large text sizes. The native date alone is 6px wider. */
.water-case__submitted { letter-spacing: -0.3px; }
/* #endif */
/* #ifndef APP */
.water-case {
  overflow-wrap: anywhere;
}
/* #endif */
</style>
