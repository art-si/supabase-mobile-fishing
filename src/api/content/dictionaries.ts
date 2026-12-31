import { computed, shallowReactive } from 'vue'
import { parseWebDictionary, type WebDictionaryOption } from '@mobile-core/web-dictionary'
import { backendReady } from '@/config/index'
import * as presets from '@/utils/content/fishing-presets'
import { weightUnits } from '@/utils/content/catch-measurements'
import { audienceOptions as audiences } from '@/utils/shared/rules'
import { reportCategories } from '@/utils/reports/water-report'
import { request } from '../http'
import { preferences, preferenceKeys } from '../../../supabase/functions/_shared/discovery-contract'
import { notificationSections } from '@/utils/account/notifications'

// These catalogues store user-selectable values. The remaining codes drive application logic.
const catalogues = {
  fishSpecies: presets.fishSpeciesOptions,
  fishingMethod: presets.fishingMethodOptions,
  fishingBait: presets.fishingBaitOptions,
  fishingAdditive: presets.fishingAdditiveOptions,
  experienceTopic: presets.experienceTopicOptions,
  waterType: ['自然水域', '水库', '钓场', '其他'].map(id => ({ id, name: id })),
  spotFee: ['未核实', '免费', '收费，出行前向经营方核实'].map(id => ({ id, name: id }))
}
const fallback: Record<string, readonly WebDictionaryOption[]> = {
  ...catalogues,
  spotTag: preferenceKeys.map(id => ({ id, name: preferences[id] })),
  zoneFeedback: [{id:'can_fish',name:'可以垂钓'}, {id:'cannot_fish',name:'仍需禁钓'}],
  feedFilter: [{ id: 'recommended', name: '推荐' }, { id: 'following', name: '关注' }, { id: 'city', name: '同城' }],
  mapSearchScope: [{ id: 'water', name: '水域' }, { id: 'all', name: '全部地点' }],
  reportSection: [{ id: 'publish', name: '举报指引' }, { id: 'records', name: '我的上报记录' }],
  reviewComparison: [{ id: 'proposal', name: '本次修改' }, { id: 'current', name: '当前版本' }],
  notificationSection: notificationSections.map(o => ({ id: o.value, name: o.label })),
  notificationReminder: [{ id: 'likes', name: '点赞提醒' }, { id: 'comments', name: '评论与回复' }],
  weightUnit: weightUnits,
  audience: audiences,
  waterReportCategory: reportCategories,
  postKind: [{ id: 'catch', name: '晒渔获' }, { id: 'experience', name: '分享心得' }],
  fishingStatus: [{ id: 'allowed', name: '可钓' }, { id: 'prohibited', name: '禁钓' }]
}
const choices = shallowReactive({ ...fallback })
const labels = shallowReactive(new Map<string, Map<string, string>>())
// Persist codes, resolve the latest names on read, including retired options on historical records.
export function optionLabel(code: string, value?: string | null, offline?: string) {
  if (!value) return ''
  const defaults = Object.prototype.hasOwnProperty.call(fallback, code) ? fallback[code] : undefined
  const name = (id: string) => labels.get(code)?.get(id) ?? defaults?.find(item => item.id === id)?.name
  return name(value) || offline || value.split('、').map(id => name(id) || id).join('、')
}
export const spotTags = computed(() => choices.spotTag!.map(({id,name}) => ({
  key: id as keyof typeof preferences, name
})))
export const zoneFeedbackOptions = computed(() => choices.zoneFeedback!.map(({id,name}) => ({
  value: id as 'can_fish' | 'cannot_fish', label: name
})))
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
        if (!group || typeof group.code !== 'string' || !Array.isArray(group.options)) continue
        const code = group.code
        const known = Object.prototype.hasOwnProperty.call(fallback, code)
        if (!known && !['fishingState', 'fishingDecision', 'fishingKind'].includes(code)) continue
        let all: WebDictionaryOption[], list: WebDictionaryOption[]
        try {
          all = parseWebDictionary(group.options)
          list = parseWebDictionary(group.options.filter((v: { status?: string }) => v?.status === '1'))
        } catch {
          // Keep this group's last usable labels without dropping independent updates.
          continue
        }
        if (!known) {
          labels.set(code, new Map(list.map(item => [item.id, item.name])))
          continue
        }
        // Closed enums control privacy, conversions and API payloads. Only labels and order vary.
        const editable = group.editable === true && Object.prototype.hasOwnProperty.call(catalogues, code)
        if (!editable && (fallback[code]!.length !== list.length ||
          !fallback[code]!.every(item => list.some(v => v.id === item.id)))) continue
        labels.set(code, new Map(all.map(item => [item.id, item.name])))
        choices[code] = list
      }
    })
    .catch(() => {
      // Keep the last successful list, or the bundled options on a cold offline start.
    })
    .finally(() => { pending = undefined })
  return pending
}
