import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import type { Media } from '../src/utils/shared/models'

const component = readFileSync(new URL('../src/components/discussion/DiscussionAvatar/index.vue', import.meta.url), 'utf8')
const source = component.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)![1]
const code = ts.transpileModule(source + '\nexport { avatarUrl }', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

test('discussion avatars renew expired image links on presentation without changing the post', async () => {
  assert.match(component, /:src="avatarUrl"/)
  for (const state of ['valid', 'expired', 'replaced', 'denied', 'removed']) {
    const original: Media = { id: 'one', path: 'one', width: 32, height: 32, url: 'original',
      urlExpiresAt: Date.now() + (state === 'valid' ? 30000 : -10) }
    const props = vue.reactive({ person: { avatar: original as Media | null } })
    let finish: (() => void) | undefined
    const modules: Record<string, unknown> = {
      vue, '@/stores/appearance': { useAppearanceStore: () => ({}) },
      '@/api/content/media': {
        async resolvePhotos([{ media }]: { media: Media[] }[]) {
          await new Promise<void>(resolve => { finish = resolve })
          if (state === 'denied') throw new Error('session changed')
          media[0].url = 'renewed'
        }
      }
    }
    const result = {} as { avatarUrl: vue.Ref<string | undefined> }
    const scope = vue.effectScope()
    try {
      scope.run(() => runInNewContext(code, { exports: result, require: (id: string) => modules[id],
        defineOptions() {}, withDefaults: () => props, defineProps: () => props }))
      assert.equal(Boolean(finish), state !== 'valid')
      if (state === 'removed') props.person.avatar = null
      if (state === 'replaced') props.person.avatar = { ...original, id: 'two', path: 'two', url: 'new', urlExpiresAt: undefined }
      await vue.nextTick()
      finish?.()
      await new Promise(resolve => setImmediate(resolve))
      assert.equal(result.avatarUrl.value, state === 'valid' ? 'original' : state === 'expired' ? 'renewed'
        : state === 'replaced' ? 'new' : undefined)
      assert.equal(original.url, 'original')
    } finally { scope.stop() }
  }
})
