<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { hasPermission } from '@/utils/permission'
import { memoryApi, type GrantRequest } from '@/api/agentMemory'

const props = defineProps<{ agent: number }>()
const fields = ref<string[]>([])
const grant = ref<GrantRequest>()
const busy = ref(false)
const snapshot = ref('')
const isDirty = computed(() => !!grant.value && JSON.stringify(grant.value) !== snapshot.value)
let alive = true
onBeforeUnmount(() => { alive = false })
const editable = hasPermission('ai:memory:grant-write:api')
async function load() {
  const access = await memoryApi.grant(props.agent)
  if (!alive) return
  grant.value = { revision: access.revision, readFields: access.readFields, writeFields: access.writeFields }
  fields.value = access.availableFields
  snapshot.value = JSON.stringify(grant.value)
}
async function save() {
  if (!grant.value || !editable || busy.value) return false
  busy.value = true
  try {
    await memoryApi.share(props.agent, grant.value)
    await load()
    if (!alive) return false
    ElMessage.success('已更新共享授权')
    return true
  } finally { busy.value = false }
}
async function savePending() { return !isDirty.value || await save() }
defineExpose({ isDirty, busy, savePending })
onMounted(async () => {
  busy.value = true
  try { await load() } finally { busy.value = false }
})
</script>
<template>
  <el-form v-loading="busy" label-position="top" class="sharing">
    <template v-if="grant">
      <header class="sharing-heading"><h3>{{ $t('workbench.sharing.setSharingBoundaries') }}</h3><p>{{ $t('workbench.sharing.shareOnlyTheNeededGeneralProfileFields') }}</p></header><div class="sharing-grid">
      <section class="sharing-card"><span class="sharing-index">{{ $t('workbench.sharing.section01ConversationContext') }}</span><h4>{{ $t('workbench.sharing.fieldsTheAgentCanRead') }}</h4><p>{{ $t('workbench.sharing.theAgentMayUseTheseFieldsTo') }}</p><el-form-item :label="$t('workbench.sharing.readableFields')">
        <el-select v-model="grant.readFields" multiple clearable :disabled="!editable" :placeholder="$t('workbench.noAccessGranted')" no-data-text="请先配置通用画像字段">
          <el-option v-for="field in fields" :key="field" :value="field" />
        </el-select>
      </el-form-item>
      </section><section class="sharing-card"><span class="sharing-index">{{ $t('workbench.sharing.section02MemoryUpdates') }}</span><h4>{{ $t('workbench.sharing.fieldsOpenToSuggestedUpdates') }}</h4><p>{{ $t('workbench.sharing.theAgentCanProposeNewValuesFor') }}</p><el-form-item :label="$t('workbench.sharing.updatableFields')">
        <el-select v-model="grant.writeFields" multiple clearable :disabled="!editable" :placeholder="$t('workbench.noAccessGranted')" no-data-text="请先配置通用画像字段">
          <el-option v-for="field in fields" :key="field" :value="field" />
        </el-select>
      </el-form-item>
      </section></div><footer class="sharing-footer"><span>{{ $t('workbench.sharing.unselectedFieldsStayPrivateToThisAgent') }}</span><el-button v-if="editable" type="primary" :loading="busy" @click="save">{{ $t('workbench.sharing.savePermissions') }}</el-button></footer>
    </template>
  </el-form>
</template>
<style scoped>
.sharing-heading { margin-bottom: 24px; }.sharing h3 { margin: 0; color: var(--el-text-color-primary); font-size: 15px; font-weight: 600; }.sharing p { margin: 8px 0 0; font-size: 12px; line-height: 1.8; color: var(--el-text-color-regular); }
.sharing-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }.sharing-card { padding: 24px; border: 1px solid var(--el-border-color-lighter); border-radius: 10px; background: var(--el-fill-color-lighter); }.sharing-index { color: var(--el-text-color-secondary); font-size: 11px; }.sharing h4 { margin: 12px 0 0; font-size: 15px; font-weight: 600; color: var(--el-text-color-primary); }.sharing-card :deep(.el-form-item) { margin: 24px 0 0; }.sharing-card :deep(.el-form-item__label) { font-size: 12px; }.sharing .el-select { width: 100%; }.sharing-footer { display: flex; justify-content: space-between; align-items: center; gap: 18px; margin-top: 28px; padding-top: 20px; border-top: 1px solid var(--el-border-color-lighter); }.sharing-footer > span { color: var(--el-text-color-secondary); font-size: 12px; }
@media(max-width:700px) { .sharing-grid { grid-template-columns: 1fr; }.sharing-card { padding: 18px; } }
</style>
