import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import { platformSfc } from './platform-sfc'

const source = readFileSync(new URL('../src/components/account/MineView/index.vue', import.meta.url), 'utf8')
const android = platformSfc(source, { APP: true, APP_ANDROID: true, VUE3_VAPOR: true })
const setup = parse(android).descriptor.scriptSetup!.content
const script = ts.transpileModule(setup + '\nexports.signedIn = signedIn', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

for (const prepared of [true, undefined]) {
  test(prepared ? 'Mine prepares the guest layout without reading an account' : 'ordinary Mine loads on mount', async t => {
    const scope = effectScope()
    t.after(() => scope.stop())
    const props = reactive({ prepared, panelVisible: !prepared })
    const calls: string[] = []
    let mounted = () => {}
    let reload!: () => Promise<unknown>
    // The getter must not subscribe the component's session watchers to
    // panelVisible. A previously visited page still tracks account changes.
    let visited = !prepared
    const auth = {
      get context() { assert.ok(visited); return 1 },
      get signedIn() { assert.ok(visited); return true },
      get userId() { assert.ok(visited); return 'current-account' }
    }
    const modules: Record<string, unknown> = {
      vue: { computed, ref, watch, inject: () => ref({}), onMounted: (fn: () => void) => { mounted = fn } },
      '@/stores/auth': { useAuthStore: () => auth },
      '@/stores/appearance': { useAppearanceStore: () => ({}) },
      '@/api/content/repository': { read: (name: string, { id }: { id: string }) => calls.push(name + ':' + id) },
      '@/api/account/account-security': { accountPasswordConfigured: async () => { calls.push('password'); return true } },
      '@/composables/requests/useResource': { useResource(load: typeof reload) { reload = load; return { load, data: ref(null) } } },
      '@mobile-core/system-insets': { systemInsetsKey: Symbol(), useSystemInsets: () => ref({}) },
      '@mobile-core/native-style-tokens': { nativeMenuRowStyle: () => ({}), nativeInsetRowStyle: () => ({}) },
      '@mobile-core/display-settings': { useDisplaySettings: () => ({ settings: { scale: 100 } }) }
    }
    const state: { signedIn?: { value: boolean } } = {}
    scope.run(() => runInNewContext(script, {
      exports: state, require: (id: string) => modules[id], defineOptions() {}, defineExpose() {},
      defineProps: () => props, withDefaults: (value: unknown) => value
    }))
    mounted()
    if (prepared) {
      assert.equal(state.signedIn!.value, false)
      await reload() // useResource also invokes its loader when the account changes.
      assert.deepEqual(calls, [])
      visited = true
      props.panelVisible = true
      await nextTick()
    }
    assert.equal(state.signedIn!.value, true)
    props.panelVisible = false
    await nextTick()
    props.panelVisible = true
    await nextTick()
    assert.deepEqual(calls.sort(), ['password', 'profile:current-account'])
  })
}
