<script setup lang="ts">
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { computed, onMounted, ref } from 'vue'
import { Plus, Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance } from 'element-plus'
import { agentConsole, providers, type ModelConfig, type Provider } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'
import JsonField from './components/JsonField.vue'
import './console.scss'

const providerBaseUrls: Record<Provider, string> = {
  GPT: 'https://api.openai.com/v1',
  CLAUDE: 'https://api.anthropic.com',
  GEMINI: 'https://generativelanguage.googleapis.com',
  QWEN: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  DEEPSEEK: 'https://api.deepseek.com',
  GLM: 'https://open.bigmodel.cn/api/paas/v4',
  KIMI: 'https://api.moonshot.cn/v1',
  MINIMAX: 'https://api.minimax.cn/v1',
}
const rows = ref<ModelConfig[]>([]),
  loading = ref(false),
  saving = ref(false),
  visible = ref(false),
  testVisible = ref(false),
  testing = ref(false),
  jsonValid = ref(true),
  keyword = ref(''),
  providerFilter = ref('all'),
  advanced = ref<string[]>([])
const formRef = ref<FormInstance>(),
  input = ref(''),
  output = ref(''),
  selected = ref<ModelConfig>()
// 只有用户明确开启图片输入后，模型才可接收图片。
function empty(): ModelConfig {
  return {
    name: '',
    provider: 'GPT',
    protocol: 'OPENAI_CHAT',
    baseUrl: providerBaseUrls.GPT,
    apiKey: '',
    model: '',
    enabled: true,
    visionEnabled: false,
    contextWindow: 128000,
    generation: { maxTokens: 8192, thinking: false, extra: {} },
  }
}
const form = ref<ModelConfig>(empty())
const filtered = computed(() => rows.value.filter((row) =>
  `${row.name} ${row.model} ${row.provider}`.toLowerCase().includes(keyword.value.toLowerCase()) &&
  (providerFilter.value === 'all' || row.provider === providerFilter.value)))
const enabledCount = computed(() => rows.value.filter((row) => row.enabled).length)
const providerCount = computed(() => new Set(rows.value.map((row) => row.provider)).size)
const protocolLabels: Record<string, string> = {
  OPENAI_CHAT: 'Chat Completions / 兼容接口', OPENAI_RESPONSES: 'OpenAI Responses', ANTHROPIC: 'Anthropic', GEMINI: 'Gemini',
}

