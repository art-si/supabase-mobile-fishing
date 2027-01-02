import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from '@vue/compiler-sfc'
import { ref } from 'vue'
import { useReportExplanation } from '../src/composables/review/useReportExplanation'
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
test('Android keeps both content and fixed layers off the outgoing privacy page', () => {
  const home = platformSfc(read('pages/home/index.vue'), targets.Android)
  const shell = platformSfc(read('components/layout/FishingShell/index.vue'), targets.Android)
  assert.match(home, /const homeReady = useNativeEntryOverlay\(entryPrivacyReady,/)
  assert.match(home, /prepare: \(\) => homeReady\.value &&/)
  assert.match(home, /<FishingShell\s+[^>]*:entry-pending="!homeReady"/)
  assert.match(shell, /entryBlocked = computed\(\(\) => !!props\.entryPending \|\|/)
  assert.match(shell, /<FishingPrivacyGate v-if="entryBlocked"\s*\/>\s*<template v-if="!entryBlocked">/)
  assert.match(shell, /<slot v-if="!entryBlocked" name="overlay"/)
})

test('native reading pages use the same numbered body leading as the H5 legal document', () => {
  const web = platformSfc('<template><view /></template><style lang="scss">' + read('styles/fishing.scss') + '</style>', targets.H5)
  assert.match(web, /\.mobile-document__paragraph\s*\{\s*line-height: 1\.6;/)
  for (const platform of [targets.Android, targets.Harmony]) {
    const legal = platformSfc(read('pages/settings/Legal.vue'), platform)
    assert.match(legal, /'--mobile-document-numbered-leading': '1\.6'/)
    assert.match(legal, /'--mobile-document-heading-weight': '600'/)
  }
})

test('notification preferences open outside the native scrolling list on the first tap', () => {
  for (const platform of [targets.Android, targets.Harmony]) {
    const { descriptor, errors } = parse(platformSfc(read('pages/notifications/index.vue'), platform))
    assert.deepEqual(errors, [])
    assert.match(descriptor.template!.content, /<template #overlay>\s*<MobileBottomSheet v-model="settingsOpen" native-hosted\b/)
    assert.match(descriptor.styles[0].content, /\.notification-settings\s*\{ padding-left: 24px; padding-right: 24px;/)
  }
})

test('the settings page keeps its email editor in the stable overlay slot on first open', () => {
  for (const target of Object.values(targets)) {
    const settings = platformSfc(read('pages/settings/index.vue'), target)
    const form = platformSfc(read('components/reports/ReportEmailContactSheet/index.vue'), target)
    assert.match(settings, /<template #overlay>\s*<ReportEmailContactSheet v-model="emailContactOpen" native-hosted/)
    assert.match(form, /<MobileBottomSheet :native-hosted="nativeHosted" content-insets :fit-height="fitHeight"/)
    assert.match(form, /class="stack fishing-sheet-content" :style="fieldStyle"/)
  }
})

test('hidden prepared native panels keep search state without mounting a focusable editor', () => {
  for (const platform of [targets.Android, targets.Harmony]) {
    for (const name of ['posts/FeedView', 'spots/SpotsView']) {
      const panel = platformSfc(read('components/' + name + '/index.vue'), platform)
      assert.match(panel, /<MobileSearch\b[^>]*v-model="query"[^>]*:native-trigger="!props\.panelVisible"/)
    }
  }
})

test('grouped fishing forms use the same type scale and field insets on both native renderers', () => {
  for (const target of [targets.Android, targets.Harmony]) {
    const style = read('composables/useFishingFieldStyle.ts')
    const tokens = platformSfc(`<script setup lang="ts">\n${style}\n</script>`, target)
    assert.match(tokens, /compactTypeTokens\(scale, true\)/)
    assert.match(tokens, /'--mobile-field-label-size': sizes\['--mobile-type-name'\]/)
    assert.match(tokens, /'--mobile-auth-field-inner-gap': '8px'/)
    assert.match(tokens, /'--mobile-field-inset': '19px'/)
    for (const page of ['mine/Profile', 'post/Compose', 'spot/Create']) {
      assert.match(platformSfc(read('pages/' + page + '.vue'), target), / = useFishingFieldStyle\(\)/)
    }
  }
})

test('the library keeps the edit action in a stable slot when its owner record reloads', () => {
  for (const platform of Object.values(targets)) {
    const library = platformSfc(read('pages/mine/Library.vue'), platform)
    const slot = library.match(/<template #management>([\s\S]+?)<\/template>/)?.[1] ?? ''
    assert.match(slot, /v-if="type === 'posts' && post\.author\.id === auth\.userId"/)
    assert.match(slot, /@click="editPost\(post\)"/)
    assert.match(library, /editRoute\('post', post\.id\)/)
  }
})

test('Android uses the shell and content bottom insets only once after the autosave note', () => {
  const page = read('pages/post/Compose.vue')
  for (const target of [targets.H5, targets.Android]) {
    const { descriptor } = parse(platformSfc(page, target))
    assert.match(descriptor.template!.content, /compose-draft-note/)
    assert.doesNotMatch(descriptor.styles[0].content, /\.compose-draft-note\s*\{[^}]*margin-bottom/)
  }
  assert.match(platformSfc(page, targets.Harmony), /\.compose-draft-note\s*\{ margin-bottom: 32px;/)
})

test('profile validation retargets the nickname editor, without scrolling a visible Android label to the header', () => {
  for (const target of Object.values(targets)) {
    const profile = platformSfc(read('pages/mine/Profile.vue'), target)
    assert.match(profile, /await focusInvalid\('nickname'\)/)
    assert.match(profile, /field="nickname"[^>]*:focus="requestedFocus === 'nickname'"/)
    assert.equal(profile.includes("await revealField('nickname'"), target === targets.Harmony || target === targets.WeChat)
  }
})

test('native login groups own field spacing and keep link padding outside the checkbox', () => {
  for (const platform of [targets.Android, targets.Harmony]) {
    const shell = platformSfc(read('components/layout/FishingShell/index.vue'), platform)
    assert.match(shell, /'--mobile-header-back-color': lake/)
    const login = platformSfc(read('pages/login/index.vue'), platform)
    assert.match(login, /\.login-fields\s*\{[^}]*--mobile-auth-field-gap:\s*0px/)
    assert.match(login, /const inlineLinkStyle = \{[^}]*paddingLeft: '0px', paddingRight: '0px'/)
    assert.match(login, /const forgotLinkStyle = \{[^}]*\.\.\.inlineLinkStyle, minHeight: '44px'/)
    assert.match(login, /login-forgot"[^>]*:style="forgotLinkStyle"/)
    for (const link of ['login-terms-link', 'login-privacy-link']) {
      assert.match(login, new RegExp(link + '"[^>]*:style="inlineLinkStyle"'))
    }
  }
})

for (const [target, platform] of Object.entries(targets)) {
  test(target + ' shares the workbench control across sign-in, consent and password recovery', () => {
    for (const [file, count] of [['pages/login/index.vue', 2], ['pages/account/Password.vue', 1]] as const) {
      const source = platformSfc(read(file), platform)
      const choices = source.match(/<MobileCheckbox\b[^>]*>/g) ?? []
      assert.equal(choices.length, count)
      for (const choice of choices) {
        assert.match(choice, /\bworkbench\b/)
        assert.doesNotMatch(choice, /(?:indicator-size|checked-color|unchecked-color)=/)
      }
    }
  })

  test(target + ' keeps the disabled host fill correction specific to plain H5 actions', () => {
    const styles = platformSfc('<template><view /></template><style lang="scss">' + read('styles/fishing.scss') + '</style>', platform)
    const reset = /\.mobile-action\.text-action\[aria-disabled="true"\]:not\(\[data-material\]\),\s*\.mobile-action\.list-row\[aria-disabled="true"\]:not\(\.panel, \[data-material\]\)\s*\{\s*background-color: transparent;/
    const rail = /\.login-method-row:not\(\.mobile-segmented--enabled\)\s*\{\s*gap: 0;\s*--mobile-pill-radius: 999px;/
    assert.equal(reset.test(styles), target === 'H5')
    assert.equal(rail.test(styles), target === 'H5')
  })
  test(target + ' limits the discussion title color to visible notifications', () => {
    const { descriptor } = parse(platformSfc(read('pages/notifications/index.vue'), platform))
    const template = descriptor.template!.content
    assert.match(template, /<text [^>]*:style="inboxTitleStyle"[^>]*>{{ item\.title }}/)
    assert.match(template, /<text class="name inbox-title mobile-stack-item--tight">内容已不可见/)
  })
  test(target + ' preserves the prohibited spot veil and the float line', () => {
    const card = platformSfc(read('components/spots/SpotCard/index.vue'), platform)
    const scene = platformSfc(read('components/layout/FishingEmptyState/modules/FishScene.vue'), platform)
    assert.equal(scene.match(/class="fish-scene__line"/g)?.length, 1)
    if ('APP' in platform) {
      assert.match(card, /<MobileGlassCardLight\s*\/>\s*<view v-if="spot\.fishing_status === 'prohibited'" class="spot-card__veil"[^>]*\/>\s*<view class="stack spot-card__body"/)
      assert.match(card, /\.spot-card__veil\s*\{[^}]*opacity: 0\.038;[^}]*pointer-events: none;/)
      assert.match(scene, /class="fish-scene__float"\s*\/>\s*<view v-if="place" class="fish-scene__line"/)
      assert.match(scene, /\.fish-scene__line\s*\{[^}]*right: 15\.5px;[^}]*top: 7px;/)
    } else {
      assert.doesNotMatch(card, /spot-card__veil/)
      assert.match(card, /\.spot-card--prohibited::before\s*\{[^}]*opacity: 0\.038;/)
      assert.match(scene, /class="fish-scene__float"><view class="fish-scene__line"/)
    }
  })
  if ('APP' in platform) test(target + ' reading cards draw a single glass reflection', () => {
    for (const [file, selector] of [
      ['components/trips/TripCard/index.vue', 'trip-card'],
      ['components/posts/PostCard/index.vue', 'post-card'],
      ['components/spots/SpotCard/index.vue', 'spot-card'],
      ['pages/contact/index.vue', 'contact-code'],
      ['pages/mine/Profile.vue', 'profile-fields']
    ]) {
      const { descriptor } = parse(platformSfc(read(file), platform))
      assert.equal(descriptor.template?.content.match(/<MobileGlassCardLight\b/g)?.length, 1, file)
      const styles = descriptor.styles.map(s => s.content).join('\n')
      assert.match(styles, new RegExp('\\.' + selector + '\\s*\\{[^}]*background-image:\\s*none'), file)
    }
  })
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
  const nav = platformSfc(read('components/layout/FishingPrimaryNav/index.vue'), targets.WeChat)
  assert.doesNotMatch(nav, /#icon\b/)
  assert.match(nav, /iconLayers: \[.*-tail\.png.*-body\.png/)
  assert.deepEqual([...nav.matchAll(/key: '([^']+)', label:/g)].map(match => match[1]),
    ['feed', 'spots', 'reports', 'mine'])
})

test('fishing uses the same bottom dock and inherits the standard size for square icons in every renderer', () => {
  for (const target of Object.values(targets)) {
    const nav = platformSfc(read('components/layout/FishingPrimaryNav/index.vue'), target)
    assert.match(nav, /<MobileBottomNav\b/)
    assert.match(nav, /key: 'feed'.*iconSize: 28\b/)
    assert.equal(nav.match(/\biconSize\b/g)?.length, 1)
  }
})

test('common disclosures, status filters and comment tabs stay on Pro controls', () => {
  for (const file of ['pages/post/Compose.vue', 'components/posts/PostLocationPicker/index.vue',
    'components/location/ZoneInfo/modules/ZoneFeedback.vue', 'pages/map/Marks.vue', 'components/reports/WaterReportPanel/modules/channels/ReportChannelDisclosure.vue']) {
    assert.match(read(file), /<MobileGlassDisclosure\b/, file)
  }
  for (const file of ['pages/login/index.vue', 'pages/map/Marks.vue', 'components/discussion/CommentsSheet/index.vue']) {
    for (const target of Object.values(targets)) {
      assert.match(platformSfc(read(file), target), /<MobileSegmented\b/, file)
    }
  }
})

test('spot ranks keep one accessible medal and the water type badge on every platform', () => {
  for (const [name, platform] of Object.entries(targets)) {
    const card = platformSfc(read('components/spots/SpotCard/index.vue'), platform)
    const rank = card.match(/<(?:image|text) v-if="medal" class="spot-card__medal"[^>]*>/g)
    assert.equal(rank?.length, 1, name)
    assert.match(rank![0], /role="img".*:aria-label="`第\$\{rank\}名`"/s)
    assert.match(card, /<MobileGlassBadge v-if="spot.water_type"/)
    if (name === 'Harmony') {
      assert.match(rank![0], /mode="aspectFit" :src="`\/static\/medals\/\$\{rank\}\.png`"/)
      for (const i of [1, 2, 3]) {
        const image = readFileSync('src/static/medals/' + i + '.png')
        assert.equal(image.toString('hex', 0, 8), '89504e470d0a1a0a')
        assert.equal(image.readUInt32BE(16) * 69, image.readUInt32BE(20) * 60)
        assert.equal(image[25], 6, 'transparent RGBA medal')
      }
    } else assert.match(card, /\{\{ medal \}\}<\/text>/)
  }
})

test('the empty discussion keeps its message above the expanded composer without the large illustration', () => {
  for (const platform of Object.values(targets)) {
    const sheet = platformSfc(read('components/discussion/CommentsSheet/index.vue'), platform)
    assert.match(sheet, /'discussion-empty--editing': editing/)
    assert.match(sheet, /v-if="!editing" class="discussion-empty__icon"/)
    assert.match(sheet, /\.discussion-empty--editing\s*\{\s*padding: 12px 16px;/)
    assert.match(sheet, /还没有评论/)
  }
})

test('comments and likes use the sheet scroll event only on native renderers', () => {
  for (const platform of Object.values(targets)) {
    const sheet = platformSfc(read('components/discussion/CommentsSheet/index.vue'), platform)
    const likes = platformSfc(read('components/discussion/CommentsSheet/modules/DiscussionLikes.vue'), platform)
    for (const list of [sheet, likes]) assert.match(list, /@more="load\(true\)"/)
    if ('APP' in platform) {
      assert.match(sheet, /@reach-bottom="reachBottom"/)
      assert.match(sheet, /if \(likesTab\.value\) likesList\.value\?\.reachBottom\(\)/)
      assert.match(likes, /defineExpose\(\{[^}]*reachBottom/)
    } else {
      assert.match(sheet, /function reachBottom\(\) \{\s*\}/)
      assert.match(sheet, /class="discussion-list__end"/)
      assert.match(likes, /class="discussion-likes__end"/)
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

test('the report detail card follows the H5 section gap on both Vapor renderers', () => {
  for (const target of [targets.Android, targets.Harmony]) {
    const detail = platformSfc(read('pages/content-report/Detail.vue'), target)
    assert.match(detail, /\.report-section\s*\{\s*margin-top: var\(--mobile-stack-gap, 12px\)/)
  }
})

test('each report sheet owns its field offset and scroll target', () => {
  for (const file of ['components/content/ContentReportAction/index.vue', 'pages/moderation/Detail.vue',
    'pages/content-report/Detail.vue', 'components/reports/WaterReportPanel/modules/WaterCasePanel.vue']) {
    const source = read(file)
    assert.match(source, /:keyboard-height="keyboardHeight"/, file)
    assert.match(source, /:body-scroll-target="keyboardHeight > 0/, file)
    assert.match(source, /:adjust-position="false"/, file)
    assert.match(source, /@keyboard="reportKeyboard"/, file)
  }
})

test('Vapor keeps the real report panel in the home workspace while web and WeChat use its route', () => {
  for (const target of Object.values(targets)) {
    const home = platformSfc(read('pages/home/index.vue'), target)
    const standalone = platformSfc(read('pages/water-report/index.vue'), target)
    assert.match(standalone, /<WaterReportPanel\b[^>]*:options="route"/)
    assert.match(standalone, /reportLocationState/)
    if ('APP' in target) {
      assert.match(home, /:id="panels.reports.id"[^>]*:style="panels.reports.style"/)
      assert.match(home, /<WaterReportPanel\b[^>]*v-if="panels.reports.visible \|\| panels.reports.prepared"/)
      assert.match(home, /<WaterReportPanel\b[^>]*:shown="shown && active === 'reports'"/)
      assert.match(home, /remount: \['reports'\]/)
      assert.match(home, /change\(returnTab\)/)
      assert.doesNotMatch(home, /openReports\(\)/)
    } else {
      assert.match(home, /openReports\(\)/)
      assert.doesNotMatch(home, /WaterReportPanel/)
    }
  }
})
