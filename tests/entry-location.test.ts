import * as locationErrors from '../src/_mobile-core/location-error'
import * as runtimeFailure from '../src/_mobile-core/runtime-failure'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'

// Run one platform's conditional code without a device, GPS or permission dialogs.
function nativeSource(source: string, platform = 'MP-WEIXIN') {
  const enabled = [true]
  return source
    .split('\n')
    .filter((line) => {
      const directive = line.match(/^\s*\/\/ #(ifdef|ifndef|endif)(?:\s+(\S+))?/)
      if (!directive) return enabled.at(-1)
      if (directive[1] === 'endif') enabled.pop()
      else
        enabled.push(
          Boolean(enabled.at(-1)) &&
            (directive[1] === 'ifdef' ? directive[2] === platform : directive[2] !== platform)
        )
      return false
    })
    .join('\n')
}

function harness(result: string | { longitude: number; latitude: number }, platform?: string) {
  const exports: Record<string, any> = {}
  const source = nativeSource(
    readFileSync(new URL('../src/platforms/entry-location.ts', import.meta.url), 'utf8')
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
  const source = readFileSync(new URL('../src/services/entry-location.ts', import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const modules: Record<string, unknown> = {
    '@mobile-core/location-error': locationErrors,
    vue,
    './app-activity': { appForeground: vue.ref(true) },
    './entry-privacy': { entryPrivacyReady: vue.ref(true) },
    '@/domain/rules': { validCoordinates: () => true },
    '@/platforms/entry-location': {
      readEntryPermission: async () => 'granted',
      openAndroidLocationSettings: async () => false,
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
    '@/domain/rules': { validCoordinates: () => true },
    '@/platforms/entry-location': {
      readEntryPermission: async () => { checks++; return 'granted' },
      releaseEntryPermissionListener() {},
      captureEntryLocation: async () => { captures++; return { longitude: 120, latitude: 31, crs: 'GCJ-02', coarse: true } }
    }
  }
  const source = readFileSync(new URL('../src/services/entry-location.ts', import.meta.url), 'utf8')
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
    '@/domain/rules': { validCoordinates: () => true },
    '@/platforms/entry-location': {
      readEntryPermission: async (listener: typeof changed) => { changed = listener; return permission },
      releaseEntryPermissionListener() {},
      captureEntryLocation: async () => {
        captures++
        await new Promise<void>(resolve => { complete = resolve })
        return { longitude: 120, latitude: 31, crs: 'GCJ-02', coarse: true }
      }
    }
  }
  const source = readFileSync(new URL('../src/services/entry-location.ts', import.meta.url), 'utf8')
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

function nearbyDevice(platform: 'H5' | 'APP') {
  const actions: string[] = []
  let permission = 'prompt', service = true, hang = false
  const point = { longitude: 120, latitude: 31, accuracyM: 1600, reducedAccuracy: true }
  const modules: Record<string, unknown> = {
    '@mobile-core/location-error': locationErrors,
    '@mobile-core/runtime-failure': runtimeFailure,
    vue,
    './app-activity': { appForeground: vue.ref(true) },
    './entry-privacy': { entryPrivacyReady: vue.ref(true) },
    '@/domain/rules': { validCoordinates: () => true },
    '@capacitor/core': {
      Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
      registerPlugin: () => ({ open: ({ target }: { target: string }) => actions.push(target) })
    },
    '@capacitor/geolocation': {
      Geolocation: {
        async checkPermissions() {
          if (hang) return new Promise(() => {})
          if (!service) throw { code: 'OS-PLUG-GLOC-0007' }
          return { location: permission, coarseLocation: permission }
        }
      }
    },
    '@mobile-core/location': {
      nativeLocationPermission: () => permission,
      async captureCapacitorGcj02() { actions.push('android-fix'); return point },
      async captureNativeGcj02({ requestLocationService }: { requestLocationService: boolean }) {
        if (requestLocationService) { actions.push('harmony-switch'); service = true }
        if (!service) throw new locationErrors.LocationError('LOCATION_SERVICE_OFF', '已更改的说明')
        actions.push('harmony-fix')
        return point
      }
    }
  }
  function load(file: string) {
    const source = nativeSource(readFileSync(new URL(file, import.meta.url), 'utf8'), platform)
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const exports: Record<string, unknown> = {}
    runInNewContext(compiled, {
      exports, require: (id: string) => modules[id],
      setTimeout: (fn: () => void) => setTimeout(fn, 10), clearTimeout,
      uni: { openAppAuthorizeSetting: () => actions.push('harmony-settings') }
    })
    return exports
  }
  modules['@/platforms/entry-location'] = load('../src/platforms/entry-location.ts')
  const entry = load('../src/services/entry-location.ts') as typeof import('../src/services/entry-location')
  entry.startEntryLocation()
  return { entry, actions, grant: (value: string) => { permission = value },
    enable: (value: boolean) => { service = value }, stall: () => { hang = true } }
}

test('Android nearby distinguishes a disabled switch from app permission and resumes with the new grant', async () => {
  const device = nearbyDevice('H5')
  const { entry, actions } = device
  device.enable(false)
  await entry.restoreNearbyLocation()
  assert.equal(entry.entryLocationStatus.value, 'service-off')
  assert.deepEqual(actions, [])
  await entry.retryEntryLocation()
  assert.deepEqual(actions, ['service-off'])
  device.enable(true)
  device.grant('denied')
  await entry.checkEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'denied')
  await entry.retryEntryLocation()
  assert.deepEqual(actions, ['service-off', 'denied'])
  device.grant('granted')
  await entry.checkEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'ready')
  assert.equal(entry.entryPosition.value?.coarse, true)
  assert.deepEqual(actions, ['service-off', 'denied', 'android-fix'])
})

test('Android permission check cannot leave nearby stuck when the bridge never responds', async () => {
  const device = nearbyDevice('H5')
  device.stall()
  await device.entry.restoreNearbyLocation()
  assert.equal(device.entry.entryLocationStatus.value, 'timeout')
  assert.deepEqual(device.actions, [])
})

test('Harmony nearby restores permission without prompting and requests the system switch only on tap', async () => {
  const device = nearbyDevice('APP')
  const { entry, actions } = device
  await entry.restoreNearbyLocation()
  assert.equal(entry.entryLocationStatus.value, 'prompt')
  device.grant('denied')
  await entry.checkEntryLocation()
  await entry.retryEntryLocation()
  assert.deepEqual(actions, ['harmony-settings'])
  device.grant('granted')
  device.enable(false)
  await entry.checkEntryLocation()
  assert.equal(entry.entryLocationStatus.value, 'service-off')
  await entry.retryEntryLocation()
  assert.deepEqual(actions, ['harmony-settings', 'harmony-switch', 'harmony-fix'])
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
