<script setup lang="ts">
import type { UsageRow } from '@/api/agentConsole'
import { costText, reportedTokens, totalTokens } from '@/utils/agent-usage'
defineProps<{ rows: UsageRow[]; daily?: boolean; agent?: boolean }>()
</script>
<template>
  <div class="table-scroll">
    <table>
      <caption>{{ daily ? '按日汇总' : agent ? '按智能体汇总' : '按模型汇总' }}</caption>
      <thead><tr><th>{{ daily ? '日期' : agent ? '智能体' : '模型 / 供应商' }}</th><th>{{ $t('workbench.input') }}</th><th>{{ $t('workbench.cacheHits') }}</th><th>{{ $t('workbench.usage.cacheWrites') }}</th><th>{{ $t('workbench.output') }}</th><th>{{ $t('workbench.usage.total') }}</th><th>{{ $t('workbench.usage.estimatedCost') }}</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.agentId ?? JSON.stringify([row.label, row.provider])">
          <th scope="row">{{ agent ? row.agentName || row.label : row.label }}<small v-if="agent && row.agentName">{{ row.label }}</small><small v-if="!daily && !agent">{{ row.provider || '供应商未记录' }}</small></th>
          <td>{{ reportedTokens(row, row.inputTokens) }}</td><td>{{ reportedTokens(row, row.cachedTokens) }}</td>
          <td>{{ reportedTokens(row, row.cacheWriteTokens) }}</td><td>{{ reportedTokens(row, row.outputTokens) }}</td>
          <td>{{ reportedTokens(row, totalTokens(row)) }}</td><td>{{ costText(row.costCny) }}<small v-if="row.pricedCalls > 0 && row.pricedCalls < row.calls">{{ $t('workbench.usage.partiallyPriced') }}</small></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<style scoped>
.table-scroll { overflow-x: auto; margin-top: 18px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
caption { text-align: left; padding-bottom: 10px; font-weight: 650; color: var(--el-text-color-primary); }
th, td { padding: 9px 10px; border-bottom: 1px solid var(--el-border-color-lighter); text-align: right; white-space: nowrap; }
thead { color: var(--el-text-color-secondary); background: var(--el-fill-color-light); }
th { font-weight: 550; }
th:first-child { text-align: left; }
small { display: block; font-weight: 400; color: var(--el-text-color-secondary); }
</style>
