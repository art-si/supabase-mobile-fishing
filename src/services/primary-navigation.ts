export const homeTabs = ['feed', 'spots', 'mine'] as const
type HomeTab = (typeof homeTabs)[number]

export const reportsRoute = '/pages/water-report/index?tabbed=1'
// The shared tab transition moves the content, including this separate route.
export const reportEnter = { animationType: 'none' } as const
let requestedHomeTab: HomeTab | undefined

export function returnToHomeTab(value: string) {
  const tab = homeTabs.find((item) => item === value)
  if (!tab) return
  const url = `/pages/home/index?tab=${tab}`
  const stack = getCurrentPages()
  const previous = stack.at(-2)
  if (previous?.route !== 'pages/home/index') {
    uni.redirectTo({ url })
    return
  }
  requestedHomeTab = tab
  uni.navigateBack({
    animationType: stack.at(-1)?.route === 'pages/water-report/index' ? 'none' : undefined,
    animationDuration: 0,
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
