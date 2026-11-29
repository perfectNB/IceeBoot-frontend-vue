<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight } from '@element-plus/icons-vue'
import type { AgentProgress } from '@/api/agentConsole'
import AgentTraceTimeline from './AgentTraceTimeline.vue'

const props = defineProps<{
  events: AgentProgress[]
  status: string
  expanded: boolean
  phase?: string
  loading?: boolean
  error?: string
}>()
defineEmits<{ toggle: []; reload: [] }>()
const { t } = useI18n()
const running = computed(() => props.status === 'RUNNING')
const label = computed(() => {
  if (running.value) return props.phase || props.events[props.events.length - 1]?.title || t('workbench.conversation.processing')
  if (props.status !== 'SUCCEEDED') return t('workbench.conversation.runStopped')
  const start = props.events.find(e => !e.parentRunId && e.type === 'RUN_STARTED')
  const end = props.events.find(e => !e.parentRunId && e.type === 'RUN_FINISHED')
  if (!start || !end || end.timestamp < start.timestamp) return t('workbench.executionTrace')
  const ms = end.timestamp - start.timestamp
  const seconds = ms < 1000 ? Math.round(ms / 100) / 10 : Math.round(ms / 1000)
  return t('workbench.conversation.workedSeconds', { seconds })
})

// A completed phase already describes the matching start and carries its duration.
const steps = computed(() => {
  const starts = new Map<string, AgentProgress>()
  const paired = new Set<AgentProgress>()
  for (const event of props.events) {
    const key = JSON.stringify([event.runId, event.callId, event.title])
    if (event.type === 'PHASE' && !event.text) starts.set(key, event)
    if (event.type === 'PHASE_FINISHED') {
      const start = starts.get(key)
      if (start) paired.add(start)
      starts.delete(key)
    }
  }
  return props.events.filter(event => !paired.has(event))
})
</script>

<template>
  <div class="activity-disclosure">
    <button type="button" class="activity-toggle" :aria-expanded="expanded" @click="$emit('toggle')">
      <span v-if="running" class="activity-pulse" aria-hidden="true" />
      <span>{{ label }}</span><el-icon aria-hidden="true"><ArrowRight /></el-icon>
    </button>
    <div v-if="expanded" class="activity-steps">
      <AgentTraceTimeline :events="steps" :loading="loading" :error="error" @reload="$emit('reload')" />
    </div>
  </div>
</template>

<style scoped>
.activity-disclosure { margin: 2px 0 10px; max-width: 68ch; }
.activity-toggle { display: inline-flex; align-items: center; gap: 7px; min-height: 28px; padding: 0; border: 0; background: transparent; color: var(--el-text-color-regular); font: inherit; font-size: 13px; text-align: start; cursor: pointer; }
.activity-toggle:hover { color: var(--el-text-color-primary); }
.activity-toggle:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 3px; }
.activity-toggle .el-icon { font-size: 11px; }
.activity-toggle[aria-expanded=true] .el-icon { transform: rotate(90deg); }
.activity-pulse { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
@media (prefers-reduced-motion: no-preference) {
  .activity-pulse { animation: activity-pulse 1.4s ease-in-out infinite alternate; }
  @keyframes activity-pulse { to { opacity: .3; } }
}
.activity-steps { margin: 5px 0 14px 2px; padding: 3px 0 3px 14px; border-inline-start: 1px solid var(--el-border-color); }
.activity-steps :deep(.trace-list) { gap: 9px; padding-block: 0; }
.activity-steps :deep(.trace-dot) { display: none; }
.activity-steps :deep(.trace-list header) { justify-content: flex-start; align-items: baseline; }
.activity-steps :deep(.inspector-empty) { align-items: flex-start; padding: 4px 0; }
.activity-steps :deep(.inspector-empty > .el-icon) { display: none; }
</style>
