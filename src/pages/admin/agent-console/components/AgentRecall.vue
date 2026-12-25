<script setup lang="ts">
// @author CodeIcee
import { onBeforeUnmount, ref } from 'vue'
import { Search } from '@element-plus/icons-vue'
import { agentConsole, type RecallHit, type RecallRequest } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{ agentId: number; sessionId: string }>()
const visible = ref(false)
const scope = ref<RecallRequest['scope']>('HISTORY')
const query = ref('')
const results = ref<RecallHit[]>([])
const nextCursor = ref('')
const searched = ref(false)
const failed = ref(false)
const loading = ref(false)
const detailId = ref('')
const detail = ref('')
const detailCursor = ref('')
let version = 0

// 查询条件变化后旧游标和展开的原文一起失效。
function invalidate() {
  version++
  loading.value = false
  failed.value = false
  searched.value = false
  nextCursor.value = ''
  results.value = []
  closeDetail()
}

// 返回已有的检索列表，保留列表游标与滚动内容。
function closeDetail() {
  version++
  loading.value = false
  failed.value = false
  detailId.value = ''
  detail.value = ''
  detailCursor.value = ''
}

// 新查询和继续读取使用相同关键词，按返回顺序追加。
async function search(append = false) {
  if (!hasPermission('ai:session:recall:api') || !visible.value || loading.value || !query.value.trim()) return
  if (append && !nextCursor.value) return
  if (!append) invalidate()
  const token = ++version
  const request: RecallRequest = { scope: scope.value, query: query.value.trim() }
  if (append) request.cursor = nextCursor.value
  loading.value = true
  failed.value = false
  try {
    const page = await agentConsole.recall(props.agentId, props.sessionId, request)
    if (token !== version) return
    results.value.push(...page.items)
    nextCursor.value = page.nextCursor || ''
    searched.value = true
  } catch {
    if (token === version) failed.value = true
  } finally {
    if (token === version) loading.value = false
  }
}

// 仅会话原文可以按消息编号分段读取，记忆检索不请求历史原文。
async function readOriginal(messageId: string) {
  if (!hasPermission('ai:session:recall:api') || !visible.value || loading.value || scope.value !== 'HISTORY') return
  const payload: RecallRequest = { scope: 'HISTORY', query: query.value.trim(), messageId }
  if (detailId.value === messageId && detailCursor.value) payload.cursor = detailCursor.value
  else closeDetail()
  const token = ++version
  detailId.value = messageId
  loading.value = true
  failed.value = false
  try {
    const page = await agentConsole.recall(props.agentId, props.sessionId, payload)
    if (token !== version) return
    detail.value += page.items.map(item => item.text).join('')
    detailCursor.value = page.nextCursor || ''
  } catch {
    if (token === version) failed.value = true
  } finally {
    if (token === version) loading.value = false
  }
}

// 关闭对话框或切换会话后不保留记忆内容。
function clear() {
  visible.value = false
  query.value = ''
  scope.value = 'HISTORY'
  invalidate()
}
onBeforeUnmount(clear)
</script>

<template>
  <el-button text :icon="Search" @click="visible = true">检索</el-button>
  <el-dialog v-model="visible" title="检索对话与记忆" width="min(660px,94vw)" append-to-body destroy-on-close @close="clear">
    <section class="recall-panel">
      <el-radio-group v-model="scope" aria-label="检索范围" @change="invalidate">
        <el-radio-button value="HISTORY">本次会话</el-radio-button>
        <el-radio-button value="MEMORY">长期记忆</el-radio-button>
      </el-radio-group>
      <p v-if="scope === 'HISTORY'" class="hint">检索当前会话中已完成轮次的原文。多个关键词可用空格分隔。</p>
      <p v-else class="hint">只显示当前已授权的画像与公共经验。过去的记录会单独标明来源。</p>
      <form @submit.prevent="search()">
        <el-input v-model="query" aria-label="检索关键词" maxlength="120" placeholder="输入关键词" clearable @input="invalidate" />
        <el-button native-type="submit" :icon="Search" :loading="loading" type="primary" :disabled="!query.trim()">检索</el-button>
      </form>
      <p v-if="failed" role="alert">检索暂时失败，请重试。</p>
      <template v-if="detailId">
        <el-button link type="primary" @click="closeDetail">返回检索结果</el-button>
        <div class="results">
          <p class="excerpt">{{ detail }}</p>
          <el-button v-if="detailCursor || failed" :loading="loading" @click="readOriginal(detailId)">继续读取原文</el-button>
        </div>
      </template>
      <div v-else class="results">
        <el-empty v-if="searched && !results.length && !nextCursor" description="没有匹配的内容，试试更短的关键词" />
        <article v-for="(row, index) in results" :key="index">
          <header><el-tag effect="plain" size="small">{{ row.source }}</el-tag><strong>{{ row.title }}</strong></header>
          <p class="excerpt">{{ row.text }}</p>
          <el-button v-if="scope === 'HISTORY' && row.messageId && row.truncated" link type="primary" :disabled="loading"
            @click="readOriginal(row.messageId)">查看完整原文</el-button>
        </article>
        <el-button v-if="nextCursor" :loading="loading" @click="search(true)">加载更多</el-button>
      </div>
    </section>
  </el-dialog>
</template>

<style scoped>
.hint { margin: 12px 0; font-size: 13px; line-height: 1.6; color: var(--el-text-color-secondary); }
form, header { display: flex; align-items: center; gap: 8px; }
form { margin-bottom: 14px; }
.results { max-height: 42vh; overflow-y: auto; overflow-wrap: anywhere; }
article { padding: 12px 0; border-top: 1px solid var(--el-border-color-lighter); }
header { flex-wrap: wrap; }
.excerpt { white-space: pre-wrap; line-height: 1.75; margin: 10px 0 6px; color: var(--el-text-color-primary); }
[role=alert] { color: var(--el-color-danger); }
</style>
