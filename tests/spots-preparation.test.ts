import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { computed, effectScope, nextTick, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { platformSfc } from './platform-sfc'

const source = readFileSync(new URL('../src/components/spots/SpotsView/index.vue', import.meta.url), 'utf8')
const android = platformSfc(source, { APP: true, APP_ANDROID: true, VUE3_VAPOR: true })
const setup = parse(android).descriptor.scriptSetup!.content
const script = ts.transpileModule(setup, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

for (const prepared of [true, undefined]) {
  test(prepared ? 'Spots defers location and queries until its first visit' : 'ordinary Spots starts on mount', async t => {
    const scope = effectScope()
    t.after(() => scope.stop())
    const props = reactive({ prepared, panelVisible: !prepared })
    const auth = reactive({ context: 1, signedIn: true })
    const entryPosition = ref({ longitude: 114, latitude: 30 })
    const calls: string[] = []
    let mounted!: () => void
    let refresh!: () => Promise<void>
    let reload!: () => Promise<unknown>
    const modules: Record<string, unknown> = {
      vue: { computed, ref, shallowRef, watch, onScopeDispose, onMounted(fn: typeof mounted) { mounted = fn } },
      '@dcloudio/uni-app': { onHide() {}, onShow() {} },
      '@/stores/auth': { useAuthStore: () => auth },
      '@/stores/entry/entry-location': { entryPosition, entryLocationStatus: ref('ready'), restoreNearbyLocation: () => calls.push('restore') },
      '@/utils/map/place-distance': { fishingDistanceOrigin: (point: typeof entryPosition.value) => [point.longitude, point.latitude] },
      '@/utils/map/regions/cities': { cityOption: (name: string) => ({ name }) },
      '@/utils/events/content-deletion': { onContentDeleted() {} },
      '@/composables/requests/useResource': {
        useResource(loader: typeof reload, initial: unknown) {
          reload = loader
          return {
            data: shallowRef(initial), loading: ref(false), error: ref(''),
            load() { calls.push('load'); return loader() }
          }
        }
      },
      '@/composables/requests/useMutation': { useMutation: () => ({ busy: ref(false), error: ref('') }) },
      '@/composables/content/useSpotCommunity': { useSpotCommunity: () => ({ summaries: ref({}), refresh: () => calls.push('community') }) },
      '@/api/content/repository': {
        read: async (name: string, { origin }: { origin: typeof entryPosition.value }) => calls.push(name + ':' + origin.longitude)
      },
      '@/api/content/discovery': {
        loadPublicSpotLeads: async (city: string) => { calls.push(city); return [] },
        classifyVisibleSpots: async () => { calls.push('classify'); return {} }
      }
    }
    scope.run(() => runInNewContext(script, {
      exports: {}, require: (id: string) => modules[id], defineOptions() {}, defineEmits() {},
      defineProps: () => props, withDefaults: (value: unknown) => value,
      defineExpose(api: { refresh: typeof refresh }) { refresh = api.refresh },
      uni: { getStorageSync() { calls.push('city'); return '武汉市' } }
    }))
    mounted()
    if (prepared) {
      auth.context++
      entryPosition.value.longitude++
      await reload() // The resource also invokes the loader on session changes.
      await refresh()
      await nextTick()
      assert.deepEqual(calls, [])
      props.panelVisible = true
    }
    await nextTick()
    assert.deepEqual(calls.sort(), ['city', 'classify', 'load', 'restore', 'spots:' + entryPosition.value.longitude, '武汉市'])
    calls.length = 0
    props.panelVisible = false
    await nextTick()
    props.panelVisible = true
    await nextTick()
    assert.deepEqual(calls, ['restore'])
  })
}
