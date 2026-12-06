import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import { observeNativePrivacy } from '../src/_mobile-core/native-privacy'
import { PRIVACY_VERSION } from '../src/domain/legal'

const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
function harness({ agreed = false, recorded = false, recordedVersion = PRIVACY_VERSION } = {}) {
  const storage = new Map<string, unknown>()
  if (recorded) storage.set('dyj.privacy.v1', recordedVersion)
  let notify: (state: { needAuthorization: boolean }) => void
  let failWrite = false
  const sdk = {
    getPrivacySetting: ({ success }: any) => success({ needAuthorization: !agreed }),
    onPrivacyAuthorizationChange(callback: typeof notify) { notify = callback; return 0 },
    offPrivacyAuthorizationChange() {},
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync(key: string, value: unknown) { if (failWrite) throw Error('disk unavailable'); storage.set(key, value) }
  }
  const source = preprocess(readFileSync(new URL('../src/services/entry-privacy.ts', import.meta.url), 'utf8'),
    { APP: true, APP_HARMONY: true, VUE3_VAPOR: true }, { type: 'js' })
  const exports: Record<string, any> = {}
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, uni: sdk,
    require(name: string) { if (name === 'vue') return vue; if (name === '@mobile-core/native-privacy') return { observeNativePrivacy }; if (name === '@/domain/legal') return { PRIVACY_VERSION }; throw Error(name) }
  })
  exports.startEntryPrivacy()
  return { api: exports, storage, failWrites(value: boolean) { failWrite = value },
    sdkConsent(value: boolean) { agreed = value; notify!({ needAuthorization: !value }) } }
}

test('SDK acceptance alone cannot accept a policy the app has not shown', () => {
  const h = harness({ agreed: true })
  assert.equal(h.api.entryPrivacyReady.value, false)
  assert.equal(h.api.entryPrivacyStatus.value, 'required')
  assert.equal(h.storage.has('dyj.privacy.v1'), false)
  h.api.disposeEntryPrivacy()
})

test('the app records a real button intent only after the SDK also confirms consent', async () => {
  const h = harness()
  h.api.confirmEntryPrivacy(); await vue.nextTick()
  assert.equal(h.api.entryPrivacyReady.value, false)
  assert.equal(h.storage.has('dyj.privacy.v1'), false)
  h.sdkConsent(true)
  assert.equal(h.api.entryPrivacyReady.value, true)
  assert.equal(h.storage.get('dyj.privacy.v1'), PRIVACY_VERSION)
  h.api.disposeEntryPrivacy()
})

test('a native button event delivered after SDK consent still records the choice', async () => {
  const h = harness(); h.sdkConsent(true)
  assert.equal(h.api.entryPrivacyReady.value, false)
  h.api.confirmEntryPrivacy(); await vue.nextTick()
  assert.equal(h.api.entryPrivacyReady.value, true)
  h.api.disposeEntryPrivacy()
})

test('an existing app record never overrides SDK revocation', () => {
  const h = harness({ agreed: true, recorded: true })
  assert.equal(h.api.entryPrivacyReady.value, true)
  h.sdkConsent(false)
  assert.equal(h.api.entryPrivacyReady.value, false)
  h.api.disposeEntryPrivacy()
})

test('a previous policy revision requires a new explicit app choice even when the SDK already agrees', async () => {
  const h = harness({ agreed: true, recorded: true, recordedVersion: '2026-12-01' })
  assert.equal(h.api.entryPrivacyStatus.value, 'required')
  assert.equal(h.api.entryPrivacyReady.value, false)
  assert.equal(h.storage.get('dyj.privacy.v1'), '2026-12-01')
  h.api.confirmEntryPrivacy(); await vue.nextTick()
  assert.equal(h.api.entryPrivacyReady.value, true)
  assert.equal(h.storage.get('dyj.privacy.v1'), PRIVACY_VERSION)
  h.api.disposeEntryPrivacy()
})

test('failed local consent persistence stays blocked and can recover after a new button action', async () => {
  const h = harness({ agreed: true }); h.failWrites(true)
  h.api.confirmEntryPrivacy(); await vue.nextTick()
  assert.equal(h.api.entryPrivacyStatus.value, 'error')
  assert.equal(h.api.entryPrivacyReady.value, false)
  h.failWrites(false); h.api.recheckEntryPrivacy()
  assert.equal(h.api.entryPrivacyStatus.value, 'required')
  h.api.confirmEntryPrivacy(); await vue.nextTick()
  assert.equal(h.api.entryPrivacyReady.value, true)
  h.api.disposeEntryPrivacy()
})

test('an SDK event arriving after app disposal cannot authorize the app', () => {
  const h = harness(); h.api.disposeEntryPrivacy(); h.sdkConsent(true)
  assert.equal(h.api.entryPrivacyReady.value, false)
})
