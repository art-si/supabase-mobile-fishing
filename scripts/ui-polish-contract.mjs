import { existingDetailRoute } from './ui-contract-target.mjs'
import assert from 'node:assert/strict'
import { openInteractionSheet } from './interaction-sheet-contract.mjs'
import { setH5TextScale } from './h5-text-scale.mjs'

// Layout stress cases in the isolated local API sandbox only.
export async function checkFeedTypography(page, width, rootSize) {
  const metrics = await page.locator('.post-card').first().evaluate(node => {
    const avatar = node.querySelector('.post-card__byline').getBoundingClientRect()
    const body = getComputedStyle(node.querySelector('.body'))
    const size = selector => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize)
    return {
      avatar: { width: avatar.width, height: avatar.height },
      bodySize: parseFloat(body.fontSize), leading: parseFloat(body.lineHeight), family: body.fontFamily,
      title: size('.fishing-wordmark__name'), tab: size('.mobile-segmented__label'),
      input: size('.mobile-search input'),
      pageWidth: document.querySelector('.fishing-page').getBoundingClientRect().width,
      targets: [...document.querySelectorAll('.mobile-segmented__option')].map(el => el.getBoundingClientRect().height)
    }
  })
  assert.ok(metrics.avatar.width >= 44 && metrics.avatar.height >= 44)
  assert.ok(metrics.bodySize >= 14 && !metrics.family.includes('TMS Sans SC'))
  assert.ok(Math.abs(metrics.leading / metrics.bodySize - 1.55) < 0.01)
  assert.ok(metrics.input >= 16)
  if (rootSize === 16) {
    assert.deepEqual([metrics.title, metrics.bodySize, metrics.tab], [18, 14, 13])
  }
  assert.ok(metrics.targets.length > 0 && metrics.targets.every(height => height >= 44))
  if (width <= 600) assert.equal(metrics.pageWidth, width, 'H5 mobile content uses the same available width as WeChat')
}

