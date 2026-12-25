<script setup lang="ts">
// @author CodeIcee
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ChatLineSquare, Warning } from '@element-plus/icons-vue'
import { agentConsole, type AgentInteraction, type InteractionReply } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{ code: string; runId: string; signal: number; streaming: boolean }>()
const items = ref<AgentInteraction[]>([])
const answers = ref<Record<string, string>>({})
const submitting = ref('')
const loadError = ref(false)
const replyError = ref('')
const now = ref(Date.now())
const canReply = computed(() => hasPermission('ai:run:reply:api'))
let active = true
let version = 0
let timer: ReturnType<typeof setInterval> | undefined
let loading = false

// 按根任务读取，避免子智能体的执行号被误当成任务号。
async function refresh() {
  if (!active || !hasPermission('ai:run:interactions:api')) return
  const token = ++version
  loading = true
  try {
    const rows = await agentConsole.interactions(props.code, props.runId)
    if (!active || token !== version) return
    items.value = rows.filter(row => row.status === 'PENDING' && row.runId === props.runId)
    for (const id of Object.keys(answers.value)) {
      if (!items.value.some(row => row.id === id)) delete answers.value[id]
    }
    if (!items.value.length) replyError.value = ''
    now.value = Date.now()
    loadError.value = false
  } catch {
    if (active && token === version) loadError.value = true
  } finally {
    if (token === version) loading = false
  }
}

// 待办到期由后端判定，页面同时阻止点击过期按钮。
function remaining(row: AgentInteraction) {
  return Math.max(0, Math.ceil((row.expiresAt - now.value) / 1000))
}

// 长待办显示绝对到期时间，最后一分钟才逐秒提示。
function deadline(row: AgentInteraction) {
  const seconds = remaining(row)
  if (seconds <= 60) return '还剩 ' + seconds + ' 秒'
  return new Date(row.expiresAt).toLocaleString('zh-CN', { hour12: false }) + ' 前答复'
}

// 回答与确认只发送各自所需字段，网络异常时先查询最终状态。
async function respond(row: AgentInteraction, approved?: boolean) {
  if (!active || !canReply.value || submitting.value || row.expiresAt <= Date.now() || !items.value.includes(row)) return
  let reply: InteractionReply
  if (row.kind === 'QUESTION') {
    const answer = answers.value[row.id]?.trim()
    if (!answer || answer.length > 2000) return
    reply = { answer }
  } else {
    if (typeof approved !== 'boolean' || row.kind !== 'CONFIRM') return
    reply = { approved }
  }
  submitting.value = row.id
  replyError.value = ''
  try {
    const applied = await agentConsole.reply(props.code, props.runId, row.id, reply)
    if (!active) return
    if (applied) {
      items.value = items.value.filter(item => item.id !== row.id)
      delete answers.value[row.id]
    } else replyError.value = '待办状态已变化，请查看最新状态。'
  } catch {
    if (active) replyError.value = '回复未确认，正在核对待办状态。若仍在等待，请重试。'
  } finally {
    await refresh()
    submitting.value = ''
  }
}

// 活跃订阅依赖事件通知，长时间挂起降低校准频率，断线后补偿刷新。
watch(() => props.signal, refresh)
watch(() => props.streaming, refresh)
onMounted(() => {
  void refresh()
  let ticks = 0
  timer = setInterval(() => {
    now.value = Date.now()
    ticks++
    if (submitting.value || loading) return
    if (!props.streaming || loadError.value) {
      if (ticks % 5 === 0) void refresh()
    } else if (items.value.length && ticks % 30 === 0) void refresh()
  }, 1000)
})
onBeforeUnmount(() => {
  active = false
  clearInterval(timer)
})
</script>

<template>
  <aside v-if="items.length || loadError" class="human-prompts" aria-label="待处理的人工协作">
    <p v-if="loadError" role="alert">待办状态暂时无法加载。<el-button link type="primary" @click="refresh">重试</el-button></p>
    <p v-if="replyError" role="alert">{{ replyError }}</p>
    <section v-for="row in items" :key="row.id" class="prompt">
      <header>
        <strong v-if="row.kind === 'QUESTION'"><el-icon><ChatLineSquare /></el-icon>需要补充信息</strong>
        <strong v-else class="confirm"><el-icon><Warning /></el-icon>执行前确认</strong>
        <span>{{ row.agentCode }}</span>
        <small v-if="remaining(row)">{{ deadline(row) }}</small>
        <small v-else>已过期</small>
      </header>
      <p>{{ row.question }}</p>
      <template v-if="row.kind === 'CONFIRM'">
        <div class="tool"><b>{{ row.toolName }}</b><pre v-if="row.preview">{{ row.preview }}</pre></div>
        <small>请核对工具和参数摘要。拒绝或超时会停止本轮整批调用。</small>
      </template>
      <p v-if="!canReply">你仅有查看权限，请联系管理员处理。</p>
      <template v-else-if="remaining(row)">
        <template v-if="row.kind === 'QUESTION'">
          <div v-if="row.options?.length" class="options">
            <el-button v-for="(option,index) in row.options" :key="index" plain size="small"
              :disabled="!!submitting" @click="answers[row.id] = option">{{ option }}</el-button>
          </div>
          <el-input v-model="answers[row.id]" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }"
            maxlength="2000" show-word-limit :disabled="!!submitting" aria-label="填写回复" placeholder="输入回复，或选择上方选项后补充" />
        </template>
        <footer>
          <el-button v-if="row.kind === 'QUESTION'" type="primary" :loading="submitting === row.id"
            :disabled="!!submitting || loadError || !answers[row.id]?.trim()" @click="respond(row)">提交回复</el-button>
          <template v-else>
            <el-button :disabled="!!submitting || loadError" @click="respond(row, false)">拒绝</el-button>
            <el-button type="primary" :disabled="!!submitting || loadError" @click="respond(row, true)">允许本次执行</el-button>
          </template>
        </footer>
      </template>
    </section>
  </aside>
</template>

<style scoped lang="scss">
.human-prompts { flex: none; box-sizing: border-box; width: min(1120px, calc(100% - 56px)); margin: 4px auto; max-height: min(40vh, 420px); overflow-y: auto; padding: 14px 18px; border-radius: 12px; border: 1px solid var(--el-color-primary-light-7); background: var(--el-fill-color-blank); font-size: 14px; overflow-wrap: anywhere; }
.prompt + .prompt { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--el-border-color-light); }
header, strong, .options, footer { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
header { color: var(--el-text-color-secondary); font-size: 12px; }
strong { color: var(--el-color-primary); font-size: 14px; }
.confirm { color: var(--el-color-warning-dark-2); }
small { color: var(--el-text-color-secondary); font-size: 12px; }
header small { margin-left: auto; }
p, pre { white-space: pre-wrap; margin: 10px 0; line-height: 1.6; }
.tool { background: var(--el-fill-color-light); padding: 10px; border-radius: 8px; margin-bottom: 6px; font-family: monospace; }
pre { max-height: 140px; overflow-y: auto; margin-bottom: 0; font-size: 12px; }
.options { margin-bottom: 10px; }
.options .el-button { margin: 0; max-width: 100%; white-space: normal; height: auto; line-height: 1.5; text-align: left; }
footer { margin-top: 10px; justify-content: flex-end; }
@media(min-width: 1800px) { .human-prompts { width: min(1360px, calc(100% - 56px)); } }
@media(max-width: 1100px) { .human-prompts { width: calc(100% - 40px); } }
@media(max-width: 640px) { .human-prompts { width: calc(100% - 24px); max-height: 34vh; } }
</style>
