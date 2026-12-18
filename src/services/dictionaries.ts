import { computed, shallowReactive } from 'vue'
import { parseWebDictionary, type WebDictionaryOption } from '@mobile-core/web-dictionary'
import { backendReady } from '@/config'
import * as presets from '@/domain/fishing-presets'
import { weightUnits } from '@/domain/catch-measurements'
import { audienceOptions as audiences } from '@/domain/rules'
import { reportCategories } from '@/domain/water-report'
import { request } from './http'
import { notificationSections } from '@/domain/notifications'

const fallback: Record<string, readonly WebDictionaryOption[]> = {
  feedFilter: [{ id: 'recommended', name: '推荐' }, { id: 'following', name: '关注' }, { id: 'city', name: '同城' }],
  mapSearchScope: [{ id: 'water', name: '水域' }, { id: 'all', name: '全部地点' }],
  reportSection: [{ id: 'publish', name: '举报指引' }, { id: 'records', name: '我的上报记录' }],
  reviewComparison: [{ id: 'proposal', name: '本次修改' }, { id: 'current', name: '当前版本' }],
  notificationSection: notificationSections.map(o => ({ id: o.value, name: o.label })),
  notificationReminder: [{ id: 'likes', name: '点赞提醒' }, { id: 'comments', name: '评论与回复' }],
  fishSpecies: presets.fishSpeciesOptions,
  fishingMethod: presets.fishingMethodOptions,
  fishingBait: presets.fishingBaitOptions,
  fishingAdditive: presets.fishingAdditiveOptions,
  experienceTopic: presets.experienceTopicOptions,
  waterType: ['自然水域', '水库', '钓场', '其他'].map(id => ({ id, name: id })),
  spotFee: ['未核实', '免费', '收费，出行前向经营方核实'].map(id => ({ id, name: id })),
  weightUnit: weightUnits,
  audience: audiences,
  waterReportCategory: reportCategories,
  postKind: [{ id: 'catch', name: '晒渔获' }, { id: 'experience', name: '分享心得' }],
  fishingStatus: [{ id: 'allowed', name: '可钓' }, { id: 'prohibited', name: '禁钓' }]
}
const choices = shallowReactive({ ...fallback })
const options = (code: string) => computed(() => choices[code]!)
const segments = (code: string) => computed(() => choices[code]!.map(o => ({ value: o.id, label: o.name })))

export const fishSpeciesOptions = options('fishSpecies')
export const fishingMethodOptions = options('fishingMethod')
export const fishingBaitOptions = options('fishingBait')
export const fishingAdditiveOptions = options('fishingAdditive')
export const experienceTopicOptions = options('experienceTopic')
export const waterTypeOptions = options('waterType')
export const feeOptions = options('spotFee')
export const weightUnitOptions = options('weightUnit')
export const audienceOptions = options('audience')
export const waterReportOptions = options('waterReportCategory')
export const postKindOptions = segments('postKind')
export const fishingStatusOptions = segments('fishingStatus')

export const feedFilters = segments('feedFilter')
export const searchScopes = segments('mapSearchScope')
export const comparisonOptions = segments('reviewComparison')
export const reportTabs = segments('reportSection')
export const notificationTabs = computed(() => choices.notificationSection!.map(({ id, name }) => ({
  value: id as typeof notificationSections[number]['value'], label: name
})))
export const reminderOptions = computed(() => choices.notificationReminder!.flatMap(({ id, name }) =>
  id === 'likes' || id === 'comments' ? [{ key: id as 'likes' | 'comments', label: name }] : []
))
export const waterFilters = computed(() => [
  { value: '', label: '全部' },
  ...waterTypeOptions.value.map(({ id, name }) => ({ value: id, label: name }))
])

let pending: Promise<void> | undefined
export function refreshDictionaries() {
  if (!backendReady || pending) return pending
  pending = request<unknown>('/rest/v1/rpc/fishing_dictionaries', { method: 'POST', data: {}, timeout: 8000 })
    .then(data => {
      if (!Array.isArray(data)) return
      for (const group of data) {
        if (!group || !Array.isArray(group.options)) continue
        const code = String(group.code)
        const items = group.options.filter((v: { status?: string }) => v?.status === '1')
        if (!Object.prototype.hasOwnProperty.call(fallback, code) || !items.length) continue
        const list = parseWebDictionary(items)
        // Closed enums control privacy, conversions and API payloads. Only labels and order vary.
        if (group.editable !== true && (fallback[code]!.length !== list.length ||
          !fallback[code]!.every(item => list.some(v => v.id === item.id)))) continue
        choices[code] = list
      }
    })
    .catch(() => {
      // Keep the last successful list, or the bundled options on a cold offline start.
    })
    .finally(() => { pending = undefined })
  return pending
}
