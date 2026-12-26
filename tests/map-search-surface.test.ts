import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from '@vue/compiler-sfc'
import { resolveMobileProRoot } from '../scripts/mobile-pro.mjs'
import { platformSfc } from './platform-sfc'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const native = read('../src/pages/map/components/MiniWaterMap.vue')
const h5 = read('../src/pages/map/index.vue')
const component = readFileSync(resolve(resolveMobileProRoot(), 'packages/mobile-core/src/components/MobileSearch.vue'), 'utf8')
const harmony = { APP: true, APP_HARMONY: true, VUE3_VAPOR: true }
const weixin = { MP_WEIXIN: true, VUE3: true }
const android = { APP: true, APP_ANDROID: true, VUE3_VAPOR: true }

test('Harmony map search opts into a resolved theme surface, not an inherited variable alias', () => {
  const { descriptor } = parse(platformSfc(native, harmony))
  assert.match(descriptor.scriptSetup?.content ?? '', /searchSurfaceColor = computed\(\(\) => \{\s*return appearance\.palette\.paper/)
  assert.match(descriptor.template?.content ?? '', /<MobileSearch[^>]*:harmony-surface-color="searchSurfaceColor"/)
  assert.match(descriptor.template?.content ?? '', /<MobileSearch[\s\S]*?\bliquid\b[\s\S]*?\bfloating-suggestions\b/)
  assert.doesNotMatch(native, /--mobile-glass-panel-fill/)
  for (const platform of [weixin, android]) {
    const sfc = platformSfc(native, platform)
    assert.match(sfc, /searchSurfaceColor = computed\(\(\) => \{\s*return undefined/)
    assert.doesNotMatch(sfc, /appearance\.palette\.paper/)
  }
})

test('only the native Harmony role=search surface receives the optional background', () => {
  const { descriptor } = parse(platformSfc(component, harmony))
  assert.match(descriptor.scriptSetup?.content ?? '', /harmonySurfaceColor\?: string/)
  assert.match(descriptor.scriptSetup?.content ?? '', /const surface =\s*props\.harmonySurfaceColor \? \{ \.\.\.control, backgroundColor: props\.harmonySurfaceColor \} :\s*control/)
  const script = descriptor.scriptSetup?.content ?? ''
  // A map with its own paper must never enter the transparent canvas path.
  assert.match(script, /const insetSearch = computed\(\(\) => \{\s*if \([^)]*props\.floatingSuggestions \|\|\s*props\.harmonySurfaceColor \|\|[^)]*\) return/)
  assert.match(script, /const controlSurface = computed\(\(\) => joinedResults\.value\s*\? \{ \.\.\.nativeLayout\.value\?\.surface,[^}]*\}\s*:\s*insetPainted\.value \? \{ \.\.\.nativeLayout\.value\?\.surface, backgroundColor: "transparent", boxShadow: "none" \}\s*:\s*nativeLayout\.value\?\.surface\)/)
  assert.match(descriptor.template?.content ?? '', /:style="controlSurface"[^>]*role="search"/)
  assert.match(descriptor.template?.content ?? '', /<MobileGlassRim[^>]*\bsearch\b/)
  for (const platform of [weixin, android, { H5: true, VUE3_VAPOR: true }]) {
    assert.doesNotMatch(platformSfc(component, platform), /backgroundColor: props\.harmonySurfaceColor/)
  }
})

test('Harmony map search describes the same two modes as H5', () => {
  const content = platformSfc(native, harmony)
  const h5Content = platformSfc(h5, { H5: true, VUE3_VAPOR: true })
  const modes = h5Content.match(/:placeholder="placePick \? '([^']+)' : '([^']+)'"/)
  assert.ok(modes)
  assert.ok(content.includes("props.pick && !props.waterPick ? '" + modes[1] + "' : '" + modes[2] + "'"))
  assert.match(content, /:placeholder="searchPlaceholder"/)
})

