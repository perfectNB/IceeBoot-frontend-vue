<template>
  <div class="backend-codegen admin-page">
    <AdminPageHeader :title="t('backendCodegen.pageTitle')" :description="t('backendCodegen.pageDescription')" />

    <!-- 基础配置 -->
    <div class="config-section">
      <el-card>
        <template #header>
          <span>{{ t('backendCodegen.basicConfig') }}</span>
        </template>

        <el-form :model="config" label-width="120px">
          <el-row :gutter="20">
            <el-col :span="12">
              <el-form-item :label="t('backendCodegen.moduleName')">
                <el-input v-model="config.moduleName" :placeholder="t('backendCodegen.moduleNamePlaceholder')" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item :label="t('backendCodegen.packageName')">
                <el-input v-model="config.packageName" placeholder="com.example.demo" />
              </el-form-item>
            </el-col>
          </el-row>

          <el-row :gutter="20">
            <el-col :span="12">
              <el-form-item :label="t('backendCodegen.author')">
                <el-input v-model="config.author" :placeholder="t('backendCodegen.authorPlaceholder')" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item :label="t('backendCodegen.tableName')">
                <el-input v-model="config.tableName" :placeholder="t('backendCodegen.tableNamePlaceholder')" />
              </el-form-item>
            </el-col>
          </el-row>

          <el-form-item :label="t('backendCodegen.frameworkSelect')">
            <el-radio-group v-model="config.framework">
              <el-radio label="spring-boot">Spring Boot</el-radio>
              <el-radio label="mybatis-plus">MyBatis Plus</el-radio>
              <el-radio label="jpa">Spring Data JPA</el-radio>
            </el-radio-group>
          </el-form-item>
        </el-form>
      </el-card>
    </div>

    <!-- 字段配置 -->
    <div class="field-section">
      <el-card>
        <template #header>
          <div class="card-header">
            <span>{{ t('backendCodegen.fieldConfig') }}</span>
            <el-button type="primary" @click="handleAddField">
              <el-icon><Plus /></el-icon>
              {{ t('backendCodegen.addField') }}
            </el-button>
          </div>
        </template>

        <el-table :data="fieldList" border>
          <el-table-column prop="fieldName" :label="t('backendCodegen.fieldName')" width="150">
            <template #default="{ row }">
              <el-input v-model="row.fieldName" :placeholder="t('backendCodegen.fieldNamePlaceholder')" size="small" />
            </template>
          </el-table-column>
          <el-table-column prop="fieldType" :label="t('backendCodegen.fieldType')" width="120">
            <template #default="{ row }">
              <el-select v-model="row.fieldType" :placeholder="t('backendCodegen.typePlaceholder')" size="small">
                <el-option label="String" value="String" />
                <el-option label="Integer" value="Integer" />
                <el-option label="Long" value="Long" />
                <el-option label="Double" value="Double" />
                <el-option label="Boolean" value="Boolean" />
                <el-option label="Date" value="Date" />
                <el-option label="BigDecimal" value="BigDecimal" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column prop="comment" :label="t('backendCodegen.comment')" width="150">
            <template #default="{ row }">
              <el-input v-model="row.comment" :placeholder="t('backendCodegen.commentPlaceholder')" size="small" />
            </template>
          </el-table-column>
          <el-table-column prop="nullable" :label="t('backendCodegen.nullable')" width="80">
            <template #default="{ row }">
              <el-checkbox v-model="row.nullable" />
            </template>
          </el-table-column>
          <el-table-column prop="primaryKey" :label="t('backendCodegen.primaryKey')" width="80">
            <template #default="{ row }">
              <el-checkbox v-model="row.primaryKey" />
            </template>
          </el-table-column>
          <el-table-column :label="t('backendCodegen.operation')" width="100">
            <template #default="{ $index }">
              <el-button type="danger" size="small" @click="handleDeleteField($index)">
                {{ t('backendCodegen.delete') }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-card>
    </div>

    <!-- 生成选项 -->
    <div class="generate-options">
      <el-card>
        <template #header>
          <span>{{ t('backendCodegen.generateOptions') }}</span>
        </template>

        <el-checkbox-group v-model="generateOptions">
          <el-checkbox label="entity">{{ t('backendCodegen.entity') }}</el-checkbox>
          <el-checkbox label="mapper">{{ t('backendCodegen.mapper') }}</el-checkbox>
          <el-checkbox label="service">{{ t('backendCodegen.service') }}</el-checkbox>
          <el-checkbox label="controller">{{ t('backendCodegen.controller') }}</el-checkbox>
          <el-checkbox label="dto">{{ t('backendCodegen.dto') }}</el-checkbox>
          <el-checkbox label="vo">{{ t('backendCodegen.vo') }}</el-checkbox>
        </el-checkbox-group>
      </el-card>
    </div>

    <!-- 操作按钮 -->
    <div class="action-section">
      <el-button type="primary" size="large" v-if="hasPermission('codegen:backend:generate')" @click="handleGenerate">
        <el-icon><Setting /></el-icon>
        {{ t('backendCodegen.generateCode') }}
      </el-button>
      <el-button v-if="hasPermission('codegen:backend:view')" size="large" @click="handlePreview">
        <el-icon><View /></el-icon>
        {{ t('backendCodegen.previewCode') }}
      </el-button>
    </div>

    <!-- 代码预览对话框 -->
    <el-dialog v-model="previewVisible" :title="t('backendCodegen.codePreview')" width="80%" top="5vh">
      <el-tabs v-model="activeTab">
        <el-tab-pane v-for="output in generateOptions" :key="output" :name="output"
          :label="t('backendCodegen.' + output)">
          <pre><code>{{ previewCode[output] }}</code></pre>
        </el-tab-pane>
      </el-tabs>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { hasPermission } from '@/utils/permission'
import { generateJava, validJavaConfig, type JavaConfig, type JavaField, type JavaOutput } from './generators/java'
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { ref, reactive } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Setting, View } from '@element-plus/icons-vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

