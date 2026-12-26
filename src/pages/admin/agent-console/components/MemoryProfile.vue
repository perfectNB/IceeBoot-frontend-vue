<script setup lang="ts">
import MemoryEntities from './MemoryEntities.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { hasPermission } from '@/utils/permission'
import { memoryApi, type MemoryScope, type Profile, type Candidate } from '@/api/agentMemory'

const props = defineProps<{ scope: MemoryScope; agent: number; userId?: string }>()
const profile = ref<Profile>()
const candidates = ref<Candidate[]>([])
const busy = ref(false)
const field = ref('')
const value = ref('')
const editing = ref(false)
const shared = props.scope === 'AGENT'
const administered = props.userId !== undefined
const articleField = ref('')
const articleTitle = ref('')
const articleBody = ref('')
const articleRevision = ref(0)
const articleOpen = ref(false)
const originalArticle = computed(() => profile.value?.knowledge?.[articleField.value])
const canPublish = computed(() => originalArticle.value && !originalArticle.value.published
  && articleTitle.value.trim() === originalArticle.value.title && articleBody.value.trim() === originalArticle.value.body)
function openArticle(key: string) {
  if (!profile.value) return
  articleField.value = key
  articleTitle.value = originalArticle.value?.title ?? key
  articleBody.value = originalArticle.value?.body ?? profile.value.values[key] ?? ''
  articleRevision.value = profile.value.revision
  articleOpen.value = true
}
async function saveArticle(publish: boolean) {
  if (busy.value || !shared || !articleTitle.value.trim() || !articleBody.value.trim()) return
  busy.value = true
  try {
    await memoryApi.saveKnowledge(props.agent, articleField.value, {
      title: articleTitle.value.trim(), body: articleBody.value.trim(), revision: articleRevision.value, publish,
    })
    await load()
    articleOpen.value = false
  } finally { busy.value = false }
}
let alive = true
onBeforeUnmount(() => { alive = false })
const can = (action: string) => hasPermission('ai:memory:' + (administered ? 'user-' : shared ? 'shared-' : '') + action + ':api')
const rows = computed(() => Object.entries(profile.value?.fields ?? {}).map(([name, type]) =>
  ({ name, type, detail: profile.value?.details?.[name], forgotten: profile.value?.forgottenFields.includes(name), value: profile.value?.values[name] })))

const visibleRows = computed(() => props.scope === 'AGENT_USER'
  ? rows.value.filter(row => row.value != null || row.forgotten)
  : rows.value)

async function load() {
  const current = administered ? await memoryApi.userProfile(props.userId!) : await memoryApi.profile(props.scope, props.agent)
  if (!alive) return
  profile.value = current
  if (can('review-read')) {
    const pending = administered ? await memoryApi.userPending(props.userId!) : await memoryApi.pending(props.scope, props.agent)
    if (alive) candidates.value = pending
  }
}
async function refresh() {
  busy.value = true
  try { await load() } finally { busy.value = false }
}
function edit(name: string) {
  field.value = name
  value.value = profile.value?.values[name] ?? ''
  editing.value = true
}
async function save() {
  if (!profile.value || !value.value.trim()) return
  busy.value = true
  try {
    if (administered) await memoryApi.editUserProfile(props.userId!, field.value, value.value.trim(), profile.value.revision)
    else await memoryApi.edit(props.scope, props.agent, field.value, value.value.trim(), profile.value.revision)
    editing.value = false
    await load()
  } finally { busy.value = false }
}
async function forget(name: string) {
  if (!profile.value) return
  const confirmed = await ElMessageBox.confirm('忘记后，后续对话将跳过这个字段。手动填写可以恢复。', '忘记「' + name + '」？',
    { type: 'warning', confirmButtonText: '忘记' }).then(() => true).catch(() => false)
  if (!confirmed) return
  busy.value = true
  try {
    if (administered) await memoryApi.forgetUserProfile(props.userId!, name, profile.value.revision)
    else await memoryApi.forget(props.scope, props.agent, name, profile.value.revision)
    await load()
  } finally { busy.value = false }
}
async function review(id: number, approve: boolean) {
  busy.value = true
  try {
    const applied = administered ? await memoryApi.reviewUserProfile(props.userId!, id, approve)
      : await memoryApi.review(props.scope, props.agent, id, approve)
    if (!applied) ElMessage.warning('候选已过期，保留当前画像。')
    await load()
  } finally { busy.value = false }
}
onMounted(refresh)
</script>

