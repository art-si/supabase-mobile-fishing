import { defineStore } from 'pinia'
import { watch } from 'vue'
import { accountAppearance } from '@mobile-core/theme-presets'
import { displayForStorage, displayPalette } from '@mobile-core/display-settings'
import { refreshAppearance, useAppearancePreference } from '@mobile-core/appearance-preference'
import {
  DISPLAY_STORAGE_KEY,
  FISHING_SKINS,
  SKIN_STORAGE_KEY,
  fishingPalette,
  fishingThemeVars,
  validSkin,
  type FishingSkinId
} from '@/utils/account/appearance'

function activePalette(id: FishingSkinId, dark: boolean) {
  const base = fishingPalette(id, dark)
  const settings = displayForStorage(DISPLAY_STORAGE_KEY).settings
  const ownPreset = !settings.presetColor || settings.presetColor.toLowerCase() === fishingPalette(id, false).lake.toLowerCase()
  if (ownPreset && !settings.color && settings.style === '鲜明') {
    return dark && settings.black === '纯黑' ? { ...base, mist: '#000000' } : base
  }
  const tokens = displayPalette(settings, fishingPalette(id, false).lake, dark, true)
  const lake = tokens['--mobile-workspace-accent']!
  return {
    ...base, lake,
    lakeRgb: [1, 3, 5].map(i => parseInt(lake.slice(i, i + 2), 16)).join(', '),
    lakeSoft: tokens['--mobile-workspace-accent-surface']!,
    onLake: tokens['--mobile-workspace-on-accent']!,
    mist: tokens['--mobile-workspace-canvas']!, paper: tokens['--mobile-workspace-surface']!,
    ink: tokens['--mobile-workspace-ink']!, reed: tokens['--mobile-workspace-muted']!,
    line: tokens['--mobile-workspace-line']!
  }
}
function savedSkin() {
  try {
    return validSkin(uni.getStorageSync(SKIN_STORAGE_KEY))
  } catch {
    return 'lake' as const
  }
}
export const useAppearanceStore = defineStore('fishing-appearance', {
  state: () => ({ localSkin: savedSkin(), dark: useAppearancePreference().isDark.value, saveFailed: false }),
  getters: {
    skin: (state): FishingSkinId => {
      const seed = displayForStorage(DISPLAY_STORAGE_KEY).settings.presetColor.toLowerCase()
      return FISHING_SKINS.find(skin => skin.light.lake.toLowerCase() === seed)?.id ?? (accountAppearance.value ? 'lake' : state.localSkin)
    },
    palette(): ReturnType<typeof activePalette> { return activePalette(this.skin, this.dark) },
    markName(): string { return `fish-${this.skin}-${this.dark ? 'dark' : 'light'}` },
    name(): string { return FISHING_SKINS.find(skin => skin.id === this.skin)!.name },
    variables(): Record<string, string> { return fishingThemeVars(this.palette) }
  },
  actions: {
    select(skin: FishingSkinId) {
      if (accountAppearance.value) {
        this.saveFailed = false
        return
      }
      this.localSkin = validSkin(skin)
      try {
        uni.setStorageSync(SKIN_STORAGE_KEY, this.localSkin)
        this.saveFailed = false
      } catch {
        this.saveFailed = true
      }
    },
    refreshSystem() {
      void refreshAppearance('foreground')
    }
  }
})
let listening = false
export function watchSystemAppearance() {
  if (listening) return
  const theme = useAppearanceStore()
  watch(useAppearancePreference().isDark, dark => { theme.dark = dark }, { immediate: true, flush: 'sync' })
  listening = true
  // #ifdef H5
  const paintCanvas = () => {
    const palette = theme.palette
    document.documentElement.style.setProperty('--fishing-canvas', palette.mist)
    document.documentElement.style.setProperty('--fishing-foreground', palette.ink)
    document.documentElement.style.colorScheme = theme.dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.mist)
  }
  watch(() => theme.palette, paintCanvas, { immediate: true, flush: 'sync' })
  // #endif
}
