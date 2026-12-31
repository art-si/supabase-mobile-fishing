import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import type { Media } from '../src/utils/shared/models'

const component = readFileSync(new URL('../src/components/media/FishingPhotos/index.vue', import.meta.url), 'utf8')
const setup = component.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)![1]
const compiled = ts.transpileModule(setup + '\nexport { refreshVideoSrc }', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

test('video retry signs only the selected asset and discards a late signature after navigation or an account change', async () => {
  assert.match(component, /:refresh-video-src="refreshVideoSrc"/)
  for (const change of ['none', 'account', 'removed', 'replaced']) {
    const account = vue.reactive({ context: 1 })
    const original: Media = { id: 'a', path: 'owner/a.mp4', kind: 'video', width: 32, height: 24, url: 'expired' }
    const props = { media: [original, { ...original, id: 'b', kind: 'image' }] }
    let resolveRequest!: () => void
    let signatures = 0
    const modules: Record<string, unknown> = {
      vue,
      '@/stores/auth': { useAuthStore: () => account },
      '@mobile-core/video-poster': { clearVideoPosterScope() {} },
      '@/api/content/media': {
        async resolvePhotos([{ media }]: { media: Media[] }[]) {
          signatures++
          assert.equal(media.length, 1)
          assert.equal(media[0].path, original.path)
          assert.notEqual(media[0], original)
          await new Promise<void>(resolve => { resolveRequest = resolve })
          media[0].url = 'renewed'
        }
      }
    }
    const api = {} as { refreshVideoSrc(id: string): Promise<string | undefined> }
    const scope = vue.effectScope()
    try {
      scope.run(() => runInNewContext(compiled, {
        exports: api, require: (name: string) => modules[name],
        defineOptions() {}, defineEmits() {}, defineProps: () => props
      }))
      assert.equal(await api.refreshVideoSrc('b'), undefined)
      assert.equal(await api.refreshVideoSrc('missing'), undefined)
      const result = api.refreshVideoSrc('a')
      if (change === 'account') account.context++
      if (change === 'removed') props.media = []
      if (change === 'replaced') props.media = [{ ...original, path: 'other/clip.mp4' }]
      resolveRequest()
      assert.equal(await result, change === 'none' ? 'renewed' : undefined)
      assert.equal(signatures, 1)
      assert.equal(original.url, 'expired')
    } finally {
      scope.stop()
    }
  }
})
