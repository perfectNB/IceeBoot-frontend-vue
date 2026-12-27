<script setup lang="ts">
import AgentUserMemories from './AgentUserMemories.vue'
import UsageOverviewPopover from './UsageOverviewPopover.vue'
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChatDotRound, Clock, Share, Plus, Refresh, Search, Setting, Notebook } from '@element-plus/icons-vue'
import type { AgentView, ModelConfig } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{
  total: number
  page: number
  pageSize: number
  agents: AgentView[]
  models: ModelConfig[]
  loading: boolean
  failed: boolean
}>()
const emit = defineEmits<{
  filter: [keyword: string, published?: boolean]
  page: [page: number]
  refresh: []
  schedules: []
  edit: [agent?: AgentView]
  run: [agent: AgentView]
  events: [agent: AgentView]
}>()
const canConfigure = computed(() => hasPermission('ai:agent:write'))
const canChat = computed(() => hasPermission('ai:agent:invoke') && hasPermission('ai:agent:invoke:api'))
const canViewMemories = computed(() => hasPermission('ai:memory:user-agent-list:api') && hasPermission('ai:memory:user-agent-read:api'))
const canViewEvents = computed(() => hasPermission('ai:event:read:api'))
const hasActions = computed(() => canConfigure.value || canChat.value || canViewMemories.value || canViewEvents.value)
const memoryAgent = ref<AgentView>()
const keyword = ref('')
const status = ref('all')
const { t } = useI18n()
const statuses = computed(() => [
  { value: 'all', label: t('workbench.all') },
  { value: 'published', label: t('workbench.directory.published') },
  { value: 'draft', label: t('workbench.directory.unpublished') },
])
const modelsById = computed(() => new Map(props.models.map(model => [model.id, model])))
const filtered = computed(() => !!keyword.value.trim() || status.value !== 'all')
watch([keyword, status], ([text, state], previous, cleanup) => {
  const update = () => emit('filter', text.trim(), state === 'all' ? undefined : state === 'published')
  if (state !== previous[1] || !text.trim()) { update(); return }
  const timer = setTimeout(update, 250)
  cleanup(() => clearTimeout(timer))
})
function clearFilters() {
  keyword.value = ''
  status.value = 'all'
}
</script>
<template>
  <AdminPageHeader :title="$t('workbench.directory.agent')" :count="loading && !agents.length ? undefined : total">
    <UsageOverviewPopover v-if="hasPermission('ai:run:usage:api')" />
    <el-button v-if="hasPermission('ai:schedule:read:api')" :icon="Clock" @click="emit('schedules')">{{ $t('workbench.directory.scheduledTasks') }}</el-button>
    <el-button v-if="hasPermission('ai:agent:write') && hasPermission('ai:agent:create:api')" type="primary" :icon="Plus" @click="emit('edit')">{{ $t('workbench.newAgent') }}</el-button>
  </AdminPageHeader>
  <section class="directory" :class="{ 'read-only': !hasActions }" :aria-label="$t('workbench.directory.agentList')" :aria-busy="loading">
    <div class="directory-tools">
      <el-segmented v-model="status" class="release-filter" :options="statuses"
        :aria-label="$t('workbench.directory.filterByReleaseStatus')" />
      <div class="search-tools">
        <el-input v-model="keyword" maxlength="256" :prefix-icon="Search" clearable :placeholder="$t('workbench.directory.searchNameCodeOrResponsibility')" :aria-label="$t('workbench.directory.searchAgents')" />
        <el-button :icon="Refresh" :loading="loading" :aria-label="$t('workbench.directory.refreshAgentList')" :title="$t('common.refresh')" @click="emit('refresh')" />
      </div>
    </div>
    <div v-if="failed" role="alert" class="load-error">
      {{ $t('workbench.directory.couldNotLoadAgents') }}<el-button link type="primary" @click="emit('refresh')">{{ $t('workbench.retry') }}</el-button>
    </div>
    <p v-if="loading && !agents.length" class="directory-state" role="status">{{ $t('workbench.directory.loadingAgents') }}</p>
    <template v-else-if="agents.length">
      <div class="column-head directory-grid" aria-hidden="true">
        <span>{{ $t('workbench.directory.agent') }}</span>
        <span>{{ $t('workbench.agentEditor.runtimeModel') }}</span>
        <span>{{ $t('workbench.directory.totalTokens') }}</span>
        <span v-if="hasActions" class="action-label">{{ $t('common.operation') }}</span>
      </div>
      <ul class="directory-list">
        <li v-for="agent in agents" :key="agent.draft.id" class="agent-row directory-grid">
          <div class="identity">
            <el-avatar shape="square" :size="42" :src="agent.draft.avatar || undefined">{{ agent.draft.name.slice(0, 1) }}</el-avatar>
            <div class="identity-text">
              <div class="name-line">
                <h2>{{ agent.draft.name }}</h2>
                <span class="release" :class="{ published: agent.activeVersion > 0 }">
                  {{ agent.activeVersion ? $t('workbench.directory.published') + ' v' + agent.activeVersion : $t('workbench.directory.unpublished') }}
                </span>
              </div>
              <code>{{ agent.draft.code }}</code>
              <p v-if="agent.draft.description" class="description" :title="agent.draft.description">{{ agent.draft.description }}</p>
            </div>
          </div>
          <div class="runtime">
            <strong>{{ modelsById.get(agent.draft.modelConfigId)?.name || (agent.draft.modelConfigId ? $t('workbench.model') + ' #' + agent.draft.modelConfigId : $t('workbench.directory.noModel')) }}</strong>
            <code v-if="modelsById.get(agent.draft.modelConfigId)?.model">{{ modelsById.get(agent.draft.modelConfigId)?.model }}</code>
            <div class="metadata">
              <span>{{ agent.draft.sandboxEnabled ? $t('workbench.agentEditor.sandbox') : $t('workbench.directory.apiTools') }}</span>
              <span>{{ $t('workbench.directory.callCount', { count: agent.callCount }) }}</span>
              <span v-if="agent.draft.childAgentIds?.length"><el-icon><Share /></el-icon>{{ $t('workbench.directory.includes') }} {{ agent.draft.childAgentIds.length }} {{ $t('workbench.directory.childAgents') }}</span>
            </div>
          </div>
          <section class="token-totals" :aria-label="$t('workbench.directory.recordedCumulativeModelUsage')">
            <h3>{{ $t('workbench.directory.totalTokens') }}</h3>
            <dl>
              <div><dt>{{ $t('workbench.input') }}</dt><dd>{{ agent.totalInputTokens?.toLocaleString() ?? '—' }}</dd></div>
              <div><dt>{{ $t('workbench.output') }}</dt><dd>{{ agent.totalOutputTokens?.toLocaleString() ?? '—' }}</dd></div>
              <div :title="$t('workbench.directory.includesOnlyConfirmedCacheReads')"><dt>{{ $t('workbench.directory.confirmedHits') }}</dt><dd>{{ agent.totalCachedTokens?.toLocaleString() ?? '—' }}</dd></div>
            </dl>
          </section>
          <div v-if="hasActions" class="row-actions">
            <el-button v-if="canViewEvents" text @click="emit('events', agent)">{{ t('workbench.directory.businessEvents') }}</el-button>
            <el-button v-if="canViewMemories" text :icon="Notebook" @click="memoryAgent = agent">{{ t('agentMemory.lookup') }}</el-button>
            <el-button v-if="canConfigure" text :icon="Setting" @click="emit('edit', agent)">{{ $t('workbench.configure') }}</el-button>
            <el-button v-if="canChat" type="primary" plain :icon="ChatDotRound"
              :disabled="!agent.activeVersion" @click="emit('run', agent)">{{ $t('workbench.startConversation') }}</el-button>
          </div>
        </li>
      </ul>
      <el-pagination v-if="total > pageSize" :current-page="page" :page-size="pageSize" :total="total"
        layout="prev, pager, next" @current-change="emit('page', $event)" />
    </template>
    <el-empty v-else-if="!failed" :image-size="64" :description="filtered ? '没有匹配的智能体' : '尚未创建智能体'">
      <el-button v-if="filtered" @click="clearFilters">{{ $t('workbench.directory.clearFilters') }}</el-button>
      <el-button v-else-if="hasPermission('ai:agent:write') && hasPermission('ai:agent:create:api')" type="primary" @click="emit('edit')">{{ $t('workbench.newAgent') }}</el-button>
    </el-empty>
  </section>
  <el-dialog :model-value="!!memoryAgent" :title="t('agentMemory.lookupTitle', { agent: memoryAgent?.draft.name })"
    class="user-memory-dialog" width="min(820px, calc(100vw - 24px))" append-to-body align-center destroy-on-close @update:model-value="memoryAgent = undefined">
    <template #header="{ titleId }">
      <div class="memory-heading">
        <span class="memory-mark"><el-icon aria-hidden="true"><Notebook /></el-icon></span>
        <div>
          <h2 :id="titleId">{{ t('agentMemory.lookup') }}</h2>
          <span>{{ memoryAgent?.draft.name }}</span>
        </div>
      </div>
    </template>
    <AgentUserMemories v-if="memoryAgent?.draft.id && canViewMemories" :key="memoryAgent.draft.id" :agent="memoryAgent.draft.id" />
  </el-dialog>
