<template>
  <div class="frontend-codegen admin-page">
    <AdminPageHeader />
    <!-- 基础配置 -->
    <el-card class="config-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span>{{ t('frontendCodegen.basicConfig') }}</span>
        </div>
      </template>

      <el-form :model="configForm" label-width="120px">
        <el-row :gutter="20">
          <el-col :span="8">
            <el-form-item :label="t('frontendCodegen.fileName')">
              <el-input v-model="configForm.fileName" :placeholder="t('frontendCodegen.fileNamePlaceholder')" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item :label="t('frontendCodegen.pageTitle')">
              <el-input v-model="configForm.pageTitle" :placeholder="t('frontendCodegen.pageTitlePlaceholder')" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item :label="t('frontendCodegen.pageDescription')">
              <el-input v-model="configForm.pageDescription" :placeholder="t('frontendCodegen.pageDescriptionPlaceholder')" />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
    </el-card>

    <!-- 字段配置 -->
    <el-card class="config-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span>{{ t('frontendCodegen.fieldConfig') }}</span>
          <div class="header-actions">
            <el-button type="primary" size="small" @click="addField">{{ t('frontendCodegen.addField') }}</el-button>
            <el-button type="success" size="small" @click="importFromJson">{{ t('frontendCodegen.importFromJson') }}</el-button>
            <el-button type="info" size="small" @click="exportToJson">{{ t('frontendCodegen.exportToJson') }}</el-button>
          </div>
        </div>
      </template>

      <div class="fields-container">
        <el-table :data="fields" border stripe class="fields-table">
          <el-table-column :label="t('frontendCodegen.chineseName')" width="130">
            <template #default="{ row }">
              <el-input v-model="row.chineseName" :placeholder="t('frontendCodegen.chineseNamePlaceholder')" size="small" />
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.englishName')" width="130">
            <template #default="{ row }">
              <el-input v-model="row.englishName" :placeholder="t('frontendCodegen.englishNamePlaceholder')" size="small" />
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.searchable')" width="100">
            <template #default="{ row }">
              <el-select v-model="row.searchable" :placeholder="t('frontendCodegen.searchable')" size="small">
                <el-option :label="t('frontendCodegen.yes')" :value="true" />
                <el-option :label="t('frontendCodegen.no')" :value="false" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.required')" width="80">
            <template #default="{ row }">
              <el-select v-model="row.required" :placeholder="t('frontendCodegen.required')" size="small">
                <el-option :label="t('frontendCodegen.yes')" :value="true" />
                <el-option :label="t('frontendCodegen.no')" :value="false" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.canEdit')" width="80">
            <template #default="{ row }">
              <el-select v-model="row.canAddEdit" :placeholder="t('frontendCodegen.canEdit')" size="small">
                <el-option :label="t('frontendCodegen.yes')" :value="true" />
                <el-option :label="t('frontendCodegen.no')" :value="false" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.showInTable')" width="90">
            <template #default="{ row }">
              <el-select v-model="row.showInTable" :placeholder="t('frontendCodegen.showInTable')" size="small">
                <el-option :label="t('frontendCodegen.yes')" :value="true" />
                <el-option :label="t('frontendCodegen.no')" :value="false" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.formType')" width="120">
            <template #default="{ row }">
              <el-select v-model="row.formType" :placeholder="t('frontendCodegen.formTypePlaceholder')" size="small">
                <el-option :label="t('frontendCodegen.input')" value="input" />
                <el-option :label="t('frontendCodegen.number')" value="number" />
                <el-option :label="t('frontendCodegen.textarea')" value="textarea" />
                <el-option :label="t('frontendCodegen.select')" value="select" />
                <el-option :label="t('frontendCodegen.switch')" value="switch" />
                <el-option :label="t('frontendCodegen.date')" value="date" />
                <el-option :label="t('frontendCodegen.datetime')" value="datetime" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.exampleValue')" width="120">
            <template #default="{ row }">
              <el-input v-model="row.exampleValue" :placeholder="t('frontendCodegen.exampleValuePlaceholder')" size="small" />
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.sort')" width="150">
            <template #default="{ row }">
              <el-input-number v-model="row.sortValue" :min="0" :placeholder="t('frontendCodegen.sortPlaceholder')" size="small" />
            </template>
          </el-table-column>
          <el-table-column :label="t('frontendCodegen.operation')" width="80" fixed="right">
            <template #default="{ $index }">
              <el-button type="danger" size="small" @click="removeField($index)">{{ t('frontendCodegen.delete') }}</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </el-card>

    <!-- API配置 -->
    <el-card class="config-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span>{{ t('frontendCodegen.apiConfig') }}</span>
        </div>
      </template>

      <el-form label-width="120px">
        <el-form-item :label="t('frontendCodegen.selectApi')">
          <el-checkbox-group v-model="selectedApis">
            <el-checkbox label="list">{{ t('frontendCodegen.list') }}</el-checkbox>
            <el-checkbox label="create">{{ t('frontendCodegen.create') }}</el-checkbox>
            <el-checkbox label="update">{{ t('frontendCodegen.update') }}</el-checkbox>
            <el-checkbox label="delete">{{ t('frontendCodegen.delete') }}</el-checkbox>
            <el-checkbox label="detail">{{ t('frontendCodegen.detail') }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item :label="t('frontendCodegen.apiPrefix')">
          <el-input :model-value="apiPrefix" :placeholder="t('frontendCodegen.apiPrefixPlaceholder')" readonly />
        </el-form-item>
      </el-form>
    </el-card>

    <!-- 操作按钮 -->
    <div class="action-buttons">
      <el-button v-if="hasPermission('codegen:frontend:generate')" type="primary" size="large" @click="generateCode">{{ t('frontendCodegen.generateCode') }}</el-button>
      <el-button size="large" @click="resetConfig">{{ t('frontendCodegen.resetConfig') }}</el-button>
    </div>

    <!-- 代码显示区域 -->
    <el-card v-if="generatedCode.vue" class="code-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span>{{ t('frontendCodegen.generatedCode') }}</span>
        </div>
      </template>

      <div class="code-tabs">
        <el-button
          v-for="codeType in codeTypes"
          :key="codeType.key"
          :type="activeCodeType === codeType.key ? 'primary' : 'default'"
          @click="activeCodeType = codeType.key"
        >
          {{ codeType.label }}
        </el-button>
      </div>

      <div class="code-display">
        <div class="code-header">
          <span>{{ getCurrentCodeLabel() }}</span>
          <el-button type="primary" size="small" @click="copyCode">{{ t('frontendCodegen.copyCode') }}</el-button>
        </div>
        <pre class="code-content">{{ getCurrentCode() }}</pre>
      </div>
    </el-card>

    <!-- JSON导入对话框 -->
    <el-dialog v-model="jsonDialogVisible" :title="t('frontendCodegen.importJsonDialog')" width="600px">
      <el-input
        v-model="jsonInput"
        type="textarea"
        :rows="10"
        :placeholder="t('frontendCodegen.importJsonPlaceholder')"
      />
      <template #footer>
        <el-button @click="jsonDialogVisible = false">{{ t('frontendCodegen.cancel') }}</el-button>
        <el-button type="primary" @click="handleJsonImport">{{ t('frontendCodegen.import') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { hasPermission } from '@/utils/permission'
import { generateVueCode } from './generators/vue-page'
import { generateMockDataCode, generateMockServiceCode } from './generators/mock'
import { generateApiCode } from './generators/api'
import { generateTypesCode } from './generators/types'
import { validFields, type ConfigForm, type FieldConfig, type GeneratedCode } from './generators/schema'
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { ref, reactive, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

// 响应式数据
const configForm = reactive<ConfigForm>({
  fileName: '',
  pageTitle: '',
  pageDescription: ''
})

const fields = ref<FieldConfig[]>([])
const selectedApis = ref<string[]>(['list'])
const generatedCode = reactive<GeneratedCode>({
  vue: '',
  mockData: '',
  mockService: '',
  api: '',
  types: ''
})

const activeCodeType = ref('types')
const jsonDialogVisible = ref(false)
const jsonInput = ref('')

// 计算属性
const apiPrefix = computed(() => {
  return configForm.fileName ? `/api/v1/${configForm.fileName.toLowerCase()}` : ''
})

const codeTypes = computed(() => [
  { key: 'types', label: t('frontendCodegen.typeDefinition') },
  { key: 'mockData', label: t('frontendCodegen.mockData') },
  { key: 'mockService', label: t('frontendCodegen.mockService') },
  { key: 'api', label: t('frontendCodegen.apiInterface') },
  { key: 'vue', label: t('frontendCodegen.vueComponent') }
])

// 方法
const addField = () => {
  fields.value.push({
    chineseName: '',
    englishName: '',
    searchable: false,
    required: false,
    sortValue: 0,
    canAddEdit: true,
    showInTable: true,
    formType: 'input',
    exampleValue: ''
  })
}

const removeField = (index: number) => {
  fields.value.splice(index, 1)
}

const importFromJson = () => {
  jsonDialogVisible.value = true
}

const exportToJson = async () => {
  const jsonStr = JSON.stringify(fields.value, null, 2)
  try {
    await navigator.clipboard.writeText(jsonStr)
    ElMessage.success(t('frontendCodegen.jsonCopied'))
  } catch {
    ElMessage.error(t('home.copyFailed'))
  }
}

const handleJsonImport = () => {
  try {
    const importedFields = JSON.parse(jsonInput.value)
    if (validFields(importedFields)) {
      fields.value = importedFields
      ElMessage.success(t('frontendCodegen.importSuccess'))
      jsonDialogVisible.value = false
      jsonInput.value = ''
    } else {
      ElMessage.error(t('frontendCodegen.jsonFormatError'))
    }
  } catch {
    ElMessage.error(t('frontendCodegen.jsonParseError'))
  }
}

const generateCode = () => {
  if (!configForm.fileName) {
    ElMessage.error(t('frontendCodegen.fileNameRequired'))
    return
  }
  if (fields.value.length === 0) {
    ElMessage.error(t('frontendCodegen.fieldRequired'))
    return
  }

  if (!/^[a-zA-Z][A-Za-z0-9]*$/.test(configForm.fileName) || !validFields(fields.value)) {
    ElMessage.error(t('frontendCodegen.invalidFields'))
    return
  }
  if (!selectedApis.value.length || (!selectedApis.value.includes('list') && selectedApis.value.some(api => ['update', 'delete', 'detail'].includes(api)))) {
    ElMessage.warning(t('frontendCodegen.invalidOperations'))
    return
  }
  const config = { ...configForm, fileName: configForm.fileName[0].toUpperCase() + configForm.fileName.slice(1) }
  const ordered = [...fields.value].sort((a, b) => a.sortValue - b.sortValue)
  generatedCode.vue = generateVueCode(config, ordered, selectedApis.value)
  generatedCode.mockData = generateMockDataCode(config, ordered)
  generatedCode.mockService = generateMockServiceCode(config, ordered)
  generatedCode.api = generateApiCode(config, ordered, selectedApis.value)
  generatedCode.types = generateTypesCode(config, ordered)

  ElMessage.success(t('frontendCodegen.generateSuccess'))
}

const resetConfig = () => {
  Object.assign(configForm, {
    fileName: '',
    pageTitle: '',
    pageDescription: ''
  })
  fields.value = []
  selectedApis.value = ['list']
  Object.assign(generatedCode, {
    vue: '',
    mockData: '',
    mockService: '',
    api: '',
    types: ''
  })
}

const getCurrentCodeLabel = () => {
  const codeType = codeTypes.value.find(type => type.key === activeCodeType.value)
  return codeType ? codeType.label : ''
}

const getCurrentCode = () => {
  return generatedCode[activeCodeType.value as keyof GeneratedCode] || ''
}

const copyCode = async () => {
  const code = getCurrentCode()
  if (code) {
    try {
      await navigator.clipboard.writeText(code)
    } catch {
      ElMessage.error(t('home.copyFailed'))
      return
    }

    // 根据不同类型显示不同提示
    if (activeCodeType.value === 'api') {
      ElMessage({
        message: t('frontendCodegen.apiCopyTip'),
        type: 'success',
        duration: 3000
      })
    } else if (activeCodeType.value === 'mockService') {
      ElMessage({
        message: t('frontendCodegen.mockServiceCopyTip'),
        type: 'success',
        duration: 3000
      })
    } else if (activeCodeType.value === 'mockData') {
      ElMessage({
        message: t('frontendCodegen.mockDataCopyTip'),
        type: 'success',
        duration: 3000
      })
    }else if (activeCodeType.value === 'types') {
      ElMessage({
        message: t('frontendCodegen.typesCopyTip'),
        type: 'success',
        duration: 3000
      })
    } else {
      ElMessage.success(t('frontendCodegen.codeCopied'))
    }
  } else {
    ElMessage.error(t('frontendCodegen.noCodeToCopy'))
  }
}



</script>


<style scoped lang="scss">
.frontend-codegen {
  padding: 20px;
}

.config-card {
  margin-bottom: 20px;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;

  .header-actions {
    display: flex;
    gap: 8px;
  }
}

.fields-container {
  .field-item {
    margin-bottom: 12px;
    padding: 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    background: var(--el-bg-color-page);
  }
}

.action-buttons {
  text-align: center;
  margin: 30px 0;
}

.code-card {
  margin-top: 20px;
}

.code-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.code-display {
  .code-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
    padding: 8px 12px;
    background: var(--el-bg-color-page);
    border-radius: 4px;

    span {
      font-weight: 500;
      color: var(--el-text-color-primary);
    }
  }

  .code-content {
    background: var(--bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    padding: 16px;
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-regular);
    white-space: pre-wrap;
    word-wrap: break-word;
    max-height: 600px;
    overflow-y: auto;
  }
}

@media (max-width: 768px) {
  .frontend-codegen {
    padding: 10px;
  }

  .code-tabs {
    flex-wrap: wrap;
  }

  .fields-container .field-item {
    .el-row .el-col {
      margin-bottom: 8px;
    }
  }
}
</style>
