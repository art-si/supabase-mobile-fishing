<script setup lang="ts">
import { notificationTabs as notificationSections, reminderOptions } from '@/services/dictionaries'

import { computed, ref, watch } from 'vue'
import { onLoad, onReachBottom } from '@dcloudio/uni-app'
import FishingShell from '@/components/FishingShell.vue'
import DiscussionAvatar from '@/components/DiscussionAvatar.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import FishingEmptyState from '@/components/FishingEmptyState.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileActionPair from '@mobile-core/components/MobileActionPair.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import { usePageActivity } from '@mobile-core/page-activity'
import { useListRefresh } from '@/composables/useListRefresh'
import { useAuthStore } from '@/stores/auth'
// #ifdef APP && VUE3-VAPOR
import { useAppearanceStore } from '@/stores/appearance'
// #endif
import { appForeground } from '@/services/app-activity'
import { onSocialUpdate } from '@/services/live-updates'
import { notifications } from '@/services/notifications'
import { isTransientRequestError } from '@/services/http'
import { errorText, relativeTime } from '@/domain/rules'
import {
  notificationCount,
  notificationUrl,
  hasNewNotification,
  refreshNotifications,
  type NotificationCategory,
  type NotificationCounts,
  type NotificationPreferences,
  type NotificationPage,
  type NotificationRefresh,
  type InboxNotification
} from '@/domain/notifications'

const auth = useAuthStore(),
  category = ref<NotificationCategory>('interaction')
// #ifdef APP && VUE3-VAPOR
const appearance = useAppearanceStore()
// #endif
const inboxTitleStyle = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  return { color: appearance.palette.discussionName }
  // #endif
})
const items = ref<InboxNotification[]>([]),
  next = ref<string | null>(null)
const summary = ref<NotificationCounts | null>(null)
const preferences = ref<NotificationPreferences | null>(null),
  savingPreference = ref<keyof NotificationPreferences>(),
  settingsOpen = ref(false)
const operation = ref(''),
  error = ref(''),
  errorTitle = ref('通知未能更新'),
  moreError = ref(''),
  status = ref(''),
  hasNew = ref(false)
const unread = computed(() => items.value.some((item) => !item.read && item.available))
const busy = computed(() => !!operation.value && operation.value !== 'refresh')
const pendingPreference = computed(() => operation.value === 'preference' ? savingPreference.value : undefined)
let active = false,
  version = 0,
  showSettings = false,
  firstId: string | undefined
let poll: ReturnType<typeof setInterval> | undefined, stopLive: (() => void) | undefined
onReachBottom(() => {
  if (!error.value && !moreError.value && !settingsOpen.value) void load(true)
})
useListRefresh(async () => {
  version++; operation.value = ''
  await load()
}, () => !settingsOpen.value && (!operation.value || ['page', 'more', 'refresh'].includes(operation.value)))
function clearPage() {
  version++
  items.value = []
  next.value = null
  firstId = undefined
  operation.value = ''
  error.value = ''
  errorTitle.value = '通知未能更新'
  moreError.value = ''
  status.value = ''
  hasNew.value = false
}
function clear() {
  clearPage()
  summary.value = null
  preferences.value = null
}
async function run(name: string, task: (current: () => boolean) => Promise<void>) {
  if (operation.value === 'refresh' && name !== 'refresh') {
    version++
    operation.value = ''
  }
  if (!active || !auth.signedIn || operation.value) return
  const currentVersion = version
  operation.value = name
  error.value = ''
  if (name === 'more' || name === 'page') moreError.value = ''
  const current = () => active && currentVersion === version
  try {
    await task(current)
  } catch (e) {
    if (!current()) return
    if (name === 'more' && isTransientRequestError(e)) {
      moreError.value = errorText(e)
      return
    }
    // Never leave private previews on screen after reauthorization fails.
    items.value = []
    next.value = null
    firstId = undefined
    hasNew.value = false
    moreError.value = ''
    summary.value = null
    preferences.value = null
    status.value = ''
    errorTitle.value = name === 'preference' ? '设置未能确认' : '通知未能更新'
    error.value = name === 'preference' && isTransientRequestError(e)
      ? '保存结果未知。重试只读取当前设置。'
      : errorText(e)
  } finally {
    if (current()) operation.value = ''
  }
}
async function load(more = false) {
  if (more && !next.value) return
  await run(more ? 'more' : 'page', async (current) => {
    const [result, prefs] = await Promise.all([
      notifications<NotificationPage>('page', {
        category: category.value,
        cursor: more ? next.value : null
      }),
      notifications<NotificationPreferences>('preferences')
    ])
    if (!current()) return
    const merged = more ? [...items.value, ...result.items] : result.items
    items.value = merged.filter(
      (item, index) => merged.findIndex((other) => other.id === item.id) === index
    )
    next.value = result.next
    summary.value = result.summary
    preferences.value = prefs
    if (!more) {
      const showLatest = hasNewNotification(result.items[0]?.id ?? null, firstId) && !!firstId
      firstId = result.items[0]?.id
      hasNew.value = false
      status.value = ''
      if (showLatest && !settingsOpen.value) uni.pageScrollTo({ scrollTop: 0, duration: 0 })
    }
  })
}
const notificationBatchSize = 200