let loadVersion = 0
async function load() {
  const version = ++loadVersion
  loading.value = true
  try {
    const result = await agentConsole.getModels()
    if (version === loadVersion) rows.value = result
  } finally {
    if (version === loadVersion) loading.value = false
  }
}
// 兼容未配置视觉能力的旧版连接。
function edit(row?: ModelConfig) {
  form.value = row ? JSON.parse(JSON.stringify(row)) : empty()
  form.value.generation ||= { extra: {} }
  form.value.visionEnabled ??= false
  jsonValid.value = true
  advanced.value = []
  visible.value = true
}
// 切换供应商后需要重新确认其模型是否支持视觉。
function providerChanged(value: Provider) {
  form.value.visionEnabled = false
  form.value.baseUrl = providerBaseUrls[value]
  form.value.protocol =
    value === 'CLAUDE' ? 'ANTHROPIC' : value === 'GEMINI' ? 'GEMINI' : 'OPENAI_CHAT'
  formRef.value?.clearValidate('baseUrl')
}
async function save() {
  if (saving.value || !jsonValid.value) return
  saving.value = true
  try {
    if (!(await formRef.value?.validate().catch(() => false))) return
    if ((form.value.inputPricePerMillion == null) !== (form.value.outputPricePerMillion == null)) {
      ElMessage.warning('请同时填写输入和输出单价')
      return
    }
    await agentConsole.saveModel(form.value)
    visible.value = false
    ElMessage.success('模型连接已保存')
    await load()
  } finally {
    saving.value = false
  }
}
async function remove(row: ModelConfig) {
  const confirmed = await ElMessageBox.confirm(
    `删除模型连接“${row.name}”？已发布版本仍保留原配置。`,
    '删除模型连接',
    { type: 'warning' },
  ).then(() => true).catch(() => false)
  if (!confirmed) return
  await agentConsole.deleteModel(row.id!)
  await load()
}
let testVersion = 0
function test(row: ModelConfig) {
  testVersion++
  testing.value = false
  selected.value = row
  input.value = ''
  output.value = ''
  testVisible.value = true
}
async function invoke() {
  if (testing.value || !input.value.trim() || !selected.value) return
  const version = ++testVersion
  testing.value = true
  output.value = ''
  try {
    const result = await agentConsole.invokeModel(selected.value.id!, input.value)
    if (version === testVersion) output.value = result
  } finally {
    if (version === testVersion) testing.value = false
  }
}
const rotating = ref(false)
async function rotateSecrets() {
  const confirmed = await ElMessageBox.confirm(
    '请先配置当前主密钥、独立的密钥标识和历史解密密钥，并备份数据库。本操作会重加密存量凭据及发布快照。',
    '轮换存储密文',
    { type: 'warning', confirmButtonText: '开始轮换' },
  ).then(() => true).catch(() => false)
  if (!confirmed) return
  rotating.value = true
  try {
    const result = await agentConsole.rotateSecrets()
    ElMessage.success(`已处理 ${result.updatedRows} 条记录，当前密钥标识：${result.activeKeyId}`)
    await load()
  } finally {
    rotating.value = false
  }
}
onMounted(load)
</script>
<template>
  <main class="agent-console model-workbench admin-page">
    <AdminPageHeader :title="$t('workbench.modelConnections')" :count="rows.length" :description="$t('workbench.models.manageProvidersModelsAndCustomEndpointsFor')">
      <el-button :icon="Refresh" :loading="loading" @click="load">{{ $t('common.refresh') }}</el-button>
      <el-button v-if="hasPermission('ai:model:write') && hasPermission('ai:model:create:api')" type="primary" :icon="Plus" @click="edit()">{{ $t('workbench.newConnection') }}</el-button>
    </AdminPageHeader>
    <div class="console-stats">
      <div><span>{{ $t('workbench.models.configuredConnections') }}</span><strong>{{ rows.length }}</strong></div>
      <div><span>{{ $t('workbench.enableConnection') }}</span><strong>{{ enabledCount }}</strong></div>
      <div><span>{{ $t('workbench.models.connectedProviders') }}</span><strong>{{ providerCount }}</strong></div>
      <p>{{ $t('workbench.models.reuseAConnectionAcrossAgentsOrChoose') }}</p>
    </div>
    <section class="console-panel model-list-panel">
      <div class="console-toolbar">
        <el-input v-model="keyword" :prefix-icon="Search" clearable :placeholder="$t('workbench.models.searchConnectionsModelsOrProviders')" :aria-label="$t('workbench.models.searchModelConnections')" class="model-search" />
        <el-select v-model="providerFilter" :aria-label="$t('workbench.models.filterByProvider')" class="provider-filter"><el-option :label="$t('workbench.models.allProviders')" value="all" /><el-option v-for="provider in providers" :key="provider" :label="provider" :value="provider" /></el-select>
        <span class="toolbar-caption">{{ filtered.length }} {{ $t('workbench.models.connections') }}</span>
      </div>
      <el-table v-loading="loading" :data="filtered" class="console-resource-table">
        <template #empty>
          <el-empty :description="rows.length ? '没有匹配的模型连接' : '连接你的第一个模型'" :image-size="90">
            <p class="field-help">{{ rows.length ? '尝试其他关键词或供应商。' : '准备接入地址、实际模型名称和 API Key，即可开始配置。' }}</p>
            <el-button v-if="!rows.length && hasPermission('ai:model:write') && hasPermission('ai:model:create:api')" type="primary" :icon="Plus" @click="edit()">{{ $t('workbench.newConnection') }}</el-button>
          </el-empty>
        </template>
        <el-table-column :label="$t('workbench.models.connectionModel')" min-width="220"><template #default="{ row }"><div class="model-identity"><span class="provider-mark">{{ row.provider.slice(0, 2) }}</span><div><strong>{{ row.name }} <el-tag v-if="row.visionEnabled" size="small" effect="plain">视觉</el-tag></strong><span>{{ row.model }}</span></div></div></template></el-table-column>
        <el-table-column prop="provider" :label="$t('workbench.provider')" width="130" />
        <el-table-column :label="$t('workbench.models.endpoint')" min-width="220" show-overflow-tooltip><template #default="{ row }"><span class="model-endpoint">{{ row.baseUrl }}</span></template></el-table-column>
        <el-table-column :label="$t('workbench.models.protocol')" min-width="150"><template #default="{ row }"><span class="protocol-caption">{{ protocolLabels[row.protocol] || row.protocol }}</span></template></el-table-column>
        <el-table-column :label="$t('common.status')" width="95"><template #default="{ row }"><el-tag :type="row.enabled ? 'success' : 'info'" effect="light">{{ row.enabled ? '已启用' : '已禁用' }}</el-tag></template></el-table-column>
        <el-table-column :label="$t('common.action')" width="175" fixed="right"><template #default="{ row }">
          <el-button v-if="hasPermission('ai:model:invoke')" link type="primary" :disabled="!row.enabled" @click="test(row)">{{ $t('workbench.test') }}</el-button>
          <el-button v-if="hasPermission('ai:model:write') && hasPermission('ai:model:update:api')" link type="primary" @click="edit(row)">{{ $t('common.edit') }}</el-button>
          <el-button v-if="hasPermission('ai:model:write') && hasPermission('ai:model:delete:api')" link type="danger" @click="remove(row)">{{ $t('common.delete') }}</el-button>
        </template></el-table-column>
      </el-table>
      <div class="table-maintenance"><p>{{ $t('workbench.models.apiKeysAreEncryptedAtRestAnd') }}</p><el-button v-if="hasPermission('ai:secret:rotate')" link :loading="rotating" @click="rotateSecrets">{{ $t('workbench.models.rotateStoredCiphertext') }}</el-button></div>
    </section>
    <el-dialog v-model="visible" :title="form.id ? '编辑模型连接' : '新建模型连接'" width="min(820px,94vw)" class="agent-settings model-settings" :close-on-click-modal="false" destroy-on-close>
      <div class="settings-overview compact-overview"><div><span class="overview-kicker">{{ $t('workbench.models.modelConnectionSettings') }}</span><h2>{{ form.name || '连接你的模型' }}</h2><p>{{ $t('workbench.models.enterConnectionDetailsAndAdjustOptionalModel') }}</p></div><el-tag type="info">{{ form.provider }}</el-tag></div>
      <el-form ref="formRef" :model="form" label-position="top">
        <div class="form-section-label"><span>01</span><div><h3>{{ $t('workbench.models.connectionDetails') }}</h3><p>{{ $t('workbench.models.chooseADescriptiveNameAndTheProtocol') }}</p></div></div>
        <div class="form-grid">
          <el-form-item :label="$t('workbench.models.connectionName')" prop="name" :rules="[{ required: true, whitespace: true, message: '请填写连接名称', trigger: 'blur' }]"><el-input v-model="form.name" maxlength="120" :placeholder="$t('workbench.models.forExampleDevelopmentPrimaryModel')" /></el-form-item>
          <el-form-item :label="$t('workbench.provider')" required><el-select v-model="form.provider" @change="providerChanged"><el-option v-for="provider in providers" :key="provider" :value="provider" :label="provider" /></el-select></el-form-item>
        </div>
        <el-form-item :label="$t('workbench.models.apiProtocol')" required><el-select v-model="form.protocol">
          <el-option v-if="form.provider === 'CLAUDE'" label="Anthropic" value="ANTHROPIC" /><el-option v-else-if="form.provider === 'GEMINI'" label="Gemini" value="GEMINI" />
          <template v-else><el-option :label="$t('workbench.models.openaiChatCompletionsCompatibleEndpoint')" value="OPENAI_CHAT" /><el-option v-if="form.provider === 'GPT'" label="OpenAI Responses" value="OPENAI_RESPONSES" /></template>
        </el-select><p class="field-help">{{ $t('workbench.models.chooseTheProviderSProtocolCompatibleEndpoints') }}</p></el-form-item>
        <el-form-item :label="$t('workbench.models.endpointBaseURL')" prop="baseUrl" :rules="[{ required: true, message: '请填写接入地址', trigger: 'blur' }, { pattern: /^https?:\/\//, message: '请填写以 https:// 或 http:// 开头的地址', trigger: 'blur' }]"><el-input v-model="form.baseUrl" type="url" :placeholder="$t('workbench.models.filledFromProviderDefaultsOrEnterA')" /><p class="field-help">{{ $t('workbench.models.selectingAProviderFillsItsBaseURL') }}</p></el-form-item>
        <div class="form-section-label"><span>02</span><div><h3>{{ $t('workbench.models.modelAndCredentials') }}</h3><p>{{ $t('workbench.models.useTheModelIDAndAPIKey') }}</p></div></div>
        <div class="form-grid">
          <el-form-item :label="$t('workbench.models.modelName')" prop="model" :rules="[{ required: true, whitespace: true, message: '请填写实际模型名称', trigger: 'blur' }]"><el-input v-model="form.model" :placeholder="$t('workbench.models.enterTheProviderSModelID')" /><p class="field-help">{{ $t('workbench.models.thisIDIdentifiesTheModelInAPI') }}</p></el-form-item>
          <el-form-item label="API Key" prop="apiKey" :rules="[{ required: true, message: '请填写 API Key', trigger: 'blur' }]"><el-input v-model="form.apiKey" type="password" show-password autocomplete="new-password" :placeholder="form.id ? '保留星号表示不修改' : '填写此连接使用的 API Key'" /><p class="field-help">{{ form.id ? '保留 ******** 表示继续使用原密钥；输入新值会替换。' : '保存后加密存储，后续编辑只显示脱敏占位符。' }}</p></el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="输入单价（元 / 百万 Token）"><el-input-number v-model="form.inputPricePerMillion" :min="0" :max="99999999.999999" :precision="6" :controls="false" :placeholder="$t('workbench.optional')" /></el-form-item>
          <el-form-item label="输出单价（元 / 百万 Token）"><el-input-number v-model="form.outputPricePerMillion" :min="0" :max="99999999.999999" :precision="6" :controls="false" :placeholder="$t('workbench.optional')" /></el-form-item>
        </div>
        <p class="field-help">填 0 表示免费。新单价用于后续调用，已记录费用保留原金额。</p>
        <div class="setting-switch-row">
          <div><strong>图片输入</strong><p>确认此模型支持视觉后开启。智能体可直接看图，启用沙箱后还可查看工作区图片。</p></div>
          <el-switch v-model="form.visionEnabled" aria-label="支持图片输入" />
        </div>
        <div class="setting-switch-row"><div><strong>{{ $t('workbench.enableConnection') }}</strong><p>{{ $t('workbench.models.enableThisConnectionToMakeItAvailable') }}</p></div><el-switch v-model="form.enabled" :aria-label="$t('workbench.models.enableModelConnection')" /></div>
        <el-collapse v-model="advanced" class="advanced-settings">
          <el-collapse-item :title="$t('workbench.models.defaultModelParametersOptional')" name="generation">
            <p class="field-help advanced-intro">{{ $t('workbench.models.agentsInheritTheseValuesAndCanOverride') }}</p>
            <div class="form-grid">
              <el-form-item :label="$t('workbench.models.contextWindow')"><el-input-number v-model="form.contextWindow" :min="1024" :step="1024" /><p class="field-help">{{ $t('workbench.models.enterTheContextLengthSupportedByThe') }}</p></el-form-item>
              <el-form-item :label="$t('workbench.maximumOutputTokens')"><el-input-number v-model="form.generation.maxTokens" :min="1" :max="1048576" /></el-form-item>
              <el-form-item :label="$t('workbench.temperature')"><el-input-number :model-value="form.generation.temperature" :min="0" :max="2" :step="0.1" :placeholder="$t('workbench.modelDefault')" @change="form.generation.temperature = $event" /></el-form-item>
              <el-form-item :label="$t('workbench.thinkingMode')"><el-switch v-model="form.generation.thinking" :aria-label="$t('workbench.models.enableReasoningByDefault')" /></el-form-item>
              <el-form-item :label="$t('workbench.reasoningEffort')"><el-select v-model="form.generation.reasoningEffort" clearable :placeholder="$t('workbench.modelDefault')"><el-option v-for="effort in ['low', 'medium', 'high']" :key="effort" :label="effort" :value="effort" /></el-select></el-form-item>
              <el-form-item :label="$t('workbench.thinkingBudget')"><el-input-number :model-value="form.generation.thinkingBudget" :min="1024" :step="1024" :placeholder="$t('workbench.optional')" @change="form.generation.thinkingBudget = $event" /></el-form-item>
            </div>
          </el-collapse-item>
          <el-collapse-item :title="$t('workbench.models.providerParametersAdvanced')" name="extra">
            <p class="field-help advanced-intro">{{ $t('workbench.models.enterProviderSpecificOptionsOnlyWhenRequired') }}</p>
            <el-form-item :label="$t('workbench.models.extraParametersJSON')"><JsonField :model-value="form.generation.extra || {}" :label="$t('workbench.models.additionalProviderParameters')" :rows="5" @update:model-value="form.generation.extra = $event" @valid="jsonValid = $event" /></el-form-item>
          </el-collapse-item>
        </el-collapse>
      </el-form>
      <template #footer><div class="settings-footer"><div class="footer-state"><strong>{{ $t('workbench.models.saveTheConnectionToTestIt') }}</strong><span>{{ $t('workbench.models.republishExistingAgentsToApplyConnectionChanges') }}</span></div><span class="spacer" /><el-button @click="visible = false">{{ $t('common.cancel') }}</el-button><el-button type="primary" :loading="saving" :disabled="!jsonValid" @click="save">{{ $t('workbench.models.saveConnection') }}</el-button></div></template>
    </el-dialog>
    <el-dialog v-model="testVisible" :title="`测试连接 · ${selected?.name || ''}`" width="min(760px,94vw)" class="agent-settings" :close-on-click-modal="!testing">
      <div class="test-context"><el-tag type="info">{{ selected?.provider }}</el-tag><span>{{ selected?.model }}</span></div>
      <p class="field-help">{{ $t('workbench.models.thisSendsARealModelRequestUsing') }}</p>
      <el-form label-position="top"><el-form-item :label="$t('workbench.models.testInput')"><el-input v-model="input" type="textarea" :rows="4" :disabled="testing" :placeholder="$t('workbench.models.askAShortQuestionToCheckThe')" /></el-form-item></el-form>
      <el-button type="primary" :loading="testing" :disabled="!input.trim()" @click="invoke">{{ testing ? '模型响应中' : '发送测试请求' }}</el-button>
      <p v-if="testing" role="status" class="field-help">{{ $t('workbench.models.waitingForTheModelKeepThisWindow') }}</p>
      <pre v-if="output" class="agent-output">{{ output }}</pre>
    </el-dialog>
  </main>
