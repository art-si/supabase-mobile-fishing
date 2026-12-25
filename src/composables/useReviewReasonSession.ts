import { computed, ref, watch, type Ref } from 'vue'

/** Only the two reviewer forms start a fresh explanation after canceling. */
export function useReviewReasonSession(open: Ref<boolean>, reason: Ref<string>) {
  const revision = ref(0)
  const reasonSessions = computed(() => [revision.value])

  function beginReason(initial = '') {
    // #ifdef H5
    revision.value++
    // #endif
    reason.value = initial
  }

  function updateReason(session: number, value: string) {
    // #ifdef H5
    // Uni Web can emit input from the old textarea after it has blurred.
    if (!open.value || session !== revision.value) return
    // #endif
    reason.value = value
  }

  // #ifdef H5
  watch(open, visible => {
    if (!visible) reason.value = ''
  }, { flush: 'sync' })
  // #endif

  return { reasonSessions, beginReason, updateReason }
}
