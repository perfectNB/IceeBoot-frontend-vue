/**
 * Mock菜单服务
 */

import type { MenuItem, PageParams, PageResult } from '@/types'
import { demoUserId } from './auth'
import { mockUsers } from '../data/user'
import { mockMenus, mockRoles } from '../data'
import { mockLog, mockDelay } from '@/config/mock'

function locate(id: MenuItem['id'], siblings: MenuItem[] = mockMenus): { menu: MenuItem; siblings: MenuItem[] } | undefined {
  for (const menu of siblings) {
    if (String(menu.id) === String(id)) return { menu, siblings }
    if (menu.children?.length) {
      const child = locate(id, menu.children)
      if (child) return child
    }
  }
}

function childrenOf(id: MenuItem['parentId']): MenuItem[] {
  if (id == null || String(id) === '0') return mockMenus
  const parent = locate(id)?.menu
  if (!parent) throw new Error('父菜单不存在')
  return parent.children ??= []
}

function highestId(rows: MenuItem[]): number {
  return rows.reduce((highest, menu) => Math.max(highest, Number(menu.id), highestId(menu.children ?? [])), 0)
}

let nextMenuId = highestId(mockMenus) + 1

export class MockMenuService {

  static async getMenuPage(params: PageParams): Promise<PageResult<MenuItem>> {
    const allMenus = await this.getAllMenus()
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
  static async getUserMenus(userId?: number): Promise<MenuItem[]> {
    await mockDelay()
    mockLog('获取用户菜单', { userId })

    const user = mockUsers.find(row => Number(row.id) === demoUserId())
    if (!user) return []
    if (user.roles?.includes('admin')) return structuredClone(mockMenus)
    const allowed = new Set(user.permissions)
    function visible(rows: MenuItem[]): MenuItem[] {
      return rows.flatMap(row => {
        if (row.permissions?.length && !row.permissions.some(code => allowed.has(code))) return []
        if (!row.children?.length) return [{ ...row }]
        const children = visible(row.children)
        return children.length ? [{ ...row, children }] : []
      })
    }
    return structuredClone(visible(mockMenus))
  }

  // 获取所有菜单
  static async getAllMenus(): Promise<MenuItem[]> {
    await mockDelay()
    mockLog('获取所有菜单')
    return structuredClone(mockMenus)
  }

  // 根据ID获取菜单
  static async getMenuById(menuId: number): Promise<MenuItem> {
    await mockDelay()
    mockLog('根据ID获取菜单', { menuId })

    const menu = locate(menuId)?.menu
    if (!menu) throw new Error('菜单不存在')
    return structuredClone(menu)
  }

  static async createMenu(menuData: Partial<MenuItem>): Promise<MenuItem> {
    await mockDelay()
    const siblings = childrenOf(menuData.parentId)
    const menu: MenuItem = {
      ...menuData,
      id: nextMenuId++,
      title: menuData.title ?? '',
      name: menuData.name ?? '',
      path: menuData.path ?? '',
      sort: menuData.sort ?? 0,
      type: menuData.type ?? 'menu',
      requiresAuth: menuData.requiresAuth !== false,
      permissions: [...(menuData.permissions ?? [])],
    }
    delete menu.children
    siblings.push(menu)
    return structuredClone(menu)
  }

  static async updateMenu(menuId: number, data: Partial<MenuItem>): Promise<MenuItem> {
    await mockDelay()
    const source = locate(menuId)
    if (!source) throw new Error('菜单不存在')
    const { menu, siblings } = source
    const parentId = 'parentId' in data ? data.parentId : menu.parentId
    if (parentId != null && locate(parentId, [menu])) throw new Error('不能将菜单移到自身或其子菜单下')
    const destination = childrenOf(parentId)
    const updated = { ...menu, ...data, id: menu.id, parentId, children: menu.children }
    if (data.permissions) updated.permissions = [...data.permissions]
    const index = siblings.indexOf(menu)
    if (siblings === destination) {
      siblings[index] = updated
    } else {
      siblings.splice(index, 1)
      destination.push(updated)
    }
    return structuredClone(updated)
  }

  static async deleteMenus(ids: number[]): Promise<boolean> {
    await mockDelay()
    const targets = [...new Set(ids)].map(id => {
      const target = locate(id)
      if (!target) throw new Error('菜单不存在')
      if (target.menu.children?.length) throw new Error('菜单存在子菜单，无法删除')
      if (mockRoles.some(role => role.menus?.some(menuId => String(menuId) === String(id)))) {
        throw new Error('菜单已关联角色，无法删除')
      }
      return target
    })
    for (const { menu, siblings } of targets) siblings.splice(siblings.indexOf(menu), 1)
    return true
  }

  static deleteMenu(menuId: number): Promise<boolean> {
    return this.deleteMenus([menuId])
  }
}
