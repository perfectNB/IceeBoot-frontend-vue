<script setup lang="ts">
// @author CodeIcee
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { agentConsole } from '@/api/agentConsole'

const props = defineProps<{ agentId: number; sessionId?: string; disabled: boolean }>()
const selected = defineModel<string[]>({ required: true })
const chooser = ref<{ focus: () => void }>()
const rows = ref<{ name: string; code: string }[]>([])
const loading = ref(false)
const failed = ref(false)
let token = 0

// 切换会话后忽略上一个快照的请求。
async function load() {
  const current = ++token
  loading.value = true
  failed.value = false
  rows.value = []
  try {
    const available = await agentConsole.availableSkills(props.agentId, props.sessionId)
    if (current === token) rows.value = available
  } catch {
    if (current === token) failed.value = true
  } finally {
    if (current === token) loading.value = false
  }
}

// 输入斜杠后将键盘焦点移到可搜索的技能目录。
async function open() {
  if (failed.value) await load()
  await nextTick()
  chooser.value?.focus()
}

watch(() => [props.agentId, props.sessionId], load, { immediate: true })
onBeforeUnmount(() => { token++ })
defineExpose({ open })
</script>
<template>
  <div class="skill-line">
    <el-button v-if="failed" text type="primary" size="small" @click="load">技能加载失败，重试</el-button>
    <el-select v-else ref="chooser" v-model="selected" :disabled="disabled" :loading="loading" size="small"
      automatic-dropdown multiple clearable filterable :multiple-limit="8" no-data-text="此发布版本未挂载技能"
      aria-label="仅本轮使用的技能" placeholder="输入 / 指定本轮技能">
      <el-option v-for="item in rows" :key="item.code" :value="item.code" :label="item.name + ' · ' + item.code">
        <span>{{ item.name }}</span><small>{{ item.code }}</small>
      </el-option>
    </el-select>
    <small v-if="selected.length">仅本轮 · {{ selected.length }}/8</small>
  </div>
</template>
<style scoped>
.skill-line { display:flex; align-items:center; gap:10px; margin:0 0 7px; }
.el-select { width:min(78%, 365px); }
small { margin-left:8px; color:var(--el-text-color-secondary); font-size:12px; }
</style>
