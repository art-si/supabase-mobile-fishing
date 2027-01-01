<script setup lang="ts">
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import ContentReportAction from '../../content/ContentReportAction/index.vue'
import ContentReviewStatus from '../../content/ContentReviewStatus/index.vue'
import { commentAccess, discussionPage, publishComment, removeComment, type CommentAccess, type DiscussionItem } from '@/api/content/discussion'
import { ApiError } from '@/api/http'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'

import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import { useSystemInsets } from '@mobile-core/system-insets'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobileCommentComposer from '@mobile-core/components/MobileCommentComposer.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileEmojiPicker from '@mobile-core/components/MobileEmojiPicker.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileMediaUploader from '@mobile-core/components/MobileMediaUploader.vue'
import type { MediaUploadEntry } from '@mobile-core/media-upload'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import DiscussionComment from './modules/DiscussionComment.vue'
import DiscussionLikes from './modules/DiscussionLikes.vue'
import { useAuthStore } from '@/stores/auth'
import { useAppearanceStore } from '@/stores/appearance'
import { useLoginAction } from '@/composables/useLoginAction'
import { useListEnd } from '@/composables/lists/useListEnd'
import { errorText, createId } from '@/utils/shared/rules'
import { commentAttempt, commentReceipt, commentThreads, type CommentAttempt } from '@/utils/content/comments'
import { isPublished } from '@/utils/content/moderation'
import { photoUploadRecovery, uploadPhoto, uploadVideo } from '@/api/content/media'
import { canUseCamera, chooseCommentCamera, chooseCommentMedia } from '@/utils/platform/media/comment-camera'
import { analyseSpotComments, type SpotCommunitySummary } from '@/api/map/spot-community'

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'CommentsSheet' })
const systemInsets = useSystemInsets()
const nativeComposerStyle = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  const height = Number.parseFloat(systemInsets.value['--mobile-window-height'])
  if (height > 0) return {
    maxHeight: Math.round(height * 0.46) + 'px',
    '--mobile-comment-input-height': Math.min(84, Math.max(46, height * 0.11)) + 'px'
  }
  // #endif
  return undefined
})
const open = defineModel<boolean>({ required: true })
const props = defineProps<{ target: string; title: string; likes?: number; authorId?: string; privatePost?: boolean; nativeHosted?: boolean }>()
const emit = defineEmits<{ summary: [value: SpotCommunitySummary]; count: [value: number] }>()
const auth = useAuthStore()
const theme = useAppearanceStore()
const field = `comment-${createId()}`
const emojiTrigger = `${field}-emoji`
const items = ref<DiscussionItem[]>([])
const next = ref<string | null>(null)
const total = ref<number>()
const discussionTabs = computed(() => [
  { value: 'comments', label: total.value == null ? '评论' : '评论 ' + total.value },
  { value: 'likes', label: '点赞 ' + (props.likes || 0) }
])
const isPost = computed(() => props.target.startsWith('post:'))
const access = ref<CommentAccess>()
const enabled = computed(() => access.value?.enabled === true && access.value.write === true &&
  !(props.privatePost && access.value.review))
const canReply = computed(() => enabled.value && access.value?.reply === true)
const ownOnly = computed(() => access.value?.enabled && !access.value.read)
const likesTab = ref(false)
const likesList = ref<InstanceType<typeof DiscussionLikes>>()
const editing = ref(false)
const expanded = ref<string[]>([])
const threads = computed(() => commentThreads(items.value))
function toggleThread(id: string) {
  expanded.value = expanded.value.includes(id) ? expanded.value.filter(key => key !== id) : [...expanded.value, id]
}
const rows = computed(() => threads.value.flatMap(({ root, replies }) => {
  const visible = expanded.value.includes(root.id) ? replies : replies.slice(0, 2)
  return [root, ...visible].map((item, i) => ({
    item, root: root.id, nested: i > 0, more: i === visible.length ? Math.max(0, replies.length - 2) : 0
  }))
}))
const reporting = ref<DiscussionItem>()
const reportAction = ref<InstanceType<typeof ContentReportAction>>()
const draft = ref('')
const reply = ref<DiscussionItem>()
const replyTarget = computed(() => reply.value && items.value.find(item => item.id === reply.value?.id && isPublished(item.status)))
const replyName = computed(() => replyTarget.value?.author?.nickname || '钓友')
const media = ref<MediaUploadEntry[]>([])
const uploader = ref<InstanceType<typeof MobileMediaUploader>>()
const showCamera = canUseCamera()
const canSend = computed(() => enabled.value === true && (!reply.value || (canReply.value && !!replyTarget.value)) && !!(draft.value.trim() || media.value.length)
  && !uploader.value?.choosing && media.value.every(item => item.asset))
