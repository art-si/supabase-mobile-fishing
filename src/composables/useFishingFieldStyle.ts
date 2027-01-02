import { computed } from 'vue'
// #ifdef APP-ANDROID || APP-HARMONY
import { inject } from 'vue'
import { systemInsetsKey, useSystemInsets } from '@mobile-core/system-insets'
import { compactTypeTokens, useDisplaySettings } from '@mobile-core/display-settings'
import { nativeReadingMetrics } from '@mobile-core/native-style-tokens'
// #endif

/** Match grouped web forms without overriding the user's text size. */
export function useFishingFieldStyle() {
  // #ifdef APP-ANDROID || APP-HARMONY
  const insets = inject(systemInsetsKey, useSystemInsets, true)
  const display = useDisplaySettings()
  // #endif
  return computed((): Record<string, string> => {
    // #ifdef APP-ANDROID || APP-HARMONY
    const scale = display?.settings.scale
    const sizes = scale ? compactTypeTokens(scale, true) : nativeReadingMetrics(insets.value, false)
    return {
      '--mobile-field-label-size': sizes['--mobile-type-name'] || '14px',
      '--mobile-picker-value-size': sizes['--mobile-type-heading'] || '15px',
      '--mobile-field-label-line-height': '1.43',
      // #ifdef APP-ANDROID
      '--mobile-field-label-weight': '500',
      // #endif
      '--mobile-auth-field-inner-gap': '8px',
      '--mobile-field-inset': '19px',
      '--mobile-picker-inner-height': '46px'
    }
    // #endif
    // #ifndef APP-ANDROID || APP-HARMONY
    return {}
    // #endif
  })
}
