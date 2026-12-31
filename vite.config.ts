import { defineConfig, loadEnv, type ModuleNode, type ResolvedConfig } from 'vite'
import getPort, { portNumbers } from 'get-port'
import { loadMobilePro } from 'supabase-mobile-pro/scripts/consumer.mjs'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { FISHING_SKINS, SKIN_STORAGE_KEY } from './src/utils/account/appearance.ts'
import { amapProxy } from './scripts/amap-proxy.ts'
import { miniappComponents } from './scripts/miniapp-components.mjs'
import { buildBundledWaterIndex } from './scripts/bundled-water-index.ts'
import project from './src/config/project.json'

const applicationRoot = import.meta.dirname

export default defineConfig(async ({ mode, isPreview }) => {
  const env = loadEnv(mode, applicationRoot, 'VITE_')
  for (const [name, value] of Object.entries(env)) {
    if (value && /(?:SECRET|SERVICE_ROLE|PASSWORD|ACCESS_TOKEN|PRIVATE_KEY|SECURITY_JS_CODE|WEB_SERVICE_KEY)/.test(name))
      throw new Error(`${name} 是服务端配置，不能通过 VITE_* 发布到客户端。`)
  }
  const key = env.VITE_SUPABASE_KEY?.trim()
  if (key && !key.startsWith('sb_publishable_')) {
    let role: string | undefined
    try {
      role = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()).role
    } catch {
      /* redacted */
    }
    if (role !== 'anon')
      throw new Error('客户端只能使用 publishable / anon key，不能使用服务器密钥。')
  }
  const { createMobileViteConfig } = await loadMobilePro(import.meta.dirname)
  const mobileConfig = createMobileViteConfig(import.meta.dirname)
  const serverEnv = loadEnv(mode, applicationRoot, 'AMAP_')
  mobileConfig.plugins.push({
    name: 'mobile-h5-port',
    apply: 'serve',
    async configResolved(config: ResolvedConfig) {
      const server = isPreview ? config.preview : config.server
      const start = server.port
      // Keep Vite's or the caller's starting point; check all local addresses, not just the wildcard bind.
      if (start && !server.strictPort) server.port = await getPort({ port: start < 1024 ? start : portNumbers(start, 65535) })
      if (!isPreview && process.env.UNI_PLATFORM === 'h5' && server.port) {
        // Different H5 servers in one checkout must not overwrite each other's optimized dependencies.
        config.cacheDir = resolve(config.cacheDir, `h5-${server.port}`)
      }
    }
  })
  mobileConfig.plugins.push(
    amapProxy(env.VITE_AMAP_KEY || '', serverEnv.AMAP_SECURITY_JS_CODE || '')
  )
  if (process.env.UNI_PLATFORM === 'mp-weixin') mobileConfig.plugins.push(miniappComponents())
  if (process.env.UNI_PLATFORM === 'h5') {
    mobileConfig.plugins.push({
      name: 'fishing-h5-chunks',
      apply: 'build',
      enforce: 'post',
      outputOptions(options) {
        // Uni derives names like "..-node_modules-..." for lazy plugins. These become
        // bare import specifiers in the WebView, so the native call never starts.
        return { ...options, chunkFileNames: 'assets/chunk-[hash].js' }
      }
    })
    mobileConfig.plugins.push({
      name: 'fishing-map-service-worker',
      generateBundle() {
        const fileName = 'amap-service-worker.js'
        const worker = readFileSync(resolve(applicationRoot, 'src/utils/platform/map', fileName), 'utf8')
        const source = `const projectOrigin = ${JSON.stringify(project.supabaseUrl)}\n${worker}`
        this.emitFile({ type: 'asset', fileName, source })
      }
    })
    // Pinia survives Vue HMR, but replacing these modules creates new session refs.
    // Reload together so the signed-in UI and request credentials share one instance.
    mobileConfig.plugins.push({
      name: 'fishing-auth-session-reload',
      apply: 'serve',
      handleHotUpdate({ file, server, modules, timestamp }) {
        const ownsSession = (file: string) =>
          /\/src\/(api\/account\/session|utils\/auth\/native-credentials|stores\/auth|config\/index)\.ts$/.test(
            file.replaceAll('\\', '/')
          )
        const pending = [...modules],
          visited = new Set<ModuleNode>()
        let reload = ownsSession(file)
        while (!reload && pending.length) {
          const module = pending.pop()!
          if (visited.has(module)) continue
          visited.add(module)
          reload = ownsSession(module.file || '')
          pending.push(...module.importers)
        }
        if (reload) {
          const invalidated = new Set<ModuleNode>()
          for (const module of modules)
            server.moduleGraph.invalidateModule(module, invalidated, timestamp, true)
          server.ws.send({ type: 'full-reload' })
          return []
        }
      }
    })
    // App-owned boot artwork replaces the marker before Pro's default boot hook runs.
    mobileConfig.plugins.push({
      name: 'fishing-brand-boot',
      transformIndexHtml: {
        order: 'pre',
        handler(html: string) {
          const marker = '<!-- mobile-boot -->'
          if (!html.includes(marker)) return
          const read = (file: string) => readFileSync(resolve(applicationRoot, file), 'utf8')
          const paint = (palette: (typeof FISHING_SKINS)[number]['light']) =>
            `--lake:${palette.lake};--mist:${palette.mist};--ink:${palette.ink};--reed:${palette.reed};--on-lake:${palette.onLake};`
          const skins = FISHING_SKINS.map(
            (skin) => `.fishing-boot[data-skin="${skin.id}"]{${paint(skin.light)}}`
          ).join('')
          const darkSkins = FISHING_SKINS.map(
            (skin) => `.fishing-boot[data-skin="${skin.id}"]{${paint(skin.dark)}}`
          ).join('')
          const fish = read('assets/brand/fish-symbol.svg')
            .replace('style="color:#0f6b5b"', 'class="fish-mark__vector" aria-hidden="true"')
            .replace('id="fish-tail"', 'id="fish-tail" class="fish-mark__tail"')
          const boot = read('src/assets/brand/h5-boot.html').replace(
            '<!-- fishing-fish-symbol -->',
            () => fish
          )
          return {
            html: html.replace(marker, () => boot),
            tags: [
              {
                tag: 'style',
                children:
                  read('src/styles/fish-identity.css') +
                  read('src/styles/h5-boot.css') +
                  skins +
                  `@media(prefers-color-scheme:dark){${darkSkins}}`,
                injectTo: 'head' as const
              },
              {
                tag: 'script',
                children: `try{var saved=JSON.parse(localStorage.getItem(${JSON.stringify(SKIN_STORAGE_KEY)})||'null');var skin=typeof saved==='string'?saved:saved&&saved.data;if(${JSON.stringify(FISHING_SKINS.map((skin) => skin.id))}.includes(skin))document.querySelector('.fishing-boot').setAttribute('data-skin',skin)}catch{}`,
                injectTo: 'body' as const
              }
            ]
          }
        }
      }
    })
  }
  return {
    ...mobileConfig,
    define: {
      ...mobileConfig.define,
      ...(process.env.UNI_PLATFORM === 'mp-weixin' ? {
        __FISHING_WATER_INDEX__: JSON.stringify(
          buildBundledWaterIndex(resolve(applicationRoot, 'src/static/web/water-index'))
        )
      } : {}),
      __FISHING_SUPABASE_URL__: JSON.stringify((env.VITE_SUPABASE_URL || project.supabaseUrl).replace(/\/$/, ''))
    },
    // Pin/prebundle both runtime packages: Uni's dev optimizer externalizes the nested import.
    ...(process.env.UNI_PLATFORM === 'h5'
      ? {
          optimizeDeps: { include: ['@supabase/realtime-js', '@supabase/phoenix'] }
        }
      : {})
  }
})
