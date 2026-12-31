import assert from 'node:assert/strict'

export async function openCommentEditor(page) {
  const { sheet, enabled, footer } = await openInteractionSheet(page)
  assert.equal(enabled, true, 'the editing fixture must enable comments')
  await footer.click()
  await sheet.getByRole('textbox').waitFor()
  return sheet
}

// Mini-program automation sends component events because the sheet uses root-portal.
export async function openWechatComments(client, mode = 'read') {
  for (const step of ['open', mode, ...(mode === 'read' ? [] : ['editor'])]) {
    let ready = false
    for (let attempt = 0; attempt < 50 && !ready; attempt++) {
      ready = await client.evaluate(step => {
        const seen = new Set()
        function find(vm, name) {
          if (!vm || seen.has(vm)) return
          seen.add(vm)
          if ((vm.$options?.name || vm.$options?.__name) === name) return vm
          for (const child of vm.$children || []) {
            const match = find(child, name)
            if (match) return match
          }
        }
        const component = { open: 'DiscussionActions', read: 'DiscussionComment', reply: 'DiscussionComment',
          write: 'CommentsSheet', editor: 'MobileCommentComposer' }[step]
        const vm = find(getCurrentPages().at(-1)?.$vm, component)
        if (!vm) return false
        if (step === 'open') vm.$emit('comments')
        if (step === 'reply') {
          if (!vm.$props.canReply) return false
          vm.$emit('reply')
        }
        if (step === 'write') {
          if (!vm.$.setupState.enabled) return false
          vm.$.setupState.beginComment()
        }
        return true
      }, step)
      if (!ready) await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(ready, 'WeChat comment sheet did not reach ' + step)
  }
}

// A read-only discussion and a fully closed discussion have different empty states.
export async function openInteractionSheet(page, trigger = page.getByRole('button', { name: /^查看评论/ })) {
  await trigger.scrollIntoViewIfNeeded()
  const url = page.url()
  await trigger.focus()
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' &&
      new URL(r.url()).pathname === '/rest/v1/rpc/fishing_comment_access'),
    trigger.press('Enter')
  ])
  assert.ok(response.ok(), 'the comment permissions are available')
  const access = await response.json()
  for (const field of ['enabled', 'read', 'write', 'reply']) assert.equal(typeof access[field], 'boolean', field)
  const enabled = access.enabled && access.write
  const sheet = page.getByRole('dialog', { name: '评论', exact: true })
  const write = sheet.getByRole('button', { name: /写评论/ })
  const closed = sheet.getByText(access.enabled ? '当前仅可查看评论' : '评论区已关闭', { exact: true })
  const footer = enabled ? write : closed
  await footer.waitFor()
  assert.equal(await (enabled ? closed : write).count(), 0)
  if (!enabled || !access.reply) assert.equal(await sheet.getByRole('button', { name: /^回复/ }).count(), 0)
  const close = sheet.getByRole('button', { name: '关闭评论', exact: true })
  await close.and(page.locator(':focus')).waitFor()
  await close.click({ trial: true })
  assert.equal(page.url(), url, 'opening interactions must not navigate')
  assert.equal(await sheet.locator('input, textarea, [contenteditable=true]').count(), 0)
  assert.equal(await page.locator('.mobile-comment-composer, .discussion-composer .mobile-media-uploader').count(), 0)
  assert.ok(await close.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.width >= 44 && rect.height >= 44 && rect.top >= -1 && rect.bottom <= innerHeight + 1
  }), 'the close control stays reachable')
  return {
    sheet, enabled, footer,
    async dismiss() {
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'hidden' })
      await trigger.and(page.locator(':focus')).waitFor()
      assert.equal(page.url(), url)
    }
  }
}
