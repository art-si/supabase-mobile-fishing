import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { applicationRoot, resolveMobileProRoot } from './mobile-pro.mjs'

const scripts = resolve(resolveMobileProRoot(), 'scripts')
// Older Pro versions copy the plugin without binding this app's Android key.
const map = await import(pathToFileURL(resolve(scripts, 'mobile-x-native-map.mjs')).href)
if (typeof map.prepareAndroidAmapKey !== 'function') {
  throw Error('当前 Pro 不支持 Android 高德 Key 注入。请将 MOBILE_PRO_ROOT 指向支持该功能的 Pro 主仓，或升级锁定的 Pro 版本。')
}

const { runMobileX } = await import(pathToFileURL(resolve(scripts, 'mobile-x.mjs')).href)
const report = await runMobileX(applicationRoot, ['build', 'app-android', ...process.argv.slice(2)])
if (report?.platform !== 'app-android' || report.compiler?.mode !== 'Vapor' || report.views?.target !== 'bytecode') {
  throw Error('本次 Android 导出未确认 Vapor 渲染字节码，请勿用于打包。')
}
if (!Array.isArray(report.nativePlugins) || !report.nativePlugins.includes('uni-map-amap')) {
  throw Error('本次 Android 导出缺少 uni-map-amap，请检查高德插件配置后重新构建。')
}
