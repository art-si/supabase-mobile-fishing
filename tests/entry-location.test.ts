import * as locationErrors from '../src/_mobile-core/location-error'
import * as coordinates from '../src/_mobile-core/coordinates'
import * as runtimeFailure from '../src/_mobile-core/runtime-failure'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context')

// Exercise the same platform guards as the compiler, including APP && VUE3-VAPOR.
function nativeSource(source: string, platform = 'mp-weixin') {
  const app = platform === 'app-android' || platform === 'app-ios'
  const vapor = app || platform === 'app-harmony'
  const { preUVueContext, preVueContext } = initScopedPreContext(
    app ? 'app' : platform, undefined, app ? platform : undefined, vapor
  )
  return preprocess(source, vapor ? { ...preUVueContext, VUE3_VAPOR: true } : preVueContext, { type: 'js' })
}

function harness(result: string | { longitude: number; latitude: number }, platform?: string) {
  const exports: Record<string, any> = {}
  const source = nativeSource(
    readFileSync(new URL('../src/utils/platform/map/entry-location.ts', import.meta.url), 'utf8')
  )
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  runInNewContext(compiled, {
    exports,
    require(id: string) {
      if (id === '@mobile-core/location-error') return locationErrors
      assert.equal(id, '@mobile-core/runtime-failure')
      return runtimeFailure
    },
    setTimeout,
    clearTimeout,
    wx: {
      getDeviceInfo: () => ({ platform }),
      getFuzzyLocation(options: {
        success: (value: object) => void
        fail: (value: object) => void
      }) {
        if (typeof result === 'string') options.fail({ errMsg: result })
        else options.success(result)
      }
    }
  })
  return exports.captureEntryLocation as () => Promise<{
    longitude: number
    latitude: number
    crs: string
    coarse: boolean
  }>
}

test('WeChat account entitlement and undeclared APIs are not mistaken for a device location failure', async () => {
  for (const detail of [
    'getFuzzyLocation:fail no permission, appId=wx9f631f76bb1543e0',
    'getFuzzyLocation:fail permission is not open',
    'getFuzzyLocation:fail api scope is not declared',
    'getFuzzyLocation:fail requiredPrivateInfos is missing'
  ])
    await assert.rejects(harness(detail)(), { message: 'LOCATION_NOT_ENABLED' })
})

test('WeChat user denial retains the separate permission recovery path', async () => {
  for (const detail of [
    'getFuzzyLocation:fail auth deny',
    'getFuzzyLocation:fail scope.userFuzzyLocation denied'
  ])
    await assert.rejects(harness(detail)(), { message: 'LOCATION_DENIED' })
  await assert.rejects(harness('getFuzzyLocation:fail location service unavailable')(), {
    message: 'LOCATION_UNAVAILABLE'
  })
})

test('WeChat successful coordinates keep their platform coordinate system and coarse precision', async () => {
  const result = await harness({ longitude: 114.3, latitude: 30.5 })()
  assert.deepEqual({ ...result }, { longitude: 114.3, latitude: 30.5, crs: 'GCJ-02', coarse: true })
})

