import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { parse } from '@vue/compiler-sfc'
import { resolveMobileProRoot } from '../scripts/mobile-pro.mjs'

const runtime = process.env.HBUILDERX_ROOT
  ? resolve(process.env.HBUILDERX_ROOT, 'plugins/uniapp-cli-vite')
  : resolveMobileProRoot()
const { preprocess } = createRequire(resolve(runtime, 'package.json'))('@dcloudio/uni-cli-shared/lib/preprocess')

/** Apply platform expressions separately to each SFC language, as the compiler does. */
export function platformSfc(source: string, platform: Record<string, boolean>) {
  const { descriptor, errors } = parse(source)
  assert.deepEqual(errors, [])
  const context = {
    H5: false, APP: false, APP_PLUS: false, APP_HARMONY: false,
    APP_ANDROID: false, APP_IOS: false, MP_WEIXIN: false, VUE3_VAPOR: false,
    ...platform
  }
  const blocks = [descriptor.script, descriptor.scriptSetup, descriptor.template, ...descriptor.styles]
    .filter(block => block !== null)
    .sort((left, right) => right.loc.start.offset - left.loc.start.offset)
  for (const block of blocks) {
    const start = block.loc.start.offset, end = block.loc.end.offset
    assert.equal(source.slice(start, end), block.content)
    const type = block.type === 'template' ? 'html' : block.type === 'style' ? 'css' : 'js'
    source = source.slice(0, start) + preprocess(block.content, context, { type }) + source.slice(end)
  }
  return source
}
