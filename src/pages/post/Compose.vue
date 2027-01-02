<script setup lang="ts">
import MobileGlassBadge from '@mobile-core/components/MobileGlassBadge.vue'

import { computed, nextTick, ref, watch } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import ContentEditState from '@/components/content/ContentEditState/index.vue'
import ContentDetailTools from '@/components/content/ContentDetailTools/index.vue'
import ContentDeleteAction from '@/components/content/ContentDeleteAction/index.vue'
import TripCatchesEditor from '@/components/trips/TripCatchesEditor/index.vue'
import CatchWeightField from '@/components/trips/CatchWeightField/index.vue'
import { useContentEdit } from '@/composables/content/useContentEdit'
import { editFields, postEditDraft } from '@/utils/content/content-edit'
import { compositionLimits, type CompositionPhoto } from '@/utils/content/composition'
import { ensureTripCatches, validateCatches } from '@/utils/content/trip-catches'
import { revealControl, usePageFieldKeyboard } from '@mobile-core/form-focus'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobileMultiChoice from '@mobile-core/components/MobileMultiChoice.vue'
import MobileComboField from '@mobile-core/components/MobileComboField.vue'
import MobileDateTimeField from '@mobile-core/components/MobileDateTimeField.vue'
import MobileMediaUploader from '@mobile-core/components/MobileMediaUploader.vue'
import { preserveMediaPickerPage, resumeMediaPickerPage } from '@mobile-core/media-picker-session'
import MobilePickerTrigger from '@mobile-core/components/MobilePickerTrigger.vue'
import MobileSelect from '@mobile-core/components/MobileSelect.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileGlassDisclosure from '@mobile-core/components/MobileGlassDisclosure.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import {
  draftAudience,
  freshDraft,
  validateDraft,
  errorText
} from '@/utils/shared/rules'
import { useAuthStore } from '@/stores/auth'
import { useMutation } from '@/composables/requests/useMutation'
import { photoUploadRecoveryWithLogin, uploadPhoto, resolvePhotos, uploadVideo } from '@/api/content/media'
import {
  optionLabel,
  audienceOptions,
  postKindOptions,
  fishSpeciesOptions,
  fishingMethodOptions,
  fishingBaitOptions,
  fishingAdditiveOptions,
  experienceTopicOptions
} from '@/api/content/dictionaries'
import { validSelection } from '@/utils/map/map'
import { consumeSelection, pickMap } from '@/utils/platform/map/map-navigation'
// #ifdef H5
import { takeKeyboardMapReturn } from '@/utils/platform/map/map-navigation'
// #endif
import { capturePostLocation } from '@/utils/platform/map/post-location'
import { catchNumber } from '@/utils/content/catch-measurements'
import { read, write } from '@/api/content/repository'
import { ApiError } from '@/api/http'
import { takeTripDraft } from '@/stores/drafts/draft-handoff'
import { useDraftUploadLogin, parkDraftUploads, parkedDraftUploadCount, returnDraftUploads } from '@/stores/drafts/draft-upload-login'
import { useDraftOwner } from '@/composables/content/useDraftOwner'
import { sessionScope, assertSession } from '@/api/account/session'
import type { PostDraft, Post, Trip, Media } from '@/utils/shared/models'
import { isPublished, reviewLabels } from '@/utils/content/moderation'
import { useFishingFieldStyle } from '@/composables/useFishingFieldStyle'
let scrollBodyId: string | undefined
// #ifdef APP-HARMONY && VUE3-VAPOR
scrollBodyId = 'fishing-compose-scroll'
// #endif
const composeFieldStyle = useFishingFieldStyle()
const pageVisible = ref(true)
const { adjustPosition, keyboardInset, fieldKeyboard } = usePageFieldKeyboard(() => pageVisible.value, { scrollBodyId })
const auth = useAuthStore(),
  mode = ref('post'),
  draft = ref<PostDraft>(freshDraft()),
  errors = ref<Record<string, string>>({}),
  submitted = ref(false),
  detailsOpen = ref(false),
  restored = ref(false),
  transferNotice = ref(''),
  saved = ref(false),
  showSaved = ref(false),
  savedNotice = ref(''),
  missingMedia = ref(0),
  awaitingReceipt = ref(false)
let savedDestination: (() => void) | undefined
const receipt = ref<'unknown' | 'missing' | 'found'>('unknown')
const checking = ref(false)
const discardConfirmedDraft = ref(false)
const receiptHint = ref('')
function resetReceipt() {
  receipt.value = 'unknown'
  receiptHint.value = ''
  discardConfirmedDraft.value = false
}
watch(awaitingReceipt, resetReceipt, { flush: 'sync' })
const catchPost = computed(() => mode.value === 'post' && draft.value.kind === 'catch')
// Order the actual controls, not just their CSS: keyboard and screen readers follow the same story.
const storyFields = computed(() => catchPost.value
  ? ['media', 'body']
  : mode.value === 'trip' ? ['title', 'body', 'media'] : ['title', 'body', 'media', 'topic'])
const hasDetails = computed(() => catchPost.value || mode.value === 'trip')
const detailsAccordion = ref<InstanceType<typeof MobileGlassDisclosure>>()
const { busy, error, run } = useMutation()
const photos = ref<CompositionPhoto[]>([])

const locationBusy = ref(false),
  locationNotice = ref('')
let locationVersion = 0,
  attemptedLocationDraft = ''
