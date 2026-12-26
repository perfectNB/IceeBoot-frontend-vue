<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ field: string; days: number; editable: boolean }>()
const emit = defineEmits<{ change: [days: number] }>()
const { t } = useI18n()
const query = ref('')
function label(days: number) {
  return days ? t('agentMemory.keepDays', days) : t('agentMemory.keepIndefinitely')
}
const options = computed(() => {
  const input = query.value.trim()
  const presets = [...new Set([0, 7, 30, 90, props.days])].sort((a, b) => a - b)
  if (!input) return presets
  if (/^\d+$/.test(input)) {
    const days = Number(input)
    return days > 0 && days <= 3650 ? [days] : []
  }
  return presets.filter(days => label(days).toLowerCase().includes(input.toLowerCase()))
})
function filter(value: string) {
  query.value = value
}
</script>

<template>
  <el-select v-if="editable" :model-value="days" size="small" filterable default-first-option
    class="retention-select" :aria-label="field + ' · ' + t('agentMemory.retentionPeriod')"
    :filter-method="filter" @visible-change="filter('')" @update:model-value="emit('change', $event)">
    <el-option v-for="option in options" :key="option" :value="option" :label="label(option)" />
    <template #footer><span class="custom-hint">{{ t('agentMemory.customDaysHelp') }}</span></template>
  </el-select>
  <span v-else>{{ label(days) }}</span>
</template>

<style scoped>
.retention-select { width: 100%; min-width: 0; }
.retention-select :deep(.el-select__wrapper) { min-height: 30px; font-variant-numeric: tabular-nums; }
.custom-hint { display: block; max-width: 225px; font-size: 12px; line-height: 1.5; color: var(--el-text-color-secondary); }
</style>
