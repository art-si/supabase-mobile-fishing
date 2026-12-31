import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { reactive, ref, watch } from 'vue'

const page = parse(readFileSync(new URL('../src/pages/settings/index.vue', import.meta.url), 'utf8')).descriptor

function settings() {
  const events: Record<string, () => void> = {}
  const auth = reactive({ context: 1, signedIn: true })
  const requests: ((allowed?: boolean) => void)[] = []
  let visits = 0
  const script = page.scriptSetup!.content
  const source = script.slice(script.indexOf('const emailContactOpen'), script.indexOf('let confirmedLogoutScope'))
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText
  const state = runInNewContext(code + '\n;({ reviewRow, openReview })', {
    exports: {}, ref, watch, auth,
    deletion: ref(false), logoutOpen: ref(false), error: ref(''), confirmText: ref(''), deletionKeyboardHeight: ref(0),
    onShow: (cb: () => void) => { events.show = cb },
    onHide: (cb: () => void) => { events.hide = cb },
    onUnload: (cb: () => void) => { events.unload = cb },
    uni: { navigateTo: () => { visits++ } },
    moderation: () => new Promise((resolve, reject) => {
      requests.push(allowed => allowed === undefined ? reject(new Error('offline')) : resolve({ allowed }))
    })
  })
  return {
    auth, events, requests, row: () => state.reviewRow.value,
    tap: () => { state.openReview(); return visits },
    async reply(allowed?: boolean) {
      requests.shift()!(allowed)
      await new Promise<void>(resolve => setImmediate(resolve))
    }
  }
}

test('returning to settings preserves the review slot without retaining access', async () => {
  const s = settings()
  s.events.show()
  assert.equal(s.row(), 'hidden')
  await s.reply(true)
  assert.equal(s.tap(), 1)
  s.events.hide()
  s.events.show()
  assert.equal(s.row(), 'checking')
  assert.equal(s.tap(), 1)
  await s.reply(true)
  assert.equal(s.row(), 'allowed')
  s.events.hide()
  s.events.show()
  await s.reply(false)
  assert.equal(s.row(), 'hidden')
  assert.equal(s.tap(), 1)
  assert.match(page.template!.content, /:disabled="reviewRow !== 'allowed'"[^>]+@click="openReview"/)
})

test('a late response, an account change or a network error cannot reopen moderation', async () => {
  const s = settings()
  s.events.show()
  await s.reply(true)
  s.events.hide()
  s.events.show()
  s.auth.context++
  assert.equal(s.row(), 'hidden')
  await s.reply(true)
  assert.equal(s.tap(), 0)
  await s.reply()
  assert.equal(s.row(), 'hidden')
  s.events.hide()
  s.auth.context++
  assert.equal(s.requests.length, 0)
  s.events.show()
  s.events.unload()
  await s.reply(true)
  assert.equal(s.tap(), 0)
  assert.equal(s.row(), 'hidden')
})
