import { defineStore } from 'pinia'
// #ifdef H5
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
// #endif
import { systemIsDark, watchSystemTheme } from '@mobile-core/system-appearance'
import {
  FISHING_SKINS,
  SKIN_STORAGE_KEY,
  fishingPalette,
  fishingThemeVars,
  validSkin,
  type FishingSkinId
} from '@/domain/appearance'

function savedSkin() {
  try {
    return validSkin(uni.getStorageSync(SKIN_STORAGE_KEY))
  } catch {
    return 'lake' as const
  }
}
export const useAppearanceStore = defineStore('fishing-appearance', {
  state: () => ({ skin: savedSkin(), dark: systemIsDark(), saveFailed: false }),
  getters: {
    palette: (state) => fishingPalette(state.skin, state.dark),
    markName: (state) => `fish-${state.skin}-${state.dark ? 'dark' : 'light'}`,
    name: (state) => FISHING_SKINS.find((skin) => skin.id === state.skin)!.name,
    variables: (state) => fishingThemeVars(fishingPalette(state.skin, state.dark))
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
      this.dark = systemIsDark()
    }
  }
})
let listening = false
export function watchSystemAppearance() {
  if (listening) return
  const theme = useAppearanceStore()
  watchSystemTheme(() => theme.refreshSystem())
  listening = true
  // #ifdef H5
  let lastDark: boolean | undefined
  const paintCanvas = () => {
    const palette = theme.palette
    document.documentElement.style.setProperty('--fishing-canvas', palette.mist)
    document.documentElement.style.setProperty('--fishing-foreground', palette.ink)
    document.documentElement.style.colorScheme = theme.dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.mist)
    if (window.self === window.top && Capacitor.getPlatform() === 'android' && theme.dark !== lastDark) {
      lastDark = theme.dark
      // Capacitor 8 otherwise keeps the launch-time icon color after a system theme change.
      void SystemBars.setStyle({ style: theme.dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
        .catch(() => { lastDark = undefined })
    }
  }
  theme.$subscribe(paintCanvas, { detached: true, flush: 'sync' })
  paintCanvas()
  // #endif
}
