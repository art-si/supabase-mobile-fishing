import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { platformSfc } from './platform-sfc'

const home = readFileSync('src/pages/home/index.vue', 'utf8')
const activity = readFileSync('src/_mobile-core/page-activity.ts', 'utf8')
type Hook = () => void

test('returning from the web reports tab keeps later pages only for the same foreground session', async t => {
  const show: Hook[] = [], hide: Hook[] = []
  const auth = vue.reactive({ context: 1 })
  const foreground = vue.ref(true)
  const reads: string[] = []
  let target = '', fail: Hook, pull: Hook
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const noop = () => {}
  const modules: Record<string, unknown> = {
    vue: { ...vue, onMounted: noop },
    '@dcloudio/uni-app': {
      onShow: (f: Hook) => show.push(f), onHide: (f: Hook) => hide.push(f),
      onLoad: noop, onUnload: noop, onPageScroll: noop, onReachBottom: noop
    },
    '@mobile-core/native-motion': { tabNavigationFailed: () => noop, useTabPanels: noop },
    '@mobile-core/mobile-notice': { showMobileNotice: noop },
    '@/composables/lists/useListRefresh': { useListRefresh: (f: Hook) => { pull = f } },
    '@/stores/auth': { useAuthStore: () => auth },
    '@/stores/entry/app-activity': { appForeground: foreground },
    '@/stores/entry/entry-privacy': { entryPrivacyReady: vue.ref(true) },
    '@/utils/navigation/primary-navigation': {
      homeTabs: ['feed', 'spots', 'mine'],
      takeHomeTab: () => { const next = target; target = ''; return next }
    }
  }
  const run = (source: string) => {
    const script = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const exports: Record<string, unknown> = {}
    runInNewContext(script, {
      exports, getApp: () => ({}), window: { scrollY: 222, scrollTo: noop },
      uni: { navigateTo: (options: { fail: Hook }) => { fail = options.fail } },
      require: (id: string) => {
        if (id.endsWith('.vue')) return {}
        assert.ok(id in modules, id)
        return modules[id]
      }
    })
    return exports
  }
  modules['@mobile-core/page-activity'] = run(activity)
  modules['@mobile-core/use-native-entry-overlay'] = run(readFileSync('src/_mobile-core/use-native-entry-overlay.ts', 'utf8'))
  const source = parse(platformSfc(home, { H5: true })).descriptor.scriptSetup!.content
  const page = scope.run(() => run(source + '\nexport { openReports, feed, spots, mine }')) as {
    openReports: Hook
    feed: vue.Ref<unknown>
    spots: vue.Ref<unknown>
    mine: vue.Ref<unknown>
  }
  for (const tab of ['feed', 'spots', 'mine'] as const) {
    page[tab].value = { refresh: () => reads.push(tab), rememberCity: noop, restoreSettingsFocus: noop }
  }
  const resume = (tab: string) => { target = tab; show.forEach(f => f()) }
  const leave = () => hide.forEach(f => f())
  resume('spots')
  await vue.nextTick()
  assert.deepEqual(reads, ['spots'])
  page.openReports()
  leave()
  resume('spots')
  pull!()
  assert.deepEqual(reads, ['spots', 'spots'], 'only the explicit pull should reload the list')
  page.openReports()
  leave()
  resume('feed')
  assert.equal(reads.length, 2)
  leave()
  resume('feed')
  assert.equal(reads.length, 3, 'an ordinary page visit must refresh again')
  page.openReports()
  leave()
  auth.context++
  resume('spots')
  assert.equal(reads.length, 4)
  page.openReports()
  leave()
  foreground.value = false
  resume('spots')
  assert.equal(reads.length, 4)
  foreground.value = true
  assert.equal(reads.length, 5)
  page.openReports()
  fail!()
  leave()
  resume('spots')
  assert.equal(reads.length, 6, 'a failed report transition must not suppress a later refresh')
  page.openReports()
  leave()
  resume('mine')
  assert.equal(reads.at(-1), 'mine')
})

test('native report panels still use normal page activity', () => {
  for (const target of ['APP_HARMONY', 'APP_ANDROID']) {
    const source = platformSfc(home, { APP: true, VUE3_VAPOR: true, [target]: true })
    assert.doesNotMatch(source, /keepReportList|resumeHome/)
    assert.match(source, /usePageActivity\(appForeground, refresh,/)
  }
})
