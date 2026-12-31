import { runtimeFailure } from '@mobile-core/runtime-failure'
import { config } from '@/config/index'
import { accessToken, assertSession, sessionScope, sessionRequest } from '../account/session'
import type { Media } from '@/utils/shared/models'
import { prepareUploadImage, type PreparedUploadImage } from '@mobile-core/image-prepare'
import { prepareUploadVideo, VideoPreparationError, type PreparedUploadVideo } from '@mobile-core/video-prepare'
import { convertBrowserVideo } from '@/utils/platform/media/video-conversion'
import { normalizeHeifImage } from '@/utils/platform/media/heif-image'
import { watch } from 'vue'
import { ApiError } from '../http'
import { serviceErrorMessage, UserFacingError } from '@/utils/account/user-errors'
import { chooseVideoFile } from '@mobile-core/video-choose'
import { createUploadCancellation, trackUpload, uploadMultipart, type UploadOptions } from '@mobile-core/upload-progress'
export const videoMaxBytes = 20 * 1024 * 1024
export async function chooseVideo() {
  try {
    return await chooseVideoFile(videoMaxBytes)
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : 'VIDEO_SELECTION_FAILED'
    throw new ApiError(serviceErrorMessage(code) || '暂时无法读取视频，请检查相册权限', 0, code)
  }
}
export async function uploadVideo(filePath: string, options: UploadOptions = {}): Promise<Media> {
  const scope = sessionScope.value
  const token = await accessToken()
  assertSession(scope)
  if (!token) throw new ApiError('请先登录，草稿会保留', 401, 'NOT_AUTHENTICATED')
  let clearTask = () => {}
  let prepared: PreparedUploadVideo | undefined
  let previewOwnsCopy = false
  const cancellation = createUploadCancellation(options.signal)
  const stopWatching = watch(sessionScope, () => cancellation.abort(), { flush: 'sync' })
  try {
    prepared = await prepareUploadVideo(filePath, videoMaxBytes, { ...options, signal: cancellation.signal, convertBrowserVideo })
    assertSession(scope)
    if (cancellation.signal.aborted) throw new ApiError('已取消上传', 0, 'UPLOAD_CANCELLED')
    if (prepared.path !== filePath) previewOwnsCopy = options.onPreparedMedia?.({path:prepared.path,dispose:prepared.dispose}) === true
    options.onStage?.('uploading')
    assertSession(scope)
    if (cancellation.signal.aborted) throw new ApiError('已取消上传', 0, 'UPLOAD_CANCELLED')
    return await new Promise<Media>((resolve, reject) => {
      const task = uploadMultipart({
        url: `${config.supabaseUrl}/functions/v1/media-upload`,
        filePath: prepared!.path,
        name: 'file',
        formData: { kind: 'video' },
        timeout: 120000,
        header: { Authorization: `Bearer ${token}`, apikey: config.supabaseKey },
        success(response) {
          try {
            assertSession(scope)
            let body: Partial<Media> = {}
            try {
              const parsed: unknown = JSON.parse(response.data)
              if (parsed && typeof parsed === 'object') body = parsed
            } catch {
              /* no diagnostics */
            }
            if (
              response.statusCode >= 200 &&
              response.statusCode < 300 &&
              body.kind === 'video' &&
              typeof body.id === 'string' &&
              /^[\da-f-]{36}$/i.test(body.id) &&
              typeof body.path === 'string' &&
              body.path.endsWith(`/${body.id}.mp4`) &&
              typeof body.width === 'number' && Number.isFinite(body.width) &&
              body.width > 0 &&
              typeof body.height === 'number' && Number.isFinite(body.height) &&
              body.height > 0 &&
              typeof body.duration === 'number' && Number.isFinite(body.duration) &&
              body.duration >= 0 &&
              typeof body.size === 'number' && Number.isFinite(body.size) &&
              body.size > 0 &&
              body.size <= videoMaxBytes
            ) {
              resolve({ ...body, id: body.id, path: body.path, width: body.width, height: body.height })
              return
            }
            reject(uploadError('video', response.statusCode, body))
          } catch (error) {
            reject(error)
          }
        },
        fail() {
          reject(new ApiError(serviceErrorMessage('NETWORK_ERROR')!, 0, 'NETWORK_ERROR'))
        }
      })
      clearTask = trackUpload(task, { ...options, signal: cancellation.signal }, () =>
        reject(new ApiError('已取消上传', 0, 'UPLOAD_CANCELLED'))
      )
    })
  } catch (error) {
    assertSession(scope)
    if (error instanceof VideoPreparationError) throw new ApiError(serviceErrorMessage(error.code) || serviceErrorMessage('VIDEO_UPLOAD_FAILED')!, 0, error.code)
    throw error
  } finally {
    clearTask()
    if (!previewOwnsCopy) prepared?.dispose()
    stopWatching()
    cancellation.dispose()
  }
}

