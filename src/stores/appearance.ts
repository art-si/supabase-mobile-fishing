import { defineStore } from 'pinia'
// #ifdef H5
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
// #endif
import { watch } from 'vue'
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
} from '@/domain/appearance'

function activePalette(id: FishingSkinId, dark: boolean) {
  const base = fishingPalette(id, dark)
  const settings = displayForStorage(DISPLAY_STORAGE_KEY).settings
  if (!settings.color && settings.style === '鲜明') {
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
  state: () => ({ skin: savedSkin(), dark: useAppearancePreference().isDark.value, saveFailed: false }),
  getters: {
    palette: (state) => activePalette(state.skin, state.dark),
    markName: (state) => `fish-${state.skin}-${state.dark ? 'dark' : 'light'}`,
    name: (state) => FISHING_SKINS.find((skin) => skin.id === state.skin)!.name,
    variables(): Record<string, string> { return fishingThemeVars(this.palette) }
  },
  actions: {
    select(skin: FishingSkinId) {
      this.skin = validSkin(skin)
      try {
        uni.setStorageSync(SKIN_STORAGE_KEY, this.skin)
        this.saveFailed = false
      } catch {
        this.saveFailed = true
      }
    },
    refreshSystem() {
      void refreshAppearance()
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
  const android = window.self === window.top && Capacitor.getPlatform() === 'android'
  document.documentElement.classList.toggle('fishing-android', android)
  let lastDark: boolean | undefined
  const paintCanvas = () => {
    const palette = theme.palette
    document.documentElement.style.setProperty('--fishing-canvas', palette.mist)
    document.documentElement.style.setProperty('--fishing-foreground', palette.ink)
    document.documentElement.style.colorScheme = theme.dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.mist)
    if (android && theme.dark !== lastDark) {
      lastDark = theme.dark
      // Capacitor 8 otherwise keeps the launch-time icon color after a system theme change.
      void SystemBars.setStyle({ style: theme.dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
        .catch(() => { lastDark = undefined })
    }
  }
  watch(() => theme.palette, paintCanvas, { immediate: true, flush: 'sync' })
  // #endif
}
