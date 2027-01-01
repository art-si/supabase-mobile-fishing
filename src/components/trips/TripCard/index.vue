<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import { useLongPressAction } from '@mobile-core/long-press-action'
import { useAuthStore } from '@/stores/auth'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileActionPair from '@mobile-core/components/MobileActionPair.vue'
// #ifdef APP-ANDROID || APP-HARMONY
import MobileGlassCardLight from '@mobile-core/components/MobileGlassCardLight.vue'
// #endif
import ContentDeleteAction from '../../content/ContentDeleteAction/index.vue'
import FishingPhotos from '../../media/FishingPhotos/index.vue'
import FishFacts from '../FishFacts/index.vue'
import TripCatchList from './modules/TripCatchList.vue'
import { editRoute } from '@/utils/content/content-edit'
import type { Trip } from '@/utils/shared/models'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'TripCard' })
const props = defineProps<{ trip: Trip; owner: string; busy?: boolean }>()
const emit = defineEmits<{ use: [intent: 'repeat' | 'share'] }>()
const auth = useAuthStore(), card = ref<unknown>(), deletion = ref<InstanceType<typeof ContentDeleteAction>>()
const owned = computed(() => Boolean(props.owner) && props.owner === auth.userId)
const longPress = useLongPressAction(() => deletion.value?.open(), () => owned.value && !props.busy, card)
watch(() => [props.trip.id, props.owner, auth.context], longPress.reset, { flush: 'sync' })
onHide(longPress.reset)
function remove() { if (longPress.allowClick()) deletion.value?.open() }
function edit() { if (longPress.allowClick()) uni.navigateTo({ url: editRoute('trip', props.trip.id) }) }
function use(intent: 'repeat' | 'share') { if (longPress.allowClick()) emit('use', intent) }
</script>
<template>
  <view ref="card" class="panel stack mobile-list-card trip-card"
    @touchstart="longPress.begin" @touchmove="longPress.track"
    @longpress="longPress.hold" @touchend="longPress.release" @touchcancel="longPress.cancel">
    <!-- #ifdef APP-ANDROID || APP-HARMONY -->
    <MobileGlassCardLight />
    <!-- #endif -->
    <text class="caption">{{ trip.occurred_on }} · 私人日志</text>
    <text class="heading trip-card__section">{{ trip.title }}</text>
    <text class="body trip-card__section">{{ trip.body }}</text>
    <FishingPhotos v-if="trip.media?.length" class="trip-card__section" :media="trip.media" :label="`${trip.title}的照片`" />
    <FishFacts class="trip-card__section" :method="trip.method" :bait="trip.bait" />
    <TripCatchList class="trip-card__section" :trip="trip" />
    <MobileActionPair class="trip-card__section">
      <template #leading>
        <MobileAction class="text-action trip-card__action" block :disabled="busy" @click="edit">
          <text class="trip-card__label">编辑日志</text>
        </MobileAction>
      </template>
      <template #trailing>
        <MobileAction class="text-action trip-card__action" block :disabled="busy" @click="use('repeat')">
          <text class="trip-card__label">再记一次</text>
        </MobileAction>
      </template>
    </MobileActionPair>
    <MobileActionPair class="trip-card__section" :single="!owned">
      <template #leading>
        <MobileAction class="text-action trip-card__action" block :disabled="busy" @click="use('share')">
          <text class="trip-card__label">生成分享草稿</text>
        </MobileAction>
      </template>
      <template #trailing>
        <MobileAction v-if="owned" class="text-action trip-card__action" block :aria-label="`删除日志：${trip.title}`"
          :disabled="busy" @click="remove">
          <text class="trip-card__label trip-card__label--delete">删除日志</text>
        </MobileAction>
      </template>
    </MobileActionPair>
    <ContentDeleteAction ref="deletion" :id="trip.id" type="trip" :owner="owner" :title="trip.title" :show-button="false" :disabled="busy" />
  </view>
</template>
<style scoped>
/* #ifdef APP-ANDROID || APP-HARMONY */
.trip-card { position: relative; background-image: none; }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.trip-card__section { margin-top: var(--mobile-list-card-gap, 8px); }
/* #endif */
.trip-card__action { min-height: 48px; padding: 0 8px; align-items: center; justify-content: center; }
.trip-card__label {
  flex-shrink: 1;
  min-width: 0;
  color: var(--lake);
  font-size: var(--fishing-action-size, 14px);
  line-height: 1.45;
  text-align: center;
}
.trip-card__label--delete { color: var(--danger); }
</style>