async function refresh(markRead = false) {
  if (error.value) return
  await run(markRead ? 'read' : 'refresh', async (current) => {
    const section = category.value
    const ids = items.value.map(item => item.id)
    const action = markRead ? 'mark_read' : 'refresh'
    const [result, prefs] = await Promise.all([
      notifications<NotificationRefresh>(action, { category: section, ids: ids.slice(0, notificationBatchSize) }),
      notifications<NotificationPreferences>('preferences')
    ])
    if (!current()) return
    for (let offset = notificationBatchSize; offset < ids.length; offset += notificationBatchSize) {
      const part = await notifications<NotificationRefresh>(action, { category: section, ids: ids.slice(offset, offset + notificationBatchSize) })
      if (!current()) return
      result.items.push(...part.items)
      result.summary = part.summary
      result.latest = part.latest
    }
    items.value = refreshNotifications(items.value, result.items)
    summary.value = result.summary
    preferences.value = prefs
    hasNew.value = hasNewNotification(result.latest, firstId)
    if (markRead) status.value = hasNew.value ? '已将当前列表中的通知标为已读，刷新可查看新通知。' : '已将当前列表中的通知标为已读。'
  })
}
async function open(item: InboxNotification) {
  await run('open', async (current) => {
    const fresh = await notifications<InboxNotification>('open', { id: item.id })
    if (!current()) return
    // Summary counts stop at 100. Keep “99+” until a fresh server count arrives.
    if (!item.read && (fresh.read || !fresh.available) && summary.value && summary.value[category.value] < 100) {
      summary.value[category.value] = Math.max(0, summary.value[category.value] - 1)
    }
    items.value = items.value.map((row) => (row.id === fresh.id ? fresh : row))
    const url = notificationUrl(fresh)
    if (!url) {
      status.value = '这条通知对应的内容已不可见。'
      return
    }
    uni.navigateTo({
      url,
      fail: () => {
        if (current()) error.value = '页面未能打开，请重试'
      }
    })
  })
}
async function toggleReminder(key: keyof NotificationPreferences) {
  if (!preferences.value) return
  const enabled = !preferences.value[key]
  status.value = ''
  await run('preference', async (current) => {
    savingPreference.value = key
    const result = await notifications<NotificationPreferences>('set_preference', { key, enabled })
    if (!current()) return
    preferences.value = result
    if (!settingsOpen.value) status.value = `${key === 'likes' ? '点赞' : '评论与回复'}提醒已${result[key] ? '开启' : '关闭'}`
  })
}
function change(value: NotificationCategory) {
  if (category.value === value) return
  category.value = value
  clearPage()
  void load()
}
function start() {
  active = true
  clear()
  if (showSettings && auth.signedIn) {
    settingsOpen.value = true
    showSettings = false
  }
  void load()
  stopLive = onSocialUpdate(() => void refresh())
  poll = setInterval(() => void refresh(), 10000)
}
function stop() {
  active = false
  stopLive?.()
  stopLive = undefined
  clearInterval(poll)
  poll = undefined
  settingsOpen.value = false
  clear()
}
usePageActivity(appForeground, start, stop)
watch(
  () => auth.context,
  () => {
    settingsOpen.value = false
    clear()
    if (active) void load()
  },
  { flush: 'sync' }
)
onLoad((options) => {
  showSettings = options?.settings === '1'
})
</script>
<template>
  <FishingShell title="通知" back>
    <view class="fishing-content notification-content stack">
      <FishingEmptyState show-actions
        v-if="!auth.signedIn"
        icon="message"
        title="登录后查看通知"
        description="点赞、评论和处理结果仅你可见。"
      >
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
      <template v-else>
        <MobileSegmented
          label="通知分类"
          :model-value="category"
          :options="notificationSections"
          @update:model-value="change"
        />
        <view class="row row--between row--wrap notification-toolbar">
          <text class="muted"
            >{{ category === 'interaction' ? '互动' : '系统' }}{{ summary ? ` · ${notificationCount(summary[category])} 条未读` : '' }}</text
          >
          <MobileAction class="text-action" @click="settingsOpen = true">通知设置</MobileAction>
        </view>
        <view v-if="hasNew" class="mobile-stack-item" role="status" aria-live="polite">
          <MobileAction class="secondary" block :disabled="busy" @click="load()">有新通知，刷新查看</MobileAction>
        </view>
        <MobileLoadError v-if="error && !settingsOpen" class="mobile-stack-item" :title="errorTitle" :message="error" @retry="load()" />
        <MobileSkeleton
          v-if="operation === 'page' && !items.length"
          class="mobile-stack-item"
          :class="{ 'fishing-person-loading': category === 'interaction' }"
          :row="category === 'interaction' ? 'icon' : 'text'"
          label="正在读取通知…"
        />
        <view v-if="items.length" class="panel inbox-list mobile-stack-item">
          <template v-for="(item, index) in items" :key="item.id">
            <MobileAction
              v-if="item.available"
              class="inbox-row list-row list-row--inset-minimum"
              :class="{ 'list-row--last': index === items.length - 1 }"
              :disabled="busy"
              @click="open(item)"
            >
              <DiscussionAvatar v-if="item.actor && item.category === 'interaction'" :person="item.actor" />
              <view class="grow stack stack--tight inbox-row__body"
                :class="{ 'inbox-row__body--with-avatar': !!item.actor && item.category === 'interaction' }">
                <text class="name inbox-title inbox-text" :style="inboxTitleStyle">{{ item.title }}</text>
                <text class="muted inbox-text inbox-preview mobile-stack-item--tight">{{ item.preview }}</text>
                <view class="row row--wrap mobile-stack-item--tight inbox-meta">
                  <text v-if="!item.read" class="inbox-unread">未读</text>
                  <text class="caption">{{ relativeTime(item.created_at) }}</text>
                </view>
              </view>
              <MobileIcon name="chevron" :size="16" />
            </MobileAction>
            <view v-else class="inbox-row list-row list-row--inset-minimum" :class="{ 'list-row--last': index === items.length - 1 }">
              <view class="stack stack--tight"
                ><text class="caption">{{ relativeTime(item.created_at) }}</text
                ><text class="name inbox-title mobile-stack-item--tight" :style="inboxTitleStyle">内容已不可见</text
                ><text class="muted mobile-stack-item--tight">内容或关系已变化，不再展示原信息。</text></view
              >
            </view>
          </template>
        </view>
        <FishingEmptyState
          v-else-if="!error && !hasNew && !next && operation !== 'page' && operation !== 'more'"
          class="mobile-stack-item"
          icon="message"
          :title="category === 'interaction' ? '还没有互动通知' : '还没有系统通知'"
          :description="
            category === 'interaction'
              ? '新的点赞、评论和回复会出现在这里。'
              : '内容审核、社区举报和禁钓提醒的处理结果会出现在这里。'
          "
        />
        <MobileActionPair v-if="!error && (items.length || (!hasNew && !busy))" class="mobile-stack-item" :single="!unread">
          <template #leading>
            <MobileAction class="text-action inbox-footer-action" block :disabled="busy" @click="load()">
              <text class="inbox-footer-label">刷新通知</text>
            </MobileAction>
          </template>
          <template #trailing>
            <MobileAction class="text-action inbox-footer-action" block :disabled="busy" @click="refresh(true)">
              <text class="inbox-footer-label">已显示的标为已读</text>
            </MobileAction>
          </template>
        </MobileActionPair>
        <MobileListFooter class="mobile-stack-item" :loading="operation === 'more'" :error="moreError"
          :can-load-more="!!next && !busy && !error && !settingsOpen"
          :finished="!next && !busy && !error" :count="items.length"
          loading-label="正在加载更早的通知…" more-text="加载更早的通知"
          error-title="更早的通知暂未加载" @more="load(true)" />
        <text
          v-if="status && !settingsOpen"
          class="caption mobile-stack-item"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          >{{ status }}</text
        >
        <text class="caption mobile-stack-item"
          >站内通知，暂不提供离线推送。处理结果记录当时的决定，打开后以内容当前状态为准。</text
        >
      </template>
    </view>
    <MobileBottomSheet v-model="settingsOpen" title="通知设置" close-label="关闭通知设置">
      <view class="notification-settings stack">
        <view v-if="preferences">
          <MobileAction
            v-for="option in reminderOptions" :key="option.key"
            class="list-row list-row--inset-minimum" :class="{ 'list-row--last': option.key === 'comments' }"
            :aria-label="option.label"
            :aria-pressed="preferences[option.key]"
            :aria-busy="pendingPreference === option.key"
            :style="pendingPreference === option.key ? { opacity: 1 } : undefined"
            :disabled="busy"
            @click="toggleReminder(option.key)"
          >
            <text class="grow menu-label">{{ option.label }}</text>
            <text class="caption" role="status" aria-live="polite">{{ pendingPreference === option.key ? '保存中' : preferences[option.key] ? '已开启' : '已关闭' }}</text>
            <view class="notification-toggle" :class="{ 'notification-toggle--on': preferences[option.key] }" aria-hidden="true">
              <view class="notification-toggle__thumb" />
            </view>
          </MobileAction>
        </view>
        <MobileLoadError v-else-if="error" :title="errorTitle" :message="error" @retry="load()" />
        <MobileSkeleton v-else bare row="text" label="正在读取设置…" />
        <text v-if="!error" class="muted mobile-stack-item">仅影响之后的站内互动提醒。已有通知、审核和举报结果会保留。</text>
      </view>
    </MobileBottomSheet>
  </FishingShell>
