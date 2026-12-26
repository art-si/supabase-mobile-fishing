import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** A surface crossing tile boundaries only needs one copy in the WeChat main package. */
export function buildBundledWaterIndex(directory: string) {
  const read = (path: string) => JSON.parse(readFileSync(join(directory, path), 'utf8'))
  const manifest = read('manifest.json')
  if (!/^\d{8}T\d{6}Z$/.test(manifest?.version) || !Array.isArray(manifest.tiles)) {
    throw new Error('Invalid water index manifest')
  }
  const surfaces: unknown[] = []
  const positions = new Map<string, number>()
  const tiles: Record<string, number[]> = {}
  for (const key of manifest.tiles) {
    if (typeof key !== 'string' || !/^-?\d+_-?\d+$/.test(key)) throw new Error('Invalid water tile key')
    const path = `${manifest.version}/${key}.json`
    const rows = read(path)
    if (!Array.isArray(rows) || tiles[path]) throw new Error('Invalid or duplicate water tile: ' + path)
    tiles[path] = rows.map(row => {
      // Match the complete record. A shared OSM ID alone does not imply identical geometry.
      const content = JSON.stringify(row)
      const existing = positions.get(content)
      if (existing !== undefined) return existing
      positions.set(content, surfaces.length)
      return surfaces.push(row) - 1
    })
  }
  return { manifest, surfaces, tiles }
}
