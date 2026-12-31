<script setup lang="ts">
import { computed, ref } from 'vue'
import MobileControlRow from '@mobile-core/components/MobileControlRow.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobileSelect from '@mobile-core/components/MobileSelect.vue'
import { weightUnitOptions } from '@/api/content/dictionaries'
import { changeWeightUnit, type WeightUnit } from '@/utils/content/catch-measurements'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'CatchWeightField' })
const props = defineProps<{
  field: string
  label: string
  inputLabel?: string
  error?: string
  disabled?: boolean
  noBottomSpace?: boolean
}>()
const value = defineModel<string>({ default: '' })
const unit = defineModel<WeightUnit>('unit', { default: 'kg' })
const localError = ref('')
const unitName = computed(() => (unit.value === 'jin' ? '斤' : 'kg'))
const selection = computed({
  get: () => unit.value,
  set: (next: string) => {
    if (props.disabled || (next !== 'kg' && next !== 'jin')) return
    try {
      const converted = changeWeightUnit(value.value, unit.value, next)
      unit.value = next
      value.value = converted
      localError.value = ''
    } catch (error) {
      localError.value = (error as Error).message
    }
  }
})
</script>
<template>
  <MobileControlRow :field-grow="1" :action-grow="1" :action-basis="128">
    <MobileField
      v-model="value"
      :field="field"
      :label="`${label}（${unitName}）`"
      :input-label="`${inputLabel || label}（${unitName}）`"
      inputmode="decimal"
      placeholder="选填"
      hint="未称重可留空"
      :maxlength="24"
      :disabled="disabled"
      :error="localError || error"
      :no-bottom-space="noBottomSpace"
      @update:model-value="localError = ''"
    />
    <template #action>
      <MobileField :field="`${field}-unit`" label="单位" :no-bottom-space="noBottomSpace">
        <MobileSelect
          v-model="selection"
          :clearable="false"
          :field="`${field}-unit`"
          :label="`${inputLabel || label}单位`"
          placeholder="选择单位"
          :options="weightUnitOptions"
          :disabled="disabled"
        />
      </MobileField>
    </template>
  </MobileControlRow>
</template>
