import { shallowReactive } from 'vue'
import catalog from './data/cities.json'
import type { MobileCityOption } from '@mobile-core/city-options'
const current = shallowReactive<MobileCityOption[]>(catalog.slice())
export const cityOptions: readonly MobileCityOption[] = current

export function updateCityOptions(rows: { value: string; label: string; parentId: string; parentName: string }[]) {
  if (!rows.length || rows.some(c => !c.value || !c.label || !c.parentId || !c.parentName)) return
  const cities = rows.map(c => ({ id: c.value, name: c.label, provinceId: c.parentId, province: c.parentName }))
  if (cities.length === current.length && cities.every((city, i) => {
    const old = current[i]
    return old && old.id === city.id && old.name === city.name && old.provinceId === city.provinceId && old.province === city.province
  })) return
  current.splice(0, current.length, ...cities)
}
const normalize = (name: string) => name.trim().replace(/市$/, '')
export function cityOption(name: string) {
  const value = name.trim()
  return cityOptions.find(city => city.name === value) || cityOptions.find(city => normalize(city.name) === normalize(value))
}
