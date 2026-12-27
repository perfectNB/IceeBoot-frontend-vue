<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import MemoryRetentionSelect from './MemoryRetentionSelect.vue'
import { hasPermission } from '@/utils/permission'
import { memoryApi, type FieldType, type MemoryPolicyRequest, type MemoryScope } from '@/api/agentMemory'

const props = defineProps<{ scope: MemoryScope; agent: number; activeVersion?: number; compact?: boolean }>()
const form = ref<MemoryPolicyRequest>()
const busy = ref(false)
const newName = ref('')
const newType = ref<FieldType>('TEXT')
const { t } = useI18n()
const fieldError = ref('')
const promptMissing = ref(false)
const original = ref<string[]>([])
const snapshot = ref('')
const isDirty = computed(() => !!form.value && (JSON.stringify(form.value) !== snapshot.value || !!newName.value.trim()))
let alive = true
onBeforeUnmount(() => { alive = false })
const editable = hasPermission(props.scope === 'USER' ? 'ai:memory:platform-policy-write:api' : 'ai:memory:policy-write:api')
async function load() {
  const policy = await memoryApi.policy(props.scope, props.agent)
  if (!alive) return
  form.value = { ...policy, fields: { ...policy.fields } }
  original.value = Object.keys(policy.fields)
  snapshot.value = JSON.stringify(form.value)
}
function retention(field: string, days: number | undefined) {
  if (!form.value) return
  const expiry = { ...form.value.expiryDays }
  if (days) expiry[field] = days
  else delete expiry[field]
  form.value.expiryDays = expiry
}
function remove(field: string) {
  if (!form.value) return
  delete form.value.fields[field]
  retention(field, 0)
}
function add() {
  const name = newName.value.trim()
  if (!form.value) return false
  if (!/^[a-z][a-z0-9_]{0,47}$/.test(name)) {
    fieldError.value = 'invalidFieldName'
    return false
  }
  if (Object.prototype.hasOwnProperty.call(form.value.fields, name)) {
    fieldError.value = 'duplicateField'
    return false
  }
  if (Object.keys(form.value.fields).length >= 32) {
    fieldError.value = 'tooManyFields'
    return false
  }
  form.value.fields[name] = newType.value
  newName.value = ''
  fieldError.value = ''
  return true
}
function prepare(): MemoryPolicyRequest | false {
  if (!form.value || !editable || busy.value) return false
  promptMissing.value = !form.value.prompt.trim()
  if (newName.value.trim() && !add()) return false
  if (!Object.keys(form.value.fields).length) {
    fieldError.value = 'fieldRequired'
    return false
  }
  fieldError.value = ''
  if (promptMissing.value) return false
  return { ...form.value, reviewRequired: props.scope === 'AGENT_USER' ? false : form.value.reviewRequired }
}
function accept(body: MemoryPolicyRequest) {
  form.value = { ...body, revision: body.revision + 1 }
  original.value = Object.keys(body.fields)
  snapshot.value = JSON.stringify(form.value)
}
async function save() {
  const body = prepare()
  if (!body) return false
  busy.value = true
  try {
    await memoryApi.savePolicy(props.scope, props.agent, body)
    await load()
    if (!alive) return false
    ElMessage.success(t('agentMemory.policySaved'))
    return true
  } finally { busy.value = false }
}
async function savePending() { return !isDirty.value || await save() }
defineExpose({ isDirty, busy, savePending, prepare, accept })
onMounted(async () => {
  busy.value = true
  try { await load() } finally { busy.value = false }
})
</script>

