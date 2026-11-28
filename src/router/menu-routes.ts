import type { MenuItem } from '@/types'

export function validExternalLink(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try { return ['https:', 'http:'].includes(new URL(value).protocol) }
  catch { return false }
}


export function menuPath(path: string, parent = ''): string {
  return path.startsWith('/') ? path : `${parent}/${path}`.replace(/\/{2,}/g, '/')
}

// Existing menus store either a short component name or a path relative to pages.
export function resolveMenuPage<T>(pages: Record<string, T>, name: string): T | undefined {
  const suffix = name.replace(/^\/+/, '') + '.vue'
  const exact = pages['../pages/' + suffix]
  if (exact) return exact
  const matches = Object.keys(pages).filter(key => key.endsWith('/' + suffix))
  if (matches.length === 1) return pages[matches[0]!]
  console.warn(matches.length ? '菜单组件重名，请使用完整路径' : '未找到菜单组件', name)
}

export function firstAccessiblePage(menus: MenuItem[], can: (code: string) => boolean, parent = '', available: (name: string) => boolean = () => true): string | null {
  for (const menu of menus) {
    if (menu.hidden || menu.type !== 'menu' || (menu.permissions?.length && !menu.permissions.some(can))) continue
    const path = menuPath(menu.path, parent)
    const child = menu.children?.length && firstAccessiblePage(menu.children, can, path, available)
    if (child) return child
    if (menu.component && menu.path && available(menu.component)) return path
  }
  return null
}

export function navigableMenus(menus: MenuItem[], can: (code: string) => boolean): MenuItem[] {
  return menus.flatMap(menu => {
    if (menu.permissions?.length && !menu.permissions.some(can)) return []
    if (menu.type === 'link') return validExternalLink(menu.link) ? [menu] : []
    if (menu.type !== 'menu') return []
    const children = menu.children?.length ? navigableMenus(menu.children, can) : undefined
    return children?.length || menu.component ? [{ ...menu, children }] : []
  })
}
