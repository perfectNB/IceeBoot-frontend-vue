<script setup lang="ts">
import UsageOverviewPopover from './UsageOverviewPopover.vue'
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChatDotRound, Clock, Share, Plus, Refresh, Search, Setting } from '@element-plus/icons-vue'
import type { AgentView, ModelConfig } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{
  agents: AgentView[]
  models: ModelConfig[]
  loading: boolean
  failed: boolean
}>()
const emit = defineEmits<{
  refresh: []
  schedules: []
  edit: [agent?: AgentView]
  run: [agent: AgentView]
}>()
const keyword = ref('')
const status = ref('all')
const { t } = useI18n()
const statuses = computed(() => [
  { value: 'all', label: t('workbench.all') },
  { value: 'published', label: t('workbench.directory.published') },
  { value: 'draft', label: t('workbench.directory.unpublished') },
])
const modelNames = computed(() => new Map(props.models.map(model => [model.id, model.name + ' · ' + model.model])))
const rows = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return props.agents.filter(({ draft, activeVersion }) =>
    (status.value === 'all' || (activeVersion > 0) === (status.value === 'published')) &&
    ([draft.name, draft.code, draft.description].join(' ')).toLowerCase().includes(query),
  )
})
function clearFilters() {
  keyword.value = ''
  status.value = 'all'
}
</script>
<template>
  <AdminPageHeader :title="$t('workbench.directory.agent')" :count="loading && !agents.length ? undefined : agents.length">
      <el-button v-if="hasPermission('ai:schedule:read:api')" :icon="Clock" @click="emit('schedules')">{{ $t('workbench.directory.scheduledTasks') }}</el-button>
      <el-button v-if="hasPermission('ai:agent:write') && hasPermission('ai:agent:create:api')" type="primary" :icon="Plus" @click="emit('edit')">{{ $t('workbench.newAgent') }}</el-button>
      <UsageOverviewPopover v-if="hasPermission('ai:run:usage:api')" />
    </AdminPageHeader>
  <section class="directory" :aria-label="$t('workbench.directory.agentList')" :aria-busy="loading">
    <div class="directory-tools">
      <el-segmented v-model="status" class="release-filter" :options="statuses"
        :aria-label="$t('workbench.directory.filterByReleaseStatus')" />
      <div class="search-tools">
        <el-input v-model="keyword" :prefix-icon="Search" clearable :placeholder="$t('workbench.directory.searchNameCodeOrResponsibility')" :aria-label="$t('workbench.directory.searchAgents')" />
        <el-button :icon="Refresh" :loading="loading" :aria-label="$t('workbench.directory.refreshAgentList')" :title="$t('common.refresh')" @click="emit('refresh')" />
      </div>
    </div>
    <div v-if="failed" role="alert" class="load-error">
      {{ $t('workbench.directory.couldNotLoadAgents') }}<el-button link type="primary" @click="emit('refresh')">{{ $t('workbench.retry') }}</el-button>
    </div>
    <p v-if="loading && !agents.length" class="directory-state" role="status">{{ $t('workbench.directory.loadingAgents') }}</p>
    <ul v-else-if="rows.length" class="directory-list">
      <li v-for="agent in rows" :key="agent.draft.id" class="agent-card">
        <div class="agent-profile">
          <div class="identity">
            <el-avatar shape="square" :size="42" :src="agent.draft.avatar || undefined">{{ agent.draft.name.slice(0, 1) }}</el-avatar>
            <div class="identity-text">
              <h2>{{ agent.draft.name }}</h2>
              <span class="agent-code">{{ agent.draft.code }}</span>
            </div>
          </div>
          <p v-if="agent.draft.description" class="description" :title="agent.draft.description">{{ agent.draft.description }}</p>
          <div class="runtime">
            <span class="model">{{ modelNames.get(agent.draft.modelConfigId) || (agent.draft.modelConfigId ? '模型 #' + agent.draft.modelConfigId : '未选择模型') }}</span>
            <span class="metadata">{{ agent.draft.sandboxEnabled ? '沙箱' : '接口与工具' }} {{ $t('workbench.directory.calls') }} {{ agent.callCount }} {{ $t('workbench.runs.times') }}</span>
            <span v-if="agent.draft.childAgentIds?.length" class="children"><el-icon aria-hidden="true"><Share /></el-icon>{{ $t('workbench.directory.includes') }} {{ agent.draft.childAgentIds.length }} {{ $t('workbench.directory.childAgents') }}</span>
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
        <footer class="card-footer">
          <span class="release" :class="{ published: agent.activeVersion > 0 }">{{ agent.activeVersion ? '已发布 v' + agent.activeVersion : '未发布' }}</span>
          <div class="card-actions">
            <el-button v-if="hasPermission('ai:agent:write')" :icon="Setting" @click="emit('edit', agent)">{{ $t('workbench.configure') }}</el-button>
            <el-button v-if="hasPermission('ai:agent:invoke') && hasPermission('ai:agent:invoke:api')" class="chat-button" type="primary" :icon="ChatDotRound"
              :disabled="!agent.activeVersion" @click="emit('run', agent)">{{ $t('workbench.startConversation') }}</el-button>
          </div>
        </footer>
      </li>
    </ul>
    <el-empty v-else-if="!failed" :image-size="64" :description="agents.length ? '没有匹配的智能体' : '尚未创建智能体'">
      <el-button v-if="agents.length" @click="clearFilters">{{ $t('workbench.directory.clearFilters') }}</el-button>
      <el-button v-else-if="hasPermission('ai:agent:write') && hasPermission('ai:agent:create:api')" type="primary" @click="emit('edit')">{{ $t('workbench.newAgent') }}</el-button>
    </el-empty>
  </section>
