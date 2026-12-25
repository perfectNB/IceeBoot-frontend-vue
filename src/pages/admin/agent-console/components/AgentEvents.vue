<script setup lang="ts">
// @author CodeIcee
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { agentConsole, type AgentDelivery, type AgentEventSettings } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{ agentId: number; agentName: string; published: boolean }>()
const emit = defineEmits<{ close: [] }>()
const visible = ref(true)
const tab = ref('config')
const config = ref<AgentEventSettings>()
const originalUrl = ref('')
const loading = ref(false)
const saving = ref(false)
const rows = ref<AgentDelivery[]>([])
const historyLoading = ref(false)
const historyError = ref(false)
const offset = ref(0)
const retrying = ref<number>()
const labels = { PENDING: '待投递', SENDING: '投递中', DELIVERED: '已送达', FAILED: '已失败', SKIPPED: '已跳过' }
const types = { WAITING_HUMAN: '等待答复', ARTIFACT: '文件交付', FINISHED: '执行结束' }
const editable = computed(() => hasPermission('ai:event:update:api'))
let alive = true

// 修改地址时清空旧签名占位符，避免跨地址复制。
function changeUrl(url: string) {
  if (!config.value) return
  if (url !== originalUrl.value && config.value.secret === '********') config.value.secret = ''
}

// 关闭后忽略迟到的响应，并销毁表单中的临时密钥。
onBeforeUnmount(() => {
  alive = false
  config.value = undefined
})

// 读取当前智能体专属设置。
async function load() {
  loading.value = true
  try {
    const result = await agentConsole.eventSettings(props.agentId)
    if (!alive) return
    config.value = result
    originalUrl.value = result.webhookUrl
  } catch {
    config.value = undefined
  } finally {
    loading.value = false
  }
}

// 事件名与授权范围来自服务端绑定，URL 留空只发布本地通知。
async function save() {
  const form = config.value
  if (!form || !editable.value || saving.value) return
  if (!/^[a-z][a-z0-9_.-]{0,79}$/.test(form.eventName)) {
    ElMessage.warning('请输入以小写字母开头的事件名，可使用数字、点、下划线及短横线')
    return
  }
  if (form.webhookUrl) {
    const unchanged = form.webhookUrl === originalUrl.value && form.secret === '********'
    if (!unchanged && form.secret.trim().length < 32) {
      ElMessage.warning('请填写至少 32 个字符的签名密钥')
      return
    }
  } else {
    form.secret = ''
  }
  saving.value = true
  try {
    const result = await agentConsole.saveEventSettings(props.agentId, { ...form })
    if (!alive) return
    config.value = result
    originalUrl.value = result.webhookUrl
    ElMessage.success('业务事件配置已保存')
  } catch {
    // 全局请求层提示失败原因，保留本次输入。
  } finally {
    saving.value = false
  }
}

// 打开记录页时才加载投递历史。
function openTab(name: string | number) {
  if (name === 'logs') void history()
}

// 投递标签使用与任务状态一致的配色。
function labelType(status: AgentDelivery['status']) {
  if (status === 'DELIVERED') return 'success'
  if (status === 'FAILED') return 'danger'
  return 'info'
}

// 投递历史按需加载，不在后台持续轮询。
async function history(start = 0) {
  if (historyLoading.value || !hasPermission('ai:event:deliveries:api')) return
  historyLoading.value = true
  historyError.value = false
  try {
    const result = await agentConsole.deliveries(props.agentId, start)
    if (!alive) return
    rows.value = result
    offset.value = start
  } catch {
    historyError.value = true
  } finally {
    historyLoading.value = false
  }
}

// 只重投选中的通知，不重跑智能体。
async function retry(item: AgentDelivery) {
  if (retrying.value || item.status !== 'FAILED' || !hasPermission('ai:event:retry:api')) return
  retrying.value = item.id
  try {
    await agentConsole.retryDelivery(props.agentId, item.id)
    if (!alive) return
    ElMessage.success('已排队重投通知')
    await history(offset.value)
  } catch {
    // 统一错误处理保留原始投递状态。
  } finally {
    retrying.value = undefined
  }
}

onMounted(load)
</script>

