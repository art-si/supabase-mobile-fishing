<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { feedFilters as options } from '@/api/content/dictionaries'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'FeedView' })
defineEmits<{ keyboard: [height: number] }>()
const props = withDefaults(defineProps<{ panelVisible?: boolean; prepared?: boolean }>(), { panelVisible: true })
import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import FishingCityPicker from '../../location/FishingCityPicker/index.vue'
import { cityOption, cityOptions } from '@/utils/map/regions/cities'
import { canLocateCity, locateCity } from '@/utils/platform/map/city-location'
import { errorText } from '@/utils/shared/rules'
import PostCard from '../PostCard/index.vue'
import { useResource } from '@/composables/requests/useResource'
import { useMutation } from '@/composables/requests/useMutation'
import { useLoginAction } from '@/composables/useLoginAction'
import { useAuthStore } from '@/stores/auth'
import { read, write } from '@/api/content/repository'
import { resolveContentMedia } from '@/api/content/media'
import { onContentDeleted } from '@/utils/events/content-deletion'
import type { Page, Post } from '@/utils/shared/models'
// A deep link can mount the feed out of sight. Only the first visit
// restores local filters and starts the ordinary subscription.
const activated = ref(!props.prepared || props.panelVisible)
const savedCity = () => cityOption(String(uni.getStorageSync('dyj.feed.city') || ''))?.name || ''
const auth = useAuthStore(),
  filter = ref('recommended'),
  query = ref(''),
  submitted = ref(''),
  city = ref(activated.value ? savedCity() : ''),
  locatingCity = ref(false),
  cityError = ref('')
const cityHint = computed(() => city.value ? '查看常驻该城市的钓友分享' : locatingCity.value ? '正在识别当前城市…' : cityError.value || '查看所选城市的鱼情和心得')
let cityRequest = 0
let requestedDefaultCity = false
onScopeDispose(() => cityRequest++)
const followingRequiresLogin = computed(() => filter.value === 'following' && !auth.signedIn)
const canReadFeed = computed(() => !followingRequiresLogin.value && (filter.value !== 'city' || Boolean(city.value)))
const searchPending = ref(false)
const emptyPage = (): Page<Post> => ({ items: [], next: null })
const emptyFeed = computed(() => {
  if (submitted.value) return { title: '没有找到相关鱼情', description: '换个鱼种或钓法试试。' }
  if (filter.value === 'following') return { title: '暂无关注动态', description: '去推荐看看，关注感兴趣的钓友。' }
  if (filter.value === 'city') return { title: '当前城市暂无鱼情', description: '可以切换城市查看其他地方的分享。' }
  return { title: '暂无鱼情分享', description: '记录这次渔获，或分享你的钓鱼心得。' }
})

