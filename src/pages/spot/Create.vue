<script setup lang="ts">
import { useDraftUploadLogin } from '@/stores/drafts/draft-upload-login'

import { computed, ref, watch } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import ContentEditState from '@/components/content/ContentEditState/index.vue'
import SpotDeleteAction from '@/components/spots/SpotDeleteAction/index.vue'
import { useContentEdit } from '@/composables/content/useContentEdit'
import { editFields, spotDraftFields } from '@/utils/content/content-edit'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobileSelect from '@mobile-core/components/MobileSelect.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileControlRow from '@mobile-core/components/MobileControlRow.vue'
import MobileMediaUploader from '@mobile-core/components/MobileMediaUploader.vue'
import { preserveMediaPickerPage, resumeMediaPickerPage } from '@mobile-core/media-picker-session'
import MobileMultiChoice from '@mobile-core/components/MobileMultiChoice.vue'
import MobileComboField from '@mobile-core/components/MobileComboField.vue'
import MobileDateTimeField from '@mobile-core/components/MobileDateTimeField.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileGlassAccordion from '@mobile-core/components/MobileGlassAccordion.vue'
import { revealControl } from '@mobile-core/form-focus'
import { WaterNotFound } from '@/utils/platform/map/water-location'
import { locateSpot, describeSpotWater } from '@/utils/platform/map/spot-location'
import { spotEntryName, canSaveSpotPoint } from '@/utils/map/spots/spot-entry'
import type { SelectedPlace } from '@/utils/map/map'
import { fishSpeciesOptions, audienceOptions, waterTypeOptions, feeOptions, fishingStatusOptions } from '@/api/content/dictionaries'
import type { CompositionPhoto } from '@/utils/content/composition'
import { uploadPhoto, photoUploadRecoveryWithLogin, resolvePhotos } from '@/api/content/media'
import { sessionScope, assertSession } from '@/api/account/session'
import {
  freshSpot,
  createId,
  draftAudience,
  validCoordinates,
  validDate,
  errorText
} from '@/utils/shared/rules'
import { pickMap, consumeSelection } from '@/utils/platform/map/map-navigation'
import { useAuthStore } from '@/stores/auth'
import { useMutation } from '@/composables/requests/useMutation'
import { write } from '@/api/content/repository'
import { ApiError } from '@/api/http'
import { checkSpotProhibition, type SpotProhibition } from '@/api/map/spot-prohibition'
import type { Spot, Media } from '@/utils/shared/models'
import { useDraftOwner } from '@/composables/content/useDraftOwner'
import { useFishingFieldStyle } from '@/composables/useFishingFieldStyle'
import { leadSourceName, shareSources } from '../../../supabase/functions/_shared/discovery-contract'
const fieldStyle = useFishingFieldStyle()
const auth = useAuthStore(),
  draft = ref(freshSpot()),
  errors = ref<Record<string, string>>({})
const photos = ref<CompositionPhoto[]>([]),
  pageVisible = ref(true)
const locating = ref(false),
  locationResolved = ref(false),
  locationLabel = ref(''),
  locationError = ref(''),
  detailsOpen = ref(false)
const detailsAccordion = ref<InstanceType<typeof MobileGlassAccordion>>()
const detailsItems = [{
  id: 'spot-details', title: '补充钓位信息（选填）',
  subtitle: '到达说明、鱼情和现场照片', content: '',
}]
const detailsSelection = computed({
  get: () => detailsOpen.value ? 'spot-details' : '',
  set: (id: string) => { detailsOpen.value = id === 'spot-details' },
})
const exactPoint = computed(() => canSaveSpotPoint(draft.value, locationResolved.value))
const prohibition = ref<SpotProhibition | null>(null)
const prohibited = computed(() => prohibition.value?.blocked && !(editor.editing.value && draft.value.fishing_status === 'prohibited'))
const sourceHint = computed(() => {
  const platforms = [...new Set(shareSources(draft.value.description || '').map(leadSourceName))]
  return platforms.length ? `保存后可查看${platforms.join('、')}原文。`
    : '可粘贴小红书、抖音、微信公众号、头条、B 站分享链接。'
})
let locationVersion = 0
function invalidateLocation() {
  locationVersion++
  locating.value = false
}
function resetLocation() {
  invalidateLocation()
  locationResolved.value = false
  locationLabel.value = ''
  locationError.value = ''
  prohibition.value = null
}
const uploading = computed(() => photos.value.some((p) => p.busy || (!p.asset && !p.error)))
const fromAsset = (asset: Media): CompositionPhoto => ({
  key: createId(),
  path: asset.url || '',
  kind: 'image',
  asset,
  busy: false,
  error: ''
})
function syncPhotos() {
  draft.value.media = photos.value.flatMap((p) => (p.asset ? [p.asset] : []))
  if (photos.value.every(p => p.asset && !p.busy && !p.error)) delete errors.value.media
}
watch(() => draft.value.observed_on, date => {
  if (validDate(date)) delete errors.value.observed_on
})
watch(() => draft.value.water_type, type => {
  if (waterTypeOptions.value.some(option => option.id === type)) delete errors.value.water_type
})
function releasePhotos() {
  photos.value.forEach((p) => p.release?.())
  photos.value = []
}
let mediaOwner = auth.userId,
  active = true
