<script setup lang="ts">
// @author CodeIcee
import { computed, ref, watch } from 'vue'
import { CircleCheckFilled, Clock, Loading } from '@element-plus/icons-vue'
import type { AgentProgress } from '@/api/agentConsole'
import { formatDuration } from '../run-metrics'

interface Step { subject: string; agent: string; status: string; elapsedMs: number; startedAt: number }
const props = defineProps<{ events: AgentProgress[]; status: string; canContinue?: boolean }>()
defineEmits<{ continue: [] }>()
const now = ref(Date.now())
// 一个对话轮次中的各智能体分别以最后一次成功更新的清单为准。
const plans = computed(() => {
  const latest = new Map<string, { id: string; root: boolean; agent: string; steps: Step[]; done: number }>()
  for (const event of props.events) {
    if (event.type !== 'PLAN') continue
    try {
      const steps: Step[] = JSON.parse(event.text).steps
      if (!Array.isArray(steps) || !steps.length) continue
      const done = steps.filter(step => step.status === 'completed').length
      latest.set(event.runId, { id: event.runId, root: event.runId === event.rootRunId, agent: event.agentCode, steps, done })
    } catch { /* 不完整事件继续从历史恢复。 */ }
  }
  return [...latest.values()]
})
const running = computed(() => props.status === 'RUNNING' && plans.value.some(plan => plan.steps.some(step => step.startedAt)))
watch(running, (active, _, onCleanup) => {
  if (!active) return
  now.value = Date.now()
  const timer = setInterval(() => { now.value = Date.now() }, 1000)
  onCleanup(() => clearInterval(timer))
}, { immediate: true })
// 已结束或等待人工时使用服务端冻结的累计时间。
function duration(step: Step) {
  let spent = step.elapsedMs
  if (running.value && step.startedAt) spent += Math.max(0, now.value - step.startedAt)
  if (spent > 0) return formatDuration(spent)
  return ''
}
</script>
<template>
  <section v-for="plan in plans" :key="plan.id" class="task-progress" aria-label="任务计划">
    <header><strong>任务计划</strong><span>{{ plan.agent }}</span><b>{{ plan.done }} / {{ plan.steps.length }}</b></header>
    <el-progress :percentage="Math.round(100 * plan.done / plan.steps.length)" :show-text="false" :stroke-width="4" />
    <ol>
      <li v-for="(step, index) in plan.steps" :key="index" :class="step.status">
        <el-icon v-if="step.status === 'completed'" color="var(--el-color-success)" aria-label="已完成"><CircleCheckFilled /></el-icon>
        <el-icon v-else-if="step.status === 'in_progress' && running" class="is-loading" aria-label="执行中"><Loading /></el-icon>
        <el-icon v-else aria-label="未完成"><Clock /></el-icon>
        <span>{{ step.subject }}</span><small>{{ duration(step) }}</small>
      </li>
    </ol>
    <el-button v-if="canContinue && plan.root && plan.done < plan.steps.length" size="small" type="primary" plain @click="$emit('continue')">
      继续未完成的步骤
    </el-button>
  </section>
</template>
<style scoped>
.task-progress { margin:10px 0; padding:14px 16px; border-radius:12px; background:var(--el-fill-color-lighter); color:var(--el-text-color-primary); font-size:13px; }
header, li { display:flex; gap:9px; align-items:center; }
header { margin-bottom:10px; }
header span, small, li.completed { color:var(--el-text-color-secondary); }
b, small { margin-left:auto; white-space:nowrap; font-variant-numeric:tabular-nums; }
b, li.in_progress { color:var(--el-color-primary); }
ol { display:grid; list-style:none; gap:8px; padding:0; margin:12px 0 2px; }
li span { overflow-wrap:anywhere; }
.el-button { margin-top:12px; }
</style>
