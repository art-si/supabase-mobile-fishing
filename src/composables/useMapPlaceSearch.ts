import { computed, ref, shallowRef } from 'vue'
import { mapSuggestionAddress } from '@/utils/map/map'
import { createLatestRequest } from '@mobile-core/latest-request'
import { errorText, validCoordinates } from '@/utils/shared/rules'
import type { PlaceSuggestion, searchPlaces, suggestPlaces } from '@/utils/platform/map/amap'

type Mode = 'place' | 'water' | 'exact'
type Search = { keyword: string; mode: Mode }
type Provider = { searchPlaces: typeof searchPlaces; suggestPlaces: typeof suggestPlaces }

/** Own only explicit text searches. Foreground recovery must never replay a GPS request or a map selection. */
export function useMapPlaceSearch(provider: Provider) {
  const requests = createLatestRequest()
  const results = shallowRef<PlaceSuggestion[]>([])
  const searchLoading = ref(false), searchError = ref(''), searchHint = ref('')
  const landmark = ref(false), allowAutoPreview = ref(true)
  const suggestions = computed(() => results.value.map(p => ({
    id: p.id, label: p.name, description: [landmark.value ? '相关地点' : '', mapSuggestionAddress(p, results.value)].filter(Boolean).join(' · ')
  })))
  let active = false
  let pending: Search | undefined

  function dismiss() {
    requests.invalidate()
    pending = undefined
    searchLoading.value = false
    searchError.value = ''
    searchHint.value = ''
    landmark.value = false
    results.value = []
  }

  async function run(keyword: string, mode: Mode, recovering = false) {
    dismiss()
    keyword = keyword.trim()
    if (!keyword) return
    pending = { keyword, mode }
    allowAutoPreview.value = !recovering
    if (!active) return
    const current = requests.snapshot()
    searchLoading.value = true
    try {
      const water = mode === 'water'
      const found = mode === 'place' ? [] : await provider.searchPlaces(keyword, water)
      if (!current()) return
      const places: PlaceSuggestion[] = []
      for (const p of found) {
        const longitude = p.location?.getLng(), latitude = p.location?.getLat()
        if (!validCoordinates(longitude, latitude)) continue
        places.push({ id: p.id, name: p.name, longitude, latitude,
          address: [p.cityname, p.adname, typeof p.address === 'string' ? p.address : ''].filter(Boolean).join(' · ') })
      }
      const fallback = !places.length && mode !== 'exact'
      const list = fallback ? await provider.suggestPlaces(keyword) : places
      if (!current()) return
      landmark.value = water && fallback && !!list.length
      results.value = list
      if (!list.length) searchHint.value = '没有找到地点，试试附近的桥、公园或补充城市名。'
      else if (landmark.value) searchHint.value = '未找到同名水域，以下是相关地点。'
    } catch (cause) {
      if (current()) searchError.value = errorText(cause)
    } finally {
      if (current()) {
        pending = undefined
        searchLoading.value = false
      }
    }
  }

  function beginSelection() {
    pending = undefined
    searchLoading.value = false
    const current = requests.start()
    return () => active && current()
  }

  function suspend() {
    active = false
    requests.invalidate()
    searchLoading.value = false
  }

  function resume() {
    if (active) return
    active = true
    if (pending) return run(pending.keyword, pending.mode, true)
  }

  return { results, suggestions, allowAutoPreview, searchLoading, searchError, searchHint, run, dismiss, beginSelection, suspend, resume }
}
