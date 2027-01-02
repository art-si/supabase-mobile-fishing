<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { computed, ref, watch } from 'vue'
import { onLoad, onShow, onHide, onReachBottom } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import PostCard from '@/components/posts/PostCard/index.vue'
import SpotCard from '@/components/spots/SpotCard/index.vue'
import CommentsSheet from '@/components/discussion/CommentsSheet/index.vue'
import TripCard from '@/components/trips/TripCard/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import { invalidatePendingReads, read, write, togglePostReaction } from '@/api/content/repository'
import { onContentDeleted } from '@/utils/events/content-deletion'
import { returnToHomeTab } from '@/utils/navigation/primary-navigation'
import { useResource } from '@/composables/requests/useResource'
import { useListRefresh } from '@/composables/lists/useListRefresh'
import { useMutation } from '@/composables/requests/useMutation'
import { useAuthStore } from '@/stores/auth'
import { useSpotCommunity } from '@/composables/content/useSpotCommunity'
import { leadCommunityKey, savedSpotLeads, spotCommunityKey } from '@/api/map/spot-community'
import { prepareTripDraft, discardTripDraft } from '@/stores/drafts/draft-handoff'
import { editRoute } from '@/utils/content/content-edit'
import type { Page, Post, Spot, Trip } from '@/utils/shared/models'
import type { SpotLead } from '../../../supabase/functions/_shared/discovery-contract'
const libraryTypes = ['trips', 'saved', 'posts', 'spots'] as const
const tripNotice = '以前的出钓日志仍仅自己可见。新的记录统一在“记录鱼情”里保存。'
type LibraryType = (typeof libraryTypes)[number]
const auth = useAuthStore(),
  type = ref<LibraryType>('trips'),
  titles: Record<LibraryType, string> = {
    trips: '出钓日志',
    saved: '我的收藏',
    posts: '我的记录',
    spots: '我的钓位'
  },
  title = computed(() => titles[type.value]),
  mutation = useMutation()
