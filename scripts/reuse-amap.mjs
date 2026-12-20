// Explicit, local-only migration of the owner's existing Pro map configuration.
// Never print credentials or copy unrelated (especially Auth/SMS) variables.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('../', import.meta.url)))
// In Pro, Fishing and Driver are siblings. Standalone clones sit next to Pro.
const modules = basename(dirname(root)) === 'modules' && existsSync(resolve(root, '../../scripts/mobile-cli.mjs'))
  ? dirname(root)
  : resolve(root, '../supabase-mobile-pro/modules')
const source = resolve(modules, 'supabase-mobile-tms-driver/.env.local')
const target = resolve(root, '.env.local')
let content = readFileSync(target, 'utf8')
const current = parseEnv(content)
const names = ['VITE_AMAP_KEY', 'AMAP_SECURITY_JS_CODE']
const configured = names.filter(name => current[name]?.trim())
if (configured.length === names.length && current.VITE_AMAP_SERVICE_HOST?.trim()) {
  console.log('Fishing already has a map key and security code. No files changed.')
  process.exit(0)
}
const values = {}
if (configured.length !== names.length) {
  if (!existsSync(source)) throw new Error('Pro Driver local map configuration is missing; no files changed')
  const incoming = parseEnv(readFileSync(source, 'utf8'))
  values.VITE_AMAP_KEY = incoming.VITE_AMAP_KEY
  values.AMAP_SECURITY_JS_CODE = incoming.VITE_AMAP_SECURITY_JS_CODE
  if (Object.values(values).some((value) => !/^[a-f0-9]{32}$/i.test(value || '')))
    throw new Error('Pro map configuration is missing or invalid; no files changed')
  if (configured.some(name => current[name].trim() !== values[name]))
    throw new Error('Existing Fishing map configuration does not match the Pro pair; no files changed')
}
// Keep an explicitly configured production proxy. Relative proxy works in Vite dev/preview.
if (!current.VITE_AMAP_SERVICE_HOST?.trim()) values.VITE_AMAP_SERVICE_HOST = '/_AMapService'
const newline = content.includes('\r\n') ? '\r\n' : '\n'
for (const [name, value] of Object.entries(values)) {
  if (configured.includes(name)) continue
  const line = `${name}=${value}`
  const pattern = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=.*$`, 'm')
  content = pattern.test(content)
    ? content.replace(pattern, () => line)
    : content + (content && !content.endsWith('\n') ? newline : '') + line + newline
}
const updated = parseEnv(content)
if (Object.entries(values).some(([name, value]) => updated[name]?.trim() !== value))
  throw new Error('Could not safely fill local map configuration; no files changed')
// Mechanical env migration. No source credentials are ever inserted into tracked code.
writeFileSync(target, content)
console.log(
  'Reused Pro JS Key + server-only security code. Auth/SMS config unchanged. Values withheld.'
)
