<script setup lang="ts">
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox, type FormInstance, type FormItemRule, type FormRules } from 'element-plus'
import { Collection, Connection, Document, Files, Plus, Refresh, Search, Tools } from '@element-plus/icons-vue'
import { agentConsole, type Capability, type CapabilityKind } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'
import McpToolPicker from './components/McpToolPicker.vue'
import KnowledgeDocuments from './components/KnowledgeDocuments.vue'
import { legacyChoices, sandboxConnections, type SandboxChoice } from '@/api/sandboxConnections'
import SandboxInstances from './components/SandboxInstances.vue'
import SkillImportDialog from './components/SkillImportDialog.vue'
import SkillVersions from './components/SkillVersions.vue'
import HttpToolFields from './components/HttpToolFields.vue'
import JsonField from './components/JsonField.vue'
import KeyValueField from './components/KeyValueField.vue'
import './console.scss'

const route = useRoute()
const catalog = {
  skills: { kind: 'SKILL', title: '技能', icon: Collection, example: 'report_analysis', nameExample: '报告分析助手', description: '把使用说明、脚本和参考资料整理成可复用的 Skill。', hint: '说明 Agent 什么时候使用这项技能，以及如何完成任务。' },
  tools: { kind: 'TOOL', title: '工具', icon: Tools, example: 'search_orders', nameExample: '查询订单', description: '将 HTTP 接口或沙箱命令开放为 Agent 可调用的工具。', hint: '工具的用途和参数越清楚，Agent 越容易正确调用。' },
  mcps: { kind: 'MCP', title: 'MCP 服务', icon: Connection, example: 'project_docs', nameExample: '项目文档服务', description: '接入远程 MCP 服务，按工具名称明确开放范围。', hint: '输入服务地址和认证信息，可测试连接并选择公开给智能体的工具。' },
  sandboxes: { kind: 'SANDBOX', title: '沙箱模板', icon: Files, example: 'python_workspace', nameExample: 'Python 数据分析环境', description: '登记沙箱供应商和模板，为不同 Agent 选择合适的执行环境。', hint: '填写所选供应商的模板标识，不需要在这里填写平台密钥。' },
  knowledge: { kind: 'KNOWLEDGE', title: '知识库', icon: Document, example: 'product_knowledge', nameExample: '产品文档检索', description: '管理本地文档或连接外部 HTTP 检索服务，供已授权的智能体查询。', hint: '本地库可直接上传文档，已有服务可使用 HTTP 连接。创建后来源固定。' },
} satisfies Record<string, { kind: CapabilityKind; title: string; icon: unknown; example: string; nameExample: string; description: string; hint: string }>
const page = computed(() => catalog[route.path.split('/').pop() as keyof typeof catalog] || catalog.skills)
const canManage = (operation: 'create' | 'update' | 'delete') =>
  hasPermission('ai:capability:write') && hasPermission(`ai:${page.value.kind.toLowerCase()}:${operation}:api`)
const sandboxProviders = ref<SandboxChoice[]>(legacyChoices)
const selectedProvider = computed(() => sandboxProviders.value.find(item => item.code === form.value.sandbox?.provider))
const showInstances = ref(false)

function changeConnection() {
  const template = form.value.sandbox
  if (!template) return
  template.templateId = ''
  if (!selectedProvider.value?.reusable || selectedProvider.value.persistent) template.idleSeconds = 0
  if (!selectedProvider.value?.reusable) template.maxLifetimeSeconds = 0
}
async function loadConnections(version: number) {
  if (page.value.kind !== 'SANDBOX' || !hasPermission('ai:sandbox:connection:list:api')) return
  try {
    const choices = await sandboxConnections.list()
    if (loadVersion === version) sandboxProviders.value = choices
  } catch {
    if (loadVersion === version) sandboxProviders.value = []
  }
}
const library = ref<Capability>()
const canOpenLibrary = computed(() => ['ai:knowledge:documents:api', 'ai:knowledge:import:api', 'ai:knowledge:upload:api', 'ai:knowledge:search:api']
  .some(code => hasPermission(code)))
