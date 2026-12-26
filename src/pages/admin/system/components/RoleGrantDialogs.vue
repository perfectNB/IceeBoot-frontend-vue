<template>
  <el-dialog
    v-model="permissionDialogVisible"
    :title="t('roleManagement.permissionConfigTitle')"
    width="min(800px, calc(100vw - 32px))"
    :close-on-click-modal="false"
    :close-on-press-escape="!permissionsSaving"
    :show-close="!permissionsSaving"
    :before-close="beforePermissionClose"
  >
    <div class="permission-content">
      <div class="permission-header">
        <span class="role-name">{{ t('roleManagement.roleLabel') }}{{ currentRole?.name }}</span>
        <el-button
          type="primary"
          size="small"
          :loading="permissionsSaving"
          :disabled="permissionLoading || !permissionLoaded || permissionsSaving"
          v-if="hasPermission('system:role:permissions:api')"
          @click="handleSavePermissions"
        >
          {{ t('roleManagement.savePermissions') }}
        </el-button>
      </div>
      <div
        v-loading="permissionLoading"
        class="grant-tree-state"
        :element-loading-text="t('roleManagement.loadingPermissions')"
        :aria-busy="permissionLoading || permissionsSaving"
      >
        <el-alert v-if="permissionLoadError" type="error" :closable="false" show-icon :title="t('roleManagement.getRolePermissionsFailed')">
          <el-button link type="primary" @click="retryPermissionLoad">{{ t('roleManagement.retry') }}</el-button>
        </el-alert>
        <el-tree
          v-if="permissionLoaded"
          ref="permissionTreeRef"
          :data="permissionTree"
          :props="permissionTreeProps"
          check-strictly
          show-checkbox
          node-key="id"
          :default-checked-keys="checkedPermissions"
          class="permission-tree"
        />
      </div>
    </div>
  </el-dialog>

  <!-- 菜单配置对话框 -->
  <el-dialog
    v-model="menuDialogVisible"
    :title="t('roleManagement.menuConfigTitle')"
    width="min(800px, calc(100vw - 32px))"
    :close-on-click-modal="false"
    :close-on-press-escape="!menusSaving"
    :show-close="!menusSaving"
    :before-close="beforeMenuClose"
  >
    <div class="permission-content">
      <div class="permission-header">
        <span class="role-name">{{ t('roleManagement.roleLabel') }}{{ currentRole?.name }}</span>
        <el-button
          type="primary"
          size="small"
          :loading="menusSaving"
          :disabled="menuLoading || !menuLoaded || menusSaving"
          v-if="hasPermission('system:role:menus:api')"
          @click="handleSaveMenus"
        >
          {{ t('roleManagement.saveMenus') }}
        </el-button>
      </div>
      <div
        v-loading="menuLoading"
        class="grant-tree-state"
        :element-loading-text="t('roleManagement.loadingMenus')"
        :aria-busy="menuLoading || menusSaving"
      >
        <el-alert v-if="menuLoadError" type="error" :closable="false" show-icon :title="t('roleManagement.getRoleMenusFailed')">
          <el-button link type="primary" @click="retryMenuLoad">{{ t('roleManagement.retry') }}</el-button>
        </el-alert>
        <el-tree
          v-if="menuLoaded"
          ref="menuTreeRef"
          :data="menuTree"
          :props="menuTreeProps"
          check-strictly
          show-checkbox
          node-key="id"
          :default-checked-keys="checkedMenus"
          class="permission-tree"
        />
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage, type TreeInstance } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { getRoleById, saveRolePermissions, saveRoleMenus } from '@/api/role'
import { hasPermission } from '@/utils/permission'
import type { Role, Permission, MenuItem as MenuType } from '@/types'