</template>
<style scoped>
.model-list-panel { padding: 0; overflow: hidden; }
.model-list-panel .console-toolbar { padding: 20px 22px; margin: 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.model-search { max-width: 360px; }
.provider-filter { width: 160px; }
.model-identity { display: flex; align-items: center; gap: 12px; padding: 6px 0; }
.provider-mark { flex-shrink: 0; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; color: var(--el-color-primary); background: var(--el-color-primary-light-9); font-size: 12px; font-weight: 700; letter-spacing: .5px; }
.model-identity div { display: flex; flex-direction: column; min-width: 0; gap: 3px; }
.model-identity strong { font-size: 14px; font-weight: 600; color: var(--el-text-color-primary); overflow-wrap: anywhere; }
.model-identity div > span, .protocol-caption { font-size: 12px; color: var(--el-text-color-regular); }
.model-endpoint { font-family: 'SFMono-Regular', Consolas, monospace; font-size: 12px; color: var(--el-text-color-regular); }
.table-maintenance { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 22px; background: var(--el-fill-color-lighter); }
.table-maintenance p { margin: 0; font-size: 12px; color: var(--el-text-color-regular); }
.test-context { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
@media (max-width: 640px) { .model-search { max-width: none; } .provider-filter { width: 100%; } .table-maintenance { flex-wrap: wrap; } }
</style>
