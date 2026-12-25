<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { useSceneMotion } from '@mobile-core/native-motion'
import { computed, ref, nextTick, onMounted, watch } from 'vue'
import { onHide, onLoad, onPageScroll, onReachBottom, onShow, onUnload } from '@dcloudio/uni-app'
import FishingShell from '@/components/FishingShell.vue'
import FishingPrimaryNav from '@/components/FishingPrimaryNav.vue'
import FeedView from '@/components/FeedView.vue'
import SpotsView from '@/components/SpotsView.vue'
import MineView from '@/components/MineView.vue'
import { appForeground } from '@/services/app-activity'
import { homeTabs, reportEnter, reportsRoute, takeHomeTab } from '@/services/primary-navigation'
import { useAuthStore } from '@/stores/auth'
import { usePageActivity } from '@mobile-core/page-activity'
import { useListRefresh } from '@/composables/useListRefresh'
type Tab = (typeof homeTabs)[number]
const active = ref<Tab>('feed')
const keyboardOpen = ref(false)
function searchKeyboard(tab: Tab, height: number) {
  if (active.value === tab) keyboardOpen.value = height > 0
}
onHide(() => { keyboardOpen.value = false })
const visited = ref<Partial<Record<Tab, boolean>>>({ feed: true })
const auth = useAuthStore()
// #ifdef APP-ANDROID && VUE3-VAPOR
import { provide, shallowRef } from 'vue'
import CommentsSheet from '@/components/CommentsSheet.vue'
import { entryPrivacyReady } from '@/services/entry-privacy'
import { postCaption } from '@/domain/composition'
import { feedCommentsKey, type FeedComments } from '@/services/feed-comments'

// Android Vapor misses fixed layers added after the privacy gate closes.
// Replace only the initial gated page and keep its requested tab.
onMounted(() => {
  if (entryPrivacyReady.value) return
  watch(entryPrivacyReady, ready => {
    if (ready && getCurrentPages().at(-1)?.route === 'pages/home/index') {
      uni.redirectTo({ url: `/pages/home/index?tab=${active.value}` })
    }
  }, { once: true })
})

// A rebuilt Vapor list item is not a stable owner for a native fixed layer.
const discussion = shallowRef<FeedComments>()
const commentsOpen = ref(false)
provide(feedCommentsKey, request => {
  discussion.value = request
  commentsOpen.value = true
})
watch([active, () => auth.context], () => {
  commentsOpen.value = false
  discussion.value = undefined
})
// #endif
const titles: Record<Tab, string> = {
  feed: '钓友集',
  spots: '找钓位',
  mine: '我的'
}
const title = computed(() => titles[active.value])
const feed = ref<InstanceType<typeof FeedView>>(),
  spots = ref<InstanceType<typeof SpotsView>>(),
  mine = ref<InstanceType<typeof MineView>>()
let positions: Partial<Record<Tab, number>> = {}
let scrollTop = 0
let switchVersion = 0
let restoring = false
let reportsOpen = false
onPageScroll((event) => {
  if (!restoring) scrollTop = event.scrollTop
})
onReachBottom(() => {
  if (restoring) return
  if (active.value === 'feed') feed.value?.reachBottom()
  if (active.value === 'spots') spots.value?.reachBottom()
})
watch(
  () => auth.context,
  () => { positions = {} }
)

function rememberPosition() {
  if (restoring) return
  // #ifdef H5
  scrollTop = window.scrollY
  // #endif
  positions[active.value] = scrollTop
}

function openReports() {
  if (reportsOpen) return
  rememberPosition()
  reportsOpen = true
  uni.navigateTo({
    url: reportsRoute,
    ...reportEnter,
    fail: () => {
      reportsOpen = false
      showMobileNotice({ title: '暂时无法打开举报页面，请重试', icon: 'none' })
    }
  })
}

async function change(tab: string, remember = true) {
  if (tab === 'reports' || tab === 'messages') {
    openReports()
    return
  }
  const target = homeTabs.find((item) => item === tab)
  if (!target || target === active.value) return
  if (remember) rememberPosition()
  visited.value[target] = true
  keyboardOpen.value = false
  active.value = target
  // Keep loaded pages and pagination on tab changes. Pull-to-refresh, page
  // activity and account changes still own network updates.
  if (target === 'spots') spots.value?.rememberCity()
  // #ifdef H5
  await writeHomeTabUrl(target)
  if (active.value !== target) return
  // #endif
  await restorePosition(target)
}