export function canRetryPhoto(error: unknown): boolean {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
  return ![
    'IMAGE_INPUT_TOO_LARGE',
    'IMAGE_DIMENSIONS_TOO_LARGE',
    'IMAGE_UNSUPPORTED',
    'VIDEO_TOO_LARGE',
    'VIDEO_UNSUPPORTED',
    'VIDEO_CONVERSION_UNAVAILABLE'
  ].includes(String(code))
}

export function photoUploadRecovery(error: unknown): 'retry' | 'remove' {
  return canRetryPhoto(error) ? 'retry' : 'remove'
}

export function photoUploadRecoveryWithLogin(error: unknown): 'login' | 'retry' | 'remove' {
  if (error && typeof error === 'object' && (
    ('status' in error && error.status === 401) ||
    ('code' in error && ['NOT_AUTHENTICATED', 'AUTH_REQUIRED', 'SESSION_EXPIRED'].includes(String(error.code)))
  )) return 'login'
  return photoUploadRecovery(error)
}

function uploadFailureCode(kind: 'photo' | 'video', status: number, response: unknown) {
  if (status === 401) return 'NOT_AUTHENTICATED'
  if (status === 429) return 'RATE_LIMIT'
  if (status === 415) return kind === 'photo' ? 'IMAGE_UNSUPPORTED' : 'VIDEO_UNSUPPORTED'
  if (kind === 'video') return status === 413 ? 'VIDEO_TOO_LARGE' : 'VIDEO_UPLOAD_FAILED'
  if (status === 413) {
    const data = response as { code?: unknown; error?: unknown } | null
    // Installed edge versions return a symbolic error field. Prefer the new code.
    return (data?.code ?? data?.error) === 'IMAGE_DIMENSIONS_TOO_LARGE'
      ? 'IMAGE_DIMENSIONS_TOO_LARGE' : 'IMAGE_INPUT_TOO_LARGE'
  }
  if (status === 422) return 'IMAGE_PREPARATION_FAILED'
  return status >= 500 ? 'PHOTO_SERVICE_UNAVAILABLE' : 'PHOTO_UPLOAD_FAILED'
}

function uploadError(kind: 'photo' | 'video', status: number, response: unknown) {
  const code = uploadFailureCode(kind, status, response)
  return new ApiError(serviceErrorMessage(code)!, status, code)
}

export function photoUploadError(status: number, response: unknown) {
  return uploadError('photo', status, response)
}