const all = ref<Capability[]>([])
const loading = ref(false)
const loadFailed = ref(false)
const visible = ref(false)
const importVisible = ref(false)
const skillHistory = ref<Capability>()
const saving = ref(false)
const keyword = ref('')
const advanced = ref<string[]>([])
const originalMcpUrl = ref('')
const validMcpTools = ref(true)
const validFields = reactive({ json: true, resources: true, headers: true })
const validForm = computed(() => {
  if (form.value.kind === 'KNOWLEDGE' && form.value.tool?.kind === 'LOCAL') return true
  if (form.value.kind === 'SANDBOX' && form.value.enabled) return !!selectedProvider.value?.enabled
  if (form.value.kind === 'SKILL') return validFields.resources
  if (form.value.kind === 'MCP') return validFields.headers && validMcpTools.value
  if (form.value.kind === 'TOOL' || form.value.kind === 'KNOWLEDGE')
    return validFields.json && (form.value.tool?.kind === 'SCRIPT' || validFields.headers)
  return true
})
const rows = computed(() => all.value.filter((c) => c.kind === page.value.kind))
const filteredRows = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return rows.value.filter((c) => !query || `${c.name} ${c.code} ${c.description}`.toLowerCase().includes(query))
})
const tools = ref<Capability[]>([])
const loadingTools = ref(false)
const loadingSkillId = ref<number>()
let editorRequest = 0
let toolsLoaded = false
async function loadSkillTools(sections: string[]) {
  if (!sections.includes('tools') || toolsLoaded || loadingTools.value || !hasPermission('ai:tool:list:api')) return
  const request = editorRequest
  loadingTools.value = true
  try {
    const values = await agentConsole.getCapabilities('TOOL')
    if (request === editorRequest) {
      tools.value = values.filter(tool => tool.enabled)
      toolsLoaded = true
    }
  } finally {
    if (request === editorRequest) loadingTools.value = false
  }
}
const formRef = ref<FormInstance>()
const schemaExample = computed(() => ({
  type: 'object',
  properties: {
    [form.value.kind === 'KNOWLEDGE' ? 'query' : 'text']: {
      type: 'string',
      description: form.value.kind === 'KNOWLEDGE' ? '需要检索的问题或关键词' : '需要处理的文本',
    },
  },
  required: [form.value.kind === 'KNOWLEDGE' ? 'query' : 'text'],
}))
const resourcePathPattern = /^(?!\/)(?!.*\\)(?!.*(?:^|\/)\.\.(?:\/|$))(?!SKILL\.md$).+$/
function empty(): Capability {
  return {
    kind: page.value.kind, code: '', name: '', description: '', enabled: true,
    skill: { content: '# 使用说明\n\n## 何时使用\n说明适合处理的问题。\n\n## 执行步骤\n1. 理解用户需求。\n2. 按需使用工具或配套资源。\n3. 整理并返回结果。', resources: {}, toolIds: [] },
    tool: { kind: 'HTTP', url: '', method: 'POST', headers: {}, inputSchema: { type: 'object', properties: {} }, script: '', projectApi: false, permissionCode: '' },
    mcp: { url: '', headers: {}, allowedTools: [] },
    sandbox: { provider: 'aliyun-e2b', templateId: '', timeoutSeconds: 600, idleSeconds: 0, lazyStart: true, maxLifetimeSeconds: 0 },
  }
}
const form = ref<Capability>(empty())
function endpointRule(projectPath = false): FormItemRule {
  return {
    trigger: 'blur',
    validator: (_rule, value, done) => {
      if (typeof value !== 'string' || !value.trim()) return done(new Error('请填写接口地址'))
      if (projectPath) {
        if (!value.startsWith('/') || value.startsWith('//') || value.includes('..') || value.includes('\\'))
          return done(new Error('填写以 / 开头的项目相对路径，不能包含 .. 或反斜线'))
      } else {
        try {
          const url = new URL(value)
          if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.hash)
            return done(new Error('请填写有效的 HTTP / HTTPS 地址，不在地址中填写凭据或片段'))
        } catch { return done(new Error('请填写完整地址，例如 https://example.com/api/search')) }
      }
      done()
    },
  }
}
const rules = computed<FormRules>(() => ({
  name: [{ required: true, whitespace: true, message: '请填写便于辨认的名称', trigger: 'blur' }],
  code: [{ required: true, pattern: /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/, message: '以字母开头，最多 64 位字母、数字、下划线或连字符', trigger: 'blur' }],
  'skill.content': [{ required: true, whitespace: true, message: '请填写技能的使用说明', trigger: 'blur' }],
  'tool.url': [{ required: true, message: '请填写接口地址', trigger: 'blur' }, endpointRule(!!form.value.tool?.projectApi)],
  'tool.inputSchema': [{
    required: true, trigger: 'change',
    validator: (_rule, value: unknown, done) => {
      if (!value || typeof value !== 'object' || Array.isArray(value) || (value as Record<string, unknown>).type !== 'object')
        return done(new Error('参数定义的顶层 type 必须为 object'))
      done()
    },
  }],
  'tool.permissionCode': [{ required: true, whitespace: true, message: '请填写目标接口的权限码', trigger: 'blur' }],
  'tool.script': [{ required: true, whitespace: true, message: '请填写在沙箱中执行的命令', trigger: 'blur' }],
  'mcp.url': [{ required: true, message: '请填写 MCP 服务地址', trigger: 'blur' }, endpointRule()],
  'mcp.allowedTools': [{
    required: true, trigger: 'change',
    validator: (_rule, value: unknown, done) => {
      if (!Array.isArray(value) || !value.length) return done(new Error('请至少选择或填写一个允许使用的工具'))
      if (value.some((name) => typeof name !== 'string' || name.includes('*'))) return done(new Error('请填写完整工具名称，不支持通配符 *'))
      done()
    },
  }],
  'sandbox.provider': [{ required: true, max: 64, message: '请选择沙箱连接', trigger: 'change' }],
  'sandbox.templateId': [{ required: true, whitespace: true, message: '请填写已有的沙箱模板 ID 或名称', trigger: 'blur' }],
  'sandbox.maxLifetimeSeconds': [{
    trigger: 'change',
    // 自动续期的总寿命上限必须大于首次分配时的存活时间。
    validator: (_rule, value: number, done) => {
      if (value == null || value === 0) return done()
      const timeout = form.value.sandbox?.timeoutSeconds || 0
      if (!Number.isInteger(value) || value <= timeout || value > 86400)
        return done(new Error('续期上限应大于沙箱存活时间，且不超过 86400 秒'))
      done()
    },
  }],
  'sandbox.timeoutSeconds': [{ required: true, type: 'number', min: 60, max: 3600, message: '请选择 60–3600 秒的存活时间', trigger: 'change' }],
}))
let loadVersion = 0
async function load() {
  const version = ++loadVersion
  const choices = loadConnections(version)
  const kind = page.value.kind
  loading.value = true
  loadFailed.value = false
  try {
    const current = await agentConsole.getCapabilityCatalog(kind)
    if (version === loadVersion) all.value = current
  } catch {
    if (version === loadVersion) loadFailed.value = true
  } finally {
    await choices
    if (version === loadVersion) loading.value = false
  }
}
async function edit(capability?: Capability, fromVersion = false) {
  const request = ++editorRequest
  loadingSkillId.value = capability?.kind === 'SKILL' ? capability.id : undefined
  toolsLoaded = false
  tools.value = []
  loadingTools.value = false
  try {
    if (capability?.kind === 'SKILL' && capability.id != null && !fromVersion) {
      capability = await agentConsole.getSkill(capability.id)
      if (request !== editorRequest) return
    }
    form.value = capability ? JSON.parse(JSON.stringify(capability)) : empty()
  } finally {
    if (request === editorRequest) loadingSkillId.value = undefined
  }
  if (!capability && form.value.kind === 'SANDBOX' && form.value.sandbox) {
    form.value.sandbox.provider = sandboxProviders.value.find(item => item.enabled)?.code ?? ''
  }
  if (!capability && form.value.kind === 'KNOWLEDGE' && form.value.tool) form.value.tool.kind = 'LOCAL'
  Object.assign(validFields, { json: true, resources: true, headers: true })
  originalMcpUrl.value = capability?.mcp?.url || ''
  validMcpTools.value = true
  advanced.value = []
  visible.value = true
  await nextTick()
  formRef.value?.clearValidate()
}
async function save() {
  if (saving.value || !validForm.value) return
  saving.value = true
  try {
    if (!(await formRef.value?.validate().catch(() => false))) return
    const creating = !form.value.id
    const saved = await agentConsole.saveCapability(form.value)
    if (saved.kind !== page.value.kind) return
    if (creating && saved.kind === 'KNOWLEDGE' && saved.tool?.kind === 'LOCAL' && canOpenLibrary.value) library.value = saved
    visible.value = false
    ElMessage.success('能力配置已保存，重新发布挂载它的 Agent 后生效')
    await load()
  } finally { saving.value = false }
}
async function remove(capability: Capability) {
  let message = `删除“${capability.name}”？已发布 Agent 的快照仍保留原配置。`
  if (capability.kind === 'KNOWLEDGE' && capability.tool?.kind === 'LOCAL') {
    message = '删除知识库“' + capability.name + '”及其全部文档？已发布的智能体也将无法检索这些资料。'
  }
  const confirmed = await ElMessageBox.confirm(message, '删除能力', { type: 'warning' }).then(() => true).catch(() => false)
  if (!confirmed) return
  await agentConsole.deleteCapability(capability.id!, capability.kind)
  await load()
}
watch(() => page.value.kind, () => {
  editorRequest++
  loadingSkillId.value = undefined
  visible.value = false
  importVisible.value = false
  showInstances.value = false
  library.value = undefined
  skillHistory.value = undefined
  keyword.value = ''
  return load()
}, { immediate: true })
</script>
<template>
  <main class="agent-console capability-page admin-page">
    <AdminPageHeader :title="page.title" :description="page.description">
      <el-button v-if="page.kind === 'SANDBOX' && hasPermission('ai:sandbox:instances:api')" @click="showInstances = true">沙箱实例</el-button>
      <el-button v-if="page.kind === 'SKILL' && (hasPermission('ai:skill:import:archive:api') || hasPermission('ai:skill:import:github:api'))" @click="importVisible = true">{{ $t('workbench.importSkills') }}</el-button><el-button :icon="Refresh" :loading="loading" @click="load">{{ $t('common.refresh') }}</el-button><el-button v-if="canManage('create')" type="primary" :icon="Plus" @click="edit()">{{ $t('workbench.create') }}{{ page.title }}</el-button>
    </AdminPageHeader>
    <el-drawer v-model="showInstances" title="沙箱实例" size="min(1180px, 100vw)" append-to-body destroy-on-close>
      <SandboxInstances v-if="showInstances" />
    </el-drawer>
    <section class="console-panel capability-panel" :aria-label="`${page.title}列表`">
      <div class="list-toolbar"><span class="list-count">{{ $t('workbench.all') }}{{ page.title }} <strong v-if="rows.length || (!loading && !loadFailed)">{{ rows.length }}</strong></span><el-input v-model="keyword" :prefix-icon="Search" :placeholder="$t('workbench.searchNamesCodesOrDescriptions')" clearable :aria-label="$t('workbench.searchCapabilities')" /></div>
      <el-alert v-if="loadFailed" type="error" :closable="false" :title="`获取${page.title}失败，请点击刷新重试`" />
      <el-table v-loading="loading" :data="filteredRows">
        <el-table-column :label="$t('workbench.name')" min-width="190"><template #default="{ row }"><div class="resource-name"><strong>{{ row.name }}</strong><span>{{ row.code }}</span></div></template></el-table-column>
        <el-table-column v-if="page.kind === 'SANDBOX'" :label="$t('workbench.sandboxProvider')" min-width="150">
          <template #default="{ row }">{{ sandboxProviders.find(item => item.code === row.sandbox.provider)?.name ?? row.sandbox.provider }}</template>
        </el-table-column>
        <el-table-column v-if="page.kind === 'KNOWLEDGE'" label="资料来源" width="130">
          <template #default="{ row }">
            <el-tag v-if="row.tool?.kind === 'LOCAL'" effect="plain">本地文档</el-tag>
            <el-tag v-else type="info" effect="plain">HTTP 服务</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="description" :label="$t('workbench.description')" min-width="270" show-overflow-tooltip />
        <el-table-column :label="$t('common.status')" width="100"><template #default="{ row }"><el-tag :type="row.enabled ? 'success' : 'info'" effect="plain">{{ row.enabled ? '已启用' : '已停用' }}</el-tag></template></el-table-column>
        <el-table-column v-if="page.kind === 'KNOWLEDGE' && canOpenLibrary" label="资料管理" width="130" fixed="right">
          <template #default="{ row }">
            <el-button v-if="row.tool?.kind === 'LOCAL'" link type="primary" :icon="Document" @click="library = row">文档与检索</el-button>
            <span v-else>外部维护</span>
          </template>
        </el-table-column>
        <el-table-column v-if="page.kind === 'SKILL' && hasPermission('ai:skill:versions:api')" label="发布管理" width="132" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="skillHistory = row">版本与引用</el-button>
          </template>
        </el-table-column>
        <el-table-column v-if="canManage('update') || canManage('delete')" :label="$t('common.action')" width="136" fixed="right"><template #default="{ row }"><el-button v-if="canManage('update')" :loading="loadingSkillId != null && loadingSkillId === row.id" link type="primary" @click="edit(row)">{{ $t('common.edit') }}</el-button><el-button v-if="canManage('delete')" link type="danger" @click="remove(row)">{{ $t('common.delete') }}</el-button></template></el-table-column>
        <template #empty><div v-if="!loading && !loadFailed" class="resource-empty"><el-icon aria-hidden="true"><component :is="page.icon" /></el-icon><strong>{{ keyword ? '没有找到匹配的配置' : `还没有${page.title}` }}</strong><p>{{ keyword ? '试试其他名称或编码。' : page.hint }}</p><el-button v-if="!keyword && canManage('create')" :icon="Plus" plain @click="edit()">{{ $t('workbench.create') }}{{ page.title }}</el-button></div></template>
      </el-table>
    </section>

    <KnowledgeDocuments v-if="library?.id && canOpenLibrary" :key="library.id" :library-id="library.id"
      :name="library.name" @close="library = undefined" />
    <SkillVersions v-if="page.kind === 'SKILL' && skillHistory?.id" :key="skillHistory.id" :skill-id="skillHistory.id"
      :name="skillHistory.name" @close="skillHistory = undefined" @changed="load" @edit="edit($event, true)" />
    <SkillImportDialog v-if="page.kind === 'SKILL' && importVisible" :existing-codes="rows.map(row => row.code)"
      @close="importVisible = false" @imported="load" />
    <el-dialog v-model="visible" :title="`${form.id ? '编辑' : '新建'}${page.title}`" width="min(920px,94vw)" class="agent-settings capability-settings" :close-on-click-modal="false" destroy-on-close>
      <template #header><div class="dialog-heading"><span class="dialog-symbol" aria-hidden="true"><el-icon><component :is="page.icon" /></el-icon></span><div><h2>{{ form.id ? '编辑' : '新建' }}{{ page.title }}</h2><p>{{ page.hint }}</p></div></div></template>
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" class="capability-form" :disabled="saving" @submit.prevent="save">
        <section class="form-section">
          <header class="section-title"><span>01</span><div><h3>{{ $t('workbench.basicInformation') }}</h3><p>{{ $t('workbench.giveThisCapabilityANameAndDescribeWhenToUseIt') }}</p></div></header>
          <el-form-item v-if="form.kind === 'KNOWLEDGE' && form.tool" label="资料来源">
            <el-radio-group v-model="form.tool.kind" :disabled="!!form.id">
              <el-radio-button value="LOCAL">本地文档</el-radio-button>
              <el-radio-button value="HTTP">HTTP 服务</el-radio-button>
            </el-radio-group>
            <p v-if="form.tool.kind === 'LOCAL'" class="field-help">保存后可导入 PDF、DOCX、Excel、CSV、TXT、Markdown 或粘贴正文，试检索通过后再挂载给智能体。</p>
          </el-form-item>
          <div class="form-grid"><el-form-item :label="$t('workbench.name')" prop="name"><el-input v-model="form.name" maxlength="120" :placeholder="`例如：${page.nameExample}`" show-word-limit /></el-form-item><el-form-item :label="$t('workbench.uniqueCode')" prop="code"><el-input v-model="form.code" :disabled="!!form.id" :placeholder="`例如 ${page.example}`" spellcheck="false" /><p class="field-help">{{ $t('workbench.startWithALetterTheCodeIsPermanentAfterCreation') }}</p></el-form-item></div>
          <el-form-item :label="$t('workbench.purpose')"><el-input v-model="form.description" type="textarea" :rows="2"
            :autosize="form.kind === 'SKILL' ? { minRows: 2, maxRows: 8 } : false" resize="vertical" maxlength="2000" show-word-limit :placeholder="form.kind === 'SANDBOX' ? '例如：预装 Python 和常用数据分析依赖，适合处理 CSV 报表。' : '描述适合解决什么问题、何时使用，以及需要注意的限制。'" /><p class="field-help">{{ form.kind === 'SANDBOX' ? '帮助你为智能体选择合适的运行环境。' : '这段说明帮助 Agent 判断何时调用这项能力。' }}</p></el-form-item>
          <div class="enable-row"><div><strong>{{ $t('workbench.enable') }}{{ page.title }}</strong><p>{{ $t('workbench.newAgentReleasesCanOnlyUseEnabledCapabilities') }}</p></div><el-switch v-model="form.enabled" :aria-label="`启用${page.title}`" /></div>
        </section>

        <template v-if="form.kind === 'SKILL' && form.skill">
          <section class="form-section"><header class="section-title"><span>02</span><div><h3>{{ $t('workbench.capabilities.skillInstructions') }}</h3><p>{{ $t('workbench.capabilities.describeTriggersStepsAndExpectedResultsIn') }}</p></div></header><el-form-item label="SKILL.md" prop="skill.content"><el-input v-model="form.skill.content" type="textarea"
            :autosize="{ minRows: 8, maxRows: 20 }" resize="vertical" maxlength="100000" class="monospace-input" :aria-label="$t('workbench.capabilities.skillUsageInstructions')" :placeholder="$t('workbench.capabilities.skillNameWhenToUseItDescribe')" /><p class="field-help">{{ $t('workbench.capabilities.skillMdIsTheEntryPointUse') }}</p></el-form-item></section>
          <section class="form-section"><header class="section-title"><span>03</span><div><h3>{{ $t('workbench.capabilities.supportingResources') }} <small>{{ $t('workbench.optional') }}</small></h3><p>{{ $t('workbench.capabilities.addScriptsAndReferencesIndividually') }}</p></div></header><KeyValueField v-model="form.skill.resources" :label="$t('workbench.resources')" multiline key-label="相对路径" value-label="文件内容" key-placeholder="scripts/analyze.py 或 references/guide.md" value-placeholder="填写脚本或参考文档的完整内容" empty-text="还没有配套资源；仅有使用说明的 Skill 也可以保存。" :key-pattern="resourcePathPattern" invalid-key-message="请使用相对路径，不含 .. 或反斜线；SKILL.md 在上方填写。" :max-entries="500" @valid="validFields.resources = $event" /><p class="section-note">{{ $t('workbench.capabilities.eachSkillSupportsUpTo500Resources') }}</p>
            <el-collapse v-model="advanced" class="advanced-options" @change="loadSkillTools"><el-collapse-item name="tools" :title="`关联工具（可选，已选 ${form.skill.toolIds.length} 项）`"><el-form-item :label="$t('workbench.capabilities.toolsAttachedWithTheSkill')"><el-select v-model="form.skill.toolIds" :loading="loadingTools" multiple filterable :placeholder="$t('workbench.capabilities.selectTheToolsThisSkillCalls')"><el-option v-for="tool in tools" :key="tool.id" :label="`${tool.name} · ${tool.code}`" :value="tool.id!" /></el-select><p class="field-help">{{ $t('workbench.capabilities.onlyEnabledToolsAppearHerePublishingAn') }}</p></el-form-item></el-collapse-item></el-collapse>
          </section>
        </template>

        <template v-if="(form.kind === 'TOOL' || form.kind === 'KNOWLEDGE') && form.tool && form.tool.kind !== 'LOCAL'">
          <section class="form-section"><header class="section-title"><span>02</span><div><h3>{{ form.kind === 'KNOWLEDGE' ? '检索接口' : '执行配置' }}</h3><p>{{ form.kind === 'KNOWLEDGE' ? '接入已有服务，Agent 会在需要资料时发起检索。' : '选择调用 HTTP 接口，或在 Agent 的沙箱中运行命令。' }}</p></div></header>
            <el-form-item v-if="form.kind === 'TOOL'" :label="$t('workbench.capabilities.executionMethod')"><el-radio-group v-model="form.tool.kind" class="execution-kind"><el-radio-button value="HTTP">{{ $t('workbench.capabilities.httpEndpoint') }}</el-radio-button><el-radio-button value="SCRIPT">{{ $t('workbench.capabilities.sandboxScript') }}</el-radio-button></el-radio-group></el-form-item>
            <HttpToolFields
              v-if="form.tool.kind === 'HTTP'"
              v-model="form.tool"
              :knowledge="form.kind === 'KNOWLEDGE'"
              @valid-headers="validFields.headers = $event"
            />
            <template v-else><el-form-item :label="$t('workbench.sandboxCommand')" prop="tool.script"><el-input v-model="form.tool.script" type="textarea" :rows="5" maxlength="100000" class="monospace-input" placeholder="python3 scripts/analyze.py" :aria-label="$t('workbench.sandboxCommand')" /></el-form-item><p class="section-note">{{ $t('workbench.capabilities.argumentsArriveAsJSONOnStandardInput') }}</p></template>
          </section>
          <section class="form-section"><header class="section-title"><span>03</span><div><h3>{{ $t('workbench.inputParameters') }}</h3><p>{{ $t('workbench.capabilities.describeTheFieldsTheAgentMustSupply') }}</p></div></header><el-form-item :label="$t('workbench.capabilities.parameterDefinitionJSONSchema')" prop="tool.inputSchema"><JsonField v-model="form.tool.inputSchema" :label="$t('workbench.capabilities.toolInputSchema')" :rows="6" :example="schemaExample" hint="顶层 type 使用 object" @valid="validFields.json = $event" /></el-form-item></section>
        </template>

        <template v-if="form.kind === 'MCP' && form.mcp">
          <section class="form-section"><header class="section-title"><span>02</span><div><h3>{{ $t('workbench.capabilities.serviceConnection') }}</h3><p>{{ $t('workbench.capabilities.connectToRemoteMCPServersUsingStreamable') }}</p></div></header><el-form-item :label="$t('workbench.capabilities.streamableHTTPURL')" prop="mcp.url"><el-input v-model="form.mcp.url" placeholder="https://mcp.example.com/mcp" spellcheck="false" /></el-form-item><el-collapse v-model="advanced" class="advanced-options"><el-collapse-item name="headers" :title="`认证请求头（可选，${Object.keys(form.mcp.headers).length} 项）`"><KeyValueField v-model="form.mcp.headers" :label="$t('workbench.requestHeaders')" key-placeholder="Authorization 或 X-API-Key" value-placeholder="填写服务要求的凭据" empty-text="服务无需认证时，可不填写。" secret @valid="validFields.headers = $event" /></el-collapse-item></el-collapse></section>
          <section class="form-section"><header class="section-title"><span>03</span><div><h3>{{ $t('workbench.capabilities.allowedTools') }}</h3><p>{{ $t('workbench.capabilities.onlyTheToolsListedHereWillBe') }}</p></div></header><el-form-item :label="$t('workbench.capabilities.allowedRemoteToolNames')" prop="mcp.allowedTools">
              <McpToolPicker v-if="visible" v-model="form.mcp" :id="form.id" :original-url="originalMcpUrl"
                :valid-headers="validFields.headers" @valid="validMcpTools = $event" />
            </el-form-item>
            <p class="section-note">{{ $t('workbench.capabilities.registeredToolNamesIncludeTheMCPService') }}</p></section>
        </template>

        <section v-if="form.kind === 'SANDBOX' && form.sandbox" class="form-section"><header class="section-title"><span>02</span><div><h3>{{ $t('workbench.sandboxTemplate') }}</h3><p>{{ $t('workbench.capabilities.registerAnExistingTemplateThenSelectIt') }}</p></div></header>
          <el-form-item label="沙箱连接" prop="sandbox.provider">
            <el-select v-model="form.sandbox.provider" filterable placeholder="选择已启用的连接" @change="changeConnection">
              <el-option v-for="item in sandboxProviders" :key="item.code" :label="item.name" :value="item.code" :disabled="!item.enabled">
                {{ item.name }} · {{ item.code }} {{ item.enabled ? '' : '（不可用）' }}
              </el-option>
            </el-select>
            <p v-if="!sandboxProviders.length" class="field-help">暂时无法读取连接，请刷新后重试。</p>
            <p v-else-if="selectedProvider && !selectedProvider.enabled" class="field-help">请先在沙箱连接中检查配置或启用该连接。</p>
            <p v-else-if="selectedProvider && !selectedProvider.reusable" class="field-help">此连接每轮使用独立实例，结束后回收。</p>
            <p v-if="selectedProvider?.persistent" class="field-help">已开启对象存储同步，仅保留工作区内 persistent 目录的内容。</p>
          </el-form-item>
          <el-form-item :label="selectedProvider?.reusable === false ? '镜像名称' : '模板 ID 或名称'" prop="sandbox.templateId">
            <el-input v-model.trim="form.sandbox.templateId" :placeholder="selectedProvider?.reusable === false ? '输入服务端允许的镜像名称和版本' : '输入已发布的模板 ID 或名称'" spellcheck="false" />
          </el-form-item>
          <el-form-item :label="$t('workbench.capabilities.sandboxLifetime')" prop="sandbox.timeoutSeconds"><div class="timeout-control"><el-input-number v-model="form.sandbox.timeoutSeconds" :min="60" :max="3600" :step="60" controls-position="right" /><span>{{ $t('workbench.capabilities.seconds') }} <span class="timeout-note">{{ $t('workbench.capabilities.default600Seconds10Minutes') }}</span></span></div><p class="field-help">{{ $t('workbench.capabilities.choose603600SecondsAllowEnoughTime') }}</p></el-form-item>
          <el-form-item v-if="selectedProvider?.reusable !== false" label="自动续期上限" prop="sandbox.maxLifetimeSeconds">
            <div class="timeout-control">
              <el-input-number v-model="form.sandbox.maxLifetimeSeconds" :min="0" :max="86400" :step="600"
                :value-on-clear="0" controls-position="right" placeholder="0" />
              <span>秒</span>
            </div>
            <p class="field-help">填 0 关闭自动续期。需要长时间运行时，填写从实例创建起允许的最长使用时间，须大于初始存活时间，最多 24 小时。</p>
          </el-form-item>
          <el-form-item label="按需启动">
            <el-switch v-model="form.sandbox.lazyStart" aria-label="按需启动沙箱" />
            <p class="field-help">仅在需要执行命令、访问工作区或处理无法直接读取的附件时启动沙箱，纯对话和模型直读附件可跳过启动。</p>
          </el-form-item>
          <el-form-item v-if="selectedProvider?.reusable !== false && (!selectedProvider?.persistent || form.sandbox.idleSeconds)" label="会话空闲保留时间" prop="sandbox.idleSeconds">
            <div class="timeout-control">
              <el-input-number v-model="form.sandbox.idleSeconds" :min="0" :max="600" :step="30" controls-position="right" />
              <span>秒</span>
            </div>
            <p class="field-help">设为 0 表示每轮释放。开启后，同一用户、会话和发布版本可以复用工作区。实例到期会提前释放，空闲期间可能产生费用。</p>
          </el-form-item>
          <div class="template-note"><el-icon aria-hidden="true"><Files /></el-icon><div><strong>{{ $t('workbench.capabilities.theServerManagesPlatformConnections') }}</strong><p>{{ $t('workbench.capabilities.theServerConfiguresEachProviderSEndpoint') }}</p></div></div></section>
      </el-form>
      <template #footer><div class="capability-footer"><span class="save-note">{{ $t('workbench.capabilities.republishAgentsUsingThisConfigurationToApply') }}</span><div><el-button :disabled="saving" @click="visible = false">{{ $t('common.cancel') }}</el-button><el-button type="primary" :loading="saving" :disabled="!validForm" @click="save">{{ $t('common.save') }}{{ page.title }}</el-button></div></div></template>
    </el-dialog>
  </main>
