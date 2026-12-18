import { computed, shallowReactive } from 'vue'
import { parseWebDictionary, type WebDictionaryOption } from '@mobile-core/web-dictionary'
import { backendReady } from '@/config'
import * as presets from '@/domain/fishing-presets'
import { weightUnits } from '@/domain/catch-measurements'
import { audienceOptions as audiences } from '@/domain/rules'
import { reportCategories } from '@/domain/water-report'
import { updateCityOptions } from '@/domain/cities'
import { request } from './http'

const fallback: Record<string, readonly WebDictionaryOption[]> = {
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
        if (code === 'fishingCity') {
          updateCityOptions(items)
          continue
        }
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
