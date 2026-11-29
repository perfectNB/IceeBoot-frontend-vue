<template>
  <el-dialog
    :model-value="true"
    :title="branch ? '编辑条件分支' : '添加条件分支'"
    width="min(560px, 94vw)"
    :close-on-click-modal="false"
    @close="emit('close')"
  >
    <div class="branch-editor">
      <h3>{{ $t('workbench.approval.whenAllConditionsBelowAreMet') }}</h3>
      <div v-for="(c, i) in conditions" :key="i" class="condition">
        <el-select v-model="c.field" :aria-label="$t('workbench.conditionField')" :placeholder="$t('workbench.approval.chooseField')" @change="c.operator = 'eq'">
          <el-option v-for="f in fields" :key="f.key" :label="f.label || f.key" :value="f.key" />
        </el-select>
        <el-select
          v-if="fields.find((f) => f.key === c.field)?.type === 'number'"
          v-model="c.operator"
          :aria-label="$t('workbench.approval.comparison')"
        >
          <el-option v-for="(label, op) in comparisons" :key="op" :value="op" :label="label" />
        </el-select>
        <span v-else>{{ $t('workbench.approval.equals') }}</span>
        <el-input v-model="c.value" :aria-label="$t('workbench.approval.comparisonValue')" :placeholder="$t('workbench.approval.enterAValue')" maxlength="2000" />
        <el-button
          text
          :icon="Close"
          :aria-label="$t('workbench.approval.removeCondition')"
          :disabled="conditions.length === 1"
          @click="conditions.splice(i, 1)"
        />
      </div>
      <div class="inline-actions">
        <el-button
          link
          type="primary"
          :disabled="!fields.length"
          @click="conditions.push({ field: unused?.key || fields[0].key, value: '', operator: 'eq' })"
        >
          {{ $t('workbench.approval.addCondition') }}
        </el-button>
        <el-button link @click="addingField = true">{{ $t('workbench.approval.createDecisionField') }}</el-button>
      </div>
      <div v-if="addingField" class="new-field">
        <label>
          {{ $t('workbench.approval.displayName') }}
          <el-input v-model="fieldLabel" :placeholder="$t('workbench.approval.forExampleStatus')" maxlength="120" />
        </label>
        <label>
          {{ $t('workbench.approval.fieldName') }}
          <el-input v-model="fieldKey" :placeholder="$t('workbench.approval.forExampleState')" maxlength="64" />
        </label>
        <label>
          {{ $t('workbench.memoryPolicy.fieldType') }}
          <el-select v-model="fieldType">
            <el-option :label="$t('workbench.text')" value="text" />
            <el-option :label="$t('workbench.number')" value="number" />
          </el-select>
        </label>
        <el-button @click="addField">{{ $t('workbench.approval.useThisField') }}</el-button>
      </div>
      <h3>{{ $t('workbench.approval.whoShouldApprove') }}</h3>
      <el-radio-group v-model="destination">
        <el-radio-button value="existing">{{ $t('workbench.approval.existingNode') }}</el-radio-button>
        <el-radio-button value="new">{{ $t('workbench.approval.newNode') }}</el-radio-button>
      </el-radio-group>
      <el-select
        v-if="destination === 'existing'"
        v-model="target"
        :aria-label="$t('workbench.approval.destinationNode')"
        :placeholder="$t('workbench.approval.selectDestination')"
      >
        <el-option v-for="n in targets" :key="n.id" :label="n.name" :value="n.id" />
      </el-select>
      <div v-else class="node-fields">
        <label>
          {{ $t('workbench.approval.nodeName') }}
          <el-input v-model="nodeName" maxlength="120" :placeholder="$t('workbench.approval.forExampleFinanceReview')" />
        </label>
        <label>
          {{ $t('workbench.approval.assignedRoles') }}
          <el-select v-model="nodeRole" filterable :placeholder="$t('workbench.approval.selectRole')">
            <el-option v-for="r in roles" :key="r.code" :label="r.name" :value="r.code" />
          </el-select>
        </label>
      </div>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
    </div>
    <template #footer>
      <el-button @click="emit('close')">{{ $t('common.cancel') }}</el-button>
      <el-button type="primary" @click="confirm">{{ $t('workbench.approval.saveBranch') }}</el-button>
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { Close } from '@element-plus/icons-vue'
import { isApprovalNumber, newExit } from '@/utils/approval'
import type { ApprovalField, ApprovalNode, ApprovalRole, Exit } from '@/types/approval'
const props = defineProps<{
  branch?: Exit['branches'][number]
  allFields: ApprovalField[]
  roles: ApprovalRole[]
  targets: { id: string; name: string }[]
}>()
const emit = defineEmits<{
  close: []
  save: [branch: Exit['branches'][number], fields: ApprovalField[], node?: ApprovalNode]
}>()
const pendingFields = ref<ApprovalField[]>([])
const fields = computed(() => [
  ...props.allFields.filter((f) => f.kind === 'routing' || f.type === 'number'),
  ...pendingFields.value
])
const comparisons = { eq: '等于', gt: '大于', ge: '大于等于', lt: '小于', le: '小于等于' }
const conditions = ref<Exit['branches'][number]['conditions']>(
  props.branch?.conditions.length
    ? props.branch.conditions.map((c) => ({ ...c, operator: c.operator || 'eq' }))
    : [{ field: fields.value[0]?.key || '', value: '', operator: 'eq' }]
)
const unused = computed(() => fields.value.find((f) => !conditions.value.some((c) => c.field === f.key)))
const target = ref(props.branch?.target || '')
const destination = ref(props.branch?.target || props.targets.length ? 'existing' : 'new')
const nodeName = ref(''),
  nodeRole = ref(''),
  error = ref('')
