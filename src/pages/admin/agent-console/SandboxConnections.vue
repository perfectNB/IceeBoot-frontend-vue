<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Plus, Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance } from 'element-plus'
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { sandboxConnections, type SandboxConnection, type SandboxConnectionInput } from '@/api/sandboxConnections'
import { isMockEnabled } from '@/config/mock'
import { hasPermission } from '@/utils/permission'
import './console.scss'

const rows = ref<SandboxConnection[]>([])
const loading = ref(false)
const saving = ref(false)
const failed = ref(false)
const testing = ref('')
const visible = ref(false)
const form = ref<FormInstance>()
const draft = ref<SandboxConnectionInput>()
const can = (action: string) => !isMockEnabled() && hasPermission('ai:sandbox:connection:' + action + ':api')

async function load() {
  loading.value = true
  try {
    rows.value = await sandboxConnections.list()
    failed.value = false
  } catch {
    failed.value = true
    rows.value = []
  } finally {
    loading.value = false
  }
}
onMounted(load)

function edit(row?: SandboxConnection) {
  draft.value = {
    name: row?.name ?? '', code: row?.code ?? '', engine: row?.engine ?? 'E2B',
    endpoint: row?.endpoint ?? '', domain: row?.domain ?? '', apiKey: '',
    enabled: row?.enabled ?? true, revision: row?.revision ?? 0,
  }
  visible.value = true
}

async function save() {
  if (saving.value || !draft.value || !await form.value?.validate().catch(() => false)) return
  const input = draft.value
  if (input.revision && !input.enabled && rows.value.find(row => row.code === input.code)?.enabled) {
    const confirmed = await ElMessageBox.confirm('停用后，引用此连接的历史版本也无法启动新任务。', '停用连接', {
      confirmButtonText: '停用', cancelButtonText: '取消', type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
  }
  saving.value = true
  try {
    await sandboxConnections.save(input)
    visible.value = false
    ElMessage.success('连接已保存')
    await load()
  } finally {
    saving.value = false
  }
}

async function testConnection(row: SandboxConnection) {
  testing.value = row.code
  try {
    await sandboxConnections.test(row.code)
    ElMessage.success(row.name + ' 管理接口连接成功')
  } finally {
    testing.value = ''
  }
}
</script>

<template>
  <main class="agent-console admin-page">
    <AdminPageHeader title="沙箱连接" :count="rows.length" description="管理执行环境和访问凭据。每个沙箱模板选择一条连接。">
      <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      <el-button v-if="can('create')" type="primary" :icon="Plus" @click="edit()">新建连接</el-button>
    </AdminPageHeader>
    <section class="console-panel">
      <el-table v-loading="loading" :data="rows" row-key="code" :empty-text="failed ? '加载失败，请刷新重试' : '暂无连接'">
        <el-table-column label="连接名称" min-width="200">
          <template #default="{ row }"><strong>{{ row.name }}</strong><small>{{ row.code }}</small></template>
        </el-table-column>
        <el-table-column label="引擎" prop="engine" width="150" />
        <el-table-column label="管理地址" min-width="220" show-overflow-tooltip>
          <template #default="{ row }">{{ row.endpoint || (row.engine === 'DOCKER' ? '本机 Docker' : '未配置') }}<small v-if="row.builtIn">由服务端配置</small></template>
        </el-table-column>
        <el-table-column label="运行方式" width="140">
          <template #default="{ row }">{{ row.reusable && !row.persistent ? '支持会话复用' : '每轮独立' }}<small v-if="row.persistent">持久目录同步</small></template>
        </el-table-column>
        <el-table-column label="状态" width="112">
          <template #default="{ row }">
            <el-tag :type="row.enabled ? 'success' : 'info'" effect="light">{{ row.enabled ? '已启用' : row.builtIn ? '未配置' : '已停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" fixed="right" width="170" align="right">
          <template #default="{ row }">
            <el-button v-if="can('test')" link type="primary" :loading="testing === row.code" :disabled="!row.enabled || !!testing" @click="testConnection(row)">测试连接</el-button>
            <el-button v-if="can('update') && !row.builtIn" link type="primary" @click="edit(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>
    <el-dialog v-model="visible" :title="draft?.revision ? '编辑连接' : '新建连接'" width="min(540px, 94vw)" destroy-on-close
      :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" @closed="draft = undefined">
      <el-form v-if="draft" ref="form" :model="draft" label-position="top" :disabled="saving" @submit.prevent="save">
        <el-form-item label="连接名称" prop="name" :rules="{ required: true, message: '请填写名称' }">
          <el-input v-model.trim="draft.name" maxlength="120" placeholder="例如，数据分析环境" />
        </el-form-item>
        <el-form-item label="连接编码" prop="code" :rules="{ required: true, pattern: /^[a-z][a-z0-9_-]{0,63}$/, message: '以小写字母开头，最多 64 位，可用小写字母、数字、下划线和短横线' }">
          <el-input v-model.trim="draft.code" :disabled="!!draft.revision" placeholder="例如，data-analysis" />
        </el-form-item>
        <el-form-item label="引擎" prop="engine">
          <el-radio-group v-model="draft.engine" :disabled="!!draft.revision" @change="draft.domain = ''; draft.apiKey = ''">
            <el-radio-button value="E2B">E2B 兼容</el-radio-button>
            <el-radio-button value="OPENSANDBOX">OpenSandbox</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="管理地址" prop="endpoint" :rules="{ required: true, message: '请填写服务端允许的地址' }">
          <el-input v-model.trim="draft.endpoint" :disabled="!!draft.revision" placeholder="https://sandbox.example.com" />
          <small>须在服务端允许列表中，保存后无法更换地址或引擎。</small>
        </el-form-item>
        <el-form-item v-if="draft.engine === 'E2B'" label="沙箱域名" prop="domain" :rules="{ required: true, message: '请填写域名' }">
          <el-input v-model.trim="draft.domain" :disabled="!!draft.revision" placeholder="sandbox.example.com" />
        </el-form-item>
        <el-form-item label="API Key" prop="apiKey" :rules="{ required: !draft.revision, message: '请填写访问密钥' }">
          <el-input v-model.trim="draft.apiKey" type="password" autocomplete="new-password" :placeholder="draft.revision ? '留空保留现有密钥' : '输入访问密钥'" />
        </el-form-item>
        <el-form-item label="启用连接"><el-switch v-model="draft.enabled" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存连接</el-button>
      </template>
    </el-dialog>
  </main>
</template>

<style scoped>
small { display: block; margin-top: 4px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.5; }
strong { color: var(--el-text-color-primary); font-weight: 600; }
</style>