const keyboardHeight = ref(0)
const focus = ref(false)
const emojiOpen = ref(false)
const confirmOpen = ref(false)
const deleting = ref('')
const loading = ref(false)
const refreshing = ref(false)
const busy = ref(false)
const error = ref('')
const pageError = ref('')
const actionError = ref('')
const notice = ref('')
const showComposer = computed(() => !likesTab.value && Boolean(access.value?.enabled || notice.value || actionError.value))
let version = 0
let request: CommentAttempt | undefined

// Native preview and photo selection can temporarily hide the page.
// #ifdef H5
onHide(() => {
  if (!uploader.value?.choosing && document.visibilityState !== 'hidden') open.value = false
})
// #endif
// #ifdef MP-WEIXIN || APP && VUE3-VAPOR
watch(open, (visible, _, onCleanup) => {
  keyboardHeight.value = 0
  if (!visible) return
  // Native fields report their keyboard height through MobileField's keyboard event.
  // #ifdef MP-WEIXIN
  const update = (event: { height: number }) => { keyboardHeight.value = event.height }
  uni.onKeyboardHeightChange(update)
  onCleanup(() => uni.offKeyboardHeightChange(update))
  // #endif
}, { immediate: true })
// #endif
onUnload(() => { open.value = false })

function clearDraft() {
  for (const item of media.value) item.release?.()
  media.value = []
  draft.value = ''
  reply.value = undefined
  request = undefined
}

async function load(more = false): Promise<void> {
  if (!open.value || !props.target || (more && (!next.value || loading.value || busy.value))) return
  const current = ++version
  loading.value = true
  error.value = ''
  pageError.value = ''
  try {
    const [result, allowed] = await Promise.all([
      discussionPage(props.target, more ? next.value : null, auth.userId || ''),
      commentAccess(isPost.value ? 'posts' : 'spots')
    ])
    if (version !== current) return
    const reset = !more || access.value?.read !== allowed.read || access.value?.enabled !== allowed.enabled
    access.value = allowed
    if (!enabled.value) editing.value = focus.value = emojiOpen.value = false
    if (!canReply.value) reply.value = undefined
    if (!allowed.read) reporting.value = undefined
    if (more && reset) return await load()
    const ids = new Set(items.value.map(item => item.id))
    const visible = !allowed.enabled ? [] : allowed.read ? result.items :
      result.items.filter(item => item.own).map(item => ({ ...item, reply_to: null, reply_to_id: null }))
    items.value = more ? [...items.value, ...visible.filter(item => !ids.has(item.id))] : visible
    next.value = result.next ?? null
    total.value = result.total
    emit('count', result.total)
    if (result.summary) emit('summary', result.summary)
  } catch (cause) {
    if (version === current) (more ? pageError : error).value = errorText(cause)
  } finally {
    if (version === current) loading.value = false
  }
}

async function refreshComments() {
  if (refreshing.value || loading.value || busy.value || uploader.value?.choosing) return
  const target = props.target, scope = auth.context
  refreshing.value = true
  try {
    if (likesTab.value) await likesList.value?.refresh()
    else await load()
  }
  finally {
    if (props.target === target && auth.context === scope) refreshing.value = false
  }
}

