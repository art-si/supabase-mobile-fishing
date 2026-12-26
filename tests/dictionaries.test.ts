import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import * as dictionary from '../src/_mobile-core/web-dictionary'
import * as presets from '../src/domain/fishing-presets'
import * as rules from '../src/domain/rules'
import * as measures from '../src/domain/catch-measurements'
import * as categories from '../src/domain/water-report'
import * as notifications from '../src/domain/notifications'
import * as discovery from '../supabase/functions/_shared/discovery-contract'

test('a malformed catalogue cannot block later updates or expand a closed privacy enum', async () => {
  const entry = (value: string) => ({ value, label: value, status: '1' })
  const response = [
    { code: 'fishingBait', editable: true, options: [null] },
    { code: 'audience', editable: true, options: [entry('unknown')] },
    { code: 'fishingMethod', editable: true, options: [entry('自定义钓法')] }
  ]
  const modules: Record<string, unknown> = {
    vue, '@mobile-core/web-dictionary': dictionary, '@/config': { backendReady: true },
    '@/domain/fishing-presets': presets, '@/domain/rules': rules, '@/domain/catch-measurements': measures,
    '@/domain/water-report': categories, '@/domain/notifications': notifications,
    '../../supabase/functions/_shared/discovery-contract': discovery, './http': { request: async () => response }
  }
  const source = readFileSync(new URL('../src/services/dictionaries.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
  } }).outputText
  const model = {} as typeof import('../src/services/dictionaries')
  runInNewContext(code, { exports: model, require: (name: string) => modules[name] })
  await model.refreshDictionaries()
  assert.deepEqual(model.audienceOptions.value, rules.audienceOptions)
  assert.deepEqual(model.fishingBaitOptions.value, presets.fishingBaitOptions)
  assert.equal(model.fishingMethodOptions.value[0]?.name, '自定义钓法')
  assert.equal(model.optionLabel('constructor', '其他'), '其他')
})