</template>
<style scoped>
.inbox-list {
  padding-top: 0;
  padding-bottom: 0;
}
.notification-settings {
  padding: 16px var(--mobile-workspace-inset, 16px) 24px;
}
.notification-toggle {
  display: flex;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  width: 44px;
  height: 26px;
  padding: 3px;
  box-sizing: border-box;
  border-radius: 13px;
  background-color: var(--reed);
}
.notification-toggle--on {
  justify-content: flex-end;
  background-color: var(--lake);
}
.notification-toggle__thumb {
  width: 20px;
  height: 20px;
  border-radius: 10px;
  background-color: var(--paper);
}
/* #ifndef APP && VUE3-VAPOR */
/* These notification rows use this app's semantic surfaces even while disabled;
   uni-app's default button fill is a light surface in both appearances. */
.notification-content :deep(.mobile-action.text-action.mobile-action--disabled),
.notification-content :deep(.mobile-action.inbox-row.mobile-action--disabled),
.notification-settings :deep(.mobile-action.list-row.mobile-action--disabled) {
  background: transparent;
  color: var(--reed);
}
.notification-content :deep(.mobile-action.secondary.mobile-action--disabled) {
  background: var(--lake-soft);
  color: var(--lake);
}
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
/* Match the 12px Web flex gap on each side of the text column. */
.inbox-row__body { margin-right: 12px; }
.inbox-row__body--with-avatar { margin-left: 12px; }
.inbox-footer-action { align-items: center; justify-content: center; }
.inbox-footer-label { color: var(--lake); font-size: var(--fishing-action-size, 14px); text-align: center; }
/* #endif */
.inbox-row__body .inbox-title { color: var(--discussion-name); font-weight: 650; }
/* #ifndef APP && VUE3-VAPOR */
.inbox-meta { gap: 8px; }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.inbox-unread { margin-right: 8px; }
/* #endif */
.inbox-row__body .inbox-preview { font-size: var(--fishing-text-size, 15px); color: var(--ink); }
.notification-toolbar { min-height: 48px; }
/* #ifndef APP && VUE3-VAPOR */
.notification-content .notification-toolbar {
  margin-block: -8px;
}
.inbox-list :deep(.mobile-action.inbox-row) { align-items: flex-start; }
/* #endif */
.inbox-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.inbox-unread {
  font-size: var(--fishing-caption-size);
  font-weight: 650;
  color: var(--lake);
  background-color: var(--lake-soft);
  border-radius: 6px;
  padding: 2px 6px;
  line-height: 1.4;
}
</style>
