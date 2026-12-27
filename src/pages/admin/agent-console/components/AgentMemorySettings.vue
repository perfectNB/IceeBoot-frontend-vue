<script setup lang="ts">
import { computed, ref, shallowReactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { hasPermission } from '@/utils/permission'
import type { AgentDraftOptions } from '@/api/agentConsole'
import type { MemoryScope, MemoryPolicyRequest } from '@/api/agentMemory'
import MemoryPolicyEditor from './MemoryPolicyEditor.vue'
import MemoryProfile from './MemoryProfile.vue'

const { t } = useI18n()
const props = defineProps<{ agentId: number; activeVersion?: number; disabled?: boolean }>()
type AgentMemoryScope = Exclude<MemoryScope, 'USER'>
const canReadPolicy = computed(() => hasPermission('ai:memory:policy-read:api'))
const scope = ref<AgentMemoryScope>(canReadPolicy.value ? 'AGENT_USER' : 'AGENT')
const tab = ref('policy')
const openedScopes = ref<AgentMemoryScope[]>([])
interface EditorHandle { isDirty: boolean; busy: boolean; prepare: () => MemoryPolicyRequest | false; accept: (body: MemoryPolicyRequest) => void }
const editors = shallowReactive<Partial<Record<AgentMemoryScope, EditorHandle>>>({})
const scopes = computed<{ value: AgentMemoryScope; label: string; description: string }[]>(() => [
  { value: 'AGENT_USER', label: t('agentMemory.privateProfile'), description: t('agentMemory.privateHelp') },
  { value: 'AGENT', label: t('agentMemory.sharedExperience'), description: t('agentMemory.sharedHelp') },
])
const scopeId = computed(() => props.agentId)
const description = computed(() => scopes.value.find(item => item.value === scope.value)?.description)
const tabs = computed(() => [
  ...(canReadPolicy.value ? ['policy'] : []),
  ...(scope.value === 'AGENT' && hasPermission('ai:memory:read:api') ? ['profile'] : []),
])
watch(tabs, available => { if (!available.includes(tab.value)) tab.value = available[0] || '' }, { immediate: true })
watch([tab, scope], () => {
  if (tab.value === 'policy' && canReadPolicy.value && !openedScopes.value.includes(scope.value)) openedScopes.value.push(scope.value)
}, { immediate: true })
function remember(key: AgentMemoryScope, instance: unknown) { if (instance) editors[key] = instance as EditorHandle }
const isDirty = computed(() => Object.values(editors).some(editor => editor?.isDirty))
const busy = computed(() => Object.values(editors).some(editor => editor?.busy))
function collectPending(): AgentDraftOptions | false {
  const changes: AgentDraftOptions = {}
  for (const key of openedScopes.value) {
    const editor = editors[key]
    if (!editor || editor.busy) { scope.value = key; tab.value = 'policy'; return false }
    if (!editor.isDirty) continue
    const body = editor.prepare()
    if (!body) { scope.value = key; tab.value = 'policy'; return false }
    changes[key === 'AGENT_USER' ? 'privatePolicy' : 'sharedPolicy'] = body
  }
  return changes
}
function acceptPending(changes: AgentDraftOptions) {
  if (changes.privatePolicy) editors.AGENT_USER?.accept(changes.privatePolicy)
  if (changes.sharedPolicy) editors.AGENT?.accept(changes.sharedPolicy)
}
defineExpose({ isDirty, busy, collectPending, acceptPending })
</script>

<template>
  <div class="agent-memory-settings" :inert="disabled || undefined">
    <div class="memory-scope-control"><span class="scope-label"> {{ t('agentMemory.scope') }} </span><el-radio-group v-model="scope" :aria-label="t('agentMemory.scope')"><el-radio-button v-for="item in scopes" :key="item.value" :value="item.value">{{ item.label }}</el-radio-button></el-radio-group></div>
    <p class="memory-scope-help">{{ description }}</p>
    <el-tabs v-if="tabs.length > 1" v-model="tab" class="embedded-memory-tabs">
      <el-tab-pane v-if="canReadPolicy" :label="t('agentMemory.policy')" name="policy" />
      <el-tab-pane v-if="hasPermission('ai:memory:read:api')" :label="t('agentMemory.content')" name="profile" />
    </el-tabs>
    <div v-show="tab === 'policy'">
      <template v-for="item in scopes" :key="item.value">
        <MemoryPolicyEditor v-if="openedScopes.includes(item.value)" v-show="scope === item.value" :ref="instance => remember(item.value, instance)" :scope="item.value" :agent="agentId" :active-version="activeVersion" compact />
      </template>
    </div>
    <MemoryProfile v-if="scope === 'AGENT' && tab === 'profile' && hasPermission('ai:memory:read:api')" :key="scope + agentId" :scope="scope" :agent="scopeId" />
    <el-empty v-if="!tabs.length" :description="t('agentMemory.unavailable')" />
  </div>
</template>

<style scoped>
.agent-memory-settings { min-width: 0; }
.memory-scope-control { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.scope-label { font-size: 12px; color: var(--el-text-color-regular); }
.memory-scope-help { margin: 12px 0 20px; color: var(--el-text-color-regular); font-size: 12px; line-height: 1.8; }
.embedded-memory-tabs { margin-bottom: 20px; }
.embedded-memory-tabs :deep(.el-tabs__item) { font-size: 13px; }
.embedded-memory-tabs :deep(.el-tabs__header) { margin-bottom: 0; }
@media(max-width:600px) { .memory-scope-control { gap: 10px; }.memory-scope-control .el-radio-group { display: flex; flex-wrap: wrap; row-gap: 8px; } }
</style>
