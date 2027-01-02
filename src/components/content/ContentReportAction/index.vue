<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { onScopeDispose, ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import { useReportExplanation } from '@/composables/review/useReportExplanation'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import { useAuthStore } from '@/stores/auth'
import { contentReports } from '@/api/content/content-reports'
import { errorText } from '@/utils/shared/rules'
defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' }, name: 'ContentReportAction' })
const props = defineProps<{
  id: string
  type: 'post' | 'spot' | 'comment'
  owner: string
  hideTrigger?: boolean
}>()
const auth = useAuthStore(),
  open = ref(false)
const { focus, focusExplanation, keyboardHeight, reportKeyboard } = useReportExplanation(open)
const reason = ref(''),
  busy = ref(false),
  error = ref(''),
  fieldError = ref(''),
  notice = ref('')
let version = 0
function clear() {
  version++
  open.value = false
  reason.value = ''
  busy.value = false
  error.value = ''
  fieldError.value = ''
  notice.value = ''
}
watch(() => [props.id, props.type, props.owner, auth.context], clear, { flush: 'sync' })
watch(reason, (value) => {
  if (value.trim()) fieldError.value = ''
})
onHide(clear)
onScopeDispose(clear)
function prepare() {
  if (busy.value) return
  if (notice.value) {
    uni.navigateTo({ url: '/pages/content-report/index' })
    return
  }
  if (props.owner !== auth.userId && auth.requireLogin()) open.value = true
}
defineExpose({ prepare })
async function submit() {
  if (busy.value) return
  fieldError.value = ''
  if (!reason.value.trim()) {
    fieldError.value = '请说明具体问题，方便审核员核查'
    await focusExplanation()
    return
  }
  const current = version
  busy.value = true
  error.value = ''
  try {
    const result = await contentReports<{ duplicate: boolean }>('submit', {
      id: props.id,
      type: props.type,
      reason: reason.value.trim()
    })
    if (current !== version) return
    open.value = false
    reason.value = ''
    const action = props.type === 'spot' ? '纠错' : '举报'
    const message = result.duplicate ? `已提交过此${action}` : `${action}已提交`
    notice.value = `${message}，可在「我的社区举报」查看进度。`
    showMobileNotice({
      title: message,
      icon: result.duplicate ? 'none' : 'success'
    })
  } catch (e) {
    if (current === version) error.value = errorText(e)
  } finally {
    if (current === version) busy.value = false
  }
}
</script>
<template>
  <view v-if="owner !== auth.userId" class="stack stack--tight">
    <MobileAction v-if="!hideTrigger && !notice" class="text-action" @click="prepare">{{
      type === 'spot' ? '信息失效 / 提交纠错' : type === 'comment' ? '举报评论' : '举报这条内容'
    }}</MobileAction>
    <template v-if="notice">
      <text class="caption" role="status">{{ notice }}</text>
      <MobileAction
        class="text-action"
        @click="uni.navigateTo({ url: '/pages/content-report/index' })"
        >查看社区举报记录</MobileAction
      >
    </template>
    <MobileBottomSheet
      content-insets v-model="open"
      :keyboard-height="keyboardHeight"
      :body-scroll-target="keyboardHeight > 0 ? `content-report-reason-${type}-${id}` : undefined"
      :title="type === 'spot' ? '钓位纠错' : type === 'comment' ? '举报评论' : '举报内容'"
      :close-label="type === 'spot' ? '关闭纠错表单' : '关闭举报表单'"
      :z-index="type === 'comment' ? 185 : undefined"
      :busy="busy"
    >
      <view class="stack fishing-sheet-content">
        <text class="caption"
          >{{ type === 'spot' ? '社区审核员会核实钓位信息。请勿填写手机号等私人信息。' : '仅提交给社区审核员，无法代为报警。请勿填写手机号等私人信息。' }}</text
        >
        <MobileField no-bottom-space class="mobile-stack-item"
          v-model="reason"
          :field="`content-report-reason-${type}-${id}`"
          label="问题说明"
          multiline
          :maxlength="500"
          :disabled="busy"
          :error="fieldError"
          :focus="focus"
          :adjust-position="false"
          @keyboard="reportKeyboard"
          required
          show-count
          :placeholder="
            type === 'spot'
              ? '例如位置标注不准、钓位已关闭或水域类型有误'
              : type === 'comment'
              ? '例如广告骚扰、人身攻击，请说明具体问题'
              : '例如信息不实、广告骚扰，请说明具体问题'
          "
        />
        <text v-if="error" class="error mobile-stack-item" role="alert">{{ error }}</text>
      </view>
      <template #footer>
        <MobileAction class="primary" block :disabled="busy" @click="submit">{{
          busy ? '正在提交…' : type === 'spot' ? '提交纠错' : '提交举报'
        }}</MobileAction>
      </template>
    </MobileBottomSheet>
  </view>
</template>
