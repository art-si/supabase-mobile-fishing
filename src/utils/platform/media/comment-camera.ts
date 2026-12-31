import { chooseMediaFiles, type ChosenMedia, type MediaChooseSource } from '@mobile-core/media-choose'

function isMiniProgram(): boolean {
  // #ifdef MP-WEIXIN
  return true
  // #endif
  // #ifndef MP-WEIXIN
  return false
  // #endif
}

function isVaporApp(): boolean {
  // #ifdef APP && VUE3-VAPOR
  return true
  // #endif
  // #ifndef APP && VUE3-VAPOR
  return false
  // #endif
}

/** The plain website must never fall back to a file input advertised as a camera. */
export function canUseCamera(): boolean {
  return isMiniProgram() || (isVaporApp() && typeof uni.chooseMedia === 'function')
}

function cameraError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code })
}

export function chooseCommentMedia(count: number, accept: readonly ('image' | 'video')[], source?: MediaChooseSource) {
  if (source === 'camera') return chooseCommentCamera()
  return chooseMediaFiles(count, accept, source)
}

export async function chooseCommentCamera(): Promise<ChosenMedia[]> {
  if (!canUseCamera() || typeof getCurrentPages !== 'function' || !getCurrentPages().length) {
    throw cameraError('CAMERA_UNAVAILABLE')
  }
  try {
    return await chooseMediaFiles(1, ['image'], 'camera')
  } catch (error) {
    // Mini Program privacy errors have their own recovery instructions.
    if (!isVaporApp()) throw error
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
    const cameraCode = code === 'MEDIA_PERMISSION_DENIED' ? 'CAMERA_PERMISSION_DENIED'
      : code === 'MEDIA_SELECTION_UNAVAILABLE' ? 'CAMERA_UNAVAILABLE'
      : code === 'MEDIA_SELECTION_FAILED' ? 'CAMERA_CAPTURE_FAILED' : undefined
    if (!cameraCode) throw error
    throw Object.assign(cameraError(cameraCode), { cause: error })
  }
}