const end = useListEnd('.discussion-list__end',
  () => open.value && !likesTab.value && !!next.value && !loading.value && !busy.value && !pageError.value, () => void load(true))
function reachBottom() {
  // #ifdef APP && VUE3-VAPOR
  // H5 and WeChat observe the list sentinel. Vapor uses the sheet's scroll-view.
  if (!open.value || !props.target || refreshing.value || busy.value || uploader.value?.choosing) return
  if (likesTab.value) likesList.value?.reachBottom()
  else if (!error.value && !pageError.value) void load(true)
  // #endif
}
onScopeDispose(() => { version++; clearDraft() })

function analyse(target: string, afterSubmission = false) {
  if (!auth.signedIn || target.startsWith('post:')) return
  const scope = auth.context
  void analyseSpotComments(target, afterSubmission).then(results => {
    if (auth.context === scope) for (const summary of results) emit('summary', summary)
  }).catch(() => {
    // The saved comment remains available for the next analysis attempt.
  })
}
watch([open, () => props.target], ([visible, target], previous) => {
  version++
  refreshing.value = false
  busy.value = false
  focus.value = false
  emojiOpen.value = confirmOpen.value = false
  actionError.value = notice.value = ''
  likesTab.value = editing.value = false
  reporting.value = undefined
  access.value = undefined
  expanded.value = []
  items.value = []
  next.value = null
  total.value = undefined
  if (target !== previous?.[1]) clearDraft()
  if (visible) void load().then(() => {
    if (open.value && props.target === target && items.value.length) analyse(target)
  })
}, { immediate: true })
watch(() => auth.context, () => {
  version++
  refreshing.value = false
  busy.value = false
  confirmOpen.value = emojiOpen.value = false
  items.value = []
  next.value = null
  total.value = undefined
  access.value = undefined
  if (open.value) void load()
})
onShow(() => {
  if (open.value && !busy.value && !loading.value && !uploader.value?.choosing) {
    access.value = undefined
    items.value = []
    void load()
  }
})
watch(() => auth.userId, (user, previous) => {
  if (previous && user !== previous) {
    clearDraft()
  }
})
const login = useLoginAction<{ target: string; replyId?: string }>(async intent => {
  if (props.target !== intent.target) return
  open.value = true
  await nextTick()
  await load()
  if (!open.value || props.target !== intent.target || !enabled.value) return
  const item = items.value.find(comment => comment.id === intent.replyId)
  if (item) selectReply(item)
  else beginComment()
})
function signedIn(replyId?: string) {
  if (login.requireLogin({ target: props.target, replyId })) return true
  open.value = false
  return false
}
function switchTab(showLikes: boolean) {
  if (busy.value || uploader.value?.choosing || likesTab.value === showLikes) return
  if (editing.value) {
    focus.value = editing.value = false
    keyboardHeight.value = 0
    uni.hideKeyboard()
  }
  likesTab.value = showLikes
}
function beginComment() {
  if (!enabled.value || busy.value || !signedIn()) return
  void focusComposer()
}
async function report(item: DiscussionItem) {
  if (!auth.requireLogin() || !item.author || busy.value) return
  reporting.value = item
  await nextTick()
  reportAction.value?.prepare()
}
async function focusComposer() {
  editing.value = true
  focus.value = false
  await nextTick()
  focus.value = true
}
function selectReply(item: DiscussionItem) {
  if (busy.value || !canReply.value || !isPublished(item.status) || !signedIn(item.id)) return
  reply.value = item
  actionError.value = notice.value = ''
  void focusComposer()
}
function cancelReply() {
  reply.value = undefined
  actionError.value = ''
  void focusComposer()
}
function chooseMedia(source: 'camera' | 'album') {
  if (busy.value || !open.value || uploader.value?.choosing || media.value.length >= 6 || !signedIn()) return
  actionError.value = notice.value = ''
  void uploader.value?.choose(source)
}
let selection: { start: number; end: number }
function showEmoji() {
  selection = { start: draft.value.length, end: draft.value.length }
  // #ifdef H5
  const input = document.getElementById(`${field}-input`) as HTMLTextAreaElement | null
  if (input) selection = { start: input.selectionStart, end: input.selectionEnd }
  // #endif
  focus.value = false
  emojiOpen.value = true
}
async function insertEmoji(emoji: string) {
  const text = draft.value.slice(0, selection.start) + emoji + draft.value.slice(selection.end)
  if (text.length > 500) {
    actionError.value = '评论最多 500 字，请先减少文字再添加表情。'
    return
  }
  draft.value = text
  actionError.value = ''
  await nextTick()
  focus.value = true
  // #ifdef H5
  await nextTick()
  const caret = selection.start + emoji.length
  const input = document.getElementById(`${field}-input`) as HTMLTextAreaElement | null
  input?.focus({ preventScroll: true })
  input?.setSelectionRange(caret, caret)
  // #endif
}
async function submit() {
  const body = draft.value.trim()
  const target = props.target
  if (busy.value || !canSend.value || body.length > 500 || !target || !signedIn()) return
  const scope = auth.context
  const attempt = commentAttempt(request, target, body, reply.value?.id ?? null, createId,
    media.value.flatMap(item => item.asset ? [item.asset] : []))
  request = attempt
  busy.value = true
  actionError.value = notice.value = ''
  try {
    await publishComment(target, attempt)
    if (scope !== auth.context) return
    if (props.target === target && request === attempt) {
      clearDraft()
      editing.value = focus.value = false
      const review = access.value?.review === true
      notice.value = commentReceipt(!!attempt.reply_to_id, review)
      if (open.value) await load()
      if (!open.value || scope !== auth.context || props.target !== target) return
      const submitted = items.value.find(item => item.id === attempt.id)
      notice.value = commentReceipt(!!attempt.reply_to_id, review, submitted)
    }
    if (body) analyse(target, true)
  } catch (cause) {
    if (scope === auth.context && props.target === target) {
      if (cause instanceof ApiError && ['COMMENTS_DISABLED', 'COMMENT_REPLIES_DISABLED'].includes(cause.code)) {
        access.value = undefined
        items.value = []
        editing.value = focus.value = false
        await load()
      }
      actionError.value = errorText(cause)
    }
  } finally {
    if (scope === auth.context && props.target === target) busy.value = false
  }
}
function askRemove(id: string) {
  actionError.value = notice.value = ''
  deleting.value = id
  confirmOpen.value = true
}
async function remove() {
  const id = deleting.value
  if (!id || busy.value) return
  const target = props.target, scope = auth.context
  busy.value = true
  actionError.value = ''
  try {
    const summary = await removeComment(target, id)
    if (auth.context !== scope || props.target !== target) return
    confirmOpen.value = false
    items.value = items.value.filter(item => item.id !== id)
      .map(item => item.reply_to_id === id ? { ...item, reply_to: null } : item)
    if (reply.value?.id === id) reply.value = undefined
    total.value = summary?.comments ?? Math.max(0, (total.value || 0) - 1)
    emit('count', total.value)
    if (summary) emit('summary', summary)
    notice.value = '评论已删除'
  } catch (cause) {
    if (auth.context === scope && props.target === target) actionError.value = errorText(cause)
  } finally {
    if (auth.context === scope && props.target === target) busy.value = false
  }
}
</script>

