import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import { observeNativePrivacy } from '../src/_mobile-core/native-privacy'
import { PRIVACY_VERSION } from '../src/utils/account/legal'

const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
function noticeFor(target: 'APP_ANDROID' | 'APP_HARMONY' | 'H5', provider: 'amap' | 'tencent') {
  // HBuilderX defines inactive flags as false. An absent APP_ANDROID would
  // throw before the preprocessor could evaluate the Harmony side of ||.
  const platform = {
    APP: target !== 'H5', APP_ANDROID: target === 'APP_ANDROID', APP_HARMONY: target === 'APP_HARMONY',
    H5: target === 'H5', MP_WEIXIN: false, VUE3_VAPOR: true
  }
  const source = preprocess(readFileSync(new URL('../src/utils/account/legal.ts', import.meta.url), 'utf8'),
    platform, { type: 'js' })
  const exports = {} as typeof import('../src/utils/account/legal')
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports,
    require(name: string) {
      assert.equal(name, '@mobile-core/native-map')
      assert.notEqual(target, 'H5')
      return { configuredNativeMapProvider: provider }
    }
  })
  return exports
}

function harness({ agreed = false, recorded = false, recordedVersion = PRIVACY_VERSION, version = PRIVACY_VERSION } = {}) {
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
  const source = preprocess(readFileSync(new URL('../src/stores/entry/entry-privacy.ts', import.meta.url), 'utf8'),
    { APP: true, APP_HARMONY: true, VUE3_VAPOR: true }, { type: 'js' })
  const exports: Record<string, any> = {}
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, uni: sdk,
    require(name: string) { if (name === 'vue') return vue; if (name === '@mobile-core/native-privacy') return { observeNativePrivacy }; if (name === '@/utils/account/legal') return { PRIVACY_VERSION: version }; throw Error(name) }
  })
  exports.startEntryPrivacy()
  return { api: exports, storage, failWrites(value: boolean) { failWrite = value },
    sdkConsent(value: boolean) { agreed = value; notify!({ needAuthorization: !value }) } }
}

test('Android AMap discloses the installed provider and requires a new choice after a Tencent build', () => {
  const android = noticeFor('APP_ANDROID', 'amap')
  const previous = noticeFor('APP_ANDROID', 'tencent')
  const notice = android.privacyNoticeForPage('app-harmony')
  const sdk = notice.sections.find(section => section.title === 'Android App 高德地图服务')
  assert.ok(sdk)
  const disclosure = sdk.paragraphs.join('')
  assert.match(disclosure, /北京高德图强科技有限公司提供的高德开放平台地图 SDK/)
  assert.match(disclosure, /你同意本说明后.*水域地图.*初始化定位组件/)
  assert.match(disclosure, /传感器信息.*OAID/)
  assert.match(disclosure, /关闭.*当前位置蓝点.*前台位置权限/)
  assert.ok(sdk.references?.some(reference => reference.url === 'https://lbs.amap.com/pages/privacy/'))
  assert.match(JSON.stringify(notice.sections), /通过服务器向高德.*搜索词/)
  assert.doesNotMatch(JSON.stringify(notice.sections), /腾讯|鸿蒙 App 高德/)
  assert.match(JSON.stringify(previous.PRIVACY_SECTIONS), /App 腾讯地图服务/)
  assert.equal(previous.PRIVACY_VERSION, '2026-12-01-sdk-notice')
  assert.notEqual(android.PRIVACY_VERSION, previous.PRIVACY_VERSION)
  const h = harness({ agreed: true, recorded: true, recordedVersion: previous.PRIVACY_VERSION, version: android.PRIVACY_VERSION })
  assert.equal(h.api.entryPrivacyStatus.value, 'required')
  h.api.disposeEntryPrivacy()
})

test('public Android and HarmonyOS notices match their native builds without replacing the default web notice', () => {
  const web = noticeFor('H5', 'amap')
  const android = noticeFor('APP_ANDROID', 'amap')
  const harmony = noticeFor('APP_HARMONY', 'amap')
  assert.equal(android.PRIVACY_VERSION, '2026-12-30-android-amap')
  assert.equal(harmony.PRIVACY_VERSION, '2026-12-05-harmony-amap')
  assert.match(JSON.stringify(web.PRIVACY_SECTIONS), /微信原生地图/)
  assert.equal(web.privacyNoticeForPage().sections, web.PRIVACY_SECTIONS)
  assert.equal(web.privacyNoticeForPage('unknown').sections, web.PRIVACY_SECTIONS)
  assert.equal(JSON.stringify(web.privacyNoticeForPage('app-android')), JSON.stringify(android.privacyNoticeForPage()))
  assert.equal(JSON.stringify(web.privacyNoticeForPage('app-harmony')), JSON.stringify(harmony.privacyNoticeForPage()))
  assert.equal(android.privacyNoticeForPage('app-harmony').sections, android.PRIVACY_SECTIONS)
  assert.equal(harmony.privacyNoticeForPage('app-android').sections, harmony.PRIVACY_SECTIONS)
})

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
