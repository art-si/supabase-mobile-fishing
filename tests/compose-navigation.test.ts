import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const source = readFileSync('src/pages/post/Compose.vue', 'utf8')
const functions = source.slice(source.indexOf('function openSaved('), source.indexOf('function finishConfirmedPost(')) +
  source.slice(source.indexOf('async function confirmBack('), source.indexOf('</script>'))
const compiled = ts.transpileModule(functions, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText

function setup(previous: string, failBack = false) {
  const calls: string[] = []
  const page = {
    active: true, pageVisible: { value: true }, saved: { value: false }, showSaved: { value: false },
    available: { value: true }, busy: { value: false }, uploading: { value: false }, attachmentMessage: { value: '' },
    editor: { id: { value: 'test' }, editing: { value: true }, dirty: { value: false } },
    getCurrentPages: () => [{ route: previous }, { route: 'pages/post/Compose' }],
    savedDestination: undefined as (() => void) | undefined,
    uni: {
      navigateBack({ fail }: { fail: () => void }) { calls.push('back'); if (failBack) fail() },
      redirectTo({ url }: { url: string }) { calls.push(url) },
      reLaunch({ url }: { url: string }) { calls.push(url) }
    },
    askDraftChoice(kind: string) { calls.push(kind); return false },
    openSaved: (_target: string, _id: string) => {}, confirmBack: async () => false
  }
  runInNewContext(compiled, page)
  return { page, calls }
}

test('an unchanged edit leaves silently and a changed edit protects its draft', async () => {
  const { page, calls } = setup('pages/post/Detail')
  assert.equal(await page.confirmBack(), true)
  assert.deepEqual(calls, [])
  page.editor.dirty.value = true
  assert.equal(await page.confirmBack(), false)
  page.editor.dirty.value = false
  page.attachmentMessage.value = 'pending'
  assert.equal(await page.confirmBack(), false)
  page.busy.value = true
  assert.equal(await page.confirmBack(), false)
  assert.deepEqual(calls, ['leave', 'leave'])
  page.saved.value = true
  assert.equal(await page.confirmBack(), true)
})

test('saving from a detail pops once, with replacement reserved for a failed pop or a different origin', () => {
  const detail = setup('pages/post/Detail')
  detail.page.saved.value = true
  detail.page.openSaved('post', 'test')
  assert.deepEqual(detail.calls, ['back'])
  assert.equal(detail.page.showSaved.value, false)
  const failed = setup('pages/post/Detail', true)
  failed.page.openSaved('post', 'test')
  assert.deepEqual(failed.calls, ['back', '/pages/post/Detail?id=test'])
  const library = setup('pages/mine/Library')
  library.page.openSaved('post', 'test')
  assert.deepEqual(library.calls, ['/pages/post/Detail?id=test'])
})

test('a hidden editor defers navigation until the saved receipt is activated', () => {
  const { page, calls } = setup('pages/home/index')
  page.saved.value = true
  page.pageVisible.value = false
  page.openSaved('trips', 'test')
  assert.equal(page.showSaved.value, true)
  assert.deepEqual(calls, [])
  page.pageVisible.value = true
  page.savedDestination?.()
  assert.deepEqual(calls, ['/pages/mine/Library?type=trips'])
})