async function startPostLocation() {
  if (
    mode.value !== 'post' ||
    editor.editing.value ||
    !available.value ||
    !active ||
    attemptedLocationDraft === draft.value.id ||
    (draft.value.location_label &&
      draft.value.location_longitude != null &&
      draft.value.location_latitude != null)
  )
    return
  attemptedLocationDraft = draft.value.id
  const id = draft.value.id,
    scope = sessionScope.value,
    version = ++locationVersion
  locationBusy.value = true
  locationNotice.value = ''
  try {
    const place = await capturePostLocation({ detailedLabel: true })
    if (
      !active ||
      version !== locationVersion ||
      scope !== sessionScope.value ||
      draft.value.id !== id ||
      !available.value ||
      !validSelection(place) ||
      draft.value.location_label
    )
      return
    draft.value.location_label = place.name.slice(0, 80)
    draft.value.location_longitude = Math.round(place.longitude / 0.02) * 0.02
    draft.value.location_latitude = Math.round(place.latitude / 0.02) * 0.02
  } catch {
    if (version === locationVersion) locationNotice.value = '附近水域暂未确认，可在水域地图选点。'
  } finally {
    if (version === locationVersion) locationBusy.value = false
  }
}

function selectLocation() {
  if (!available.value || !auth.requireLogin()) return
  // Web Vapor may remount this editor when navigating back from the map.
  if (!editor.editing.value && !persistDraft()) return
  locationVersion++
  locationBusy.value = false
  const destination = { draftId: draft.value.id, scope: sessionScope.value }
  // #ifdef H5
  const field = document.getElementById('post-location')
  const focused = document.activeElement
  pickMap('water', destination, !!focused && !!field?.contains(focused) && focused.matches(':focus-visible'))
  // #endif
  // #ifndef H5
  pickMap('water', destination)
  // #endif
}
// #ifdef H5
async function restorePostLocationFocus() {
  if (!pageVisible.value || !available.value || mode.value !== 'post') return
  const destination = { draftId: draft.value.id, scope: sessionScope.value }
  await nextTick()
  const current = () => pageVisible.value && available.value && mode.value === 'post' &&
    destination.draftId === draft.value.id && destination.scope === sessionScope.value
  if (!current() || !takeKeyboardMapReturn(destination)) return
  const canFocus = () => {
    const field = document.getElementById('post-location')
    return current() && !busy.value && !!field?.getClientRects().length &&
      !field.matches(':disabled,[aria-disabled="true"]') && document.activeElement === document.body
  }
  if (canFocus()) await revealControl('post-location', { when: canFocus })
}
// #endif
function receiveLocation() {
  if (!available.value) return
  const place = consumeSelection({ draftId: draft.value.id, scope: sessionScope.value })
  if (!place || place.kind !== 'water') return
  locationVersion++
  locationBusy.value = false
  attemptedLocationDraft = draft.value.id
  draft.value.location_label = place.name.slice(0, 80)
  draft.value.location_longitude = Math.round(place.longitude / 0.02) * 0.02
  draft.value.location_latitude = Math.round(place.latitude / 0.02) * 0.02
  locationNotice.value = ''
  delete errors.value['post-location']
}
function checkCount(value: string) {
  try {
    catchNumber(value, 'count')
    delete errors.value.count
  } catch (error) {
    errors.value.count = (error as Error).message
  }
}
const fromAsset = (asset: Media): CompositionPhoto => ({
  key: asset.id,
  path: asset.url || '',
  kind: asset.kind || 'image',
  duration: asset.duration,
  asset,
  error: '',
  busy: false
})
const uploading = computed(() => photos.value.some((p) => p.busy || (!p.asset && !p.error)))
const failedMedia = computed(() => photos.value.filter(p => !p.asset && !!p.error).length)
const attachmentMessage = computed(() => missingMedia.value
  ? `有 ${missingMedia.value} 个附件需要重选后才能保存。`
  : failedMedia.value ? `有 ${failedMedia.value} 个附件未上传，请重试或移除。`
    : uploading.value ? '正在上传附件，完成后即可保存。' : '')
const previewsFailed = computed(() => photos.value.some(p => p.asset && p.previewFailed))
const previewsLoading = ref(false)
watch(
  [mode, draft],
  () => {
    if (mode.value === 'trip') ensureTripCatches(draft.value)
  },
  { flush: 'sync' }
)
let mediaOwner = auth.userId, previousScope = sessionScope.value
const { owner, available, resetting } = useDraftOwner(() => {
  const retain =
    mediaOwner === auth.userId && !editor.editing.value && !!uni.getStorageSync(draftKey.value)
  const releasing = retain
    ? parkDraftUploads(auth.userId, draft.value.id, previousScope, photos.value, true)
    : photos.value
  releasing.forEach(photo => photo.release?.())
  previousScope = sessionScope.value
  mediaOwner = auth.userId
  editor.reset()
  settleDraftChoice(false)
  draft.value = freshDraft()
  photos.value = []
  locationVersion++
  attemptedLocationDraft = ''
  locationBusy.value = false
  locationNotice.value = ''
  restored.value = false
  transferNotice.value = ''
  errors.value = {}
  submitted.value = false
  detailsOpen.value = false
  saved.value = false
  showSaved.value = false
  savedNotice.value = ''
  savedDestination = undefined
  missingMedia.value = 0
  previewsLoading.value = false
  awaitingReceipt.value = false
  if (editor.editing.value) void loadEdit()
  else restore()
})
const editor = useContentEdit({
  type: () => (mode.value === 'trip' ? 'trip' : 'post'),
  owner,
  draft,
  hydrate: ({ item }) => {
    draft.value = postEditDraft(item as Post | Trip)
  }
})
const { uploadLogin, resumeDraftUploads } = useDraftUploadLogin(photos, {
  owner, draft, sessionScope, editing: editor.editing, pageVisible, available
})
async function loadEdit(discard = false) {
  await editor.load(discard)
  if (editor.ready.value) {
    photos.value = draft.value.media.map(fromAsset)
    detailsOpen.value = true
    error.value = ''
  }
}
const draftKey = computed(
  () => `dyj.live.draft.${owner.value || 'guest'}.${mode.value}`
)
function restore() {
  if (!owner.value || editor.editing.value) return
  try {
    const value = uni.getStorageSync(draftKey.value)
    if (value?.id) {
      const { detailsExpanded, pendingMediaCount, pendingReceipt, ...stored } = value
      draft.value = { ...stored, audience: draftAudience(stored.audience) }
      detailsOpen.value = detailsExpanded === true
      restored.value = true
      photos.value = value.media.map(fromAsset)
      photos.value = returnDraftUploads(owner.value, draft.value.id, sessionScope.value, photos.value)
      const expected = Number.isInteger(pendingMediaCount) ? Math.min(9, pendingMediaCount) : 0
      missingMedia.value = Math.max(0, expected - photos.value.filter(p => !p.asset).length)
      awaitingReceipt.value = pendingReceipt === true
      void refreshDraftPhotos()
    }
  } catch {
    /* keep empty draft */
  }
}
let active = true
const confirmOpen = ref(false),
  confirmKind = ref<'replace' | 'leave' | 'pause'>('replace')
