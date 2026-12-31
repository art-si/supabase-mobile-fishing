import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { ref, watch } from 'vue'
import { authSessionFromResponse, authSessionFromStorage } from '../src/utils/account/auth-errors'
import { privateStorageKey } from '../src/utils/account/private-storage'
import { clearDraftUploadLogin } from '../src/stores/drafts/draft-upload-login'
import { createCredentialStore } from '../src/_mobile-core/credential-store'
import { createAppForeground } from '../src/_mobile-core/app-foreground'
import * as sessionSnapshot from '../src/_mobile-core/session-snapshot'

// Execute the real session implementation with only its platform/network boundary replaced.
// No real users, credentials, SMS or network requests are involved.
class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code = ''
  ) {
    super(message)
  }
}
function harness(
  request: (...args: any[]) => Promise<any> = async () => assert.fail('Unexpected network request'),
  {
    native = false,
    secure = new Map<string, string>(),
    secureRead = undefined as undefined | (() => Promise<string | null>)
  } = {}
) {
  const storage = new Map<string, any>(),
    failRemoval = new Set<string>()
  let failWrites = false,
    discarded = 0
  const source = readFileSync(new URL('../src/api/account/session.ts', import.meta.url), 'utf8')
  const dependencies: Record<string, unknown> = {
    '@mobile-core/session-snapshot': sessionSnapshot,
    vue: { ref },
    '../http': { request, ApiError },
    '@/utils/account/private-storage': { privateStorageKey },
    '@/utils/account/auth-errors': { authSessionFromResponse, authSessionFromStorage },
    '../../stores/drafts/draft-handoff': {
      clearTripDraft: () => {
        discarded++
      }
    },
    '../../utils/auth/native-credentials': {
      nativeCredentials: native ? createCredentialStore({
        read: secureRead || (async () => secure.get('session') || null),
        write: async (value) => {
          if (failWrites) throw new Error('locked')
          secure.set('session', value)
        },
        remove: async () => {
          if (failRemoval.has('session')) throw new Error('locked')
          secure.delete('session')
        }
      }) : undefined
    },
    '../../stores/drafts/draft-upload-login': { clearDraftUploadLogin },
  }
  const exports: Record<string, any> = {}
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText,
    {
      exports,
      Error,
      require(name: string) {
        assert.ok(name in dependencies, name)
        return dependencies[name]
      },
      uni: {
        getStorageSync: (key: string) => storage.get(key),
        setStorageSync(key: string, value: unknown) {
          if (failWrites) throw new Error('storage full')
          storage.set(key, value)
        },
        removeStorageSync(key: string) {
          if (failRemoval.has(key)) throw new Error('storage denied')
          storage.delete(key)
        },
        getStorageInfoSync: () => ({ keys: [...storage.keys()] })
      }
    }
  )
  return {
    api: exports,
    storage,
    failRemoval,
    failWrites: (fail = true) => {
      failWrites = fail
    },
    discarded: () => discarded
  }
}

test('account changes take precedence over inactive login pages', () => {
  const { api } = harness()
  const scope = api.sessionScope.value
  api.assertSession(scope, () => true)
  assert.throws(() => api.assertSession(scope, () => false), { code: 'AUTH_CANCELLED' })
  assert.throws(() => api.assertSession(scope + 1, () => false), { code: 'SESSION_CHANGED' })
})

