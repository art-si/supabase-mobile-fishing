import { runtimeFailure } from '@mobile-core/runtime-failure'
import { getApiErrorDetails } from '@mobile-core/supabase-errors'
import { requestJson, type JsonRequestOptions } from '@mobile-core/json-request'
// #ifdef APP-ANDROID && VUE3-VAPOR
import { preserveJsonNulls } from '@mobile-core/json-request'
// #endif
import { config } from '@/config/index'
import { authErrorMessage, retryAfterFromHeaders } from '@/utils/account/auth-errors'
import { serviceErrorMessage, UserFacingError } from '@/utils/account/user-errors'
import type { UploadSignal } from '@mobile-core/upload-progress'
export class ApiError extends UserFacingError {
  constructor(
    message: string,
    public status = 0,
    public code = '',
    public retryAfter?: number
  ) {
    super(message)
  }
}
export function isTransientRequestError(error: unknown) {
  return error instanceof ApiError &&
    error.code !== 'REQUEST_CANCELLED' &&
    (error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500)
}

function requestFailureMessage(status: number) {
  if (status === 429) return '请求过于频繁，请稍后重试'
  if (status === 401) return '登录认证失败，请重试'
  return '服务暂时不可用，请稍后重试'
}

function requestData(path: string, input: JsonRequestOptions) {
  // #ifdef APP-ANDROID && VUE3-VAPOR
  // An explicit null marks the last page. A genuinely absent cursor is invalid.
  if (path.startsWith('/rest/v1/rpc/') || path.startsWith('/functions/v1/'))
    return requestJson(preserveJsonNulls(input))
  // #endif
  return requestJson(input)
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  data?: unknown
  token?: string
  headers?: Record<string, string>
  timeout?: number
  signal?: UploadSignal
}
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const cancelled = () => new ApiError('请求已取消', 0, 'REQUEST_CANCELLED')
  if (options.signal?.aborted) throw cancelled()
  if (!config.supabaseKey)
    throw new ApiError('服务暂时不可用，请稍后重试', 0, 'SERVICE_UNAVAILABLE')
  return new Promise((resolve, reject) => {
    let settled = false, wasCancelled = false, abortCalled = false
    let task: { abort(): void } | undefined
    const cleanup = () => options.signal?.removeEventListener('abort', onAbort)
    const succeed = (value: T) => { if (!settled) { settled = true; cleanup(); resolve(value) } }
    const fail = (error: unknown) => { if (!settled) { settled = true; cleanup(); reject(error) } }
    const abortNative = () => {
      if (!task || abortCalled) return
      abortCalled = true
      try { task.abort() } catch { /* cancellation already settled the request */ }
    }
    function onAbort() {
      if (settled) return
      wasCancelled = true
      // Settle before abort(), whose native fail callback can fire synchronously.
      fail(cancelled())
      abortNative()
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })
    if (options.signal?.aborted) { onAbort(); return }
    try { task = requestData(path, {
      url: `${config.supabaseUrl}${path}`,
      method: options.method || 'GET',
      data: options.data as UniApp.RequestOptions['data'],
      timeout: options.timeout ?? 15000,
      header: {
        apikey: config.supabaseKey,
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...options.headers
      },
      success(response) {
        if (settled) return
        if (response.statusCode >= 200 && response.statusCode < 300)
          return succeed(response.data as T)
        const { code = '' } = getApiErrorDetails(response.data)
        const status = response.statusCode
        const display = path.startsWith('/auth/v1/')
          ? authErrorMessage(code, status)
          : serviceErrorMessage(code) || requestFailureMessage(status)
        fail(new ApiError(display, status, code, retryAfterFromHeaders(response.header)))
      },
      fail: (failure) => {
        if (settled) return
        // Uni reports timeout as a transport failure too. Keep diagnostics private,
        // but do not tell people that their connection disconnected without evidence.
        const code = runtimeFailure(failure) === 'timeout'
          ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR'
        fail(new ApiError(serviceErrorMessage(code)!, 0, code))
      }
    })
    // An interceptor may cancel while uni.request is still creating its task.
    if (wasCancelled) abortNative()
    } catch (error) { fail(error) }
  })
}