</template>
<style scoped>
:global(.el-dialog.user-memory-dialog) {
  --el-dialog-padding-primary: 0px;
  overflow: hidden;
  border-radius: 16px;
}
.memory-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 44px 16px 22px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.memory-mark {
  display: grid;
  place-items: center;
  flex: 0 0 38px;
  height: 38px;
  border-radius: 11px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 20px;
}
.memory-heading h2 { margin: 0; color: var(--el-text-color-primary); font-size: 18px; line-height: 1.4; }
.memory-heading div > span { color: var(--el-text-color-regular); font-size: 12px; overflow-wrap: anywhere; }
:global(.user-memory-dialog .el-dialog__header) { padding: 0; }
:global(.user-memory-dialog .el-dialog__headerbtn) { top: 12px; right: 8px; }

.directory {
  container-type: inline-size;
  background: var(--admin-surface);
  border: 1px solid var(--admin-line);
  border-radius: var(--admin-radius);
  box-shadow: var(--admin-shadow);
}
.directory-tools, .search-tools, .identity, .row-actions { display: flex; align-items: center; }
.directory-tools { justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 16px 22px; }
.release-filter {
  --el-segmented-bg-color: var(--el-fill-color);
  --el-segmented-padding: 3px;
  --el-segmented-item-selected-bg-color: var(--el-bg-color);
  --el-segmented-item-selected-color: var(--el-color-primary-dark-2);
  --el-segmented-item-hover-bg-color: var(--el-fill-color-light);
  --el-segmented-color: var(--el-text-color-regular);
  min-width: min(100%, 216px);
  max-width: 100%;
  min-height: 32px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 9px;
  font-size: 13px;
}
.release-filter :deep(.el-segmented__item),
.release-filter :deep(.el-segmented__item-selected) { border-radius: 6px; }
.release-filter :deep(.el-segmented__item-selected) { box-shadow: 0 1px 3px rgb(0 0 0 / 13%); }
.release-filter :deep(.el-segmented__item.is-selected) { font-weight: 600; }
.release-filter :deep(.el-segmented__item-selected.is-focus-visible)::before { outline-color: var(--el-color-primary); }
@media (prefers-reduced-motion: reduce) {
  .release-filter :deep(.el-segmented__item-selected),
  .release-filter :deep(.el-segmented__item-label) { transition: none; }
}
.search-tools { gap: 8px; width: min(100%, 340px); }
.search-tools .el-input { min-width: 0; }
.directory-grid {
  display: grid;
  grid-template-columns: var(--directory-columns, minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1.1fr) max-content);
  align-items: center;
  gap: 24px;
  padding-inline: 22px;
}
.read-only { --directory-columns: repeat(3, minmax(0, 1fr)); }
.column-head {
  padding-block: 10px;
  background: var(--el-fill-color-lighter);
  border-block: 1px solid var(--admin-line);
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.action-label { text-align: end; }
.directory-list { list-style: none; margin: 0; padding: 0; }
.agent-row { padding-block: 21px; }
.agent-row + .agent-row { border-top: 1px solid var(--admin-line); }
.identity { gap: 12px; align-items: flex-start; min-width: 0; }
.identity .el-avatar {
  flex: none; border-radius: 12px;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary-dark-2);
  font-size: 18px; font-weight: 650;
}
.identity-text, .runtime { min-width: 0; overflow-wrap: anywhere; }
.name-line, .metadata { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; }
.name-line h2 { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.5; }
.release {
  display: inline-flex; align-items: center; gap: 5px; border-radius: 5px;
  padding: 2px 6px; font-size: 11px; line-height: 1.5;
  color: var(--el-text-color-regular); background: var(--el-fill-color-light);
}
.release::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.release.published { color: var(--el-color-success-dark-2); background: var(--el-color-success-light-9); }
.agent-row code { display: block; margin-top: 3px; color: var(--el-text-color-regular); font: 12px/1.5 ui-monospace, monospace; }
.description { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 5px 0 0; color: var(--el-text-color-regular); font-size: 13px; }
.runtime strong { font-size: 14px; font-weight: 600; }
.metadata { margin-top: 6px; font-size: 12px; color: var(--el-text-color-regular); }
.metadata span { display: inline-flex; align-items: center; gap: 4px; }
.metadata span + span::before { content: '·'; margin-inline-end: 2px; }
.token-totals h3 { display: none; }
.token-totals dl { margin: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.token-totals dt { color: var(--el-text-color-regular); font-size: 12px; }
.token-totals dd { margin: 4px 0 0; font-size: 16px; font-variant-numeric: tabular-nums; font-weight: 600; overflow-wrap: anywhere; }
.row-actions { justify-content: flex-end; gap: 4px; flex-wrap: wrap; }
.row-actions .el-button { margin: 0; }
.directory-state, .load-error { margin: 0; padding: 20px; color: var(--el-text-color-regular); }
@container (max-width: 960px) {
  .column-head { display: none; }
  .directory-tools { border-bottom: 1px solid var(--admin-line); }
  .agent-row { grid-template-columns: 1fr 1fr; gap: 18px 24px; }
  .token-totals h3 { display: block; margin: 0 0 8px; font-size: 12px; color: var(--el-text-color-regular); }
}
@container (max-width: 600px) {
  .directory-tools, .agent-row { padding: 16px; }
  .agent-row { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .search-tools { width: 100%; }
  .token-totals { background: var(--el-fill-color-lighter); border-radius: 8px; padding: 12px; }
  .row-actions { justify-content: flex-start; }
}
</style>
