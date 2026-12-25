<script setup lang="ts">
// @author CodeIcee
import { computed, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import { agentConsole, type Capability, type KnowledgeDocument, type KnowledgeSearchOptions } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{ selected: number[]; options: Capability[] }>()
const settings = defineModel<KnowledgeSearchOptions>()
const libraries = computed(() => props.options.filter((item): item is Capability & { id: number } =>
  item.id !== undefined && props.selected.includes(item.id) && item.tool?.kind === 'LOCAL'))
const documents = ref<Record<number, KnowledgeDocument[]>>({})
const loading = ref<Record<number, boolean>>({})
const failed = ref<Record<number, boolean>>({})
const canList = computed(() => hasPermission('ai:knowledge:documents:api'))

// 只在限定文档的库上读取目录，失败不重置原白名单。
async function load(id: number) {
  if (loading.value[id] || !canList.value) return
  loading.value[id] = true
  failed.value[id] = false
  try {
    documents.value[id] = await agentConsole.documents(id)
  } catch {
    failed.value[id] = true
  } finally {
    loading.value[id] = false
  }
}

watch(() => settings.value?.documentIds, scopes => {
  if (!scopes) return
  for (const key of Object.keys(scopes)) {
    const id = Number(key)
    if (!documents.value[id] && !failed.value[id]) void load(id)
  }
}, { immediate: true, deep: true })

// 有白名单时先提示退回逐库工具会放宽授权，再由管理员决定。
async function toggle(enabled: boolean) {
  if (enabled) {
    settings.value = { topK: 5, minScore: 1, documentIds: {} }
    return
  }
  if (settings.value && Object.keys(settings.value.documentIds).length) {
    const confirmed = await ElMessageBox.confirm('切回逐库检索后，已挂载的本地库将恢复整库授权。', '确认授权范围',
      { confirmButtonText: '恢复整库', type: 'warning' }).then(() => true).catch(() => false)
    if (!confirmed) return
  }
  settings.value = undefined
}

// 空数组代表正在选择，保存及发布时不能提交空范围。
function restrict(id: number, limited: boolean) {
  if (!settings.value || !canList.value) return
  if (limited) settings.value.documentIds[id] = []
  else delete settings.value.documentIds[id]
}
</script>

<template>
  <div v-if="libraries.length || settings" class="scope">
    <div class="line">
      <strong>统一检索本地知识库</strong>
      <el-switch :model-value="!!settings" aria-label="统一检索本地知识库" @change="toggle(Boolean($event))" />
    </div>
    <p>智能体只需一次调用即可跨库查询、去重并标注来源。HTTP 连接继续独立调用。切换后请核对「人工协作」中的工具确认规则。</p>
    <template v-if="settings">
      <div class="parameters">
        <el-form-item label="返回条数（Top K）">
          <el-input-number v-model="settings.topK" :min="1" :max="10" :precision="0" :value-on-clear="5" controls-position="right" />
        </el-form-item>
        <el-form-item label="最低得分">
          <el-input-number v-model="settings.minScore" :min="1" :max="41" :precision="0" :value-on-clear="1" controls-position="right" />
        </el-form-item>
      </div>
      <p>每个关键词计 1 分，整句命中另计 21 分。默认整库授权，包括日后新导入的资料。</p>
      <div v-for="library in libraries" :key="library.id" class="library">
        <div class="line">
          <strong>{{ library.name }}</strong>
          <el-switch :model-value="!!settings.documentIds[library.id]" active-text="仅指定文档" inactive-text="整库"
            :disabled="!canList" @change="restrict(library.id, Boolean($event))" />
        </div>
        <template v-if="settings.documentIds[library.id]">
          <el-select v-model="settings.documentIds[library.id]" multiple filterable :disabled="!canList"
            :loading="loading[library.id]" :aria-label="library.name + '可用文档'" placeholder="选择本次发布可检索的文档">
            <el-option v-for="doc in documents[library.id]" :key="doc.id" :label="doc.name" :value="doc.id" />
          </el-select>
          <small v-if="failed[library.id]">目录读取失败，保留原有选择。<el-button link type="primary" @click="load(library.id)">重试</el-button></small>
          <small v-else-if="!settings.documentIds[library.id]?.length">至少选择一份文档。</small>
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
.scope { padding: 16px; margin-top: 16px; border: 1px solid var(--el-border-color-lighter); border-radius: 12px; }
.scope .line { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.scope p, .scope small { font-size: 13px; color: var(--el-text-color-secondary); line-height: 1.6; }
.scope .library { border-top: 1px solid var(--el-border-color-lighter); margin-top: 12px; padding-top: 12px; }
.scope .library .el-select { margin-top: 8px; }
.scope strong { overflow-wrap: anywhere; font-size: 14px; }
.parameters { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
.parameters .el-form-item { margin-bottom: 0; }
</style>