</template>
<style scoped lang="scss">
.dialog-symbol { display: grid; place-items: center; flex-shrink: 0; width: 44px; height: 44px; border: 1px solid var(--el-border-color-light); border-radius: 11px; background: var(--el-bg-color); color: var(--el-color-primary); font-size: 23px; }
.capability-panel { padding: 0; overflow: hidden; }
.list-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px; padding: 18px 20px; border-bottom: 1px solid var(--el-border-color-lighter); }
.list-toolbar :deep(.el-input) { max-width: 280px; }
.list-count { font-size: 13px; color: var(--el-text-color-regular); strong { margin-left: 6px; font-size: 12px; color: var(--el-color-primary); background: var(--el-color-primary-light-9); border-radius: 5px; padding: 2px 7px; } }
.resource-name { display: flex; flex-direction: column; gap: 3px; padding-block: 7px; strong { font-weight: 550; } span { color: var(--el-text-color-secondary); font-size: 11px; font-family: 'SFMono-Regular', Consolas, monospace; overflow-wrap: anywhere; } }
.resource-empty { padding: 44px 20px; display: flex; flex-direction: column; align-items: center; gap: 10px; white-space: normal; line-height: 1.7; > .el-icon { font-size: 30px; color: var(--el-text-color-placeholder); margin-bottom: 3px; } strong { color: var(--el-text-color-regular); font-size: 14px; } p { font-size: 12px; margin: 0 0 7px; color: var(--el-text-color-secondary); } }
:global(.el-dialog.capability-settings) { display: flex; flex-direction: column; max-height: calc(100dvh - 48px); margin-block: 24px; padding: 0; border-radius: 12px; overflow: hidden; }
:global(.capability-settings .el-dialog__header) { margin: 0; padding: 22px 28px; border-bottom: 1px solid var(--el-border-color-lighter); flex-shrink: 0; }
:global(.capability-settings .el-dialog__body) { padding: 0; overflow-y: auto; min-height: 0; }
:global(.capability-settings .el-dialog__footer) { padding: 16px 28px; border-top: 1px solid var(--el-border-color-lighter); flex-shrink: 0; }
:global(.capability-settings .el-dialog__headerbtn) { top: 16px; right: 12px; width: 44px; height: 44px; }
.dialog-heading { display: flex; gap: 12px; align-items: center; padding-right: 30px; h2 { font-size: 19px; font-weight: 650; margin: 0 0 5px; } p { font-size: 12px; line-height: 1.7; color: var(--el-text-color-secondary); margin: 0; } }
.dialog-symbol { width: 40px; height: 40px; font-size: 21px; background: var(--el-fill-color-light); }
.form-section { padding: 24px 28px; border-bottom: 1px solid var(--el-border-color-lighter); &:last-child { border-bottom: 0; } }
.section-title { display: flex; gap: 12px; margin-bottom: 22px; > span { font-size: 10px; font-family: 'SFMono-Regular', Consolas, monospace; color: var(--el-text-color-secondary); padding-top: 4px; } h3 { font-size: 14px; font-weight: 650; margin: 0 0 6px; small { margin-left: 5px; color: var(--el-text-color-secondary); font-size: 11px; font-weight: 400; } } p { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.7; margin: 0; } }
.capability-form :deep(.el-form-item__label) { font-size: 12px; font-weight: 550; margin-bottom: 7px; }
.capability-form :deep(.el-form-item__content) { align-items: stretch; }
.capability-form :deep(.el-input__wrapper) { min-height: 38px; }
.capability-form :deep(.el-textarea__inner) { line-height: 1.8; }
.capability-form :deep(.el-form-item:last-child) { margin-bottom: 0; }
.capability-form :deep(.field-help) { width: 100%; margin-bottom: 0; font-size: 11px; }
.monospace-input :deep(textarea) { font-family: 'SFMono-Regular', Consolas, monospace; font-size: 12px; }
.enable-row, :deep(.identity-row) { display: flex; align-items: center; justify-content: space-between; gap: 16px; strong { font-size: 12px; font-weight: 550; } p { margin: 4px 0 0; font-size: 11px; color: var(--el-text-color-secondary); line-height: 1.7; } }
.enable-row { padding-top: 8px; }
:deep(.identity-row) { padding: 12px 16px; border-radius: 8px; background: var(--el-fill-color-lighter); border: 1px solid var(--el-border-color-lighter); margin-bottom: 22px; }
:deep(.request-grid) { display: grid; grid-template-columns: 140px minmax(0, 1fr); gap: 20px; }
:deep(.section-note) { font-size: 11px; line-height: 1.8; color: var(--el-text-color-secondary); margin: 12px 0 0; }
:deep(.advanced-options) { margin-top: 18px; border: 0; .el-collapse-item__header { font-size: 12px; color: var(--el-text-color-regular); border-bottom: 1px solid var(--el-border-color-lighter); } .el-collapse-item__content { padding: 16px 0 0; } .el-collapse-item__wrap { border: 0; } }
.timeout-control { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; :deep(.el-input-number) { width: 160px; } > span { color: var(--el-text-color-regular); font-size: 12px; } .timeout-note { margin-left: 8px; color: var(--el-text-color-secondary); font-size: 11px; } }
.template-note { display: flex; gap: 12px; padding: 16px; background: var(--el-fill-color-lighter); border: 1px solid var(--el-border-color-lighter); border-radius: 8px; > .el-icon { color: var(--el-color-primary); margin-top: 2px; font-size: 20px; flex-shrink: 0; } strong { font-size: 12px; font-weight: 550; } p { margin: 6px 0 0; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.8; } }
.capability-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px; .save-note { font-size: 11px; color: var(--el-text-color-secondary); line-height: 1.7; } > div { display: flex; gap: 8px; } :deep(.el-button + .el-button) { margin-left: 0; } }
@media (max-width: 600px) { .list-toolbar { padding: 14px; } .list-toolbar :deep(.el-input) { max-width: none; } :global(.capability-settings .el-dialog__header) { padding: 18px; } :global(.capability-settings .el-dialog__footer) { padding: 14px 18px; } .form-section { padding: 20px 18px; } .dialog-symbol { display: none; } :deep(.request-grid) { grid-template-columns: 1fr; gap: 0; } .capability-footer { justify-content: flex-end; } .capability-footer .save-note { width: 100%; } }
</style>