</template>
<style scoped>
.token-totals { padding: 14px 16px; margin-block: auto 0; background: var(--el-fill-color-light); border-radius: 8px; }
.token-totals h3 { margin: 0 0 7px; font-size: 12px; font-weight: 600; color: var(--el-text-color-regular); }
.token-totals dl { margin: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.token-totals dt { font-size: 11px; color: var(--el-text-color-secondary); }
.token-totals dd { margin: 2px 0 0; font-size: 15px; font-weight: 650; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.directory { container-type: inline-size; }
.directory-tools, .search-tools, .identity, .card-footer, .card-actions { display: flex; align-items: center; }
.directory-tools { justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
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
.directory-list {
  list-style: none; margin: 0; padding: 0; display: grid; gap: 16px;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
}
.agent-card {
  display: flex; flex-direction: column; min-width: 0; gap: 16px; padding: 20px;
  border: 1px solid var(--admin-line); border-radius: var(--admin-radius);
  background: var(--admin-surface); box-shadow: var(--admin-shadow);
}
.agent-card:focus-within { border-color: var(--el-color-primary-light-5); }
.identity { gap: 10px; min-width: 0; }
.identity .el-avatar {
  flex: none; border-radius: 11px; background: var(--el-color-primary-light-9);
  color: var(--el-color-primary); font-weight: 650;
}
.identity-text, .runtime { min-width: 0; overflow-wrap: anywhere; }
.identity h2 { margin: 0 0 3px; color: var(--el-text-color-primary); font-size: 16px; line-height: 1.4; font-weight: 650; }
.agent-code { color: var(--el-text-color-regular); font: 12px/1.4 ui-monospace, monospace; }
.description { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 10px 0 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
.runtime { display: grid; gap: 4px; margin-top: 14px; }
.model { font-size: 13px; }
.metadata, .children { color: var(--el-text-color-regular); font-size: 12px; line-height: 1.6; }
.children { display: inline-flex; align-items: center; gap: 4px; }
.card-footer { gap: 8px; flex-wrap: wrap; justify-content: space-between; border-top: 1px solid var(--el-border-color-lighter); padding-top: 12px; }
.release { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--el-text-color-regular); }
.release::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--el-text-color-placeholder); }
.published::before { background: var(--el-color-success); }
.card-actions { gap: 6px; flex-wrap: wrap; }
.card-actions .el-button + .el-button { margin-left: 0; }
.chat-button:not(:disabled) { --el-button-bg-color: #245dda; --el-button-border-color: #245dda; --el-button-hover-bg-color: #194fc2; --el-button-hover-border-color: #194fc2; }
.directory-state, .load-error { padding: 20px; color: var(--el-text-color-regular); }
@container (min-width: 720px) {
  .agent-card:only-child {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    align-items: center;
    gap: 18px 32px;
    padding: 22px 24px 16px;
  }
  .agent-card:only-child .token-totals { margin: 0; }
  .agent-card:only-child .card-footer { grid-column: 1 / -1; }
}
@container (max-width: 500px) {
  .search-tools { width: 100%; }
}
</style>
