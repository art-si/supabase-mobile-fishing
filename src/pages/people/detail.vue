<script setup lang="ts">
import { optionLabel } from '@/services/dictionaries'
import { computed, ref, watch } from 'vue'
import { onLoad, onShow, onHide, onReachBottom } from '@dcloudio/uni-app'
import FishingShell from '@/components/FishingShell.vue'
import FishingEmptyState from '@/components/FishingEmptyState.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileAvatar from '@mobile-core/components/MobileAvatar.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import PostCard from '@/components/PostCard.vue'
import { useResource } from '@/composables/useResource'
import { useListRefresh } from '@/composables/useListRefresh'
import { useMutation } from '@/composables/useMutation'
import { useAuthStore } from '@/stores/auth'
import { read, write } from '@/services/repository'
import { ApiError } from '@/services/http'
import { onContentDeleted } from '@/services/content-deletion'
import { returnToHomeTab } from '@/services/primary-navigation'
import type { PersonDetail, Post } from '@/domain/models'
const id = ref(''),
  auth = useAuthStore(),
  mutation = useMutation()
type ProfilePage = PersonDetail & { posts_next?: string | null }
async function readProfile(target: string, cursor: string | null): Promise<ProfilePage> {
  const page = await read<ProfilePage>('profile', { id: target, cursor })
  if (!page?.profile?.id || page.profile.id !== target || !Array.isArray(page.posts)) {
    throw new ApiError('NOT_FOUND', 404, 'NOT_FOUND')
  }
  return page
}
const { data, error, loading, load, invalidate } = useResource(
  () => id.value ? readProfile(id.value, null) : Promise.resolve(null),
  null as ProfilePage | null
)
let active = true
onContentDeleted(value => {
  if (value.type !== 'post') return
  const reload = loading.value
  invalidate()
  if (data.value) data.value = { ...data.value, posts: data.value.posts.filter(post => post.id !== value.id) }
  if (reload && active && id.value) void load()
})
const more = useMutation()
async function loadMore() {
  const previous = data.value, scope = auth.context
  const cursor = previous?.posts_next
  if (!previous || !cursor || loading.value || error.value) return
  await more.run(async () => {
    try {
      const page = await readProfile(id.value, cursor)
      if (data.value !== previous || auth.context !== scope || loading.value) return
      const ids = new Set(previous.posts.map(post => post.id))
      data.value = { ...page, posts: [...previous.posts, ...page.posts.filter(post => !ids.has(post.id))] }
    } catch (cause) {
      if (data.value === previous && auth.context === scope) throw cause
    }
  })
}
onReachBottom(() => { if (!more.error.value) void loadMore() })
useListRefresh(async () => { more.error.value = ''; await load() }, () => !!id.value && !mutation.busy.value)
onLoad((options) => {
  id.value = options?.id?.trim() || ''
})
onShow(() => {
  active = true
  if (id.value) void load()
})
async function follow() {
  if (!auth.requireLogin()) return
  await mutation.run(async () => {
    await write('follow', { id: id.value, enabled: !data.value?.following })
    await load()
  })
}
const confirmOpen = ref(false),
  relationshipAction = ref<'block' | 'unblock'>('block')
