<template>
  <div class="menu-management admin-page">
    <AdminPageHeader :title="t('menuManagement.title')" :description="t('menuManagement.description')">
      <el-button
        type="primary"
        :icon="Plus"
        @click="handleAdd"
        v-if="hasPermission('system:menu:create')"
      >
        {{ t('menuManagement.addMenu') }}
      </el-button>
      <el-button
        type="danger"
        @click="handleBatchDelete"
        :disabled="selectedMenus.length === 0"
        v-if="hasPermission('system:menu:delete')"
      >
        <el-icon><Delete /></el-icon>
        {{ t('menuManagement.batchDelete') }}
      </el-button>
      <el-button
        :icon="Refresh"
        @click="loadMenus"
      >
        {{ t('menuManagement.refresh') }}
      </el-button>
      <el-button @click="expandAll">
        <el-icon><Sort /></el-icon>
        {{ t('menuManagement.expandAll') }}
      </el-button>
      <el-button @click="collapseAll">
        <el-icon><Sort /></el-icon>
        {{ t('menuManagement.collapseAll') }}
      </el-button>
    </AdminPageHeader>

    <!-- 搜索区域 -->
    <div class="search-section">
      <el-form :model="searchForm" :inline="true">
        <el-form-item :label="t('menuManagement.menuName')">
          <el-input
            v-model="searchForm.title"
            :placeholder="t('menuManagement.menuNamePlaceholder')"
            clearable
            style="width: 200px"
          />
        </el-form-item>
        <el-form-item :label="t('menuManagement.type')">
          <el-select
            v-model="searchForm.type"
            :placeholder="t('menuManagement.typePlaceholder')"
            clearable
            style="width: 150px"
          >
            <el-option :label="t('menuManagement.typeMenu')" value="menu" />
            <el-option :label="t('menuManagement.typeButton')" value="button" />
            <el-option :label="t('menuManagement.typeLink')" value="link" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" @click="handleSearch">
            {{ t('menuManagement.search') }}
          </el-button>
          <el-button :icon="Refresh" @click="handleReset">
            {{ t('menuManagement.reset') }}
          </el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 表格区域 -->
    <div class="table-section">
      <el-table
        ref="tableRef"
        :data="filteredMenuList"
        v-loading="loading"
        row-key="id"
        default-expand-all
        :tree-props="{ children: 'children', hasChildren: 'hasChildren' }"
        border
        stripe
        @selection-change="handleSelectionChange"
      >
        <el-table-column type="selection" width="55" />
        <el-table-column prop="title" :label="t('menuManagement.menuName')" min-width="200">
          <template #default="{ row }">
            <el-icon v-if="row.icon" class="menu-icon">
              <component :is="menuIcon(row.icon)" />
            </el-icon>
            {{ row.title }}
          </template>
        </el-table-column>
        <el-table-column prop="path" :label="t('menuManagement.path')" min-width="200" />
        <el-table-column prop="component" :label="t('menuManagement.component')" min-width="150" />
        <el-table-column prop="type" :label="t('menuManagement.type')" width="100">
          <template #default="{ row }">
            <el-tag :type="getTypeTagType(row.type)">
              {{ getTypeText(row.type) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="sort" :label="t('menuManagement.sort')" width="80" />
        <el-table-column prop="requiresAuth" :label="t('menuManagement.requiresAuth')" width="100">
          <template #default>
            <el-tag type="success">
              {{ t('menuManagement.yes') }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('menuManagement.operation')" width="280" fixed="right">
          <template #default="{ row }">
            <el-button
              type="success"
              size="small"
              :icon="Plus"
              @click="handleAddChild(row)"
              v-if="hasPermission('system:menu:create') && row.type === 'menu'"
            >
              {{ t('menuManagement.addChild') }}
            </el-button>
            <el-button
              type="primary"
              size="small"
              :icon="Edit"
              @click="handleEdit(row)"
              v-if="hasPermission('system:menu:edit')"
            >
              {{ t('menuManagement.edit') }}
            </el-button>
            <el-button
              type="danger"
              size="small"
              :icon="Delete"
              @click="handleDelete(row)"
              v-if="hasPermission('system:menu:delete')"
            >
              {{ t('menuManagement.delete') }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 新增/编辑对话框 -->
    <el-dialog
      :title="dialogTitle"
      v-model="dialogVisible"
      width="600px"
      @close="resetForm"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="100px"
      >
        <el-form-item :label="t('menuManagement.parentMenu')">
          <el-tree-select
            v-model="formData.parentId"
            :data="parentMenuOptions"
            :placeholder="t('menuManagement.parentMenuPlaceholder')"
            clearable
            check-strictly
            :render-after-expand="false"
            style="width: 100%"
            node-key="id"
            :props="{ label: 'title', value: 'id', children: 'children' }"
          />
        </el-form-item>
        <el-form-item :label="t('menuManagement.menuName')" prop="title">
          <el-input v-model="formData.title" :placeholder="t('menuManagement.menuNamePlaceholder')" />
        </el-form-item>
        <el-form-item :label="t('menuManagement.routeName')" prop="name">
          <el-input v-model="formData.name" :placeholder="t('menuManagement.routeNamePlaceholder')" />
        </el-form-item>
        <el-form-item :label="t('menuManagement.path')" prop="path">
          <el-input v-model="formData.path" :placeholder="t('menuManagement.pathPlaceholder')" />
        </el-form-item>
        <el-form-item :label="t('menuManagement.component')" prop="component" v-if="formData.type !== 'link'">
          <el-input v-model="formData.component" :placeholder="t('menuManagement.componentPlaceholder')" />
        </el-form-item>
        <el-form-item :label="t('menuManagement.icon')" prop="icon">
          <div class="icon-input-wrapper">
            <el-input
              v-model="formData.icon"
              :placeholder="t('menuManagement.iconPlaceholder')"
              class="icon-input"
            >
              <template #prepend>
                <el-icon v-if="formData.icon" class="selected-icon">
                  <component :is="menuIcon(formData.icon)" />
                </el-icon>
                <el-icon v-else class="placeholder-icon">
                  <Picture />
                </el-icon>
              </template>
              <template #append>
                <el-button @click="showIconSelector = true" :icon="Search">
                  {{ t('menuManagement.selectIcon') }}
                </el-button>
              </template>
            </el-input>
          </div>
        </el-form-item>
        <el-form-item :label="t('menuManagement.type')" prop="type">
          <el-select v-model="formData.type" :placeholder="t('menuManagement.typePlaceholder')" @change="handleTypeChange">
            <el-option :label="t('menuManagement.typeMenu')" value="menu" />
            <el-option :label="t('menuManagement.typeButton')" value="button" />
            <el-option :label="t('menuManagement.typeLink')" value="link" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('menuManagement.linkAddress')" prop="link" v-if="formData.type === 'link'">
          <el-input v-model="formData.link" :placeholder="t('menuManagement.linkAddressPlaceholder')" />
        </el-form-item>
        <el-form-item :label="t('menuManagement.sort')" prop="sort">
          <el-input-number v-model="formData.sort" :min="0" />
        </el-form-item>
        <el-form-item :label="t('menuManagement.requiresAuth')">
          <el-switch :model-value="true" disabled />
        </el-form-item>

      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">{{ t('menuManagement.cancel') }}</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">
          {{ t('menuManagement.confirm') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 图标选择器对话框 -->
    <el-dialog
      :title="t('menuManagement.selectIconTitle')"
      v-model="showIconSelector"
      width="800px"
      @close="iconSearchKeyword = ''"
    >
      <div class="icon-selector">
        <div class="icon-search">
          <el-input
            v-model="iconSearchKeyword"
            :placeholder="t('menuManagement.searchIcon')"
            :prefix-icon="Search"
            clearable
          />
        </div>
        <div class="icon-grid">
          <div
            v-for="iconName in filteredIconList"
            :key="iconName"
            class="icon-item"
            @click="selectIcon(iconName)"
          >
            <el-icon class="icon">
              <component :is="menuIcon(iconName)" />
            </el-icon>
            <span class="icon-name">{{ iconName }}</span>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="showIconSelector = false">{{ t('menuManagement.cancel') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { filterTree, parentMenuTree, treeRowFields } from './management-tree'
import { useLatestLoad } from '@/composables/useLatestLoad'
import { menuIcon, menuIconNames } from '@/utils/menu-icon'
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { validExternalLink } from '@/router/menu-routes'
import { ref, reactive, onMounted, computed } from 'vue'
import { ElMessage, ElMessageBox, type FormRules } from 'element-plus'
import { Plus, Refresh, Edit, Delete, Search, Sort, Picture } from '@element-plus/icons-vue'
import type { MenuItem } from '@/types'
import { getAllMenus, createMenu, updateMenu, deleteMenu, deleteMenus } from '@/api/menu'
import { useUserStore } from '@/stores/user'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const userStore = useUserStore()

// 响应式数据
const submitting = ref(false)
const dialogVisible = ref(false)
const showIconSelector = ref(false)
const menuList = ref<MenuItem[]>([])
const selectedMenus = ref<MenuItem[]>([])
const tableRef = ref()
const iconSearchKeyword = ref('')

// 图标列表数据
const iconList = menuIconNames

// 过滤后的图标列表
const filteredIconList = computed(() => {
  if (!iconSearchKeyword.value) {
    return iconList
  }
  return iconList.filter(icon =>
    icon.toLowerCase().includes(iconSearchKeyword.value.toLowerCase())
  )
})

// 搜索表单
const searchForm = reactive({
  title: '',
  type: ''
})

// 表单相关
const formRef = ref()
type MenuForm = Partial<Omit<MenuItem, 'permissions' | 'children'>> & { permissions: string }
const emptyForm = (): MenuForm => ({
  title: '',
  name: '',
  path: '',
  component: '',
  icon: '',
  type: 'menu',
  sort: 0,
  requiresAuth: true,
  permissions: '',
  parentId: null,
  link: ''
})
const formData = ref<MenuForm>(emptyForm())

const formRules = computed((): FormRules => {
  const rules: FormRules = {
    title: [{ required: true, message: t('menuManagement.menuNameRequired'), trigger: 'blur' }],
    name: [{ required: true, message: t('menuManagement.routeNameRequired'), trigger: 'blur' }],
    type: [{ required: true, message: t('menuManagement.typeRequired'), trigger: 'change' }]
  }

  // 根据类型动态添加验证规则
  if (formData.value.type === 'link') {
    rules.link = [{ validator: (_rule, value, done) => done(validExternalLink(value) ? undefined : new Error('请输入完整的 HTTP 或 HTTPS 地址')), trigger: 'blur' }, { required: true, message: t('menuManagement.linkRequired'), trigger: 'blur' }]
  } else {
    rules.path = [{ required: true, message: t('menuManagement.pathRequired'), trigger: 'blur' }]
  }

  return rules
})

// 计算属性
const dialogTitle = computed(() => isEdit.value ? t('menuManagement.editMenuTitle') : t('menuManagement.addMenuTitle'))
const isEdit = ref(false)

// 过滤菜单列表
const filteredMenuList = computed(() => {
  const title = searchForm.title.trim().toLowerCase()
  if (!title && !searchForm.type) return menuList.value
  return filterTree(menuList.value, menu =>
    (!title || menu.title.toLowerCase().includes(title)) &&
    (!searchForm.type || menu.type === searchForm.type))
})

// 权限检查
const hasPermission = (permission: string) => {
  return userStore.hasPermission(permission)
}

// 加载菜单列表
const { loading, load: loadMenus } = useLatestLoad(
  getAllMenus,
  result => { menuList.value = result },
  () => ElMessage.error(t('menuManagement.loadFailed')),
)

const parentMenuOptions = computed(() =>
  parentMenuTree(menuList.value, isEdit.value ? formData.value.id : undefined))

// 新增菜单
const handleAdd = () => {
  isEdit.value = false
  resetForm()
  dialogVisible.value = true
}

// 编辑菜单
const handleEdit = (row: MenuItem) => {
  isEdit.value = true
  // 将MenuItem的permissions数组转换为字符串
  formData.value = {
    ...emptyForm(),
    ...treeRowFields(row),
    permissions: Array.isArray(row.permissions) ? row.permissions.join(',') : (row.permissions || '')
  }
  dialogVisible.value = true
}

// 删除菜单
const handleDelete = async (row: MenuItem) => {
  try {
    await ElMessageBox.confirm(
      t('menuManagement.deleteConfirm', { title: row.title }),
      t('menuManagement.deleteConfirmTitle'),
      {
        confirmButtonText: t('menuManagement.confirm'),
        cancelButtonText: t('menuManagement.cancel'),
        type: 'warning'
      }
    )

    await deleteMenu(row.id)
    ElMessage.success(t('menuManagement.deleteSuccess'))
    loadMenus()
  } catch (error: unknown) {
    if (error !== 'cancel') {
      ElMessage.error(t('menuManagement.deleteFailed'))
    }
  }
}

// 提交表单
const handleSubmit = async () => {
  if (!await formRef.value?.validate().catch(() => false)) return
  try {
    submitting.value = true

    // 准备提交数据，将permissions字符串转换为数组
    const submitData = {
      ...formData.value,
      permissions: formData.value.permissions ? formData.value.permissions.split(',').map(p => p.trim()).filter(p => p) : []
    }

    if (isEdit.value) {
      await updateMenu(submitData.id!, submitData)
      ElMessage.success(t('menuManagement.updateSuccess'))
    } else {
      await createMenu(submitData)
      ElMessage.success(t('menuManagement.createSuccess'))
    }

    dialogVisible.value = false
    loadMenus()
  } catch {
    ElMessage.error(isEdit.value ? t('menuManagement.updateFailed') : t('menuManagement.createFailed'))
  } finally {
    submitting.value = false
  }
}

// 处理类型变化
const handleTypeChange = () => {
  // 当类型为链接时，清空组件字段
  if (formData.value.type === 'link') {
    formData.value.component = ''
  } else {
    formData.value.link = ''
  }
}

// 获取类型标签类型
const getTypeTagType = (type: string) => {
  switch (type) {
    case 'menu':
      return 'primary'
    case 'button':
      return 'info'
    case 'link':
      return 'warning'
    default:
      return 'info'
  }
}

// 获取类型文本
const getTypeText = (type: string) => {
  switch (type) {
    case 'menu':
      return t('menuManagement.typeMenu')
    case 'button':
      return t('menuManagement.typeButton')
    case 'link':
      return t('menuManagement.typeLink')
    default:
      return t('menuManagement.typeUnknown')
  }
}

// 搜索处理
const handleSearch = () => {
  if (searchForm.title || searchForm.type) expandAll()
}

// 重置搜索
const handleReset = () => {
  searchForm.title = ''
  searchForm.type = ''
}

// 选择变更
const handleSelectionChange = (selection: MenuItem[]) => {
  selectedMenus.value = selection
}

// 批量删除菜单
const handleBatchDelete = async () => {
  try {
    await ElMessageBox.confirm(
      t('menuManagement.batchDeleteConfirm', { count: selectedMenus.value.length }),
      t('menuManagement.batchDeleteConfirmTitle'),
      {
        confirmButtonText: t('menuManagement.confirm'),
        cancelButtonText: t('menuManagement.cancel'),
        type: 'warning'
      }
    )

    // 批量删除菜单
    const menuIds = selectedMenus.value.map(menu => menu.id)
    await deleteMenus(menuIds)

    ElMessage.success(t('menuManagement.batchDeleteSuccess', { count: selectedMenus.value.length }))
    selectedMenus.value = []
    loadMenus()
  } catch (error: unknown) {
    if (error !== 'cancel') {
      console.error('批量删除菜单失败:', error)
      ElMessage.error(t('menuManagement.batchDeleteFailed'))
    }
  }
}

// 重置表单
const resetForm = () => {
  formData.value = emptyForm()
  formRef.value?.clearValidate()
}

// 添加子菜单
const handleAddChild = (parentMenu: MenuItem) => {
  isEdit.value = false
  resetForm()
  formData.value.parentId = parentMenu.id
  dialogVisible.value = true
}

// 展开全部
const expandAll = () => {
  if (tableRef.value) {
    const expandAllNodes = (data: MenuItem[]) => {
      data.forEach(item => {
        tableRef.value.toggleRowExpansion(item, true)
        if (item.children && item.children.length > 0) {
          expandAllNodes(item.children)
        }
      })
    }
    expandAllNodes(filteredMenuList.value)
  }
}

// 收起全部
const collapseAll = () => {
  if (tableRef.value) {
    const collapseAllNodes = (data: MenuItem[]) => {
      data.forEach(item => {
        tableRef.value.toggleRowExpansion(item, false)
        if (item.children && item.children.length > 0) {
          collapseAllNodes(item.children)
        }
      })
    }
    collapseAllNodes(filteredMenuList.value)
  }
}

// 选择图标
const selectIcon = (iconName: string) => {
  formData.value.icon = iconName
  showIconSelector.value = false
  iconSearchKeyword.value = ''
}

// 初始化
onMounted(() => {
  loadMenus()
})
</script>

<style scoped>
.menu-management {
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

.menu-icon {
  margin-right: 8px;
  color: #409eff;
}

:deep(.el-table .el-table__cell) {
  padding: 12px 0;
}

:deep(.el-button + .el-button) {
  margin-left: 8px;
}

/* 图标选择器样式 */
.icon-input-wrapper {
  width: 100%;
}

.icon-input {
  width: 100%;
}

.selected-icon,
.placeholder-icon {
  font-size: 16px;
}

.selected-icon {
  color: #409eff;
}

.placeholder-icon {
  color: var(--text-placeholder);
}

.icon-selector {
  max-height: 500px;
}

.icon-search {
  margin-bottom: 20px;
}

.icon-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 12px;
  max-height: 400px;
  overflow-y: auto;
  padding: 10px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
}

.icon-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px 8px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.3s ease;
  background: var(--bg-color);
}

.icon-item:hover {
  border-color: #409eff;
  background: rgba(64, 158, 255, 0.12);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(64, 158, 255, 0.15);
}

.icon-item .icon {
  font-size: 24px;
  color: var(--text-regular);
  margin-bottom: 8px;
  transition: color 0.3s ease;
}

.icon-item:hover .icon {
  color: #409eff;
}

.icon-item .icon-name {
  font-size: 12px;
  color: var(--text-secondary);
  text-align: center;
  word-break: break-all;
  line-height: 1.2;
}

.icon-item:hover .icon-name {
  color: #409eff;
}
</style>
