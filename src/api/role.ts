import { request } from '@/utils/request'
import type { Role, PageResult } from '@/types'
import { isMockEnabled } from '@/config/mock'
import { MockRoleService } from '@/mock/services/role'

// 分页相关类型
export interface RolePageParams {
  pageNum?: number
  pageSize?: number
  keyword?: string
  name?: string
  code?: string
  status?: string
  [key: string]: string | number | boolean | undefined
}

// 获取角色列表
export const getRolePage = async (params: RolePageParams): Promise<PageResult<Role>> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return await MockRoleService.getRolePage(params)
  } else {
    // 调用真实API
    return await request.get<PageResult<Role>>('/api/v1/roles', params)
  }
}

// 创建角色
export const createRole = async (data: Partial<Role>): Promise<void> => {
  if (isMockEnabled()) await MockRoleService.createRole(data)
  else await request.post<void>('/api/v1/roles', data)
}

export const updateRole = async (id: string | number, data: Partial<Role>): Promise<void> => {
  if (isMockEnabled()) await MockRoleService.updateRole(Number(id), data)
  else await request.put<void>(`/api/v1/roles/${id}`, data)
}

// 删除角色（批量删除）
export const deleteRoles = async (ids: (string | number)[]): Promise<boolean> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    await MockRoleService.deleteRoles(ids.map(Number))
    return true
  } else {
    // 调用真实API - 发送ID数组到请求体
    await request.delete('/api/v1/roles', {}, {
      data: ids.map(Number)
    })
    return true
  }
}

// 删除单个角色（兼容性保留）
export const deleteRole = async (id: string | number): Promise<boolean> => {
  return await deleteRoles([id])
}

// 获取角色详情
export const getRoleById = async (id: string | number, include?: 'permissions' | 'menus'): Promise<Role> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return await MockRoleService.getRoleById(Number(id), include)
  } else {
    // 调用真实API
    return await request.get<Role>(`/api/v1/roles/${id}`, include ? { include } : undefined)
  }
}

// 保存时只应用本次勾选的差异。关系接口还会返回授权树中不可见的节点。
async function mergeGrantChanges(roleId: Role['id'], kind: 'menus' | 'permissions', initial: string[], selected: string[]) {
  let current: (string | number)[]
  if (isMockEnabled()) {
    const role = await MockRoleService.getRoleById(Number(roleId))
    current = role[kind] ?? initial
  } else {
    current = await request.get<(string | number)[]>(`/api/v1/role-${kind}/role/${roleId}/${kind}`)
  }
  const merged = new Set(current.map(String))
  const before = new Set(initial)
  const after = new Set(selected)
  for (const id of before) if (!after.has(id)) merged.delete(id)
  for (const id of after) if (!before.has(id)) merged.add(id)
  return Array.from(merged)
}

// 保存角色权限
export const saveRolePermissions = async (roleId: string | number, permissionIds: string[], initial?: string[]): Promise<void> => {
  if (initial) permissionIds = await mergeGrantChanges(roleId, 'permissions', initial, permissionIds)
  if (isMockEnabled()) {
    // 使用Mock数据
    await MockRoleService.saveRolePermissions(Number(roleId), permissionIds)
  } else {
    // 调用真实API
    await request.post(`/api/v1/roles/${roleId}/permissions`, permissionIds)
  }
}

// 保存角色菜单
export const saveRoleMenus = async (roleId: string | number, menuIds: string[], initial?: string[]): Promise<void> => {
  if (initial) menuIds = await mergeGrantChanges(roleId, 'menus', initial, menuIds)
  if (isMockEnabled()) {
    // 使用Mock数据
    await MockRoleService.saveRoleMenus(Number(roleId), menuIds)
  } else {
    // 调用真实API
    await request.post(`/api/v1/roles/${roleId}/menus`, menuIds)
  }
}

// 获取所有角色
export const getAllRoles = async (): Promise<Role[]> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return await MockRoleService.getAllRoles()
  } else {
    // 调用真实API
    return await request.get<Role[]>('/api/v1/roles/getAll')
  }
}

// 更新角色状态
export const updateRoleStatus = async (id: string | number, status: 'active' | 'inactive'): Promise<void> => {
  if (isMockEnabled()) {
    // 使用Mock数据 - 通过updateRole函数更新状态
    await updateRole(id, { status })
  } else {
    // 调用真实API - PUT方法，状态作为查询参数
    await request.put(`/api/v1/roles/${id}/status?status=${status}`)
  }
}

/** @deprecated 请使用 getRolePage。 */
export const getRoles = getRolePage
