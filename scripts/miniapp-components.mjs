import { posix } from 'node:path'
import { packageOwner, pageManifest } from './miniapp-package.mjs'

const artifact = /\.(?:js|json|wxml|wxss|css)$/
const stem = (path) => path.replace(artifact, '')
const absolute = (path, ref) => posix.resolve('/', posix.dirname(path), ref).slice(1)

// Uni emits both require("../lib.js") and lazy component factories () => "../Widget.js".
// Keep their targets in sync with usingComponents, without rewriting arbitrary text.
function visitReferences(path, code, visit) {
  if (path.endsWith('.js'))
    return code.replace(
      /(\brequire\s*\(\s*|=>\s*)(['"])((?:\.{1,2}\/|\/)[^'"]+)\2/g,
      (match, prefix, quote, ref) =>
        prefix.startsWith('=>') && !ref.endsWith('.js')
          ? match
          : prefix + quote + visit(ref) + quote
    )
  if (path.endsWith('.json')) {
    const config = JSON.parse(code)
    let changed = false
    for (const [name, ref] of Object.entries(config.usingComponents ?? {})) {
      const next = visit(ref)
      if (next !== ref) {
        config.usingComponents[name] = next
        changed = true
      }
    }
    if (changed) return JSON.stringify(config, null, 2)
  }
  return code
}

// Resolve ownership from the compiled graph, after platform directives have removed
// unused imports. Components reached from the main bundle or two subpackages stay shared.
export function placeMiniappComponents(files) {
  const { roots } = pageManifest(JSON.parse(files.get('app.json')))
  const owners = new Map()
  const references = new Map()
  for (const [path, code] of files) {
    if (!/^(?:_mobile-core\/)?components\/.+\.json$/.test(path) || !JSON.parse(code).component)
      continue
    const id = stem(path)
    // Keep source maps and templates with their own relative resources in place.
    if (
      files.has(id + '.js.map') ||
      /@import|url\(/.test(files.get(id + '.wxss') ?? files.get(id + '.css') ?? '') ||
      /<(?:import|include|wxs)\b|\bsrc=['"]\./.test(files.get(id + '.wxml') ?? '')
    )
      continue
    owners.set(id, new Set())
  }
  for (const [path, code] of files) {
    if (!/\.(?:json|js)$/.test(path)) continue
    const from = stem(path)
    visitReferences(path, code, (ref) => {
      const target = stem(absolute(path, ref))
      if (owners.has(target)) {
        if (!references.has(from)) references.set(from, new Set())
        references.get(from).add(target)
      }
      return ref
    })
  }
  function mark(from, owner) {
    for (const id of references.get(from) ?? []) {
      const uses = owners.get(id)
      if (uses.has(owner)) continue
      uses.add(owner)
      mark(id, owner)
    }
  }
  for (const from of references.keys())
    if (!owners.has(from)) mark(from, packageOwner(from, roots))
  for (const [id, uses] of owners)
    if (!uses.size) mark(id, '__APP__')

  function destination(path) {
    const uses = owners.get(stem(path))
    if (uses?.size !== 1 || uses.has('__APP__')) return path
    return [...uses][0] + '/' + path
  }
  const changes = new Map()
  for (const [path, code] of files) {
    if (!artifact.test(path)) continue
    const next = destination(path)
    if (next !== path && files.has(next)) throw new Error('Component output collision: ' + next)
    if (next === path && !references.has(stem(path))) continue
    const content = visitReferences(path, code, (ref) => {
      const original = absolute(path, ref)
      const target = destination(original)
      if (next === path && target === original) return ref
      if (ref.startsWith('/')) return '/' + target
      const relative = posix.relative(posix.dirname(next), target)
      return relative.startsWith('.') ? relative : './' + relative
    })
    if (path !== next || code !== content) changes.set(path, { fileName: next, content })
  }
  return changes
}

/** @returns {import('vite').Plugin} */
export function miniappComponents() {
  return {
    name: 'fishing-miniapp-components',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const files = new Map()
        for (const [path, item] of Object.entries(bundle))
          if (artifact.test(path) || path.endsWith('.js.map'))
            files.set(path, item.type === 'chunk' ? item.code : Buffer.from(item.source).toString())
        const changes = placeMiniappComponents(files)
        for (const item of Object.values(bundle)) {
          if (item.type !== 'chunk') continue
          for (const imports of [item.imports, item.dynamicImports])
            for (const [i, path] of imports.entries())
              if (changes.has(path)) imports[i] = changes.get(path).fileName
        }
        for (const [path, { fileName, content }] of changes) {
          const item = bundle[path]
          if (item.type === 'chunk') item.code = content
          else item.source = content
          if (path === fileName) continue
          item.fileName = fileName
          bundle[fileName] = item
          delete bundle[path]
        }
      }
    }
  }
}
