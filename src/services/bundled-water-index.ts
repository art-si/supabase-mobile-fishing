// WeChat cannot read raw package JSON. The build embeds the same licensed index as H5.
declare const __FISHING_WATER_INDEX__: {
  manifest: unknown
  surfaces: unknown[]
  tiles: Record<string, number[]>
}
const { manifest, surfaces, tiles } = __FISHING_WATER_INDEX__

export function readBundledWaterIndex(path: string): unknown {
  if (path === 'manifest.json') return manifest
  const indices = tiles[path]
  if (Array.isArray(indices)) return indices.map(i => surfaces[i])
}
