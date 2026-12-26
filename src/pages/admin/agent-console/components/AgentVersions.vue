<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { agentConsole, type ReleaseView, type ReleaseDiff, type ModelConfig } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'
const props = defineProps<{ agentId: number; versions: ReleaseView[]; activeReleaseId?: string; models: ModelConfig[] }>()
const emit = defineEmits<{ changed: [] }>()
const from = ref(''), to = ref(''), loading = ref(false), rolling = ref(''), error = ref('')
const diff = ref<ReleaseDiff>()
const modelId = ref<number>()
const switching = ref(false)

// 只在用户确认后替换当前正式版主模型，不提交表单中的草稿修改。
async function switchModel() {
  const active = props.activeReleaseId
  const agentId = props.agentId
  const chosen = props.models.find(model => model.id === modelId.value)
  if (!active || !chosen?.id || switching.value || rolling.value) return
  try {
    await ElMessageBox.confirm(
      `新会话将使用「${chosen.name}」作为主模型。线上提示词、技能、备用模型及当前草稿保持不变。下次完整发布仍使用草稿中的模型。`,
      '单独切换主模型', { confirmButtonText: '切换并发布', type: 'warning' },
    )
  } catch { return }
  if (!alive || props.agentId !== agentId || active !== props.activeReleaseId) return
  switching.value = true
  try {
    const release = await agentConsole.switchAgentModel(agentId, { expectedReleaseId: active, modelId: chosen.id })
    if (!alive || props.agentId !== agentId) return
    modelId.value = undefined
    ElMessage.success(`主模型已切换，当前正式版为 v${release.version}`)
    emit('changed')
  } finally {
    if (alive) switching.value = false
  }
}
let generation = 0, alive = true
watch(() => props.versions, versions => { generation++; diff.value = undefined; loading.value = false; from.value = versions[1]?.id || versions[0]?.id || ''; to.value = props.activeReleaseId || versions[0]?.id || '' }, { immediate: true })
watch([from,to], () => { generation++; diff.value = undefined; error.value = ''; loading.value = false })
onBeforeUnmount(() => { alive = false; generation++ })
async function compare() {
  if (!from.value || !to.value) return
  const token = ++generation
  loading.value = true; error.value = ''
  try { const value = await agentConsole.getReleaseDiff(props.agentId, from.value, to.value); if (alive && token === generation) diff.value = value }
  catch { if (alive && token === generation) error.value = '版本比较失败，请重试。' }
  finally { if (alive && token === generation) loading.value = false }
}
async function rollback(version: ReleaseView) {
  try {
    await ElMessageBox.confirm(`将 v${version.version} 的模型、提示词、能力和环境配置发布为新版本。新会话使用新版本；已有会话保留原版本。草稿保留不变。`, `回滚到 v${version.version}`, { type: 'warning', confirmButtonText: '创建回滚版本' })
  } catch { return }
  rolling.value = version.id
  try { const release = await agentConsole.rollback(props.agentId, version.id); if (alive) { ElMessage.success(`已创建并启用 v${release.version}`); emit('changed') } }
  finally { if (alive) rolling.value = '' }
}
</script>
<template>
  <div class="versions-workbench">
    <section v-if="activeReleaseId && hasPermission('ai:agent:publish:model:api')" class="switch-model">
      <div><strong>单独切换主模型</strong><p>只更新正式版，不发布当前草稿。</p></div>
      <el-select v-model="modelId" :disabled="switching || !!rolling" filterable placeholder="选择已启用的模型连接" aria-label="正式版主模型">
        <el-option v-for="model in models" :key="model.id" :value="model.id!" :label="`${model.name} · ${model.model}`" />
      </el-select>
      <el-button :loading="switching" :disabled="!!rolling || !modelId" @click="switchModel">切换并发布</el-button>
    </section>
    <div v-if="hasPermission('ai:agent:diff:api') && versions.length" class="version-compare">
      <div><label for="version-before">{{ $t('workbench.compareFrom') }}</label><el-select id="version-before" v-model="from" :aria-label="$t('workbench.compareFrom')"><el-option v-for="version in versions" :key="version.id" :value="version.id" :label="`v${version.version}`" /></el-select></div>
      <span aria-hidden="true">→</span><div><label for="version-after">{{ $t('workbench.compareTo') }}</label><el-select id="version-after" v-model="to" :aria-label="$t('workbench.compareTo')"><el-option v-for="version in versions" :key="version.id" :value="version.id" :label="`v${version.version}`" /></el-select></div>
      <el-button :loading="loading" :disabled="!from || !to" @click="compare">{{ $t('workbench.versions.compareChanges') }}</el-button>
    </div>
    <p v-if="error" role="alert" class="version-error">{{ error }}</p>
    <div v-if="diff" class="diff-result"><header><strong>v{{ diff.fromVersion }} → v{{ diff.toVersion }}</strong><span>{{ diff.changes.length }} {{ $t('workbench.versions.differences') }}</span></header><el-empty v-if="!diff.changes.length" :description="$t('workbench.versions.theseVersionsHaveIdenticalConfigurations')" :image-size="60" />
      <div v-for="change in diff.changes" :key="change.path" class="diff-entry"><strong>{{ change.path }} <el-tag v-if="change.sensitive" type="info" size="small">{{ $t('workbench.versions.sensitiveValuesAreMasked') }}</el-tag></strong><div><pre class="diff-before">{{ change.before }}</pre><pre class="diff-after">{{ change.after }}</pre></div></div>
    </div>
    <el-table :data="versions" empty-text="发布后会生成不可变版本。"><el-table-column prop="version" :label="$t('workbench.version')" width="80"><template #default="{row}">v{{ row.version }}</template></el-table-column><el-table-column prop="createdAt" :label="$t('workbench.versions.publishedAt')" min-width="160" /><el-table-column prop="createdBy" :label="$t('workbench.versions.publishedBy')" min-width="110" show-overflow-tooltip /><el-table-column :label="$t('workbench.versions.statusActions')" width="160"><template #default="{row}"><el-tag v-if="row.id === activeReleaseId" type="success" size="small">{{ $t('workbench.versions.activeRelease') }}</el-tag><el-button v-else-if="hasPermission('ai:agent:rollback:api')" text type="primary" :disabled="Boolean(rolling) || switching" :loading="rolling === row.id" @click="rollback(row)">{{ $t('workbench.versions.rollBackToThisVersion') }}</el-button></template></el-table-column></el-table>
    <p class="version-help">{{ $t('workbench.versions.rollbackCreatesANewReleaseFromThe') }}</p>
  </div>
