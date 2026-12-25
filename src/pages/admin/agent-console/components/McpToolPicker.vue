<script setup lang="ts">
// @author CodeIcee
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { agentConsole, type McpConfiguration, type McpDiscoveredTool } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{
  modelValue: McpConfiguration
  id?: number
  originalUrl?: string
  validHeaders: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [value: McpConfiguration]
  valid: [value: boolean]
}>()
const canDiscover = computed(() => hasPermission('ai:mcp:discover:api'))
const loading = ref(false)
const error = ref('')
const keyword = ref('')
const manual = ref(props.modelValue.allowedTools.join('\n'))
const catalog = ref<McpDiscoveredTool[]>()
const signed = ref(Object.keys(props.modelValue.toolSignatures || {}).length > 0)
const mustDiscover = computed(() => !catalog.value && props.id && props.modelValue.url !== props.originalUrl)

const selected = computed(() => props.modelValue.allowedTools)
const tools = computed(() => new Map(catalog.value?.map(tool => [tool.name, tool])))
const filtered = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return catalog.value?.filter(tool => (tool.name + ' ' + tool.description).toLowerCase().includes(query))
})
const credentialsChanged = computed(() => !!props.id && props.originalUrl !== props.modelValue.url &&
  Object.values(props.modelValue.headers).some(value => value === '********'))
const missing = computed(() => {
  if (!catalog.value) return []
  return selected.value.filter(name => !tools.value.has(name))
})
const changes = computed(() => selected.value.filter(name => {
  const tool = tools.value.get(name)
  const saved = props.modelValue.toolSignatures?.[name]
  return tool && saved && tool.signature !== saved
}))
const valid = computed(() => !credentialsChanged.value && !mustDiscover.value && !loading.value && !missing.value.length && !changes.value.length)
watch(valid, value => emit('valid', value), { immediate: true })
let requestNumber = 0
// 更改连接时丢弃旧目录，晚到的响应不得更改当前白名单。
watch(() => [props.modelValue.url, props.modelValue.headers] as const, ([url, headers], [lastUrl, lastHeaders]) => {
  if (url === lastUrl && headers === lastHeaders) return
  requestNumber++
  loading.value = false
  catalog.value = undefined
  if (url !== lastUrl) select([])
  manual.value = selected.value.join('\n')
  error.value = ''
  keyword.value = ''
})
onBeforeUnmount(() => { requestNumber++ })

// 只有明确勾选或确认变化才保存新签名，取消勾选时清除对应签名。
function select(names: string[], accepted?: string) {
  const signatures = new Map<string, string>()
  for (const name of names) {
    const current = tools.value.get(name)
    const previous = props.modelValue.toolSignatures?.[name]
    if (current && (!previous || name === accepted)) signatures.set(name, current.signature)
    else if (typeof previous === 'string' && previous) signatures.set(name, previous)
  }
  emit('update:modelValue', { ...props.modelValue, allowedTools: names, toolSignatures: Object.fromEntries(signatures) })
}

// 在未连接服务时，允许继续使用已有的手工白名单。
function editNames(value: string) {
  const names = value.split(/[\r\n,]+/).map(name => name.trim()).filter(Boolean)
  select([...new Set(names)])
}

// 新发现的工具一律不自动授权。
function toggle(name: string, checked: boolean) {
  if (checked) select([...selected.value, name])
  else select(selected.value.filter(item => item !== name))
}

// 使用当前草稿连接并读取目录，失败不改动任何已保存凭据或选择。
async function discover() {
  if (!canDiscover.value || loading.value || credentialsChanged.value || !props.validHeaders) return
  const { url, headers } = props.modelValue
  try {
    const address = new URL(url)
    if (!['http:', 'https:'].includes(address.protocol) || address.username || address.password || address.hash) {
      error.value = '请检查服务地址，不要在地址中包含凭据或片段。'
      return
    }
  } catch {
    error.value = '请先填写完整的 HTTP 或 HTTPS 服务地址。'
    return
  }
  const version = ++requestNumber
  loading.value = true
  error.value = ''
  try {
    const rows = await agentConsole.discoverMcp({ id: props.id, url, headers })
    if (version !== requestNumber) return
    catalog.value = rows
    signed.value = true
    keyword.value = ''
    select(selected.value)
  } catch {
    if (version === requestNumber) error.value = '连接失败，请检查服务地址、认证和网络。原有工具选择已保留。'
  } finally {
    if (version === requestNumber) loading.value = false
  }
}
</script>