const addingField = ref(!fields.value.length),
  fieldLabel = ref(''),
  fieldKey = ref(''),
  fieldType = ref<ApprovalField['type']>('text')
function addField() {
  const key = fieldKey.value.trim(),
    label = fieldLabel.value.trim()
  if (!label || !/^[\p{L}_][\p{L}\p{N}_]{0,63}$/u.test(key)) {
    error.value = '请输入显示名称和有效的字段名'
    return
  }
  if ([...props.allFields, ...pendingFields.value].some((f) => f.key === key)) {
    error.value = '字段名已被使用'
    return
  }
  pendingFields.value.push({ key, label, kind: 'routing', type: fieldType.value, required: true })
  const empty = conditions.value.find((c) => !c.field)
  if (empty) empty.field = key
  else conditions.value.push({ field: key, value: '', operator: 'eq' })
  fieldKey.value = ''
  fieldLabel.value = ''
  addingField.value = false
  error.value = ''
}
function confirm() {
  error.value = ''
  if (addingField.value && (fieldLabel.value || fieldKey.value)) {
    error.value = '请先点「使用此字段」'
    return
  }
  const used = new Set<string>()
  for (const c of conditions.value) {
    const f = fields.value.find((f) => f.key === c.field)
    if (!f || !c.value.trim() || used.has(c.field + ':' + (c.operator || 'eq'))) {
      error.value = '请填写比较值，同一字段和比较方式不能重复'
      return
    }
    if (f.type === 'number' && !isApprovalNumber(c.value)) {
      error.value = f.label + ' 的比较值需要填写数字'
      return
    }
    used.add(c.field + ':' + (c.operator || 'eq'))
  }
  let next: ApprovalNode | undefined
  if (destination.value === 'new') {
    if (!nodeName.value.trim() || !nodeRole.value) {
      error.value = '请填写新节点名称并选择办理角色'
      return
    }
    next = {
      id: 'node_' + crypto.randomUUID().slice(0, 8),
      name: nodeName.value.trim(),
      role: nodeRole.value,
      exit: newExit()
    }
  } else if (!props.targets.some((n) => n.id === target.value)) {
    error.value = '请选择目标节点'
    return
  }
  emit(
    'save',
    { conditions: conditions.value.map((c) => ({ ...c })), target: next?.id || target.value },
    pendingFields.value,
    next
  )
}
</script>
<style scoped>
.branch-editor,
.branch-editor label {
  display: grid;
  gap: 10px;
}
.branch-editor h3 {
  margin: 6px 0;
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.branch-editor h3:not(:first-child) {
  padding-top: 14px;
  border-top: 1px solid var(--el-border-color-lighter);
}
.condition {
  display: grid;
  grid-template-columns: minmax(65px, 1fr) minmax(74px, 0.8fr) minmax(60px, 1fr) 24px;
  gap: 8px;
  align-items: center;
}
.condition span,
.node-fields label,
.new-field label {
  font-size: 13px;
  color: var(--el-text-color-regular);
}
.inline-actions {
  display: flex;
  gap: 12px;
}
.new-field,
.node-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.new-field {
  background: var(--el-fill-color-light);
  padding: 12px;
  border-radius: 10px;
  align-items: end;
}
.error {
  margin: 0;
  color: var(--el-color-danger);
}
@media (max-width: 480px) {
  .node-fields {
    grid-template-columns: 1fr;
  }
  .condition {
    gap: 4px;
  }
}
</style>
