<script setup lang="ts">
import { nativeMenuRowStyle } from '@mobile-core/native-style-tokens'
import { optionLabel } from '@/api/content/dictionaries'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import ReviewLogin from '@/components/account/ReviewLogin/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import { moderation } from '@/api/content/moderation'
import { relativeTime } from '@/utils/shared/rules'
import type { ReviewQueue, ReviewSummary, ReviewCursor } from '@/utils/content/moderation'
import { reportTypeLabels } from '@/utils/content/content-reports'
import { useReviewQueue } from '@/composables/review/useReviewQueue'

const { auth, items, next, loading, loadingMore, error, moreError, load, requestMore } =
  useReviewQueue<ReviewSummary, ReviewCursor>(
    cursor => moderation<ReviewQueue>('queue', { cursor }),
    item => item.type + ':' + item.id
  )
</script>
<template>
  <FishingShell title="内容审核" back>
    <view class="fishing-content stack">
      <ReviewLogin v-if="!auth.signedIn" />
      <template v-else>
        <view class="panel fishing-menu">
          <MobileAction class="list-row" :style="nativeMenuRowStyle()" @click="uni.navigateTo({ url: '/pages/content-report/index?review=1' })">
            <view class="fishing-menu__icon"><MobileIcon name="shield" :size="18" /></view>
            <text class="menu-label grow mobile-inline-item--tight moderation-link">社区举报与纠错</text>
            <MobileIcon name="chevron" :size="16" />
          </MobileAction>
          <MobileAction class="list-row list-row--last" :style="nativeMenuRowStyle(true)" @click="uni.navigateTo({ url: '/pages/map/Marks?review=1' })">
            <view class="fishing-menu__icon"><MobileIcon name="location" :size="18" /></view>
            <text class="menu-label grow mobile-inline-item--tight moderation-link">禁钓提醒审核</text>
            <MobileIcon name="chevron" :size="16" />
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
            v-for="(item, index) in items"
            :key="`${item.type}-${item.id}`"
            class="list-row"
            :class="index === items.length - 1 ? 'list-row--last' : 'list-row--inset-minimum'"
            :aria-label="`审核${item.is_update ? '修改' : ''}：${item.title}`"
            @click="
              uni.navigateTo({
                url: `/pages/moderation/Detail?type=${item.type}&id=${item.id}${item.is_update ? '&update=1' : ''}`
              })
            "
          >
            <view class="stack stack--tight grow moderation-copy">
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
        <MobileListFooter class="moderation-footer" :loading="loadingMore" :error="moreError"
          auto-load :auto-load-key="next ? JSON.stringify(next) : ''"
          :can-load-more="!!next && !loading && !error" :finished="!next && !loading && !error"
          :count="items.length" loading-label="正在加载更多待审内容…"
          error-title="更多待审内容暂未加载" @more="requestMore" />
        <text class="caption mobile-stack-item">仅审核共享内容，不读取私人日志或隐藏坐标。</text>
      </template>
    </view>
  </FishingShell>
</template>
<style scoped>
/* #ifdef APP-HARMONY */
.moderation-link { margin-left: 12px; }
.moderation-link, .moderation-copy { margin-right: 12px; }
.moderation-footer { margin-top: var(--mobile-stack-gap, 12px); }
/* #endif */
</style>
