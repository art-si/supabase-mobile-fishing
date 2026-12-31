<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { computed, onUnmounted, ref, watch } from 'vue'
// #ifdef APP-HARMONY
import { inject } from 'vue'
import { systemInsetsKey, useSystemInsets } from '@mobile-core/system-insets'
const insets = inject(systemInsetsKey, useSystemInsets, true)
// #endif
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { useMutation } from '@/composables/requests/useMutation'
import { read, write } from '@/api/content/repository'
import { createId } from '@/utils/shared/rules'
import { editRoute, type EditSnapshot } from '@/utils/content/content-edit'
import { ApiError } from '@/api/http'
import type { Audience, ContentUpdateInfo, Payload } from '@/utils/shared/models'
defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' }, name: 'ContentOwnerActions' })
const props = defineProps<{
  id: string
  type: 'post' | 'spot'
  owner: string
  audience: Audience
  revision?: number
  update?: ContentUpdateInfo | null
  compact?: boolean
}>()
const emit = defineEmits<{ changed: [] }>()
const updateLayout = computed(() => {
  // #ifdef APP-HARMONY
  if (props.type === 'post' && props.compact && props.update) {
    // Match ContentDetailTools' 6rem grid. Keep a lone final action in the first column.
    const styles = insets.value
    const page = Number.parseFloat(styles['--mobile-window-width'])
    if (!page) return []
    const width = page - Number.parseFloat(styles['--mobile-page-inset-left'] || '16')
      - Number.parseFloat(styles['--mobile-page-inset-right'] || '16')
      - 2 * Number.parseFloat(styles['--mobile-workspace-card-padding'] || '14')
    const count = props.audience === 'private' ? 2 : 3
    const min = 6 * Number.parseFloat(styles['--mobile-type-input'] || '16')
    const columns = Math.max(1, Math.min(count, Math.floor((width + 8) / (min + 8))))
    const basis = Math.floor((width + 8) / columns) - 8
    return Array.from({ length: count }, (_, index) => ({
      flexBasis: basis + 'px', flexGrow: 0, flexShrink: 0, padding: '0px',
      marginRight: (index + 1) % columns ? '8px' : '0px',
      marginTop: index >= columns ? '8px' : '0px',
      '--mobile-type-label': styles['--mobile-type-action'] || '14px'
    }))
  }
  // #endif
  return []
})
const auth = useAuthStore(),
  mutation = useMutation(),
  confirm = ref(false),
  conflict = ref(false),
  operation = ref<'withdraw_content' | 'discard_content_update'>('withdraw_content')
