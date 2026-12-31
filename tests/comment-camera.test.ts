import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { nativePicker } from './fixtures/native-media-picker'
import { userErrorText } from '../src/utils/account/user-errors'

function adapter(options: { mini?: boolean; vapor?: boolean } = {}) {
  let source = readFileSync(new URL('../src/utils/platform/media/comment-camera.ts', import.meta.url), 'utf8')
  source = source.replace(options.mini ? /\/\/ #ifndef MP-WEIXIN[\s\S]*?\/\/ #endif/g : /\/\/ #ifdef MP-WEIXIN[\s\S]*?\/\/ #endif/g, '')
  source = source.replace(options.vapor ? /\/\/ #ifndef APP && VUE3-VAPOR[\s\S]*?\/\/ #endif/g : /\/\/ #ifdef APP && VUE3-VAPOR[\s\S]*?\/\/ #endif/g, '')
  const exports: any = {}
  const picker = nativePicker()
  let page = { route: 'pages/post/Detail' }
  picker.setPage(page)
  const modules: Record<string, unknown> = {
    '@mobile-core/media-choose': { chooseMediaFiles: picker.choose }
  }
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, require: (id: string) => { assert.ok(id in modules, id); return modules[id] },
    uni: { chooseMedia() {} }, getCurrentPages: () => [page]
  })
  return {
    api: exports, picker,
    setPage(next: { route: string }) { page = next; picker.setPage(next) }
  }
}

test('plain H5 hides camera and defensively refuses capture without loading or invoking Camera', async () => {
  const state = adapter()
  assert.equal(state.api.canUseCamera(), false)
  await assert.rejects(state.api.chooseCommentCamera(), (error: any) => error.code === 'CAMERA_UNAVAILABLE')
  assert.equal(state.picker.calls.length, 0)
})

test('mini program camera delegates one image to the existing real chooseMedia adapter', async () => {
  const state = adapter({ mini: true })
  assert.equal(state.api.canUseCamera(), true)
  const pending = state.api.chooseCommentCamera()
  const [call] = state.picker.calls
  assert.equal(call.count, 1)
  assert.deepEqual(Array.from(call.mediaType), ['image'])
  assert.deepEqual(Array.from(call.sourceType), ['camera'])
  call.success({ tempFiles: [{ tempFilePath: 'wxfile://captured.jpg', fileType: 'image', size: 456 }] })
  assert.equal((await pending)[0].path, 'wxfile://captured.jpg')
  assert.equal(state.picker.session.preserveMediaPickerPage(), false)
})

test('Vapor app camera requests one image from the shared native picker', async () => {
  const state = adapter({ vapor: true })
  assert.equal(state.api.canUseCamera(), true)
  const pending = state.api.chooseCommentCamera()
  const [call] = state.picker.calls
  assert.equal(call.count, 1)
  assert.deepEqual(Array.from(call.mediaType), ['image'])
  assert.deepEqual(Array.from(call.sourceType), ['camera'])
  call.fail({ errMsg: 'chooseMedia:fail cancel' })
  assert.equal((await pending).length, 0)
  assert.equal(state.picker.session.preserveMediaPickerPage(), false)
})

test('Vapor camera failure recovery describes the camera and system, preserving Mini Program copy', async () => {
  for (const [errMsg, code] of [
    ['chooseMedia:fail permission denied', 'CAMERA_PERMISSION_DENIED'],
    ['chooseMedia:fail camera unavailable', 'CAMERA_CAPTURE_FAILED']
  ]) {
    const state = adapter({ vapor: true })
    const pending = state.api.chooseCommentCamera()
    state.picker.calls[0].fail({ errMsg })
    await assert.rejects(pending, (error: any) => error.code === code && !/微信|相册权限/.test(userErrorText(error)))
    assert.equal(state.picker.session.preserveMediaPickerPage(), false)
  }
})

test('mini camera shares the pending page with the album and consumes its return only once', async () => {
  const state = adapter({ mini: true })
  const { picker } = state
  const result = state.api.chooseCommentCamera()
  await assert.rejects(picker.choose(1, ['image'], 'album'), (error: any) => error.code === 'MEDIA_SELECTION_IN_PROGRESS')
  assert.equal(picker.calls.length, 1)
  picker.hide()
  assert.equal(picker.session.preserveMediaPickerPage(), true)
  picker.calls[0].success({ tempFiles: [{ tempFilePath: 'wxfile://captured.jpg', fileType: 'image', size: 456 }] })
  assert.equal((await result).length, 1)
  assert.equal(picker.session.resumeMediaPickerPage(), true)
  assert.equal(picker.session.resumeMediaPickerPage(), false)
  assert.equal(picker.listeners(), 0)
})

test('a replacement page can select while the previous page waits; late results stay on their owner', async () => {
  const state = adapter({ mini: true })
  const { picker } = state
  const first = state.api.chooseCommentCamera()
  picker.hide()
  state.setPage({ route: 'pages/post/Detail' })
  assert.equal(picker.session.preserveMediaPickerPage(), false)
  const current = state.api.chooseCommentCamera()
  picker.calls[0].success({ tempFiles: [{ tempFilePath: 'wxfile://old.jpg', fileType: 'image', size: 123 }] })
  assert.equal((await first).length, 0)
  picker.calls[1].fail({ errMsg: 'chooseMedia:fail authorize denied' })
  await assert.rejects(current, (error: any) => error.code === 'MEDIA_PERMISSION_DENIED' && /微信设置/.test(userErrorText(error)))
  assert.equal(picker.session.preserveMediaPickerPage(), false)
  assert.equal(picker.listeners(), 0)
})

test('comment albums keep count and kind filters and resume exactly once for either callback order', async () => {
  for (const showBeforeCallback of [false, true]) {
    const state = adapter({ mini: true })
    const { picker } = state
    const pending = state.api.chooseCommentMedia(4, ['image', 'video'], 'album')
    const [call] = picker.calls
    assert.equal(call.count, 4)
    assert.deepEqual(Array.from(call.mediaType), ['image', 'video'])
    assert.deepEqual(Array.from(call.sourceType), ['album'])
    assert.equal(picker.session.preserveMediaPickerPage(), true, 'page hide can precede app hide')
    picker.hide()
    if (showBeforeCallback) assert.equal(picker.session.resumeMediaPickerPage(), true)
    call.success({ tempFiles: [{ tempFilePath: 'wxfile://album.jpg', fileType: 'image', size: 100 }] })
    assert.equal((await pending)[0].path, 'wxfile://album.jpg')
    assert.equal(picker.session.resumeMediaPickerPage(), !showBeforeCallback)
    assert.equal(picker.session.resumeMediaPickerPage(), false)
    assert.equal(picker.listeners(), 0)
  }
})

test('returning from the album on a replacement page cannot append an image or suppress its refresh', async () => {
  const state = adapter({ mini: true })
  const { picker } = state
  const pending = state.api.chooseCommentMedia(1, ['image'], 'album')
  assert.equal(picker.session.preserveMediaPickerPage(), true)
  state.setPage({ route: 'pages/spot/Detail' })
  picker.calls[0].success({ tempFiles: [{ tempFilePath: 'wxfile://old.jpg', fileType: 'image', size: 100 }] })
  assert.equal((await pending).length, 0)
  assert.equal(picker.session.resumeMediaPickerPage(), false)
  assert.equal(picker.listeners(), 0)
})
