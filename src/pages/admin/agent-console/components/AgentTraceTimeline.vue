<script setup lang="ts">
import { Operation } from '@element-plus/icons-vue'
import type { AgentProgress } from '@/api/agentConsole'
import { eventFailed, formatDuration } from '../run-metrics'

defineProps<{ events: AgentProgress[]; loading?: boolean; error?: string }>()
defineEmits<{ reload: [] }>()
function eventTime(timestamp: number) { return new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false }) }
</script>
<template>
  <p v-if="loading" class="panel-hint" role="status">{{ $t('workbench.conversation.loadingRunActivity') }}</p>
  <div v-else-if="error" class="panel-error" role="alert"><p>{{ error }}</p><el-button text size="small" @click="$emit('reload')">{{ $t('workbench.reload') }}</el-button></div>
  <div v-else-if="!events.length" class="inspector-empty"><el-icon aria-hidden="true"><Operation /></el-icon><strong>{{ $t('workbench.conversation.noActivityYet') }}</strong><p>{{ $t('workbench.conversation.liveProgressWillAppearHere') }}</p></div>
  <ol v-else class="trace-list"><li v-for="event in events" :key="event.sequence" :class="{ 'trace-error': eventFailed(event), 'trace-memory': event.type === 'MEMORY' }"><span class="trace-dot" aria-hidden="true" /><div><header><strong>{{ event.title }}</strong><time :title="eventTime(event.timestamp)">{{ event.durationMs == null ? eventTime(event.timestamp) : formatDuration(event.durationMs) }}</time></header><small v-if="event.parentRunId" class="trace-agent">{{ $t('workbench.conversation.childAgent') }} {{ event.agentCode }}</small><details v-if="event.text && event.type !== 'RUN_FINISHED' && event.type !== 'PLAN'" class="trace-result" :open="event.type === 'REASONING_DELTA'"><summary>{{ event.type.startsWith('REASONING_') ? '模型返回的分析内容' : event.type === 'TOOL_STARTED' ? '调用参数摘要' : '查看结果摘要' }}</summary><pre>{{ event.text }}</pre></details></div></li></ol>
</template>
<style scoped>
.inspector-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 11px; padding: 52px 10px; text-align: center; color: var(--el-text-color-secondary); }
.inspector-empty > .el-icon { color: var(--el-text-color-placeholder); font-size: 27px; }
.inspector-empty strong { font-size: 13px; font-weight: 500; color: var(--el-text-color-regular); }
.inspector-empty p { margin: 0; max-width: 230px; font-size: 12px; line-height: 1.8; }
.panel-hint { margin: 0; color: var(--el-text-color-regular); font-size: 12px; }
.panel-error { color: var(--el-color-danger); font-size: 12px; line-height: 1.7; }
.trace-list { display: flex; flex-direction: column; gap: 20px; list-style: none; padding: 0 0 6px; margin: 0; }
.trace-list > li { display: flex; gap: 10px; color: var(--el-text-color-regular); font-size: 12px; }
.trace-dot { flex-shrink: 0; width: 6px; height: 6px; margin-top: 5px; border-radius: 50%; background: var(--el-color-primary); }
.trace-list > li > div { flex: 1; min-width: 0; }
.trace-list header { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.trace-list header strong { font-weight: 500; overflow-wrap: anywhere; }
.trace-list time { flex-shrink: 0; color: var(--el-text-color-secondary); font-size: 10px; font-variant-numeric: tabular-nums; }
.trace-agent { display: block; margin-top: 5px; color: var(--el-text-color-secondary); font-size: 10px; }
.trace-result { margin-top: 6px; }
.trace-result summary { padding: 3px 0; cursor: pointer; color: var(--el-text-color-regular); font-size: 11px; }
.trace-result pre { max-height: 320px; overflow: auto; margin: 7px 0 0; padding: 10px; border-radius: 6px; background: var(--el-fill-color-lighter); white-space: pre-wrap; overflow-wrap: anywhere; font: 11px/1.7 'SFMono-Regular', Consolas, monospace; }
.trace-memory strong { color: var(--el-text-color-primary); }
.trace-memory .trace-dot { background: var(--el-color-success); }
.trace-error { color: var(--el-color-danger) !important; }
.trace-error .trace-dot { background: var(--el-color-danger); }
</style>