<template>
  <MobileBottomSheet v-model="open" title="评论" close-label="关闭评论" root-portal content-insets :native-hosted="nativeHosted" :z-index="140"
    :hide-footer="!showComposer"
    :busy="busy" :tall="editing || (likesTab ? (likes || 0) > 5 : items.length > 3 || !!next)" :keyboard-height="keyboardHeight" initial-focus=".mobile-sheet__close"
    :refreshable="open && (!likesTab || !!likes) && !editing && !busy && (!loading || refreshing) && !uploader?.choosing" :refreshing="refreshing"
    :refresh-style="theme.dark ? 'white' : 'black'" @refresh="refreshComments" @reach-bottom="reachBottom">
    <template #heading>
      <MobileSegmented surface="hybrid" class="discussion-tabs" label="互动类型" single-row :disabled="busy"
        :model-value="likesTab ? 'likes' : 'comments'" :options="discussionTabs"
        @update:model-value="switchTab($event === 'likes')" />
    </template>
    <view v-if="likesTab" class="discussion-list">
      <DiscussionLikes v-if="likes" ref="likesList" :target="target" :count="likes" />
      <view v-else class="discussion-empty">
        <MobileIcon name="heart" :size="32" color="var(--reed)" />
        <text class="muted">还没有人点赞</text>
      </view>
    </view>
    <view v-else class="discussion-list">
      <view class="discussion-list__context">
        <text class="discussion-sheet__title muted" :max-lines="2">{{ title }}</text>
        <text v-if="total && total > 1" class="caption discussion-list__order">最新在前</text>
      </view>
      <text v-if="ownOnly" class="caption discussion-list__message">当前只能查看自己的评论</text>
      <MobileLoadError v-if="error" class="discussion-list__message" inline :message="error" title="评论暂时无法更新" @retry="load()" />
      <view v-if="loading && !items.length" class="discussion-loading">
        <MobileSkeleton label="正在读取评论…" bare>
          <view class="discussion-loading__body">
            <view class="discussion-loading__line" />
            <view class="discussion-loading__line discussion-loading__line--short" />
          </view>
        </MobileSkeleton>
      </view>
      <view v-else-if="!items.length && !error" class="discussion-empty" :class="{ 'discussion-empty--editing': editing }">
        <view v-if="!editing" class="discussion-empty__icon"><MobileIcon name="message" :size="30" color="var(--lake)" /></view>
        <text class="heading">{{ access?.enabled === false ? '评论区已关闭' : ownOnly ? '你还没有发表评论' : '还没有评论' }}</text>
        <text v-if="enabled" class="muted discussion-empty__hint">来聊聊你的垂钓经验吧</text>
      </view>
      <view v-for="row in rows" :key="row.item.id" class="discussion-row" :class="{ 'discussion-row--nested': row.nested }">
        <DiscussionComment :item="row.item" :nested="row.nested" :author-id="authorId"
          :can-reply="canReply && isPublished(row.item.status)" :disabled="busy" :inactive="!open"
          :reply-label="'回复 ' + (row.item.author?.nickname || '钓友')" media-label="评论附件"
          @reply="selectReply(row.item)">
          <template #management>
            <MobileAction v-if="row.item.own" class="discussion-option" :disabled="busy || loading"
              aria-label="删除自己的评论" @click="askRemove(row.item.id)"><text class="discussion-management">删除</text></MobileAction>
            <MobileAction v-else-if="isPost && row.item.author && isPublished(row.item.status)" class="discussion-option"
              :disabled="busy || loading" :aria-label="'举报 ' + row.item.author.nickname + ' 的评论'" @click="report(row.item)"><text class="discussion-management">举报</text></MobileAction>
          </template>
          <ContentReviewStatus v-if="isPost && row.item.author && !isPublished(row.item.status)" :id="row.item.id"
            type="comment" :status="row.item.status" :owner="row.item.author.id" />
        </DiscussionComment>
        <MobileAction v-if="row.more" class="discussion-expand" glass-material="clear" :aria-expanded="expanded.includes(row.root)" @click="toggleThread(row.root)">
          <text>{{ expanded.includes(row.root) ? '收起回复' : '展开其余 ' + row.more + ' 条回复' }}</text>
        </MobileAction>
      </view>
      <!-- #ifdef H5 -->
      <span v-if="next" ref="end" class="discussion-list__end" aria-hidden="true" />
      <!-- #endif -->
      <!-- #ifdef MP-WEIXIN -->
      <view v-if="next" class="discussion-list__end" aria-hidden="true" />
      <!-- #endif -->
      <MobileListFooter :loading="loading && !refreshing && (!!items.length || !!next)" :error="pageError"
        :can-load-more="!!next && !refreshing && !busy && !error" loading-label="正在加载更多评论…"
        error-title="更多评论暂未加载" @more="load(true)" />
    </view>
    <template #footer>
      <view v-if="showComposer" class="discussion-composer" :style="nativeComposerStyle">
        <view v-if="access?.enabled && !enabled" class="discussion-sheet__notice"><text class="muted">当前仅可查看评论</text></view>
        <MobileAction v-else-if="enabled && !editing" class="discussion-write" @click="beginComment">
          <MobileIcon name="message" :size="18" color="var(--reed)" />
          <text class="discussion-write__text">{{ reply && !replyTarget ? '回复对象待确认' : draft || (reply ? '回复 ' + replyName : media.length ? '[附件]' : '写评论…') }}</text>
          <text v-if="!auth.signedIn" class="discussion-write__login">登录</text>
        </MobileAction>
        <MobileCommentComposer v-else-if="enabled && editing" :busy="busy && !confirmOpen" :disabled="busy" :send-disabled="!canSend"
          :show-reply="!!reply" :show-meta="!!(draft.length || media.length)"
          :metadata="[...(media.length ? [`图片 ${media.length}/6`] : []), ...(draft.length ? [`${draft.length}/500`] : [])]"
          :media-disabled="uploader?.choosing || media.length >= 6" :show-camera="showCamera" :attachment-label="isPost ? '添加图片 / 视频' : '添加图片'"
          :send-label="reply ? '发表回复' : '发表评论'" :emoji-open="emojiOpen" :emoji-trigger-id="emojiTrigger"
          @camera="chooseMedia('camera')" @media="chooseMedia('album')" @emoji="showEmoji" @send="submit">
          <template #reply>
            <view v-if="reply" class="discussion-list__reply">
              <text v-if="!replyTarget" class="discussion-list__excerpt">回复对象待确认</text>
              <text v-else class="discussion-list__excerpt" :max-lines="2">回复 {{ replyName }} · {{ replyTarget?.body || '[附件]' }}</text>
              <MobileAction class="text-action" :disabled="busy" @click="cancelReply">取消回复</MobileAction>
            </view>
          </template>
          <MobileField v-model="draft" :field="field" :show-label="false" :label="reply ? '回复 ' + replyName : '写一条评论'" multiline :focus="focus"
            plain :adjust-position="false" @keyboard="keyboardHeight = $event"
            :maxlength="500" :disabled="busy" :placeholder="reply ? '回复 ' + replyName + '…' : '写评论…'" />
          <template #attachments>
            <MobileMediaUploader v-if="auth.signedIn" ref="uploader" v-model="media" :scope="`${auth.context}:${target}`" :active="open"
              :accept="isPost ? ['image','video'] : ['image']" :limit="6" :upload-image="uploadPhoto" :upload-video="uploadVideo"
              :media-picker="isPost ? chooseCommentMedia : undefined" :camera-picker="chooseCommentCamera"
              :error-text="errorText" :recovery="photoUploadRecovery" :disabled="busy" compact hide-add-button
              @change="actionError = ''" />
          </template>
        </MobileCommentComposer>
        <text v-if="notice && !editing" class="caption discussion-notice" role="status">{{ notice }}</text>
        <text v-if="actionError && !confirmOpen" class="error" role="alert">{{ actionError }}</text>
      </view>
    </template>
    <template #overlay>
      <ContentReportAction v-if="reporting?.author" ref="reportAction" :id="reporting.id" type="comment" :owner="reporting.author.id" hide-trigger />
      <MobileEmojiPicker v-model="emojiOpen" :trigger-id="emojiTrigger" @select="insertEmoji" />
      <MobileConfirmDialog v-model="confirmOpen" title="删除这条评论？" message="删除后无法恢复。"
        confirm-text="删除评论" busy-text="正在删除…" keep-open-on-confirm :busy="busy" @confirm="remove">
        <text v-if="actionError" class="error" role="alert">{{ actionError }}</text>
      </MobileConfirmDialog>
    </template>
  </MobileBottomSheet>
