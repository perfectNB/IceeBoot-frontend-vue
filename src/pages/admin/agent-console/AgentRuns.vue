<script setup lang="ts">
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { cacheSummary } from './run-metrics'
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { hasPermission } from '@/utils/permission'
import { useUserStore } from '@/stores/user'
import { agentConsole, type RunView, type RunDetail, type AgentQuota } from '@/api/agentConsole'
import './console.scss'
const rows = ref<RunView[]>([]),
  detail = ref<RunDetail>(),
  visible = ref(false),
  loading = ref(false)
const cache = computed(() => cacheSummary(detail.value?.modelCalls ?? []))
const userStore = useUserStore()
const labels: Record<string, string> = {
  QUEUED: '排队中',
  WAITING_HUMAN: '等待答复',
  RUNNING: '执行中',
  SUCCEEDED: '成功',
  FAILED: '失败',
  CANCELLED: '已取消',
  INTERRUPTED: '节点中断',
  TIMED_OUT: '已超时',
}
const quota = ref<AgentQuota>()
const cancelling = ref('')
let poll: ReturnType<typeof setTimeout> | undefined
let destroyed = false
// 只有人工待办时降低轮询频率，恢复执行后自动切回。
async function load() {
  if (loading.value || !hasPermission('ai:run:list:api')) return
  if (poll) clearTimeout(poll)
  loading.value = true
  try {
    const [runs, dailyQuota] = await Promise.all([
      agentConsole.getRuns(),
      hasPermission('ai:quota:read') && hasPermission('ai:quota:read:api')
        ? agentConsole.getQuota().catch(() => undefined)
        : undefined,
    ])
    if (destroyed) return
    rows.value = runs
    quota.value = dailyQuota
  } finally {
    loading.value = false
    const running = rows.value.some(row => row.status === 'RUNNING' || row.status === 'QUEUED')
    const waiting = rows.value.some(row => row.status === 'WAITING_HUMAN')
    if (!destroyed && (running || waiting)) {
      let interval = 10000
      if (running) interval = 2000
      poll = setTimeout(() => {
        void load().catch(() => undefined)
      }, interval)
    }
  }
}
let detailRequest = 0
async function open(row: RunView) {
  const request = ++detailRequest
  const result = await agentConsole.getRun(row.id)
  if (destroyed || request !== detailRequest) return
  detail.value = result
  visible.value = true
}
// 挂起任务从根任务取消，只有本人且具备停止接口权限才能操作。
function canCancel(row: RunView) {
  if (row.status === 'WAITING_HUMAN') {
    return row.rootRunId === row.id && String(userStore.user?.id) === String(row.userId) && hasPermission('ai:run:stop:api')
  }
  return row.status === 'RUNNING' && hasPermission('ai:run:cancel') && hasPermission('ai:run:cancel:api')
}

