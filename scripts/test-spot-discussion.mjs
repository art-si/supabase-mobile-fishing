// Exercise the actual H5 sheet with isolated HTTP fixtures, including both comment states, photo retry and likes paging.
import assert from 'node:assert/strict'
import { openInteractionSheet } from './interaction-sheet-contract.mjs'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { setH5TextScale } from './h5-text-scale.mjs'

const base = process.env.FISHING_H5_URL || 'http://127.0.0.1:5178'
assert.ok(['localhost', '127.0.0.1', 'fishing.workspace.localhost'].includes(new URL(base).hostname))
const output = process.env.UI_OUTPUT_DIR || 'artifacts/spot-discussion'
await mkdir(output, { recursive: true })
const fixture = new URL('../tests/fixtures/image-formats/small.webp', import.meta.url)
const photoBytes = await readFile(fixture)
const owner = { id: randomUUID(), nickname: '湖边小林' }
const visitor = { id: randomUUID(), nickname: '听风' }
const spot = { id: randomUUID(), name: '凤凰湖', city: '武汉市', author: owner, water_type: '自然水域',
  precision: 'hidden', status: 'published', audience: 'public' }
const target = 'spot:' + spot.id
const rankedSpots = [
  ['凤凰湖', '自然水域', 8], ['松林水库', '水库', 4], ['芦苇湾', '自然水域', 2],
  ['西岸钓场', '钓场', 0], ['封闭岸线', '自然水域', 12]
].map(([name, water_type, likes], index) => ({
  ...spot, id: randomUUID(), name, water_type, likes, precision: 'exact',
  longitude: 114.19 + index * .008, latitude: 30.52,
  fishing_status: index === 4 ? 'prohibited' : 'allowed'
}))
const likers = [owner,visitor,{id:randomUUID(),nickname:'小鱼'}]
const postLikers = [...likers,...Array.from({length:18},(_,i)=>({id:randomUUID(),nickname:'岸边钓友 '+(i+1)}))]
const first = { id: randomUUID(), author: owner, own: false, body: '今天东岸的水位怎么样？',
  created_at: new Date().toISOString(), reply_to_id: null, reply_to: null, media: [] }
const uploaded = { id: randomUUID(), kind: 'image', width: 64, height: 64 }
uploaded.path = visitor.id + '/' + uploaded.id + '.jpg'
spot.media = [uploaded]
const post = { id: randomUUID(), author: owner, title: '东岸鱼情', body: '今天沿着东岸走了一圈。', kind: 'experience',
  topic: '', created_at: new Date().toISOString(), audience:'public', status:'published', media:[],
  like_count:postLikers.length, comment_count:3, liked:true, saved:false, location_label:'' }
