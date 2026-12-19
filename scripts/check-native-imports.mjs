import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

// WebView can't resolve bare specifiers such as "..-node_modules-...js".
// Check the emitted files, since bundling succeeds even when tapping a lazy feature would fail.
const root = resolve(process.argv[2] || 'dist/build/h5', 'assets')
let count = 0
for (const file of readdirSync(root, { recursive: true })) {
  if (!file.endsWith('.js')) continue
  const path = resolve(root, file)
  const code = readFileSync(path, 'utf8')
  for (const [, url] of code.matchAll(/\bimport\(\s*["']([^"'\s]+\.js)["']\s*\)/g)) {
    if (!/^\.{1,2}\//.test(url) || !existsSync(resolve(dirname(path), url))) {
      throw new Error(`${file} 无法在应用内加载 ${url}`)
    }
    count++
  }
}
console.log(`已检查 ${count} 个应用内动态导入`)