<template>
  <el-form v-loading="busy" label-position="top" @submit.prevent :disabled="!editable || busy" class="memory-policy" :class="{ 'is-embedded': compact }">
    <template v-if="form">
      <div class="policy-layout">
        <div class="policy-main">
          <div class="policy-status" :class="{ enabled: form.enabled }"><div class="status-copy"><span class="status-dot" /><div><strong>{{ form.enabled ? '画像提取已启用' : '画像提取未启用' }}</strong><p>{{ form.enabled ? '按下方规则从对话中提取并更新记忆' : '启用后，智能体会按规则提取值得保留的信息' }}</p></div></div><el-switch v-model="form.enabled" :aria-label="$t('workbench.memoryPolicy.enableProfileExtraction')" /></div>
          <section class="policy-section">
            <header class="policy-section-heading"><span class="section-index">01</span><div><h3>{{ $t('workbench.memoryPolicy.defineExtractionRules') }}</h3><p>{{ $t('workbench.memoryPolicy.specifyWhichInformationTheAgentShouldRemember') }}</p></div></header>
            <el-form-item :label="$t('workbench.memoryPolicy.extractionPrompt')" :error="promptMissing ? t('agentMemory.promptRequired') : undefined"><el-input v-model="form.prompt" @input="promptMissing = false" type="textarea" :rows="5" maxlength="4000" show-word-limit :placeholder="$t('workbench.memoryPolicy.forExampleRecordTheUserSPreferred')" /></el-form-item>
          </section>
          <section class="policy-section">
            <header class="policy-section-heading"><span class="section-index">02</span><div><h3>{{ $t('workbench.memoryPolicy.chooseFieldsToRemember') }} <span class="field-count">{{ Object.keys(form.fields).length }}</span></h3><p>{{ $t('workbench.memoryPolicy.onlyDefinedFieldsCanBeExtracted') }}</p></div></header>
            <div class="field-list">
              <div v-if="Object.keys(form.fields).length" class="field-list-heading">
                <span>{{ $t('agentMemory.fieldColumn') }}</span>
                <span>{{ $t('agentMemory.retentionPeriod') }}</span>
              </div>
              <div v-for="(type, name) in form.fields" :key="name" class="memory-field-row">
                <div class="field-identity">
                  <code>{{ name }}</code>
                  <small>{{ $t({ TEXT: 'workbench.text', NUMBER: 'workbench.number', BOOLEAN: 'workbench.memoryPolicy.boolean' }[type]) }}</small>
                  <el-button v-if="editable && !original.includes(String(name))" link type="danger"
                    :aria-label="$t('agentMemory.removeField', { name })" @click="remove(String(name))">{{ $t('workbench.remove') }}</el-button>
                </div>
                <MemoryRetentionSelect :field="String(name)" :days="form.expiryDays?.[name] ?? 0" :editable="editable"
                  @change="retention(String(name), $event)" />
              </div>
              <div v-if="!Object.keys(form.fields).length" class="field-empty"><strong>{{ $t('workbench.memoryPolicy.noFieldsYet') }}</strong><span>{{ $t('workbench.memoryPolicy.startWithAPreferredLanguageAreaOf') }}</span></div>
            </div>
            <p v-if="Object.keys(form.fields).length" class="retention-help">{{ $t('agentMemory.retentionHelp') }}</p>
            <div v-if="editable" class="new-field"><el-input v-model="newName" :aria-label="$t('workbench.memoryPolicy.newFieldName')" :placeholder="$t('workbench.memoryPolicy.fieldNameEGPrimaryLanguage')" maxlength="48" :aria-invalid="!!fieldError" @input="fieldError = ''" @keydown.enter.prevent="!$event.isComposing && add()" /><el-select v-model="newType" :aria-label="$t('workbench.memoryPolicy.fieldType')"><el-option :label="$t('workbench.text')" value="TEXT" /><el-option :label="$t('workbench.number')" value="NUMBER" /><el-option :label="$t('workbench.memoryPolicy.boolean')" value="BOOLEAN" /></el-select><el-button @click="add">{{ $t('workbench.memoryPolicy.addField') }}</el-button></div>
            <p v-if="fieldError" class="field-help field-error" role="alert">{{ t('agentMemory.' + fieldError) }}</p>
            <p v-else class="field-help">{{ $t('workbench.memoryPolicy.startFieldNamesWithALowercaseLetter') }}</p>
          </section>
          <section class="policy-review">
            <div><h3>{{ $t('agentMemory.background') }}</h3><p>{{ $t('agentMemory.backgroundHelp') }}</p></div>
            <el-switch v-model="form.backgroundExtraction" :aria-label="$t('agentMemory.background')" />
          </section>
          <section v-if="scope === 'AGENT_USER'" class="policy-review">
            <div><h3>{{ $t('agentMemory.entities') }}</h3><p>{{ $t('agentMemory.entityPolicy') }}</p></div>
            <el-switch v-model="form.entitiesEnabled" :aria-label="$t('agentMemory.entities')" />
          </section>
          <section v-if="scope !== 'AGENT_USER'" class="policy-review"><div><h3>{{ $t('workbench.requireReviewBeforeApplying') }}</h3><p>{{ scope === 'AGENT' ? '公共经验需经审核，才能对其他用户生效。' : '开启后，提取出的新记忆会先进入待确认列表。' }}</p></div><el-switch v-model="form.reviewRequired" :disabled="scope === 'AGENT'" :aria-label="$t('workbench.requireReviewBeforeApplying')" /></section>
        </div>
        <aside class="policy-guide"><span class="guide-eyebrow">{{ $t('workbench.memoryPolicy.configurationOverview') }}</span><h3>{{ $t('workbench.memoryPolicy.keepMemoryUsefulAndManageable') }}</h3><dl><div><dt>{{ $t('workbench.memoryPolicy.memoryScope') }}</dt><dd>{{ { USER: '通用画像（所有用户）', AGENT_USER: '我的专属画像', AGENT: '智能体公共经验' }[scope] }}</dd></div><div><dt>{{ $t('workbench.memoryPolicy.definedFields') }}</dt><dd>{{ Object.keys(form.fields).length }} {{ $t('workbench.agentEditor.items') }}</dd></div><div><dt>{{ $t('workbench.memoryPolicy.updateMethod') }}</dt><dd>{{ scope === 'AGENT' || form.reviewRequired ? '人工确认后保存' : '符合规则后自动保存' }}</dd></div></dl><div class="guide-divider" /><h4>{{ $t('workbench.memoryPolicy.whenDoesThisTakeEffect') }}</h4><p>{{ scope === 'USER' ? '规则统一应用于所有用户，从下一轮对话生效。画像内容仍分别保存，智能体只能读取用户授权的字段。' : '保存后重新发布智能体，并创建新会话使用策略。停用会立即阻止后续轮次读取。' }}</p><h4>{{ $t('workbench.memoryPolicy.startWithAFewFields') }}</h4><p>{{ $t('workbench.memoryPolicy.prioritizeStablePreferencesAndBackgroundKeepTemporary') }}</p></aside>
      </div>
      <footer class="policy-footer"><span>{{ editable ? (scope === 'USER' ? '保存后从下一轮对话生效。' : activeVersion ? t('agentMemory.policyVersion', { n: activeVersion }) : t('agentMemory.firstPublish')) : '当前为只读模式' }}</span><el-button v-if="editable && !compact" type="primary" :loading="busy" @click="save">{{ $t('workbench.memoryPolicy.savePolicy') }}</el-button></footer>
    </template>
  </el-form>