export async function uiPolishContract({ page, go, screenshot, pass, overflow }) {
  await go('/pages/home/index')
  await page.getByRole('heading', { name: '钓友集', exact: true }).waitFor()
  const viewports = [
    ['320', 320, 740, 'light', 16], ['375', 375, 812, 'light', 16],
    ['440', 440, 956, 'light', 16], ['landscape', 844, 390, 'light', 16],
    ['wide', 1280, 900, 'light', 16], ['dark-150', 320, 740, 'dark', 24],
    ['dark-200', 320, 740, 'dark', 32]
  ]
  await go('/pages/post/Compose')
  await page.locator('.compose-submit').click()
  assert.equal(await page.getByRole('button', { name: '鱼情详情', exact: true }).getAttribute('aria-expanded'), 'false', 'visible-field errors keep optional details collapsed')
  await page.waitForFunction(() => document.activeElement?.id === 'compose-errors')
  assert.ok(await page.locator('#compose-errors').evaluate(node => node === document.activeElement), 'validation focuses the error summary')
  await page.getByRole('button', { name: '鱼情详情', exact: true }).click()
  await page.locator('#count-input').fill('-1')
  await page.getByRole('button', { name: '鱼情详情', exact: true }).click()
  await page.locator('.compose-submit').click()
  assert.equal(await page.getByRole('button', { name: '鱼情详情', exact: true }).getAttribute('aria-expanded'), 'true', 'hidden measurement errors reveal their fields')
  await page.locator('#count-input').fill('')
  pass('publishing reveals only the sections needed to correct validation errors')
  await go(existingDetailRoute('post'))
  const detail = await openInteractionSheet(page)
  await page.keyboard.press('Tab')
  assert.ok(await detail.sheet.evaluate(node => node.contains(document.activeElement)), 'Tab stays inside the dialog')
  await detail.dismiss()
  pass('the detail action opens comments and returns focus to its trigger')
  for (const [name, width, height, colorScheme, size] of viewports) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme })
    await go('/pages/home/index')
    await page.reload()
    await page.locator('.post-card').first().waitFor()
    await setH5TextScale(page, size)
    await checkFeedTypography(page, width, size)
    await overflow(`feed metadata ${name}`)
    const header = await page.locator('.post-card__header').first().evaluate(node => {
      const name = node.querySelector('.name').getBoundingClientRect()
      const badge = node.querySelector('.post-card__open').getBoundingClientRect()
      return { nameRight: name.right, badgeLeft: badge.left, right: node.getBoundingClientRect().right, badgeRight: badge.right }
    })
    assert.ok(header.nameRight <= header.badgeLeft && header.badgeRight <= header.right + 1, 'author and content type never overlap')
    await screenshot(`polish-feed-${name}.png`, name !== 'landscape')
    pass(`shared font, 44px controls and feed metadata ${name}`)

    const first = page.locator('.post-card').first()
    const { sheet, dismiss } = await openInteractionSheet(page, first.getByRole('button', { name: /^查看评论/ }))
    const title = sheet.locator('.discussion-sheet__title')
    assert.ok((await title.innerText()).trim())
    await overflow('interaction sheet ' + name)
    assert.ok(await sheet.evaluate(node => {
      const title = node.querySelector('.discussion-sheet__title').getBoundingClientRect()
      const footer = node.querySelector('.discussion-write, .discussion-sheet__notice').getBoundingClientRect()
      return node.scrollWidth <= node.clientWidth + 1 && title.bottom <= footer.top &&
        footer.right <= innerWidth + 1 && footer.bottom <= innerHeight + 1
    }), 'a title does not overlap or push the comment footer outside the dialog')
    await screenshot('polish-interaction-' + name + '.png', false)
    await dismiss()
    pass('feed opens the same sheet in place and reflows titles ' + name)
  }
  // Theme propagation must also work when the platform's CSS media query lags
  // behind its app theme event, as it can in the native renderer.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: 'light' })
  await setH5TextScale(page, 16)
  await go(existingDetailRoute('post'))
  for (const skin of ['lake', 'ocean', 'stone']) {
    await page.locator('.post-card').first().evaluate((node, skin) => {
      const theme = node.__vueParentComponent.proxy.$pinia._s.get('fishing-appearance')
      theme.skin = skin; theme.dark = true
    }, skin)
    await page.waitForTimeout(100)
    const interaction = await openInteractionSheet(page)
    const contrasts = await page.evaluate(() => {
      const luminance = css => {
        const rgb = css.match(/[\d.]+/g).slice(0, 3).map(value => Number(value) / 255)
          .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]
      }
      return ['.discussion-sheet__title', '.discussion-sheet__notice .muted, .discussion-write__text', '.post-actions .discussion-action__label'].map(selector => {
        const node = document.querySelector(selector), foreground = getComputedStyle(node).color
        let parent = node, background
        do { parent = parent.parentElement; background = getComputedStyle(parent).backgroundColor } while (background === 'rgba(0, 0, 0, 0)' && parent.parentElement)
        const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
        return { selector, foreground, background, contrast: (values[0] + .05) / (values[1] + .05) }
      })
    })
    assert.ok(contrasts.every(item => item.contrast >= 4.5), JSON.stringify(contrasts))
    await screenshot(`polish-theme-independent-dark-${skin}.png`, false)
    await interaction.dismiss()
    pass(`interaction sheet and action contrast follows app theme independently of CSS media: ${skin}`)
  }

  await page.setViewportSize({ width: 320, height: 740 })
  await setH5TextScale(page, 32)
  for (const route of ['/pages/post/Compose', '/pages/water-report/index']) {
    await go(route)
    const count = await page.locator('.media-count').evaluate(node => ({
      height: node.getBoundingClientRect().height, line: parseFloat(getComputedStyle(node).lineHeight)
    }))
    assert.ok(count.height <= count.line + 1, 'attachment count stays on one line at 200% text')
    if (route.includes('water-report')) {
      const area = await page.locator('.report-channel__area').evaluate(node => ({
        height: node.getBoundingClientRect().height, line: parseFloat(getComputedStyle(node).lineHeight)
      }))
      assert.ok(area.height <= area.line + 1, 'the short area name is not squeezed between the heading and arrow')
    }
    await overflow(`media heading 200% ${route}`)
    await screenshot(`polish-media-${route.includes('water-report') ? 'report' : 'compose'}-200.png`)
    pass(`attachment heading and complete count at 200%: ${route}`)
  }
  await go('/pages/home/index')
  await page.getByRole('button', { name: /^(收藏|取消收藏)：/ }).first().waitFor()
  const actionsFit = await page.locator('.post-card .post-actions .mobile-action').first().evaluate(node => {
    const box = node.getBoundingClientRect(), text = node.querySelector('uni-text').getBoundingClientRect()
    return text.left >= box.left && text.right <= box.right + 1 && node.scrollWidth <= node.clientWidth + 1
  })
  assert.ok(actionsFit, 'interaction counts remain inside their own control')
  await screenshot('polish-long-action-counts-200.png')
  pass('interaction counts reflow inside their controls')

  await setH5TextScale(page, 12)
  await go(existingDetailRoute('post'))
  assert.ok(await page.locator('.post-card .body').first().evaluate(node => parseFloat(getComputedStyle(node).fontSize) >= 14))
  pass('post body retains a 14px minimum with smaller browser text')

  await page.setViewportSize({ width: 375, height: 812 })
  await setH5TextScale(page, 16)
  await go('/pages/home/index?tab=spots')
  await page.reload()
  const prohibited = page.locator('.spot-card--prohibited').first()
  if (!await prohibited.count()) console.log('未检查禁钓卡片，当前列表没有符合条件的真实记录。')
  for (const skin of await prohibited.count() ? ['lake', 'ocean', 'stone'] : []) for (const dark of [false, true]) {
    await page.emulateMedia({ colorScheme: dark ? 'light' : 'dark' })
    await page.waitForTimeout(100)
    await page.locator('.spot-card').first().evaluate((node, { skin, dark }) => {
      const theme = node.__vueParentComponent.proxy.$pinia._s.get('fishing-appearance')
      theme.skin = skin; theme.dark = dark
    }, { skin, dark })
    await page.waitForTimeout(100)
    const colors = await page.locator('.spot-card--prohibited').first().evaluate(node => {
      const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number)
      const gray = values => Array(3).fill(values.reduce((n, value, i) => n + value * [.2126, .7152, .0722][i], 0))
      const blend = (front, back, alpha) => front.map((value, i) => value * alpha + back[i] * (1 - alpha))
      const luminance = values => values.map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((n, value, i) => n + value * [.2126, .7152, .0722][i], 0)
      const title = getComputedStyle(node.querySelector('.spot-card__title'))
      const ink = title.color
      const expected = getComputedStyle(document.querySelector('.fishing-shell-title')).color
      const tint = getComputedStyle(node, '::before')
      const canvas = rgb(getComputedStyle(document.querySelector('.fishing-page')).backgroundColor)
      const background = blend(gray(rgb(tint.backgroundColor)), canvas, Number(tint.opacity))
      const text = blend(gray(rgb(ink)), background, Number(title.opacity))
      const values = [luminance(text), luminance(background)].sort((a, b) => b - a)
      return { ink, expected, dark: node.__vueParentComponent.proxy.$pinia._s.get('fishing-appearance').dark,
        stampFilter: getComputedStyle(node.querySelector('.spot-status-stamp__icon')).filter,
        contrast: (values[0] + .05) / (values[1] + .05) }
    })
    assert.equal(colors.dark, dark, 'the opposite media theme has settled before measuring the application theme')
    assert.equal(colors.stampFilter !== 'none', dark, 'stamp visibility follows the app appearance even when CSS media disagrees')
    assert.equal(colors.ink, colors.expected, 'prohibited content follows the application palette when media queries disagree')
    assert.ok(colors.contrast >= 4.5, JSON.stringify({ skin, dark, ...colors }))
    await screenshot(`polish-prohibited-${skin}-${dark ? 'dark' : 'light'}.png`)
    pass(`prohibited card follows app ${dark ? 'dark' : 'light'} theme; composed contrast ${colors.contrast.toFixed(2)}:1: ${skin}`)
  }

  for (const [label, width, height, scheme, size] of viewports) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: scheme })
    for (const [kind, route] of [
      ['spot', existingDetailRoute('spot')],
      ['person', existingDetailRoute('person')],
      ['feed', '/pages/home/index']
    ]) {
      await go(route); await page.reload(); await page.locator('.fishing-page').waitFor()
      await page.locator(kind === 'spot' ? '.spot-summary__title' : kind === 'person' ? '.people-profile__copy' : '.post-card').first().waitFor()
      await setH5TextScale(page, size)
      const info = page.locator(kind === 'person' ? '.people-profile__header' : kind === 'spot' ? '.spot-summary__title' : '.post-card__header').first()
      assert.ok(await info.evaluate(node => node.scrollWidth <= node.clientWidth + 1))
      if (kind === 'spot') assert.ok(await page.locator('.spot-summary__author').evaluate(node => node.getBoundingClientRect().height >= 48), 'the whole author row meets the shared touch target')
      if (kind !== 'spot') {
        const offset = await page.locator(kind === 'person' ? '.people-profile__header' : '.post-card__header').first().evaluate((node, kind) => {
          const avatar = node.querySelector(kind === 'person' ? '.mobile-avatar' : '.post-card__author')
          return Math.abs(avatar.getBoundingClientRect().top - node.getBoundingClientRect().top)
        }, kind)
        assert.ok(offset <= 1, 'the avatar stays beside the start of the identity as names grow')
      }
      await overflow(`detail metadata ${kind} ${label}`)
      await screenshot(`polish-detail-${kind}-${label}.png`, label !== 'landscape')
      pass(`${kind} identity and metadata reflow at ${label}`)
    }
  }
  await profileLayoutContract({ page, go, screenshot, pass, overflow }, viewports)
}

