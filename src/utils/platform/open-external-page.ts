// #ifdef APP && VUE3-VAPOR
import { openNativeWebsite } from '@mobile-core/external-links'
// #endif

export async function openExternalPage(url: string): Promise<'opened' | 'copied'> {
  // #ifdef APP && VUE3-VAPOR
  await openNativeWebsite(url)
  return 'opened'
  // #endif
  // #ifdef H5
  window.open(url, '_blank', 'noopener,noreferrer')
  return 'opened'
  // #endif
  // #ifndef H5
  await new Promise<void>((resolve, reject) => uni.setClipboardData({
    data: url, showToast: false, success: () => resolve(), fail: reject
  }))
  return 'copied'
  // #endif
}
