import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { computed, effectScope, nextTick, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { platformSfc } from './platform-sfc'

const source = readFileSync(new URL('../src/components/posts/FeedView/index.vue', import.meta.url), 'utf8')
const android = platformSfc(source, { APP: true, APP_ANDROID: true, VUE3_VAPOR: true })
const setup = parse(android).descriptor.scriptSetup!.content
const script = ts.transpileModule(setup, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

test('deep link prepares the feed without restoring a city or fetching posts on a session change', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({ prepared: true, panelVisible: false })
  const auth = reactive({ context: 1, userId: '', signedIn: false })
  const calls: string[] = []
  let reload!: () => Promise<unknown>
  let refresh!: () => Promise<void>
  const modules: Record<string, unknown> = {
    vue: { computed, reactive, ref, watch, onScopeDispose },
    '@dcloudio/uni-app': { onHide() {}, onShow() {} },
    '@/stores/auth': { useAuthStore: () => auth },
    '@/utils/map/regions/cities': { cityOption: (name: string) => ({ name }) },
    '@/utils/events/content-deletion': { onContentDeleted() {} },
    '@/composables/useLoginAction': { useLoginAction() {} },
    '@/composables/requests/useResource': {
      useResource(loader: typeof reload, initial: unknown) {
        reload = loader
        return { data: shallowRef(initial), loading: ref(false), load: loader, invalidate() {} }
      }
    },
    '@/composables/requests/useMutation': { useMutation: () => ({ error: ref('') }) },
    '@/api/content/repository': {
      read: async (name: string, { city }: { city: string }) => {
        calls.push(name + ':' + city)
        return { items: [], next: null }
      }
    }
  }
  scope.run(() => runInNewContext(script, {
    exports: {}, require: (id: string) => modules[id], defineOptions() {}, defineEmits() {},
    defineProps: () => props, withDefaults: (value: unknown) => value,
    defineExpose(api: { refresh: typeof refresh }) { refresh = api.refresh },
    uni: { getStorageSync() { calls.push('city'); return '武汉市' } }
  }))
  auth.context++
  auth.userId = 'new-user'
  await reload()
  await refresh()
  await nextTick()
  assert.deepEqual(calls, [])
  props.panelVisible = true
  await nextTick()
  assert.deepEqual(calls, ['city', 'feed:武汉市'])
  props.panelVisible = false
  await nextTick()
  props.panelVisible = true
  await nextTick()
  assert.deepEqual(calls, ['city', 'feed:武汉市'])
})
