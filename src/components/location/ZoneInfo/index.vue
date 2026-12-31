<script setup lang="ts">
import MobileGlassBadge from '@mobile-core/components/MobileGlassBadge.vue'

import { computed } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import ZoneFeedback from './modules/ZoneFeedback.vue'
import type { Zone } from '@/utils/map/zones/zones'
import { safeSourceUrl, zoneSourceLabel, zoneStatus } from '@/utils/map/zones/zones'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'ZoneInfo' })
const props = defineProps<{ zone: Zone; personal?: boolean; inSheet?: boolean }>()
defineEmits<{ feedback: [zone: Zone]; refresh: []; keyboard: [height: number] }>()
const location = computed(() => {
  const text = props.zone.location_label?.trim()
  return text && !props.zone.title.includes(text) ? text : ''
})
const attribution = computed(() => {
  const { source, issuer, reporter, observed_on, expires_on } = props.zone
  const author = source === 'official' || source === 'notice'
    ? issuer || '属地主管部门'
    : reporter || (source === 'spot' ? '' : '钓友')
  return [author, observed_on, expires_on ? `截至 ${expires_on}` : ''].filter(Boolean).join(' · ')
})
function copy(url: string) {
  if (safeSourceUrl(url)) uni.setClipboardData({ data: url })
}
function openSpot() {
  if (props.zone.spot_id)
    uni.navigateTo({ url: '/pages/spot/Detail?id=' + encodeURIComponent(props.zone.spot_id) })
}
</script>
<template>
  <view class="zone-info">
    <view class="zone-info__place">
      <text class="zone-info__title" role="heading" aria-level="3">{{ zone.title }}</text>
      <text v-if="location" class="caption mobile-stack-item--tight">{{ location }}</text>
      <view class="zone-info__meta mobile-stack-item--tight">
        <MobileGlassBadge class="badge zone-info__source" compact :label="zoneSourceLabel(zone)" />
        <text v-if="attribution" class="caption zone-info__source" :class="{ 'zone-info__attribution': personal }">{{ attribution }}</text>
        <text v-if="personal" class="caption" :class="{ 'zone-info__status': !!attribution }">{{ zoneStatus[zone.status] }}</text>
      </view>
    </view>
    <text v-if="zone.description" class="body zone-description mobile-stack-item">{{ zone.description }}</text>
    <view v-if="zone.boundary_note || zone.water_attribution || (!zone.boundary && zone.source !== 'spot')"
      class="zone-info__boundary mobile-stack-item">
      <text v-if="zone.boundary_note" class="caption zone-info__note">{{ zone.boundary_note }}</text>
      <text v-if="zone.water_attribution" class="caption zone-info__note">水面边界：{{ zone.water_attribution }}</text>
      <text v-if="!zone.boundary && zone.source !== 'spot'" class="caption">旧记录未提供水域边界，暂不绘制围栏。</text>
    </view>
    <text v-if="zone.review_note" class="notice mobile-stack-item">处理说明：{{ zone.review_note }}</text>
    <MobileAction
      v-if="zone.spot_id"
      class="secondary zone-info__spot-action mobile-stack-item"
      @click="openSpot"
      ><text>查看上报钓位</text><MobileIcon name="chevron" :size="16" aria-hidden="true" /></MobileAction>
    <MobileAction
      v-if="safeSourceUrl(zone.source_url)"
      class="text-action"
      @click="copy(zone.source_url)"
      >{{ zone.source === 'official' || zone.source === 'notice' ? '复制公告原文链接' : '复制依据链接' }}</MobileAction
    >
    <MobileAction
      v-if="zone.boundary_source_url && safeSourceUrl(zone.boundary_source_url)"
      class="text-action"
      @click="copy(zone.boundary_source_url)"
      >复制边界来源链接</MobileAction
    >
    <MobileAction
      v-if="zone.water_source_url && safeSourceUrl(zone.water_source_url)"
      class="text-action"
      @click="copy(zone.water_source_url)"
      >复制水面来源链接</MobileAction
    >
    <ZoneFeedback
      v-if="(zone.source === 'official' || zone.source === 'community') && zone.status === 'published' && zone.boundary"
      :zone="zone"
      :in-sheet="inSheet"
      @keyboard="$emit('keyboard', $event)"
      @change="$emit('feedback', $event)"
      @refresh="$emit('refresh')"
    />
  </view>
</template>
<style scoped>
.zone-info,
.zone-info__place,
.zone-info__boundary {
  display: flex; flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
}
/* #ifndef APP && VUE3-VAPOR */
.zone-info {
  gap: 12px;
}
.zone-info__place {
  gap: 8px;
}
.zone-info__boundary {
  gap: 4px;
}
/* #endif */
.zone-info__title {
  color: var(--ink);
  font-size: var(--mobile-type-subtitle, 16px);
  font-weight: 600;
  line-height: 1.38;
  text-wrap: balance;
}
.zone-info__meta {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 4px 8px;
  /* #endif */
  min-width: 0;
}
.zone-description {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.55;
}
/* #ifdef APP && VUE3-VAPOR */
.zone-info__meta { flex-direction: row; }
.zone-info__source { margin-right: 8px; }
/* #ifdef APP-HARMONY */
.zone-info__attribution { margin-right: 0; }
.zone-info__status { margin-top: 4px; }
/* #endif */
.zone-info__note { margin-bottom: 4px; }
/* #endif */
</style>