// 没有活跃执行节点的挂起任务使用任务队列的停止入口。
async function cancel(row: RunView) {
  if (!canCancel(row)) return
  const confirmed = await ElMessageBox.confirm(
    '将停止当前任务及其子任务，已经发生的模型调用用量会保留。',
    '取消执行',
    { type: 'warning' },
  ).then(() => true).catch(() => false)
  if (!confirmed) return
  cancelling.value = row.id
  try {
    if (row.status === 'WAITING_HUMAN') await agentConsole.stopJob(row.agentCode, row.rootRunId)
    else await agentConsole.cancelRun(row.id)
    ElMessage.success('取消请求已提交')
    await load()
  } finally {
    cancelling.value = ''
  }
}
onMounted(load)
onBeforeUnmount(() => {
  destroyed = true
  if (poll) clearTimeout(poll)
})
</script>
<template>
  <main class="agent-console admin-page">
    <AdminPageHeader :title="$t('workbench.runHistory')" :description="$t('workbench.runs.inspectInputsOutputsAndTokenUsageFor')">
      <span v-if="quota" class="quota-summary">{{ $t('workbench.runs.todaySModelRequestsUTC') }}{{ quota.usedRequests }} / {{ quota.dailyLimit || '不限' }}</span>
      <el-button @click="load">{{ $t('common.refresh') }}</el-button>
    </AdminPageHeader>
    <section class="console-panel">
      <el-table v-loading="loading" :data="rows" empty-text="还没有执行记录。">
        <el-table-column prop="agentCode" :label="$t('workbench.agentOrModel')" min-width="180" />
        <el-table-column :label="$t('workbench.version')" width="75"><template #default="{ row }">{{ row.version === 0 ? '直调' : row.version }}</template></el-table-column>
        <el-table-column :label="$t('common.status')" width="100">
          <template #default="{ row }">
            <el-tag
              :type="
                row.status === 'SUCCEEDED' ? 'success' : row.status === 'FAILED' ? 'danger' : 'info'
              "
            >
              {{ row.status === 'RUNNING' && row.cancelRequested ? '取消中' : labels[row.status] || row.status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="startedAt" :label="$t('workbench.runs.startTime')" min-width="190" />
        <el-table-column prop="inputTokens" :label="$t('workbench.directInputTokens')" width="145" />
        <el-table-column prop="outputTokens" :label="$t('workbench.directOutputTokens')" width="145" />
        <el-table-column :label="$t('common.action')" width="175">
          <template #default="{ row }">
            <el-button v-if="hasPermission('ai:run:detail:api')" link type="primary" @click="open(row)">{{ $t('workbench.details') }}</el-button>
            <el-button v-if="canCancel(row)" link type="danger"
              :disabled="row.cancelRequested" :loading="cancelling === row.id" @click="cancel(row)">{{ $t('workbench.cancelRun') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>
    <el-dialog v-model="visible" :title="$t('workbench.runs.runDetails')" width="min(1200px,96vw)">
      <template v-if="detail">
        <div class="usage-summary">
          <div>
            <span>{{ $t('workbench.runs.inputAcrossAgents') }}</span>
            <strong>{{ detail.totalInputTokens.toLocaleString() }}</strong>
          </div>
          <div>
            <span>{{ $t('workbench.runs.outputAcrossAgents') }}</span>
            <strong>{{ detail.totalOutputTokens.toLocaleString() }}</strong>
          </div>
          <div>
            <span>{{ $t('workbench.runs.confirmedCacheHits') }}</span>
            <strong>{{ cache.hits?.toLocaleString() ?? '—' }}</strong>
            <small>{{ $t('workbench.runs.confirmed') }} {{ cache.coverage }} {{ $t('workbench.runs.requests') }}</small>
          </div>
          <div>
            <span>{{ $t('workbench.runs.participatedIn') }}</span>
            <strong>{{ detail.agents.length }} {{ $t('workbench.runs.times') }}</strong>
          </div>
          <div>
            <span>{{ $t('workbench.runs.modelRequests') }}</span>
            <strong>{{ detail.modelCalls.length }} {{ $t('workbench.runs.times') }}</strong>
          </div>
        </div>
        <el-alert
          v-if="!detail.usageKnown"
          :title="$t('workbench.runs.someRequestsDidNotReportUsageTotals')"
          type="warning"
          :closable="false"
        />
        <el-tabs>
          <el-tab-pane :label="$t('workbench.runs.agentCallTree')">
            <el-table :data="detail.agents" row-key="id">
              <el-table-column type="expand">
                <template #default="{ row }">
                  <div class="run-body">
                    <p class="code">
                      {{ $t('workbench.runs.callID') }}{{ row.id }}
                      <br />
                      {{ $t('workbench.runs.parentCall') }}{{ row.parentRunId || '根调用' }}
                    </p>
                    <p v-if="row.traceId || row.errorCode" class="code">{{ $t('workbench.runs.errorCategory') }}{{ row.errorCode || '—' }} {{ $t('workbench.runs.traceID') }}{{ row.traceId || '—' }}</p>
                    <h3>{{ $t('workbench.input') }}</h3>
                    <pre class="agent-output">{{ row.input }}</pre>
                    <h3>{{ $t('workbench.output') }}</h3>
                    <pre class="agent-output">{{ row.output || '暂无输出' }}</pre>
                    <el-alert v-if="row.error" :title="row.error" type="error" :closable="false" />
                  </div>
                </template>
              </el-table-column>
              <el-table-column prop="agentCode" :label="$t('workbench.agentOrModel')" min-width="180" />
              <el-table-column prop="version" :label="$t('workbench.version')" width="80" />
              <el-table-column :label="$t('common.status')" width="100">
                <template #default="{ row }">{{ row.status === 'RUNNING' && row.cancelRequested ? '取消中' : labels[row.status] || row.status }}</template>
              </el-table-column>
              <el-table-column prop="inputTokens" :label="$t('workbench.directInputTokens')" min-width="140" />
              <el-table-column prop="outputTokens" :label="$t('workbench.directOutputTokens')" min-width="140" />
              <el-table-column :label="$t('workbench.runs.usage')">
                <template #default="{ row }">{{ row.usageKnown ? '已知' : '部分未知' }}</template>
              </el-table-column>
            </el-table>
          </el-tab-pane>
          <el-tab-pane :label="$t('workbench.runs.modelRequestsPerTurn')">
            <el-table :data="detail.modelCalls">
              <el-table-column type="expand">
                <template #default="{ row }">
                  <div class="run-body">
                    <h3>{{ $t('workbench.runs.modelInput') }}</h3>
                    <pre class="agent-output">{{ row.input }}</pre>
                    <h3>{{ $t('workbench.runs.modelOutputIncludingToolCalls') }}</h3>
                    <pre class="agent-output">{{ row.output }}</pre>
                  </div>
                </template>
              </el-table-column>
              <el-table-column prop="agentCode" :label="$t('workbench.agentOrModel')" min-width="160" />
              <el-table-column prop="model" :label="$t('workbench.model')" min-width="180" />
              <el-table-column prop="inputTokens" :label="$t('workbench.runs.inputTokens')" width="130" />
              <el-table-column prop="outputTokens" :label="$t('workbench.runs.outputTokens')" width="130" />
              <el-table-column :label="$t('workbench.runs.cacheHitTokens')" min-width="140">
                <template #default="{ row }">{{ row.cachedTokens?.toLocaleString() ?? '未确认' }}</template>
              </el-table-column>
              <el-table-column prop="createdAt" :label="$t('workbench.runs.recordedAt')" min-width="180" />
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </template>
    </el-dialog>
  </main>
</template>
<style scoped>
.quota-summary { font-size: 12px; color: var(--el-text-color-secondary); }
.usage-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
  gap: 16px;
  margin: 8px 0 24px;
}
.usage-summary > div {
  padding: 18px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 10px;
}
.usage-summary span {
  display: block;
  color: var(--el-text-color-regular);
  font-size: 12px;
}
.usage-summary strong {
  display: block;
  font-size: 25px;
  margin-top: 8px;
  font-variant-numeric: tabular-nums;
}
.run-body {
  padding: 8px 24px 20px;
}
.run-body h3 {
  font-size: 14px;
}
.code {
  font-size: 12px;
  overflow-wrap: anywhere;
}
@media (max-width: 700px) {
  .usage-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .run-body {
    padding: 8px;
  }
}
</style>
