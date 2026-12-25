<script setup lang="ts">
// @author CodeIcee
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Document, Plus, Refresh, Search, Upload } from '@element-plus/icons-vue'
import { agentConsole, type KnowledgeDocument, type KnowledgeHit } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'
import KnowledgeBatchImport from './KnowledgeBatchImport.vue'

const props = defineProps<{ libraryId: number; name: string }>()
const emit = defineEmits<{ close: [] }>()
const canList = hasPermission('ai:knowledge:documents:api')
const canImport = hasPermission('ai:knowledge:import:api')
const canDownload = hasPermission('ai:knowledge:source:api')
const editingSource = ref(false)
const downloading = ref<number>()
const canUpload = hasPermission('ai:knowledge:upload:api')
const canSearch = hasPermission('ai:knowledge:search:api')
const canRead = hasPermission('ai:knowledge:document:api')
const canEdit = canRead && hasPermission('ai:knowledge:edit:api')
const canRemove = hasPermission('ai:knowledge:remove:api')
const section = ref('documents')
if (!canList && !canUpload && !canImport) section.value = 'search'
const documents = ref<KnowledgeDocument[]>([])
const loading = ref(false)
const failed = ref(false)
const saving = ref(false)
const reading = ref(false)
const editingId = ref<number>()
const editorOpen = ref(false)
const title = ref('')
const body = ref('')
const readOnly = ref(false)
const editorTitle = computed(() => {
  if (readOnly.value) return '查看文档'
  if (editingId.value) return '编辑文档'
  return '添加文档'
})
const picker = ref<HTMLInputElement>()
const query = ref('')
const searched = ref(false)
const searching = ref(false)
const hits = ref<KnowledgeHit[]>([])
let searchVersion = 0
let active = true

// 目录只需要分段统计和更新时间，查看时再请求原文。
async function load() {
  if (!canList || loading.value) return
  loading.value = true
  failed.value = false
  try {
    const rows = await agentConsole.documents(props.libraryId)
    if (active) documents.value = rows
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

// 下载需要单独的原件权限，手工录入或已替换正文的文档不提供入口。
async function downloadSource(row: KnowledgeDocument) {
  if (!canDownload || !row.hasSource || downloading.value) return
  downloading.value = row.id
  try {
    const blob = await agentConsole.downloadKnowledge(props.libraryId, row.id)
    if (!active) return
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.href = url
    link.download = row.name
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    // 权限和原件有效性由后端实时核验，请求层显示具体错误。
  } finally {
    downloading.value = undefined
  }
}

// 文件读取和保存互斥，避免把上一次读取的正文写入另一篇文档。
async function openEditor(id?: number, preview = false) {
  if (reading.value || saving.value || loading.value || (id && !canRead) || (!id && !canUpload)) return
  reading.value = true
  try {
    title.value = ''
    body.value = ''
    editingSource.value = false
    if (id) {
      const row = await agentConsole.document(props.libraryId, id)
      if (!active) return
      editingSource.value = Boolean(row.hasSource)
      title.value = row.name
      body.value = row.content
    }
    editingId.value = id
    readOnly.value = preview
    editorOpen.value = true
  } catch {
    // 详情加载失败时保留列表，错误由请求层显示。
  } finally {
    reading.value = false
  }
}

// 用严格 UTF-8 解码，禁止二进制文件与超长正文被截断后保存。
async function readFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || reading.value || saving.value || readOnly.value) return
  if (!/\.(txt|md|markdown)$/i.test(file.name) || file.size > 800003) {
    ElMessage.warning('请选择不超过 20 万字的 UTF-8 文本或 Markdown 文件')
    return
  }
  reading.value = true
  try {
    const contents = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    if (!active) return
    if (contents.includes('\0') || !contents.trim() || contents.length > 200000) {
      ElMessage.warning('正文不能为空，不能包含二进制内容，且最多 20 万个字符')
      return
    }
    if (!title.value.trim()) title.value = file.name.slice(0, 160)
    body.value = contents
  } catch {
    ElMessage.warning('文件读取失败，请检查是否为 UTF-8 文本')
  } finally {
    reading.value = false
  }
}

