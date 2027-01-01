<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { tabNavigationFailed, useTabPanels } from '@mobile-core/native-motion'
import { computed, ref, nextTick, onMounted, watch } from 'vue'
import { onHide, onLoad, onPageScroll, onReachBottom, onShow, onUnload } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingPrimaryNav from '@/components/layout/FishingPrimaryNav/index.vue'
import FeedView from '@/components/posts/FeedView/index.vue'
import SpotsView from '@/components/spots/SpotsView/index.vue'
import MineView from '@/components/account/MineView/index.vue'
import { appForeground } from '@/stores/entry/app-activity'
import { homeTabs, reportEnter, reportsRoute, takeHomeTab } from '@/utils/navigation/primary-navigation'
import { useAuthStore } from '@/stores/auth'
import { usePageActivity } from '@mobile-core/page-activity'
import { useListRefresh } from '@/composables/lists/useListRefresh'
import { useNativeEntryOverlay } from '@mobile-core/use-native-entry-overlay'
import { entryPrivacyReady } from '@/stores/entry/entry-privacy'
// #ifdef APP && VUE3-VAPOR
import { onBackPress } from '@dcloudio/uni-app'
import { usePageCovers } from '@mobile-core/overlay-identity'
import WaterReportPanel from '../../components/reports/WaterReportPanel/index.vue'
const reports = ref<InstanceType<typeof WaterReportPanel>>()
const shown = ref(true)
const covers = usePageCovers()
let returnTab: (typeof homeTabs)[number] = 'feed'
// #endif
const panelsInHome = [
  ...homeTabs,
  // #ifdef APP && VUE3-VAPOR
  'reports',
  // #endif
] as const
type Tab = (typeof panelsInHome)[number]
const active = ref<Tab>('feed')
const keyboardOpen = ref(false)
function searchKeyboard(tab: Tab, height: number) {
  if (active.value === tab) keyboardOpen.value = height > 0
}
onHide(() => { keyboardOpen.value = false })
const visited = ref<Partial<Record<Tab, boolean>>>({ feed: true })
const auth = useAuthStore()
// Android replaces the privacy page after consent. The outgoing page must
// not mount native lists and glass controls while their host is being destroyed.
const homeReady = useNativeEntryOverlay(entryPrivacyReady, () => `/pages/home/index?tab=${active.value}`)
// #ifdef APP-ANDROID && VUE3-VAPOR
import { provide, shallowRef } from 'vue'
import CommentsSheet from '@/components/discussion/CommentsSheet/index.vue'
import { postCaption } from '@/utils/content/composition'
import { feedCommentsKey, type FeedComments } from '@/utils/events/feed-comments'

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
  // #ifdef APP && VUE3-VAPOR
  reports: '举报',
  // #endif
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
// #ifdef H5
// Reports is a route on the web, but a tab on Vapor. Returning from that
// tab must not replace a paginated list with its first page.
let keepReportList = false
watch([appForeground, () => auth.context], () => { keepReportList = false }, { flush: 'sync' })
// #endif
onPageScroll((event) => {
  if (!restoring) scrollTop = event.scrollTop
})
onReachBottom(() => {
  if (restoring) return
  if (active.value === 'feed') feed.value?.reachBottom()
  if (active.value === 'spots') spots.value?.reachBottom()
  // #ifdef APP && VUE3-VAPOR
  if (active.value === 'reports') reports.value?.reachBottom()
  // #endif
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

// #ifndef APP && VUE3-VAPOR
function openReports() {
  if (reportsOpen) return
  rememberPosition()
  reportsOpen = true
  // #ifdef H5
  keepReportList = appForeground.value
  // #endif
  const cancelTurn = tabNavigationFailed('reports')
  uni.navigateTo({
    url: reportsRoute,
    ...reportEnter,
    fail: () => {
      cancelTurn()
      reportsOpen = false
      // #ifdef H5
      keepReportList = false
      // #endif
      showMobileNotice({ title: '暂时无法打开举报页面，请重试', icon: 'none' })
    }
  })
}
// #endif

async function change(tab: string, remember = true) {
  // #ifndef APP && VUE3-VAPOR
  if (tab === 'reports' || tab === 'messages') {
    openReports()
    return
  }
  // #endif
  const target = panelsInHome.find((item) => item === tab)
  if (!target || target === active.value) return
  // #ifdef APP && VUE3-VAPOR
  if (target === 'reports' && active.value !== 'reports') {
    returnTab = active.value
    // A fast reversal still has a live form. A fresh visit starts at its top.
    if (!panels.value.reports.leaving) positions.reports = 0
  }
  // #endif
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
  // #ifdef APP && VUE3-VAPOR
  // A zero-distance scroll still forces a native layout during the first frame.
  if (!restoring && scrollTop === 0 && !positions[target]) return
  // #endif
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
// #ifdef APP && VUE3-VAPOR
onShow(() => { shown.value = true })
onHide(() => { shown.value = false })
onBackPress(options => {
  if (active.value !== 'reports' || covers.value || options?.from === 'navigateBack') return false
  void change(returnTab)
  return true
})
// #endif
function refresh() {
  // #ifdef APP && VUE3-VAPOR
  if (active.value === 'reports') return reports.value?.canRefresh() ? reports.value.refresh() : undefined
  // #endif
  return ({ feed: feed.value, spots: spots.value, mine: mine.value })[
    active.value
  ]?.refresh()
}
useListRefresh(refresh, () => {
  // #ifdef APP && VUE3-VAPOR
  if (active.value === 'reports') return !restoring && !!reports.value?.canRefresh()
  // #endif
  return !restoring
})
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
// #ifdef H5
function resumeHome() {
  if (keepReportList) {
    keepReportList = false
    if (active.value === 'feed' || active.value === 'spots') return
  }
  return refresh()
}
usePageActivity(appForeground, resumeHome, () => {})
// #endif
// #ifndef H5
usePageActivity(appForeground, refresh, () => {})
// #endif
const panels = useTabPanels(() => active.value, panelsInHome, {
  header: true, panelHost: 'home-panels', scroll: key => positions[key] ?? 0,
  // #ifdef APP && VUE3-VAPOR
  remount: ['reports'],
  prepare: () => homeReady.value && entryPrivacyReady.value && shown.value && !keyboardOpen.value && !covers.value,
  // #endif
})
// Non-prepared Vapor lists still release hidden descendants.
let retainContent = true
// #ifdef APP && VUE3-VAPOR
retainContent = false
// #endif
</script>
<template>
  <FishingShell
    :title="title"
    tabbed
    :entry-pending="!homeReady"
    :action="active === 'feed' ? '记录鱼情' : active === 'spots' ? '新增钓位' : undefined"
    @action="
      uni.navigateTo({ url: active === 'spots' ? '/pages/spot/Create' : '/pages/post/Compose' })
    "
  >
    <view class="fishing-content mobile-tab-body">
      <!-- #ifndef H5 -->
      <!-- Hidden prepared panels own layout only. Start business work on first display. -->
      <view id="home-panels" :flatten="false" style="position: relative; overflow: visible">
      <!-- #endif -->
      <view v-if="visited.feed || panels.feed.id || panels.feed.prepared" v-show="panels.feed.visible || panels.feed.prepared"
        class="home-panel" :id="panels.feed.id" :flatten="false" :style="panels.feed.style" :aria-hidden="active !== 'feed'">
        <FeedView v-if="visited.feed || panels.feed.prepared" ref="feed" :prepared="panels.feed.prepared" :panel-visible="retainContent || panels.feed.visible" @keyboard="searchKeyboard('feed', $event)" />
      </view>
      <view v-if="visited.spots || panels.spots.id || panels.spots.prepared" v-show="panels.spots.visible || panels.spots.prepared"
        class="home-panel" :id="panels.spots.id" :flatten="false" :style="panels.spots.style" :aria-hidden="active !== 'spots'">
        <SpotsView v-if="visited.spots || panels.spots.prepared" ref="spots" :prepared="panels.spots.prepared" :panel-visible="retainContent || panels.spots.visible" @keyboard="searchKeyboard('spots', $event)" />
      </view>
      <!-- #ifdef APP && VUE3-VAPOR -->
      <view v-if="panels.reports.visible || panels.reports.id || panels.reports.prepared" v-show="panels.reports.visible || panels.reports.prepared"
        class="home-panel" :id="panels.reports.id" :flatten="false" :style="panels.reports.style" :aria-hidden="active !== 'reports'">
        <WaterReportPanel v-if="panels.reports.visible || panels.reports.prepared" ref="reports" :shown="shown && active === 'reports'" @keyboard="searchKeyboard('reports', $event)" />
      </view>
      <!-- #endif -->
      <view v-if="visited.mine || panels.mine.id || panels.mine.prepared" v-show="panels.mine.visible || panels.mine.prepared"
        class="home-panel" :id="panels.mine.id" :flatten="false" :style="panels.mine.style" :aria-hidden="active !== 'mine'">
        <MineView v-if="visited.mine || panels.mine.prepared" ref="mine" :prepared="panels.mine.prepared" :panel-visible="retainContent || panels.mine.visible" />
      </view>
      <!-- #ifndef H5 -->
      </view>
      <!-- #endif -->
    </view>
    <!-- #ifdef APP-ANDROID && VUE3-VAPOR -->
    <template #overlay>
      <FishingPrimaryNav v-if="!keyboardOpen" :active="active" @navigate="change" />
      <!-- Keep the host mounted before the first native overlay is inserted. -->
      <CommentsSheet v-model="commentsOpen" native-hosted
        :target="discussion ? 'post:' + discussion.post.id : ''" :private-post="discussion?.post.audience === 'private'"
        :title="discussion ? postCaption(discussion.post) : ''" :likes="discussion?.post.like_count" :comments="discussion?.post.comment_count"
        :author="discussion?.post.author" @count="discussion?.onCount($event)" />
    </template>
    <!-- #endif -->
    <!-- #ifndef APP-ANDROID && VUE3-VAPOR -->
    <FishingPrimaryNav v-if="!keyboardOpen" :active="active" @navigate="change" />
    <!-- #endif -->
  </FishingShell>
</template>
<style scoped>
/* #ifdef APP-HARMONY && VUE3-VAPOR */
.home-panel { overflow: visible; }
/* #endif */
</style>