async function restorePosition(target: Tab) {
  const current = ++switchVersion
  restoring = true
  await nextTick()
  if (current !== switchVersion) return
  // #ifdef H5
  // Let the browser clamp the offset. Uni's zero-duration scroll reads
  // clientHeight and scrollHeight synchronously after each panel change.
  scrollTop = positions[target] ?? 0
  window.scrollTo(0, scrollTop)
  restoring = false
  // #endif
  // #ifndef H5
  uni.pageScrollTo({
    scrollTop: positions[target] ?? 0,
    duration: 0,
    complete: () => {
      if (current !== switchVersion) return
      restoring = false
      scrollTop = positions[target] ?? 0
    }
  })
  // #endif
}
// Same-page hash links do not re-run Uni's onLoad. Keep deep links and browser
// history aligned with the selected tab without remounting the whole app.
// #ifdef H5
type HomeQuery = Record<string, string | null | (string | null)[]>
type HomeRouter = {
  currentRoute: { value: { meta: { route?: string }; path: string; query: HomeQuery } }
  replace(location: { path: string; query: HomeQuery }): Promise<unknown>
}
async function writeHomeTabUrl(tab: Tab) {
  const router = (getApp() as unknown as { $router?: HomeRouter }).$router
  const route = router?.currentRoute.value
  if (!router || route?.meta.route !== 'pages/home/index') return
  const path = '/pages/home/index'
  if (route.path === path && route.query.tab === tab) return
  // Keep the router's history state in sync. The next navigateTo would otherwise
  // rewrite this entry to its previous path (often "#/") before pushing.
  await router.replace({ path, query: { ...route.query, tab } })
}
function syncRouteTab(event: HashChangeEvent) {
  const [path, query] = window.location.hash.slice(1).split('?')
  if (path !== '/pages/home/index' && path !== '/') return
  const tab = new URLSearchParams(query).get('tab')
  const previousPath = new URL(event.oldURL).hash.split('?')[0]
  if (!tab && previousPath !== '#/pages/home/index') {
    // Uni may restore the original home URL on back, before the tab was selected.
    if (active.value !== 'feed') void writeHomeTabUrl(active.value)
    return
  }
  const target = tab || 'feed'
  if (target !== active.value) void change(target)
}
onMounted(() => window.addEventListener('hashchange', syncRouteTab))
onUnload(() => window.removeEventListener('hashchange', syncRouteTab))
// #endif
function refresh() {
  return ({ feed: feed.value, spots: spots.value, mine: mine.value })[
    active.value
  ]?.refresh()
}
useListRefresh(refresh, () => !restoring)
onLoad((options) => {
  if (options?.tab === 'reports' || options?.tab === 'messages') {
    uni.redirectTo({ url: reportsRoute })
    return
  }
  active.value = homeTabs.find((item) => item === options?.tab) ?? 'feed'
  visited.value = { [active.value]: true }
})
onShow(() => {
  const target = takeHomeTab()
  const fromReports = reportsOpen
  reportsOpen = false
  if (target && target !== active.value) void change(target, false)
  else if (fromReports) void restorePosition(active.value)
  // #ifdef H5
  if (active.value === 'mine') void mine.value?.restoreSettingsFocus()
  // #endif
})
usePageActivity(appForeground, refresh, () => {})
const sceneMotion = useSceneMotion(() => active.value, 'fade')
</script>
<template>
  <FishingShell
    :title="title"
    tabbed
    :action="active === 'feed' ? '记录鱼情' : active === 'spots' ? '新增钓位' : undefined"
    @action="
      uni.navigateTo({ url: active === 'spots' ? '/pages/spot/create' : '/pages/post/compose' })
    "
  >
    <view :style="sceneMotion" class="fishing-content mobile-scene-fade">
      <!-- #ifdef APP && VUE3-VAPOR -->
      <!-- Keep each tab's query/data instance, but recreate native descendants
           after returning from a hidden tab. Hidden Vapor lists can retain
           measured children without painting updated cards. -->
      <FeedView v-if="visited.feed" ref="feed" :panel-visible="active === 'feed'" @keyboard="searchKeyboard('feed', $event)" />
      <SpotsView v-if="visited.spots" ref="spots" :panel-visible="active === 'spots'" @keyboard="searchKeyboard('spots', $event)" />
      <MineView v-if="visited.mine" ref="mine" :panel-visible="active === 'mine'" />
      <!-- #endif -->
      <!-- #ifndef APP && VUE3-VAPOR -->
      <view v-if="visited.feed" v-show="active === 'feed'"><FeedView ref="feed" @keyboard="searchKeyboard('feed', $event)" /></view>
      <view v-if="visited.spots" v-show="active === 'spots'"><SpotsView ref="spots" @keyboard="searchKeyboard('spots', $event)" /></view>
      <view v-if="visited.mine" v-show="active === 'mine'"><MineView ref="mine" /></view>
      <!-- #endif -->
    </view>
    <!-- #ifdef APP-ANDROID && VUE3-VAPOR -->
    <template #overlay>
      <FishingPrimaryNav v-if="!keyboardOpen" :active="active" @navigate="change" />
      <!-- Keep the host mounted before the first native overlay is inserted. -->
      <CommentsSheet v-model="commentsOpen" native-hosted
        :target="discussion ? 'post:' + discussion.post.id : ''" :private-post="discussion?.post.audience === 'private'"
        :title="discussion ? postCaption(discussion.post) : ''" :likes="discussion?.post.like_count"
        :author-id="discussion?.post.author.id" @count="discussion?.onCount($event)" />
    </template>
    <!-- #endif -->
    <!-- #ifndef APP-ANDROID && VUE3-VAPOR -->
    <FishingPrimaryNav v-if="!keyboardOpen" :active="active" @navigate="change" />
    <!-- #endif -->
  </FishingShell>
</template>
