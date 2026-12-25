import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from '@vue/compiler-sfc'
import { ref } from 'vue'
import { useReportExplanation } from '../src/composables/useReportExplanation'
import { platformSfc } from './platform-sfc'

const read = (file: string) => readFileSync('src/' + file, 'utf8')
const manifest = JSON.parse(read('pages.json'))
type Page = { path: string }
const routes: string[] = [
  ...manifest.pages.map((page: Page) => page.path),
  ...manifest.subPackages.flatMap((pkg: { root: string, pages: Page[] }) =>
    pkg.pages.map(page => pkg.root + '/' + page.path))
]
const files = ['components', 'pages'].flatMap(folder =>
  readdirSync('src/' + folder, { recursive: true })
    .filter(file => file.endsWith('.vue')).map(file => folder + '/' + file.replaceAll('\\', '/')))
const targets = {
  H5: { H5: true },
  WeChat: { MP_WEIXIN: true },
  Harmony: { APP: true, APP_HARMONY: true, VUE3_VAPOR: true },
  Android: { APP: true, APP_ANDROID: true, VUE3_VAPOR: true }
}
for (const [target, platform] of Object.entries(targets)) {
  test(target + ' page and component templates remain balanced after preprocessing', () => {
    const pending = new Set(routes.map(route => route + '.vue'))
    for (const filename of files) {
      const source = platformSfc(read(filename), platform)
      const { descriptor, errors } = parse(source, { filename })
      assert.deepEqual(errors, [], filename)
      const template = descriptor.template?.content || ''
      if (pending.delete(filename)) {
        assert.ok(template.trim(), filename)
        assert.match(source, /<FishingShell\b|uni\.(?:redirectTo|reLaunch)\(/, filename)
      }
      if ('APP' in platform) {
        assert.doesNotMatch(template, /<template\b(?=[^>]*v-if)[^>]*#(?:footer|toolbar)\b/, filename)
      }
    }
    assert.deepEqual([...pending], [])
  })
}

test('WeChat renders the four tabs with the two branded layers inside the tab loop', () => {
  const nav = platformSfc(read('components/FishingPrimaryNav.vue'), targets.WeChat)
  assert.doesNotMatch(nav, /#icon\b/)
  assert.match(nav, /iconLayers: \[.*-tail\.png.*-body\.png/)
  assert.deepEqual([...nav.matchAll(/key: '([^']+)', label:/g)].map(match => match[1]),
    ['feed', 'spots', 'reports', 'mine'])
})

test('fishing uses the same bottom dock and caps all three square icons in every renderer', () => {
  for (const target of Object.values(targets)) {
    const nav = platformSfc(read('components/FishingPrimaryNav.vue'), target)
    assert.match(nav, /<MobileBottomNav\b/)
    assert.match(nav, /const iconSize = 20\b/)
    assert.deepEqual([...nav.matchAll(/icon: '([^']+)', iconSize }/g)].map(match => match[1]),
      ['location', 'shield', 'user'])
  }
})

test('common disclosures, status filters and comment tabs stay on Pro controls', () => {
  for (const file of ['pages/post/compose.vue', 'components/PostLocationPicker.vue',
    'components/ZoneFeedback.vue', 'pages/map/marks.vue', 'pages/water-report/ReportChannelDisclosure.vue']) {
    assert.match(read(file), /<MobileGlassDisclosure\b/, file)
  }
  for (const file of ['pages/login/index.vue', 'pages/map/marks.vue', 'components/CommentsSheet.vue']) {
    for (const target of Object.values(targets)) {
      assert.match(platformSfc(read(file), target), /<MobileSegmented\b/, file)
    }
  }
})

test('a dismissed explanation cannot focus a reopened sheet or leave a keyboard inset', async () => {
  const open = ref(true)
  const { keyboardHeight, focus, focusExplanation, reportKeyboard } = useReportExplanation(open)
  reportKeyboard(341)
  assert.equal(keyboardHeight.value, 341)
  const pending = focusExplanation()
  open.value = false
  reportKeyboard(225)
  assert.equal(keyboardHeight.value, 0)
  open.value = true
  await pending
  assert.equal(focus.value, false)
  await focusExplanation()
  assert.equal(focus.value, true)
  open.value = false
  assert.equal(focus.value, false)
})

test('each report sheet owns its field offset and scroll target', () => {
  for (const file of ['components/ContentReportAction.vue', 'pages/moderation/detail.vue',
    'pages/content-report/detail.vue', 'pages/water-report/WaterCasePanel.vue']) {
    const source = read(file)
    assert.match(source, /:keyboard-height="keyboardHeight"/, file)
    assert.match(source, /:body-scroll-target="keyboardHeight > 0/, file)
    assert.match(source, /:adjust-position="false"/, file)
    assert.match(source, /@keyboard="reportKeyboard"/, file)
  }
})