// 响应式数据
const config = reactive<JavaConfig>({
  moduleName: '',
  packageName: 'com.example.demo',
  author: '',
  tableName: '',
  framework: 'spring-boot'
})

const fieldList = ref<JavaField[]>([])
const generateOptions = ref<JavaOutput[]>(['entity', 'mapper', 'service', 'controller'])
const previewVisible = ref(false)
const activeTab = ref('entity')

const previewCode = ref<Partial<Record<JavaOutput, string>>>({})

// 添加字段
const handleAddField = () => {
  fieldList.value.push({
    fieldName: '',
    fieldType: 'String',
    comment: '',
    nullable: true,
    primaryKey: false
  })
}

// 删除字段
const handleDeleteField = (index: number) => {
  fieldList.value.splice(index, 1)
}

function handlePreview() {
  if (!validJavaConfig(config, fieldList.value) || !generateOptions.value.length) {
    ElMessage.warning(t('backendCodegen.completeConfigWarning'))
    return false
  }
  previewCode.value = generateJava(config, fieldList.value)
  activeTab.value = generateOptions.value[0]
  previewVisible.value = true
  return true
}

function handleGenerate() {
  if (handlePreview()) ElMessage.success(t('backendCodegen.generateSuccess'))
}
</script>

<style scoped lang="scss">
.backend-codegen {
  padding: 20px;

  .page-header {
    margin-bottom: 20px;

    .page-title {
      font-size: 24px;
      font-weight: 600;
      margin: 0 0 8px 0;
      color: var(--el-text-color-primary);
    }

    .page-description {
      margin: 0;
      color: var(--el-text-color-regular);
    }
  }

  .config-section,
  .field-section,
  .generate-options {
    margin-bottom: 20px;

    .card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
  }

  .action-section {
    text-align: center;
    margin-top: 30px;

    .el-button {
      margin: 0 10px;
    }
  }

  pre {
    background: var(--bg-color-overlay);
    padding: 15px;
    border-radius: 4px;
    overflow-x: auto;
    max-height: 500px;

    code {
      font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
      font-size: 12px;
      line-height: 1.5;
    }
  }
}

// 暗色模式样式
.dark {
  .backend-codegen {
    .el-card {
      background: var(--el-bg-color-page);
      border-color: var(--el-border-color);
    }

    .el-table {
      background: var(--el-bg-color-page);

      .el-table__header {
        background: var(--el-bg-color);
      }
    }

    pre {
      background: #2d2d2d;
      color: #f8f8f2;
    }
  }
}
</style>