const savedSpotMutation = useMutation(), savedSpotTarget = ref('')
const emptyPage = <T,>(): Page<T> => ({ items: [], next: null })
const initial = { posts: emptyPage<Post>(), spots: emptyPage<Spot>(), trips: emptyPage<Trip>(), leads: [] as SpotLead[], leadsUnavailable: false }
const { data, error, loading, load, invalidate } = useResource(async () => {
  if (!auth.signedIn) return initial
  const category = type.value
  const [posts, spots, trips, leads] = await Promise.all([
    category === 'posts' || category === 'saved' ? read<Page<Post>>('library_posts', { type: category }) : initial.posts,
    category === 'spots' || category === 'saved' ? read<Page<Spot>>('library_spots', { type: category }) : initial.spots,
    category === 'trips' || category === 'posts' ? read<Page<Trip>>('library_trips') : initial.trips,
    category === 'saved' ? savedSpotLeads().catch(() => null) : initial.leads
  ])
  return { posts, spots, trips, leads: leads ?? [], leadsUnavailable: leads === null }
}, initial)
let active = true
onHide(() => { active = false })
onContentDeleted(value => {
  const reload = loading.value
  invalidate()
  const list = value.type === 'post' ? 'posts' : value.type === 'spot' ? 'spots' : 'trips'
  data.value = { ...data.value, [list]: { ...data.value[list], items: data.value[list].items.filter(item => item.id !== value.id) } }
  if (reload && active) void load()
})
const more = useMutation()
const hasMore = computed(() => Boolean(data.value.posts.next || data.value.spots.next || data.value.trips.next))
async function loadMore() {
  const previous = data.value
  const category = type.value
  const scope = auth.context
  if (loading.value || error.value || !auth.signedIn || !hasMore.value) return
  await more.run(async () => {
    const append = async <T,>(action: string, page: Page<T>) => {
      if (!page.next) return page
      const next = await read<Page<T>>(action, { type: category, cursor: page.next })
      const ids = new Set(page.items.map(item => (item as { id: string }).id))
      return { items: [...page.items, ...next.items.filter(item => !ids.has((item as { id: string }).id))], next: next.next }
    }
    try {
      const [posts, spots, trips] = await Promise.all([
        append('library_posts', previous.posts), append('library_spots', previous.spots),
        append('library_trips', previous.trips)
      ])
      if (data.value === previous && !loading.value && auth.context === scope && type.value === category)
        data.value = { ...previous, posts, spots, trips }
    } catch (cause) {
      if (data.value === previous && auth.context === scope && type.value === category) throw cause
    }
  })
}
onReachBottom(() => { if (!more.error.value) void loadMore() })
useListRefresh(async () => { more.error.value = ''; await load() }, () => !mutation.busy.value && !savedSpotMutation.busy.value && !commentsOpen.value)
watch([type, () => auth.context], () => {
  more.error.value = ''
  savedSpotTarget.value = ''
  savedSpotMutation.error.value = ''
})
const spotCards = computed(() => data.value.spots.items.map(spot => ({
  spot,
  target: type.value === 'saved' && spot.audience === 'public' && spot.status === 'published'
    ? spotCommunityKey(spot.id) : ''
})))
const { summaries, busy: communityBusy, react: reactToSpot,
  openComments, commentsOpen, commentTarget, applySummary } = useSpotCommunity(
  computed(() => [...spotCards.value.map(card => card.target).filter(Boolean), ...data.value.leads.map(leadCommunityKey)])
)
const visibleLeads = computed(() => data.value.leads.flatMap(lead => {
  const target = leadCommunityKey(lead)
  const community = summaries.value[target]
  if (community?.saved === false) return []
  return [{ lead, target, community, spot: {
    id: target, city: lead.city, name: lead.name, water_type: lead.waterType, observed_on: lead.sourceDate,
    fishing_status: community?.status === 'prohibited' ? 'prohibited' as const : undefined
  } }]
}))
const itemCount = computed(() => data.value.posts.items.length + data.value.spots.items.length +
  data.value.trips.items.length + visibleLeads.value.length)