let resolveDraftChoice: ((value: boolean) => void) | undefined
function settleDraftChoice(value: boolean) {
  confirmOpen.value = false
  const settle = resolveDraftChoice
  resolveDraftChoice = undefined
  settle?.(value)
}
function askDraftChoice(kind: 'replace' | 'leave' | 'pause') {
  if (resolveDraftChoice) return Promise.resolve(false)
  confirmKind.value = kind
  confirmOpen.value = true
  return new Promise<boolean>((resolve) => {
    resolveDraftChoice = resolve
  })
}
onHide(() => {
  // #ifdef MP-WEIXIN || APP && VUE3-VAPOR
  if (preserveMediaPickerPage()) return
  // #endif
  persistDraft()
  pageVisible.value = false
  locationVersion++
  locationBusy.value = false
  settleDraftChoice(false)
})
watch(
  () => auth.context,
  () => settleDraftChoice(false),
  { flush: 'sync' }
)
onUnload(() => {
  locationVersion++
  const owned = persistDraft()
    ? parkDraftUploads(owner.value, draft.value.id, sessionScope.value, photos.value, true)
    : photos.value
  active = false
  owned.forEach((photo) => photo.release?.())
  settleDraftChoice(false)
})
onLoad(async (options) => {
  mode.value = options?.mode === 'trip' ? 'trip' : 'post'
  if (options?.edit) {
    editor.id.value = options.edit
    await loadEdit()
    return
  }
  restore()
  if (!options?.fromTrip) return
  const owner = auth.userId
  const incoming = takeTripDraft(options.fromTrip, owner, mode.value as 'trip' | 'post')
  if (!incoming) {
    if (!restored.value) transferNotice.value = '这次草稿转入已失效，请从出钓日志重新打开。'
    return
  }
  if (restored.value) {
    const replace = await askDraftChoice('replace')
    if (!replace || !active || owner !== auth.userId) return
  }
  photos.value.forEach(photo => photo.release?.())
  missingMedia.value = 0
  awaitingReceipt.value = false
  draft.value = incoming.draft
  photos.value = []
  restored.value = false
  detailsOpen.value = true
  transferNotice.value =
    incoming.intent === 'repeat'
      ? '已沿用鱼种、钓法和饵料。日期为今天，请记录本次鱼情。'
      : '已生成独立草稿。请检查正文，分享范围默认公开。照片和位置未带入。'
})
function persistDraft() {
  if (!active || editor.editing.value || saved.value || !available.value || resetting.value) return false
  try {
    // Persist durable IDs in author order, not expiring private links or picker paths.
    const media = draft.value.media.map(({url: _url, urlExpiresAt: _expiry, ...asset}) => asset)
    const pendingMediaCount = missingMedia.value + photos.value.filter(p => !p.asset).length +
      parkedDraftUploadCount(owner.value, draft.value.id)
    uni.setStorageSync(draftKey.value, { ...draft.value, media, pendingMediaCount,
      pendingReceipt: awaitingReceipt.value, detailsExpanded: detailsOpen.value })
    return true
  } catch {
    error.value = '设备存储不足，草稿暂时无法自动保存'
    return false
  }
}
watch([draft, detailsOpen, missingMedia, awaitingReceipt], persistDraft, { deep: true })
onShow(() => {
  pageVisible.value = true
  // #ifdef MP-WEIXIN || APP && VUE3-VAPOR
  if (resumeMediaPickerPage()) return
  // #endif
  receiveLocation()
  // #ifdef H5
  void restorePostLocationFocus()
  // #endif
  resumeDraftUploads()
  void startPostLocation()

  /* Account restoration is handled by useDraftOwner; guest keys are never imported. */
})
watch(
  () => [draft.value.id, mode.value, available.value],
  () => {
    if (pageVisible.value) {
      receiveLocation()
      // #ifdef H5
      void restorePostLocationFocus()
      // #endif
    }
    void startPostLocation()
  },
  { flush: 'post' }
)

function updatePhotos(next: CompositionPhoto[]) {
  if (next.length > photos.value.length)
    missingMedia.value = Math.max(0, missingMedia.value - (next.length - photos.value.length))
  photos.value = next
}
function openLibrary() {
  uni.navigateTo({ url: '/pages/mine/Library?type=' + (mode.value === 'trip' ? 'trips' : 'posts') })
}
function syncPhotos() {
  draft.value.media = photos.value.flatMap((p) => (p.asset ? [p.asset] : []))
}

