<template>
  <div class="role-management admin-page">
    <AdminPageHeader :title="t('roleManagement.pageTitle')" :description="t('roleManagement.pageDescription')">
      <el-button
        type="primary"
        @click="handleCreate"
        v-if="hasPermission('system:role:create')"
      >
        <el-icon><Plus /></el-icon>
        {{ t('roleManagement.createRole') }}
      </el-button>
      <el-button
        type="danger"
        @click="handleBatchDelete"
        :disabled="selectedRoles.length === 0"
        v-if="hasPermission('system:role:delete')"
      >
        <el-icon><Delete /></el-icon>
        {{ t('roleManagement.batchDelete') }}
      </el-button>
    </AdminPageHeader>

    <!-- 搜索区域 -->
    <div class="search-section">
      <el-form :model="searchForm" inline>
        <el-form-item :label="t('roleManagement.roleName')">
          <el-input
            v-model="searchForm.name"
            :placeholder="t('roleManagement.placeholderRoleName')"
            clearable
            style="width: 200px"
          />
        </el-form-item>
        <el-form-item :label="t('roleManagement.status')">
          <el-select
            v-model="searchForm.status"
            :placeholder="t('roleManagement.placeholderStatus')"
            clearable
            style="width: 150px"
          >
            <el-option :label="t('roleManagement.active')" value="active" />
            <el-option :label="t('roleManagement.inactive')" value="inactive" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleSearch" :loading="loading">
            <el-icon><Search /></el-icon>
            {{ t('roleManagement.search') }}
          </el-button>
          <el-button @click="handleReset">
            <el-icon><Refresh /></el-icon>
            {{ t('roleManagement.reset') }}
          </el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 数据表格 -->
    <div class="table-section">
      <el-table
        v-loading="loading"
        :data="roles"
        stripe
        border
        style="width: 100%"
        @selection-change="handleSelectionChange"
      >
        <el-table-column type="selection" width="55" :selectable="(row: Role) => row.code !== 'superAdmin'" />
        <el-table-column prop="id" label="ID" width="80" />
        <el-table-column prop="name" :label="t('roleManagement.roleName')" min-width="120">
          <template #default="{ row }">
            <el-tag :type="getRoleTagType(row.code)" effect="light">
              {{ row.name }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="code" :label="t('roleManagement.roleCode')" min-width="120" />
        <el-table-column prop="description" :label="t('roleManagement.description')" min-width="200" show-overflow-tooltip />
        <el-table-column prop="status" :label="t('roleManagement.status')" width="100">
          <template #default="{ row }">
            <el-switch
              v-model="row.status"
              :disabled="!hasPermission('system:role:status:api') || changingStatus.has(row.id)"
              :active-value="'active'"
              :inactive-value="'inactive'"
              @change="handleStatusChange(row)"
            />
          </template>
        </el-table-column>
        <el-table-column prop="createTime" :label="t('roleManagement.createTime')" width="180">
          <template #default="{ row }">
            {{ formatDate(row.createTime) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('roleManagement.operation')" width="350" fixed="right">
          <template #default="{ row }">
            <el-button
              type="primary"
              size="small"
              :icon="Key"
              @click="grants?.handlePermissions(row)"
              v-if="hasPermission('system:role:permission:view')"
            >
              {{ t('roleManagement.permissions') }}
            </el-button>
            <el-button
              type="info"
              size="small"
              :icon="Menu"
              @click="grants?.handleMenus(row)"
              v-if="hasPermission('system:role:menu:view')"
            >
              {{ t('roleManagement.menus') }}
            </el-button>
            <el-button
              type="warning"
              size="small"
              :icon="Edit"
              @click="handleEdit(row)"
              v-if="hasPermission('system:role:edit')"
            >
              {{ t('roleManagement.edit') }}
            </el-button>
            <el-button
              type="danger"
              size="small"
              :icon="Delete"
              @click="handleDelete(row)"
              :disabled="row.code === 'superAdmin'"
              v-if="hasPermission('system:role:delete')"
            >
              {{ t('roleManagement.delete') }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-section">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 新增/编辑角色对话框 -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="600px"
      :close-on-click-modal="false"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="80px"
      >
        <el-form-item :label="t('roleManagement.roleName')" prop="name">
          <el-input
            v-model="formData.name"
            :placeholder="t('roleManagement.placeholderRoleName')"
            :disabled="isEdit && formData.code === 'superAdmin'"
          />
        </el-form-item>
        <el-form-item :label="t('roleManagement.roleCode')" prop="code">
          <el-input
            v-model="formData.code"
            :placeholder="t('roleManagement.placeholderRoleCode')"
            :disabled="isEdit"
          />
        </el-form-item>
        <el-form-item :label="t('roleManagement.description')" prop="description">
          <el-input
            v-model="formData.description"
            type="textarea"
            :rows="3"
            :placeholder="t('roleManagement.placeholderDescription')"
          />
        </el-form-item>
        <el-form-item :label="t('roleManagement.status')" prop="status">
          <el-radio-group v-model="formData.status">
            <el-radio label="active">{{ t('roleManagement.active') }}</el-radio>
            <el-radio label="inactive">{{ t('roleManagement.inactive') }}</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="dialogVisible = false">{{ t('roleManagement.cancel') }}</el-button>
          <el-button type="primary" @click="handleSubmit" :loading="submitting">
            {{ t('roleManagement.confirm') }}
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 权限配置对话框 -->
    <RoleGrantDialogs ref="grants" />
  </div>
</template>

<script setup lang="ts">
import { useLatestLoad } from '@/composables/useLatestLoad'
import RoleGrantDialogs from './components/RoleGrantDialogs.vue'
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { ref, computed, onMounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import {
  Plus,
  Refresh,
  Search,
  Edit,
  Delete,
  Key,
  Menu
} from '@element-plus/icons-vue'
import { getRolePage, createRole, updateRole, deleteRole, deleteRoles, updateRoleStatus } from '@/api/role'
import { hasPermission } from '@/utils/permission'
import type { Role } from '@/types'

const { t } = useI18n()

// 响应式数据
const grants = ref<InstanceType<typeof RoleGrantDialogs>>()
const roles = ref<Role[]>([])
const selectedRoles = ref<Role[]>([])

// 搜索表单
const searchForm = ref({
  name: '',
  status: ''
})

// 分页
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)
const pages = ref(0)

// 对话框
const dialogVisible = ref(false)
const isEdit = ref(false)
const submitting = ref(false)
const formRef = ref<FormInstance>()

// 表单数据
const formData = ref<Partial<Role>>({
  name: '',
  code: '',
  description: '',
  status: 'active'
})

// 计算属性
const dialogTitle = computed(() => isEdit.value ? t('roleManagement.editRoleTitle') : t('roleManagement.createRoleTitle'))

// 注意：搜索和过滤现在由后端处理，通过loadRoles中的keyword参数实现

// 表单验证规则
const formRules: FormRules = {
  name: [
    { required: true, message: t('roleManagement.validationRoleName'), trigger: 'blur' },
    { min: 2, max: 20, message: t('roleManagement.validationRoleNameLength'), trigger: 'blur' }
  ],
  code: [
    { required: true, message: t('roleManagement.validationRoleCode'), trigger: 'blur' },
    { min: 2, max: 50, message: t('roleManagement.validationRoleCodeLength'), trigger: 'blur' },
    { pattern: /^[a-zA-Z][a-zA-Z0-9_]*$/, message: t('roleManagement.validationRoleCodeFormat'), trigger: 'blur' }
  ],
  description: [
    { max: 200, message: t('roleManagement.validationDescriptionLength'), trigger: 'blur' }
  ]
}

// 方法
const { loading, load: loadRoles } = useLatestLoad(
  () => {
    return getRolePage({
      pageNum: currentPage.value,
      pageSize: pageSize.value,
      name: searchForm.value.name,
      status: searchForm.value.status
    })
  },
  result => {
    roles.value = result.records
    total.value = result.total
    pages.value = result.pages
    currentPage.value = result.current
    pageSize.value = result.size
  },
  () => ElMessage.error(t('roleManagement.loadRolesFailed')),
)

const handleSearch = () => {
  currentPage.value = 1
  loadRoles()
}

const handleReset = () => {
  searchForm.value.name = ''
  searchForm.value.status = ''
  currentPage.value = 1
  loadRoles()
}

const handleSelectionChange = (selection: Role[]) => {
  selectedRoles.value = selection
}

const handleCreate = () => {
  isEdit.value = false
  formData.value = {
    name: '',
    code: '',
    description: '',
    status: 'active'
  }
  dialogVisible.value = true
  nextTick(() => {
    formRef.value?.clearValidate()
  })
}

const handleEdit = (role: Role) => {
  isEdit.value = true
  formData.value = { ...role }
  dialogVisible.value = true
  nextTick(() => {
    formRef.value?.clearValidate()
  })
}

const handleSubmit = async () => {
  if (!formRef.value) return

  try {
    await formRef.value.validate()
    submitting.value = true

    if (isEdit.value) {
      await updateRole(formData.value.id!, formData.value)
      ElMessage.success(t('roleManagement.updateSuccess'))
    } else {
      await createRole(formData.value)
      ElMessage.success(t('roleManagement.createSuccess'))
    }

    dialogVisible.value = false
    await loadRoles()
  } catch (error) {
    console.error('保存角色失败:', error)
    ElMessage.error(t('roleManagement.saveFailed'))
  } finally {
    submitting.value = false
  }
}

const handleDelete = (role: Role) => {
  ElMessageBox.confirm(
    t('roleManagement.deleteConfirm', { name: role.name }),
    t('roleManagement.deleteTitle'),
    {
      confirmButtonText: t('roleManagement.confirm'),
      cancelButtonText: t('roleManagement.cancel'),
      type: 'warning'
    }
  ).then(async () => {
    try {
      await deleteRole(role.id)
      ElMessage.success(t('roleManagement.deleteSuccess'))
      await loadRoles()
    } catch (error) {
      console.error('删除角色失败:', error)
      ElMessage.error(t('roleManagement.deleteFailed'))
    }
  }, () => undefined)
}

// 批量删除角色
const handleBatchDelete = async () => {
  const roleIds = selectedRoles.value.map(role => role.id)
  try {
    await ElMessageBox.confirm(
      t('roleManagement.batchDeleteConfirm', { count: roleIds.length }),
      t('roleManagement.batchDeleteTitle'),
      {
        confirmButtonText: t('roleManagement.confirm'),
        cancelButtonText: t('roleManagement.cancel'),
        type: 'warning'
      }
    )

    // 批量删除角色 - 使用新的批量删除API
    await deleteRoles(roleIds)

    ElMessage.success(t('roleManagement.batchDeleteSuccess', { count: roleIds.length }))
    selectedRoles.value = []
    await loadRoles()
  } catch (error) {
    if (error !== 'cancel') {
      console.error('批量删除角色失败:', error)
      ElMessage.error(t('roleManagement.batchDeleteFailed'))
    }
  }
}

const changingStatus = ref(new Set<Role['id']>())
const handleStatusChange = async (role: Role) => {
  changingStatus.value.add(role.id)
  try {
    await updateRoleStatus(role.id, role.status!)
    const statusText = role.status === 'active' ? t('roleManagement.active') : t('roleManagement.inactive')
    ElMessage.success(t('roleManagement.statusUpdateSuccess', { status: statusText }))
  } catch (error) {
    // 恢复原状态
    role.status = role.status === 'active' ? 'inactive' : 'active'
    console.error('状态更新失败:', error)
    ElMessage.error(t('roleManagement.statusUpdateFailed'))
  } finally {
    changingStatus.value.delete(role.id)
  }
}

const handleSizeChange = (size: number) => {
  pageSize.value = size
  currentPage.value = 1
  loadRoles()
}

const handleCurrentChange = (page: number) => {
  currentPage.value = page
  loadRoles()
}

const getRoleTagType = (roleCode: string) => {
  switch (roleCode) {
    case 'superAdmin':
    case 'admin':
      return 'danger'
    case 'user':
      return 'success'
    case 'guest':
      return 'info'
    default:
      return 'primary'
  }
}

const formatDate = (date: string | Date) => {
  if (!date) return '-'
  return new Date(date).toLocaleString('zh-CN')
}

// 生命周期
onMounted(() => {
  loadRoles()
})
</script>

<style scoped>
.role-management {
  padding: 20px;
}

.search-section {
  background: var(--bg-color);
  padding: 20px;
  border-radius: 8px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  margin-bottom: 20px;
}

.table-section {
  background: var(--bg-color);
  padding: 20px;
  border-radius: 8px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.pagination-section {
  margin-top: 20px;
  display: flex;
  justify-content: flex-end;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

:deep(.el-table .el-table__cell) {
  padding: 12px 0;
}

:deep(.el-button + .el-button) {
  margin-left: 8px;
}
</style>
