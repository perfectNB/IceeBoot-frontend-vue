<script setup lang="ts">
// @author CodeIcee
import { computed, ref } from 'vue'
import { agentConsole, type AgentProgress } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{ events?: AgentProgress[]; answer: string; loading?: boolean }>()
const emit = defineEmits<{ load: [] }>()
const busy = ref(false)
const opened = ref(false)
const title = ref('')
const text = ref('')
const citation = /^【K([1-9]\d*)-D([1-9]\d*)-C([1-9]\d*)】$/
const historical = computed(() => !props.events && /【K\d+-D\d+-C\d+】/.test(props.answer)
  && hasPermission('ai:session:events:api'))

// 只信任已成功工具回执的结构化前缀，防止模型在正文拼接任意文档链接。
const sources = computed(() => {
  const valid = new Set<string>()
  for (const event of props.events || []) {
    if (event.type !== 'TOOL_FINISHED' || event.toolName !== 'search_knowledge' || event.status !== 'SUCCESS') continue
    const prefix = event.text.match(/^\s*\{\s*"sources"\s*:\s*(\[[^\]]*\])/)
    if (!prefix) continue
    try {
      for (const value of JSON.parse(prefix[1])) {
        if (typeof value === 'string' && citation.test(value)) valid.add(value)
      }
    } catch {
      // 截断或格式无效的摘要不能作为文档入口。
    }
  }
  return [...valid]
})

// 文档编辑后读取当前版本，按照后端 700 字、80 字重叠的 Unicode 规则定位。
async function show(source: string) {
  if (!hasPermission('ai:knowledge:document:api') || busy.value || !sources.value.includes(source)) return
  const parsed = citation.exec(source)
  if (!parsed) return
  const [library, documentId, index] = parsed.slice(1).map(Number)
  if (![library, documentId, index].every(Number.isSafeInteger)) return
  busy.value = true
  try {
    const result = await agentConsole.document(library, documentId)
    title.value = result.name + ' · 第 ' + index + ' 段'
    const start = (index - 1) * 620
    text.value = Array.from(result.content).slice(start, start + 700).join('')
    opened.value = true
  } catch {
    // 文档删除或权限撤回后由统一请求层提示。
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div v-if="sources.length || historical" class="sources">
    <el-button v-if="historical" link type="primary" :loading="loading" @click="emit('load')">核对知识库出处</el-button>
    <template v-else>
      <small>检索来源</small>
      <el-button v-for="source in sources" :key="source" link :disabled="busy" type="primary" @click="show(source)">
        {{ source }}
      </el-button>
    </template>
    <el-dialog v-model="opened" :title="title" width="min(640px, 92vw)" append-to-body destroy-on-close @closed="text = ''">
      <small>以下为文档当前版本的原文片段，更新后可能与回答时不同。</small>
      <p>{{ text || '该片段已不存在' }}</p>
    </el-dialog>
  </div>
</template>

<style scoped>
.sources { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-top: 8px; }
.sources .el-button { margin-left: 0; }
small { color: var(--el-text-color-secondary); }
p { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.8; }
</style>
