import { request } from '@/utils/request'
import type { AxiosRequestConfig } from 'axios'
import type { MenuItem, PageParams, PageResult } from '@/types'
import { isMockEnabled } from '@/config/mock'
import { MockMenuService } from '@/mock/services/menu'

// 获取菜单列表（分页）
export const getMenuPage = async (params: PageParams): Promise<PageResult<MenuItem>> => {
  const allMenus = await getAllMenus()
  function flatten(rows: MenuItem[]): MenuItem[] {
    return rows.flatMap(({ children, ...menu }) => [menu, ...flatten(children ?? [])])
  }
  let filteredMenus = flatten(allMenus)
  for (const field of ['title', 'name'] as const) {
    const value = String(params[field] ?? '').trim().toLowerCase()
    if (value) filteredMenus = filteredMenus.filter(menu => menu[field].toLowerCase().includes(value))
  }
  if (params.type) filteredMenus = filteredMenus.filter(menu => menu.type === params.type)
  if (params.parentId != null) filteredMenus = filteredMenus.filter(menu => String(menu.parentId ?? 0) === String(params.parentId))
  filteredMenus.sort((left, right) => (left.sort ?? 0) - (right.sort ?? 0))

  // 关键词搜索
  if (params.keyword) {
    const keyword = params.keyword.toLowerCase()
    filteredMenus = filteredMenus.filter(menu =>
      menu.title.toLowerCase().includes(keyword) ||
      menu.name.toLowerCase().includes(keyword) ||
      menu.path?.toLowerCase().includes(keyword)
    )
  }

  // 分页
  const total = filteredMenus.length
  const pageNum = params.pageNum || 1
  const pageSize = params.pageSize || 20
  const start = (pageNum - 1) * pageSize
  const end = start + pageSize
  const records = filteredMenus.slice(start, end)
  const pages = Math.ceil(total / pageSize)

  return {
    records,
    total,
    current: pageNum,
    size: pageSize,
    pages,
    hasPrevious: pageNum > 1,
    hasNext: pageNum < pages
  }
}

// 获取用户菜单
export const getUserMenus = async (
  config?: AxiosRequestConfig & { skipErrorMessage?: boolean }
): Promise<MenuItem[]> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return MockMenuService.getUserMenus()
  } else {
    // 调用真实API
    const menus = await request.get<MenuItem[]>('/api/v1/menus/user', undefined, config)
    return menus.map(normalizeMenuPermissions)
  }
}

// 获取所有菜单（树形结构，不分页）
export const getAllMenus = async (): Promise<MenuItem[]> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return await MockMenuService.getAllMenus()
  } else {
    // 调用真实API
    return await request.get<MenuItem[]>('/api/v1/menus/tree')
  }
}

// 创建菜单
export const createMenu = async (data: Partial<MenuItem>): Promise<void> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    await MockMenuService.createMenu(data)
  } else {
    // 调用真实API
    await request.post<void>('/api/v1/menus', data)
  }
}

// 更新菜单
export const updateMenu = async (id: string | number, data: Partial<MenuItem>): Promise<void> => {
  if (isMockEnabled()) {
    await MockMenuService.updateMenu(Number(id), data)
  } else {
    // 调用真实API - 后端PUT请求需要在请求体中包含ID
    const requestData = { ...data, id }
    await request.put<void>('/api/v1/menus', requestData)
  }
}

// 删除菜单
export const deleteMenu = async (id: string | number): Promise<boolean> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    await MockMenuService.deleteMenu(Number(id))
    return true
  } else {
    // 调用真实API
    await request.delete('/api/v1/menus', {}, {
      data: [Number(id)]
    })
    return true
  }
}

// 批量删除菜单
export const deleteMenus = async (ids: (string | number)[]): Promise<boolean> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return MockMenuService.deleteMenus(ids.map(Number))
  } else {
    // 调用真实API
    await request.delete('/api/v1/menus', {}, {
      data: ids.map(Number)
    })
    return true
  }
}

// 获取菜单详情
export const getMenuById = async (id: string | number): Promise<MenuItem> => {
  const pending = [...await getAllMenus()]
  while (pending.length) {
    const menu = pending.pop()!
    if (String(menu.id) === String(id)) return menu
    if (menu.children) pending.push(...menu.children)
  }
  throw new Error('未找到菜单')
}

// 用户菜单接口兼容数据库中的逗号分隔格式，路由与菜单组件统一使用权限数组。
function normalizeMenuPermissions(menu: MenuItem): MenuItem {
  const raw: unknown = menu.permissions
  return {
    ...menu,
    ...personalWorkflowMenu(menu.component),
    permissions: Array.isArray(raw) ? raw.filter((code): code is string => typeof code === 'string')
      : typeof raw === 'string' ? raw.split(',').map(code => code.trim()).filter(Boolean) : [],
    children: menu.children?.map(normalizeMenuPermissions),
  }
}

function personalWorkflowMenu(component: MenuItem['component']) {
  switch (component) {
    case 'WorkflowInstances':
      return { name: 'MyApplications', component: 'MyApplications', title: '我的申请' }
    case 'WorkflowTasks':
      return { name: 'MyApprovals', component: 'MyApprovals', title: '我的审批' }
  }
}

/** @deprecated 请使用 getMenuPage。 */
export const getMenus = getMenuPage
