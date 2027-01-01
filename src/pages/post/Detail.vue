<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { ref, watch } from 'vue'
import { onHide, onLoad, onShow } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import PostCard from '@/components/posts/PostCard/index.vue'
import ContentReviewStatus from '@/components/content/ContentReviewStatus/index.vue'
import ContentOwnerActions from '@/components/content/ContentOwnerActions/index.vue'
import ContentDetailTools from '@/components/content/ContentDetailTools/index.vue'
import ContentDeleteAction from '@/components/content/ContentDeleteAction/index.vue'
import ContentReportAction from '@/components/content/ContentReportAction/index.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import { useResource } from '@/composables/requests/useResource'
import { preserveMediaPickerPage, resumeMediaPickerPage } from '@mobile-core/media-picker-session'
import { useListRefresh } from '@/composables/lists/useListRefresh'
import { useMutation } from '@/composables/requests/useMutation'
import { useLoginAction } from '@/composables/useLoginAction'
import { useAuthStore } from '@/stores/auth'
import { read, write } from '@/api/content/repository'
import { onContentDeleted } from '@/utils/events/content-deletion'
import { returnToHomeTab } from '@/utils/navigation/primary-navigation'
import type { Post } from '@/utils/shared/models'
const id = ref(''),
  auth = useAuthStore()
type PostDetail = { post: Post }
const { data, loading, error, load, invalidate } = useResource(
  () => id.value ? read<PostDetail>('post', { id: id.value }) : Promise.resolve(null),
  null as PostDetail | null
)
const mutation = useMutation()
onContentDeleted(value => {
  if (value.type === 'post' && value.id === id.value) { invalidate(); data.value = null }
})
function deleted() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/home/index' }) })
}
useListRefresh(load, () => !!id.value && !mutation.busy.value)
onHide(() => {
  // #ifdef H5
  if (document.visibilityState === 'hidden' && preserveMediaPickerPage()) return
  // #endif
  // #ifdef MP-WEIXIN || APP && VUE3-VAPOR
  if (preserveMediaPickerPage()) return
  // #endif
  invalidate()
})
// A failed permission/read must not reappear from stale state when the user retries.
watch(
  error,
  (message) => {
    if (message) data.value = null
  },
  { flush: 'sync' }
)
onLoad((options) => {
  id.value = options?.id?.trim() || ''
  if (id.value) void load()
})
onShow(() => {
  if (resumeMediaPickerPage()) return
  if (id.value && !loading.value) void load()
})
type Reaction = { id: string; kind: 'like' | 'bookmark'; enabled: boolean }
const loginAction = useLoginAction<Reaction>((intent) => applyReaction(intent, true))
async function react(kind: 'like' | 'bookmark') {
  if (!data.value || mutation.busy.value) return
  const p = data.value.post
  const intent = {
    id: p.id,
    kind,
    enabled: auth.signedIn ? !(kind === 'like' ? p.liked : p.saved) : true
  }
  if (!loginAction.requireLogin(intent)) return
  await applyReaction(intent)
}
async function applyReaction(intent: Reaction, resumed = false) {
  if (id.value !== intent.id) return
  await mutation.run(async () => {
    const scope = auth.context
    invalidate()
    let result: Post
    try {
      result = await write<Post>('reaction', intent)
    } catch (failure) {
      if (resumed && auth.context === scope) await load()
      throw failure
    }
    if (id.value !== intent.id) return
    if (data.value?.post.id === intent.id) data.value = { ...data.value, post: result }
    else await load()
    if (resumed && auth.context === scope)
      showMobileNotice({ title: intent.kind === 'like' ? '已点赞' : '已收藏', icon: 'none' })
  })
}
</script>
<template>
  <FishingShell title="鱼情详情" back>
    <view class="fishing-content stack">
      <FishingEmptyState v-if="!id" icon="document" title="鱼情链接不完整" show-actions>
        <MobileAction class="secondary" @click="returnToHomeTab('feed')">返回钓友圈</MobileAction>
      </FishingEmptyState>
      <MobileSkeleton v-else-if="loading && !data" label="正在读取这份鱼情…" />
      <MobileLoadError
        v-else-if="error"
        :message="error"
        @retry="load"
      />
      <FishingEmptyState v-else-if="!data?.post" icon="document" title="暂时无法查看这条鱼情" show-actions>
        <MobileAction class="secondary" @click="returnToHomeTab('feed')">返回钓友圈</MobileAction>
      </FishingEmptyState>
      <template v-else>
        <ContentReviewStatus
          :id="data.post.id"
          type="post"
          :status="data.post.status"
          :update="data.post.content_update"
          :owner="data.post.author.id"
        />
        <PostCard
          :post="data.post"
          full
          :busy="mutation.busy.value"
          @react="react"
          @deleted="deleted"
        />
        <ContentDetailTools v-if="data.post.author.id === auth.userId">
          <ContentOwnerActions
          :id="data.post.id"
          type="post"
          :owner="data.post.author.id"
          :audience="data.post.audience"
          :revision="data.post.review_revision"
          :update="data.post.content_update"
          compact
          @changed="load"
          />
          <ContentDeleteAction class="post-detail__delete" :id="data.post.id" type="post" :owner="data.post.author.id" compact :disabled="mutation.busy.value" @deleted="deleted" />
        </ContentDetailTools>
        <ContentReportAction class="post-detail__report" :id="data.post.id" type="post" :owner="data.post.author.id" />
      </template>
      <text v-if="mutation.error.value && !error" class="error" role="alert">{{
        mutation.error.value
      }}</text>
    </view>
  </FishingShell>
</template>
<style scoped>
/* #ifdef APP-ANDROID */
.post-detail__delete { margin-top: 8px; }
/* #endif */
/* #ifdef APP-HARMONY */
.post-detail__delete { margin-top: 16px; }
.post-detail__report { margin-top: 12px; }
/* #endif */
</style>