</template>

<style scoped>
.discussion-tabs { flex: 1; min-width: 0; }
.discussion-management { color: var(--reed); font-size: var(--fishing-label-size); }
.discussion-list { padding: 0 16px 12px; min-width: 0; }
/* #ifdef H5 */
.discussion-list { padding-inline: var(--sheet-left, 16px) var(--sheet-right, 16px); }
/* #endif */
/* #ifdef APP-HARMONY && VUE3-VAPOR */
.discussion-list {
  padding-left: var(--sheet-left, 16px);
  padding-right: var(--sheet-right, 16px);
}
/* #endif */
.discussion-list__context { display: flex; flex-direction: row; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--line); }
.discussion-list__order { flex: none; margin-left: 12px; }
.discussion-list__message { display: block; margin-top: 12px; }
.discussion-loading {
  padding: 12px 0 8px;
  --mobile-skeleton-title-width: 38%;
  --mobile-skeleton-short-width: 22%;
}
/* Keep the body in the same column as DiscussionComment, past the avatar and gutter. */
.discussion-loading__body { margin-left: 46px; }
.discussion-loading__line { height: 10px; border-radius: 5px; background-color: var(--inset); }
.discussion-loading__line--short { width: 62%; margin-top: 8px; }
.discussion-sheet__title { flex: 1; min-width: 0; overflow: hidden; overflow-wrap: anywhere;
  /* #ifndef APP && VUE3-VAPOR */
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  /* #endif */
}
.discussion-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 16px; text-align: center; }
/* The expanded composer stays open after dismissing the emoji picker. */
.discussion-empty--editing { padding: 12px 16px; }
.discussion-empty__hint { margin-top: 6px; }
.discussion-empty__icon { display: flex; align-items: center; justify-content: center; width: 64px; height: 64px; border-radius: 32px; background-color: var(--inset); margin-bottom: 12px; }
.discussion-row { min-width: 0; }
.discussion-row--nested { margin-left: 40px; padding: 0 8px; border-radius: 12px; background-color: var(--inset); }
  /* #ifndef APP && VUE3-VAPOR */
