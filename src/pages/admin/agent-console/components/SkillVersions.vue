<script setup lang="ts">
// @author CodeIcee
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { agentConsole, type Capability, type SkillHistory, type SkillReference, type SkillVersionDiff } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'

const props = defineProps<{ skillId: number; name: string }>()
const emit = defineEmits<{ close: []; changed: []; edit: [skill: Capability] }>()
const history = ref<SkillHistory>()
const from = ref<number>()
const to = ref<number>()
const latest = computed(() => history.value?.versions[0]?.version)
const busy = ref('')
const failed = ref(false)
const comparison = ref<SkillVersionDiff>()
const selectedFile = ref(0)
const change = computed(() => comparison.value?.changes[selectedFile.value])
let alive = true
onBeforeUnmount(() => { alive = false })

// 查询的是资源被哪些草稿和正式快照使用，父级间接引用不能直接修改。
async function load() {
  busy.value = 'load'
  failed.value = false
  resetDiff()
  try {
    const result = await agentConsole.skillHistory(props.skillId)
    if (!alive) return
    history.value = result
    to.value = latest.value
    from.value = result.versions[1]?.version ?? latest.value
  } catch {
    if (alive) failed.value = true
  } finally {
    if (alive) busy.value = ''
  }
}
onMounted(load)

// 重新选择版本后清空旧文件，避免混淆当前差异来源。
function resetDiff() {
  comparison.value = undefined
  selectedFile.value = 0
}

// 归档对比和 GitHub 检查都只预览改动。
async function compare(source: 'versions' | 'github') {
  if (busy.value || !from.value || !to.value) return
  busy.value = source
  resetDiff()
  try {
    let result
    if (source === 'github') result = await agentConsole.checkSkillGithub(props.skillId)
    else result = await agentConsole.skillDiff(props.skillId, from.value, to.value)
    if (alive) comparison.value = result
  } finally {
    if (alive) busy.value = ''
  }
}

// 必须在普通编辑器中再次确认后才能写入，保留来源检查时的工具授权。
function editCandidate() {
  const candidate = comparison.value?.candidate
  if (!candidate || candidate.id !== props.skillId) return
  const { content, resources, toolIds, ...fields } = candidate
  emit('edit', { ...fields, kind: 'SKILL', skill: { content, resources, toolIds } })
  emit('close')
}

// 还原只会修改技能库。历史版可以直接发布到某一个智能体，无需先还原。
async function restore() {
  const version = to.value
  const expectedVersion = latest.value
  if (busy.value || !version || !expectedVersion || version === expectedVersion) return
  try {
    await ElMessageBox.confirm(`将 v${version} 恢复到技能库，包含启用状态、资源和工具绑定。已发布的智能体保持原样。`,
      '恢复技能版本', { type: 'warning', confirmButtonText: '确认恢复' })
  } catch { return }
  if (!alive) return
  busy.value = 'restore'
  try {
    await agentConsole.restoreSkill(props.skillId, version, expectedVersion)
    if (!alive) return
    ElMessage.success('技能库已恢复，正式版本保持不变')
    emit('changed')
    await load()
  } finally {
    if (alive) busy.value = ''
  }
}

// 单项发布使用操作前读到的正式版 ID，后端遇到过期发布请求会拒绝。
async function publish(agent: SkillReference) {
  const version = to.value
  if (!agent.direct || busy.value || !version) return
  try {
    await ElMessageBox.confirm(`仅替换「${agent.name}」正式版 v${agent.activeVersion} 的该技能为 v${version}。草稿、其他配置和已有会话保持不变。新增工具授权需要完整发布智能体。`,
      '单独发布技能', { type: 'warning', confirmButtonText: '确认发布' })
  } catch { return }
  if (!alive) return
  busy.value = String(agent.agentId)
  try {
    const result = await agentConsole.publishAgentSkill(agent.agentId, {
      expectedReleaseId: agent.activeReleaseId, version, skillId: props.skillId,
    })
    if (!alive) return
    ElMessage.success(`${agent.name} 已发布 v${result.version}`)
    await load()
  } finally {
    if (alive) busy.value = ''
  }
}
</script>

