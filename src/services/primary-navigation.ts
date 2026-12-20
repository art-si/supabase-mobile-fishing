export const homeTabs = ['feed', 'spots', 'mine'] as const
type HomeTab = (typeof homeTabs)[number]

export const reportsRoute = '/pages/water-report/index?tabbed=1'
// Reports has its own page stack. Match the in-place tabs' short crossfade.
let fadeReports = false
// #ifdef APP-ANDROID && VUE3-VAPOR
fadeReports = true
// #endif
export const reportEnter = fadeReports
  ? { animationType: 'fade-in', animationDuration: 220 } as const
  : { animationType: 'none' } as const
let requestedHomeTab: HomeTab | undefined

export function returnToHomeTab(value: string) {
  const tab = homeTabs.find((item) => item === value)
  if (!tab) return
  const url = `/pages/home/index?tab=${tab}`
  const previous = getCurrentPages().at(-2)
  if (previous?.route !== 'pages/home/index') {
    uni.redirectTo({ url })
    return
  }
  requestedHomeTab = tab
  uni.navigateBack({
    animationType: fadeReports ? 'fade-out' : undefined,
    animationDuration: fadeReports ? 200 : 0,
    fail: () => {
      requestedHomeTab = undefined
      uni.redirectTo({ url })
    }
  })
}

export function takeHomeTab() {
  const target = requestedHomeTab
  requestedHomeTab = undefined
  return target
}
