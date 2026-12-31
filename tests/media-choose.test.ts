import test from 'node:test'
import assert from 'node:assert/strict'
import { nativePicker } from './fixtures/native-media-picker'
import { userErrorText } from '../src/utils/account/user-errors'

test('native camera asks for exactly one image from the camera and retains genuine file metadata', async () => {
  const picker = nativePicker(), result = picker.choose(6, ['image', 'video'], 'camera'), call = picker.calls[0]
  assert.equal(call.count, 1)
  assert.deepEqual(Array.from(call.mediaType), ['image'])
  assert.deepEqual(Array.from(call.sourceType), ['camera'])
  call.success({ tempFiles: [{ tempFilePath: 'wxfile://captured.jpg', fileType: 'image', size: 1234 }] })
  const chosen = await result
  assert.equal(chosen.length, 1); assert.equal(chosen[0].path, 'wxfile://captured.jpg'); assert.equal(chosen[0].kind, 'image'); assert.equal(chosen[0].size, 1234)
})
test('native album keeps mixed image/video selection and real thumbnail path', async () => {
  const picker = nativePicker(), result = picker.choose(4, ['image', 'video'], 'album'), call = picker.calls[0]
  assert.equal(call.count, 4); assert.deepEqual(Array.from(call.sourceType), ['album']); assert.deepEqual(Array.from(call.mediaType), ['image', 'video'])
  call.success({ tempFiles: [{ tempFilePath: 'wxfile://clip.mp4', fileType: 'video', size: 3000, duration: 5, thumbTempFilePath: 'wxfile://real-frame.jpg' }] })
  const chosen = await result
  assert.equal(chosen[0].poster, 'wxfile://real-frame.jpg'); assert.equal(chosen[0].duration, 5); assert.equal(chosen[0].kind, 'video')
})
test('omitting source retains the existing combined chooser contract', async () => {
  const picker = nativePicker(), result = picker.choose(3), call = picker.calls[0]
  assert.deepEqual(Array.from(call.sourceType), ['album', 'camera']); assert.equal(call.count, 3)
  call.success({ tempFiles: [] }); assert.equal((await result).length, 0)
})
test('native chooser cancellation resolves empty without a visible error', async () => {
  const picker = nativePicker(), result = picker.choose(1, ['image'], 'camera')
  picker.calls[0].fail({ errMsg: 'chooseMedia:fail cancel' })
  assert.equal((await result).length, 0)
})

test('Harmony avatar uses the system image picker and reads the selected file size if needed', async () => {
  const picker = nativePicker(true)
  const pending = picker.chooseAvatar()
  const call = picker.calls[0]
  assert.equal(call.count, 1)
  assert.equal(call.albumMode, 'system')
  assert.deepEqual(Array.from(call.sourceType), ['album', 'camera'])
  assert.deepEqual(Array.from(call.sizeType), ['compressed'])
  call.success({ tempFilePaths: ['file:///data/storage/el2/base/haps/entry/cache/photo.jpg'] })
  const [photo] = await pending
  assert.equal(photo.path, 'file:///data/storage/el2/base/haps/entry/cache/photo.jpg')
  assert.equal(photo.size, 4321)
  assert.equal(photo.kind, 'image')
})

test('Harmony avatar separates native cancellation from permission failure', async () => {
  const picker = nativePicker(true)
  const cancelled = picker.chooseAvatar()
  picker.calls[0].fail({ errCode: 1101001 })
  assert.equal((await cancelled).length, 0)
  const denied = picker.chooseAvatar()
  picker.calls[1].fail({ errCode: 1101005 })
  await assert.rejects(denied, { code: 'MEDIA_PERMISSION_DENIED' })
  assert.equal(picker.listeners(), 0)
})
test('native permission/provider failure is distinguishable from user cancellation', async () => {
  const picker = nativePicker(), result = picker.choose(2, ['image', 'video'], 'album')
  picker.calls[0].fail({ errMsg: 'chooseMedia:fail authorize denied' })
  await assert.rejects(result, (error: any) => error.code === 'MEDIA_PERMISSION_DENIED' && error.nativeMessage.includes('authorize denied') && /微信设置/.test(userErrorText(error)))
})
test('provider and privacy errors retain their own recovery path', async () => {
  const picker = nativePicker()
  for (const [detail, code] of [
    ['chooseMedia:fail provider unavailable', 'MEDIA_SELECTION_FAILED'],
    ['chooseMedia:fail privacy authorization incomplete', 'MEDIA_PRIVACY_REQUIRED'],
    ['chooseMedia:fail api scope is not declared in the privacy agreement', 'MEDIA_PRIVACY_UNDECLARED']
  ]) {
    const pending = picker.choose(1, ['image'], 'album')
    picker.calls.at(-1).fail({ errMsg: detail, errCode: 112 })
    await assert.rejects(pending, (error: any) => error.code === code && error.nativeCode === 112 && !userErrorText(error).includes(detail))
    assert.equal(picker.listeners(), 0)
  }
})
test('no chooser opens without capacity or when a video-only consumer asks to take a photo', async () => {
  const picker = nativePicker()
  assert.equal((await picker.choose(0, ['image'], 'camera')).length, 0)
  assert.equal((await picker.choose(5, ['video'], 'camera')).length, 0)
  assert.equal(picker.calls.length, 0)
})