const { t } = useI18n()
const permissions = ref<Permission[]>([])
const menus = ref<MenuType[]>([])
const permissionDialogVisible = ref(false)
const menuDialogVisible = ref(false)
const permissionTreeRef = ref<TreeInstance>()
const menuTreeRef = ref<TreeInstance>()
// 权限相关
const currentRole = ref<Role | null>(null)
const checkedPermissions = ref<string[]>([])
const checkedMenus = ref<string[]>([])
const permissionLoading = ref(false)
const menuLoading = ref(false)
const permissionLoaded = ref(false)
const menuLoaded = ref(false)
const permissionLoadError = ref(false)
const menuLoadError = ref(false)
const permissionsSaving = ref(false)
const menusSaving = ref(false)
let permissionRequest = 0
let menuRequest = 0

const permissionTree = computed(() => {
  // 直接使用后端返回的权限树结构，转换为Element Plus Tree组件需要的格式
  interface TreeNode {
    id: string
    label: string
    children: TreeNode[]
  }

  const convertToTreeFormat = (nodes: Permission[]): TreeNode[] => {
    return nodes.map(node => ({
      id: String(node.id),
      label: node.name,
      children: node.children ? convertToTreeFormat(node.children) : []
    }))
  }

  return convertToTreeFormat(permissions.value)
})

const menuTree = computed(() => {
  // 菜单树结构，转换为Element Plus Tree组件需要的格式
  interface MenuTreeNode {
    id: string
    label: string
    children: MenuTreeNode[]
  }

  const convertMenuToTreeFormat = (nodes: MenuType[]): MenuTreeNode[] => {
    return nodes.map(node => ({
      id: String(node.id),
      label: node.title,
      children: node.children ? convertMenuToTreeFormat(node.children) : []
    }))
  }

  return convertMenuToTreeFormat(menus.value)
})

const treeProps = {
  children: 'children',
  label: 'label'
}
const permissionTreeProps = { ...treeProps, disabled: () => permissionsSaving.value }
const menuTreeProps = { ...treeProps, disabled: () => menusSaving.value }

type GrantNode = { id: string | number; hasPermission?: boolean; children?: GrantNode[] }

// 节点授权彼此独立，保留服务端明确授权的父节点。
const selectedGrantIds = (nodes: GrantNode[]): string[] => nodes.flatMap(node => [
  ...(node.hasPermission ? [String(node.id)] : []),
  ...selectedGrantIds(node.children || []),
])

const invalidatePermissionLoad = () => {
  permissionRequest++
  permissionLoading.value = false
  permissionLoaded.value = false
  permissionLoadError.value = false
  permissions.value = []
  checkedPermissions.value = []
}

const invalidateMenuLoad = () => {
  menuRequest++
  menuLoading.value = false
  menuLoaded.value = false
  menuLoadError.value = false
  menus.value = []
  checkedMenus.value = []
}

const loadPermissionTree = async (roleId: Role['id']) => {
  const request = ++permissionRequest
  permissionLoading.value = true
  permissionLoaded.value = false
  permissionLoadError.value = false
  permissions.value = []
  checkedPermissions.value = []
  try {
    const roleDetail = await getRoleById(roleId, 'permissions')
    if (request !== permissionRequest || !permissionDialogVisible.value || currentRole.value?.id !== roleId) return
    if (!Array.isArray(roleDetail?.permissionTree)) throw new Error('Invalid role permission tree response')
    permissions.value = roleDetail.permissionTree
    checkedPermissions.value = selectedGrantIds(permissions.value)
    permissionLoaded.value = true
  } catch {
    if (request === permissionRequest) permissionLoadError.value = true
  } finally {
    if (request === permissionRequest) permissionLoading.value = false
  }
}

const loadMenuTree = async (roleId: Role['id']) => {
  const request = ++menuRequest
  menuLoading.value = true
  menuLoaded.value = false
  menuLoadError.value = false
  menus.value = []
  checkedMenus.value = []
  try {
    const roleDetail = await getRoleById(roleId, 'menus')
    if (request !== menuRequest || !menuDialogVisible.value || currentRole.value?.id !== roleId) return
    if (!Array.isArray(roleDetail?.menuTree)) throw new Error('Invalid role menu tree response')
    menus.value = roleDetail.menuTree
    checkedMenus.value = selectedGrantIds(menus.value)
    menuLoaded.value = true
  } catch {
    if (request === menuRequest) menuLoadError.value = true
  } finally {
    if (request === menuRequest) menuLoading.value = false
  }
}

