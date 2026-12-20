import { nextTick, ref, watch, type Ref } from 'vue'

// Reporter and reviewer each edit a single explanation in a sheet. The sheet
// owns keyboard avoidance. An invalid submission must not focus a later sheet.
export function useReportExplanation(open: Ref<boolean>) {
  const focus = ref(false)
  const keyboardHeight = ref(0)
  let session = 0
  watch(open, () => {
    session++
    focus.value = false
    keyboardHeight.value = 0
  }, { flush: 'sync' })

  async function focusExplanation() {
    const current = session
    focus.value = false
    await nextTick()
    if (open.value && session === current) focus.value = true
  }
  function reportKeyboard(height: number) {
    if (open.value) keyboardHeight.value = height
  }
  return { focus, focusExplanation, keyboardHeight, reportKeyboard }
}