const { busy, error, run } = useMutation()
const { owner, available, resetting } = useDraftOwner(() => {
  resetLocation()
  const retain =
    mediaOwner === auth.userId && !editor.editing.value && !!uni.getStorageSync(draftKey())
  const pending = retain ? photos.value.filter((p) => !p.asset) : []
  for (const photo of photos.value) if (!pending.includes(photo)) photo.release?.()
  mediaOwner = auth.userId
  photos.value = []
  editor.reset()
  draft.value = freshSpot()
  detailsOpen.value = false
  errors.value = {}
  saved = false
  if (editor.editing.value) void loadEdit()
  else {
    restore()
    void initializeLocation()
  }
  for (const photo of pending) {
    photo.error = ''
    photo.needsLogin = false
    photo.busy = false
  }
  photos.value.push(...pending)
})
const editor = useContentEdit({
  latest: true,
  type: () => 'spot',
  owner,
  draft,
  hydrate: ({ item }) => {
    const spot = item as Spot
    draft.value = { ...spotDraftFields(spot), media: spot.media || [] }
  }
})
const locationFollowsStatus = computed(() => {
  // #ifdef APP-HARMONY && VUE3-VAPOR
  // ContentEditState supplies spacing on each visible notice.
  return false
  // #endif
  // #ifndef APP-HARMONY && VUE3-VAPOR
  return editor.editing.value
  // #endif
})
const { uploadLogin, resumeDraftUploads } = useDraftUploadLogin(photos, {
  owner, draft, sessionScope, editing: editor.editing, pageVisible, available
})
async function loadEdit(discard = false) {
  resetLocation()
  await editor.load(discard)
  if (editor.ready.value) {
    releasePhotos()
    photos.value = (draft.value.media || []).map(fromAsset)
    error.value = ''
    if (draft.value.precision === 'exact') void resolveStoredLocation()
  }
}
let draftRestored = false
function checkNewDefaults() {
  if (editor.editing.value) return
  if (draft.value.water_type === '自然水域' && !waterTypeOptions.value.some(o => o.id === draft.value.water_type))
    draft.value.water_type = ''
  if (draft.value.fee_note === '未核实' && !feeOptions.value.some(o => o.id === draft.value.fee_note))
    draft.value.fee_note = ''
}
watch([waterTypeOptions, feeOptions], checkNewDefaults)
function restore() {
  try {
    const existing = uni.getStorageSync(draftKey())
    if (existing?.id) {
      const { detailsExpanded, ...stored } = existing
      draft.value = { ...stored, audience: draftAudience(stored.audience) }
      detailsOpen.value = detailsExpanded === true
      photos.value = (existing.media || []).map(fromAsset)
      resumeDraftUploads()
      void refreshPhotos()
    }
  } catch {
    /* keep a fresh draft */
  } finally {
    checkNewDefaults()
    draftRestored = true
  }
}
const draftKey = () => `dyj.live.spot-draft.${owner.value || 'guest'}`
let saved = false
onLoad((options) => {
  if (options?.id) {
    editor.id.value = options.id
    void loadEdit()
  } else if (owner.value) {
    restore()
    void initializeLocation()
  }
})
function persistDraft() {
  if (editor.editing.value || saved || !active || !pageVisible.value ||
      !available.value || resetting.value || !draftRestored) return false
  try {
    uni.setStorageSync(draftKey(), { ...draft.value, detailsExpanded: detailsOpen.value })
    return true
  } catch {
    error.value = '草稿保存失败，请检查设备空间'
    return false
  }
}
watch([draft, detailsOpen], persistDraft, { deep: true })
onShow(() => {
  pageVisible.value = true
  // #ifdef MP-WEIXIN
  if (resumeMediaPickerPage()) return
  // #endif
  if (!available.value) return
  // Web Vapor can recreate this editor when returning from map selection.
  if (!editor.editing.value && !draftRestored) restore()
  const result = consumeSelection({ draftId: draft.value.id, scope: sessionScope.value })
  resumeDraftUploads()
  if (result) {
    void applySelectedPlace(result)
  } else if (
    !locating.value &&
    !locationResolved.value &&
    draft.value.precision === 'exact' &&
    validCoordinates(draft.value.longitude, draft.value.latitude)
  )
    void resolveStoredLocation()
})
onHide(() => {
  // #ifdef MP-WEIXIN
  if (preserveMediaPickerPage()) return
  // #endif
  pageVisible.value = false
  invalidateLocation()
})
onUnload(() => {
  active = false
  invalidateLocation()
  releasePhotos()
})
async function refreshPhotos() {
  const scope = sessionScope.value,
    current = photos.value.filter((p) => p.asset)
  try {
    await resolvePhotos([{ media: current.map((p) => p.asset!) }])
    assertSession(scope)
    if (!active) return
    for (const photo of current)
      if (photos.value.includes(photo)) {
        photo.path = photo.asset!.url || ''
        photo.previewFailed = !photo.path
      }
  } catch {
    /* A stale session must not restore a private preview. */
  }
}
function select() {
  if (!available.value) return
  if (!editor.editing.value && !persistDraft()) return
  try {
    invalidateLocation()
    pickMap('water', { draftId: draft.value.id, scope: sessionScope.value })
  } catch (e) {
    error.value = errorText(e)
  }
}
async function initializeLocation() {
  if (!available.value || editor.editing.value) return
  if (
    draft.value.precision === 'exact' &&
    validCoordinates(draft.value.longitude, draft.value.latitude)
  )
    return resolveStoredLocation()
  if (!validCoordinates(draft.value.longitude, draft.value.latitude))
    await locateCurrentPoint()
}
function resolveStoredLocation() {
  if (!validCoordinates(draft.value.longitude, draft.value.latitude)) return
  const place = {
    longitude: draft.value.longitude!,
    latitude: draft.value.latitude!,
    name: locationLabel.value || '已选位置',
    address: draft.value.location_label,
    crs: 'GCJ-02' as const,
    created_at: Date.now()
  }
  return resolvePoint(() => describeSpotWater(place), editor.editing.value)
}
async function resolvePoint(
  load: () => Promise<{ longitude: number; latitude: number; city: string; label: string }>,
  preserveDraft = false
) {
  if (!active || !pageVisible.value || !available.value) return
  const version = ++locationVersion,
    scope = sessionScope.value
  const current = () =>
    active &&
    pageVisible.value &&
    available.value &&
    version === locationVersion &&
    scope === sessionScope.value
  locating.value = true
  locationResolved.value = false
  locationError.value = ''
  prohibition.value = null
  errors.value.location = ''
  try {
    const place = await load()
    if (!current()) return
    if (preserveDraft && (Math.abs(draft.value.longitude! - place.longitude) > .00001 ||
        Math.abs(draft.value.latitude! - place.latitude) > .00001)) {
      locationLabel.value = ''
      locationError.value = '原钓位坐标在岸上，请在水域地图确认新位置。'
      return
    }
    if (!place.city.trim() || !validCoordinates(place.longitude, place.latitude))
      throw new Error('未能识别这个地点，请重新选点。')
    locationLabel.value = place.label === '已选位置' ? '' : place.label
    if (!preserveDraft || !draft.value.city) {
      draft.value.longitude = place.longitude
      draft.value.latitude = place.latitude
      draft.value.city = place.city
      draft.value.precision = 'exact'
      draft.value.location_label = locationLabel.value.slice(0, 240)
    }
    try {
      const restriction = await checkSpotProhibition(place.longitude, place.latitude)
      if (!current()) return
      prohibition.value = restriction
      locationResolved.value = true
      if (prohibited.value) locationError.value = '此位置已标记为禁钓，请重新选择水域。'
    } catch {
      if (current()) locationError.value = '禁钓范围暂未核对，请稍后重试或重新选点。'
    }
  } catch (cause) {
    if (current()) {
      locationLabel.value = ''
      locationError.value = cause instanceof ApiError ? errorText(cause)
        : cause instanceof WaterNotFound ? cause.message
        : '附近水域或所在城市暂未确认。'
    }
  } finally {
    if (current()) locating.value = false
  }
}
async function locateCurrentPoint() {
  if (!available.value || locating.value) return
  await resolvePoint(locateSpot)
}
async function applySelectedPlace(place: SelectedPlace) {
  if (!available.value || !validCoordinates(place.longitude, place.latitude)) return
  // Clear the previous city immediately; a failed or delayed lookup cannot pair it with this new point.
  draft.value.longitude = place.kind === 'water' ? place.longitude : null
  draft.value.latitude = place.kind === 'water' ? place.latitude : null
  draft.value.city = ''
  draft.value.location_label = ''
  draft.value.precision = 'exact'
  locationLabel.value = place.kind === 'water' ? place.name : ''
  await resolvePoint(() => describeSpotWater(place))
}
async function submit() {
  if (editor.editing.value && !editor.dirty.value) return
  if (!available.value) {
    auth.requireLogin()
    return
  }
  errors.value = {}
  if (photos.value.some((p) => p.busy || p.error || !p.asset))
    errors.value.media = '请等待照片上传完成，失败的照片可重试或移除'
  if (!validDate(draft.value.observed_on)) errors.value.observed_on = '请选择有效的信息核实日期'
  if (!exactPoint.value && !editor.onlyFishingStatusChanged.value)
    errors.value.location = '请先确认实际钓位位置和所在城市，再保存。'
  if (prohibited.value) errors.value.location = '此位置已标记为禁钓，不能创建钓位。'
  if (!editor.editing.value && !waterTypeOptions.value.some(o => o.id === draft.value.water_type))
    errors.value.water_type = '请选择可用的水域类型。'
  if (errors.value.location) {
    void revealControl('spot-location-group')
    return
  }
  if (errors.value.water_type) {
    void revealControl('water-type')
    return
  }
  if (errors.value.media || errors.value.observed_on) {
    detailsOpen.value = true
    const target = errors.value.media ? 'spot-media-group' : 'spot-date-group'
    if (detailsAccordion.value) void detailsAccordion.value.revealField(target, errors.value.media ? '.mobile-media-uploader__retry' : '.mobile-picker-trigger')
    else void revealControl(target)
    return
  }
  if (!auth.requireLogin()) return
  await run(async () => {
    if (!editor.onlyFishingStatusChanged.value) {
      prohibition.value = await checkSpotProhibition(draft.value.longitude!, draft.value.latitude!)
      if (prohibited.value) {
        errors.value.location = '此位置已标记为禁钓，不能创建钓位。'
        void revealControl('spot-location-group')
        return
      }
    }
    draft.value.name = spotEntryName(draft.value.name, locationLabel.value)
    if (!editor.editing.value) draft.value.fishing_status = 'allowed'
    if (!draft.value.location_label) draft.value.location_label = locationLabel.value.slice(0, 240)
    if (editor.editing.value) await editor.save()
    else await write<{ id: string }>('save_spot', editFields('spot', draft.value))
    saved = true
    if (!editor.editing.value) {
      try { uni.removeStorageSync(draftKey()) } catch { /* The server has confirmed the save. */ }
    }
    uni.showToast({ title: editor.editing.value ? '已保存修改' : '钓位已保存', icon: 'none' })
    uni.reLaunch({ url: '/pages/home/index?tab=spots' })
  })
}
</script>
<template>
  <FishingShell :title="editor.editing.value ? '编辑钓位' : '记下一个钓位'" back>
    <view v-if="available" :key="draft.id" class="fishing-content stack spot-entry" :style="fieldStyle">
      <ContentEditState
        v-if="editor.editing.value"
        direct-publication
        :loading="editor.loading.value"
        :loading-fields="[48, 48]"
        :ready="editor.ready.value"
        :error="editor.error.value"
        :conflict="editor.conflict.value"
        :restored="false"
        :publication="editor.publication.value"
        :update="editor.contentUpdate.value"
        :audience="draft.audience"
        @reload="loadEdit"
      />
      <template v-if="!editor.editing.value || editor.ready.value">
        <view id="spot-location-group" tabindex="-1" class="panel stack mobile-card-surface spot-entry__location" :class="{ 'mobile-stack-item': locationFollowsStatus }">
          <view class="spot-entry__place">
            <view class="spot-entry__pin">
              <MobileIcon name="location-fill" :size="21" color="var(--lake)" />
            </view>
            <view class="stack stack--tight spot-entry__address" aria-live="polite">
              <text class="heading">{{
                locating
                  ? '正在确认水域…'
                  : locationLabel || '选择钓位水域'
              }}</text>
              <text v-if="exactPoint" class="caption mobile-stack-item--tight">{{ draft.city }}</text>
              <text v-else-if="!locating && editor.editing.value && draft.precision !== 'exact'" class="caption mobile-stack-item--tight"
                >原记录未开放精确位置，请重新选点后保存。</text
              >
              <text v-else-if="!locating && !locationError && !errors.location" class="caption mobile-stack-item--tight">在地图上选择水面，或定位附近水域。</text>
            </view>
          </view>
          <text v-if="locationError || errors.location" class="mobile-stack-item"
            :class="errors.location || prohibited ? 'error' : 'muted'" :role="errors.location || prohibited ? 'alert' : 'status'">{{
            errors.location || locationError
          }}</text>
          <MobileControlRow class="mobile-stack-item spot-entry__actions" :field-basis="130" :action-basis="110" :field-grow="1" :gap="8" stretch>
            <MobileAction class="primary mobile-primary-action" tone="primary" :disabled="busy" @click="select">{{
              exactPoint ? '更换水域' : '水域地图选点'
            }}</MobileAction>
            <template #action><MobileAction
              class="secondary mobile-secondary-action spot-entry__relocate"
              :disabled="busy || locating"
              @click="locateCurrentPoint"
              ><MobileIcon name="locate" :size="17" color="var(--lake)" aria-hidden="true" />
              <text class="spot-entry__relocate-label" :class="{ 'spot-entry__relocate-label--disabled': busy || locating }">{{ locating ? '正在定位…' : '重新定位' }}</text></MobileAction
            ></template>
          </MobileControlRow>
        </view>
        <view class="panel stack mobile-card-surface mobile-stack-item spot-entry__fields">
          <MobileField
            no-bottom-space
            v-model="draft.name"
            field="spot-name"
            label="钓位名称（选填）"
            :maxlength="60"
            :placeholder="exactPoint && locationLabel ? locationLabel : '默认使用所选地点的名称'"
          />
          <MobileField class="mobile-stack-item" no-bottom-space field="water-type" label="水域类型" :error="errors.water_type"
            ><MobileSelect
              v-model="draft.water_type"
              :clearable="false"
              field="water-type"
              label="水域类型"
              placeholder="选择水域类型"
              :options="waterTypeOptions"
          /></MobileField>
          <view v-if="editor.editing.value" class="stack stack--tight mobile-stack-item">
            <text class="name">垂钓状态</text>
            <MobileSegmented surface="hybrid"
              class="mobile-stack-item--tight"
              label="垂钓状态"
              :model-value="draft.fishing_status || 'allowed'"
              :options="fishingStatusOptions"
              :disabled="busy"
              @update:model-value="draft.fishing_status = $event as 'allowed' | 'prohibited'"
            />
            <text v-if="draft.fishing_status === 'prohibited' && draft.audience === 'public' && draft.precision === 'exact'" class="caption mobile-stack-item--tight">
              保存后会在水域地图的这个位置显示禁钓图钉。
            </text>
          </view>
          <MobileField class="mobile-stack-item" no-bottom-space field="spot-audience" label="谁可以看"
            ><MobileSelect
              v-model="draft.audience"
              :clearable="false"
              field="spot-audience"
              label="钓位分享范围"
              placeholder="选择分享范围"
              :options="audienceOptions"
          /></MobileField>
          <view class="spot-entry__privacy mobile-stack-item" role="status">
            <MobileIcon :name="draft.audience === 'public' ? 'globe' : 'lock'" :size="15" color="var(--reed)" />
            <text class="caption spot-entry__privacy-label">{{
              draft.audience === 'public'
                ? draft.precision === 'exact' ? '将公开钓位的精确位置和填写的信息。' : '钓位信息对所有人可见。'
                : '仅自己可见。'
            }}</text>
          </view>
        </view>
        <MobileGlassAccordion ref="detailsAccordion" v-model="detailsSelection" :items="detailsItems"
          class="mobile-stack-item" tiles keep-mounted>
          <view class="stack">
            <MobileField
              no-bottom-space
              v-model="draft.access_note"
              field="spot-access"
              label="到达说明"
              :maxlength="500"
              multiline
              placeholder="记录停车入口、步行路线和岸边位置"
            />
            <view class="mobile-stack-item"><MobileMultiChoice
              no-bottom-space
              v-model="draft.species"
              field="spot-species"
              label="常见鱼种"
              :maxlength="60"
              :options="fishSpeciesOptions"
              placeholder="选择见过的鱼种（可多选）"
            /></view>
            <MobileField
              class="mobile-stack-item" no-bottom-space
              v-model="draft.description"
              field="spot-description"
              label="水域与鱼情"
              :maxlength="1000"
              multiline
              placeholder="水情、钓法、环境和安全提醒"
              :hint="sourceHint"
            />
            <view id="spot-media-group" class="stack stack--tight mobile-stack-item" tabindex="-1">
              <view class="row row--between row--wrap"
                ><text class="name">现场照片（选填）</text
                ><text class="caption">{{ photos.length }} / 9</text></view
              >
              <view class="mobile-stack-item--tight"><MobileMediaUploader
                v-model="photos"
                :scope="`${auth.context}:${draft.id}`"
                :active="pageVisible"
                :accept="['image']"
                :limit="9"
                :upload-image="uploadPhoto"
                :error-text="errorText"
                :recovery="photoUploadRecoveryWithLogin"
                :disabled="busy || !auth.signedIn || editor.conflict.value"
                upload-label="添加照片"
                @change="syncPhotos"
                @login="uploadLogin"
              /></view>
              <text v-if="errors.media" class="error mobile-stack-item--tight" role="alert">{{ errors.media }}</text>
            </view>
            <view class="mobile-stack-item"><MobileComboField
              no-bottom-space
              v-model="draft.fee_note"
              field="spot-fee"
              label="费用与来源"
              :maxlength="200"
              :options="feeOptions"
              placeholder="选择或补充费用说明"
            /></view>
            <view id="spot-date-group" class="mobile-stack-item"><MobileDateTimeField
              no-bottom-space
              v-model:date="draft.observed_on"
              field="spot-date"
              label="信息核实日期"
              :error="errors.observed_on"
              date-only
            /></view>
          </view>
        </MobileGlassAccordion>
        <text v-if="error && !editor.conflict.value" class="error mobile-stack-item" role="alert">{{ error }}</text>
        <MobileAction
          class="primary mobile-primary-action mobile-stack-item"
          :disabled="
            busy ||
            uploading ||
            locating ||
            prohibited ||
            editor.conflict.value ||
            (editor.editing.value && !editor.dirty.value)
          "
          :aria-busy="busy || undefined"
          @click="submit"
          >{{ busy ? '正在保存…' : editor.editing.value ? '保存修改' : '保存钓位' }}</MobileAction
        >
        <SpotDeleteAction v-if="editor.editing.value" class="mobile-stack-item" :id="draft.id" :owner="auth.userId" />
      </template>
    </view>
    <view v-else class="fishing-content stack">
      <FishingEmptyState icon="location" show-actions
        :title="owner ? '草稿已保留' : '登录后记录钓位'"
        :description="owner ? '原账号钓位草稿已隐藏。登录原账号后可继续编辑。' : '可以边写边存草稿，只有你能看到。'">
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
    </view>
  </FishingShell>