export async function profileLayoutContract({ page, go, screenshot, pass, overflow }, viewports) {
  const button = name => page.getByRole('button', { name, exact: true })
  await go('/pages/mine/Profile')
  await page.reload()
  const bio = await page.locator('#bio-input').inputValue()
  await go('/pages/home/index?tab=mine')

  for (const [label, width, height, scheme, size] of viewports) {
    if (width) await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: scheme })
    await setH5TextScale(page, size)
    const card = button('编辑钓友资料')
    if (bio) assert.equal(await card.locator('.mine-profile__bio').innerText(), bio)
    assert.ok(await card.evaluate(node => {
      const box = selector => node.querySelector(selector).getBoundingClientRect()
      const avatar = box('.mobile-avatar'), copy = box('.mine-profile__copy'), preview = node.querySelector('.mine-profile__bio')?.getBoundingClientRect()
      const intro = node.querySelector('.mine-profile__bio')
      const line = intro ? parseFloat(getComputedStyle(intro).lineHeight) : 0
      return avatar.right <= copy.left && Math.abs(avatar.top - copy.top) <= 1 && (!preview || preview.height <= 2 * line + 1)
    }), 'avatar stays with the nickname; the intro preview occupies at most two lines')
    await overflow(`profile summary ${label}`)
    await screenshot(`profile-summary-${label}.png`, false)
    await card.click()
    assert.equal(await page.locator('#bio-input').inputValue(), bio)
    assert.ok(await page.locator('#bio-input').evaluate(node => {
      const control = node.closest('.mobile-field__control'), style = getComputedStyle(control)
      const inside = control.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      return Math.abs(node.clientHeight - inside) <= 1 && inside >= 3 * parseFloat(style.lineHeight) - 1
    }), 'at least three complete editable lines, with no overflow of the input wrapper')
    await overflow(`profile editor ${label}`)
    await screenshot(`profile-editor-${label}.png`, true)
    await button('返回上一页').click()
    await card.waitFor()
    pass(`profile preview and full editor ${label}`)
  }

  await button('编辑钓友资料').press('Enter')
  await page.locator('#nickname-input').fill('')
  await button('保存资料').click()
  await page.waitForFunction(() => document.activeElement?.id === 'nickname-input')
  await page.getByText('请填写昵称', { exact: true }).waitFor()
  await button('返回上一页').click()
  const dialog = page.getByRole('alertdialog', { name: '放弃这次修改？' })
  await dialog.waitFor()
  await screenshot('profile-discard.png', false)
  await dialog.getByRole('button', { name: '继续编辑' }).click()
  assert.equal(await page.locator('#bio-input').inputValue(), bio)
  assert.equal(await page.locator('#nickname-input').inputValue(), '')
  pass('keyboard edit, inline validation and discard cancellation preserve the draft')
}