<template>
  <div class="mcp-picker">
    <div class="toolbar">
      <el-button v-if="canDiscover" type="primary" plain :loading="loading"
        :disabled="!validHeaders || credentialsChanged" @click="discover">
        <template v-if="catalog">刷新工具列表</template><template v-else>测试连接并获取工具</template>
      </el-button>
      <span v-if="catalog" role="status">发现 {{ catalog.length }} 个工具，已选 {{ selected.length }} 个</span>
      <span v-else-if="signed || mustDiscover">请获取最新目录后再选择工具。</span>
      <span v-else>也可直接填写工具名称，每行一个，支持逗号分隔。</span>
    </div>
    <p v-if="credentialsChanged" class="error" role="alert">服务地址已变化，请重新输入或移除原认证请求头。</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="!catalog && (signed || mustDiscover)">
      <template v-if="selected.length">已选工具 · {{ selected.join('、') }}</template>
      <template v-else>未选择工具</template>
    </p>
    <el-input v-else-if="!catalog" v-model="manual" type="textarea" :rows="4" :disabled="loading" :validate-event="false"
      placeholder="search_documents&#10;read_document" aria-label="MCP 工具白名单，每行一个工具名"
      spellcheck="false" @update:model-value="editNames" />
    <template v-else>
      <div v-for="name in missing" :key="name" class="missing">
        <span>目录中未找到 {{ name }}，请刷新或移除授权。</span>
        <el-button type="danger" link :disabled="loading" @click="toggle(name, false)">移除</el-button>
      </div>
      <p v-if="changes.length" class="error" role="alert">以下工具的参数有变化，请检查后接受或取消勾选。{{ changes.join('、') }}</p>
      <el-input v-if="catalog.length" v-model="keyword" placeholder="搜索工具名称或用途" clearable aria-label="搜索工具" />
      <p v-if="!catalog.length">连接成功，当前没有可用工具。请检查远端权限后刷新。</p>
      <div v-else class="directory">
        <p v-if="!filtered?.length">没有与关键词匹配的工具</p>
        <div v-for="tool in filtered" :key="tool.name" class="tool">
          <el-checkbox :model-value="selected.includes(tool.name)" :disabled="loading"
            :validate-event="false" @change="toggle(tool.name, $event === true)">{{ tool.name }}</el-checkbox>
          <p v-if="tool.description">{{ tool.description }}</p>
          <details :open="changes.includes(tool.name)">
            <summary>输入参数</summary>
            <pre>{{ JSON.stringify(tool.inputSchema, null, 2) }}</pre>
            <el-button v-if="changes.includes(tool.name)" size="small" type="warning" plain :disabled="loading"
              @click="select(selected, tool.name)">接受参数变化</el-button>
          </details>
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.mcp-picker { width: 100%; min-width: 0; color: var(--el-text-color-regular); font-size: 13px; }
.toolbar, .missing { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; line-height: 1.7; }
.toolbar span, p, summary { font-size: 12px; }
p { margin: 3px 0 8px; line-height: 1.6; }
.error, .missing { color: var(--el-color-danger); }
.directory { max-height: min(380px, 43vh); overflow: auto; margin-top: 10px; border: 1px solid var(--el-border-color-light); border-radius: 10px; padding: 0 14px; }
.tool { padding: 8px 0; overflow-wrap: anywhere; }
.tool + .tool { border-top: 1px solid var(--el-border-color-lighter); }
.tool :deep(.el-checkbox) { height: auto; max-width: 100%; white-space: normal; font-weight: 600; }
.tool :deep(.el-checkbox__label) { min-width: 0; }
summary { cursor: pointer; color: var(--el-color-primary); width: fit-content; line-height: 1.8; }
pre { font: 12px/1.7 monospace; background: var(--el-fill-color-light); border-radius: 7px; padding: 12px; overflow: auto; max-height: 180px; }
</style>