<template>
  <el-dialog :model-value="true" :title="`${name} · 版本与引用`" width="min(900px, 94vw)" append-to-body
    :close-on-click-modal="false" @close="emit('close')">
    <div v-loading="busy === 'load'" class="skill-history">
      <el-result v-if="failed" icon="warning" title="无法加载技能版本">
        <template #extra><el-button @click="load">重试</el-button></template>
      </el-result>
      <template v-else-if="history">
        <div v-if="history.githubUrl" class="github-source">
          <div><strong>GitHub 来源</strong><p>{{ history.githubUrl }} · {{ history.githubRef || '默认分支' }} · {{ history.sourcePath }}</p></div>
          <el-button v-if="hasPermission('ai:skill:github:check:api')" :loading="busy === 'github'" :disabled="!!busy" @click="compare('github')">检查更新</el-button>
        </div>
        <div class="pickers">
          <label v-if="hasPermission('ai:skill:diff:api')">比较起点
            <el-select v-model="from" :disabled="!!busy" aria-label="比较起点" @change="resetDiff">
              <el-option v-for="row in history.versions" :key="row.version" :value="row.version" :label="`v${row.version} · ${row.createdAt}`" />
            </el-select>
          </label>
          <label>目标技能版本
            <el-select v-model="to" :disabled="!!busy" aria-label="目标技能版本" @change="resetDiff">
              <el-option v-for="row in history.versions" :key="row.version" :value="row.version" :label="`v${row.version} · ${row.createdAt}`" />
            </el-select>
          </label>
          <el-button v-if="hasPermission('ai:skill:diff:api')" :loading="busy === 'versions'" :disabled="!!busy || from === to" @click="compare('versions')">查看差异</el-button>
          <el-button v-if="hasPermission('ai:skill:rollback:api')" :loading="busy === 'restore'" :disabled="!!busy || latest === to" @click="restore">恢复到技能库</el-button>
        </div>
        <section v-if="comparison" class="comparison">
          <header>
            <strong v-if="comparison.candidate">技能库与 GitHub 当前内容</strong>
            <strong v-else>v{{ from }} → v{{ to }}</strong>
            <span>{{ comparison.changes.length }} 项变更</span>
            <el-button v-if="comparison.candidate && comparison.changes.length && hasPermission('ai:capability:write')" type="primary" @click="editCandidate">载入编辑器</el-button>
          </header>
          <template v-if="change">
            <el-select v-model="selectedFile" filterable aria-label="查看变更文件">
              <el-option v-for="(file,index) in comparison.changes" :key="file.path" :value="index" :label="file.path" />
            </el-select>
            <div class="diff">
              <div><b>变更前</b><pre>{{ change.before ?? '文件不存在' }}</pre></div>
              <div><b>变更后</b><pre>{{ change.after ?? '文件不存在' }}</pre></div>
            </div>
          </template>
        </section>
        <header><strong>受影响的智能体</strong><el-tag type="info">{{ history.references.length }}</el-tag>
          <el-button link type="primary" :disabled="!!busy" @click="load">刷新</el-button></header>
        <p>只向直接挂载此技能的智能体发布目标版本。父智能体使用固定的子版本，需单独更新。</p>
        <el-table :data="history.references" empty-text="还没有智能体挂载此技能" max-height="300">
          <el-table-column label="智能体" min-width="180"><template #default="{ row }">{{ row.name }}<p>{{ row.code }}</p></template></el-table-column>
          <el-table-column label="引用位置" min-width="185"><template #default="{ row }">
            <el-tag v-if="row.direct" effect="plain">正式版 v{{ row.activeVersion }}<span v-if="row.skillVersion"> · 技能 v{{ row.skillVersion }}</span></el-tag>
            <el-tag v-if="row.draft" type="info" effect="plain">草稿</el-tag>
            <el-tag v-if="row.indirect" type="warning" effect="plain">子智能体</el-tag>
          </template></el-table-column>
          <el-table-column v-if="hasPermission('ai:agent:publish:skill:api')" label="单项发布" width="162" align="right">
            <template #default="{ row }">
              <span v-if="row.direct && (row.skillVersion === to || (row.latest && to === latest))">正在使用</span>
              <el-button v-else-if="row.direct" link type="primary" :loading="busy === String(row.agentId)" :disabled="!!busy"
                @click="publish(row)">发布技能 v{{ to }}</el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </div>
  </el-dialog>
</template>

<style scoped>
.skill-history { min-height: 160px; display: grid; gap: 16px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.skill-history p { margin: 4px 0 0; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
.skill-history header, .github-source, .pickers { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.skill-history header :last-child { margin-left: auto; }
.github-source, .comparison { border: 1px solid var(--el-border-color-lighter); border-radius: 12px; padding: 16px; background: var(--el-fill-color-light); }
.github-source div { flex: 1 1 210px; min-width: 0; }
.pickers { align-items: flex-end; }
.pickers label { display: grid; flex: 1 1 212px; gap: 8px; font-size: 13px; }
.pickers .el-button { margin: 0; }
.comparison .el-select { margin: 14px 0; }
.diff { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0,1fr)); font-size: 12px; }
.diff pre { margin: 6px 0 0; padding: 12px; max-height: 216px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; border-radius: 8px; background: var(--el-bg-color); }
.skill-history :deep(.el-tag) { margin: 2px; }
@media(max-width: 600px) { .diff { grid-template-columns: minmax(0, 1fr); } }
</style>
