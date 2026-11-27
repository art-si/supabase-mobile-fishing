import type { CompositionPhoto } from '../domain/composition'

interface UploadLogin {
  owner: string
  draftId: string
  scope: number
  pending: { index: number; photo: CompositionPhoto }[]
}

// System picker handles belong to this process. Transfer them only for the editor's login round trip.
let login: UploadLogin | undefined

export function clearDraftUploadLogin(keepOwner?: string) {
  if (!login || login.owner === keepOwner) return
  const { pending } = login
  login = undefined
  for (const { photo } of pending) photo.release?.()
}

export function leaveDraftForUploadLogin(owner: string, draftId: string, scope: number, photos: CompositionPhoto[]) {
  const pending = photos.flatMap((photo, index) => photo.asset ? [] : [{ index, photo }])
  if (!owner || !draftId || !pending.length) return photos
  clearDraftUploadLogin()
  login = { owner, draftId, scope, pending }
  return photos.filter(photo => photo.asset)
}

export function returnDraftUploads(owner: string, draftId: string, scope: number, photos: CompositionPhoto[]) {
  if (!login || login.owner !== owner || login.draftId !== draftId) return photos
  const saved = login
  login = undefined
  const restored = photos.slice()
  for (const { index, photo } of saved.pending) {
    // A cached uploader can finish hiding after the new editor starts.
    // It must never change the queue state of the editor receiving the file.
    const entry = saved.scope === scope
      ? { ...photo }
      : { ...photo, busy: false, needsLogin: false, error: '', progress: undefined, stage: undefined }
    restored.splice(index, 0, entry)
  }
  return restored
}