const relationshipPrompt = computed(
  () =>
    ({
      block: {
        title: '拉黑这位钓友？',
        message: '解除双方关注，并隐藏彼此的社区内容。',
        confirm: '拉黑'
      },
      unblock: { title: '解除拉黑？', message: '解除后可以重新查看对方的公开内容。', confirm: '解除' }
    })[relationshipAction.value]
)
onHide(() => {
  active = false
  confirmOpen.value = false
})
watch(
  () => auth.context,
  () => {
    confirmOpen.value = false
    more.error.value = ''
  },
  { flush: 'sync' }
)
function block() {
  if (!auth.requireLogin()) return
  if (mutation.busy.value) return
  relationshipAction.value = data.value?.blocked ? 'unblock' : 'block'
  confirmOpen.value = true
}
async function confirmRelationship() {
  const action = relationshipAction.value
  await mutation.run(async () => {
    await write('block', {
      id: id.value,
      enabled: action === 'block'
    })
    await load()
  })
}
async function react(post: Post, kind: 'like' | 'bookmark') {
  if (!auth.requireLogin()) return
  await mutation.run(async () => {
    await write('reaction', {
      id: post.id,
      kind,
      enabled: kind === 'like' ? !post.liked : !post.saved
    })
    await load()
  })
}
</script>
<template>
  <FishingShell title="钓友主页" back
    ><view class="fishing-content stack"
      ><FishingEmptyState v-if="!id" icon="document" title="钓友主页链接不完整" show-actions>
        <MobileAction class="secondary" @click="returnToHomeTab('feed')">返回钓友圈</MobileAction>
      </FishingEmptyState>
      <MobileLoadError v-else-if="error" title="暂时无法查看钓友主页" :message="error" @retry="load" />
      <MobileSkeleton v-if="loading && !data" label="正在读取这位钓友的鱼情…" />
      <template v-if="data"
        ><view class="panel stack people-profile" :class="{ 'mobile-stack-item': !!error }"
          ><view class="row people-profile__header"
            ><MobileAvatar :src="data.profile.avatar?.url" :name="data.profile.nickname" :size="64" />
            <view class="grow stack stack--tight people-profile__copy"
              ><text class="heading people-profile__name">{{ data.profile.nickname }}</text
              ><text class="caption mobile-stack-item--tight">{{ data.profile.handle }}</text
              ><text v-if="data.profile.city || data.profile.method" class="muted mobile-stack-item--tight">{{ [data.profile.city, optionLabel('fishingMethod', data.profile.method)].filter(Boolean).join(' · ') }}</text></view
            ></view
          ><text v-if="data.profile.bio" class="body people-profile__bio mobile-stack-item">{{ data.profile.bio }}</text
          ><template v-if="id !== auth.userId"
            ><view class="mobile-action-group mobile-stack-item"
              ><MobileAction
                class="grow"
                :class="data.following || data.blocked ? 'secondary' : 'primary'"
                :disabled="mutation.busy.value || data.blocked"
                :aria-pressed="data.following"
                @click="follow"
                >{{ data.blocked ? '已拉黑' : data.following ? '已关注' : '关注鱼情' }}</MobileAction
              ></view></template
          ></view
        >
        <text class="heading mobile-stack-item">{{ id === auth.userId ? '我的鱼情' : 'TA 的鱼情' }}</text
        ><PostCard
          v-for="post in data.posts"
          :key="post.id"
          class="mobile-stack-item"
          :post="post"
          :busy="mutation.busy.value"
          @react="react(post, $event)"
          @open="uni.navigateTo({ url: `/pages/post/detail?id=${post.id}` })"
        />
        <MobileListFooter :loading="more.busy.value" :error="more.error.value"
          :can-load-more="!!data.posts_next && !loading && !error"
          :finished="!data.posts_next && !loading && !error" :count="data.posts.length"
          loading-label="正在加载更多鱼情…" @more="loadMore" />
        <text v-if="!data.posts.length && !data.posts_next && !error && !loading" class="muted mobile-stack-item">{{
          data.blocked ? '已拉黑这位钓友，解除后可查看公开鱼情。' : '暂时没有可查看的公开鱼情。'
        }}</text>
        <template v-if="id !== auth.userId && auth.signedIn"
          ><MobileAction class="text-action people-block mobile-stack-item" @click="block">{{
            data.blocked ? '解除拉黑' : '拉黑这位钓友'
          }}</MobileAction></template
        > </template
      ><text v-if="mutation.error.value" class="error" role="alert">{{
        mutation.error.value
      }}</text> </view
    ><MobileConfirmDialog
      v-model="confirmOpen"
      :title="relationshipPrompt.title"
      :message="relationshipPrompt.message"
      :confirm-text="relationshipPrompt.confirm"
      :destructive="relationshipAction !== 'unblock'"
      @confirm="confirmRelationship"
  /></FishingShell>
</template>
<style scoped>
.fishing-content .people-profile {
  background-color: var(--lake-soft);
  --mobile-workspace-accent-soft: var(--paper);
  --mobile-avatar-background: var(--paper);
}
.people-profile__header { align-items: flex-start; }
.people-profile__copy .people-profile__name {
  font-weight: 700;
  font-size: var(--mobile-type-subtitle, 18px);
  line-height: 1.35;
}
/* #ifndef APP && VUE3-VAPOR */
.people-profile :deep(.mobile-action.secondary) { background-color: var(--paper); }
/* #endif */
.people-profile__copy, .people-profile__bio { overflow-wrap: anywhere; }
.people-profile__bio { white-space: pre-wrap; }
/* #ifdef H5 */
.people-profile__copy .heading { text-wrap: balance; }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.people-profile__copy { margin-left: var(--fishing-gap, 12px); }
/* #endif */
</style>