// 切换检索条件或更新文档时丢弃旧的命中片段。
function invalidate() {
  searchVersion++
  hits.value = []
  searched.value = false
  searching.value = false
}

// 保存成功后重新读取段数和标题，失败时保留编辑内容。
async function save() {
  if (reading.value || saving.value || readOnly.value || !title.value.trim() || !body.value.trim()) return
  if (title.value.length > 160 || body.value.length > 200000) return
  const name = title.value.trim()
  if (documents.value.some(row => row.id !== editingId.value && row.name === name)) {
    ElMessage.warning('当前知识库已有同名文档，请修改名称')
    return
  }
  const value = { name, content: body.value }
  saving.value = true
  try {
    if (editingId.value && canEdit) await agentConsole.editDocument(props.libraryId, editingId.value, value)
    else if (!editingId.value && canUpload) await agentConsole.addDocument(props.libraryId, value)
    else return
    if (!active) return
    invalidate()
    editorOpen.value = false
    ElMessage.success('已保存文档，可切换到试检索查看命中片段')
    await load()
  } catch {
    // 统一请求层展示服务端校验结果。
  } finally {
    saving.value = false
  }
}

// 明确展示将要删除的库和文件名，成功后同时清空检索缓存。
async function remove(row: KnowledgeDocument) {
  if (!canRemove || saving.value || reading.value) return
  const confirmed = await ElMessageBox.confirm('从“' + props.name + '”删除“' + row.name + '”及其全部分段？',
    '删除文档', { type: 'warning', confirmButtonText: '删除' }).then(() => true).catch(() => false)
  if (!active || !confirmed || saving.value) return
  saving.value = true
  try {
    await agentConsole.removeDocument(props.libraryId, row.id)
    invalidate()
    if (active) await load()
  } catch {
    // 请求失败不改动页面上的目录。
  } finally {
    saving.value = false
  }
}