</template>
<style scoped>
.switch-model { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin-bottom: 16px; padding: 16px; background: var(--el-fill-color-light); border-radius: 12px; }
.switch-model p { margin: 4px 0 0; font-size: 12px; color: var(--el-text-color-secondary); }
.switch-model .el-select { flex: 1 1 190px; }
.version-compare { display: flex; align-items: flex-end; gap: 12px; margin: 22px 0; }
.version-compare > div { flex: 1; min-width: 0; }
.version-compare label { display: block; margin-bottom: 7px; font-size: 12px; color: var(--el-text-color-regular); }
.version-compare > span { margin-bottom: 8px; color: var(--el-text-color-secondary); }
.version-compare .el-select { width: 100%; }
.diff-result { margin-bottom: 24px; border: 1px solid var(--el-border-color-lighter); border-radius: 10px; overflow: hidden; }
.diff-result > header { display: flex; justify-content: space-between; padding: 14px; background: var(--el-fill-color-light); color: var(--el-text-color-primary); font-size: 13px; }
.diff-result > header span { color: var(--el-text-color-secondary); font-size: 12px; }
.diff-entry { padding: 14px; border-top: 1px solid var(--el-border-color-lighter); }
.diff-entry > strong { display: block; margin-bottom: 10px; overflow-wrap: anywhere; font-size: 12px; font-weight: 550; color: var(--el-text-color-primary); }
.diff-entry > div { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.diff-entry pre { padding: 12px; margin: 0; max-height: 200px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 11px/1.7 monospace; border-radius: 6px; }
.diff-before { color: var(--el-color-danger); background: var(--el-color-danger-light-9); }
.diff-after { color: var(--el-color-success); background: var(--el-color-success-light-9); }
.version-help { margin-top: 16px; font-size: 12px; line-height: 1.8; color: var(--el-text-color-regular); }
.version-error { color: var(--el-color-danger); }
@media(max-width:650px) { .diff-entry > div { grid-template-columns: 1fr; } .version-compare { flex-wrap: wrap; } }
</style>