</template>
<style scoped>
/* #ifndef APP && VUE3-VAPOR */
.spot-entry__location, .spot-entry__fields { gap: 12px; }
.spot-entry__relocate.mobile-action.secondary { gap: 5px; }
/* #endif */
.spot-entry__place {
  display: flex;
  flex-direction: row;
  align-items: center;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 12px;
  /* #endif */
}
.spot-entry__privacy {
  display: flex;
  flex-direction: row;
  align-items: center;
}
.spot-entry__privacy-label { flex: 1; min-width: 0; margin-left: 6px; }
.spot-entry__relocate.mobile-action.secondary { padding-left: 8px; padding-right: 8px; }
.spot-entry__relocate-label { color: var(--lake); font-size: var(--fishing-action-size, 14px); line-height: 1.45; }
.spot-entry__relocate-label--disabled { color: var(--reed); }
/* #ifdef APP && VUE3-VAPOR */
.spot-entry__address { margin-left: 12px; }
.spot-entry__relocate-label { margin-left: 5px; }
/* #endif */
/* #ifdef APP-HARMONY */
.spot-entry__address { --mobile-stack-gap-tight: 2px; }
/* #endif */
.spot-entry__pin {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 40px;
  height: 40px;
  background-color: var(--lake-soft);
  border-radius: var(--fishing-control-radius, 14px);
}
.spot-entry__address {
  flex: 1;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 2px;
  /* #endif */
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
