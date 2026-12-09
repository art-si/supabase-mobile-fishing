// Isolated HTTP/auth fixtures, real image selection/cropping/decoding. No hosted write or SMS.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setH5TextScale } from './h5-text-scale.mjs'
const base = process.env.FISHING_H5_URL || 'http://127.0.0.1:5178'
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname))
const out = resolve(process.env.UI_OUTPUT_DIR || 'artifacts/profile-avatar')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'zh-CN', reducedMotion: 'reduce',
  permissions: ['geolocation'], geolocation: { longitude: 114.1859, latitude: 30.5189, accuracy: 12 } })
const owner = '11111111-1111-4111-8111-111111111111', avatarId = '66666666-4444-4444-8444-444444444444'
const image = await readFile(resolve('assets/brand/fish-symbol.png'))
const profile = { id: owner, nickname: '头像验收', city: '苏州', method: '台钓', bio: '', handle: 'DYTEST', avatar: null }
const avatar = { id: avatarId, path: `${owner}/${avatarId}.jpg`, width: 512, height: 512, kind: 'image', size: 1000 }
const checks = [], errors = [], escaped = [], updates = [], uploads = [], cropLayouts = []
let failSave = true
let uploadFailure = 0
let delayedProfileRead, refreshReadStarted
const pass = (name) => { checks.push(name); console.log('PASS', name) }
await context.addInitScript(({ owner }) => {
  localStorage.setItem('dyj.auth.v1', JSON.stringify({ type: 'object', data: { access_token: 'avatar-isolated-fixture', refresh_token: 'fixture', expires_at: Date.now()/1000+3600, user: { id: owner } } }))
}, { owner })
await context.routeWebSocket(/supabase\.co/, socket => socket.close())
await context.route('**/*', async route => {
  const req = route.request(), url = new URL(req.url())
  if (url.origin === base || !url.protocol.startsWith('http')) return route.continue()
  const reply = (json, status = 200) => route.fulfill({ status, json, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
  if (url.origin !== 'https://jupuypvmgjpnpntfetqv.supabase.co') { escaped.push(url.origin); return route.abort() }
  if (req.method() === 'OPTIONS') return reply({})
  if (url.pathname === '/auth/v1/user') return reply({ id: owner })
  if (url.pathname.endsWith('fishing_read')) {
    const { action } = req.postDataJSON()
    if (action === 'profile' && delayedProfileRead) { refreshReadStarted?.(); await delayedProfileRead }
    return reply(action === 'profile' ? { profile, posts: [], followers: 0, following: 0 } : { items: [], next: null, unread: 0 })
  }
  if (url.pathname.endsWith('fishing_moderation')) return reply({ allowed: false })
  if (url.pathname.endsWith('fishing_write')) {
    const { action, payload } = req.postDataJSON()
    if (action !== 'update_profile') { escaped.push(action); return route.abort() }
    updates.push(payload)
    if (failSave) { failSave = false; return reply({ code: 'SERVICE_UNAVAILABLE' }, 503) }
    Object.assign(profile, payload, { avatar: payload.avatar_id ? avatar : null })
    return reply(profile)
  }
  if (url.pathname === '/functions/v1/media-upload') {
    uploads.push(req.postDataBuffer())
    if (uploadFailure) return reply({}, uploadFailure)
    return reply(avatar)
  }
  if (url.pathname.startsWith('/storage/v1/object/sign/fishing-media/') && req.method() === 'POST') return reply({ signedURL: `/object/sign/fishing-media/${avatar.path}?token=isolated` })
  if (url.pathname.startsWith('/storage/v1/object/sign/fishing-media/') && req.method() === 'GET') return route.fulfill({ body: image, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } })
  if (url.pathname.startsWith('/rest/')) return reply([])
  escaped.push(url.pathname); return route.abort()
})
const page = await context.newPage()
page.setDefaultTimeout(20000)
page.on('pageerror', e => errors.push(e.message))
try {
  await page.goto(`${base}/#/pages/home/index?tab=mine`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.getByRole('button', { name: '编辑钓友资料' }).click()
  await page.getByRole('button', { name: '更换头像', exact: true }).waitFor()
  await page.waitForFunction(nickname => document.querySelector('#nickname-input')?.value === nickname, profile.nickname)
  const bio = page.locator('#bio-input'), refresh = page.getByRole('status', { name: '正在读取资料…', exact: true })
  const draftBio = '回到资料页时，我开始写这段简介。'
  let releaseRead
  const readStarted = new Promise((resolveStarted, rejectStarted) => {
    const timeout = setTimeout(() => rejectStarted(new Error('Foreground profile read did not start')), 20000)
    refreshReadStarted = () => { clearTimeout(timeout); resolveStarted() }
  })
  const readResponse = page.waitForResponse(response => response.url().endsWith('fishing_read') && response.request().postDataJSON()?.action === 'profile')
  delayedProfileRead = new Promise(resolveRead => { releaseRead = resolveRead })
  try {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await readStarted
    await bio.fill(draftBio)
  } finally { delayedProfileRead = undefined; releaseRead() }
  await (await readResponse).finished()
  await page.evaluate(() => new Promise(resolveFrame => requestAnimationFrame(() => requestAnimationFrame(resolveFrame))))
  await refresh.waitFor({ state: 'hidden' })
  assert.equal(await bio.inputValue(), draftBio)
  await bio.fill(profile.bio)
  pass('回到前台重新读取资料时，晚到的响应不覆盖刚输入的简介')
  for (const [name, file] of [['WebP', 'small.webp'], ['GIF', 'animated.gif'], ['BMP', 'small.bmp'], ['AVIF', 'color.avif'], ['HEIC', '../fish-heic.heic']]) {
    const selecting = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: '更换头像', exact: true }).click()
    await (await selecting).setFiles(resolve('tests/fixtures/image-formats', file))
    await page.getByRole('dialog', { name: '调整头像', exact: true }).waitFor()
    await page.getByRole('button', { name: '使用头像', exact: true }).click({ trial: true, timeout: 60000 })
    const stage = page.locator('.mobile-avatar-cropper__stage canvas')
    if (name === 'GIF') {
      await page.getByText('动图将按静态首帧保存', { exact: true }).waitFor()
      await page.waitForTimeout(150)
      const pixel = await stage.evaluate(node => [...node.getContext('2d').getImageData(384,384,1,1).data])
      assert.ok(pixel[0] > 190 && pixel[1] < 80 && pixel[2] < 80, 'avatar GIF must freeze its real first frame')
    }
    await page.screenshot({ path: resolve(out, `format-${name.toLowerCase()}.png`) })
    await page.getByRole('button', { name: '取消', exact: true }).click()
    await page.getByRole('dialog', { name: '调整头像', exact: true }).waitFor({ state: 'hidden' })
    assert.equal(uploads.length, 0)
  }
  pass('WebP/GIF/BMP/AVIF/HEIC 从真实头像选择入口进入裁剪，GIF 提示并固定首帧，取消不上传')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '更换头像', exact: true }).click()
  await (await chooser).setFiles(resolve('tests/fixtures/fish-heic.heic'))
  await page.getByRole('dialog', { name: '调整头像', exact: true }).waitFor()
  assert.ok(await page.getByRole('button', { name: '保存资料', exact: true }).isDisabled())
  const crop = page.locator('.mobile-avatar-cropper__stage canvas')
  await page.getByRole('button', { name: '放大照片', exact: true }).click()
  await page.getByRole('button', { name: '放大照片', exact: true }).click()
  const beforeDrag = await crop.evaluate(node => node.toDataURL())
  const box = await crop.boundingBox()
  await page.mouse.move(box.x + box.width/2, box.y + box.height/2)
  await page.mouse.down(); await page.mouse.move(box.x + box.width/2 + 30, box.y + box.height/2 + 18, { steps: 5 }); await page.mouse.up()
  assert.notEqual(await crop.evaluate(node => node.toDataURL()), beforeDrag)
  const beforeKey = await crop.evaluate(node => node.toDataURL())
  await crop.press('ArrowLeft')
  assert.notEqual(await crop.evaluate(node => node.toDataURL()), beforeKey)
  const beforeTouch = await crop.evaluate(node => node.toDataURL())
  const cdp = await context.newCDPSession(page)
  const touch = { x: box.x + box.width/2, y: box.y + box.height/2 }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touch.x + 14, y: touch.y + 12 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  assert.notEqual(await crop.evaluate(node => node.toDataURL()), beforeTouch)
  await cdp.detach()
  pass('H5鼠标、触摸拖动与键盘方向键真实改变裁剪像素')
  for (const [name, width, height, scale = 16] of [['320',320,720],['440',440,900],['landscape',812,375],['wide',1280,800],['short-narrow',320,390],['large',320,812,32],['landscape-large',812,375,32]]) {
    await page.setViewportSize({ width, height })
    await setH5TextScale(page, scale)
    await page.waitForTimeout(80)
    const bounds = await crop.boundingBox()
    assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= height + 1)
    const workspace = await page.locator('.mobile-avatar-cropper__workspace').boundingBox()
    const tools = await page.locator('.mobile-avatar-cropper__tools').boundingBox()
    const title = page.getByRole('heading', { name: '调整头像', exact: true })
    let titleAlignment
    if (await title.isVisible()) {
      titleAlignment = await title.evaluate(node => {
        const range = document.createRange(); range.selectNodeContents(node)
        const text = range.getBoundingClientRect(), heading = node.parentElement.getBoundingClientRect()
        return { textCenter: text.x + text.width / 2, headingCenter: heading.x + heading.width / 2 }
      })
      assert.ok(Math.abs(titleAlignment.textCenter - titleAlignment.headingCenter) < 1, `${name}: title text stays centered`)
    }
    assert.ok(Math.abs(bounds.x + bounds.width / 2 - workspace.x - workspace.width / 2) < 1, `${name}: crop stays centered`)
    const actions = []
    for (const label of ['缩小照片', '放大照片', '旋转头像', '取消', '使用头像']) {
      const action = await page.getByRole('button', { name: label, exact: true }).boundingBox()
      assert.ok(action && action.width >= 44 && action.height >= 44 && action.x >= -1 && action.y >= -1
        && action.x + action.width <= width + 1 && action.y + action.height <= height + 1, `${name}: ${label} fits with a complete touch target`)
      actions.push({ label, ...action })
    }
    const footer = actions.slice(-2), left = Math.min(...footer.map(action => action.x)), right = Math.max(...footer.map(action => action.x + action.width))
    assert.ok(Math.abs((left + right) / 2 - tools.x - tools.width / 2) < 1, `${name}: footer stays centered`)
    cropLayouts.push({ name, width, height, scale, crop: bounds, workspace, tools, actions, titleAlignment })
    await page.screenshot({ path: resolve(out, `crop-${name}.png`) })
  }
  await page.setViewportSize({ width: 375, height: 812 })
  await setH5TextScale(page, 16)
  await page.screenshot({ path: resolve(out, 'crop-375.png') })
  pass('头像选择进入适配窄屏/横屏/宽屏的真实裁剪界面，裁剪期间不能保存资料')
  await page.getByRole('button', { name: '旋转头像', exact: true }).click()
  await page.getByText('使用头像', { exact: true }).click()
  await page.getByRole('dialog', { name: '调整头像', exact: true }).waitFor({ state: 'hidden' })
  await page.waitForFunction(() => [...document.querySelectorAll('.mobile-avatar-editor__row image, .mobile-avatar-editor__row img')]
    .some(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))
  await page.getByRole('button', { name: '保存资料', exact: true }).waitFor({ state: 'visible' })
  await page.waitForFunction(() => !document.querySelector('button.primary')?.disabled)
  assert.equal(uploads.length, 1)
  assert.equal(updates.length, 0)
  assert.ok(uploads[0].includes(Buffer.from([255, 216, 255])), 'the real crop/compression pipeline exports JPEG bytes')
  pass('HEIC 头像裁剪和旋转后真实上传 JPEG，候选头像不自动保存')
  for (const [name, width, height, dark, large] of [['320',320,720,false,false],['375',375,812,false,false],['440',440,900,false,false],['landscape',812,375,false,false],['wide',1280,800,false,false],['dark-large',320,740,true,true]]) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
    await setH5TextScale(page, large ? 32 : 16)
    await page.screenshot({ path: resolve(out, `profile-${name}.png`), fullPage: true })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  }
  pass('320/375/440、横屏、宽屏及深色大字资料页面无横向溢出')
  await page.setViewportSize({ width: 375, height: 812 }); await setH5TextScale(page, 16)
  await page.getByRole('button', { name: '保存资料', exact: true }).click()
  await page.getByText('服务暂时不可用，请稍后重试', { exact: true }).waitFor()
  assert.equal(updates[0].avatar_id, avatarId)
  assert.ok(await page.getByRole('button', { name: '恢复默认头像', exact: true }).isVisible())
  await page.getByRole('button', { name: '保存资料', exact: true }).click()
  await page.waitForURL(/pages\/home\/index/)
  assert.equal(uploads.length, 1)
  assert.equal(updates[1].avatar_id, avatarId)
  pass('保存失败保留候选头像，重试复用已上传图片并与资料统一提交')
  await page.getByRole('button',{name:'编辑钓友资料',exact:true}).click()
  await page.getByRole('button', { name: '恢复默认头像', exact: true }).waitFor()
  await bio.fill(draftBio)
  const openCrop = async (label) => {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: label, exact: true }).click()
    await (await chooser).setFiles(resolve('assets/brand/fish-symbol.png'))
    await page.getByRole('dialog', { name: '调整头像', exact: true }).waitFor()
  }
  uploadFailure = 415
  await openCrop('更换头像')
  await page.getByRole('button', { name: '使用头像', exact: true }).click()
  await page.getByRole('button', { name: '重新选择照片', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '重试上传', exact: true }).count(), 0)
  assert.ok(await page.getByRole('button', { name: '恢复默认头像', exact: true }).isVisible())
  assert.equal(await bio.inputValue(), draftBio)
  assert.equal(uploads.length, 2)
  await page.screenshot({ path: resolve(out, 'upload-reselect.png'), fullPage: true })
  uploadFailure = 503
  await openCrop('重新选择照片')
  await page.getByRole('button', { name: '使用头像', exact: true }).click()
  const retryUpload = page.getByRole('button', { name: '重试上传', exact: true })
  await retryUpload.waitFor()
  assert.equal(uploads.length, 3)
  uploadFailure = 0
  await retryUpload.click()
  await retryUpload.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: '更换头像', exact: true }).click({ trial: true })
  assert.equal(uploads.length, 4)
  assert.equal(updates.length, 2)
  assert.equal(await bio.inputValue(), draftBio)
  pass('头像格式失败引导重新选图，暂时失败重试同一张，保留原头像与资料草稿')
  await page.getByRole('button',{name:'恢复默认头像',exact:true}).click()
  await page.getByRole('button',{name:'返回上一页',exact:true}).click()
  const discard=page.getByRole('alertdialog',{name:'放弃这次修改？',exact:true})
  await discard.waitFor()
  await discard.getByRole('button',{name:'继续编辑',exact:true}).click()
  assert.equal(updates.length,2)
  assert.equal(await page.getByRole('button',{name:'恢复默认头像',exact:true}).count(),0)
  const cancelChooser=page.waitForEvent('filechooser')
  await page.getByRole('button',{name:'更换头像',exact:true}).click()
  await(await cancelChooser).setFiles(resolve('assets/brand/fish-symbol.png'))
  await page.getByRole('dialog',{name:'调整头像',exact:true}).waitFor()
  await page.getByText('取消',{exact:true}).click()
  await page.getByRole('dialog',{name:'调整头像',exact:true}).waitFor({state:'hidden'})
  assert.equal(uploads.length,4)
  pass('恢复默认只修改草稿；返回可继续编辑，取消裁切不上传')
  const nickname=page.locator('input[aria-label="昵称"]')
  await nickname.fill('   ')
  await page.getByRole('button',{name:'保存资料',exact:true}).click()
  await page.getByText('请填写昵称',{exact:true}).waitFor()
  assert.equal(await nickname.evaluate(node=>document.activeElement===node),true)
  assert.equal(updates.length,2)
  pass('空白昵称在字段旁提示并聚焦，不向服务器提交')
  assert.deepEqual(escaped, []); assert.deepEqual(errors, [])
  await writeFile(resolve(out, 'result.json'), JSON.stringify({ evidence: 'isolated transport; real H5 cropping, no hosted write', checks, cropLayouts }, null, 2))
} catch (error) { await page.screenshot({ path: resolve(out, 'failure.png'), fullPage: true }); throw error }
finally { await browser.close() }
