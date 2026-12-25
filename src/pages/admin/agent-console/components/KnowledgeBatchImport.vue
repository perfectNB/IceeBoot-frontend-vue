<script setup lang="ts">
// @author CodeIcee
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Upload } from '@element-plus/icons-vue'
import { agentConsole } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{ libraryId: number; disabled: boolean }>()
const emit = defineEmits<{ complete: [] }>()
type Entry = { file: File; status: '等待中' | '导入中' | '已导入' | '已跳过' | '失败'; note: string }
const rows = ref<Entry[]>([])
const failures = computed(() => rows.value.filter(row => row.status === '失败'))
const selector = ref<HTMLInputElement>()
const busy = ref(false)
let active = true

// 同一时间只解析一份文件。关闭抽屉时不再发送剩余请求。
async function run(entries: Entry[]) {
  if (!active || busy.value || props.disabled || !hasPermission('ai:knowledge:import:api')) return
  busy.value = true
  try {
    for (const row of entries) {
      if (!active) break
      row.status = '导入中'
      row.note = ''
      if (!row.file.size || row.file.size > 2 * 1024 * 1024) {
        row.status = '失败'
        row.note = '请选择 2 MiB 以内的非空文件'
        continue
      }
      try {
        const result = await agentConsole.importKnowledge(props.libraryId, row.file)
        if (result.duplicate) {
          row.status = '已跳过'
          row.note = '正文与「' + result.name + '」相同'
        } else {
          row.status = '已导入'
        }
      } catch (error) {
        row.status = '失败'
        row.note = '请检查文件格式、文件名和容量后重试'
        if (error instanceof Error && error.message) row.note = error.message
      }
    }
  } finally {
    busy.value = false
    if (active) emit('complete')
  }
}

// 重选相同文件也要触发原生 change 事件。
async function select(event: Event) {
  const target = event.target as HTMLInputElement
  const files = Array.from(target.files || [])
  target.value = ''
  if (!files.length || busy.value || props.disabled || !hasPermission('ai:knowledge:import:api')) return
  if (files.length > 20) { ElMessage.warning('每次最多选择 20 份文件'); return }
  rows.value = files.map(file => ({ file, status: '等待中', note: '' }))
  await run(rows.value)
}

onBeforeUnmount(() => { active = false })
</script>

<template>
  <section class="batch">
    <input ref="selector" type="file" hidden multiple accept=".pdf,.docx,.xls,.xlsx,.csv,.txt,.md,.markdown" @change="select">
    <div class="batch-head">
      <el-button type="primary" plain :icon="Upload" :loading="busy" :disabled="disabled" @click="selector?.click()">批量导入</el-button>
      <el-button v-if="failures.length" size="small" :disabled="busy || disabled" @click="run(failures)">重试失败项（{{ failures.length }}）</el-button>
      <el-button v-if="!busy && rows.length" link @click="rows = []">清空结果</el-button>
    </div>
    <p>每批最多 20 份，每份 2 MiB。支持 PDF、DOCX、Excel、CSV、TXT 和 Markdown。重复正文自动跳过，同名文档不会被覆盖。</p>
    <small>PDF 最多 30 页，PDF 和 DOCX 可提取的正文最多 64 KiB。关闭窗口将停止后续导入。</small>
    <ul v-if="rows.length" aria-live="polite">
      <li v-for="(row, index) in rows" :key="index">
        <span>{{ row.file.name }}</span>
        <span class="status" :class="{ failed: row.status === '失败' }">{{ row.status }}</span>
        <small v-if="row.note">{{ row.note }}</small>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.batch { border: 1px dashed var(--el-border-color); border-radius: 12px; padding: 14px; background: var(--el-fill-color-lighter); }
.batch-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.batch p { margin: 8px 0 2px; font-size: 13px; line-height: 1.5; }
.batch small { color: var(--el-text-color-secondary); }
.batch ul { list-style: none; padding: 0; max-height: 190px; overflow-y: auto; margin-bottom: 0; }
.batch li { display: grid; grid-template-columns: 1fr auto; border-top: 1px solid var(--el-border-color-lighter); padding: 8px; font-size: 13px; overflow-wrap: anywhere; }
.batch li small { grid-column: span 2; }
.status { color: var(--el-color-primary); }
.failed { color: var(--el-color-danger); }
</style>