<template>
  <section v-loading="busy">
    <div class="section-title"><div><h3>{{ $t('workbench.memories.savedMemories') }} <span class="memory-count">{{ rows.filter(row => row.value != null && !row.forgotten && !row.detail?.archived).length }}</span></h3><p class="hint">{{ $t('workbench.memories.reviewTheInformationRetainedByTheAgent') }}</p></div><el-button @click="refresh">{{ $t('workbench.memories.refreshMemories') }}</el-button></div>
    <el-table :data="visibleRows" :empty-text="scope === 'AGENT_USER' ? $t('agentMemory.noPersonalValues') : $t('workbench.memoryPolicy.noFieldsYet')" class="memory-profile-table">
      <el-table-column prop="name" :label="$t('workbench.memories.field')" min-width="140" />
      <el-table-column :label="$t('workbench.memories.currentValue')" min-width="160"><template #default="{ row }">{{ row.forgotten ? '已忘记' : (row.value ?? '未记录') }}
        <el-tag v-if="row.detail?.archived" type="info" size="small">{{ $t('agentMemory.archived') }}</el-tag>
        <details v-if="row.detail" class="fact-detail">
          <summary>{{ $t('agentMemory.factDetails') }}</summary>
          <p v-if="row.detail.source?.quote">{{ row.detail.source.quote }}</p>
          <p v-if="row.detail.source?.session">{{ $t('agentMemory.sourceSession') }} · {{ row.detail.source.session }}</p>
          <time v-if="row.detail.source?.at">{{ new Date(row.detail.source.at).toLocaleString() }}</time>
          <p v-if="row.detail.expiresAt">{{ $t('agentMemory.expires') }} · {{ new Date(row.detail.expiresAt).toLocaleString() }}</p>
          <ul v-if="row.detail.history?.length"><li v-for="(past, i) in row.detail.history" :key="i">
            {{ past.value }} · {{ $t('agentMemory.replaced') }} {{ new Date(past.replacedAt).toLocaleString() }}
          </li></ul>
        </details></template></el-table-column>
      <el-table-column :label="$t('common.action')" :width="shared ? 230 : 130"><template #default="{ row }">
        <el-button v-if="shared && row.value && !row.detail?.archived && hasPermission('ai:memory:knowledge-publish:api')" link type="primary"
          @click="openArticle(row.name)">{{ $t(profile?.knowledge?.[row.name]?.published ? 'agentMemory.publishedArticle' : profile?.knowledge?.[row.name] ? 'agentMemory.editDraft' : 'agentMemory.promote') }}</el-button>
        <el-button v-if="can('edit')" link type="primary" @click="edit(row.name)">{{ $t('common.edit') }}</el-button>
        <el-button v-if="!row.forgotten && can('forget')" link type="danger" @click="forget(row.name)">{{ $t('workbench.memories.forget') }}</el-button>
      </template></el-table-column>
    </el-table>
    <MemoryEntities :entities="profile?.entities" />
    <template v-if="can('review-read')">
      <div class="review-heading"><h3>{{ $t('workbench.memories.pendingMemories') }} <span class="memory-count">{{ candidates.length }}</span></h3><p class="hint">{{ $t('workbench.memories.confirmASuggestionToAddItTo') }}</p></div>
      <div v-if="!candidates.length" class="review-empty"><span class="review-empty-mark">✓</span><div><strong>{{ $t('workbench.memories.noSuggestionsAwaitingReview') }}</strong><p class="hint">{{ $t('workbench.memories.newMemorySuggestionsAppearHere') }}</p></div></div>
      <article v-for="item in candidates" :key="item.id" class="candidate">
        <div v-for="(val, name) in item.values" :key="name"><strong>{{ name }}</strong> · {{ val }}<p class="hint">{{ $t('workbench.memories.sourceExcerpt') }}{{ item.evidence[name] }}」</p></div>
        <template v-if="can('review')">
          <el-button size="small" type="primary" @click="review(item.id, true)">{{ $t('workbench.memories.confirmAndSave') }}</el-button>
          <el-button size="small" @click="review(item.id, false)">{{ $t('workbench.memories.reject') }}</el-button>
        </template>
      </article>
    </template>
    <el-dialog v-model="articleOpen" :title="$t('agentMemory.knowledge')" width="min(520px, 92vw)" append-to-body>
      <el-form label-position="top" @submit.prevent>
        <el-form-item :label="$t('agentMemory.title')"><el-input v-model="articleTitle" maxlength="120" /></el-form-item>
        <el-form-item :label="$t('agentMemory.body')"><el-input v-model="articleBody" type="textarea" :autosize="{ minRows: 4, maxRows: 12 }" maxlength="4000" show-word-limit /></el-form-item>
      </el-form>
      <template #footer>
        <el-button :loading="busy" :disabled="!articleTitle.trim() || !articleBody.trim()" @click="saveArticle(false)">{{ $t(originalArticle?.published ? 'agentMemory.withdrawToDraft' : 'agentMemory.saveDraft') }}</el-button>
        <el-button type="primary" :loading="busy" :disabled="!canPublish" @click="saveArticle(true)">{{ $t('agentMemory.publishArticle') }}</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="editing" :title="$t('workbench.memories.editMemory')" width="min(460px, 92vw)" append-to-body>
      <el-form label-position="top"><el-form-item :label="field"><el-input v-model="value" maxlength="240" show-word-limit /></el-form-item></el-form>
      <template #footer><el-button @click="editing = false">{{ $t('common.cancel') }}</el-button><el-button type="primary" :loading="busy" :disabled="!value.trim()" @click="save">{{ $t('common.save') }}</el-button></template>
    </el-dialog>
  </section>
