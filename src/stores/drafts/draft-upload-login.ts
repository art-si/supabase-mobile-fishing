import type { Ref } from 'vue'
import type { CompositionPhoto } from '../../utils/content/composition'

interface UploadHandoff {
  owner: string
  draftId: string
  scope: number
  pending: { index: number; photo: CompositionPhoto }[]
}

// A picker handle belongs to this process. Hold at most the two composer drafts (post and trip).
const handoffs: UploadHandoff[] = []
function dispose(entry: UploadHandoff) {
  handoffs.splice(handoffs.indexOf(entry), 1)
  for (const { photo } of entry.pending) photo.release?.()
}
export function clearDraftUploadLogin(keepOwner?: string) {
  for (const entry of [...handoffs]) if (entry.owner !== keepOwner) dispose(entry)
}
export function parkedDraftUploadCount(owner: string, draftId: string) {
  return handoffs.find(entry => entry.owner === owner && entry.draftId === draftId)?.pending.length || 0
}
export function parkDraftUploads(owner: string, draftId: string, scope: number, photos: CompositionPhoto[], pause = false) {
  const pending = photos.flatMap((photo, index) => photo.asset ? [] : [{ index, photo }])
  if (!owner || !draftId || !pending.length) return photos
  clearDraftUploadLogin(owner)
  const old = handoffs.find(entry => entry.draftId === draftId)
  if (old) dispose(old)
  if (handoffs.length >= 2) dispose(handoffs[0])
  handoffs.push({ owner, draftId, scope, pending: pending.map(({index, photo}) => ({
    index,
    // The old page owns its normalized preview/cancellation. Transfer only the original source.
    photo: { ...photo, previewPath: undefined, busy: false, progress: undefined, stage: undefined,
      preparationProgress: undefined,
      ...(pause && !photo.error ? { error: '上传已暂停，点击重试继续', retryable: true } : {}) }
  })) })
  return photos.filter(photo => photo.asset)
}
export const leaveDraftForUploadLogin = parkDraftUploads
export function returnDraftUploads(owner: string, draftId: string, scope: number, photos: CompositionPhoto[]) {
  const index = handoffs.findIndex(entry => entry.owner === owner && entry.draftId === draftId)
  if (index < 0) return photos
  const [saved] = handoffs.splice(index, 1)
  const restored = photos.slice()
  for (const { index, photo } of saved.pending) {
    const entry = saved.scope === scope || !photo.needsLogin
      ? photo
      : { ...photo, needsLogin: false, error: '' }
    restored.splice(index, 0, entry)
  }
  return restored
}

/** Read the current owner, draft and scope again after returning from login. */
interface DraftUploadContext {
  owner: Readonly<Ref<string>>
  draft: Readonly<Ref<{ id: string }>>
  sessionScope: Readonly<Ref<number>>
  editing: Readonly<Ref<boolean>>
  pageVisible: Readonly<Ref<boolean>>
  available: Readonly<Ref<boolean>>
}

export function useDraftUploadLogin(
  photos: Ref<CompositionPhoto[]>,
  context: DraftUploadContext
) {
  function resumeDraftUploads() {
    const { owner, draft, sessionScope, editing, pageVisible, available } = context
    if (pageVisible.value && available.value && !editing.value) {
      photos.value = returnDraftUploads(owner.value, draft.value.id, sessionScope.value, photos.value)
    }
  }

  function uploadLogin() {
    const { owner, draft, sessionScope, editing } = context
    if (!editing.value) photos.value = leaveDraftForUploadLogin(owner.value, draft.value.id, sessionScope.value, photos.value)
    uni.navigateTo({ url: '/pages/login/index', fail: resumeDraftUploads })
  }

  return { uploadLogin, resumeDraftUploads }
}
