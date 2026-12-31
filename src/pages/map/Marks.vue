<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { computed, ref, watch } from 'vue'
import { onLoad, onShow, onHide, onUnload, onReachBottom } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import ZoneInfo from '@/components/location/ZoneInfo/index.vue'
// #ifdef H5
import ZoneMapPreview from '@/components/location/ZoneMapPreview/index.vue'
// #endif
// #ifdef APP-ANDROID || APP-HARMONY
import NativeZoneMapPreview from './modules/NativeZoneMapPreview.vue'
// #endif
// #ifdef MP-WEIXIN || APP
// #ifndef APP-ANDROID || APP-HARMONY
import StaticMapPreview from '@/components/location/StaticMapPreview/index.vue'
// #endif
// #endif
import MobileGlassDisclosure from '@mobile-core/components/MobileGlassDisclosure.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { useListRefresh } from '@/composables/lists/useListRefresh'
import { isTransientRequestError } from '@/api/http'
import { zonesRead, zonesMine, zonesWrite } from '@/api/map/zones'
import type { Zone, ZonePage } from '@/utils/map/zones/zones'
import { createId, errorText } from '@/utils/shared/rules'
const auth = useAuthStore(),
  review = ref(false),
  status = ref('pending'),
  items = ref<Zone[]>([]),
  next = ref<ZonePage['next']>(null),
  loading = ref(false),
  loadingMore = ref(false),
  error = ref(''),
  moreError = ref(''),
  busy = ref(false),
  feedback = ref(''),
  confirm = ref(false),
  target = ref<Zone | null>(null),
  decision = ref('withdraw'),
  reason = ref(''),
  reasonMissing = ref(false),
  expanded = ref(''),
  stale = ref(false)
const reviewing = computed(() => review.value && !!target.value)
let version = 0,
  requestId = ''
function clear() {
  version++
  items.value = []
  next.value = null
  target.value = null
  confirm.value = false
  loading.value = false
  loadingMore.value = false
  busy.value = false
  expanded.value = ''
  reason.value = ''
  reasonMissing.value = false
  feedback.value = ''
  error.value = ''
  moreError.value = ''
}
onReachBottom(() => {
  if (!error.value && !moreError.value && !busy.value) void load(true)
})
useListRefresh(async () => {
  version++; loading.value = loadingMore.value = false
  await load()
}, () => auth.signedIn && !busy.value && !confirm.value && !reviewing.value)
async function load(more = false) {
  if (!auth.signedIn || busy.value || reviewing.value || loading.value || (more && !next.value)) return
  const current = ++version
  loading.value = true
  loadingMore.value = more
  error.value = ''
  moreError.value = ''
  stale.value = false
  try {
    const data = review.value
      ? await zonesRead<ZonePage>('review', {
          status: status.value,
          cursor: more ? next.value : null
        })
      : await zonesMine(more ? next.value : null)
    if (current !== version) return
    items.value = more ? [...items.value, ...data.items] : data.items
    next.value = data.next
  } catch (e) {
    if (current === version) {
      if (more && isTransientRequestError(e)) {
        moreError.value = errorText(e)
        return
      }
      items.value = []
      next.value = null
      error.value = errorText(e)
    }
  } finally {
    if (current === version) {
      loading.value = false
      loadingMore.value = false
    }
  }
}
function prepare(zone: Zone, value: string) {
  if (busy.value || reviewing.value || (review.value && loading.value)) return
  target.value = zone
  decision.value = value
  requestId = createId()
  reason.value = ''
  reasonMissing.value = false
  feedback.value = ''
  confirm.value = !review.value
  stale.value = false
}
function cancelReview() {
  target.value = null
  reason.value = ''
  feedback.value = ''
  stale.value = false
}
function reloadReview() {
  cancelReview()
  void load()
}
watch(reason, value => {
  if (value.trim()) reasonMissing.value = false
})
async function act() {
  if (!target.value || busy.value) return
  if (review.value && !reason.value.trim()) {
    reasonMissing.value = true
    return
  }
  const current = version
  busy.value = true
  feedback.value = ''
  try {
    await zonesWrite(review.value ? 'decide' : 'withdraw', {
      id: target.value.id,
      request_id: requestId,
      revision: target.value.revision,
      ...(review.value ? { decision: decision.value, reason: reason.value.trim() } : {})
    })
    if (current !== version) return
    confirm.value = false
    target.value = null
    showMobileNotice({ title: review.value ? '已保存处理结果' : '已撤回标记', icon: 'none' })
    busy.value = false
    await load()
  } catch (e) {
    if (current === version) {
      feedback.value = errorText(e)
      stale.value = ['REVIEW_CONFLICT', 'INVALID_TRANSITION', 'FORBIDDEN'].includes(
        (e as { code?: string }).code || ''
      )
      if (!review.value && stale.value) confirm.value = false
    }
  } finally {
    if (current === version) busy.value = false
  }
}
onLoad((options) => {
  review.value = options?.review === '1'
})
onShow(() => {
  void load()
})
onHide(clear)
onUnload(clear)
watch(
  () => auth.context,
  () => {
    clear()
    void load()
  },
  { flush: 'sync' }
)
const reviewTabs = [
  { value: 'pending', label: '待审核' },
  { value: 'published', label: '已公开' }
]