onLoad((options) => {
  type.value = libraryTypes.find((kind) => kind === options?.type) ?? 'trips'
})
onShow(() => { active = true; void load() })
const empty = computed(() =>
  type.value === 'trips'
    ? !data.value.trips.items.length
    : type.value === 'spots'
      ? !data.value.spots.items.length
      : type.value === 'saved'
        ? !data.value.posts.items.length && !data.value.spots.items.length && !visibleLeads.value.length
        : !data.value.posts.items.length && !data.value.trips.items.length
)
const libraryEmpty = {
  trips: { title: '还没有出钓日志', description: '记下日期、渔获和心得，方便下次回看。', action: '记录鱼情', url: '/pages/post/Compose' },
  posts: { title: '还没有鱼情记录', description: '渔获和钓法心得都可以记在这里。', action: '记录鱼情', url: '/pages/post/Compose' },
  spots: { title: '还没有保存自己的钓位', description: '留下钓位位置和现场信息，下次可以直接找到。', action: '新增钓位', url: '/pages/spot/Create' },
  saved: { title: '还没有收藏', description: '收藏鱼情或钓位后，可以在这里回看。', action: '浏览钓友圈', url: '' }
}
const emptyState = computed(() => libraryEmpty[type.value])
async function react(post: Post, kind: 'like' | 'bookmark') {
  await mutation.run(() => togglePostReaction(post, kind, load))
}
async function unsaveSpot(id: string) {
  if (type.value !== 'saved' || !auth.signedIn || savedSpotMutation.busy.value ||
    mutation.busy.value || !data.value.spots.items.some(spot => spot.id === id)) return
  const scope = auth.context
  savedSpotTarget.value = id
  await savedSpotMutation.run(async () => {
    const confirmed = await write<boolean>('spot_bookmark', { id, enabled: false })
    if (auth.context !== scope || type.value !== 'saved') return
    if (confirmed !== true) throw new Error('暂未收到取消确认，请重试。')
    const reload = loading.value
    invalidatePendingReads()
    invalidate()
    const { spots } = data.value
    data.value = { ...data.value, spots: { ...spots, items: spots.items.filter(spot => spot.id !== id) } }
    if (active) {
      if (!empty.value || hasMore.value) showMobileNotice({ title: '已取消收藏', icon: 'none' })
      if (reload) void load()
    }
  })
}
function editPost(post: Post) {
  if (type.value !== 'posts' || !auth.userId || post.author.id !== auth.userId) return
  uni.navigateTo({
    url: editRoute('post', post.id),
    fail: () => showMobileNotice({ title: '暂时无法打开编辑页，请重试', icon: 'none' })
  })
}
function useTrip(trip: Trip, intent: 'repeat' | 'share') {
  if (!auth.requireLogin()) return
  const { token, mode } = prepareTripDraft(trip, auth.userId, intent)
  uni.navigateTo({
    url: `/pages/post/Compose?mode=${mode}&fromTrip=${token}`,
    fail: () => {
      discardTripDraft(token)
      mutation.error.value = '暂时无法打开草稿，请重试'
    }
  })
}
</script>
<template>
  <FishingShell :title="title" back>
    <view v-if="!auth.signedIn" class="fishing-content">
      <MobileEmptyState show-actions
        icon="document"
        title="登录后查看个人记录"
        description="在这里查看收藏、出钓记录和自己保存的钓位。"
      >
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </MobileEmptyState>
    </view>
    <view v-else class="fishing-content stack">
      <MobileLoadError v-if="error" :message="error" @retry="load" />
      <MobileLoadError v-else-if="data.leadsUnavailable && !loading" :inline="!empty" :class="{ 'library-partial-error': !empty }"
        title="部分收藏暂未加载" message="未能读取收藏的钓位线索，请重试。" @retry="load" />
      <MobileSkeleton v-if="loading && empty" :label="'正在读取' + title + '…'" />
      <template v-if="type === 'posts' || type === 'saved'"
        ><view v-for="(post, index) in data.posts.items" :key="post.id" class="stack stack--tight mobile-card-stack-item"
          :class="{ 'mobile-stack-item': index > 0 || !!error }"
          ><PostCard
            :post="post"
            :busy="mutation.busy.value"
            @react="react(post, $event)"
            @open="uni.navigateTo({ url: `/pages/post/Detail?id=${post.id}` })"
          >
            <template #management>
              <view v-if="type === 'posts' && post.author.id === auth.userId"
                class="mobile-action-group publication-management" data-longpress-ignore="true" @longpress.stop>
                <MobileAction class="secondary" block @click="editPost(post)">编辑发布</MobileAction>
              </view>
            </template>
          </PostCard></view
        ></template
      >
      <template v-if="type === 'trips' || (type === 'posts' && data.trips.items.length)">
        <view v-if="data.trips.items.length" class="notice" :class="{ 'mobile-stack-item': !!error || (type === 'posts' && data.posts.items.length > 0) }">
          <!-- #ifdef APP-HARMONY -->
          <text class="library-trip-notice">{{ tripNotice }}</text>
          <!-- #endif -->
          <!-- #ifndef APP-HARMONY -->
          {{ tripNotice }}
          <!-- #endif -->
        </view>
        <TripCard v-for="trip in data.trips.items" :key="trip.id" class="mobile-stack-item" :trip="trip" :owner="auth.userId" :busy="mutation.busy.value" @use="useTrip(trip,$event)" />
      </template>
      <template v-if="type === 'spots' || type === 'saved'"
        ><view v-for="(card, index) in spotCards" :key="card.spot.id" class="stack stack--tight mobile-card-stack-item"
          :class="{ 'mobile-stack-item': index > 0 || !!error || (type === 'saved' && data.posts.items.length > 0) }"
          ><SpotCard :spot="card.spot" :can-unsave="type === 'saved'"
            :interactive="!!summaries[card.target]?.saved" :community="summaries[card.target]"
            :busy="mutation.busy.value || savedSpotMutation.busy.value || communityBusy.has(card.target)"
            :unsave-error="savedSpotTarget === card.spot.id ? savedSpotMutation.error.value : undefined"
            :unsaving="savedSpotTarget === card.spot.id && savedSpotMutation.busy.value"
            @react="kind => kind === 'bookmark' ? unsaveSpot(card.spot.id) : reactToSpot(card.target, kind)"
            @comments="openComments(card.target, card.spot.name)"
            @unsave="unsaveSpot(card.spot.id)" /></view
        ></template
      >
      <template v-if="type === 'saved'">
        <view v-for="(card, index) in visibleLeads" :key="card.target" class="mobile-card-stack-item"
          :class="{ 'mobile-stack-item': index > 0 || !!error || data.posts.items.length > 0 || data.spots.items.length > 0 }">
          <SpotCard :spot="card.spot" :lead="card.lead.source" interactive
            :source-address="card.lead.sourceAddress" :labels="card.lead.labels" :community="card.community"
            :busy="communityBusy.has(card.target)" @react="kind => reactToSpot(card.target, kind)"
            @comments="openComments(card.target, card.spot.name)" />
        </view>
        <CommentsSheet v-model="commentsOpen" :target="commentTarget.id" :title="commentTarget.title"
          :likes="summaries[commentTarget.id]?.likes" @summary="applySummary" />
      </template>
      <MobileEmptyState show-actions
        v-if="empty && !loading && !error && !data.leadsUnavailable && !hasMore"
        icon="document"
        :title="emptyState.title"
        :description="emptyState.description"
        ><MobileAction
          class="secondary"
          @click="type === 'saved' ? returnToHomeTab('feed') : uni.navigateTo({ url: emptyState.url })"
          >{{ emptyState.action }}</MobileAction
        ></MobileEmptyState
      >
      <!-- Keep the footer mounted while an existing list refreshes after returning from detail. -->
      <MobileListFooter class="mobile-stack-item" :loading="more.busy.value || (loading && itemCount > 0)" :error="more.error.value"
        :can-load-more="hasMore && !loading && !error" :finished="!hasMore && !loading && !error && !data.leadsUnavailable"
        :count="itemCount" :loading-label="loading ? '正在更新记录…' : '正在加载更多记录…'" @more="loadMore" />
      <text v-if="mutation.error.value" class="error" role="alert">{{
        mutation.error.value
      }}</text>
    </view>
  </FishingShell>
</template>
<style scoped>
.publication-management {
  padding-top: 10px;
  border-top: 1px solid var(--line);
  /* #ifdef APP && VUE3-VAPOR */
  /* #ifndef APP-HARMONY */
  margin-top: 14px;
  /* #endif */
  /* #ifdef APP-HARMONY */
  margin-top: var(--mobile-list-card-gap, 8px);
  overflow: visible;
  /* #endif */
  /* #endif */
}
/* #ifdef APP-HARMONY */
.library-trip-notice {
  width: 100%;
  min-width: 0;
  color: var(--reed);
  font-size: var(--fishing-caption-size, 12px);
  line-height: 1.5;
}
.library-partial-error { margin-bottom: 12px; }
/* #endif */
/* #ifndef APP && VUE3-VAPOR */
.publication-management :deep(.mobile-action) {
  height: 100%;
  min-height: max(48px, 3rem);
}
/* #endif */
.publication-delete.mobile-action {
  min-width: 64px;
  color: var(--danger);
}
</style>