test('a disabled system switch is explained and opens its system prompt only after an explicit retry', async () => {
  const requests: boolean[] = []
  const exports: Record<string, any> = {}
  const source = readFileSync(new URL('../src/stores/entry/entry-location.ts', import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const modules: Record<string, unknown> = {
    '@mobile-core/location-error': locationErrors,
    vue,
    './app-activity': { appForeground: vue.ref(true) },
    './entry-privacy': { entryPrivacyReady: vue.ref(true) },
    '@/utils/shared/rules': { validCoordinates: () => true },
    '@/utils/platform/map/entry-location': {
      readEntryPermission: async () => 'granted',
      captureEntryLocation: async (requestSwitch: boolean) => {
        requests.push(requestSwitch)
        if (!requestSwitch) throw { code: 'LOCATION_SERVICE_OFF', message: 'changed' }
        return { longitude: 120, latitude: 31, crs: 'GCJ-02', coarse: true }
      }
    }
  }
  runInNewContext(compiled, { exports, require: (id: string) => modules[id] })
  exports.startEntryLocation()
  await exports.checkEntryLocation(true)
  assert.equal(exports.entryLocationStatus.value, 'service-off')
  await exports.checkEntryLocation()
  await exports.retryEntryLocation()
  assert.deepEqual(requests, [false, false, true])
  assert.equal(exports.entryLocationStatus.value, 'ready')
})

test('home stays location-free, nearby spots can restore a grant only after privacy consent', async () => {
  const approved = vue.ref(false)
  const exports: Record<string, any> = {}
  let checks = 0, captures = 0
  const modules: Record<string, unknown> = {
    '@mobile-core/location-error': locationErrors,
    vue,
    './app-activity': { appForeground: vue.ref(true) },
    './entry-privacy': { entryPrivacyReady: approved },
    '@/utils/shared/rules': { validCoordinates: () => true },
    '@/utils/platform/map/entry-location': {
      readEntryPermission: async () => { checks++; return 'granted' },
      releaseEntryPermissionListener() {},
      captureEntryLocation: async () => { captures++; return { longitude: 120, latitude: 31, crs: 'GCJ-02', coarse: true } }
    }
  }
  const source = readFileSync(new URL('../src/stores/entry/entry-location.ts', import.meta.url), 'utf8')
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, require: (id: string) => modules[id] })
  exports.startEntryLocation()
  await exports.checkEntryLocation(true)
  assert.equal(checks, 0); assert.equal(captures, 0)
  approved.value = true
  await exports.checkEntryLocation()
  assert.equal(checks, 0); assert.equal(captures, 0)
  // A cold nearby tab can mount before consent. Only resume its pending
  // request once both privacy consent and the foreground flag are set.
  approved.value = false
  await exports.restoreNearbyLocation()
  assert.equal(checks, 0); assert.equal(captures, 0)
  approved.value = true
  await exports.checkEntryLocation()
  assert.equal(checks, 1)
  await exports.restoreNearbyLocation()
  assert.equal(captures, 1)
  approved.value = false
  exports.suspendEntryLocation()
  await exports.checkEntryLocation(true)
  assert.equal(exports.entryLocationReady.value, false); assert.equal(captures, 1)
})

test('nearby restore never prompts, respects manual search and ignores a late fix after revocation', async () => {
  const entry: Record<string, any> = {}
  let permission = 'prompt', captures = 0
  let changed: (state: PermissionState) => void = () => {}
  let complete: () => void = () => {}
  const modules: Record<string, unknown> = {
    '@mobile-core/location-error': locationErrors,
    vue,
    './app-activity': { appForeground: vue.ref(true) },
    './entry-privacy': { entryPrivacyReady: vue.ref(true) },
    '@/utils/shared/rules': { validCoordinates: () => true },
    '@/utils/platform/map/entry-location': {
      readEntryPermission: async (listener: typeof changed) => { changed = listener; return permission },
      releaseEntryPermissionListener() {},
      captureEntryLocation: async () => {
        captures++
        await new Promise<void>(resolve => { complete = resolve })
        return { longitude: 120, latitude: 31, crs: 'GCJ-02', coarse: true }
      }
    }
  }
  const source = readFileSync(new URL('../src/stores/entry/entry-location.ts', import.meta.url), 'utf8')
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText, { exports: entry, require: (id: string) => modules[id] })
  entry.startEntryLocation()
  for (permission of ['prompt', 'unknown', 'denied']) {
    await entry.restoreNearbyLocation()
    assert.equal(captures, 0)
  }
  permission = 'granted'
  changed('granted')
  const pending = entry.checkEntryLocation()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(captures, 1)
  changed('prompt')
  complete()
  await pending
  assert.equal(entry.entryPosition.value, null)
  entry.suspendEntryLocation()
  changed('granted')
  await entry.checkEntryLocation()
  assert.equal(captures, 1)
})