.discussion-row + .discussion-row:not(.discussion-row--nested) { border-top: 1px solid var(--line); }
  /* #endif */
.discussion-composer { display: flex; flex-direction: column; min-width: 0; }
.discussion-write__text { flex: 1; min-width: 0; margin-left: 8px; color: var(--reed); text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.discussion-write__login { color: var(--lake); font-weight: 600; font-size: var(--fishing-label-size); }
.discussion-sheet__notice, .discussion-notice { text-align: center; padding: 8px; }
.discussion-list__reply {
  min-width: 0;
  padding-left: 10px;
  border-left: 2px solid var(--line);
  color: var(--reed);
}
.discussion-list__excerpt {
  /* #ifndef APP && VUE3-VAPOR */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  /* #endif */
  min-width: 0;
  flex: 1 1 128px;
  margin-right: 8px;
  overflow: hidden;
  font-size: var(--fishing-label-size);
}
.discussion-list__reply { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; flex-direction: row; }
.discussion-composer {
  /* #ifdef H5 */
  --mobile-comment-input-height: clamp(46px, calc(var(--mobile-sheet-viewport-height, 100vh) * .11), 84px);
  /* #endif */
  box-sizing: border-box;
  padding: 2px;
  /* #ifndef APP && VUE3-VAPOR */
  max-height: 46vh;
  max-height: min(46vh, calc(var(--mobile-sheet-viewport-height, 100dvh) * .50));
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  /* #endif */
}
/* #ifdef H5 */
.discussion-composer::-webkit-scrollbar { display: none; }
/* #endif */
.discussion-list__end { display: block; height: 1px; }
</style>
