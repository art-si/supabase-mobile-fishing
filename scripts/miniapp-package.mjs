import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveMobileProRoot } from './mobile-pro.mjs'

const scripts = resolve(resolveMobileProRoot(), 'scripts')
const load = name => import(pathToFileURL(resolve(scripts, name)).href)
const { packageOwner, pageManifest, placeMiniappComponents } = await load('mobile-weixin-packages.mjs')
const { auditMiniapp: auditPackages, readBuildFiles } = await load('mobile-weixin-audit.mjs')
export { packageOwner, pageManifest, placeMiniappComponents, readBuildFiles }

// Local release budgets. The WeChat DevTools upload size is checked separately.
export const PACKAGE_BUDGET = 1800 * 1024
export const TOTAL_BUDGET = 10 * 1024 * 1024

export function auditMiniapp(files, sourceManifest, options = {}) {
  const result = auditPackages(files, sourceManifest, {
    packageBudget: options.packageBudget ?? PACKAGE_BUDGET,
    totalBudget: options.totalBudget ?? TOTAL_BUDGET
  })
  for (const path of files.keys()) {
    if (/(?:^|\/)water-index\//i.test(path) || /\.osm\.pbf$/i.test(path))
      result.issues.push(`Shoreline data must be served remotely: ${path}`)
  }
  return { ...result, passed: result.issues.length === 0 }
}
