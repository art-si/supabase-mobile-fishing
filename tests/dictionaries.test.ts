import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import * as dictionary from '../src/_mobile-core/web-dictionary'
import * as presets from '../src/utils/content/fishing-presets'
import * as rules from '../src/utils/shared/rules'
import * as measures from '../src/utils/content/catch-measurements'
import * as categories from '../src/utils/reports/water-report'
import * as notifications from '../src/utils/account/notifications'
import * as discovery from '../supabase/functions/_shared/discovery-contract'

test('a malformed catalogue cannot block later updates or expand a closed privacy enum', async () => {
  const entry = (value: string) => ({ value, label: value, status: '1' })
  const response = [
    { code: 'fishingBait', editable: true, options: [null] },
    { code: 'audience', editable: true, options: [entry('unknown')] },
    { code: 'fishingMethod', editable: true, options: [entry('自定义钓法')] }
  ]
  const modules: Record<string, unknown> = {
    vue, '@mobile-core/web-dictionary': dictionary, '@/config/index': { backendReady: true },
    '@/utils/content/fishing-presets': presets, '@/utils/shared/rules': rules, '@/utils/content/catch-measurements': measures,
    '@/utils/reports/water-report': categories, '@/utils/account/notifications': notifications,
    '../../../supabase/functions/_shared/discovery-contract': discovery, '../http': { request: async () => response }
  }
  const source = readFileSync(new URL('../src/api/content/dictionaries.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
  } }).outputText
  const model = {} as typeof import('../src/api/content/dictionaries')
  runInNewContext(code, { exports: model, require: (name: string) => modules[name] })
  await model.refreshDictionaries()
  assert.deepEqual(model.audienceOptions.value, rules.audienceOptions)
  assert.deepEqual(model.fishingBaitOptions.value, presets.fishingBaitOptions)
  assert.equal(model.fishingMethodOptions.value[0]?.name, '自定义钓法')
  assert.equal(model.optionLabel('constructor', '其他'), '其他')
})