</template>

<style scoped>
.section-title { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 22px; }
h3 { margin: 0; font-size: 15px; font-weight: 600; color: var(--el-text-color-primary); }
.hint { margin: 7px 0 0; color: var(--el-text-color-regular); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
.memory-count { display: inline-block; margin-left: 7px; padding: 2px 7px; border-radius: 5px; background: var(--el-fill-color); font-size: 11px; color: var(--el-text-color-secondary); font-weight: 500; }
.fact-detail { margin-top: 5px; color: var(--el-text-color-regular); font-size: 12px; overflow-wrap: anywhere; }
.fact-detail summary { cursor: pointer; color: var(--el-color-primary); }
.fact-detail p { margin: 4px 0; }
.memory-profile-table { --el-table-header-bg-color: var(--el-fill-color-lighter); border: 1px solid var(--el-border-color-lighter); border-radius: 8px; }
.memory-profile-table :deep(th.el-table__cell) { height: 44px; font-size: 12px; font-weight: 500; }
.memory-profile-table :deep(.el-table__row .el-table__cell) { padding-block: 15px; }
.memory-profile-table :deep(.el-table__empty-block) { min-height: 130px; }
.review-heading { margin: 30px 0 18px; }
.review-empty { display: flex; gap: 14px; align-items: center; padding: 23px; border: 1px dashed var(--el-border-color); border-radius: 9px; background: var(--el-fill-color-lighter); }
.review-empty-mark { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; color: var(--el-color-success); background: var(--el-color-success-light-9); font-size: 16px; }
.review-empty strong { color: var(--el-text-color-regular); font-size: 13px; font-weight: 500; }
.review-empty .hint { margin-top: 4px; color: var(--el-text-color-secondary); }
.candidate { margin-top: 12px; padding: 18px 20px; border: 1px solid var(--el-border-color-lighter); border-radius: 9px; overflow-wrap: anywhere; }
.candidate strong { color: var(--el-text-color-primary); font-size: 13px; }
.candidate .el-button { margin-top: 14px; }
</style>
