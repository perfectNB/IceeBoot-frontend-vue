<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Clock, Plus, Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { agentConsole, type AgentView, type AgentSchedule, type AgentScheduleRequest, type AgentScheduleExecution, type RunDetail } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const visible = defineModel<boolean>({ required: true })
const props = defineProps<{ agents: AgentView[] }>()
const tasks = ref<AgentSchedule[]>([]), loading = ref(false), loadError = ref('')
const editing = ref(false), saving = ref(false), editId = ref<number>(), pending = ref<number>()
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
const frequency = ref<'once' | 'daily' | 'weekly' | 'cron'>('daily'), hourMinute = ref('09:00'), weekday = ref('MON')
const onceDate = ref<Date>(), formError = ref('')
const published = computed(() => props.agents.filter(agent => agent.activeVersion > 0))
const enabledCount = computed(() => tasks.value.filter(task => task.enabled).length)
const historyTask = ref<AgentSchedule>(), records = ref<AgentScheduleExecution[]>([]), historyVisible = ref(false)
const historyLoading = ref(false), historyError = ref(''), offset = ref(0)
const cancelling = ref('')
const result = ref<RunDetail>(), resultVisible = ref(false), resultLoading = ref(false), resultError = ref('')
const draft = ref<AgentScheduleRequest>(empty())
let generation = 0, historyGeneration = 0, resultGeneration = 0, alive = true
function empty(): AgentScheduleRequest {
  return { name: '', agentCode: '', input: '', scheduleType: 'CRON', zoneId: 'Asia/Shanghai', enabled: true }
}
const statuses: Record<AgentScheduleExecution['status'], string> = {
  RUNNING: '执行中', SUCCEEDED: '已完成', FAILED: '失败', CANCELLED: '已取消', TIMED_OUT: '超时', INTERRUPTED: '执行中断',
  SKIPPED_OVERLAP: '上一轮未结束', SKIPPED_MISFIRE: '已错过周期',
}
function time(value?: number | null, zone = browserZone) {
  if (value == null) return '—'
  try { return new Intl.DateTimeFormat('zh-CN', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium', hour12: false }).format(value) }
  catch { return new Date(value).toLocaleString() }
}
function agentName(code: string) { return props.agents.find(agent => agent.draft.code === code)?.draft.name || code }
function payload(): AgentScheduleRequest {
  const value: AgentScheduleRequest = { ...draft.value, name: draft.value.name.trim(), input: draft.value.input.trim() }
  if (frequency.value === 'once') {
    value.scheduleType = 'ONCE'; value.executeAt = onceDate.value?.getTime(); value.zoneId = browserZone
    delete value.cronExpression
  } else {
    value.scheduleType = 'CRON'; delete value.executeAt
    if (frequency.value !== 'cron') {
      const [hour, minute] = hourMinute.value.split(':').map(Number)
      value.cronExpression = `0 ${minute} ${hour} ? * ${frequency.value === 'weekly' ? weekday.value : '*'}`
    }
  }
  return value
}
async function load() {
  const token = ++generation
  loading.value = true; loadError.value = ''
  try { const values = await agentConsole.getSchedules(); if (alive && token === generation) tasks.value = values }
  catch { if (alive && token === generation) loadError.value = '任务加载失败，请刷新重试。' }
  finally { if (alive && token === generation) loading.value = false }
}
function edit(task?: AgentSchedule) {
  editId.value = task?.id
  draft.value = task ? { name: task.name, agentCode: task.agentCode, input: task.input, scheduleType: task.scheduleType,
    cronExpression: task.cronExpression, zoneId: task.zoneId, executeAt: task.executeAt, enabled: task.enabled } : empty()
  frequency.value = task ? task.scheduleType === 'ONCE' ? 'once' : 'cron' : 'daily'
  onceDate.value = task?.executeAt ? new Date(task.executeAt) : undefined
  hourMinute.value = '09:00'; weekday.value = 'MON'; formError.value = ''
  if (!task) draft.value.agentCode = published.value[0]?.draft.code || ''
  editing.value = true
}
async function save() {
  if (saving.value) return
  const value = payload()
  if (!value.name || !value.agentCode || !value.input || (value.scheduleType === 'ONCE' && (!value.executeAt || value.executeAt <= Date.now()))
    || (value.scheduleType === 'CRON' && (!value.cronExpression || value.cronExpression.includes('NaN')))) {
    formError.value = '请填写名称、智能体、任务内容和有效的未来执行时间。'; return
  }
  saving.value = true; formError.value = ''
  try {
    if (editId.value != null) await agentConsole.updateSchedule(editId.value, value)
    else await agentConsole.createSchedule(value)
    if (!alive) return
    editing.value = false; ElMessage.success('定时任务已保存'); await load()
  } finally { if (alive) saving.value = false }
}
async function toggle(task: AgentSchedule) {
  pending.value = task.id
  try { await agentConsole.setScheduleEnabled(task.id, !task.enabled); if (alive) await load() }
  finally { if (alive) pending.value = undefined }
}
async function remove(task: AgentSchedule) {
  try { await ElMessageBox.confirm(`删除“${task.name}”？执行历史会保留在数据库中。`, '删除定时任务', { type: 'warning' }) }
  catch { return }
  pending.value = task.id
  try { await agentConsole.deleteSchedule(task.id); if (alive) await load() }
  finally { if (alive) pending.value = undefined }
}
async function history(task: AgentSchedule, nextOffset = 0) {
  historyTask.value = task; historyVisible.value = true; offset.value = nextOffset
  const token = ++historyGeneration
  historyLoading.value = true; historyError.value = ''; records.value = []
  try { const values = await agentConsole.getScheduleExecutions(task.id, nextOffset); if (alive && token === historyGeneration) records.value = values }
  catch { if (alive && token === historyGeneration) historyError.value = '执行记录加载失败，请重试。' }
  finally { if (alive && token === historyGeneration) historyLoading.value = false }
}
async function stop(record: AgentScheduleExecution) {
  if (!record.runId || cancelling.value) return
  cancelling.value = record.id
  try {
    await agentConsole.cancelRun(record.runId)
    if (alive) {
      ElMessage.success('取消请求已发送，请刷新查看结果')
      if (historyTask.value) await history(historyTask.value, offset.value)
    }
  } finally { if (alive) cancelling.value = '' }
}
async function showResult(record: AgentScheduleExecution) {
  if (!record.runId) return
  const token = ++resultGeneration
  resultVisible.value = true; resultLoading.value = true; result.value = undefined; resultError.value = ''
  try { const value = await agentConsole.getRun(record.runId); if (alive && token === resultGeneration) result.value = value }
  catch { if (alive && token === resultGeneration) resultError.value = '执行详情加载失败。' }
  finally { if (alive && token === resultGeneration) resultLoading.value = false }
}
watch(visible, value => { if (value) void load(); else generation++ }, { immediate: true })
watch(historyVisible, value => { if (!value) historyGeneration++ })
watch(resultVisible, value => { if (!value) resultGeneration++ })
onBeforeUnmount(() => { alive = false; generation++; historyGeneration++; resultGeneration++ })
</script>
<template>
  <el-dialog v-model="visible" :title="$t('workbench.schedules.agentSchedules')" width="min(1120px,96vw)" :close-on-click-modal="false" class="schedule-dialog">
    <header class="schedule-overview">
      <div class="schedule-intro"><el-icon :size="28"><Clock /></el-icon><div><p class="schedule-kicker">{{ $t('workbench.schedules.scheduleWorkForYourAgents') }}</p><h2>{{ enabledCount }} {{ $t('workbench.schedules.tasksEnabled') }} <span>/ {{ tasks.length }} {{ $t('workbench.schedules.tasks') }}</span></h2></div></div>
      <div><el-button :icon="Refresh" :loading="loading" @click="load">{{ $t('common.refresh') }}</el-button><el-button v-if="hasPermission('ai:schedule:create:api')" type="primary" :icon="Plus" :disabled="!published.length" @click="edit()">{{ $t('workbench.schedules.createTask') }}</el-button></div>
    </header>
    <p class="schedule-note">{{ $t('workbench.schedules.eachRunUsesASeparateConversationAnd') }}</p>
    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" />
    <div v-loading="loading" class="schedule-table">
      <el-table :data="tasks" empty-text="暂无定时任务，发布智能体后即可创建" max-height="460">
        <el-table-column :label="$t('workbench.schedules.task')" min-width="190"><template #default="{ row }"><strong>{{ row.name }}</strong><p class="schedule-secondary">{{ agentName(row.agentCode) }}</p></template></el-table-column>
        <el-table-column :label="$t('workbench.schedules.schedule')" min-width="190"><template #default="{ row }"><span>{{ row.scheduleType === 'ONCE' ? '单次执行' : row.cronExpression }}</span><p class="schedule-secondary">{{ row.zoneId }}</p></template></el-table-column>
        <el-table-column :label="$t('workbench.schedules.nextRun')" min-width="180"><template #default="{ row }">{{ time(row.nextFireAt, row.zoneId) }}</template></el-table-column>
        <el-table-column :label="$t('common.status')" width="105"><template #default="{ row }"><el-tag :type="row.running ? 'warning' : row.enabled ? 'success' : 'info'">{{ row.running ? '执行中' : row.enabled ? '已启用' : row.scheduleType === 'ONCE' && row.executeAt <= Date.now() ? '已结束' : '已暂停' }}</el-tag></template></el-table-column>
        <el-table-column :label="$t('common.action')" width="245" fixed="right"><template #default="{ row }">
          <el-button v-if="hasPermission('ai:schedule:history:api')" link type="primary" @click="history(row)">{{ $t('workbench.schedules.history') }}</el-button>
          <el-button v-if="hasPermission('ai:schedule:update:api')" link type="primary" :disabled="row.running || pending != null" @click="edit(row)">{{ $t('common.edit') }}</el-button>
          <el-button v-if="hasPermission('ai:schedule:status:api')" link type="primary" :loading="pending === row.id" :disabled="pending != null || (!row.enabled && row.scheduleType === 'ONCE' && row.executeAt <= Date.now())" @click="toggle(row)">{{ row.enabled ? '暂停' : '启用' }}</el-button>
          <el-button v-if="hasPermission('ai:schedule:delete:api')" link type="danger" :disabled="row.running || pending != null" @click="remove(row)">{{ $t('common.delete') }}</el-button>
        </template></el-table-column>
      </el-table>
    </div>
    <footer class="schedule-policy"><span>{{ $t('workbench.schedules.missedRecurringTasksAreSkipped') }}</span><span>{{ $t('workbench.schedules.skipIfThePreviousRunIsActive') }}</span><span>{{ $t('workbench.schedules.waitForALaterScanWhenCapacity') }}</span><span>{{ $t('workbench.schedules.failedRunsAreRecordedWithoutAutomaticRetries') }}</span></footer>
    <el-dialog v-model="editing" :title="editId ? '编辑定时任务' : '新建定时任务'" width="min(640px,94vw)" append-to-body :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
      <el-form label-position="top" :disabled="saving" @submit.prevent="save">
        <el-form-item :label="$t('workbench.schedules.taskName')" required><el-input v-model="draft.name" maxlength="80" :placeholder="$t('workbench.schedules.forExampleDailyProjectSummary')" /></el-form-item>
        <el-form-item :label="$t('workbench.schedules.assignedAgent')" required><el-select v-model="draft.agentCode" style="width:100%" :placeholder="$t('workbench.schedules.selectAPublishedAgent')"><el-option v-for="agent in published" :key="agent.draft.code" :label="agent.draft.name" :value="agent.draft.code" /></el-select></el-form-item>
        <el-form-item :label="$t('workbench.schedules.taskInstructions')" required><el-input v-model="draft.input" type="textarea" :rows="4" maxlength="100000" :placeholder="$t('workbench.schedules.describeTheWorkAndExpectedOutput')" /></el-form-item>
        <el-form-item :label="$t('workbench.schedules.frequency')"><el-radio-group v-model="frequency"><el-radio-button value="once">{{ $t('workbench.schedules.once') }}</el-radio-button><el-radio-button value="daily">{{ $t('workbench.schedules.daily') }}</el-radio-button><el-radio-button value="weekly">{{ $t('workbench.schedules.weekly') }}</el-radio-button><el-radio-button value="cron">{{ $t('workbench.schedules.advancedCron') }}</el-radio-button></el-radio-group></el-form-item>
        <template v-if="frequency === 'once'"><el-form-item :label="$t('workbench.executionTime')" required><el-date-picker v-model="onceDate" type="datetime" :placeholder="$t('workbench.schedules.chooseAFutureTime')" style="width:100%" /></el-form-item><p class="schedule-note">{{ $t('workbench.schedules.inYourDeviceTimeZone') }} {{ browserZone }} {{ $t('workbench.schedules.chooseATimeIfTheServiceIs') }}</p></template>
        <template v-else>
          <el-form-item v-if="frequency === 'weekly'" :label="$t('workbench.schedules.dayOfWeek')"><el-select v-model="weekday"><el-option v-for="(name, index) in ['一','二','三','四','五','六','日']" :key="index" :label="`星期${name}`" :value="['MON','TUE','WED','THU','FRI','SAT','SUN'][index]!" /></el-select></el-form-item>
          <el-form-item v-if="frequency !== 'cron'" :label="$t('workbench.executionTime')"><el-time-picker v-model="hourMinute" value-format="HH:mm" format="HH:mm" :clearable="false" /></el-form-item>
          <el-form-item v-else :label="$t('workbench.schedules.cronExpression')" required><el-input v-model="draft.cronExpression" maxlength="120" placeholder="0 0 9 ? * MON-FRI" /><p class="schedule-note">{{ $t('workbench.schedules.useASixOrSevenFieldQuartz') }}</p></el-form-item>
          <el-form-item :label="$t('workbench.schedules.executionTimeZone')" required><el-select v-model="draft.zoneId" filterable allow-create default-first-option style="width:100%"><el-option v-for="zone in ['Asia/Shanghai', 'Asia/Tokyo', 'UTC', 'America/New_York', 'Europe/London']" :key="zone" :label="zone" :value="zone" /></el-select></el-form-item>
        </template>
        <el-form-item :label="$t('workbench.schedules.enableAfterSaving')"><el-switch v-model="draft.enabled" /></el-form-item>
        <el-alert :title="$t('workbench.schedules.backgroundTasksDoNotStoreLoginTokens')" type="info" :closable="false" />
        <p v-if="formError" role="alert" class="schedule-error">{{ formError }}</p>
      </el-form>
      <template #footer><el-button :disabled="saving" @click="editing = false">{{ $t('common.cancel') }}</el-button><el-button type="primary" :loading="saving" @click="save">{{ $t('workbench.schedules.saveTask') }}</el-button></template>
    </el-dialog>
    <el-dialog v-model="historyVisible" :title="`${historyTask?.name || ''} · 执行记录`" width="min(940px,94vw)" append-to-body>
      <el-button :icon="Refresh" :loading="historyLoading" @click="historyTask && history(historyTask, offset)">{{ $t('workbench.schedules.refreshHistory') }}</el-button>
      <el-alert v-if="historyError" :title="historyError" type="error" :closable="false" />
      <el-table v-loading="historyLoading" :data="records" empty-text="暂无执行记录" max-height="440">
        <el-table-column :label="$t('workbench.schedules.scheduledTime')" min-width="165"><template #default="{ row }">{{ time(row.scheduledAt, historyTask?.zoneId) }}</template></el-table-column>
        <el-table-column :label="$t('common.status')" min-width="130"><template #default="{ row }"><el-tag :type="row.status === 'SUCCEEDED' ? 'success' : row.status === 'FAILED' ? 'danger' : 'info'">{{ statuses[row.status as AgentScheduleExecution['status']] }}</el-tag></template></el-table-column>
        <el-table-column :label="$t('workbench.schedules.duration')" width="90"><template #default="{ row }">{{ row.finishedAt ? `${Math.max(0, Math.round((row.finishedAt - row.startedAt) / 1000))} 秒` : '—' }}</template></el-table-column>
        <el-table-column prop="message" :label="$t('workbench.description')" min-width="200" show-overflow-tooltip />
        <el-table-column :label="$t('workbench.schedules.result')" width="170"><template #default="{ row }"><el-button v-if="row.runId && hasPermission('ai:run:detail:api')" link type="primary" @click="showResult(row)">{{ $t('workbench.schedules.viewResult') }}</el-button><el-button v-if="row.runId && row.status === 'RUNNING' && hasPermission('ai:run:cancel:api')" link type="danger" :loading="cancelling === row.id" :disabled="!!cancelling" @click="stop(row)">{{ $t('workbench.schedules.cancelThisRun') }}</el-button></template></el-table-column>
      </el-table>
      <template #footer><el-button :disabled="offset === 0 || historyLoading" @click="historyTask && history(historyTask, Math.max(0, offset - 50))">{{ $t('workbench.schedules.previousPage') }}</el-button><el-button :disabled="records.length < 50 || historyLoading" @click="historyTask && history(historyTask, offset + 50)">{{ $t('workbench.schedules.nextPage') }}</el-button></template>
    </el-dialog>
    <el-dialog v-model="resultVisible" :title="$t('workbench.schedules.scheduledRunResult')" width="min(800px,94vw)" append-to-body>
      <div v-loading="resultLoading" class="schedule-result"><el-alert v-if="resultError" :title="resultError" type="error" :closable="false" /><template v-for="run in result?.agents.filter(run => !run.parentRunId)" :key="run.id"><p class="schedule-secondary">{{ run.agentCode }} · v{{ run.version }} · {{ run.status }}</p><pre>{{ run.output || run.error || '本轮尚无输出' }}</pre><p class="schedule-secondary">{{ result?.usageKnown ? `输入 ${result.totalInputTokens} / 输出 ${result.totalOutputTokens} tokens` : '模型未提供完整用量' }}</p></template></div>
    </el-dialog>
  </el-dialog>
</template>
<style scoped>
.schedule-overview { display:flex; justify-content:space-between; align-items:center; gap:20px; padding:20px 0 24px; border-bottom:1px solid var(--el-border-color-lighter); }
.schedule-intro { display:flex; align-items:center; gap:16px; color:var(--el-color-primary); }
.schedule-kicker { margin:0 0 8px; font-size:12px; color:var(--el-text-color-secondary); }
.schedule-intro h2 { margin:0; color:var(--el-text-color-primary); font-size:23px; font-weight:600; }
.schedule-intro h2 span { font-size:13px; color:var(--el-text-color-secondary); font-weight:400; }
.schedule-note { margin:12px 0 20px; color:var(--el-text-color-secondary); font-size:12px; line-height:1.8; }
.schedule-table { min-height:160px; }
.schedule-secondary { margin:5px 0; font-size:12px; color:var(--el-text-color-secondary); }
.schedule-policy { display:flex; flex-wrap:wrap; gap:10px 24px; padding-top:18px; margin-top:12px; border-top:1px solid var(--el-border-color-lighter); color:var(--el-text-color-secondary); font-size:12px; }
.schedule-error { color:var(--el-color-danger); }
.schedule-result { min-height:120px; }
.schedule-result pre { margin:16px 0; white-space:pre-wrap; overflow-wrap:anywhere; max-height:480px; overflow:auto; line-height:1.8; color:var(--el-text-color-primary); }
@media(max-width:650px) { .schedule-overview { align-items:flex-start; flex-direction:column; } .schedule-intro h2 { font-size:20px; } }
</style>
