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
import DiscussionAvatar from '../DiscussionAvatar/index.vue'
import type { DiscussionPerson } from '@/utils/shared/models'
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
const open = defineModel<boolean>({ required: true })
const props = defineProps<{ target: string; title: string; likes?: number; comments?: number; author?: DiscussionPerson; privatePost?: boolean; nativeHosted?: boolean }>()
const emit = defineEmits<{ summary: [value: SpotCommunitySummary]; count: [value: number] }>()
const auth = useAuthStore()
const theme = useAppearanceStore()
const field = `comment-${createId()}`
const emojiTrigger = `${field}-emoji`
const items = ref<DiscussionItem[]>([])
const next = ref<string | null>(null)
const total = ref<number>()
const commentCount = computed(() => total.value ?? props.comments)
const discussionTabs = computed(() => [
  { value: 'comments', label: commentCount.value == null ? '评论' : '评论 ' + commentCount.value },
  { value: 'likes', label: '点赞 ' + (props.likes || 0) }
])
const isPost = computed(() => props.target.startsWith('post:'))
const access = ref<CommentAccess>()
const enabled = computed(() => access.value?.enabled === true && access.value.write === true &&
  !(props.privatePost && access.value.review))
const canReply = computed(() => enabled.value && access.value?.reply === true)
const ownOnly = computed(() => access.value?.enabled && !access.value.read)
const likesTab = ref(false)
const readingStop = ref<number>()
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
    item, root: root.id, nested: i > 0, hasNext: i < visible.length,
    more: i === visible.length ? Math.max(0, replies.length - 2) : 0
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
// Native chooseMedia offers both album and capture. Keep WeChat's dedicated shortcut.
let showCamera = false
// #ifdef MP-WEIXIN
showCamera = canUseCamera()
// #endif
const canSend = computed(() => enabled.value === true && (!reply.value || (canReply.value && !!replyTarget.value)) && !!(draft.value.trim() || media.value.length)
  && !uploader.value?.choosing && media.value.every(item => item.asset))
const keyboardHeight = ref(0)
const focus = ref(false)
const emojiOpen = ref(false)
const editorLines = ref(1)
const viewportHeight = ref(0)
// #ifndef APP && VUE3-VAPOR
watch(open, (visible, _, cleanup) => {
  if (!visible) return
  const resize = () => { viewportHeight.value = uni.getWindowInfo().windowHeight }
  resize()
  uni.onWindowResize?.(resize)
  cleanup(() => uni.offWindowResize?.(resize))
}, { immediate: true })
// #endif
const windowHeight = computed(() => viewportHeight.value || Number.parseFloat(systemInsets.value['--mobile-window-height']) || 720)
const shortWindow = computed(() => windowHeight.value < 580)
const editorRows = computed(() => {
  if (!draft.value) return 1
  const compact = shortWindow.value || (keyboardHeight.value > 0 && (media.value.length > 0 || !!reply.value))
  return Math.min(editorLines.value, compact ? 2 : 4)
})
const inputHeight = computed(() => {
  // #ifdef APP-ANDROID
  // Android's emoji fallback increases the native line box beyond the text leading.
  const size = Number.parseFloat(systemInsets.value['--mobile-type-input']) || 16
  if (editorRows.value > 1) return Math.ceil(size * 1.7 * editorRows.value + 22)
  // #endif
  return 44
})
const editorSnap = computed(() => {
  if (!editing.value) {
    if (readingStop.value) return readingStop.value
    const count = likesTab.value ? props.likes ?? 0 : commentCount.value ?? 0
    if (likesTab.value) return count > 5 ? 0.9 : count > 3 ? 0.75 : 0.6
    if (count >= 3 || next.value || (count > 0 && shortWindow.value)) return 0.9
    return count > 1 || items.value.some(item => item.media?.length) ? 0.75 : 0.6
  }
  if (keyboardHeight.value || emojiOpen.value || media.value.length || items.value.length) return 0.9
  return shortWindow.value || editorRows.value > 2 ? 0.75 : 0.6
})
function rememberStop(value: number) {
  if (!editing.value) readingStop.value = value
}
const emojiGridHeight = computed(() => {
  const rows = Math.floor((windowHeight.value * 0.9 - 140 - editorRows.value * 23 -
    (media.value.length ? 105 : 0) - (reply.value ? 56 : 0) - 160) / 44)
  return Math.max(1, Math.min(4, rows)) * 44
})
const caret = ref<number>()
let selection = { start: 0, end: 0 }
const emojiLimitMessage = '评论最多 500 字，请先减少文字再添加表情。'
const confirmOpen = ref(false)
const deleting = ref('')
const loading = ref(false)
const refreshing = ref(false)
const busy = ref(false)
const error = ref('')
const pageError = ref('')
const actionError = ref('')
watch(draft, text => {
  if (!text) editorLines.value = 1
  if (actionError.value === emojiLimitMessage) actionError.value = ''
})
const notice = ref('')
watch(notice, (text, _, cleanup) => {
  if (!text) return
  const timer = setTimeout(() => { notice.value = '' }, 4000)
  cleanup(() => clearTimeout(timer))
})
const showComposer = computed(() => !likesTab.value && Boolean(access.value?.enabled || notice.value || actionError.value))
let version = 0
let request: CommentAttempt | undefined

