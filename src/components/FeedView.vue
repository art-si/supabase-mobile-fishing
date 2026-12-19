<script setup lang="ts">
import { feedFilters as options } from '@/services/dictionaries'
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = withDefaults(defineProps<{ panelVisible?: boolean }>(), { panelVisible: true })
import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
// #ifndef APP && VUE3-VAPOR
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
// #endif
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileEmptyState from '@/components/FishingEmptyState.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import FishingCityPicker from './FishingCityPicker.vue'
import { cityOption, cityOptions } from '@/domain/cities'
import { canLocateCity, locateCity } from '@/platforms/city-location'
import { errorText } from '@/domain/rules'
import PostCard from './PostCard.vue'
import { useResource } from '@/composables/useResource'
import { useMutation } from '@/composables/useMutation'
import { useLoginAction } from '@/composables/useLoginAction'
import { useAuthStore } from '@/stores/auth'
import { read, write } from '@/services/repository'
import { resolveContentMedia } from '@/services/media'
import { onContentDeleted } from '@/services/content-deletion'
import type { Page, Post } from '@/domain/models'
const auth = useAuthStore(),
  filter = ref('recommended'),
  query = ref(''),
  submitted = ref(''),
  city = ref(cityOption(String(uni.getStorageSync('dyj.feed.city') || ''))?.name || ''),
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
  if (submitted.value) return { title: '没有找到相关鱼情', description: '换个鱼种或钓法试试，也可以清空搜索。' }
  if (filter.value === 'following') return { title: '暂无关注动态', description: '去推荐看看，关注感兴趣的钓友。' }
  if (filter.value === 'city') return { title: '当前城市暂无鱼情', description: '可以切换城市查看其他地方的分享。' }
  return { title: '暂无鱼情分享', description: '点右上角的加号，分享你的鱼情。' }
})

const snapshot = (keyword: string, page = emptyPage()) => ({ ...page, keyword, mediaPending: ref(false) })
const { data, loading, error, load, invalidate } = useResource(async () => {
  const keyword = submitted.value
  if (!canReadFeed.value) return snapshot(keyword)
  const scope = auth.context
  const page = await read<Page<Post>>('feed', { filter: filter.value, query: keyword, city: city.value }, 'defer')
  const result = snapshot(keyword, page)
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
  [filter, city, () => auth.userId],
  () => {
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
      if (auth.context === scope) uni.showToast({ title: intent.kind === 'like' ? '已点赞' : '已收藏', icon: 'none' })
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
    data.value = { ...before, items: [...before.items, ...page.items.filter(post => !ids.has(post.id))], next: page.next }
  })
}
function reachBottom() {
  if (!more.error.value) void loadMore()
}
async function refresh() {
  if (searchPending.value) return
  more.error.value = ''
  await load()
}
defineExpose({ refresh, reachBottom })
</script>
<template>
  <view v-if="props.panelVisible" class="stack fishing-feed">
    <MobileSearch
      :key="auth.context"
      v-model="query"
      name="feed-search"
      label="搜索鱼情与心得"
      placeholder="鱼种或钓法"
      action-label=""
      live
      @search="search"
    />
    <!-- #ifndef APP && VUE3-VAPOR -->
    <MobileSegmented class="mobile-stack-item" v-model="filter" label="鱼情筛选" :options="options" single-row />
    <!-- #endif -->
    <!-- #ifdef APP && VUE3-VAPOR -->
    <!-- Vapor needs a real view for the feed's selection underline. -->
    <view class="fishing-feed__tabs" role="group" aria-label="鱼情筛选">
      <MobileAction v-for="option in options" :key="option.value" class="fishing-feed__tab"
        :aria-pressed="filter === option.value" @click="filter = option.value">
        <text class="fishing-feed__tab-label" :class="{ 'fishing-feed__tab-label--selected': filter === option.value }">{{ option.label }}</text>
        <view class="fishing-feed__mark" :class="{ 'fishing-feed__mark--selected': filter === option.value }" />
      </MobileAction>
    </view>
    <!-- #endif -->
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
      @open="uni.navigateTo({ url: `/pages/post/detail?id=${post.id}` })"
    />
    <MobileEmptyState show-actions class="mobile-stack-item"
      v-if="followingRequiresLogin"
      icon="user"
      title="登录后查看关注动态"
      description="关注钓友后，可以在这里查看他们分享的鱼情。"
      ><MobileAction class="secondary" @click="auth.requireLogin()">登录/注册</MobileAction>
    </MobileEmptyState>
    <MobileEmptyState class="mobile-stack-item"
      v-else-if="!loading && !error && currentPage && !visiblePosts.length && (filter !== 'city' || city)"
      icon="document"
      :title="emptyFeed.title"
      :description="emptyFeed.description"
      :show-actions="filter === 'following' && !submitted"
    >
      <MobileAction v-if="filter === 'following' && !submitted" class="secondary" @click="filter = 'recommended'">查看推荐</MobileAction>
    </MobileEmptyState>
    <MobileListFooter
      v-if="currentPage && !followingRequiresLogin"
      class="mobile-stack-item"
      :loading="more.busy.value"
      :error="more.error.value"
      :can-load-more="!!data.next && !loading && !error"
      :finished="!data.next && !loading && !error"
      :count="visiblePosts.length"
      loading-label="正在加载更多鱼情…"
      @more="loadMore"
    />
  </view>
</template>
<style scoped>
/* #ifdef APP && VUE3-VAPOR */
.fishing-feed__tabs { display: flex; flex-direction: row; margin-top: 6px; margin-bottom: -10px; }
.fishing-feed__tab { flex: 1; flex-direction: column; align-items: center; justify-content: center; min-height: 48px; padding: 0; }
.fishing-feed__tab-label { font-size: var(--fishing-name-size); font-weight: 500; color: var(--reed); margin-top: 9px; }
.fishing-feed__tab-label--selected { color: var(--lake); font-weight: 600; }
.fishing-feed__mark { width: 24px; height: 3px; margin-top: 6px; border-radius: 2px; }
.fishing-feed__mark--selected { background-color: var(--lake); }
/* #endif */
</style>