async function refreshDraftPhotos() {
  if (previewsLoading.value) return
  const scope = sessionScope.value, id = draft.value.id
  const current = photos.value.filter(p => !!p.asset && (!p.path || !!p.previewFailed))
  if (!current.length) return
  previewsLoading.value = true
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
    /* Stale sessions must not restore private previews. */
  } finally {
    if (scope === sessionScope.value && id === draft.value.id) previewsLoading.value = false
  }
}

function formErrors() {
  return mode.value === 'trip'
    ? {
        ...validateDraft({ ...draft.value, weight: '', count: '' }, 'trip'),
        ...validateCatches(draft.value.catches || [])
      }
    : validateDraft(draft.value)
}
watch(
  draft,
  () => {
    // After a failed submit, repaired or removed rows must not leave stale links/errors behind.
    if (submitted.value) errors.value = formErrors()
  },
  { deep: true }
)
function inDetails(field: string) {
  return (catchPost.value && field === 'title') ||
    (hasDetails.value && (['count', 'length', 'weight', 'occurred_on', 'catches'].includes(field) || field.startsWith('catch-')))
}
async function revealError(field: string) {
  if (inDetails(field)) {
    detailsOpen.value = true
    await nextTick()
    if (detailsAccordion.value) return detailsAccordion.value.revealField(
      field === 'catches' ? 'catch-details' : field, undefined, scrollBodyId)
  }
  return revealControl(field, { scrollBodyId })
}
async function checkReceipt() {
  if (busy.value || !awaitingReceipt.value || !available.value || mode.value !== 'post') return
  const id = draft.value.id, scope = sessionScope.value, author = owner.value
  const current = () => active && pageVisible.value && available.value && scope === sessionScope.value &&
    author === owner.value && id === draft.value.id && awaitingReceipt.value
  checking.value = true
  resetReceipt()
  try {
    await run(async () => {
      try {
        const { post } = await read<{ post: Post }>('post', { id }, 'defer')
        if (!current()) return
        if (post?.id !== id || post.author?.id !== author) {
          receiptHint.value = '暂时无法核实这条鱼情，请稍后再试。'
          return
        }
        receipt.value = 'found'
        receiptHint.value = post.status === 'pending'
          ? '这条鱼情正在审核。请保留尚未保存的修改。'
          : '本机草稿仍保留。请先查看已保存的内容，再决定是否清除草稿。'
      } catch (failure) {
        if (!current()) return
        if (failure instanceof ApiError && failure.code === 'NOT_FOUND') {
          receipt.value = 'missing'
          receiptHint.value = '暂未查到这条鱼情。请稍后再核对，确认未保存后可重试。'
        } else receiptHint.value = '核对失败，草稿仍保留。请检查网络后再试。'
      }
    })
  } finally {
    checking.value = false
  }
}
function viewConfirmedPost() {
  if (receipt.value === 'found' && available.value)
    uni.navigateTo({ url: `/pages/post/Detail?id=${draft.value.id}` })
}
// Let the outgoing page own the live editors until it unmounts. Replacing the
// form and popping the native page in one render can tear down a field twice.
function openSaved(target: 'post' | 'trips' | 'feed', id = '') {
  const fallback = () => { if (active && saved.value) showSaved.value = true }
  savedDestination = () => {
    if (!active || !pageVisible.value) return fallback()
    if (target === 'feed') return uni.reLaunch({ url: '/pages/home/index?tab=feed', fail: fallback })
    const url = target === 'trips' ? '/pages/mine/Library?type=trips' : `/pages/post/Detail?id=${id}`
    const replace = () => uni.redirectTo({ url, fail: fallback })
    const previous = getCurrentPages().at(-2)
    if (target === 'post' && editor.id.value === id && previous?.route === 'pages/post/Detail') {
      uni.navigateBack({ fail: replace })
    } else replace()
  }
  savedDestination()
}
function finishConfirmedPost() {
  if (receipt.value !== 'found' || !available.value || busy.value || uploading.value) return
  try {
    if (uni.getStorageSync(draftKey.value)?.id !== draft.value.id) {
      receiptHint.value = '本机草稿已变化，请重新打开后核对。'
      return
    }
    uni.removeStorageSync(draftKey.value)
  } catch {
    receiptHint.value = '本机草稿清除失败，请稍后再试。'
    return
  }
  saved.value = true
  awaitingReceipt.value = false
  openSaved('post', draft.value.id)
}
async function submit() {
  if (saved.value || awaitingReceipt.value || attachmentMessage.value || busy.value) return
  if (!available.value) {
    auth.requireLogin()
    return
  }
  if (mode.value === 'trip') ensureTripCatches(draft.value)
  submitted.value = true
  errors.value = formErrors()
  if (Object.keys(errors.value).some(inDetails)) detailsOpen.value = true
  if (Object.keys(errors.value).length) {
    void revealControl('compose-errors', { scrollBodyId })
    return
  }
  if (!auth.requireLogin()) return
  await run(async () => {
    const editing = editor.editing.value, trip = mode.value === 'trip'
    const privatePost = !trip && draft.value.audience === 'private'
    const id = draft.value.id, key = draftKey.value, scope = sessionScope.value
    if (!editing) {
      // A lost response must not trigger a blind replay, even after device restart.
      awaitingReceipt.value = true
      if (!persistDraft()) { awaitingReceipt.value = false; return }
    }
    let result: { id: string; status?: Post['status'] }
    try {
      result = editing ? await editor.save() : await write<Post>(trip ? 'save_trip' : 'save_post',
        editFields(trip ? 'trip' : 'post', draft.value))
    } catch (cause) {
      if (!editing && scope === sessionScope.value && id === draft.value.id) {
        awaitingReceipt.value = cause instanceof ApiError && (['NETWORK_ERROR', 'REQUEST_TIMEOUT'].includes(cause.code) ||
          cause.status === 408 || cause.status >= 500)
        persistDraft()
      }
      throw cause
    }
    if (scope !== sessionScope.value || id !== draft.value.id) return
    saved.value = true
    awaitingReceipt.value = false
    if (!editing) {
      try { if (uni.getStorageSync(key)?.id === id) uni.removeStorageSync(key) } catch { /* Already confirmed. */ }
    }
    const review = !trip && result.status && !isPublished(result.status) ? reviewLabels[result.status] : ''
    savedNotice.value = review ? `鱼情已保存，${review}` : editing ? '已保存修改' : trip ? '已保存日志' : '鱼情已保存'
    if (active && pageVisible.value) uni.showToast({ title: savedNotice.value, icon: 'none' })
    openSaved(trip ? 'trips' : editing || review || privatePost ? 'post' : 'feed', result.id)
  })
}
function tripDeleted() {
  saved.value = true
  const key = `dyj.live.draft.${owner.value}.edit.trip.${editor.id.value}`
  editor.reset()
  try { uni.removeStorageSync(key) } catch { /* the deleted record cannot be saved again */ }
  openSaved('trips')
}
async function confirmBack() {
  if (saved.value || !available.value) return true
  if (busy.value || (editor.editing.value && uploading.value)) return false
  if (editor.editing.value)
    return !editor.dirty.value && !attachmentMessage.value ? true : askDraftChoice('leave')
  if (
    !draft.value.title &&
    !draft.value.body &&
    !draft.value.count &&
    !draft.value.length &&
    !draft.value.weight &&
    !draft.value.species &&
    !photos.value.length && !missingMedia.value &&
    !draft.value.media.length &&
    !draft.value.catches?.some((row) => row.species || row.count || row.weight)
  )
    return true
  if (!persistDraft()) {
    void revealControl('compose-save-error', { scrollBodyId })
    return false
  }
  return askDraftChoice(uploading.value ? 'pause' : 'leave')
}
</script>
<template>
  <FishingShell
    :title="
      editor.editing.value
        ? mode === 'trip'
          ? '编辑出钓日志'
          : '编辑鱼情'
        : mode === 'trip'
          ? '记一次出钓'
          : '记录鱼情'
    "
    back
    :confirm-back="confirmBack"
    :scroll-body-id="scrollBodyId"
  >
    <view v-if="available" :key="draft.id" class="fishing-content stack compose-content" :style="composeFieldStyle">
      <ContentEditState
        v-if="editor.editing.value"
        :direct-publication="mode === 'post' && !editor.contentUpdate.value"
        :loading="editor.loading.value"
        :loading-fields="[48, 202]"
        :ready="editor.ready.value"
        :error="editor.error.value"
        :conflict="editor.conflict.value"
        :restored="editor.restored.value"
        :publication="editor.publication.value"
        :update="editor.contentUpdate.value"
        :audience="draft.audience"
        @reload="loadEdit"
      />
      <view v-if="showSaved" class="panel stack" role="status">
        <text class="name">{{ savedNotice || (mode === 'trip' ? '日志已保存' : '鱼情已保存') }}</text>
        <MobileAction class="primary" @click="savedDestination ? savedDestination() : openLibrary()">查看已保存的内容</MobileAction>
      </view>
      <template v-else-if="!editor.editing.value || editor.ready.value">
        <view
          v-if="submitted && Object.keys(errors).length"
          id="compose-errors"
          class="notice stack stack--tight"
          tabindex="-1"
          role="alert"
        >
          <text class="name">请检查以下 {{ Object.keys(errors).length }} 处内容</text>
          <MobileAction
            v-for="(message, field) in errors"
            :key="field"
            class="compose-error-link"
            @click="revealError(String(field))"
          >
            <text class="compose-error-label">{{ message }}</text>
            <MobileIcon name="chevron" :size="16" color="var(--lake)" />
          </MobileAction>
        </view>
        <text v-if="restored" class="notice compose-notice">已恢复这台设备上的草稿。</text>
        <text v-if="transferNotice" class="notice compose-notice" role="status">{{ transferNotice }}</text>
        <view v-if="mode === 'post'" class="compose-type">
          <MobileSegmented surface="hybrid"
            v-model="draft.kind"
            label="记录类型"
            :disabled="busy"
            :options="postKindOptions"
          />
        </view>
        <view class="panel stack mobile-card-surface compose-panel">
          <view class="stack compose-story">
            <template v-for="field in storyFields" :key="field">
              <view v-if="field === 'title'" class="compose-story__field">
                <MobileField
                  v-model="draft.title"
                  field="title"
                  native-form-layout
                  :adjust-position="adjustPosition"
                  @keyboard="fieldKeyboard($event, 'title')"
                  label="标题"
                  :placeholder="mode === 'trip' ? '本次出钓标题' : '选填'"
                  :maxlength="compositionLimits.title"
                  :error="errors.title"
                  :disabled="busy"
                  :required="mode === 'trip'"
                  no-bottom-space
                />
              </view>
              <view v-else-if="field === 'body'" class="compose-story__field" :class="{ 'compose-story__field--last': catchPost }">
                <MobileField
                  v-model="draft.body"
                  field="body"
                  native-form-layout
                  :adjust-position="adjustPosition"
                  @keyboard="fieldKeyboard($event, 'body')"
                  :label="
                    mode === 'trip'
                      ? '出钓记录'
                      : draft.kind === 'experience'
                        ? '分享你的心得'
                        : '今天的渔获'
                  "
                  multiline
                  :multiline-min-height="catchPost ? 108 : 202"
                  :multiline-rows="catchPost ? 3 : 5"
                  :maxlength="compositionLimits.body"
                  show-count
                  :placeholder="
                    draft.kind === 'experience' && mode === 'post'
                      ? '分享钓法、选位、用饵或装备经验…'
                      : catchPost ? '今天钓到了什么？' : '写写今天的鱼情、作钓过程…'
                  "
                  :error="errors.body"
                  :disabled="busy"
                  :hint="
                    errors.body ? '' : mode === 'trip'
                      ? '可留空，先记下日期和标题也可以。'
                      : '文字、图片或视频至少一项。'
                  "
                  no-bottom-space
                />
              </view>
              <view v-else-if="field === 'media'" id="media" class="compose-media" :class="{'compose-media--end': mode === 'trip'}" role="group" aria-labelledby="compose-media-title" tabindex="-1">
                <view class="section-head compose-media__header"
                  ><text id="compose-media-title" class="name">图片 / 视频</text
                  ><MobileGlassBadge class="badge media-count compose-media__caption" compact :label="photos.length + ' / 9'" /></view
                >
                <MobileMediaUploader
                  :model-value="photos"
                  @update:model-value="updatePhotos"
                  :scope="auth.context"
                  :active="pageVisible"
                  :accept="['image', 'video']"
                  :limit="9"
                  :max-image-bytes="8 * 1024 * 1024"
                  :max-video-bytes="20 * 1024 * 1024"
                  :upload-image="uploadPhoto"
                  :upload-video="uploadVideo"
                  :error-text="errorText"
                  :recovery="photoUploadRecoveryWithLogin"
                  :disabled="busy || !auth.signedIn"
                  upload-label="添加附件"
                  @change="syncPhotos"
                  @login="uploadLogin"
                />
                <view v-if="missingMedia" class="notice stack stack--tight" role="status">
                  <text>还有 {{ missingMedia }} 个附件未上传，重新打开后需要再选一次。已上传的不用重选。</text>
                  <MobileAction class="text-action" :disabled="busy" @click="missingMedia = 0">不再添加这些附件</MobileAction>
                </view>
                <view v-if="previewsFailed" class="notice stack stack--tight" role="group" aria-label="附件预览恢复">
                  <text>部分预览暂不可用，附件仍在草稿里。</text>
                  <MobileAction class="text-action" :disabled="previewsLoading || busy" @click="refreshDraftPhotos">
                    {{ previewsLoading ? '正在加载预览…' : '重新加载预览' }}
                  </MobileAction>
                </view>
                <text v-if="errors.media" class="error compose-media__feedback" role="alert">{{ errors.media }}</text>
                <text v-if="!catchPost" class="caption compose-media__caption compose-media__feedback">可混合添加图片和视频。</text>
              </view>
              <MobileComboField
                v-else-if="field === 'topic'"
                v-model="draft.topic"
                field="topic"
                label="心得主题（选填）"
                placeholder="选择主题，也可直接输入"
                :options="experienceTopicOptions"
                :maxlength="40"
                :error="errors.topic"
                :disabled="busy"
              />
            </template>
          </view>
        </view>
        <MobileGlassDisclosure v-if="hasDetails" ref="detailsAccordion" v-model="detailsOpen"
          class="compose-disclosure" :title="catchPost ? '鱼情详情' : '渔获与钓法'"
          :subtitle="catchPost ? '标题、鱼种、钓法等（选填）' : '选填'" :disabled="busy" keep-mounted>
          <view id="catch-details" class="stack compose-story" :tabindex="-1">
            <view v-if="catchPost" class="compose-story__field">
              <MobileField v-model="draft.title" field="title" label="标题" placeholder="选填"
                :adjust-position="adjustPosition" @keyboard="fieldKeyboard($event, 'title')"
                :maxlength="compositionLimits.title" :error="errors.title" :disabled="busy" no-bottom-space />
            </view>
            <TripCatchesEditor
              v-if="mode === 'trip'"
              class="compose-story__field"
              v-model="draft.catches"
              :errors="errors"
              :disabled="busy"
              :scroll-body-id="scrollBodyId"
            />
            <view class="field-grid">
              <template v-if="mode === 'post'">
              <!-- #ifdef APP && VUE3-VAPOR -->
              <view class="field-grid__cell">
              <!-- #endif -->
              <MobileMultiChoice
                v-model="draft.species"
                field="species"
                label="鱼种"
                :disabled="busy"
                :options="fishSpeciesOptions"
                :maxlength="60"
                no-bottom-space
              />
              <!-- #ifdef APP && VUE3-VAPOR -->
              </view>
              <!-- #endif -->
              </template>
              <!-- #ifdef APP && VUE3-VAPOR -->
              <view class="field-grid__cell">
              <!-- #endif -->
              <MobileMultiChoice
                v-model="draft.method"
                field="method"
                label="钓法"
                :disabled="busy"
                :options="fishingMethodOptions"
                :max-selected="6"
                :maxlength="40"
                no-bottom-space
              />
              <!-- #ifdef APP && VUE3-VAPOR -->
              </view>
              <view class="field-grid__cell">
              <!-- #endif -->
              <MobileMultiChoice
                v-model="draft.bait"
                field="bait"
                label="饵料"
                :disabled="busy"
                :options="fishingBaitOptions"
                :maxlength="60"
                no-bottom-space
              />
              <!-- #ifdef APP && VUE3-VAPOR -->
              </view>
              <view class="field-grid__cell">
              <!-- #endif -->
              <MobileMultiChoice
                v-model="draft.additives"
                field="additives"
                label="小药"
                :disabled="busy"
                :options="fishingAdditiveOptions"
                :maxlength="60"
                :max-selected="6"
                no-bottom-space
              />
              <!-- #ifdef APP && VUE3-VAPOR -->
              </view>
              <!-- #endif -->
              <template v-if="mode === 'post'">
              <!-- #ifdef APP && VUE3-VAPOR -->
              <view class="field-grid__cell">
              <!-- #endif -->
              <MobileField
                v-model="draft.count"
                field="count"
                :adjust-position="adjustPosition"
                @keyboard="fieldKeyboard($event, 'count')"
                label="尾数"
                :disabled="busy"
                inputmode="numeric"
                placeholder="选填"
                hint="未知留空，空军填 0"
                :maxlength="8"
                :error="errors.count"
                no-bottom-space
                @update:model-value="checkCount"
              />
              <!-- #ifdef APP && VUE3-VAPOR -->
              </view>
              <view class="field-grid__cell">
              <!-- #endif -->
              <MobileField
                v-model="draft.length"
                field="length"
                :adjust-position="adjustPosition"
                @keyboard="fieldKeyboard($event, 'length')"
                label="鱼长（cm）"
                :disabled="busy"
                inputmode="decimal"
                placeholder="选填"
                hint="多尾可填最长的一尾"
                :maxlength="24"
                :error="errors.length"
                no-bottom-space
              />
              <!-- #ifdef APP && VUE3-VAPOR -->
              </view>
              <view class="field-grid__cell field-grid__cell--full">
              <!-- #endif -->
              <CatchWeightField
                v-model="draft.weight"
                v-model:unit="draft.weight_unit"
                class="compose-weight"
                field="weight"
                label="总重量"
                :disabled="busy"
                :error="errors.weight"
                no-bottom-space
              />
              <!-- #ifdef APP && VUE3-VAPOR -->
              </view>
              <!-- #endif -->
              </template>
              <!-- #ifdef APP && VUE3-VAPOR -->
              <view class="field-grid__cell field-grid__cell--full">
              <!-- #endif -->
              <MobileDateTimeField
                v-model:date="draft.occurred_on"
                v-model:time="draft.occurred_time"
                field="occurred_on"
                label="出钓时间"
                :disabled="busy"
                :error="errors.occurred_on"
                no-bottom-space
              />
              <!-- #ifdef APP && VUE3-VAPOR -->
              </view>
              <!-- #endif -->
            </view>
          </view>
        </MobileGlassDisclosure>
        <view class="panel stack mobile-card-surface compose-panel">
          <template v-if="mode === 'post'"
            ><MobileField field="audience" label="谁可以看"
              ><MobileSelect
                v-model="draft.audience"
                :clearable="false"
                field="audience"
                label="分享范围"
                placeholder="选择分享范围"
                :disabled="busy"
                :options="audienceOptions" /></MobileField
            ><MobileField
              field="post-location"
              label="所在位置"
              required
              :error="errors['post-location']"
              :hint="locationNotice || (draft.audience === 'private' ? '可在水域地图更换地点。' : '动态仅展示大致位置，可在水域地图更换。')"
            >
              <MobilePickerTrigger
                id="post-location"
                label="选择所在位置"
                :value="draft.location_label"
                :expanded="false"
                :placeholder="locationBusy ? '正在查找附近水域…' : '在水域地图选点'"
                :disabled="busy"
                @click="selectLocation"
              /> </MobileField
          ></template>
          <view class="compose-privacy">
            <view class="compose-privacy__icon">
              <MobileIcon name="shield" :size="18" tone="muted" />
            </view>
            <text class="compose-privacy__label">{{
              mode === 'trip'
                ? '这份日志仅自己可见。之后分享时，会另建一份草稿，不会自动带出私人钓位。'
                : draft.audience === 'private'
                  ? '这条鱼情和所选地点仅自己可见。'
                  : `发布范围：${optionLabel('audience', draft.audience)}。审核通过后展示所选地点的大致位置。`
            }}</text>
          </view>
        </view>
        <view v-if="awaitingReceipt && (!busy || checking)" class="panel stack stack--tight" role="status">
          <text class="name">{{ receipt === 'found' ? '已确认保存，无需重发' : '未确认上次是否保存成功' }}</text>
          <text class="caption">{{ receiptHint || (mode === 'trip' ? '请先查看我的记录。如果没有这条，再用这份草稿重试。' : '草稿已保留。核对只查询这条鱼情，不会重新发布。') }}</text>
          <template v-if="receipt === 'found'">
            <MobileAction class="primary" block @click="viewConfirmedPost">查看已保存的鱼情</MobileAction>
            <MobileAction class="text-action" :disabled="uploading" @click="discardConfirmedDraft = true">清除这份本机草稿</MobileAction>
          </template>
          <template v-else>
            <MobileAction v-if="mode === 'post'" class="secondary" block :disabled="busy" @click="checkReceipt">{{ checking ? '正在核对…' : '核对发布结果' }}</MobileAction>
            <MobileAction class="text-action" :disabled="busy" @click="openLibrary">查看我的记录</MobileAction>
            <MobileAction v-if="mode === 'trip' || receipt === 'missing'" class="text-action" @click="awaitingReceipt = false; error = ''">已核对，允许重试</MobileAction>
          </template>
        </view>
        <view v-if="attachmentMessage" class="notice stack stack--tight" role="group" aria-label="保存前的附件状态">
          <text role="status">{{ attachmentMessage }}</text>
          <MobileAction class="text-action" @click="revealError('media')">查看附件</MobileAction>
        </view>
        <view v-if="error && !awaitingReceipt && !editor.conflict.value" id="compose-save-error" tabindex="-1">
          <text class="error" role="alert">{{ error }}</text>
        </view>
        <MobileAction
          v-if="!awaitingReceipt || (busy && !checking)"
          class="primary mobile-primary-action compose-submit" block
          :disabled="busy || saved || !!attachmentMessage || awaitingReceipt || editor.conflict.value"
          :aria-busy="busy || undefined"
          @click="submit"
          >{{
            busy
              ? '正在保存…'
              : editor.editing.value
                ? mode !== 'trip' && draft.audience !== 'private'
                  ? '保存并重新发布'
                  : '保存修改'
                : mode === 'trip'
                  ? '保存私人日志'
                  : draft.audience === 'private' ? '保存为仅自己可见' : '保存并发布'
          }}</MobileAction>
        <text class="caption compose-draft-note" style="text-align: center">草稿自动保存到本机</text>
        <ContentDetailTools v-if="editor.editing.value && mode === 'trip'">
          <ContentDeleteAction :id="draft.id" type="trip" :owner="owner" :disabled="busy || uploading" @deleted="tripDeleted" />
        </ContentDetailTools>
      </template>
      <view v-if="keyboardInset" :style="{ height: keyboardInset + 'px', flexShrink: 0 }" aria-hidden="true" />
    </view>
    <view v-else class="fishing-content stack">
      <FishingEmptyState icon="document" show-actions
        :title="owner ? '草稿已保留' : mode === 'trip' ? '登录后记录出钓' : '登录后记录鱼情'"
        :description="owner ? '原账号草稿已隐藏。登录原账号后可继续编辑。' : '可以边写边存草稿，只有你能看到。'">
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
    </view>
    <template #overlay>
      <MobileConfirmDialog v-model="discardConfirmedDraft" title="清除本机草稿？"
        message="草稿中尚未保存的修改会丢失。已保存的鱼情不受影响。"
        confirm-text="清除本机草稿" cancel-text="保留草稿" @confirm="finishConfirmedPost" />
      <MobileConfirmDialog
      v-model="confirmOpen"
      :title="confirmKind === 'replace' ? '已有未完成的草稿' : confirmKind === 'pause' ? '暂停上传并退出？' : '草稿已保留'"
      :message="
        confirmKind === 'replace'
          ? '替换会清空当前草稿中的文字与附件，已保存的日志不受影响。'
          : confirmKind === 'pause'
            ? '返回记录入口可继续上传。若关闭应用，未上传的附件可能需要重选。'
          : editor.editing.value
            ? '退出后可以从原记录的编辑入口继续。'
            : '退出后可以从记录入口继续编辑。'
      "
      :confirm-text="confirmKind === 'replace' ? '替换草稿' : confirmKind === 'pause' ? '暂停并退出' : '保留并退出'"
      :cancel-text="confirmKind === 'replace' ? '继续旧草稿' : '继续编辑'"
      :destructive="confirmKind === 'replace'"
      @confirm="settleDraftChoice(true)"
      @cancel="settleDraftChoice(false)"
      />
    </template>
  </FishingShell>