const snapshot = (keyword: string, page = emptyPage(), readAt = 0) => ({ ...page, keyword, readAt, mediaPending: ref(false) })
const { data, loading, error, load, invalidate } = useResource(async () => {
  const keyword = submitted.value
  if (!activated.value || !canReadFeed.value) return snapshot(keyword)
  const scope = auth.context
  const page = await read<Page<Post>>('feed', { filter: filter.value, query: keyword, city: city.value }, 'defer')
  const result = snapshot(keyword, page, Date.now())
  if (auth.context !== scope || !page.items.length) return result
  // Publish the text immediately. Late signatures can only update their own
  // snapshot, never replace a newer search, reaction, deletion or account.
  result.items = reactive(page.items)
  result.mediaPending.value = true
  void resolveContentMedia(result.items, true).catch(failure => {
    if (auth.context === scope && data.value.mediaPending === result.mediaPending)
      mutation.error.value = errorText(failure)
  }).finally(() => { result.mediaPending.value = false })
  return result
}, snapshot(''))
const currentPage = computed(() => !searchPending.value && data.value.keyword === submitted.value)
const visiblePosts = computed(() => currentPage.value ? data.value.items : [])
const waitingForFeed = computed(() => canReadFeed.value && (searchPending.value || (loading.value && !visiblePosts.value.length)))
// Keep the footer in the layout while the router restores a scrolled feed.
const refreshingFeed = computed(() => loading.value && visiblePosts.value.length > 0)
const mutation = useMutation()
const more = useMutation()
let active = true
onHide(() => { active = false })
onShow(() => { active = true })
onContentDeleted(value => {
  if (value.type !== 'post') return
  const reload = loading.value
  invalidate()
  data.value = { ...data.value, items: data.value.items.filter(post => post.id !== value.id) }
  if (reload && active) void load()
})
watch(
  query,
  (value, previous) => {
    if (value.trim() === previous.trim()) return
    // Keep the snapshot for deletion and recovery, but never render it under another keyword.
    searchPending.value = true
    invalidate()
    more.error.value = ''
  },
  { flush: 'sync' }
)
watch(
  () => auth.context,
  () => {
    query.value = ''
    submitted.value = ''
    searchPending.value = false
  },
  { flush: 'sync' }
)
watch(
  [filter, city, () => auth.userId, activated],
  () => {
    if (!activated.value) return
    more.error.value = ''
    data.value = snapshot(submitted.value)
    if (!searchPending.value) void load()
  },
  { immediate: true }
)
function search(value: string) {
  more.error.value = ''
  submitted.value = value
  searchPending.value = false
  void load()
}
watch(() => props.panelVisible, visible => {
  if (!visible) return
  if (!activated.value) {
    city.value = savedCity()
    activated.value = true
  } else if (searchPending.value) search(query.value.trim())
})
watch(filter, async (value) => {
  if (value !== 'city' || city.value || !canLocateCity || requestedDefaultCity) return
  requestedDefaultCity = true
  const current = ++cityRequest
  locatingCity.value = true
  try {
    const cityId = await locateCity()
    if (current === cityRequest) city.value = cityOptions.find((option) => option.id === cityId)?.name || ''
  } catch (failure) {
    if (current !== cityRequest) return
    cityError.value = errorText(failure).includes('定位权限已关闭')
      ? '定位权限已关闭，请手动选择城市。'
      : '未能定位当前城市，请手动选择。'
  } finally {
    if (current === cityRequest) locatingCity.value = false
  }
})
function chooseCity(value: string) {
  cityRequest++
  locatingCity.value = false
  cityError.value = ''
  city.value = value
  uni.setStorageSync('dyj.feed.city', city.value)
}
type Reaction = { id: string; kind: 'like' | 'bookmark'; enabled: boolean }
const loginAction = useLoginAction<Reaction>((intent) => applyReaction(intent, true))
async function react(post: Post, kind: 'like' | 'bookmark') {
  if (mutation.busy.value) return
  const intent = { id: post.id, kind, enabled: auth.signedIn ? !(kind === 'like' ? post.liked : post.saved) : true }
  if (!loginAction.requireLogin(intent)) return
  await applyReaction(intent)
}
async function applyReaction(intent: Reaction, resumed = false) {
  await mutation.run(async () => {
    const scope = auth.context
    invalidate()
    let updated: Post
    try { updated = await write<Post>('reaction', intent) }
    catch (failure) {
      if (resumed && auth.context === scope) await load()
      throw failure
    }
    data.value = {
      ...data.value,
      items: data.value.items.map((p) => (p.id === updated.id ? updated : p))
    }
    if (resumed) {
      await load()
      if (auth.context === scope) showMobileNotice({ title: intent.kind === 'like' ? '已点赞' : '已收藏', icon: 'none' })
    }
  })
}
async function loadMore() {
  if (!currentPage.value || !data.value.next || loading.value) return
  const before = data.value
  await more.run(async () => {
    const params = {
      filter: filter.value,
      query: submitted.value,
      city: city.value,
      cursor: data.value.next
    }
    const user = auth.userId
    const page = await read<Page<Post>>('feed', params).catch(failure => {
      if (before === data.value && user === auth.userId && !loading.value) throw failure
      return null
    })
    if (
      !page ||
      before !== data.value ||
      loading.value ||
      user !== auth.userId ||
      params.filter !== filter.value ||
      params.query !== submitted.value ||
      params.city !== city.value ||
      params.cursor !== data.value.next
    )
      return
    const ids = new Set(before.items.map(post => post.id))
    // Once another page is in view an automatic first-page read would drop the user's place.
    data.value = { ...before, items: [...before.items, ...page.items.filter(post => !ids.has(post.id))], next: page.next, readAt: 0 }
  })
}
function reachBottom() {
  if (!more.error.value) void loadMore()
}
async function refresh() {
  if (!activated.value || searchPending.value) return
  more.error.value = ''
  await load()
}
// Other devices can change the feed without emitting this device's deletion event.
// Recheck a single page on return after a minute. Short tab switches stay local.
function refreshIfStale() {
  if (!active || !currentPage.value || !canReadFeed.value || !data.value.readAt ||
      Date.now() - data.value.readAt < 60_000 || loading.value || more.busy.value || mutation.busy.value) return
  return refresh()
}
defineExpose({ refresh, refreshIfStale, reachBottom })
</script>
<template>
  <view v-if="props.panelVisible || props.prepared" class="stack fishing-feed">
    <MobileSearch
      :key="auth.context"
      v-model="query"
      :native-trigger="!props.panelVisible"
      name="feed-search"
      fit-keyboard
      :clear-focus-active="props.panelVisible"
      @keyboard="$emit('keyboard', $event)"
      liquid
      label="搜索鱼情与心得"
      placeholder="搜索鱼种或钓法"
      action-label=""
      live
      dismiss-on-submit
      @search="search"
    />
    <MobileSegmented class="mobile-stack-item" v-model="filter" label="鱼情筛选" :options="options"
      single-row surface="hybrid" keyboard-activation="automatic" />
    <FishingCityPicker v-if="filter === 'city'" class="mobile-stack-item" :model-value="city" field="feed-city" label="切换同城城市" placeholder="选择城市" compact guest-location :hint="cityHint" @update:model-value="chooseCity" />
    <MobileLoadError v-if="error && !searchPending" class="mobile-stack-item"
      :title="submitted ? '搜索暂未完成' : '鱼情暂未加载'" :message="error" @retry="load" />
    <text v-if="mutation.error.value && !error" class="error mobile-stack-item" role="alert">{{ mutation.error.value }}</text>
    <MobileLoadingStatus v-if="waitingForFeed && query.trim()" class="mobile-stack-item" block label="正在搜索鱼情…" />
    <MobileSkeleton v-else-if="waitingForFeed" class="mobile-stack-item" label="正在寻找新鱼情…" />
    <PostCard
      v-for="post in visiblePosts"
      :key="post.id"
      class="mobile-stack-item"
      :post="post"
      :media-pending="data.mediaPending.value"
      :busy="mutation.busy.value"
      @react="react(post, $event)"
      @open="uni.navigateTo({ url: `/pages/post/Detail?id=${post.id}` })"
    />
    <MobileEmptyState show-actions class="mobile-stack-item"
      v-if="followingRequiresLogin"
      icon="user"
      title="登录后查看关注动态"
      description="关注钓友后，可以在这里查看他们分享的鱼情。"
      ><MobileAction class="secondary" @click="auth.requireLogin()">登录或注册</MobileAction>
    </MobileEmptyState>
    <MobileEmptyState class="mobile-stack-item"
      v-else-if="!loading && !error && currentPage && !visiblePosts.length && (filter !== 'city' || city)"
      icon="document"
      :title="emptyFeed.title"
      :description="emptyFeed.description"
      show-actions
    >
      <MobileAction v-if="submitted" class="secondary" @click="query = ''">清空搜索</MobileAction>
      <MobileAction v-else-if="filter === 'recommended'" class="secondary"
        @click="uni.navigateTo({ url: '/pages/post/Compose' })">分享鱼情</MobileAction>
      <MobileAction v-else class="secondary" @click="filter = 'recommended'">查看推荐</MobileAction>
    </MobileEmptyState>
    <MobileListFooter
      v-if="currentPage && !followingRequiresLogin"
      class="mobile-stack-item"
      :loading="more.busy.value || (refreshingFeed && !more.error.value)"
      :error="more.error.value"
      :can-load-more="!!data.next && !loading && !error"
      :finished="!data.next && !loading && !error"
      :count="visiblePosts.length"
      :loading-label="refreshingFeed ? '正在更新鱼情…' : '正在加载更多鱼情…'"
      @more="loadMore"
    />
  </view>
</template>