function nearbyDevice(platform: 'app-android' | 'app-harmony' | 'web' | 'app-ios') {
  const actions: string[] = []
  let permission = 'prompt', service = true, hang = false
  const point = { longitude: 120, latitude: 31, accuracy: 1600 }
  const web = platform === 'web'
  const modules: Record<string, unknown> = {
    './coordinates': coordinates,
    './location-error': locationErrors,
    './runtime-failure': runtimeFailure,
    '@mobile-core/location-error': locationErrors,
    '@mobile-core/runtime-failure': runtimeFailure,
    vue,
    './app-activity': { appForeground: vue.ref(true) },
    './entry-privacy': { entryPrivacyReady: vue.ref(true) },
    '@/utils/shared/rules': coordinates
  }
  if (platform === 'app-harmony') modules['@/uni_modules/mobile-pro-location'] = {
    harmonyApproximateLocationState: () => service ? permission : 'service-off',
    async getHarmonyApproximateLocation(requestService: boolean) {
      if (requestService) { actions.push('harmony-switch'); service = true }
      actions.push('harmony-location')
      return { ...point, reducedAccuracy: true }
    }
  }
  const uni = {
    getSystemSetting: () => ({ locationEnabled: service }),
    getAppAuthorizeSetting: () => ({ locationAuthorized: permission === 'granted' ? 'authorized' : 'denied', locationAccuracy: 'reduced' }),
    getStorageSync: () => '',
    setStorageSync: (key: string, value: string) => {
      assert.equal(key, 'mobile-pro.android.location.decided')
      assert.equal(value, '1')
    },
    openAppAuthorizeSetting: () => actions.push('settings'),
    getLocation(options: { type: string; geocode: boolean; success(point: object): void; fail(error: object): void }) {
      assert.ok(platform === 'app-android' || platform === 'app-ios')
      assert.equal(options.type, 'wgs84')
      assert.equal(options.geocode, platform === 'app-ios')
      actions.push('uni.getLocation')
      if (hang) return
      if (!service) options.fail({ errCode: 1505003 })
      else if (permission !== 'granted') options.fail({ errCode: 1505004 })
      else options.success(point)
    }
  }
  function load(file: string) {
    const source = nativeSource(readFileSync(new URL(file, import.meta.url), 'utf8'), web ? 'h5' : platform)
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const exports: Record<string, unknown> = {}
    runInNewContext(compiled, {
      exports, require: (id: string) => modules[id] ?? assert.fail('Unexpected module: ' + id),
      setTimeout: (fn: () => void) => setTimeout(fn, 10), clearTimeout,
      uni,
      window: { isSecureContext: true },
      navigator: {
        permissions: { query: async () => ({ state: permission }) },
        geolocation: { getCurrentPosition(success: (value: object) => void) {
          actions.push('browser-location')
          success({ coords: point })
        } }
      }
    })
    return exports
  }
  modules['@mobile-core/location'] = load('../src/_mobile-core/location.ts')
  modules['@/utils/platform/map/entry-location'] = load('../src/utils/platform/map/entry-location.ts')
  const entry = load('../src/stores/entry/entry-location.ts') as typeof import('../src/stores/entry/entry-location')
  entry.startEntryLocation()
  return { entry, actions, grant: (value: string) => { permission = value },
    enable: (value: boolean) => { service = value }, stall: () => { hang = true } }
}