const blockedRequests = []
let failLikes = false, commentsEnabled = false
let photoSignatures = 0, denyPhotoSignature = false
let heldPhotoSignature
let pendingAccess, pendingLikes, pendingPreference
const expiredPhotoTokens = new Set()
const expireFirstPhotoToken = new Set()
const photoTokens = new Map()
const browser = await chromium.launch({ channel: 'chrome' })
let page
const errors = []
try {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 375, height: 812 }, locale: 'zh-CN',
    permissions: ['geolocation'], geolocation: { longitude: 114.1859, latitude: 30.5189, accuracy: 12 } })
  await context.addInitScript(user => {
    localStorage.setItem('dyj.auth.v1', JSON.stringify({ type: 'object', data: {
      access_token: 'isolated-discussion-test', refresh_token: 'fixture', expires_at: Date.now()/1000+3600, user
    } }))
  }, { id: visitor.id })
  await context.routeWebSocket(/.*/, socket => socket.close())
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (!url.protocol.startsWith('http') || (url.origin === new URL(base).origin &&
      ['GET', 'HEAD'].includes(route.request().method()))) return route.continue()
    if (url.origin !== 'https://jupuypvmgjpnpntfetqv.supabase.co') return route.abort()
    const path = url.pathname
    if (path.endsWith('/fishing_comment_access')) {
      await pendingAccess?.promise
      return route.fulfill({
        json: { enabled: true, read: true, write: commentsEnabled, reply: commentsEnabled }
      })
    }
    if (path.endsWith('/media-upload') || (path.includes('/rpc/fishing_') && ['comment', 'delete_comment'].includes(route.request().postDataJSON()?.action))) {
      blockedRequests.push(path)
      return route.abort()
    }
    if (path.includes('/storage/v1/object/sign/')) {
      if (route.request().method() === 'POST') {
        if (heldPhotoSignature) {
          const hold = heldPhotoSignature
          heldPhotoSignature = undefined
          await hold
        }
        if (denyPhotoSignature) return route.fulfill({ status: 403, json: { message: 'fixture denied' } })
        const token = 'fixture-' + ++photoSignatures
        photoTokens.set(path, token)
        if (expireFirstPhotoToken.delete(path)) expiredPhotoTokens.add(token)
        return route.fulfill({ json: { signedURL: path.slice('/storage/v1'.length) + '?token=' + token } })
      }
      if (expiredPhotoTokens.has(url.searchParams.get('token'))) return route.fulfill({ status: 403 })
      return route.fulfill({ body: photoBytes, contentType: 'image/webp', headers: { 'cache-control': 'no-store' } })
    }
    if (path.endsWith('/fishing_read')) {
      const {action,payload}=route.request().postDataJSON()
      if (action === 'spot') return route.fulfill({json:spot})
      if (action === 'spots') return route.fulfill({json:{items:rankedSpots, next:null}})
      if (action === 'post') return route.fulfill({json:{post,comments:[first],comments_next:null}})
      if (action === 'comments') return route.fulfill({json:{items:[first],total:1,next:null}})
      if (action === 'discussion_likes') {
        await pendingLikes?.promise
        if (failLikes) return route.fulfill({status:503,json:{message:'fixture outage'}})
        const roster=payload.target==='post:'+post.id ? postLikers : likers
        return route.fulfill({json:payload.cursor ? {items:roster.slice(18),next:null} :
          {items:roster.slice(0,18),next:roster.length>18 ? 'older-likes' : null}})
      }
    }
    if (path.endsWith('/fishing_notifications')) {
      const { action }=route.request().postDataJSON()
      if (action === 'set_preference') {
        await pendingPreference.promise
        return route.fulfill({ json: { likes: false, comments: true } })
      }
      const notification={id:'1',kind:'like',category:'interaction',created_at:first.created_at,read:false,available:true,
        actor:owner,title:owner.nickname+'赞了你的动态',preview:post.title,target:{type:'post',id:post.id}}
      return route.fulfill({json:action==='preferences' ? {likes:true,comments:true} : {items:[notification],summary:{interaction:1,system:0},next:null}})
    }
    if (path.endsWith('/fishing_spot_community')) {
      const { action, payload } = route.request().postDataJSON()
      const summary = { target, comments: 0, likes: likers.length, liked: false, saved: false, status: '' }
      if (action === 'comments') return route.fulfill({ json: { summary, items: [], next: null } })
      if (action === 'summary') return route.fulfill({json:payload.targets.map(key => {
        const ranked = rankedSpots.find(row => key === 'spot:' + row.id)
        return ranked ? {target:key, likes:ranked.likes, rank_likes:ranked.likes, comments:0} : summary
      })})
      return route.fulfill({ json: [summary] })
    }
    return route.fulfill({ json: path === '/auth/v1/user' ? { id: visitor.id } : { items: [] } })
  })
  page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(12000)
  async function openWithSlowComments(label) {
    // Hold the real permission request until the normally transient sheet has been measured.
    pendingAccess = Promise.withResolvers()
    const opening = openInteractionSheet(page)
    const list = page.getByRole('dialog', { name: '评论', exact: true }).locator('.discussion-list')
    const measurements = []
    try {
      await list.locator('.mobile-skeleton__avatar').waitFor()
      for (const [width, height, dark, scale] of [[375, 812, false, 16], [320, 740, true, 32]]) {
        await page.setViewportSize({ width, height })
        await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
        await setH5TextScale(page, scale)
        await page.waitForTimeout(160)
        measurements.push(await list.evaluate(el => {
          const bounds = selector => el.querySelector(selector).getBoundingClientRect()
          const avatar = bounds('.mobile-skeleton__avatar')
          const text = bounds('.mobile-skeleton__line')
          const last = [...el.querySelectorAll('.mobile-skeleton__line, .discussion-loading__line')].at(-1).getBoundingClientRect()
          return {
            width: innerWidth, avatar: avatar.width, gap: text.left - avatar.right,
            top: avatar.top - bounds('.discussion-list__context').bottom,
            bottom: el.getBoundingClientRect().bottom - last.bottom,
            indent: last.left - text.left, overflow: el.scrollWidth - el.clientWidth,
            emptyFooter: !!el.closest('[role="dialog"]')?.querySelector('.mobile-sheet__footer')
          }
        }))
        await page.screenshot({ path: output + '/loading-' + label + '-' + width + '.png' })
      }
    } finally {
      await page.setViewportSize({ width: 375, height: 812 })
      await page.emulateMedia({ colorScheme: 'light' })
      await setH5TextScale(page, 16)
      pendingAccess.resolve()
      pendingAccess = undefined
      await opening
    }
    console.log('loading', label, JSON.stringify(measurements))
    for (const m of measurements) {
      assert.ok(m.top >= 12 && m.bottom >= 12, 'comment skeleton clears both dividers')
      assert.ok(m.avatar === 36 && m.gap >= 10 && Math.abs(m.indent) < 1, 'placeholder aligns with the real comment column')
      assert.ok(m.overflow <= 1 && !m.emptyFooter, 'no overflow or empty composer while reading permissions')
    }
    return opening
  }
  await page.goto(base + '/#/pages/spot/detail?id=' + spot.id)
  const { sheet, dismiss, enabled } = await openWithSlowComments('spot')
  assert.equal(enabled, false)
  await sheet.getByText(spot.name, { exact: true }).waitFor()
  const alignmentIssues = []
  async function aligned(region) {
    const firstRow = region.getByRole('button', { name: '查看' + owner.nickname + '的主页', exact: true })
    await firstRow.waitFor()
    await firstRow.getByText(owner.nickname, { exact: true }).waitFor()
    const [row, avatar, name] = await firstRow.evaluate(node => [
      node, node.querySelector('.mobile-avatar'), node.querySelector('.discussion-likes__name')
    ].map(element => element.getBoundingClientRect().toJSON()))
    assert.ok(row.height >= 44 && avatar.x + avatar.width <= name.x && name.x + name.width <= row.x + row.width + 1)
    const offset = Math.abs((avatar.y + avatar.height / 2) - (name.y + name.height / 2))
    if (!(offset < 1.2)) alignmentIssues.push({ viewport: page.viewportSize(), offset, row, avatar, name })
  }
  for (const [label, width, height, dark, scale] of [
    ['375',375,812,false,16], ['320',320,680,false,16], ['440',440,956,false,16],
    ['wide',1024,768,false,16], ['landscape',844,390,false,16], ['dark-large',375,812,true,22], ['dark-200',320,740,true,32]
  ]) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
    await setH5TextScale(page, scale)
    await page.waitForTimeout(120)
    const bounds = await sheet.boundingBox()
    assert.ok(bounds.height >= 120 && bounds.y >= -1 && bounds.y+bounds.height <= height+1, label + ': dialog height')
    assert.ok(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth+1), label + ': no horizontal overflow')
    await sheet.locator('.discussion-sheet__notice').scrollIntoViewIfNeeded()
    assert.equal(await sheet.getByRole('textbox').count(), 0)
    await page.screenshot({ path: output + '/' + label + '.png' })
    await sheet.getByRole('button', { name: /^点赞/ }).click()
    await aligned(sheet)
    assert.ok(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth+1), label + ': no likes overflow')
    await page.screenshot({ path: output + '/likes-' + label + '.png' })
    await sheet.getByRole('button', { name: /^评论/ }).click()
    await sheet.getByText('当前仅可查看评论', { exact: true }).waitFor()
  }
  await dismiss()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: 'light' })
  await setH5TextScale(page, 16)

  commentsEnabled = true
  const reopened = await openInteractionSheet(page)
  assert.equal(reopened.enabled, true)
  await reopened.footer.click()
  await reopened.sheet.getByRole('textbox').waitFor()
  assert.ok(await reopened.sheet.getByRole('button', { name: '发表评论', exact: true }).isDisabled())
  await reopened.dismiss()
  commentsEnabled = false

  // Exercise the media viewer independently of the comment editor.
  const preview = page.getByRole('button', { name: '钓位现场照片，查看大图，第1项' })
  await preview.waitFor()
  const initialSignatures = photoSignatures
  await preview.click()
  const viewer = page.getByRole('dialog', { name: '预览钓位现场照片' })
  const fullPhoto = viewer.getByRole('img', { name: '第 1 张钓位现场照片' })
  await fullPhoto.waitFor()
  assert.equal(photoSignatures, initialSignatures, 'a fresh thumbnail URL is reused')
  const initialUrl = await fullPhoto.getAttribute('src')
  await viewer.getByRole('button', { name: '关闭预览' }).click()
  await viewer.waitFor({ state: 'hidden' })
  assert.equal(await preview.evaluate(el => document.activeElement === el), true, 'focus returns to the image')
  expiredPhotoTokens.add(new URL(initialUrl).searchParams.get('token'))
  await page.clock.setFixedTime(new Date(Date.now() + 65000))
  denyPhotoSignature = true
  await preview.click()
  await page.getByRole('alert').filter({ hasText: '图片预览失败，再次点击图片重试。' }).waitFor()
  assert.equal(await viewer.isVisible(), false, 'a denied signature stays on the spot')
  denyPhotoSignature = false
  await preview.click()
  await fullPhoto.waitFor()
  assert.equal(photoSignatures, initialSignatures + 1, 'preview refreshes the expired URL on retry')
  assert.notEqual(await fullPhoto.getAttribute('src'), initialUrl)
  await page.screenshot({path:output+'/preview-refreshed.png'})
  await viewer.getByRole('button', { name: '关闭预览' }).click()
  await viewer.waitFor({ state: 'hidden' })
  await page.clock.setFixedTime(new Date((await page.evaluate(() => Date.now())) + 65000))
  const response = Promise.withResolvers()
  heldPhotoSignature = response.promise
  const signing = page.waitForRequest(req => req.url().includes('/storage/v1/object/sign/') && req.method() === 'POST')
  await preview.click()
  const pendingSignature = await signing
  await page.getByRole('status').filter({ hasText: '正在打开图片…' }).waitFor()
  await page.goto(base + '/#/pages/post/detail?id=' + post.id)
  await page.locator('.post-card').waitFor()
  const lateSignature = page.waitForResponse(reply => reply.request() === pendingSignature)
  response.resolve()
  await lateSignature
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await viewer.isVisible(), false, 'a late signature cannot reopen a preview after leaving the spot')
  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await setH5TextScale(page, 24)
  const fishingGallery = spot
  fishingGallery.media = Array.from({ length: 3 }, () => {
    const id = randomUUID()
    return { ...uploaded, id, path: owner.id + '/' + id + '.jpg' }
  })
  const secondPhotoPath = '/storage/v1/object/sign/fishing-media/' + fishingGallery.media[1].path
  const thirdPhotoPath = '/storage/v1/object/sign/fishing-media/' + fishingGallery.media[2].path
  expireFirstPhotoToken.add(secondPhotoPath)
  expireFirstPhotoToken.add(thirdPhotoPath)
  await page.goto(base + '/#/pages/spot/detail?id=' + spot.id)
  await preview.click()
  await fullPhoto.waitFor()
  const firstGalleryUrl = await fullPhoto.getAttribute('src')
  const expiredSecond = photoTokens.get(secondPhotoPath)
  const expiredThird = photoTokens.get(thirdPhotoPath)
  assert.ok(expiredSecond && expiredThird)
  await page.clock.setFixedTime(new Date((await page.evaluate(() => Date.now())) + 65000))
  await viewer.getByRole('button', { name: '下一张' }).click()
  await viewer.getByRole('alert').filter({ hasText: '图片加载失败' }).waitFor()
  const signaturesBeforeSlideRetry = photoSignatures
  const retrySlide = viewer.getByRole('button', { name: '重试加载' })
  await page.screenshot({ path: output + '/preview-slide-expired-dark-320.png' })
  denyPhotoSignature = true
  const denied = page.waitForResponse(reply => new URL(reply.url()).pathname === secondPhotoPath && reply.status() === 403)
  await retrySlide.click()
  await denied
  await viewer.getByRole('alert').filter({ hasText: '图片加载失败' }).waitFor()
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === '重试加载')
  assert.equal(await viewer.isVisible(), true)
  denyPhotoSignature = false
  const releaseSlide = Promise.withResolvers()
  heldPhotoSignature = releaseSlide.promise
  const secondRetry = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === secondPhotoPath)
  await retrySlide.click()
  const pendingSecond = await secondRetry
  await viewer.getByRole('status').filter({ hasText: '正在重新加载…' }).waitFor()
  assert.equal(await retrySlide.isDisabled(), true)
  await page.screenshot({ path: output + '/preview-slide-refreshing-dark-320.png' })
  await viewer.getByRole('button', { name: '下一张' }).click()
  await viewer.getByRole('alert').filter({ hasText: '图片加载失败' }).waitFor()
  assert.equal(await retrySlide.isEnabled(), true, 'a previous slide does not block retry on the current slide')
  await retrySlide.click()
  const thirdImage = viewer.getByRole('img', { name: '第 3 张钓位现场照片' })
  await thirdImage.waitFor()
  await page.waitForFunction(() => document.activeElement?.classList.contains('mobile-image-viewer__stage'))
  assert.equal(photoSignatures, signaturesBeforeSlideRetry + 1, 'only the current slide is signed again')
  assert.notEqual(photoTokens.get(thirdPhotoPath), expiredThird)
  const lateSecond = page.waitForResponse(reply => reply.request() === pendingSecond)
  releaseSlide.resolve()
  await lateSecond
  assert.equal(await thirdImage.isVisible(), true, 'a late signature does not change the current slide')
  await page.screenshot({ path: output + '/preview-slide-recovered-dark-320.png' })
  await viewer.getByRole('button', { name: '上一张' }).click()
  await viewer.getByRole('alert').filter({ hasText: '图片加载失败' }).waitFor()
  await retrySlide.click()
  const secondImage = viewer.getByRole('img', { name: '第 2 张钓位现场照片' })
  await secondImage.waitFor()
  assert.notEqual(photoTokens.get(secondPhotoPath), expiredSecond)
  await viewer.getByRole('button', { name: '上一张' }).click()
  await fullPhoto.waitFor()
  assert.equal(await fullPhoto.getAttribute('src'), firstGalleryUrl, 'the previous slide keeps its source')
  await viewer.getByRole('button', { name: '关闭预览' }).click()
  await viewer.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: 'light' })
  await setH5TextScale(page, 16)
  failLikes=true
  await page.goto(base+'/#/pages/post/detail?id='+post.id)
  const { sheet: feed, dismiss: dismissPost } = await openWithSlowComments('post')
  await feed.getByText(first.body, {exact:true}).waitFor()
  assert.equal(await feed.getByRole('button', { name: /^回复/ }).count(), 0, 'existing comments stay read-only')
  await feed.getByRole('button', { name: /^点赞/ }).click()
  const retryLikes = feed.getByRole('button',{name:'重新读取点赞名单',exact:true})
  await retryLikes.waitFor()
  assert.ok((await retryLikes.boundingBox()).height >= 44, 'retry remains a full touch target')
  failLikes=false
  pendingLikes = Promise.withResolvers()
  try {
    await retryLikes.click()
    const placeholders = feed.locator('.discussion-likes__list .mobile-skeleton__icon')
    const avatar = placeholders.first()
    await avatar.waitFor()
    assert.equal(await placeholders.count(), Math.min(postLikers.length, 8))
    assert.ok(await avatar.evaluate(el => {
      const rect = el.getBoundingClientRect()
      const list = el.closest('.discussion-likes__list').getBoundingClientRect()
      return rect.top - list.top >= 12 && rect.width === 36 && parseFloat(getComputedStyle(el).borderRadius) >= 18
    }), 'likes keep a round avatar and clear the sheet header')
    await page.screenshot({ path: output + '/loading-likes.png' })
  } finally {
    pendingLikes.resolve()
  }
  await aligned(feed)
  const rosterScroll=feed.locator('.mobile-sheet__body .uni-scroll-view-scrollbar-hidden')
  await rosterScroll.evaluate(el=>{el.scrollTop=el.scrollHeight})
  await feed.getByRole('button',{name:'查看岸边钓友 18的主页'}).waitFor({state:'attached'})
  assert.equal(await feed.locator('.discussion-likes__row').count(), postLikers.length)
  await feed.getByRole('button', { name: /^评论/ }).click()
  await feed.getByText(first.body, {exact:true}).waitFor()
  const actions=page.locator('.post-card .discussion-action__icon')
  const positions=await actions.evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return r.y+r.height/2}))
  assert.equal(positions.length,3)
  assert.ok(Math.max(...positions)-Math.min(...positions)<1)
  await page.screenshot({path:output+'/feed-interaction.png'})
  await dismissPost()
  await page.goto(base+'/#/pages/notifications/index')
  await page.getByText(owner.nickname+'赞了你的动态',{exact:true}).waitFor()
  assert.equal(await page.locator('.inbox-row .discussion-avatar').count(),1)
  await page.screenshot({path:output+'/interaction-inbox.png'})
  await page.getByRole('button', { name: '通知设置', exact: true }).click()
  const preferences = page.getByRole('dialog', { name: '通知设置', exact: true })
  await preferences.getByText('点赞提醒', { exact: true }).waitFor()
  assert.equal(await preferences.getByRole('button', { name: /评论与回复/ }).getAttribute('aria-pressed'), 'true')
  const toggle = preferences.getByRole('button', { name: '点赞提醒', exact: true })
  const panelHeight = () => preferences.evaluate(panel => panel.offsetHeight)
  const initialHeight = await panelHeight()
  pendingPreference = Promise.withResolvers()
  try {
    await toggle.click()
    await toggle.getByText('保存中', { exact: true }).waitFor()
    assert.equal(await preferences.locator('.mobile-skeleton').count(), 0)
    assert.equal(await panelHeight(), initialHeight, 'saving a preference must not resize the sheet')
    await page.screenshot({ path: output + '/saving-preference.png' })
  } finally {
    pendingPreference.resolve()
  }
  await toggle.getByText('已关闭', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await preferences.waitFor({ state: 'hidden' })
  await page.goto(base + '/#/pages/home/index?tab=spots')
  const medals = page.locator('.spot-card__medal')
  await page.getByRole('img', {name:'第3名', exact:true}).waitFor()
  assert.deepEqual(await medals.allTextContents(), ['🥇','🥈','🥉'])
  for (const [index, name] of ['凤凰湖', '松林水库', '芦苇湾'].entries()) {
    const card = page.locator('.spot-card').nth(index)
    await card.getByRole('button', {name:'查看钓位：' + name, exact:true}).waitFor()
    assert.equal(await card.getByText('推荐', {exact:true}).count(), index < 2 ? 1 : 0)
  }
  assert.equal(await page.locator('.spot-card--prohibited .spot-card__medal').count(), 0)
  for (const [label, width, height, dark, scale] of [
    ['320',320,740,false,16], ['375',375,812,false,16], ['440',440,956,false,16],
    ['landscape',844,390,false,16], ['wide',1024,768,false,16], ['dark-large',320,812,true,24]
  ]) {
    await page.setViewportSize({width,height})
    await page.emulateMedia({colorScheme:dark ? 'dark' : 'light'})
    await setH5TextScale(page,scale)
    const positions = await medals.evaluateAll(items => items.map(item => {
      const medal = item.getBoundingClientRect()
      const tags = item.closest('.spot-card__tags').getBoundingClientRect()
      const header = item.closest('.spot-card__header').getBoundingClientRect()
      const type = item.nextElementSibling.getBoundingClientRect()
      const distance = item.closest('.spot-card__header').querySelector('.spot-card__distance').getBoundingClientRect()
      const mid = rect => rect.y + rect.height / 2
      const sameLine = Math.abs(mid(distance)-mid(medal)) < 1.5 && type.right < distance.left
      const nextLine = distance.top >= tags.bottom && Math.abs(distance.right-header.right) < 1
      return { aligned:Math.abs(tags.x-medal.x) < 1 && type.x >= medal.right + 4 &&
        Math.abs(mid(type)-mid(medal)) < 1 && (sameLine || nextLine),
        medal:medal.toJSON(), type:type.toJSON(), distance:distance.toJSON(), tags:tags.toJSON(), header:header.toJSON() }
    }))
    assert.ok(positions.every(row => row.aligned), label + ' medal alignment ' + JSON.stringify(positions.find(row => !row.aligned)))
    await page.screenshot({path:output+'/ranking-'+label+'.png'})
  }
  assert.deepEqual(blockedRequests, [], 'reading and editing drafts must not send comments or upload media')
  assert.deepEqual(errors, [])
  assert.deepEqual(alignmentIssues, [], 'the first avatar and nickname must share a centerline')
  console.log('PASS shared interaction sheets, comment switch, photo recovery, likes paging, inbox and ranking')
} catch (error) {
  if (page) {
    await page.screenshot({ path: output + '/failure.png' })
    console.error(errors, (await page.locator('body').innerText()).slice(-1200))
  }
  throw error
} finally {
  await browser.close()
}
