import assert from 'node:assert/strict'
import test from 'node:test'
import { platformSfc } from './platform-sfc'
import { readFileSync } from 'node:fs'
import {
  FISHING_SKINS,
  fishingPalette,
  fishingThemeVars,
  validSkin
} from '../src/utils/account/appearance'

function luminance(hex: string) {
  const rgb = hex
    .match(/[a-f\d]{2}/gi)!
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!
}
function ratio(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((a, b) => b - a)
  return (values[0]! + 0.05) / (values[1]! + 0.05)
}
test('all three fishing skins have readable light and dark semantic pairs', () => {
  assert.equal(FISHING_SKINS.length, 3)
  for (const skin of FISHING_SKINS)
    for (const mode of ['light', 'dark'] as const) {
      const p = skin[mode]
      for (const [fg, bg] of [
        ['ink', 'mist'],
        ['ink', 'paper'],
        ['ink', 'inset'],
        ['reed', 'mist'],
        ['reed', 'paper'],
        ['reed', 'inset'],
        ['reed', 'floatSoft'],
        ['reed', 'lakeSoft'],
        ['ink', 'floatSoft'],
        ['ink', 'lakeSoft'],
        ['discussionName', 'mist'],
        ['discussionName', 'paper'],
        ['discussionName', 'inset'],
        ['lake', 'paper'],
        ['lake', 'lakeSoft'],
        ['onLake', 'lake'],
        ['danger', 'paper'],
        ['float', 'floatSoft']
      ] as const)
        assert.ok(
          ratio(p[fg], p[bg]) >= 4.5,
          `${skin.id}/${mode} ${fg}/${bg}: ${ratio(p[fg], p[bg]).toFixed(2)}`
        )
      assert.equal(fishingThemeVars(p).fishLake, p.lake)
      assert.equal(fishingThemeVars(p).fishDiscussionName, p.discussionName)
      assert.equal(fishingPalette(skin.id, mode === 'dark'), p)
    }
})
test('unknown or corrupt persisted skin safely falls back to lake', () => {
  for (const value of [null, {}, '', 'dark', '__proto__', 'lake; display:none'])
    assert.equal(validSkin(value), 'lake')
  assert.equal(validSkin('ocean'), 'ocean')
})

test('Vapor document pages reserve the web bottom inset once, only where the document owns scrolling', () => {
  const shell = readFileSync(new URL('../src/components/layout/FishingShell/index.vue', import.meta.url), 'utf8')
  const login = readFileSync(new URL('../src/pages/login/index.vue', import.meta.url), 'utf8')
  for (const target of ['APP_ANDROID', 'APP_HARMONY']) {
    const native = platformSfc(shell, { APP: true, VUE3_VAPOR: true, [target]: true })
    const rule = native.match(/if \(!props\.tabbed[^}]+style\.paddingBottom\s*=[^\n]+/)?.[0]
    assert.ok(rule, target)
    for (const flag of ['tabbed', 'edgeToBottom', 'scrollBodyId', 'ownsBottomInset']) {
      assert.ok(rule.includes('!props.' + flag), flag)
    }
    assert.match(rule, /--mobile-safe-bottom/)
    assert.match(rule, /Math\.max\(24, safeBottom\)/)
    assert.equal(native.match(/style\.paddingBottom\s*=/g)?.length, 1)
  }
  assert.doesNotMatch(platformSfc(shell, { H5: true }), /style\.paddingBottom\s*=/)
  assert.match(login, /<FishingShell\b[^>]*\bowns-bottom-inset\b/)
})

test('profile recovery offers the general login action', () => {
  const profile = readFileSync(new URL('../src/pages/mine/Profile.vue', import.meta.url), 'utf8')
  assert.match(profile, /@click="auth\.requireLogin\(\)">登录<\/MobileAction>/)
})

test('system chrome starts on the same lake canvas as the page', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const windows = JSON.parse(read('../src/pages.json')).globalStyle
  const theme = JSON.parse(read('../src/theme.json'))
  for (const scheme of ['light', 'dark']) {
    assert.equal(theme[scheme][windows.backgroundColor.slice(1)], fishingPalette('lake', scheme === 'dark').mist)
    assert.equal(theme[scheme][windows.navigationBarTextStyle.slice(1)], scheme === 'dark' ? 'white' : 'black')
    assert.equal(theme[scheme][windows.backgroundTextStyle.slice(1)], scheme === 'dark' ? 'light' : 'dark')
  }
  const vapor = JSON.parse(read('../mobile-x.json'))
  assert.equal(vapor.manifest['uni-app-x'].vapor, true)
  assert.equal(vapor.manifest.app.defaultAppTheme, 'auto')
  for (const target of ['app-android', 'app-harmony']) assert.ok(vapor.platforms.includes(target))
  const boot = read('../src/styles/h5-boot.css')
  for (const mode of ['light', 'dark']) assert.ok(boot.includes('--mist: ' + theme[mode].canvas))
  assert.equal(read('../index.html').match(/name="theme-color" content="([^"]+)"/)?.[1], theme.light.canvas)
})
