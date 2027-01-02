import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { computed, effectScope, ref, watch } from 'vue'
import { platformSfc } from './platform-sfc'

const source = readFileSync('src/components/discussion/CommentsSheet/index.vue', 'utf8')
function composer(platform: 'H5' | 'Android', value: string) {
  const text = platformSfc(source, platform === 'H5' ? { H5: true } : { APP: true, APP_ANDROID: true, VUE3_VAPOR: true })
  const logic = text.slice(text.indexOf('function fieldEditing('), text.indexOf('async function submit('))
  const textarea = {
    selectionStart: 0, selectionEnd: 0,
    setSelectionRange(start: number, end: number) {
      this.selectionStart = start
      this.selectionEnd = end
    }
  }
  const state = {
    textarea, draft: { value }, editing: { value: true }, focus: { value: true }, caret: { value: undefined },
    busy: { value: false }, actionError: { value: '' }, emojiOpen: { value: false }, notice: { value: '' },
    selection: { start: 0, end: 0 }, keyboardHeight: { value: 284 }, emojiLimitMessage: 'limit',
    uni: { hideKeyboard() {} }, nextTick: async () => {}, commentInput: () => textarea,
    fieldEditing: (_focused: boolean, _cursor?: number) => {}, showEmoji: () => {}, insertEmoji: async (_emoji: string) => {}
  }
  runInNewContext(ts.transpileModule(logic, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, state)
  return state
}

test('H5 replaces the selected text once and keeps inserting at the next caret', async () => {
  const editor = composer('H5', '水面白色平静')
  editor.textarea.setSelectionRange(2, 4)
  editor.showEmoji()
  editor.fieldEditing(false, 4)
  await editor.insertEmoji('🌊')
  await editor.insertEmoji('🎣')
  assert.equal(editor.draft.value, '水面🌊🎣平静')
  assert.equal(editor.textarea.selectionStart, 6)
  assert.equal(editor.textarea.selectionEnd, 6)
  assert.equal(editor.keyboardHeight.value, 0)
  assert.equal(editor.emojiOpen.value, true)
})

test('Android accepts a native blur cursor even when it arrives after opening the tray', async () => {
  const editor = composer('Android', '水面平静')
  editor.showEmoji()
  editor.fieldEditing(false, 2)
  await editor.insertEmoji('🌊')
  await editor.insertEmoji('🎣')
  assert.equal(editor.draft.value, '水面🌊🎣平静')
  assert.equal(editor.caret.value, 6)
  editor.fieldEditing(true)
  assert.equal(editor.emojiOpen.value, false)
  await editor.insertEmoji('🐟')
  assert.equal(editor.draft.value, '水面🌊🎣平静')
})

for (const platform of ['Android', 'H5'] as const) {
  test(platform + ' prevents truncated emoji and edits during submission', async () => {
    const editor = composer(platform, '鱼'.repeat(498))
    editor.textarea.setSelectionRange(498, 498)
    editor.showEmoji()
    await editor.insertEmoji('🐟')
    assert.equal(editor.draft.value.length, 500)
    await editor.insertEmoji('🐟')
    assert.equal(editor.actionError.value, 'limit')
    assert.equal(editor.draft.value, '鱼'.repeat(498) + '🐟')
    editor.draft.value = ''
    editor.busy.value = true
    await editor.insertEmoji('🌊')
    assert.equal(editor.draft.value, '')
  })
}

test('H5 hides the body portal on another page without dismissing the discussion', () => {
  const page = platformSfc(source, { H5: true })
  const hidden: (() => void)[] = [], shown: (() => void)[] = []
  const open = ref(true), focus = ref(true), keyboardHeight = ref(260), uploader = ref({ choosing: false })
  const document = { visibilityState: 'visible' }
  const context = {
    computed, ref, open, document, focus, keyboardHeight, uploader,
    loading: ref(true), busy: ref(false),
    onHide: (fn: () => void) => hidden.push(fn), onShow: (fn: () => void) => shown.push(fn),
  }
  const setup = page.slice(page.indexOf('const offPage ='), page.indexOf('onUnload(() =>')) +
    page.slice(page.indexOf('onShow(() =>'), page.indexOf('watch(() => auth.userId')) + '\npresented'
  const presented = runInNewContext(ts.transpileModule(setup, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context)
  assert.equal(presented.value, true)
  uploader.value.choosing = true
  hidden[0]()
  assert.equal(presented.value, true)
  uploader.value.choosing = false
  document.visibilityState = 'hidden'
  hidden[0]()
  assert.equal(focus.value, true)
  document.visibilityState = 'visible'
  hidden[0]()
  assert.equal(focus.value, false)
  assert.equal(keyboardHeight.value, 0)
  assert.equal(presented.value, false)
  presented.value = false
  assert.equal(open.value, true)
  shown[0]()
  assert.equal(presented.value, true)
  presented.value = false
  hidden[0]()
  shown[0]()
  assert.equal(presented.value, false)
})

test('Android waits for the native editor frame and cancels stale focus requests', async t => {
  const page = platformSfc(source, { APP: true, APP_ANDROID: true, VUE3_VAPOR: true })
  const code = page.slice(page.indexOf('const focusFrame ='), page.indexOf('function selectReply('))
  const scope = effectScope()
  t.after(() => scope.stop())
  let frame: (() => void) | undefined
  let hide!: () => void
  const open = ref(true), editing = ref(false), focus = ref(false), emojiOpen = ref(false)
  const state = {
    open, editing, focus, emojiOpen, presented: open, busy: ref(false), uploader: ref(), enabled: ref(true),
    nextTick: async () => {}, watch, onHide: (callback: () => void) => { hide = callback },
    onScopeDispose() {}, focusComposer: async () => {},
    createFrameScheduler: (callback: () => void) => ({
      schedule() { frame = callback }, cancel() { frame = undefined }
    })
  }
  scope.run(() => runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, state))
  await state.focusComposer()
  assert.equal(focus.value, false)
  frame?.()
  assert.equal(focus.value, true)
  for (const interrupt of [() => { emojiOpen.value = true }, () => { editing.value = false }, hide, () => { open.value = false }]) {
    await state.focusComposer()
    assert.equal(typeof frame, 'function')
    interrupt()
    assert.equal(frame, undefined)
    assert.equal(focus.value, false)
  }
})