test('Android Vapor waits for a tap, remembers a denial and resumes after app settings', async () => {
  const device = nearbyDevice('app-android')
  const { entry, actions } = device
  await entry.restoreNearbyLocation()
  assert.equal(entry.entryLocationStatus.value, 'prompt')
  assert.deepEqual(actions, [])
  device.grant('denied')
  await entry.retryEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'denied')
  await entry.checkEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'denied')
  assert.deepEqual(actions, ['uni.getLocation'])
  await entry.retryEntryLocation()
  assert.deepEqual(actions, ['uni.getLocation', 'settings'])
  device.grant('granted')
  await entry.checkEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'ready')
  const [longitude, latitude] = coordinates.wgs84ToGcj02(120, 31)
  assert.deepEqual({ ...entry.entryPosition.value }, { longitude, latitude, accuracyM: 1600, crs: 'GCJ-02', coarse: true })
  assert.deepEqual(actions, ['uni.getLocation', 'settings', 'uni.getLocation'])
})

test('Android Vapor drops a cached fix when the system switch closes and rechecks on return', async () => {
  const device = nearbyDevice('app-android')
  const { entry, actions } = device
  device.grant('granted')
  await entry.restoreNearbyLocation()
  assert.equal(entry.entryLocationStatus.value, 'ready')
  device.enable(false)
  await entry.checkEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'service-off')
  assert.equal(entry.entryPosition.value, null)
  await entry.retryEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'service-off')
  assert.deepEqual(actions, ['uni.getLocation'])
  device.enable(true)
  await entry.checkEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'ready')
  assert.deepEqual(actions, ['uni.getLocation', 'uni.getLocation'])
})

test('browser and Vapor iOS restore nearby through their own providers', async () => {
  for (const platform of ['web', 'app-ios'] as const) {
    const device = nearbyDevice(platform)
    device.grant('granted')
    await device.entry.restoreNearbyLocation()
    assert.equal(device.entry.entryLocationStatus.value, 'ready')
    assert.deepEqual(device.actions, [platform === 'web' ? 'browser-location' : 'uni.getLocation'])
  }
})

test('nearby times out when Android or iOS native location stops responding', async () => {
  for (const platform of ['app-android', 'app-ios'] as const) {
    const device = nearbyDevice(platform)
    device.grant('granted')
    device.stall()
    await device.entry.restoreNearbyLocation()
    assert.equal(device.entry.entryLocationStatus.value, 'timeout')
    assert.deepEqual(device.actions, ['uni.getLocation'])
  }
})

test('Harmony nearby restores permission without prompting and requests the system switch only on tap', async () => {
  const device = nearbyDevice('app-harmony')
  const { entry, actions } = device
  await entry.restoreNearbyLocation()
  assert.equal(entry.entryLocationStatus.value, 'prompt')
  device.grant('denied')
  await entry.checkEntryLocation()
  await entry.retryEntryLocation()
  assert.deepEqual(actions, ['settings'])
  device.grant('granted')
  device.enable(false)
  await entry.checkEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'service-off')
  await entry.retryEntryLocation()
  assert.deepEqual(actions, ['settings', 'harmony-switch', 'harmony-location'])
  assert.equal(entry.entryLocationStatus.value, 'ready')
})

test('a simulator permission failure is reported separately without bypassing real-device location', async () => {
  const message = 'getFuzzyLocation:fail no permission, appId=wx9f631f76bb1543e0'
  await assert.rejects(harness(message, 'devtools')(), { message: 'LOCATION_DEVTOOLS_UNAVAILABLE' })
  await assert.rejects(harness(message, 'android')(), { message: 'LOCATION_NOT_ENABLED' })
  await assert.rejects(harness('getFuzzyLocation:fail requiredPrivateInfos is missing', 'devtools')(), { message: 'LOCATION_NOT_ENABLED' })
})

test('location recovery never derives permission from message text', () => {
  assert.equal(locationErrors.locationFailure(new Error('LOCATION_DENIED')), 'unavailable')
  assert.equal(locationErrors.locationFailure({ code: 'LOCATION_TIMEOUT', message: '权限未开启' }), 'timeout')
  assert.equal(locationErrors.locationFailure({ code: 'OS-PLUG-GLOC-0003', message: '定位超时' }), 'denied')
})
