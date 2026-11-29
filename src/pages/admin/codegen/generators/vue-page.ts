import { attribute, fieldDefault, literal, type ConfigForm, type FieldConfig } from './schema'

function fieldControl(field: FieldConfig, model: string, search = false): string {
  const bind = `v-model="${model}.${field.englishName}"`
  if (field.formType === 'number') return `<el-input-number ${bind} />`
  if (field.formType === 'date' || field.formType === 'datetime') {
    const format = field.formType === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss'
    return `<el-date-picker ${bind} type="${field.formType}" value-format="${format}" />`
  }
  if (field.formType === 'switch') {
    if (!search) return `<el-switch ${bind} />`
    return `<el-select ${bind} clearable><el-option label="是" :value="true" /><el-option label="否" :value="false" /></el-select>`
  }
  if (field.formType === 'select') {
    const first = attribute(field.exampleValue || 'option1')
    return `<el-select ${bind} clearable filterable allow-create><el-option label="${first}" value="${first}" /></el-select>`
  }
  return `<el-input ${bind}${!search && field.formType === 'textarea' ? ' type="textarea"' : ''} clearable />`
}

export function generateVueCode(config: ConfigForm, fields: FieldConfig[], selected: string[]): string {
  const entity = config.fileName
  const permission = (action: string) => `hasPermission('${entity.toLowerCase()}:${action}')`
  const list = selected.includes('list')
  const create = selected.includes('create')
  const update = selected.includes('update')
  const remove = selected.includes('delete')
  const detail = selected.includes('detail')
  const editor = create || update
  const editable = fields.filter(f => f.canAddEdit)
  const searchable = fields.filter(f => f.searchable)
  const imports = [
    list && `get${entity}Page`, create && `create${entity}`, update && `update${entity}`,
    remove && `delete${entity}s`, detail && `get${entity}ById`,
  ].filter(Boolean)
  const formItems = (items: FieldConfig[], model: string) => items.map(f =>
    `        <el-form-item label="${attribute(f.chineseName)}" prop="${f.englishName}">
          ${fieldControl(f, model, model === 'search')}
        </el-form-item>`).join('\n')
  const title = literal(config.pageTitle)
  const desc = literal(config.pageDescription)
  const templates = [`<template>
  <div class="admin-page">
    <AdminPageHeader :title="title" :description="description">`]
  if (create) templates.push(`      <el-button v-if="${permission('create')}" type="primary" @click="openEditor()">新增</el-button>`)
  if (remove && list) templates.push(`      <el-button v-if="${permission('delete')}" type="danger" :disabled="!selection.length" @click="removeRows(selection)">批量删除</el-button>`)
  templates.push('    </AdminPageHeader>')
  if (list) {
    if (searchable.length) templates.push(`    <el-form ref="searchRef" :model="search" inline @submit.prevent="searchPage">
${formItems(searchable, 'search')}
      <el-form-item>
        <el-button native-type="submit">查询</el-button>
        <el-button @click="searchRef?.resetFields(); searchPage()">重置</el-button>
      </el-form-item>
    </el-form>`)
    templates.push(`    <el-table :data="rows" v-loading="loading"${remove ? ' @selection-change="onSelectionChange"' : ''}>`)
    if (remove) templates.push('      <el-table-column type="selection" width="48" />')
    for (const f of fields.filter(f => f.showInTable)) {
      templates.push(`      <el-table-column prop="${f.englishName}" label="${attribute(f.chineseName)}"${f.formType === 'switch' ? `>
        <template #default="{ row }"><el-switch :model-value="row.${f.englishName}"${update && f.canAddEdit ? ` :disabled="changingRows.has(row.id) || !${permission('update')}" @change="changeStatus(row, '${f.englishName}', $event === true)"` : ' disabled'} /></template>
      </el-table-column>` : ' />'}`)
    }
    if (update || remove || detail) {
      templates.push('      <el-table-column label="操作"><template #default="{ row }">')
      if (detail) templates.push(`        <el-button v-if="${permission('detail')}" link @click="showDetail(row.id)">详情</el-button>`)
      if (update) templates.push(`        <el-button v-if="${permission('update')}" link @click="openEditor(row)">编辑</el-button>`)
      if (remove) templates.push(`        <el-button v-if="${permission('delete')}" link type="danger" @click="removeRows([row])">删除</el-button>`)
      templates.push('      </template></el-table-column>')
    }
    templates.push(`    </el-table>
    <el-pagination v-model:current-page="page" v-model:page-size="size" :total="total"
      layout="total, sizes, prev, pager, next, jumper" @change="loadPage" />`)
  }
  if (editor) templates.push(`    <el-dialog v-model="editing" :title="editingId === null ? '新增' : '编辑'" destroy-on-close>
      <el-form ref="formRef" :model="form" :rules="rules">
${formItems(editable, 'form')}
      </el-form>
      <template #footer>
        <el-button @click="editing = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">保存</el-button>
      </template>
    </el-dialog>`)
  if (detail && list) templates.push(`    <el-dialog v-model="detailVisible" title="详情">
      <el-descriptions v-if="details">
${fields.map(f => `        <el-descriptions-item label="${attribute(f.chineseName)}">{{ details.${f.englishName} }}</el-descriptions-item>`).join('\n')}
      </el-descriptions>
    </el-dialog>`)
  templates.push('  </div>\n</template>')
  const script = [`<script setup lang="ts">
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'`]
  if (list || editor) script.push(`import { ref${list ? ', onMounted' : ''} } from 'vue'`)
  if (editor || list && searchable.length) script.push("import type { FormInstance } from 'element-plus'")
  if (remove && list) script.push("import { ElMessageBox } from 'element-plus'")
  if (editor || list) script.push(`import type { ${[entity, editor && `${entity}CreateData`, list && searchable.length && `${entity}SearchForm`].filter(Boolean).join(', ')} } from '@/types'`)
  if (create || update || remove || detail) script.push("import { hasPermission } from '@/utils/permission'")
  if (imports.length) script.push(`import { ${imports.join(', ')} } from '@/api/${entity.toLowerCase()}'`)
  script.push(`const title = ${title}\nconst description = ${desc}`)
  if (list) {
    if (searchable.length) script.push(`const search = ref<${entity}SearchForm>({})
const searchRef = ref<FormInstance>()
function searchPage() {
  page.value = 1
  void loadPage()
}`)
    script.push(`const rows = ref<${entity}[]>([])
const page = ref(1)
const size = ref(20)
const total = ref(0)
const loading = ref(false)
let loadId = 0
async function loadPage() {
  const id = ++loadId
  loading.value = true
  try {
    const result = await get${entity}Page({ ${searchable.length ? '...search.value, ' : ''}pageNum: page.value, pageSize: size.value })
    if (id !== loadId) return
    rows.value = result.records
    total.value = result.total
  } finally {
    if (id === loadId) loading.value = false
  }
}
onMounted(loadPage)`)
  }
  if (editor) {
    const entries = editable.map(f => `    ${f.englishName}: row?.${f.englishName} ?? ${fieldDefault(f)}`)
    script.push(`function writableFields(row?: ${entity}): ${entity}CreateData {
  return {
${entries.join(',\n')}
  }
}
const editing = ref(false)
const editingId = ref<string | number | null>(null)
const saving = ref(false)
const formRef = ref<FormInstance>()
const form = ref(writableFields())
const rules = {
${editable.filter(f => f.required).map(f => `  ${f.englishName}: [{ required: true, message: ${literal('请填写' + f.chineseName)}, trigger: 'change' }]`).join(',\n')}
}
function openEditor(row?: ${entity}) {
  editingId.value = row?.id ?? null
  form.value = writableFields(row)
  editing.value = true
}
async function submit() {
  if (saving.value || !formRef.value) return
  saving.value = true
  try {
    if (!(await formRef.value.validate().catch(() => false))) return
${create && update ? `    if (editingId.value === null) await create${entity}(form.value)
    else await update${entity}(editingId.value, form.value)` : create ? `    await create${entity}(form.value)` : `    if (editingId.value === null) return
    await update${entity}(editingId.value, form.value)`}
    editing.value = false${list ? '\n    await loadPage()' : ''}
  } finally {
    saving.value = false
  }
}`)
    const switches = editable.filter(f => f.formType === 'switch' && f.showInTable)
    if (list && update && switches.length) script.push(`const changingRows = ref(new Set<string | number>())
async function changeStatus(row: ${entity}, field: ${switches.map(f => literal(f.englishName)).join(' | ')}, value: boolean) {
  if (changingRows.value.has(row.id)) return
  changingRows.value.add(row.id)
  try {
    await update${entity}(row.id, { ...writableFields(row), [field]: value })
    await loadPage()
  } finally {
    changingRows.value.delete(row.id)
  }
}`)
  }
  if (list && remove) script.push(`const selection = ref<${entity}[]>([])
function onSelectionChange(value: ${entity}[]) { selection.value = value }
async function removeRows(items: ${entity}[]) {
  const ids = items.map(row => row.id)
  if (!ids.length) return
  const confirmed = await ElMessageBox.confirm('确认删除所选记录？', '删除', { type: 'warning' }).then(() => true, () => false)
  if (!confirmed) return
  await delete${entity}s(ids)
  await loadPage()
}`)
  if (list && detail) script.push(`const details = ref<${entity}>()
const detailVisible = ref(false)
let detailRequest = 0
async function showDetail(id: string | number) {
  const request = ++detailRequest
  const record = await get${entity}ById(id)
  if (request !== detailRequest) return
  details.value = record
  detailVisible.value = true
}`)
  script.push('</script>')
  return templates.join('\n') + '\n\n' + script.join('\n\n') + '\n'
}