</template>
<style scoped>
.compose-error-link {
  display: flex;
  flex-direction: row;
  align-items: center;
  align-self: stretch;
  justify-content: space-between;
  min-height: var(--fishing-target, 48px);
  padding: 0;
  border-top: 1px solid var(--line);
}
.compose-error-label {
  flex: 1;
  min-width: 0;
  margin-right: 8px;
  color: var(--lake);
  font-size: var(--fishing-label-size);
  line-height: 1.5;
  text-align: left;
  overflow-wrap: anywhere;
}
.compose-media {
  display: flex;
  flex-direction: column;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 12px;
  /* #endif */
  min-width: 0;
}
/* #ifndef APP && VUE3-VAPOR */
.compose-weight {
  grid-column: 1 / -1;
}
/* #endif */
.compose-story__field {
  min-width: 0;
}
/* #ifndef APP && VUE3-VAPOR */
.compose-content { gap: 14px; }
.compose-story { gap: 18px; }
/* #endif */
.compose-media__caption {
  font-size: var(--fishing-label-size);
  line-height: 1.5;
}
.compose-privacy {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px;
  /* #endif */
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.compose-privacy__label {
  flex: 1;
  min-width: 0;
  /* #ifdef APP && VUE3-VAPOR */
  margin-left: 8px;
  /* #endif */
  color: var(--reed);
  font-size: var(--fishing-label-size);
  line-height: 1.55;
}
.compose-privacy__icon {
  flex-shrink: 0;
  align-self: flex-start;
  /* #ifdef APP */
  margin-top: 2px;
  /* #endif */
}
/* #ifdef APP && VUE3-VAPOR */
.compose-panel, .compose-disclosure, .compose-type, .compose-notice {
  margin-bottom: 14px;
}
.compose-panel {
  padding: 16px;
}
.compose-story__field {
  overflow: visible;
  margin-bottom: 18px;
}
.compose-story__field--last { margin-bottom: 0; }
.compose-media { margin-bottom: 12px; }
/* #ifdef APP-HARMONY */
.compose-panel { padding: 14px; }
.compose-media { margin-bottom: 18px; }
/* #endif */
/* The trip panel supplies the last inset below the media picker. */
.compose-media--end { margin-bottom: 0; }
.compose-media__header {
  flex-direction: row;
  margin-bottom: 12px;
}
.compose-media__feedback {
  margin-top: 12px;
}
.compose-media__caption {
  color: var(--reed);
  font-size: var(--mobile-type-label, 13px);
}
/* #ifndef APP-ANDROID */
.compose-draft-note { margin-bottom: 32px; }
/* #endif */
.compose-submit.mobile-action {
  margin-bottom: 14px;
}
/* #endif */
</style>
