import { watch } from 'vue'
import { onHide, onReachBottom, onShow, onUnload } from '@dcloudio/uni-app'
import { useCursorList } from '@mobile-core/cursor-list'
import { useAuthStore } from '@/stores/auth'
import { errorText } from '@/utils/shared/rules'
import { isTransientRequestError } from '@/api/http'
import { useListRefresh } from '../lists/useListRefresh'

export function useReviewQueue<Row, Cursor>(
  read: (cursor: Cursor | null) => Promise<{ items: Row[]; next: Cursor | null }>,
  key: (item: Row) => string
) {
  const auth = useAuthStore()
  let visible = false
  const canRead = () => visible && auth.signedIn
  const list = useCursorList({ read, key, canRead, retryable: isTransientRequestError, explain: errorText })
  function reload() {
    list.clear()
    if (canRead()) void list.load()
  }
  function hide() {
    visible = false
    list.clear()
  }
  watch(() => auth.context, reload, { flush: 'sync' })
  onShow(() => { visible = true; reload() })
  onHide(hide)
  onUnload(hide)
  // H5 uses the visible footer. Reach-bottom events may belong to a cached web route.
  // #ifndef H5
  onReachBottom(() => { void list.requestMore(true) })
  // #endif
  useListRefresh(() => list.load(false, true), canRead)
  return { ...list, auth, reload }
}