function changeStatus(next: string) {
  if (next === status.value || busy.value || reviewing.value) return
  clear()
  status.value = next
  void load()
}
</script>
<template>
  <FishingShell :title="review ? '禁钓提醒审核' : '我的标记'" back>
    <view class="fishing-content stack">
      <FishingEmptyState v-if="!auth.signedIn" icon="location" show-actions
        :title="review ? '仅审核员可访问' : '查看已提交的标记'"
        :description="review ? '请登录已获审核权限的账号。' : '登录后查看自己提交的禁钓提醒。'">
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
      <template v-else>
        <view class="row row--between">
          <MobileSegmented surface="hybrid" v-if="review" style="flex: 1; min-width: 0" label="审核状态" :model-value="status"
            :options="reviewTabs" :disabled="busy || reviewing" @update:model-value="changeStatus" />
          <text v-else class="muted">圈选的参考范围与处理状态</text>
          <MobileAction class="text-action" :class="{ 'mark-review-refresh': review }" :disabled="loading || busy || reviewing" @click="load()">
            {{ loading && !loadingMore && items.length ? '刷新中' : '刷新' }}
          </MobileAction>
        </view>
        <text v-if="review" class="caption mobile-stack-item"
          >逐条核实依据、地点和期限。通过后仍是钓友提醒，不成为官方公告。</text
        >
        <MobileLoadError v-if="error" class="mobile-stack-item" title="标记未加载" :message="error" @retry="load()" />
        <MobileSkeleton v-if="loading && !loadingMore && !items.length" class="mobile-stack-item" row="text" label="正在读取标记…" />
        <FishingEmptyState v-if="!loading && !error && !items.length && !next" class="mobile-stack-item"
          icon="location" :title="review ? '没有符合条件的提醒。' : '暂无禁钓标记'"
          :description="review ? undefined : '提交的禁钓提醒和处理进度会显示在这里。'"
          :show-actions="!review">
          <MobileAction v-if="!review" class="secondary" @click="uni.navigateTo({ url: '/pages/map/index' })">查看水域地图</MobileAction>
        </FishingEmptyState>
        <view v-for="zone in items" :key="zone.id" class="panel stack mobile-stack-item">
          <ZoneInfo :zone="zone" personal @refresh="load()" />
          <text class="caption mobile-stack-item"
            >中心：{{ zone.longitude.toFixed(5) }}, {{ zone.latitude.toFixed(5) }}（GCJ-02）</text
          >
          <MobileGlassDisclosure class="mobile-stack-item" title="预览参考范围"
            :model-value="expanded === zone.id" @update:model-value="expanded = $event ? zone.id : ''">
            <!-- #ifdef H5 -->
            <ZoneMapPreview v-if="expanded === zone.id" :circle="zone" />
            <!-- #endif -->
            <!-- #ifdef APP-ANDROID || APP-HARMONY -->
            <NativeZoneMapPreview v-if="expanded === zone.id" :key="zone.id + '-' + zone.revision" :zone="zone" />
            <!-- #endif -->
            <!-- #ifdef MP-WEIXIN || APP -->
            <!-- #ifndef APP-ANDROID || APP-HARMONY -->
            <StaticMapPreview
              v-if="expanded === zone.id"
              :target="{ longitude: zone.longitude, latitude: zone.latitude, radiusM: zone.radius_m }"
              :prohibited="!zone.feedback?.released"
            />
            <!-- #endif -->
            <!-- #endif -->
          </MobileGlassDisclosure>
          <template v-if="review">
            <text v-if="zone.own" class="caption">不能审核自己的标记。</text>
            <template v-else
              ><MobileField
                v-if="target?.id === zone.id"
                v-model="reason"
                :field="`zone-review-${zone.id}`"
                label="核验与处理说明"
                multiline
                :focus="target?.id === zone.id"
                :maxlength="500"
                :disabled="busy"
                :error="reasonMissing ? '请先填写核验与处理说明。' : ''"
                hint="先核实地点、现场依据与期限；不能以社区审核代替政府认定"
              /><view v-else class="mobile-action-group mobile-stack-item--tight mark-review-section"
                ><MobileAction
                  v-if="zone.status === 'pending'"
                  class="secondary mark-review-action"
                  :disabled="loading || busy || reviewing"
                  @click="prepare(zone, 'published')"
                  >通过提醒</MobileAction
                ><MobileAction
                  v-if="zone.status === 'pending'"
                  class="secondary mark-review-action mark-review-reject"
                  :disabled="loading || busy || reviewing"
                  @click="prepare(zone, 'rejected')"
                  >退回</MobileAction
                ><MobileAction
                  v-if="zone.status === 'published'"
                  class="secondary mark-review-action"
                  :disabled="loading || busy || reviewing"
                  @click="prepare(zone, 'hidden')"
                  >隐藏</MobileAction
                ></view
              ></template
            >
          </template>
          <MobileAction
            v-else-if="zone.status !== 'withdrawn'"
            class="text-action mark-review-section"
            :disabled="busy"
            @click="prepare(zone, 'withdraw')"
            >撤回标记</MobileAction
          >
          <view v-if="target?.id === zone.id && review" class="stack"
            ><text class="name"
              >将{{
                decision === 'published'
                  ? '通过这条钓友提醒'
                  : decision === 'rejected'
                    ? '退回这条提醒'
                    : '隐藏这条提醒'
              }}</text
            ><text v-if="feedback" class="error" role="alert">{{ feedback }}</text
            ><MobileAction v-if="stale" class="secondary mobile-stack-item--tight" @click="reloadReview">重新读取</MobileAction
            ><MobileAction v-else class="primary mobile-stack-item--tight" :disabled="busy" @click="act">{{
              busy
                ? '正在处理…'
                : decision === 'published'
                  ? '确认通过'
                  : decision === 'rejected'
                    ? '确认退回'
                    : '确认隐藏'
            }}</MobileAction
            ><MobileAction class="text-action mobile-stack-item--tight" :disabled="busy" @click="cancelReview"
              >取消</MobileAction
            ></view
          >
        </view>
        <MobileListFooter class="mark-review-section" :loading="loadingMore" :error="moreError"
          :can-load-more="!!next && !loading && !error && !busy && !reviewing" :finished="!next && !loading && !error"
          :count="items.length" loading-label="正在加载更多标记…"
          error-title="更多标记暂未加载" @more="load(true)" />
        <MobileLoadError v-if="!review && stale && feedback" inline title="标记状态已变化" :message="feedback" @retry="load()" />
      </template>
    </view>
    <MobileConfirmDialog
      v-if="!review"
      v-model="confirm"
      title="撤回这条标记？"
      message="其他人将无法继续读取这个圈选提醒，你仍可在自己的记录中查看。"
      confirm-text="撤回标记"
      busy-text="正在撤回…" keep-open-on-confirm :busy="busy"
      @confirm="act"
    >
      <text v-if="feedback" class="error" role="alert">{{ feedback }}</text>
    </MobileConfirmDialog>
  </FishingShell>
</template>
<style scoped>
/* #ifdef APP && VUE3-VAPOR */
.mark-review-reject { margin-left: 8px; }
/* #endif */
/* #ifdef APP-HARMONY */
.mark-review-refresh { margin-left: var(--fishing-gap, 10px); }
.mark-review-section { margin-top: var(--mobile-stack-gap, 12px); }
.mark-review-action { flex: 1; min-width: 0; }
/* #endif */
</style>