// The H5 drawer lives in the body. Hide it over another page, keeping the
// active tab, reading stop and draft for the return trip to the same post.
const offPage = ref(false)
const presented = computed({
  get: () => open.value && !offPage.value,
  set(value: boolean) { if (!offPage.value) open.value = value }
})
// #ifdef H5
onHide(() => {
  if (uploader.value?.choosing || document.visibilityState === 'hidden') return
  offPage.value = true
  focus.value = false
  keyboardHeight.value = 0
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
  caret.value = undefined
  emojiOpen.value = false
  selection = { start: 0, end: 0 }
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
  readingStop.value = undefined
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
  offPage.value = false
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
    emojiOpen.value = focus.value = editing.value = false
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
// #ifdef APP-ANDROID && VUE3-VAPOR
import { createFrameScheduler } from '@mobile-core/frame-scheduler'
// The native textarea joins the window after the footer has been replaced.
// Defer the IME request until that frame, never past a dismissal or tab change.
const focusFrame = createFrameScheduler(() => {
  if (canFocusComposer()) focus.value = true
})
watch([open, editing, emojiOpen], () => focusFrame.cancel(), { flush: 'sync' })
onHide(focusFrame.cancel)
onScopeDispose(focusFrame.cancel)
// #endif
function canFocusComposer() {
  return editing.value && presented.value && enabled.value && !busy.value && !emojiOpen.value && !uploader.value?.choosing
}
async function focusComposer() {
  editing.value = true
  emojiOpen.value = false
  focus.value = false
  await nextTick()
  if (!canFocusComposer()) return
  // #ifdef APP-ANDROID && VUE3-VAPOR
  focusFrame.schedule()
  // #endif
  // #ifndef APP-ANDROID && VUE3-VAPOR
  focus.value = true
  // #endif
  // #ifdef H5
  const input = commentInput()
  input?.focus({ preventScroll: true })
  if (caret.value != null) input?.setSelectionRange(caret.value, caret.value)
  // #endif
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
function chooseMedia(source?: 'camera' | 'album') {
  if (busy.value || !open.value || uploader.value?.choosing || media.value.length >= 6 || !signedIn()) return
  actionError.value = notice.value = ''
  emojiOpen.value = focus.value = false
  uni.hideKeyboard()
  void uploader.value?.choose(source)
}
// #ifdef H5
function commentInput() {
  return document.getElementById(`${field}-input`) as HTMLTextAreaElement | null
    ?? document.getElementById(field)?.querySelector('textarea')
}
// #endif
function fieldEditing(active: boolean, position?: number) {
  if (active) {
    emojiOpen.value = false
    notice.value = ''
    return
  }
  focus.value = false
  // H5 retains a range selection on the textarea. Native blur can arrive
  // after the tray opens, and is the only source of its current insertion point.
  // #ifdef H5
  if (emojiOpen.value) return
  // #endif
  if (position != null) {
    caret.value = Math.min(draft.value.length, position)
    selection = { start: caret.value, end: caret.value }
  }
}
function showEmoji() {
  if (busy.value || !editing.value) return
  if (emojiOpen.value) {
    void focusComposer()
    return
  }
  const position = caret.value ?? draft.value.length
  selection = { start: position, end: position }
  // #ifdef H5
  const input = commentInput()
  if (input) selection = { start: input.selectionStart, end: input.selectionEnd }
  // #endif
  focus.value = false
  uni.hideKeyboard()
  keyboardHeight.value = 0
  emojiOpen.value = true
}
async function insertEmoji(emoji: string) {
  if (busy.value || !editing.value || !emojiOpen.value) return
  const text = draft.value.slice(0, selection.start) + emoji + draft.value.slice(selection.end)
  if (text.length > 500) {
    actionError.value = emojiLimitMessage
    return
  }
  const next = selection.start + emoji.length
  selection = { start: next, end: next }
  caret.value = next
  draft.value = text
  actionError.value = ''
  // #ifdef H5
  await nextTick()
  if (emojiOpen.value) commentInput()?.setSelectionRange(next, next)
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
      keyboardHeight.value = 0
      uni.hideKeyboard()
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
  <MobileBottomSheet v-model="presented" title="评论" close-label="关闭评论" root-portal content-insets :native-hosted="nativeHosted" :z-index="140"
    :hide-footer="!showComposer" :initial-snap="0.75" :snap="editorSnap" @update:snap="rememberStop"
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
      <view v-if="!editing || !reply" class="discussion-list__context">
        <DiscussionAvatar v-if="author" :person="author" :size="34" />
        <view class="discussion-list__source" :class="{ 'discussion-list__source--post': author }">
          <text v-if="author" class="discussion-list__author" :max-lines="1">{{ author.nickname }}</text>
          <text class="discussion-sheet__title muted" :class="{ 'discussion-sheet__title--editing': editing }"
            :max-lines="editing ? 1 : 2">{{ title }}</text>
        </view>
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
      <view v-else-if="!items.length && !error && !(editing && (editorRows > 2 || media.length || shortWindow || keyboardHeight))" class="discussion-empty" :class="{ 'discussion-empty--editing': editing }">
        <view v-if="!editing" class="discussion-empty__icon"><MobileIcon name="message" :size="30" color="var(--lake)" /></view>
        <text class="heading">{{ access?.enabled === false ? '评论区已关闭' : ownOnly ? '你还没有发表评论' : '还没有评论' }}</text>
        <text v-if="enabled && !editing" class="muted discussion-empty__hint">来聊聊你的垂钓经验吧</text>
      </view>
      <view v-for="(row, index) in rows" :key="row.item.id" class="discussion-row"
        :class="{ 'discussion-row--nested': row.nested, 'discussion-row--next': index > 0 && !row.nested }">
        <view v-if="row.hasNext" class="discussion-row__line" :class="{ 'discussion-row__line--root': !row.nested }" aria-hidden="true" />
        <view v-if="row.nested" class="discussion-row__branch" aria-hidden="true" />
        <DiscussionComment :item="row.item" :nested="row.nested" :root-id="row.root" :author-id="author?.id"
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
        <MobileAction v-if="row.more" class="discussion-expand" variant="link" :aria-expanded="expanded.includes(row.root)" @click="toggleThread(row.root)">
          <text class="discussion-expand__label">{{ expanded.includes(row.root) ? '收起回复' : '展开其余 ' + row.more + ' 条回复' }}</text>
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
      <view v-if="showComposer" class="discussion-composer" :class="{ 'discussion-composer--emoji': emojiOpen, 'discussion-composer--constrained': shortWindow || keyboardHeight > 0 }">
        <view v-if="access?.enabled && !enabled" class="discussion-sheet__notice"><text class="muted">当前仅可查看评论</text></view>
        <MobileAction v-else-if="enabled && !editing" class="discussion-write" @click="beginComment">
          <MobileIcon name="message" :size="18" color="var(--reed)" />
          <text class="discussion-write__text">{{ reply && !replyTarget ? '回复对象待确认' : draft || (reply ? '回复 ' + replyName : media.length ? '[附件]' : '写评论…') }}</text>
          <text v-if="!auth.signedIn" class="discussion-write__login">登录</text>
        </MobileAction>
        <MobileCommentComposer v-else-if="enabled && editing" :busy="busy && !confirmOpen" :disabled="busy" :send-disabled="!canSend"
          :show-reply="!!reply" :show-meta="!!(draft.length || media.length)"
          :metadata="draft.length ? [draft.length + '/500'] : ['附件 ' + media.length + '/6']"
          :send-text="reply ? '回复' : '发送'"
          :media-disabled="uploader?.choosing || media.length >= 6" :show-camera="showCamera" :attachment-label="isPost ? '添加图片 / 视频' : '添加图片'"
          :send-label="reply ? '发表回复' : '发表评论'" :emoji-open="emojiOpen" :emoji-trigger-id="emojiTrigger"
          @camera="chooseMedia('camera')" @media="chooseMedia(showCamera ? 'album' : undefined)" @emoji="showEmoji" @send="submit">
          <template #reply>
            <view v-if="reply" class="discussion-list__reply">
              <text v-if="!replyTarget" class="discussion-list__excerpt">回复对象待确认</text>
              <text v-else class="discussion-list__excerpt" :max-lines="1">回复 <text class="discussion-list__target">{{ replyName }}</text> · {{ replyTarget.body || '[附件]' }}</text>
              <MobileAction class="text-action" :disabled="busy" @click="cancelReply">取消回复</MobileAction>
            </view>
          </template>
          <MobileField v-model="draft" :field="field" :show-label="false" :label="reply ? '回复 ' + replyName : '写一条评论'" multiline :focus="focus"
            plain centered-multiline no-bottom-space :adjust-position="false"
            :multiline-min-height="inputHeight" :multiline-rows="editorRows" :multiline-cursor="caret"
            @linechange="editorLines = $event" @editing="fieldEditing" @keyboard="keyboardHeight = $event"
            :maxlength="500" :disabled="busy" :placeholder="reply ? '写一条回复…' : '写一条评论…'" />
          <template #attachments>
            <MobileMediaUploader v-if="auth.signedIn" ref="uploader" v-model="media" :scope="`${auth.context}:${target}`" :active="open"
              :accept="isPost ? ['image','video'] : ['image']" :limit="6" :upload-image="uploadPhoto" :upload-video="uploadVideo"
              :media-picker="isPost ? chooseCommentMedia : undefined" :camera-picker="chooseCommentCamera"
              :error-text="errorText" :recovery="photoUploadRecovery" :disabled="busy" compact hide-add-button
              @change="actionError = ''" />
          </template>
        </MobileCommentComposer>
        <MobileEmojiPicker v-if="enabled && editing" v-model="emojiOpen" inline :disabled="busy"
          :grid-height="emojiGridHeight" :trigger-id="emojiTrigger" @select="insertEmoji" />
        <text v-if="notice && !editing" class="caption discussion-notice" role="status">{{ notice }}</text>
        <text v-if="actionError && !confirmOpen" class="error" role="alert">{{ actionError }}</text>
      </view>
    </template>
    <template #overlay>
      <ContentReportAction v-if="reporting?.author" ref="reportAction" :id="reporting.id" type="comment" :owner="reporting.author.id" hide-trigger />
      <MobileConfirmDialog v-model="confirmOpen" title="删除这条评论？" message="删除后无法恢复。"
        confirm-text="删除评论" busy-text="正在删除…" keep-open-on-confirm :busy="busy" @confirm="remove">
        <text v-if="actionError" class="error" role="alert">{{ actionError }}</text>
      </MobileConfirmDialog>
    </template>
  </MobileBottomSheet>
</template>

<style scoped>
.discussion-tabs { flex: 1; min-width: 0; }
.discussion-expand__label { color: var(--lake); font-size: var(--fishing-label-size); font-weight: 600; }
.discussion-management { color: var(--reed); font-size: var(--fishing-label-size); }
.discussion-list { padding: 0 16px 12px; min-width: 0; }
/* #ifdef H5 */
.discussion-list { padding-inline: var(--sheet-left, 16px) var(--sheet-right, 16px); }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.discussion-list {
  padding-left: var(--sheet-left, 16px);
  padding-right: var(--sheet-right, 16px);
}
/* #endif */
.discussion-list__context { display: flex; flex-direction: row; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--line); }
.discussion-list__source { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.discussion-list__source--post { margin-left: 10px; }
.discussion-list__author { font-weight: 650; font-size: var(--fishing-label-size); color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-bottom: 2px; }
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
.discussion-sheet__title { min-width: 0; overflow: hidden; overflow-wrap: anywhere; text-overflow: ellipsis;
  /* #ifndef APP && VUE3-VAPOR */
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  /* #endif */
}
/* #ifndef APP && VUE3-VAPOR */
.discussion-sheet__title--editing { display: block; white-space: nowrap; }
/* #endif */
.discussion-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 26px 16px; text-align: center; }
/* The expanded composer stays open after dismissing the emoji picker. */
.discussion-empty--editing { padding: 12px 16px; }
.discussion-empty__hint { margin-top: 6px; }
.discussion-empty__icon { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-bottom: 6px; }
.discussion-row { position: relative; min-width: 0; }
.discussion-row--nested { padding-left: 46px; }
.discussion-row__line, .discussion-row__branch {
  position: absolute;
  top: 0;
  left: 17px;
  width: 0;
  border-left: 2px solid var(--line);
  pointer-events: none;
}
.discussion-row__line { bottom: 0; }
.discussion-row__line--root { top: 54px; }
.discussion-row__branch {
  height: 26px;
  width: 22px;
  border-bottom: 2px solid var(--line);
  border-bottom-left-radius: 14px;
}
.discussion-row--next { border-top: 1px solid var(--line); }
.discussion-composer { display: flex; flex-direction: column; min-width: 0; }
.discussion-write__text { flex: 1; min-width: 0; margin-left: 8px; color: var(--reed); text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.discussion-write__login { color: var(--lake); font-weight: 600; font-size: var(--fishing-label-size); }
.discussion-sheet__notice { display: flex; align-items: center; justify-content: center; }
.discussion-sheet__notice, .discussion-notice { text-align: center; padding: 8px; }
.discussion-list__reply {
  display: flex;
  flex-direction: row;
  align-items: center;
  min-width: 0;
}
.discussion-list__excerpt {
  min-width: 0;
  flex: 1;
  margin-right: 8px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--reed);
  font-size: var(--fishing-label-size);
}
.discussion-list__target { color: var(--lake); font-weight: 600; }
.discussion-composer {
  box-sizing: border-box;
  padding: 2px;
}
/* #ifndef APP && VUE3-VAPOR */
.discussion-composer--constrained {
  max-height: 46vh;
  max-height: min(46vh, calc(var(--mobile-sheet-viewport-height, 100dvh) * .50));
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
}
/* #endif */
/* #ifdef H5 */
.discussion-composer--emoji { max-height: calc(var(--mobile-sheet-viewport-height, 100dvh) * .70); }
.discussion-composer--emoji:not(.discussion-composer--constrained) { max-height: none; }
.discussion-composer::-webkit-scrollbar { display: none; }
/* #endif */
.discussion-list__end { display: block; height: 1px; }
</style>
