import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'

const app = new URL('../../', import.meta.url)
const req = createRequire(new URL('package.json', app))
const { ref, computed, watch, effectScope } = req('vue')
const { transpileModule, ModuleKind, ScriptTarget } = req('typescript')
const source = path => readFileSync(new URL(path, app), 'utf8')
const helper = source('src/composables/review/useReviewReasonSession.ts')

function use(platform) {
  const relevant = helper.replace(/^[ \t]*\/\/ #ifdef H5\r?\n([\s\S]*?)^[ \t]*\/\/ #endif\r?$/gm, (_, lines) => platform === 'H5' ? lines : '')
  const compiled = transpileModule(relevant.replace(/^import .+\r?$/gm, '').replace(/^export /gm, ''), {
    compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ESNext },
  }).outputText
  const setup = new Function('ref', 'computed', 'watch', compiled + '\nreturn useReviewReasonSession')(ref, computed, watch)
  const scope = effectScope(), open = ref(false), reason = ref('')
  return { scope, open, reason, ...scope.run(() => setup(open, reason)) }
}

test('H5 cancel immediately resets; stale input cannot affect a reopened identical operation', t => {
  const x = use('H5'); t.after(() => x.scope.stop())
  x.beginReason(); x.open.value = true
  const [old] = x.reasonSessions.value
  x.updateReason(old, '取消原因')
  assert.equal(x.reason.value, '取消原因')
  // Old blur is allowed to emit; when hidden it cannot change external state.
  x.open.value = false
  assert.equal(x.reason.value, '')
  x.updateReason(old, '关闭后的旧 blur')
  assert.equal(x.reason.value, '')
  x.beginReason(); x.open.value = true
  const [fresh] = x.reasonSessions.value
  assert.notEqual(fresh, old)
  x.updateReason(old, '新面板后的旧 input')
  assert.equal(x.reason.value, '')
  x.updateReason(fresh, '新输入')
  assert.equal(x.reason.value, '新输入')
})

test('changing reviewer action preserves its own preset; a failed save with the same open session keeps draft text', t => {
  const x = use('H5'); t.after(() => x.scope.stop())
  x.beginReason(); x.open.value = true
  const [old] = x.reasonSessions.value
  x.updateReason(old, '旧退回理由')
  x.open.value = false
  x.beginReason('审核通过'); x.open.value = true
  const [fresh] = x.reasonSessions.value
  x.updateReason(old, '迟到的旧退回理由')
  assert.equal(x.reason.value, '审核通过')
  x.updateReason(fresh, '审核通过，补充说明')
  // An error or retry does not close/prepare an editor or start a new reason session.
  assert.equal(x.reasonSessions.value[0], fresh)
  assert.equal(x.reason.value, '审核通过，补充说明')
})

test('non-H5 keeps the existing textarea instance and next-open reset', t => {
  const x = use('APP'); t.after(() => x.scope.stop())
  x.beginReason(); x.open.value = true
  const [field] = x.reasonSessions.value
  x.updateReason(field, '原生说明')
  x.open.value = false
  assert.equal(x.reason.value, '原生说明')
  x.beginReason(); x.open.value = true
  assert.deepEqual(x.reasonSessions.value, [field])
  assert.equal(x.reason.value, '')
})

test('only two actual reviewer form controls capture the keyed session; reporter drafts are unaffected', () => {
  for (const page of ['src/pages/content-report/Detail.vue', 'src/pages/moderation/Detail.vue']) {
    const text = source(page)
    assert.ok(text.includes('useReviewReasonSession(sheet, reason)'))
    assert.ok(/v-for="session in reasonSessions"\s+:key="session"\s+:model-value="reason"\s+@update:model-value="updateReason\(session, \$event\)"/.test(text))
    assert.ok(text.includes("saveError.value = errorText(e)"))
  }
  const reporter = source('src/components/content/ContentReportAction/index.vue')
  assert.ok(!reporter.includes('useReviewReasonSession'))
  assert.ok(reporter.includes('v-model="reason"'))
})