function appHarness(api: Record<string, any>, privacyReady = ref(true)) {
  const source = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8').match(
    /<script setup lang="ts">([\s\S]*?)<\/script>/
  )?.[1]
  assert.ok(source, 'App script exists')
  let launch!: () => void,
    show!: () => void,
    hide!: () => void,
    appearanceRefreshes = 0
  const resumes: Promise<void>[] = []
  const foreground = ref(false)
  let locationChecks = 0, locationSuspensions = 0
  const dependencies: Record<string, unknown> = {
    vue: { onUnmounted() {}, watch },
    '@dcloudio/uni-app': {
      onLaunch: (callback: () => void) => {
        launch = callback
      },
      onShow: (callback: () => void) => {
        show = callback
      },
      onHide: (callback: () => void) => {
        hide = callback
      }
    },
    '@/stores/auth': { useAuthStore: () => ({ hydrate: api.hydrateSession }) },
    '@/config/index': { config: { supabaseUrl: '', supabaseKey: '' } },
    '@mobile-core/business-appearance': {
      useBusinessAppearance(currentSession: () => unknown) {
        assert.equal(currentSession(), privacyReady.value ? api.session?.value ?? null : null)
      }
    },
    '@/api/account/session': {
      session: api.session ?? ref(null),
      sessionScope: api.sessionScope ?? ref(0),
      watchExternalSessions() {},
      resumeSession() {
        const resumed = api.resumeSession()
        resumes.push(resumed)
        return resumed
      }
    },
    '@/stores/entry/app-activity': { appForeground: foreground, setAppForeground(value: boolean) { foreground.value = value } },
    '@/stores/entry/entry-privacy': { entryPrivacyReady: privacyReady, startEntryPrivacy() {}, disposeEntryPrivacy() {} },
    '@mobile-core/system-insets': { refreshSystemInsets() {} },
    '@/stores/entry/entry-location': {
      checkEntryLocation() { locationChecks++ },
      disposeEntryLocation() {},
      suspendEntryLocation() { locationSuspensions++ },
      startEntryLocation() {},
      entryLocationReady: ref(true)
    },
    '@mobile-core/app-foreground': { createAppForeground },
    '@mobile-core/native-icon-font': { useNativeIconFont() {} },
    '@/stores/appearance': {
      watchSystemAppearance() {},
      useAppearanceStore: () => ({
        refreshSystem: () => {
          appearanceRefreshes++
        }
      })
    },
    '@mobile-core/app-back': { useAppBack() {} }
  }
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText,
    {
      exports: {},
      require(name: string) {
        assert.ok(name in dependencies, name)
        return dependencies[name]
      }
    }
  )
  return {
    launch: () => launch(),
    show: () => show(),
    hide: () => hide(),
    resumes,
    locationChecks: () => locationChecks,
    locationSuspensions: () => locationSuspensions,
    appearanceRefreshes: () => appearanceRefreshes
  }
}
test('switching accounts invalidates the previous location synchronously', () => {
  const { api } = harness()
  const app = appHarness(api)
  api.sessionScope.value++
  assert.equal(app.locationSuspensions(), 1)
})

test('native startup waits for consent before session restoration, refresh or location', async () => {
  const approved = ref(false), calls: string[] = []
  const app = appHarness({ hydrateSession: async () => { calls.push('hydrate') }, resumeSession: async () => { calls.push('resume') } }, approved)
  app.launch(); app.show()
  assert.deepEqual(calls, []); assert.equal(app.locationChecks(), 0)
  approved.value = true
  await Promise.all(app.resumes)
  assert.deepEqual(calls, ['hydrate', 'resume']); assert.equal(app.locationChecks(), 1)
  approved.value = false
  app.hide(); app.show()
  assert.equal(app.locationSuspensions(), 1); assert.equal(app.locationChecks(), 1)
  assert.deepEqual(calls, ['hydrate', 'resume'])
})

test('consent granted in the background defers session refresh and location until foreground', async () => {
  const approved = ref(false), calls: string[] = []
  const app = appHarness({ hydrateSession: async () => { calls.push('hydrate') }, resumeSession: async () => { calls.push('resume') } }, approved)
  app.launch(); app.show(); app.hide(); approved.value = true
  assert.deepEqual(calls, ['hydrate']); assert.equal(app.locationChecks(), 0)
  app.show(); await Promise.all(app.resumes)
  assert.deepEqual(calls, ['hydrate', 'resume']); assert.equal(app.locationChecks(), 1)
})
test('a fresh guest with no stored session has no restoration error', async () => {
  const { api, storage } = harness()
  storage.set('dyj.auth.v1', '')
  await api.hydrateSession()
  assert.equal(api.session.value, null)
  assert.equal(api.sessionNotice.value, '')
})