const handlePermissions = async (role: Role) => {
  if (permissionsSaving.value || menusSaving.value) return
  invalidateMenuLoad()
  menuDialogVisible.value = false
  currentRole.value = role
  permissionDialogVisible.value = true
  await loadPermissionTree(role.id)
}

const handleMenus = async (role: Role) => {
  if (permissionsSaving.value || menusSaving.value) return
  invalidatePermissionLoad()
  permissionDialogVisible.value = false
  currentRole.value = role
  menuDialogVisible.value = true
  await loadMenuTree(role.id)
}

const retryPermissionLoad = async () => {
  if (!currentRole.value || !permissionDialogVisible.value || permissionLoading.value || permissionsSaving.value) return
  await loadPermissionTree(currentRole.value.id)
}

const retryMenuLoad = async () => {
  if (!currentRole.value || !menuDialogVisible.value || menuLoading.value || menusSaving.value) return
  await loadMenuTree(currentRole.value.id)
}

const beforePermissionClose = (done: () => void) => {
  if (permissionsSaving.value) return
  invalidatePermissionLoad()
  done()
}

const beforeMenuClose = (done: () => void) => {
  if (menusSaving.value) return
  invalidateMenuLoad()
  done()
}

const handleSavePermissions = async () => {
  if (!permissionDialogVisible.value || permissionsSaving.value || permissionLoading.value || !permissionLoaded.value || !permissionTreeRef.value || !currentRole.value) return
  const roleId = currentRole.value.id
  const request = permissionRequest
  const checkedKeys = permissionTreeRef.value.getCheckedKeys()
  const allCheckedKeys = checkedKeys.map(String)
  const original = new Set(checkedPermissions.value)
  if (allCheckedKeys.length === original.size && allCheckedKeys.every(id => original.has(id))) {
    permissionDialogVisible.value = false
    return
  }
  permissionsSaving.value = true
  try {
    await saveRolePermissions(roleId, allCheckedKeys, checkedPermissions.value)
    if (request !== permissionRequest || currentRole.value?.id !== roleId) return
    ElMessage.success(t('roleManagement.permissionSaveSuccess'))
    permissionDialogVisible.value = false
  } catch {
    ElMessage.error(t('roleManagement.permissionSaveFailed'))
  } finally {
    permissionsSaving.value = false
  }
}

const handleSaveMenus = async () => {
  if (!menuDialogVisible.value || menusSaving.value || menuLoading.value || !menuLoaded.value || !menuTreeRef.value || !currentRole.value) return
  const roleId = currentRole.value.id
  const request = menuRequest
  const checkedKeys = menuTreeRef.value.getCheckedKeys()
  const allCheckedKeys = checkedKeys.map(String)
  const original = new Set(checkedMenus.value)
  if (allCheckedKeys.length === original.size && allCheckedKeys.every(id => original.has(id))) {
    menuDialogVisible.value = false
    return
  }
  menusSaving.value = true
  try {
    await saveRoleMenus(roleId, allCheckedKeys, checkedMenus.value)
    if (request !== menuRequest || currentRole.value?.id !== roleId) return
    ElMessage.success(t('roleManagement.menuSaveSuccess'))
    menuDialogVisible.value = false
  } catch {
    ElMessage.error(t('roleManagement.menuSaveFailed'))
  } finally {
    menusSaving.value = false
  }
}

onBeforeUnmount(() => {
  invalidatePermissionLoad()
  invalidateMenuLoad()
})
defineExpose({ handlePermissions, handleMenus })
</script>

<style scoped>
.permission-content .permission-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-lighter);
}

.permission-content .permission-header .role-name {
  font-weight: 600;
  color: var(--text-primary);
}

.grant-tree-state {
  min-height: 160px;
}

.permission-content .permission-tree {
  max-height: 400px;
  overflow-y: auto;
  border: 1px solid var(--border-lighter);
  border-radius: 6px;
  padding: 12px;
}

</style>
