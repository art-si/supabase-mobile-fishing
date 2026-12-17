import { loadEnv } from 'vite'
import { createAmapService } from './amap-proxy.ts'

// Loaded in the local workbench server only. Keep the proxy on Fishing's
// own origin and use its own development environment and request limits.
export function createLocalService(directory) {
  const env = loadEnv('development', directory, ['VITE_AMAP_KEY', 'AMAP_SECURITY_JS_CODE'])
  return createAmapService(
    env.VITE_AMAP_KEY || '',
    env.AMAP_SECURITY_JS_CODE || '',
    new Set(['fishing.workspace.localhost'])
  )
}