</template>
<style scoped>
.memory-policy { width: 100%; }
.is-embedded .policy-layout { grid-template-columns: minmax(0,1fr); }
.is-embedded .policy-guide { display: none; }
.is-embedded .policy-section { padding-block: 22px; }
.policy-layout { display: grid; grid-template-columns: minmax(0,1fr) 250px; gap: 32px; align-items: start; }
.policy-main { min-width: 0; }
.policy-status { display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 18px 20px; border: 1px solid var(--el-border-color-lighter); border-radius: 10px; background: var(--el-fill-color-lighter); }
.status-copy { display: flex; align-items: center; gap: 12px; }
.status-copy strong { font-size: 14px; font-weight: 600; color: var(--el-text-color-primary); }
.status-copy p { margin: 6px 0 0; font-size: 12px; line-height: 1.6; color: var(--el-text-color-regular); }
.status-dot { width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%; background: var(--el-text-color-placeholder); }
.enabled .status-dot { background: var(--el-color-success); box-shadow: 0 0 0 4px var(--el-color-success-light-9); }
.policy-section { padding: 27px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.policy-section-heading { display: flex; gap: 12px; align-items: start; margin-bottom: 20px; }
.section-index { padding-top: 2px; color: var(--el-text-color-placeholder); font: 12px/1.6 'SFMono-Regular',Consolas,monospace; }
h3 { margin: 0; color: var(--el-text-color-primary); font-size: 14px; font-weight: 600; line-height: 1.6; }
.policy-section-heading p, .policy-review p { margin: 5px 0 0; color: var(--el-text-color-regular); font-size: 12px; line-height: 1.7; }
.policy-section :deep(.el-form-item) { margin: 0; }
.policy-section :deep(.el-form-item__label) { font-size: 12px; color: var(--el-text-color-secondary); }
.policy-section :deep(.el-textarea__inner) { padding: 12px 14px 24px; line-height: 1.8; }
.field-count { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 4px; background: var(--el-fill-color); font-size: 11px; color: var(--el-text-color-regular); font-weight: 500; }
.field-list { --retention-width: min(45%, 148px); border: 1px solid var(--el-border-color-lighter); border-radius: 8px; margin-bottom: 12px; }
.field-list-heading, .memory-field-row { display: grid; grid-template-columns: minmax(0, 1fr) var(--retention-width); align-items: center; gap: 12px; padding: 9px 14px; }
.field-list-heading { background: var(--el-fill-color-lighter); border-radius: 8px 8px 0 0; font-size: 12px; color: var(--el-text-color-secondary); }
.memory-field-row { min-height: 45px; box-sizing: border-box; border-top: 1px solid var(--el-border-color-lighter); }
.field-identity { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; min-width: 0; }
.field-identity code { font-size: 13px; color: var(--el-text-color-primary); overflow-wrap: anywhere; min-width: 0; }
.field-identity small, .retention-help { color: var(--el-text-color-secondary); font-size: 12px; }
.retention-help { margin: -3px 0 16px; }
.field-empty { display: grid; gap: 7px; padding: 23px 18px; border: 1px dashed var(--el-border-color); border-radius: 8px; background: var(--el-fill-color-lighter); text-align: center; }
.field-empty strong { font-size: 13px; font-weight: 500; color: var(--el-text-color-regular); }.field-empty span { font-size: 12px; line-height: 1.6; color: var(--el-text-color-secondary); }
.new-field { display: grid; grid-template-columns: minmax(0,1fr) 110px auto; gap: 10px; }.new-field .el-select { width: 100%; }
.field-help { margin: 10px 0 0; color: var(--el-text-color-secondary); font-size: 11px; }
.policy-review { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 24px 0 0; }
.policy-guide { padding: 22px; border-radius: 10px; background: var(--el-fill-color-lighter); border: 1px solid var(--el-border-color-lighter); }
.guide-eyebrow { display: block; margin-bottom: 10px; font-size: 11px; color: var(--el-text-color-secondary); }.policy-guide h3 { font-size: 14px; }.policy-guide dl { margin: 22px 0 0; display: grid; gap: 16px; }.policy-guide dl > div { display: grid; gap: 5px; }.policy-guide dt { font-size: 11px; color: var(--el-text-color-secondary); }.policy-guide dd { margin: 0; color: var(--el-text-color-primary); font-size: 12px; }.guide-divider { height: 1px; background: var(--el-border-color-lighter); margin: 22px 0; }.policy-guide h4 { font-size: 12px; font-weight: 500; margin: 20px 0 6px; color: var(--el-text-color-primary); }.policy-guide p { margin: 0; font-size: 12px; line-height: 1.9; color: var(--el-text-color-regular); }
.policy-footer { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-top: 28px; padding-top: 20px; border-top: 1px solid var(--el-border-color-lighter); }.policy-footer > span { font-size: 12px; color: var(--el-text-color-secondary); }.policy-footer .el-button { min-width: 106px; }.field-help.field-error { color: var(--el-color-danger); }
@media(max-width:1000px) { .policy-layout { grid-template-columns: 1fr; gap: 24px; }.policy-guide { display: none; } }
@media(max-width:520px) { .new-field { grid-template-columns: minmax(0,1fr) 100px; }.new-field > .el-button { grid-column: 1 / -1; }.policy-status { padding: 14px; }.policy-footer > span { max-width: 60%; line-height: 1.7; } }
</style>
