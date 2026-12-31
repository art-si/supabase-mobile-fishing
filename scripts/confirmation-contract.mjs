import { existingDetailRoute } from './ui-contract-target.mjs'
import assert from 'node:assert/strict'

async function checkColors(dialog) {
  const pairs = await dialog.evaluate((panel) => {
    const bg = getComputedStyle(panel).backgroundColor
    return [
      ...panel.querySelectorAll('button,.mobile-confirm__title,.mobile-confirm__message')
    ].map((el) => {
      const style = getComputedStyle(el)
      return [style.color, el.matches('button') ? style.backgroundColor : bg]
    })
  })
  const luminance = (rgb) =>
    rgb
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map((x) => Number(x) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
      .reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0)
  for (const [fg, bg] of pairs) {
    const values = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
    assert.ok(
      (values[0] + 0.05) / (values[1] + 0.05) >= 4.5,
      `confirmation contrast: ${fg} on ${bg}`
    )
  }
}

export async function confirmationContract({ page, go, visible, pass, screenshot }) {
  await page.setViewportSize({ width: 320, height: 812 })
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const [skin, name] of [
      ['lake', '湖畔青'],
      ['ocean', '日出橙'],
      ['stone', '莓果红']
    ]) {
      await go('/pages/settings/Appearance')
      await page.getByRole('button', { name, exact: true }).click()
      await go(existingDetailRoute('person'))
      const trigger = page.getByRole('button', { name: '拉黑这位钓友', exact: true })
      await trigger.click()
      const dialog = page.getByRole('alertdialog', { name: '拉黑这位钓友？', exact: true })
      await dialog.waitFor()
      await checkColors(dialog)
      await page.waitForFunction(() =>
        document.activeElement?.classList.contains('mobile-confirm__cancel')
      )
      await screenshot(`confirm-${skin}-${scheme}-320.png`)
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      assert.ok(await trigger.evaluate((node) => node === document.activeElement))
      assert.equal(await page.getByRole('button', { name: '关注鱼情', exact: true }).isEnabled(), true)
      pass(
        `${skin} ${scheme} destructive confirmation: readable, cancel-first focus and Escape restores the trigger`
      )
    }
  }
  await go('/pages/settings/Appearance')
  await page.getByRole('button', { name: '湖畔青', exact: true }).click()
  await page.emulateMedia({ colorScheme: 'light' })
}
