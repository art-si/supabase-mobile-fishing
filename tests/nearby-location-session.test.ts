import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import * as Vue from 'vue'

const servicePath = new URL('../src/services/entry-location.ts', import.meta.url)
const { outputText } = ts.transpileModule(readFileSync(servicePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
})
const startPoint = { longitude: 114, latitude: 30, crs: 'GCJ-02', coarse: true }
const deferred = () => {
  let resolve!: (value: typeof startPoint) => void
  const promise = new Promise<typeof startPoint>(ok => { resolve = ok })
  return { promise, resolve }
}

function harness() {
  let now = 1_000_000
  let listener: ((next: PermissionState) => void) | undefined
  const state = {
    foreground: Vue.ref(true), private: Vue.ref(true), reads: 0,
    permission: 'granted', captureCalls: [] as boolean[],
    capture: () => Promise.resolve({ ...startPoint })
  }
  const impl = { exports: {} }
  const dependencies: Record<string, object> = {
    vue: Vue,
    './app-activity': { appForeground: state.foreground },
    './entry-privacy': { entryPrivacyReady: state.private },
    '@/domain/rules': { validCoordinates: (lon: number, lat: number) => lon !== 0 && lat !== 0 },
    '@mobile-core/location-error': { locationFailure: (error: { code?: string }) => error.code || 'unavailable' },
    '@/platforms/entry-location': {
      openAndroidLocationSettings: async () => false,
      readEntryPermission: async (changed: typeof listener) => {
        state.reads++
        listener = changed
        return state.permission
      },
      captureEntryLocation: async (service: boolean) => {
        state.captureCalls.push(service)
        return state.capture()
      },
      releaseEntryPermissionListener: () => { listener = undefined }
    }
  }
  class Clock extends Date { static now() { return now } }
  new Function('module','exports','require','Date', outputText)(impl, impl.exports,
    (name: string) => dependencies[name] ?? assert.fail('Unexpected module: ' + name), Clock)
  const api = impl.exports as typeof import('../src/services/entry-location')
  return { ...state, state, api, age: (milliseconds: number) => { now += milliseconds },
    permissionChange: (next: PermissionState) => { state.permission = next; listener?.(next) } }
}

test('cold visible-tab intent waits for privacy, foreground and existing permission', async () => {
  const {api,state} = harness()
  state.foreground.value = false
  state.private.value = false
  await api.restoreNearbyLocation()
  api.startEntryLocation()
  await api.checkEntryLocation()
  assert.equal(state.reads, 0)
  state.private.value = true
  state.foreground.value = true
  state.permission = 'prompt'
  await api.checkEntryLocation()
  assert.equal(api.entryLocationStatus.value, 'prompt')
  assert.deepEqual(state.captureCalls, [])
  state.permission = 'granted'
  await api.restoreNearbyLocation()
  assert.deepEqual(api.entryPosition.value, startPoint)
  assert.deepEqual(state.captureCalls, [false])
})

test('tab re-entry and quick foreground resume do not issue a second GPS request', async () => {
  const {api,state,age} = harness()
  api.startEntryLocation()
  await api.restoreNearbyLocation()
  await api.restoreNearbyLocation()
  await api.restoreNearbyLocation()
  assert.equal(state.reads, 1)
  state.foreground.value = false
  await api.checkEntryLocation()
  assert.equal(state.reads, 1)
  state.foreground.value = true
  age(15_000)
  await api.checkEntryLocation()
  assert.equal(state.reads, 2)
  state.permission = 'unavailable'
  await api.checkEntryLocation()
  assert.deepEqual(state.captureCalls, [false])
  assert.equal(api.entryLocationStatus.value, 'ready')
  assert.deepEqual(api.entryPosition.value, startPoint)
})

test('explicit refresh replaces the point; transient timeout does not lose a fresh point', async () => {
  const {api,state} = harness()
  api.startEntryLocation()
  await api.restoreNearbyLocation()
  state.capture = () => Promise.reject({ code: 'timeout' })
  await api.retryEntryLocation()
  assert.deepEqual(api.entryPosition.value, startPoint)
  state.capture = async () => ({ ...startPoint, longitude: 115 })
  await api.retryEntryLocation()
  assert.equal(api.entryPosition.value?.longitude, 115)
  assert.equal(state.captureCalls.length, 3)
})

test('revocation and a disabled OS location switch clear the point', async () => {
  const {api,state,permissionChange} = harness()
  api.startEntryLocation()
  await api.restoreNearbyLocation()
  permissionChange('denied')
  assert.equal(api.entryPosition.value, null)
  assert.equal(api.entryLocationStatus.value, 'denied')
  state.permission = 'granted'
  await api.restoreNearbyLocation()
  state.permission = 'service-off'
  await api.checkEntryLocation()
  assert.equal(api.entryPosition.value, null)
  assert.equal(api.entryLocationStatus.value, 'service-off')
  assert.deepEqual(state.captureCalls, [false, false])
  await api.retryEntryLocation()
  assert.deepEqual(state.captureCalls, [false, false, true])
  assert.deepEqual(api.entryPosition.value, startPoint)
})

test('expired data is not retained on a subsequent failed tab activation', async () => {
  const {api,state,age} = harness()
  api.startEntryLocation()
  await api.restoreNearbyLocation()
  age(5 * 60_000)
  state.capture = () => Promise.reject({ code: 'timeout' })
  await api.restoreNearbyLocation()
  assert.equal(state.captureCalls.length, 2)
  assert.equal(api.entryPosition.value, null)
  assert.equal(api.entryLocationStatus.value, 'timeout')
})

test('pending requests coalesce; an identity/privacy reset cannot restore an old point', async () => {
  const {api,state} = harness()
  api.startEntryLocation()
  const fix = deferred()
  state.capture = () => fix.promise
  const first = api.restoreNearbyLocation()
  assert.equal(api.restoreNearbyLocation(), first)
  await Promise.resolve()
  assert.deepEqual(state.captureCalls, [false])
  api.suspendEntryLocation()
  fix.resolve(startPoint)
  await first
  assert.equal(api.entryPosition.value, null)
  assert.equal(api.entryLocationStatus.value, 'prompt')
  state.private.value = false
  await api.restoreNearbyLocation()
  assert.deepEqual(state.captureCalls, [false])
  const app = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
  assert.match(app, /watch\(sessionScope, suspendEntryLocation, \{ flush: 'sync' \}\)/)
})

test('a fix that resolves while backgrounded is not published', async () => {
  const {api,state} = harness()
  const fix = deferred()
  state.capture = () => fix.promise
  api.startEntryLocation()
  const request = api.restoreNearbyLocation()
  await Promise.resolve()
  state.foreground.value = false
  fix.resolve(startPoint)
  await request
  assert.equal(api.entryPosition.value, null)
  await api.checkEntryLocation()
  assert.deepEqual(state.captureCalls, [false])
  state.foreground.value = true
  await api.checkEntryLocation()
  assert.deepEqual(state.captureCalls, [false,false])
  assert.deepEqual(api.entryPosition.value, startPoint)
})