let generation = 0
let pending: Payload | undefined
onUnmounted(() => {
  generation++
})
watch(
  () => [
    props.id,
    props.type,
    props.owner,
    props.revision,
    props.audience,
    props.update,
    auth.context
  ],
  () => {
    generation++
    confirm.value = false
    conflict.value = false
    pending = undefined
    mutation.error.value = ''
  }
)
async function prepare(action: typeof operation.value) {
  if (!auth.requireLogin() || props.owner !== auth.userId || conflict.value) return
  if (action === 'discard_content_update' && !props.update) return
  if (action !== operation.value) pending = undefined
  operation.value = action
  const current = generation
  await mutation.run(async () => {
    if (!pending) {
      const snapshot = await read<EditSnapshot>('edit_content', { id: props.id, type: props.type })
      if (current !== generation) return
      if (props.type !== 'spot' && props.revision && props.revision !== snapshot.revision) {
        conflict.value = true
        throw new Error('这条记录已更新，请重新读取后再操作')
      }
      pending = {
        id: props.id,
        type: props.type,
        revision: snapshot.revision,
        request_id: createId()
      }
    }
    confirm.value = true
  })
}
async function submit() {
  if (!pending || props.owner !== auth.userId || conflict.value) return
  const current = generation,
    action = operation.value
  await mutation.run(async () => {
    try {
      await write(action, pending)
    } catch (e) {
      if (current === generation && e instanceof ApiError && e.code === 'EDIT_CONFLICT') {
        conflict.value = true
        confirm.value = false
      }
      throw e
    }
    if (current !== generation) return
    pending = undefined
    confirm.value = false
    showMobileNotice({
      title: action === 'discard_content_update' ? '已取消这次修改' : '已改为仅自己可见',
      icon: 'none'
    })
    emit('changed')
  })
}
</script>
<template>
  <view
    v-if="owner === auth.userId"
    :class="['stack stack--tight', { 'content-owner-actions--compact': compact }]"
  >
    <view class="mobile-action-group" :class="{ 'content-owner-actions__compact-group': compact }">
      <MobileAction
        class="text-action"
        :class="{ 'content-owner-actions__compact-button': compact, 'content-owner-actions__edit--paired': compact && !update && audience !== 'private' }"
        :style="updateLayout[0]"
        :disabled="mutation.busy.value"
        @click="uni.navigateTo({ url: editRoute(type, id) })"
        ><MobileIcon v-if="compact" class="content-owner-actions__icon" name="document" :size="18" tone="accent" />
        <text class="content-owner-actions__label">{{ compact ? '编辑' : type === 'spot' ? '编辑与分享设置' : '编辑这条鱼情' }}</text></MobileAction
      >
      <MobileAction
        v-if="update"
        class="text-action"
        :style="updateLayout[1]"
        :disabled="mutation.busy.value || conflict"
        @click="prepare('discard_content_update')"
        >取消这次修改</MobileAction
      >
      <MobileAction
        v-if="audience !== 'private'"
        class="text-action"
        :class="{ 'content-owner-actions__compact-button': compact }"
        :style="updateLayout[2]"
        :disabled="mutation.busy.value || conflict"
        @click="prepare('withdraw_content')"
        ><MobileIcon v-if="compact" class="content-owner-actions__icon" name="back" :size="18" tone="accent" />
        <text class="content-owner-actions__label">{{ compact ? '撤回' : '撤回分享' }}</text></MobileAction
      >
    </view>
    <text v-if="mutation.error.value && !confirm" class="error" role="alert">{{ mutation.error.value }}</text>
    <MobileAction v-if="conflict" class="secondary" @click="emit('changed')"
      >重新读取记录</MobileAction
    >
    <MobileConfirmDialog
      v-model="confirm"
      :title="operation === 'discard_content_update' ? '取消这次修改？' : '改为仅自己可见？'"
      :message="
        operation === 'discard_content_update'
          ? '这会移除已提交的修改稿，保留当前展示版本。已收紧的分享范围和位置精度不会放宽；本机未保存的草稿不受影响。'
          : update
            ? '最新修改会保存为仅自己可见，其他钓友将不能继续访问这条分享。互动会保留，已下载或缓存的内容无法收回。'
            : '原记录、照片和互动会为你保留，其他钓友将不能继续访问。已经下载或缓存的内容无法收回。'
      "
      :confirm-text="operation === 'discard_content_update' ? '取消这次修改' : '撤回分享'"
      :cancel-text="operation === 'discard_content_update' ? '保留修改' : '继续分享'"
      :destructive="operation === 'discard_content_update'"
      busy-text="正在处理…" keep-open-on-confirm :busy="mutation.busy.value"
      @confirm="submit"
    >
      <text v-if="mutation.error.value" class="error" role="alert">{{ mutation.error.value }}</text>
    </MobileConfirmDialog>
  </view>
</template>
<style scoped>
/* #ifdef APP && VUE3-VAPOR */
.content-owner-actions--compact {
  padding-top: 8px;
  border-top: 1px solid var(--line);
}
.content-owner-actions__compact-group {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
}
.content-owner-actions__compact-button.mobile-action {
  flex: 1 1 96px;
  min-width: 0;
  min-height: 48px;
  flex-direction: row;
  justify-content: center;
  align-items: center;
}
.content-owner-actions__icon { margin-right: 8px; }
.content-owner-actions__label { color: var(--lake); font-size: var(--mobile-type-label, 13px); line-height: 1.5; }
/* #ifdef APP-HARMONY */
.content-owner-actions__edit--paired { margin-right: 8px; }
.content-owner-actions__label { font-size: var(--fishing-action-size, 14px); line-height: 1.45; }
/* #endif */
/* #endif */
</style>
