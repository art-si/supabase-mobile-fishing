<script setup lang="ts">
import MobileGlassBadge from '@mobile-core/components/MobileGlassBadge.vue'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import ReviewLogin from '@/components/account/ReviewLogin/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'

import { contentReports } from '@/api/content/content-reports'
import { relativeTime } from '@/utils/shared/rules'
import {
  reportStatusLabels,
  reportTypeLabels,
  type ContentReport,
  type ContentReportPage,
  type ContentReportCursor
} from '@/utils/content/content-reports'
import { useReviewQueue } from '@/composables/review/useReviewQueue'
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'

const review = ref(false)
const sections = [
  { value: 'pending', label: '待处理' },
  { value: 'closed', label: '已处理' }
] as const
const section = ref<'pending' | 'closed'>('pending')
const { auth, items, next, loading, loadingMore, error, moreError, load, requestMore, reload } =
  useReviewQueue<ContentReport, ContentReportCursor>(
    cursor => contentReports<ContentReportPage>(review.value ? 'queue' : 'mine', { section: section.value, cursor }),
    row => row.id
  )
function change(value: 'pending' | 'closed') {
  if (section.value === value) return
  section.value = value
  reload()
}
onLoad(options => { review.value = options?.review === '1' })
</script>
<template>
  <FishingShell title="社区举报" back>
    <view class="fishing-content stack">
      <ReviewLogin v-if="review && !auth.signedIn" />
      <template v-else-if="!auth.signedIn">
        <FishingEmptyState
          icon="shield"
          title="登录后查看举报进度"
          description="举报记录不会向其他钓友公开。"
          show-actions
        >
          <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
        </FishingEmptyState>
      </template>
      <template v-else>
        <view class="section-head row--wrap">
          <MobileSegmented surface="hybrid"
            v-if="review" label="举报处理状态" fit single-row
            native-fit-size="lg"
            :model-value="section" :options="sections"
            @update:model-value="change"
          />
          <text v-else class="caption">社区内容与钓位纠错</text>
          <MobileAction class="text-action" :disabled="loading" @click="load()"
            >{{ loading && !loadingMore && items.length ? '刷新中…' : '刷新列表' }}</MobileAction
          >
        </view>
        <MobileLoadError v-if="error" class="mobile-stack-item" title="无法读取举报记录" :message="error" @retry="load()" />
        <template v-if="review">
          <view v-if="items.length" class="panel mobile-stack-item">
            <MobileAction
              v-for="(item, index) in items"
              :key="item.id"
              class="list-row report-queue__row"
              :class="{ 'report-queue__row--divided': index < items.length - 1 }"
              :aria-label="`处理举报：${item.title || reportTypeLabels[item.type]}`"
              @click="uni.navigateTo({ url: `/pages/content-report/Detail?id=${item.id}` })"
            >
              <view class="stack stack--tight grow report-queue__copy">
                <text class="caption"
                  >{{ reportTypeLabels[item.type] }} · {{ reportStatusLabels[item.status] }}</text
                >
                <text class="name report-text mobile-stack-item--tight">{{ item.title || '已举报内容' }}</text>
                <text class="caption mobile-stack-item--tight">{{ relativeTime(item.created_at) }}</text>
              </view>
              <MobileIcon name="chevron" :size="18" />
            </MobileAction>
          </view>
        </template>
        <template v-else>
          <view v-for="item in items" :key="item.id" class="panel content-report-record mobile-stack-item">
            <view class="content-report-record__header">
              <view class="content-report-record__state">
                <MobileGlassBadge class="badge" compact :warm="item.status === 'pending'" :label="reportStatusLabels[item.status]" />
                <text class="caption content-report-record__type">{{ reportTypeLabels[item.type] }}</text>
              </view>
              <text class="caption">{{ relativeTime(item.created_at) }}</text>
            </view>
            <text v-if="item.title && item.title !== reportTypeLabels[item.type]" class="name report-text content-report-record__title">{{ item.title }}</text>
            <view class="stack stack--tight content-report-record__reason">
              <text class="caption">问题说明</text>
              <text class="body report-text mobile-stack-item--tight">{{ item.reason }}</text>
            </view>
            <view v-if="item.resolution" class="stack stack--tight content-report-record__resolution">
              <view class="content-report-record__header">
                <text class="caption">处理说明</text>
                <text class="caption">{{ relativeTime(item.resolved_at || '') }}</text>
              </view>
              <text class="body report-text mobile-stack-item--tight">{{ item.resolution }}</text>
            </view>
          </view>
        </template>
        <view v-if="loadingMore || moreError || (!loading && !error && (next || items.length))" class="mobile-stack-item">
          <MobileListFooter :loading="loadingMore" :error="moreError"
            :can-load-more="!!next && !loading && !error" :finished="!next && !loading && !error"
            :count="items.length" loading-label="正在加载更多举报记录…"
            error-title="更多举报记录暂未加载" @more="requestMore" />
        </view>
        <MobileSkeleton v-if="loading && !loadingMore && !items.length" class="mobile-stack-item" row="text" label="正在读取举报记录…" />
        <FishingEmptyState
          v-else-if="!items.length && !error && !next"
          class="mobile-stack-item"
          icon="shield"
          :title="
            review
              ? section === 'pending'
                ? '当前没有待处理举报'
                : '还没有处理记录'
              : '还没有举报记录'
          "
          :description="
            review ? '这里处理社区内容和钓位纠错。' : '发现问题，可在鱼情或钓位详情提交说明。'
          "
        />
        <text class="caption mobile-stack-item">社区举报与水域线索上报相互独立，不代表已向政府部门报案。</text>
        <text v-if="items.some((item) => item.status !== 'pending')" class="caption mobile-stack-item"
          >处理结果记录当时的决定，不代表内容当前状态。</text
        >
      </template>
    </view>
  </FishingShell>
</template>
<style scoped>
.content-report-record {
  display: flex;
  flex-direction: column;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 14px;
  /* #endif */
  color: var(--ink);
}
.content-report-record__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px 12px;
  /* #endif */
}
.content-report-record__state {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: var(--fishing-gap-small);
  /* #endif */
}
.content-report-record__resolution {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
.report-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* #ifdef APP-HARMONY */
.report-queue__copy { margin-right: 12px; }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.content-report-record__title,
.content-report-record__reason,
.content-report-record__resolution { margin-top: 14px; }
.content-report-record__type { margin-left: 8px; }
.content-report-record__header, .content-report-record__state { flex-direction: row; }
.content-report-record__state { margin-right: 12px; }
/* #endif */
</style>
