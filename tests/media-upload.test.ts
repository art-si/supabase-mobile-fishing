import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { serviceErrorMessage, userErrorText, UserFacingError } from '../src/utils/account/user-errors'

class ApiError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message) }
}

const dependencies: Record<string, unknown> = {
  '../http': { ApiError },
  '../account/session': { sessionScope: { value: 0 }, accessToken: async () => null, assertSession() {} },
  '@/utils/account/user-errors': { serviceErrorMessage, UserFacingError },
}
const media: Record<string, (...args: any[]) => any> = {}
const source = readFileSync(new URL('../src/api/content/media.ts', import.meta.url), 'utf8')
runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: media, Error, require: (id: string) => dependencies[id] ?? {} })

test('anonymous media upload stops before selecting a file or contacting storage', async () => {
  await assert.rejects(media.uploadPhoto(''), { code: 'NOT_AUTHENTICATED' })
  await assert.rejects(media.uploadVideo(''), { code: 'NOT_AUTHENTICATED' })
})

test('photo errors distinguish size, format, auth, quota and service failures without vendor text', () => {
  for (const [status, body, code] of [
    [413, { error: 'IMAGE_DIMENSIONS_TOO_LARGE' }, 'IMAGE_DIMENSIONS_TOO_LARGE'],
    [413, { code: 'IMAGE_DIMENSIONS_TOO_LARGE', message: 'changed' }, 'IMAGE_DIMENSIONS_TOO_LARGE'],
    [413, { code: 'INVALID_FILE', error: 'IMAGE_DIMENSIONS_TOO_LARGE' }, 'IMAGE_INPUT_TOO_LARGE'],
    [413, { error: 'INVALID_FILE' }, 'IMAGE_INPUT_TOO_LARGE'],
    [415, null, 'IMAGE_UNSUPPORTED'],
    [422, { error: 'private diagnostic' }, 'IMAGE_PREPARATION_FAILED'],
    [401, null, 'NOT_AUTHENTICATED'],
    [429, null, 'RATE_LIMIT'],
    [503, null, 'PHOTO_SERVICE_UNAVAILABLE'],
    [400, null, 'PHOTO_UPLOAD_FAILED']
  ] as const) {
    const error = media.photoUploadError(status, body)
    assert.equal(error.code, code)
    assert.equal(userErrorText(error), serviceErrorMessage(code))
    assert.doesNotMatch(userErrorText(error), /private|diagnostic|Supabase/)
    const retryable = !['IMAGE_INPUT_TOO_LARGE', 'IMAGE_DIMENSIONS_TOO_LARGE', 'IMAGE_UNSUPPORTED'].includes(code)
    const recovery = retryable ? 'retry' : 'remove'
    assert.equal(media.canRetryPhoto(error), retryable)
    assert.equal(media.photoUploadRecovery(error), recovery)
    assert.equal(media.photoUploadRecoveryWithLogin(error), status === 401 ? 'login' : recovery)
  }
  for (const code of ['AUTH_REQUIRED', 'SESSION_EXPIRED']) {
    assert.equal(media.photoUploadRecoveryWithLogin({ code }), 'login')
    assert.equal(media.photoUploadRecovery({ code }), 'retry')
  }
})