<template>
  <el-dialog v-model="visible" width="min(780px, 95vw)" title="业务事件" :close-on-click-modal="false" @closed="emit('close')">
    <div class="event-heading"><strong>{{ agentName }}</strong><el-tag v-if="!published" type="warning">发布后可触发</el-tag></div>
    <el-tabs v-model="tab" @tab-change="openTab">
      <el-tab-pane label="触发与通知" name="config">
        <div v-loading="loading" class="event-form">
          <el-form v-if="config" label-position="top" :disabled="!editable || saving" @submit.prevent="save">
            <div class="event-row">
              <div><strong>启用事件触发与通知</strong><p>业务服务使用当前登录用户的权限触发已发布的智能体。</p></div>
              <el-switch v-model="config.enabled" aria-label="接收业务事件" />
            </div>
            <el-form-item label="事件名" required>
              <el-input v-model.trim="config.eventName" placeholder="例如 order.paid" maxlength="80" />
              <p>全局唯一。相同用户及事件编号重复提交时复用原任务。</p>
            </el-form-item>
            <el-form-item label="订阅通知">
              <el-checkbox-group v-model="config.noticeTypes">
                <el-checkbox value="WAITING_HUMAN">等待答复</el-checkbox>
                <el-checkbox value="ARTIFACT">文件交付</el-checkbox>
                <el-checkbox value="FINISHED">执行结束</el-checkbox>
              </el-checkbox-group>
              <p>覆盖启用后由业务事件、控制台及 AgentClient.submit 新提交的后台任务。留空时仅接收业务事件。</p>
            </el-form-item>
            <el-form-item label="Webhook 地址（可选）">
              <el-input v-model.trim="config.webhookUrl" placeholder="https://example.com/hooks/agent" clearable maxlength="512" @input="changeUrl" />
              <p>默认发送 Spring 本地通知。填写公网 HTTPS 地址可额外接收待办、产物与任务结束通知，只发送状态及编号。</p>
            </el-form-item>
            <el-form-item v-if="config.webhookUrl" label="签名密钥" required>
              <el-input v-model="config.secret" type="password" autocomplete="new-password" placeholder="至少 32 个字符的随机密钥" maxlength="256" />
              <p>使用 HMAC-SHA256 签名。更换地址需重新填写密钥，保存后只显示掩码。</p>
            </el-form-item>
            <p class="muted">修改配置立即生效，旧配置下未投递的通知将跳过。</p>
          </el-form>
          <el-empty v-else-if="!loading" description="配置读取失败"><el-button @click="load">重试</el-button></el-empty>
        </div>
      </el-tab-pane>
      <el-tab-pane v-if="hasPermission('ai:event:deliveries:api')" label="投递记录" name="logs">
        <div class="event-row"><p>失败后自动重试 3 次。手动重投只发送通知。</p>
          <el-button size="small" :loading="historyLoading" @click="history(offset)">刷新</el-button></div>
        <div v-loading="historyLoading" class="deliveries">
          <el-empty v-if="historyError" description="通知记录读取失败" />
          <el-empty v-else-if="!rows.length && !historyLoading" description="暂无投递记录" />
          <article v-for="row in rows" v-else :key="row.id" class="event-row notice">
            <div>
              <strong>{{ types[row.type] }} · {{ row.channel }}</strong>
              <p>#{{ row.id }} · {{ row.eventName }} · {{ new Date(row.updatedAt).toLocaleString() }}</p>
              <p>任务 {{ row.runId }} · {{ row.runStatus }}</p>
              <p v-if="row.type !== 'FINISHED'">关联编号 {{ row.referenceId }}</p>
              <p>已尝试 {{ row.attempts }} 次 {{ row.detail }}</p>
              <p v-if="row.status === 'PENDING' && row.attempts">下次投递 {{ new Date(row.nextAt).toLocaleString() }}</p>
            </div>
            <div class="notice-actions">
              <el-tag :type="labelType(row.status)">{{ labels[row.status] }}</el-tag>
              <el-button v-if="row.status === 'FAILED' && hasPermission('ai:event:retry:api')" link type="primary"
                :loading="retrying === row.id" :disabled="!!retrying || historyLoading" @click="retry(row)">重投通知</el-button>
            </div>
          </article>
        </div>
        <div class="pager">
          <el-button :disabled="!offset || historyLoading" @click="history(offset - 50)">上一页</el-button>
          <el-button :disabled="rows.length < 50 || historyLoading || historyError" @click="history(offset + 50)">下一页</el-button>
        </div>
      </el-tab-pane>
    </el-tabs>
    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
      <el-button v-if="tab === 'config' && editable && config" type="primary" :loading="saving" @click="save">保存配置</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.event-heading, .event-row, .pager { display: flex; align-items: center; gap: 12px; }
.event-heading { margin-bottom: 10px; overflow-wrap: anywhere; }
.event-row { justify-content: space-between; margin-bottom: 14px; }
.event-row p, .event-form p { font-size: 13px; color: var(--el-text-color-secondary); line-height: 1.6; margin: 5px 0 0; }
.event-form, .deliveries { min-height: 180px; max-height: 52vh; overflow-y: auto; padding: 6px 10px 6px 0; }
.notice { border-bottom: 1px solid var(--el-border-color-light); padding-bottom: 12px; overflow-wrap: anywhere; }
.notice-actions { display: grid; gap: 8px; flex-shrink: 0; }
.pager { justify-content: end; margin-top: 12px; }
.muted { background: var(--el-fill-color-light); padding: 10px; border-radius: 8px; }
</style>
