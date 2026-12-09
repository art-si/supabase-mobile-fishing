<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileActionPair from '@mobile-core/components/MobileActionPair.vue'

import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import FishingPhotos from './FishingPhotos.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import { useResource } from '@/composables/useResource'
import { useMutation } from '@/composables/useMutation'
import { useAuthStore } from '@/stores/auth'
import { read, write } from '@/services/repository'
import { reportCategories, localReportTime, type WaterReport } from '@/domain/water-report'
import { unknownErrorMessage } from '@/domain/user-errors'
import type { Page } from '@/domain/models'

defineOptions({ options: { styleIsolation: 'apply-shared' } })
const emit=defineEmits<{open:[report:WaterReport];edit:[report:WaterReport];create:[];busy:[value:boolean]}>()
const auth=useAuthStore(), mutation=useMutation(), confirm=ref(false),target=ref<WaterReport|null>(null)
const storageNotice=ref('')
const empty: Page<WaterReport> = { items: [], next: null }
const { data, error, loading, load } = useResource(
  async () => auth.userId ? read<Page<WaterReport>>('water_reports', { cursor: null }) : empty,
  empty
)
const more = useMutation()
async function loadMore() {
  const previous = data.value, scope = auth.context
  if (!previous.next || loading.value || mutation.busy.value || error.value) return
  await more.run(async () => {
    try {
      const page = await read<Page<WaterReport>>('water_reports', { cursor: previous.next })
      if (data.value !== previous || auth.context !== scope || loading.value) return
      const ids = new Set(previous.items.map(item => item.id))
      data.value = { items: [...previous.items, ...page.items.filter(item => !ids.has(item.id))], next: page.next }
    } catch (cause) {
      if (data.value === previous && auth.context === scope) throw cause
    }
  })
}
async function refresh() {
  if (mutation.busy.value) return
  more.error.value = ''
  await load()
}
defineExpose({ refresh, reachBottom: () => { if (!more.error.value) void loadMore() } })
onMounted(()=>void load())
watch(()=>auth.context,()=>{confirm.value=false;target.value=null;more.error.value='';mutation.error.value='';storageNotice.value=''})
watch(mutation.busy,value=>emit('busy',value))
onHide(()=>{confirm.value=false;target.value=null})
onBeforeUnmount(()=>{confirm.value=false;target.value=null;emit('busy',false)})
function askRemove(report:WaterReport){mutation.error.value='';target.value=report;confirm.value=true}
async function remove(){
 const selected=target.value
 const owner=auth.userId, scope=auth.context
 if(!selected)return
 await mutation.run(async()=>{
  try {
   await write('delete_water_report',{id:selected.id})
  } catch (failure) {
   if (scope === auth.context && confirm.value) throw failure
   return
  }
  if (scope !== auth.context) return
  data.value = { ...data.value, items: data.value.items.filter(item => item.id !== selected.id) }
  storageNotice.value = ''
  try{
   uni.removeStorageSync(`dyj.live.draft.${owner}.water-report.edit.${selected.id}`)
  }catch{storageNotice.value='这份材料已删除，本机遗留草稿未能清理，不会恢复云端记录。'}
  target.value=null
  confirm.value=false
  uni.showToast({ title:'已删除上报材料', icon:'none' })
 })
}
</script>
<template>
  <view class="stack report-records">
    <text class="caption">仅你可见。可查看、编辑和删除；官方受理情况以官方渠道回复为准。</text>
    <template v-if="!auth.userId">
      <text class="notice">登录后查看你私密保存的上报记录。</text>
      <MobileAction class="primary" @click="auth.requireLogin()">手机号登录</MobileAction>
    </template>
    <template v-else>
      <MobileLoadError v-if="error" title="上报记录暂未更新" :message="error" @retry="refresh" />
      <MobileSkeleton v-if="loading && !data.items.length" label="正在读取上报记录…" />
      <MobileLoadingStatus v-else-if="loading" label="正在更新上报记录…" />
      <view v-for="item in data.items" :key="item.id" class="panel stack report-records__item mobile-stack-item">
        <MobileAction class="report-records__content" aria-label="查看详情" :aria-describedby="'report-place-' + item.id"
          :disabled="mutation.busy.value" @click="emit('open',item)">
          <view class="report-records__header">
            <text class="name report-records__line">{{ reportCategories.find(category=>category.id===item.category)?.name }}</text>
            <text class="caption report-records__details" aria-hidden="true">查看详情</text>
          </view>
          <text class="caption report-records__line report-records__line--next">{{ localReportTime(new Date(item.observed_at)) }} · 私密保存</text>
          <text :id="'report-place-' + item.id" class="body report-records__line report-records__line--next">{{ item.location_label }}</text>
          <text class="caption report-records__line report-records__line--next report-records__description" :max-lines="2">{{ item.description }}</text>
        </MobileAction>
        <FishingPhotos v-if="item.media.length" class="mobile-stack-item" :media="item.media" label="上报记录附件" compact />
        <MobileActionPair class="mobile-stack-item">
          <template #leading>
            <MobileAction class="secondary" block :disabled="mutation.busy.value" @click="emit('edit',item)">编辑材料</MobileAction>
          </template>
          <template #trailing>
            <MobileAction class="danger" block :disabled="mutation.busy.value" @click="askRemove(item)">删除材料</MobileAction>
          </template>
        </MobileActionPair>
      </view>
      <template v-if="!loading && !error && !data.items.length">
        <text class="notice">还没有保存的上报记录。</text>
        <MobileAction class="secondary" @click="emit('create')">记录水域线索</MobileAction>
      </template>
      <MobileListFooter :loading="more.busy.value" :error="more.error.value"
        :can-load-more="!!data.next && !loading && !error && !mutation.busy.value"
        :finished="!data.next && !loading && !error" :count="data.items.length"
        loading-label="正在加载更多上报记录…" @more="loadMore" />
      <text v-if="data.items.length" class="caption">删除不会撤回已通过外部渠道发送的材料。</text>\n      <text v-if="storageNotice" class="notice" role="status">{{ storageNotice }}</text>
    </template>
    <MobileConfirmDialog v-model="confirm" title="删除这份材料？" message="将删除应用内的文字、位置和附件访问权限，无法恢复。已发送给官方的材料或下载副本不会删除。" confirm-text="删除材料"
      busy-text="正在删除…" keep-open-on-confirm :busy="mutation.busy.value" @confirm="remove">
      <text v-if="mutation.error.value" class="error" role="alert">{{ mutation.error.value === unknownErrorMessage ? '暂未确认删除结果，可再次尝试。' : mutation.error.value }}</text>
    </MobileConfirmDialog>
  </view>
</template>
<style scoped>
.report-records__header {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px 12px;
  /* #endif */
}
.report-records__details { color: var(--lake); }
.report-records__description {
  /* #ifndef APP && VUE3-VAPOR */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  /* #endif */
  overflow: hidden;
}
/* #ifdef APP && VUE3-VAPOR */
.report-records__content { align-items: stretch; justify-content: flex-start; }
.report-records__line { text-align: left; }
.report-records__line--next { margin-top: 6px; }
/* #endif */
</style>
