<script setup lang="ts">
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'

import { ref, watch } from 'vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import { useListEnd } from '@/composables/lists/useListEnd'
import DiscussionAvatar from '../../DiscussionAvatar/index.vue'
import type { DiscussionPerson } from '@/utils/shared/models'
import { read } from '@/api/content/repository'
import { useAuthStore } from '@/stores/auth'
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = defineProps<{ target: string; count: number }>()
const auth = useAuthStore()
const people = ref<DiscussionPerson[]>([]), next = ref<string | null>(null)
const loading = ref(false), failed = ref(false)
const refreshing = ref(false)
defineExpose({ refresh, reachBottom })
let version = 0
function openProfile(id: string) {
  uni.navigateTo({ url: '/pages/people/Detail?id=' + encodeURIComponent(id) })
}
async function load(append = false) {
  if (!props.target || !props.count || loading.value || (append && !next.value)) return
  const current = version
  loading.value = true
  failed.value = false
  try {
    const page = await read<{ items: DiscussionPerson[]; next: string | null }>('discussion_likes',
      { target: props.target, cursor: append ? next.value : null })
    if (current !== version) return
    const previous = new Set(people.value.map(person => person.id))
    people.value = append ? [...people.value, ...page.items.filter(person => !previous.has(person.id))] : page.items
    next.value = page.next
  } catch {
    if (current === version) failed.value = true
  } finally { if (current === version) loading.value = false }
}
async function refresh() {
  if (refreshing.value || loading.value) return
  const current = version
  refreshing.value = true
  try { await load() } finally { if (current === version) refreshing.value = false }
}
function reachBottom() {
  if (!refreshing.value && !failed.value) void load(true)
}
watch([() => props.target, () => props.count, () => auth.context], (_, __, cleanup) => {
  refreshing.value = false
  people.value = []; next.value = null; loading.value = failed.value = false
  cleanup(() => { version++ })
  void load()
}, { immediate: true })
const end = useListEnd('.discussion-likes__end', () => !!next.value && !loading.value && !failed.value,
  () => void load(true))
</script>
<template>
    <view class="discussion-likes__list" aria-label="赞过的钓友">
      <view v-if="loading && !people.length" role="status" aria-label="正在读取点赞名单…">
        <view aria-hidden="true">
          <MobileSkeleton v-for="index in Math.min(count, 8)" :key="index"
            class="fishing-person-loading" bare row="icon" label="正在读取点赞名单…" />
        </view>
      </view>
      <MobileAction v-else-if="failed && !people.length" class="text-action" @click="load()">重新读取点赞名单</MobileAction>
      <text v-else-if="!people.length" class="caption">暂无公开的点赞名单</text>
      <MobileAction v-for="person in people" :key="person.id" class="discussion-likes__row"
        :aria-label="`查看${person.nickname}的主页`" @click="openProfile(person.id)">
        <DiscussionAvatar :person="person" />
        <text class="discussion-likes__name">{{ person.nickname || '钓友' }}</text>
        <MobileIcon name="chevron" :size="16" color="var(--reed)" />
      </MobileAction>
      <!-- #ifdef H5 -->
      <span v-if="next" ref="end" class="discussion-likes__end" aria-hidden="true" />
      <!-- #endif -->
      <!-- #ifdef MP-WEIXIN -->
      <view v-if="next" class="discussion-likes__end" aria-hidden="true" />
      <!-- #endif -->
      <MobileListFooter v-if="people.length" :loading="loading && !refreshing" :can-load-more="!!next && !refreshing" :error="failed ? '点赞名单未能更新' : ''"
        :finished="!next && !failed" :count="people.length" @more="load(true)" />
    </view>
</template>
<style scoped>
.discussion-likes__list { padding: 12px 0; }
.discussion-likes__end { display: block; height: 1px; }
.discussion-likes__name { flex: 1; min-width: 0; margin: 0 12px; overflow-wrap: anywhere; font-size: var(--fishing-name-size); font-weight: 600; }
</style>
