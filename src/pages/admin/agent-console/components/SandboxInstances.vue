<script setup lang="ts">
// @author CodeIcee
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { agentConsole, type SandboxInstance } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const visible = ref(false)
const loading = ref(false)
const failed = ref(false)
const releasing = ref('')
const keyword = ref('')
const filter = ref('ALL')
const now = ref(Date.now())
const instances = ref<SandboxInstance[]>([])
const idleCount = computed(() => instances.value.filter(row => row.status === 'IDLE').length)
const filtered = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return instances.value.filter(row => {
    if (filter.value !== 'ALL' && row.status !== filter.value) return false
    return [row.id, row.agentId, row.userId, row.sessionId, row.provider, row.templateId].join(' ').toLowerCase().includes(query)
  })
})
let timer: ReturnType<typeof setInterval> | undefined
let generation = 0

// 每次打开都重新读取列表，关闭时不保留运行信息。
async function refresh() {
  if (!visible.value || loading.value || !hasPermission('ai:sandbox:instances:api')) return
  const current = generation
  loading.value = true
  try {
    const rows = await agentConsole.sandboxInstances()
    if (generation !== current) return
    instances.value = rows
    failed.value = false
    now.value = Date.now()
  } catch {
    if (generation === current) failed.value = true
  } finally {
    if (generation === current) loading.value = false
  }
}

// 计时在本地更新，打开面板时每 15 秒同步一次实例状态。
function open() {
  if (visible.value || !hasPermission('ai:sandbox:instances:api')) return
  visible.value = true
  void refresh()
  let seconds = 0
  timer = setInterval(() => {
    now.value = Date.now()
    seconds++
    if (seconds % 15 === 0 && !releasing.value && !failed.value) void refresh()
  }, 1000)
}

// 页面切换和手动关闭时均清理计时器，并丢弃晚到的响应。
function clear() {
  visible.value = false
  generation++
  clearInterval(timer)
  instances.value = []
  keyword.value = ''
  filter.value = 'ALL'
  loading.value = false
  releasing.value = ''
  failed.value = false
}
onMounted(open)
onBeforeUnmount(clear)

// 空闲保留和实例存活任一先到期，都会停止复用。
function deadline(row: SandboxInstance) {
  if (row.status === 'IDLE') return Math.min(row.expiresAt, row.idleUntil)
  return row.expiresAt
}

// 使用小时和分钟展示长任务，短任务精确到秒。
function duration(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  const minutes = Math.floor(seconds / 60)
  if (minutes >= 60) return Math.floor(minutes / 60) + ' 小时 ' + minutes % 60 + ' 分'
  if (minutes > 0) return minutes + ' 分 ' + seconds % 60 + ' 秒'
  return seconds + ' 秒'
}

// 用户确认期间实例可能被再次占用，最终状态以平台返回为准。
async function release(row: SandboxInstance) {
  if (row.status !== 'IDLE' || releasing.value || deadline(row) <= Date.now()) return
  if (!hasPermission('ai:sandbox:release:api')) return
  const current = generation
  const confirmed = await ElMessageBox.confirm('释放会话 ' + row.sessionId + ' 的空闲实例？未交付的临时文件可能丢失。',
    '释放沙箱实例', { type: 'warning', confirmButtonText: '释放实例', cancelButtonText: '取消' }).catch(() => false)
  if (!confirmed || generation !== current) return
  releasing.value = row.id
  try {
    const released = await agentConsole.releaseSandbox(row.id)
    if (generation !== current) return
    if (released) ElMessage.success('实例已释放')
    else ElMessage.warning('实例状态已变更，未释放')
  } catch {
    // 请求层已提示错误，仍需刷新，避免误操作已被占用的实例。
  } finally {
    if (generation === current) {
      releasing.value = ''
      await refresh()
    }
  }
}
</script>

<template>
    <div class="instance-toolbar">
      <el-radio-group v-model="filter" aria-label="按实例状态筛选">
        <el-radio-button value="ALL">全部 {{ instances.length }}</el-radio-button>
        <el-radio-button value="ACTIVE">使用中 {{ instances.length - idleCount }}</el-radio-button>
        <el-radio-button value="IDLE">空闲 {{ idleCount }}</el-radio-button>
      </el-radio-group>
      <el-input v-model="keyword" :prefix-icon="Search" clearable placeholder="搜索连接、模板、会话、用户或实例" aria-label="搜索沙箱实例" />
      <el-button :icon="Refresh" :loading="loading" :disabled="!!releasing" @click="refresh">刷新</el-button>
    </div>
    <p v-if="failed" class="load-error" role="alert">实例状态同步失败，请刷新后再操作。</p>
    <p v-else class="instance-hint">列表每 15 秒更新。仅可手动释放空闲实例，释放后再次调用将创建新的工作区。</p>
    <el-table v-loading="loading" :data="filtered" row-key="id" max-height="calc(100dvh - 250px)">
      <el-table-column label="模板 / 实例 ID" min-width="200" show-overflow-tooltip>
        <template #default="{ row }"><strong>{{ row.templateId }}</strong><small>{{ row.id }}</small></template>
      </el-table-column>
      <el-table-column label="连接" min-width="135" show-overflow-tooltip>
        <template #default="{ row }">{{ row.provider || 'aliyun-e2b' }}</template>
      </el-table-column>
      <el-table-column label="归属 / 会话 ID" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">Agent #{{ row.agentId }} · 用户 #{{ row.userId }}<small>{{ row.sessionId }}</small></template>
      </el-table-column>
      <el-table-column label="状态" width="94">
        <template #default="{ row }">
          <el-tag v-if="deadline(row) <= now" type="info">待同步</el-tag>
          <el-tag v-else-if="row.status === 'ACTIVE'" type="success">使用中</el-tag>
          <el-tag v-else type="info">空闲</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="已运行" min-width="120">
        <template #default="{ row }">{{ duration(now - row.createdAt) }}</template>
      </el-table-column>
      <el-table-column label="当前剩余时间" min-width="141">
        <template #default="{ row }">
          {{ duration(deadline(row) - now) }}
          <small v-if="row.status === 'IDLE'">空闲保留</small>
          <small v-else>当前有效期</small>
        </template>
      </el-table-column>
      <el-table-column label="最近启动耗时" min-width="128">
        <template #default="{ row }">{{ row.lastStartMillis }} ms</template>
      </el-table-column>
      <el-table-column label="复用次数" prop="reuseCount" width="92" align="center" />
      <el-table-column v-if="hasPermission('ai:sandbox:release:api')" label="操作" width="80" fixed="right">
        <template #default="{ row }">
          <el-button v-if="row.status === 'IDLE'" link type="danger" :loading="releasing === row.id"
            :disabled="failed || loading || !!releasing || deadline(row) <= now" @click="release(row)">释放</el-button>
          <span v-else>—</span>
        </template>
      </el-table-column>
      <template #empty>
        <span v-if="failed">无法获取实例</span>
        <span v-else-if="instances.length">没有符合条件的实例</span>
        <span v-else>当前没有使用中或空闲的沙箱实例</span>
      </template>
    </el-table>
</template>

<style scoped>
.instance-toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.instance-toolbar .el-input { flex: 1; min-width: 210px; max-width: 340px; margin-left: auto; }
.instance-hint, .load-error { margin: 15px 0 18px; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.6; }
.load-error { color: var(--el-color-danger); }
small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--el-text-color-secondary); font-size: 12px; }
@media (max-width: 640px) {
  .instance-toolbar .el-input { max-width: none; margin-left: 0; }
  .instance-toolbar .el-radio-group { width: 100%; }
}
</style>
