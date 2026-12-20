<script setup lang="ts">
import { optionLabel } from '@/services/dictionaries'
import { ref, watch } from 'vue'
import { onShow, onHide, onUnload, onReachBottom } from '@dcloudio/uni-app'
import FishingShell from '@/components/FishingShell.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import FishingEmptyState from '@/components/FishingEmptyState.vue'
import ReviewLogin from '@/components/ReviewLogin.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import { useAuthStore } from '@/stores/auth'
import { useListRefresh } from '@/composables/useListRefresh'
import { isTransientRequestError } from '@/services/http'
import { moderation } from '@/services/moderation'
import { errorText, relativeTime } from '@/domain/rules'
import type { ReviewQueue, ReviewSummary, ReviewCursor } from '@/domain/moderation'
import { reportTypeLabels } from '@/domain/content-reports'
const auth = useAuthStore(),
  items = ref<ReviewSummary[]>([]),
  next = ref<ReviewCursor | null>(null),
  loading = ref(false),
  loadingMore = ref(false),
  error = ref(''),
  moreError = ref('')
let version = 0
function clear() {
  version++
  items.value = []
  next.value = null
  loading.value = false
  loadingMore.value = false
  error.value = ''
  moreError.value = ''
}
function requestMore(automatic?: boolean) {
  // The page owns the latest read-error state; child props can lag a render.
  if (automatic === true && (error.value || moreError.value)) return
  void load(true)
}
// Web Vapor uses the visible footer observer. Its native reach-bottom bridge
// can still target an older cached page after navigating back to this route.
// #ifndef H5
onReachBottom(() => requestMore(true))
// #endif
useListRefresh(async () => {
  version++; loading.value = loadingMore.value = false
  await load()
}, () => auth.signedIn)
async function load(more = false) {
  if (!auth.signedIn || loading.value || (more && !next.value)) return
  const current = ++version
  loading.value = true
  loadingMore.value = more
  error.value = ''
  moreError.value = ''
  try {
    const data = await moderation<ReviewQueue>('queue', { cursor: more ? next.value : null })
    if (current !== version) return
    const combined = more ? [...items.value, ...data.items] : data.items
    items.value = combined.filter(
      (item, index) =>
        combined.findIndex((other) => other.id === item.id && other.type === item.type) === index
    )
    next.value = data.next
  } catch (e) {
    if (current !== version) return
    if (more && isTransientRequestError(e)) {
      moreError.value = errorText(e)
      return
    }
    // Never leave privileged content onscreen after a failed permission refresh.
    items.value = []
    next.value = null
    error.value = errorText(e)
  } finally {
    if (current === version) {
      loading.value = false
      loadingMore.value = false
    }
  }
}
watch(
  () => auth.userId,
  () => {
    clear()
    void load()
  }
)
onShow(() => {
  clear()
  void load()
})
onHide(clear)
onUnload(clear)
</script>
<template>
  <FishingShell title="内容审核" back>
    <view class="fishing-content stack">
      <ReviewLogin v-if="!auth.signedIn" />
      <template v-else>
        <view class="panel fishing-menu">
          <MobileAction class="list-row" @click="uni.navigateTo({ url: '/pages/content-report/index?review=1' })">
            <view class="fishing-menu__icon"><MobileIcon name="shield" :size="18" tone="accent" /></view>
            <text class="menu-label grow">社区举报与纠错</text>
            <MobileIcon name="chevron" :size="16" tone="muted" />
          </MobileAction>
          <MobileAction class="list-row list-row--last" @click="uni.navigateTo({ url: '/pages/map/marks?review=1' })">
            <view class="fishing-menu__icon"><MobileIcon name="location" :size="18" tone="accent" /></view>
            <text class="menu-label grow">禁钓提醒审核</text>
            <MobileIcon name="chevron" :size="16" tone="muted" />
          </MobileAction>
        </view>
        <view class="section-head mobile-stack-item"
          ><text class="heading">待审核</text
          ><MobileAction class="text-action" :disabled="loading" @click="load()"
            >{{ loading && !loadingMore && items.length ? '刷新中…' : '刷新列表' }}</MobileAction
          ></view
        >
        <MobileLoadError v-if="error" class="mobile-stack-item" title="无法读取审核列表" :message="error" @retry="load()" />
        <view v-if="items.length" class="panel mobile-stack-item">
          <MobileAction
            v-for="item in items"
            :key="`${item.type}-${item.id}`"
            class="list-row"
            :aria-label="`审核${item.is_update ? '修改' : ''}：${item.title}`"
            @click="
              uni.navigateTo({
                url: `/pages/moderation/detail?type=${item.type}&id=${item.id}${item.is_update ? '&update=1' : ''}`
              })
            "
          >
            <view class="stack stack--tight grow">
              <text class="caption"
                >{{ reportTypeLabels[item.type] }} ·
                {{ optionLabel('audience', item.audience) }}{{ item.is_update ? ' · 修改' : '' }}</text
              >
              <text class="name mobile-stack-item--tight">{{ item.title }}</text>
              <text class="caption mobile-stack-item--tight"
                >{{ item.author.nickname }} · {{ relativeTime(item.created_at) }}</text
              >
            </view>
            <MobileIcon name="chevron" :size="16" aria-hidden="true" />
          </MobileAction>
        </view>
        <MobileSkeleton v-if="loading && !loadingMore && !items.length" class="mobile-stack-item" row="text" label="正在读取待审内容…" />
        <FishingEmptyState
          v-else-if="!items.length && !error && !next"
          class="mobile-stack-item"
          icon="success"
          title="当前没有待审内容"
          description="社区举报与纠错可从上方入口处理。"
        />
        <MobileListFooter :loading="loadingMore" :error="moreError"
          auto-load :auto-load-key="next ? JSON.stringify(next) : ''"
          :can-load-more="!!next && !loading && !error" :finished="!next && !loading && !error"
          :count="items.length" loading-label="正在加载更多待审内容…"
          error-title="更多待审内容暂未加载" @more="requestMore" />
        <text class="caption mobile-stack-item">仅审核共享内容，不读取私人日志或隐藏坐标。</text>
      </template>
    </view>
  </FishingShell>
</template>
