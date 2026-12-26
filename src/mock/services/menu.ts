/**
 * Mock菜单服务
 */

import { defaultMenuGrant, permissionsForRole } from './grants'
import type { MenuItem } from '@/types'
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


  // 获取用户菜单
  static async getUserMenus(): Promise<MenuItem[]> {
    await mockDelay()
    mockLog('获取当前用户菜单')

    const user = mockUsers.find(row => Number(row.id) === demoUserId())
    if (!user) return []
    const grants = (user.roles || []).flatMap(code => {
      const role = mockRoles.find(item => item.code === code)
      const permissions = permissionsForRole(code)
      if (role?.status === 'inactive' || (!role && !permissions.size)) return []
      return [{ code, permissions, menus: role?.menus && new Set(role.menus.map(String)) }]
    })
    function visible(rows: MenuItem[]): MenuItem[] {
      return rows.flatMap(row => {
        const granted = grants.some(role => role.menus
          ? role.menus.has(String(row.id))
          : defaultMenuGrant(role.code, row.permissions, role.permissions))
        const children = visible(row.children || [])
        if (!granted && !children.length) return []
        return [{ ...row, children: row.children ? children : undefined }]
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