// 试检索使用实际检索接口，输入变化时忽略迟到响应。
async function search() {
  if (!canSearch || searching.value || !query.value.trim()) return
  invalidate()
  const version = searchVersion
  searching.value = true
  try {
    const rows = await agentConsole.searchKnowledge(props.libraryId, query.value.trim())
    if (version !== searchVersion || !active) return
    hits.value = rows
    searched.value = true
  } catch {
    // 由请求层提示错误，避免将失败显示成无结果。
  } finally {
    if (version === searchVersion) searching.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => { active = false })
</script>

<template>
  <el-drawer :model-value="true" :title="name" size="min(740px, 100vw)" class="knowledge-library" append-to-body
    :close-on-click-modal="false" @closed="emit('close')">
    <el-tabs v-model="section">
      <el-tab-pane v-if="canList || canUpload || canImport" label="文档管理" name="documents">
        <div class="toolbar">
          <strong v-if="canList">文档 {{ documents.length }} / 100</strong>
          <el-button v-if="canList" :loading="loading" :disabled="reading || saving" :icon="Refresh" @click="load">刷新</el-button>
          <el-button v-if="canUpload" type="primary" :icon="Plus" :disabled="loading || saving || reading || documents.length >= 100" @click="openEditor()">添加文档</el-button>
        </div>
        <KnowledgeBatchImport v-if="canImport" :library-id="libraryId" :disabled="loading || saving || reading"
          @complete="invalidate(); load()" />
        <p class="notice">添加、编辑或删除后，下次检索立即生效，已发布版本也会读取最新资料。</p>
        <el-alert v-if="failed" title="文档列表加载失败，请刷新重试" type="error" :closable="false" />
        <el-table v-if="canList" v-loading="loading || saving || reading" :data="documents" empty-text="还没有文档，可批量导入文件或粘贴正文。">
          <el-table-column label="文档名" min-width="180">
            <template #default="{ row }">
              <div class="filename"><el-icon><Document /></el-icon><strong>{{ row.name }}</strong></div>
              <small>{{ String(row.updatedAt || '').replace('T', ' ').slice(0, 19) }}</small>
            </template>
          </el-table-column>
          <el-table-column prop="characterCount" label="字符" width="82" />
          <el-table-column prop="chunkCount" label="分段" width="66" />
          <el-table-column v-if="canRead || canRemove || canDownload" label="操作" width="222" fixed="right">
            <template #default="{ row }">
              <el-button v-if="canRead" link type="primary" @click="openEditor(row.id, true)">查看</el-button>
              <el-button v-if="canDownload && row.hasSource" link type="primary" :loading="downloading === row.id"
                :disabled="!!downloading && downloading !== row.id" @click="downloadSource(row)">下载原件</el-button>
              <el-button v-if="canEdit" link type="primary" @click="openEditor(row.id)">编辑</el-button>
              <el-button v-if="canRemove" link type="danger" @click="remove(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
      <el-tab-pane v-if="canSearch" label="试检索" name="search">
        <form class="toolbar" @submit.prevent="search">
          <el-input v-model="query" :maxlength="500" clearable placeholder="输入问题或关键词" aria-label="检索本地知识库" @input="invalidate" />
          <el-button native-type="submit" type="primary" :loading="searching" :disabled="!query.trim()" :icon="Search">检索</el-button>
        </form>
        <small>仅检索当前库中的文档，最多显示 5 个相关片段。</small>
        <el-empty v-if="searched && !hits.length" description="没有找到相关内容，试试更短的关键词" />
        <article v-for="hit in hits" :key="hit.documentId + '-' + hit.chunkIndex" class="hit">
          <header><strong>{{ hit.name }}</strong><small>第 {{ hit.chunkIndex }} 段 · 得分 {{ hit.score }}</small></header>
          <p>{{ hit.excerpt }}</p>
          <el-button v-if="canRead" link type="primary" :loading="reading" @click="openEditor(hit.documentId, true)">查看原文</el-button>
        </article>
      </el-tab-pane>
    </el-tabs>
    <el-dialog v-model="editorOpen" :title="editorTitle" width="min(680px,94vw)" append-to-body destroy-on-close
      :show-close="!saving && !reading" :close-on-click-modal="false" :close-on-press-escape="!saving && !reading">
      <el-form label-position="top" :disabled="saving || reading" @submit.prevent="save">
        <el-alert v-if="!readOnly && editingSource" type="warning" :closable="false" show-icon
          title="手工保存后将移除旧原件，只保留编辑后的正文。如需留存，请先下载原件。" />
        <el-form-item label="文档名">
          <el-input v-model="title" :readonly="readOnly" maxlength="160" placeholder="例如：产品使用手册.md" />
        </el-form-item>
        <el-form-item v-if="!readOnly" label="导入正文">
          <input ref="picker" type="file" hidden accept=".txt,.md,.markdown" @change="readFile" />
          <el-button :icon="Upload" :loading="reading" @click="picker?.click()">选择文件</el-button>
          <small>UTF-8 文本或 Markdown，读取后替换下方正文。</small>
        </el-form-item>
        <el-form-item label="正文">
          <el-input v-model="body" type="textarea" :readonly="readOnly" :rows="12" maxlength="200000" show-word-limit
            placeholder="粘贴正文或导入文件，保存时自动分段。" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving || reading" @click="editorOpen = false">关闭</el-button>
        <el-button v-if="!readOnly" type="primary" :loading="saving" :disabled="reading || !title.trim() || !body.trim()" @click="save">保存文档</el-button>
      </template>
    </el-dialog>
  </el-drawer>
</template>

<style scoped lang="scss">
.toolbar, .filename, .hit header { display: flex; align-items: center; gap: 10px; }
.toolbar { margin: 6px 0 18px; }
.toolbar strong { flex: 1; }
.toolbar .el-button { margin: 0; }
.filename strong, .hit { overflow-wrap: anywhere; }
small, .notice { color: var(--el-text-color-secondary); font-size: 12px; }
.el-form-item small { margin-left: 8px; }
.hit { padding: 18px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.hit header { flex-wrap: wrap; justify-content: space-between; }
.hit p { white-space: pre-wrap; line-height: 1.7; color: var(--el-text-color-regular); }
</style>