export async function choosePhotos(count: number, source?: 'camera' | 'album'): Promise<string[]> {
  return new Promise((resolve, reject) =>
    uni.chooseImage({
      count,
      sizeType: ['compressed'],
      sourceType: source ? [source] : ['album', 'camera'],
      success: (r) => resolve(r.tempFilePaths as string[]),
      fail: (e) =>
        runtimeFailure(e) === 'cancel'
          ? resolve([])
          : reject(new UserFacingError('暂时无法读取照片，请检查相册权限'))
    })
  )
}
export async function uploadPhoto(filePath: string, options: UploadOptions = {}): Promise<Media> {
  const scope = sessionScope.value
  const token = await accessToken()
  assertSession(scope)
  if (!token) throw new ApiError('请先登录，草稿会保留', 401, 'NOT_AUTHENTICATED')
  let prepared: PreparedUploadImage | undefined
  let previewOwnsCopy = false
  let clearTask = () => {}
  const cancellation = createUploadCancellation(options.signal)
  const stopWatching = watch(sessionScope, () => cancellation.abort(), { flush: 'sync' })
  try {
    options.onStage?.('preparing')
    prepared = await prepareUploadImage(filePath, {
      maxBytes: 8 * 1024 * 1024,
      maxPixels: 24000000,
      maxEdge: 2048
    }, { normalizeUnsupportedImage: normalizeHeifImage, signal: cancellation.signal })
    assertSession(scope)
    if (cancellation.signal.aborted) throw new ApiError('已取消上传', 0, 'UPLOAD_CANCELLED')
    if (prepared.path !== filePath) previewOwnsCopy = options.onPreparedMedia?.({path:prepared.path,dispose:prepared.dispose}) === true
    options.onStage?.('uploading')
    assertSession(scope)
    if (cancellation.signal.aborted) throw new ApiError('已取消上传', 0, 'UPLOAD_CANCELLED')
    return await new Promise<Media>((resolve, reject) => {
      const task = uploadMultipart({
        url: `${config.supabaseUrl}/functions/v1/media-upload`,
        filePath: prepared!.path,
        name: 'file',
        timeout: 45000,
        header: { Authorization: `Bearer ${token}`, apikey: config.supabaseKey },
        success: (r) => {
          try {
            assertSession(scope)
          } catch (error) {
            reject(error)
            return
          }
          if (r.statusCode >= 200 && r.statusCode < 300) {
            try {
              resolve(JSON.parse(r.data) as Media)
            } catch {
              reject(new UserFacingError('未能确认照片上传结果，请重试'))
            }
          } else {
            let body: unknown
            try {
              body = JSON.parse(r.data)
            } catch {
              /* Do not show proxy or provider diagnostics. */
            }
            reject(photoUploadError(r.statusCode, body))
          }
        },
        fail: () => reject(new ApiError(serviceErrorMessage('NETWORK_ERROR')!, 0, 'NETWORK_ERROR'))
      })
      clearTask = trackUpload(task, { ...options, signal: cancellation.signal }, () =>
        reject(new ApiError('已取消上传', 0, 'UPLOAD_CANCELLED'))
      )
    })
  } catch (error) {
    assertSession(scope)
    throw error
  } finally {
    clearTask()
    if (!previewOwnsCopy) prepared?.dispose()
    stopWatching()
    cancellation.dispose()
  }
}
export async function resolvePhotos(posts: { media: Media[] }[]) {
  const scope = sessionScope.value
  const signatures = new Map<string, Promise<{ url: string; expiresAt: number } | undefined>>()
  await Promise.all(
    posts.flatMap((p) =>
      p.media.map(async (asset) => {
        try {
          let signature = signatures.get(asset.path)
          if (!signature) {
            const expiresIn = asset.kind === 'video' ? 300 : 60
            const expiresAt = Date.now() + expiresIn * 1000
            signature = sessionRequest<{ signedURL: string }>(
              `/storage/v1/object/sign/fishing-media/${asset.path.split('/').map(encodeURIComponent).join('/')}`,
              { method: 'POST', data: { expiresIn } },
              false
            ).then(result => result.signedURL ? {
              url: `${config.supabaseUrl}/storage/v1${result.signedURL}`,
              expiresAt
            } : undefined).catch(() => undefined)
            signatures.set(asset.path, signature)
          }
          const signed = await signature
          asset.url = signed?.url
          asset.urlExpiresAt = signed?.expiresAt
        } catch {
          asset.url = undefined
          asset.urlExpiresAt = undefined
        }
      })
    )
  )
  assertSession(scope)
  return posts
}

/** Keep the feed's private URLs short-lived, even when several cards share an avatar. */
async function signFeedAssets(assets: Media[], expiresIn: number) {
  const paths = [...new Set(assets.map(asset => asset.path))]
  if (!paths.length) return
  if (paths.length === 1) {
    await resolvePhotos([{ media: assets }])
    return
  }
  const scope = sessionScope.value
  const expiresAt = Date.now() + expiresIn * 1000
  const signed = new Map<string, string>()
  const rows = await sessionRequest<unknown>('/storage/v1/object/sign/fishing-media', {
    method: 'POST', data: { paths, expiresIn }
  }, false).catch(() => undefined)
  assertSession(scope)
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row && !row.error && typeof row.path === 'string' && typeof row.signedURL === 'string' &&
          row.signedURL.startsWith('/object/sign/fishing-media/'))
        signed.set(row.path, config.supabaseUrl + '/storage/v1' + row.signedURL)
    }
  }
  // Denied or missing paths stay unavailable, with the gallery's single-item retry.
  for (const asset of assets) {
    asset.url = signed.get(asset.path)
    asset.urlExpiresAt = asset.url ? expiresAt : undefined
  }
}

export async function resolveContentMedia<T>(result: T, batch = false): Promise<T> {
  const groups: { media: Media[] }[] = []
  function collect(value: unknown) {
    if (Array.isArray(value)) { value.forEach(collect); return }
    if (!value || typeof value !== 'object') return
    if ('media' in value && Array.isArray(value.media)) groups.push(value as { media: Media[] })
    if ('avatar' in value && value.avatar && typeof value.avatar === 'object' && 'path' in value.avatar)
      groups.push({ media: [value.avatar as Media] })
    for (const [key, child] of Object.entries(value)) if (key !== 'media' && key !== 'avatar') collect(child)
  }
  collect(result)
  if (batch) {
    const assets = groups.flatMap(group => group.media)
    await Promise.all([
      signFeedAssets(assets.filter(asset => asset.kind !== 'video'), 60),
      signFeedAssets(assets.filter(asset => asset.kind === 'video'), 300)
    ])
  } else if (groups.length) await resolvePhotos(groups)
  return result
}
