import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { ElMessage } from 'element-plus'
import { firstAccessiblePage, menuPath, navigableMenus, resolveMenuPage } from './menu-routes'
import type { MenuItem } from '@/types'
import { setSEO, getSEOConfigByPath, getFullUrl } from '@/utils/seo'
import { t } from '@/locales/useAppI18n'

// 导入布局组件
const AdminLayout = () => import('@/layouts/AdminLayout.vue')

// 导入页面组件
const HomePage = () => import('@/pages/home/HomePage.vue')

const modules = import.meta.glob(['../pages/**/*.vue', '!../pages/**/components/**/*.vue'])

// 将菜单数据转换为路由配置
function menuToRoute(menu: MenuItem, parentPath = ''): RouteRecordRaw {
  const fullPath = menuPath(menu.path, parentPath)
  const routePath = parentPath && fullPath.startsWith(parentPath + '/')
    ? fullPath.slice(parentPath.length + 1)
    : fullPath === parentPath ? '' : fullPath

  const route: Partial<RouteRecordRaw> = {
    path: routePath,
    name: menu.name,
    meta: {
      title: menu.title,
      keepAlive: menu.keepAlive === true,
      icon: menu.icon,
      requiresAuth: menu.requiresAuth ?? true,
      permissions: menu.permissions,
    }
  }

  // 如果是外部链接，不设置组件
  if (menu.type === 'link') {
    route.meta!.link = menu.link
  } else if (menu.component) {
    // 设置组件
    const loader = resolveMenuPage(modules, menu.component)
    if (loader) {
      route.component = loader as RouteRecordRaw['component']
    } else {
      route.redirect = '/404'
    }
  }

  // 处理子菜单
  if (menu.children && menu.children.length > 0) {
    route.children = menu.children.filter(child => child.type !== 'link').map(child => menuToRoute(child, fullPath))

    if (!route.component) {
      route.redirect = firstAccessiblePage(menu.children, useUserStore().hasPermission, fullPath) || '/404'
    }
  }

  return route as RouteRecordRaw
}

// 动态路由是否已加载
const removeDynamicRoutes: (() => void)[] = []
let dynamicRoutesLoaded = false
let routeGeneration = 0
let pendingRoutes: Promise<void> | undefined
let firstMenuPath: string | null = null

// 重置动态路由状态（用于登出时清理）
export function resetDynamicRoutes(): void {
  routeGeneration++
  pendingRoutes = undefined
  dynamicRoutesLoaded = false
  firstMenuPath = null
  for (const remove of removeDynamicRoutes.splice(0).reverse()) remove()
}

// 生成动态路由并添加到路由器
async function loadDynamicRoutes(): Promise<void> {

  if (dynamicRoutesLoaded) return
  if (pendingRoutes) return pendingRoutes
  const generation = routeGeneration
  pendingRoutes = installRoutes(generation)
  try {
    await pendingRoutes
  } finally {
    if (generation === routeGeneration) pendingRoutes = undefined
  }
}

async function installRoutes(generation: number): Promise<void> {
  try {
    const userStore = useUserStore()
    let menus = userStore.user?.menus
    if (!menus) {
      const userInfo = await userStore.getUserInfo()
      menus = userInfo.menus || []
    }
    if (generation !== routeGeneration) return
    menus = navigableMenus(menus, userStore.hasPermission)
    firstMenuPath = firstAccessiblePage(menus, userStore.hasPermission, '', name => !!resolveMenuPage(modules, name))

    const getRootPath = (path: string): string => {
      const normalized = menuPath(path).replace(/^\/+/, '')
      const segment = normalized.split('/')[0] || ''
      return segment ? `/${segment}` : '/'
    }

    const ensureCommonRoutes = (layoutName: string) => {
      const profileName = `${layoutName}-profile-center`
      if (!router.getRoutes().some(route => route.name === profileName)) {
        removeDynamicRoutes.push(router.addRoute(layoutName, {
          path: 'profile-center',
          name: profileName,
          component: () => import('@/pages/self/ProfileCenter.vue'),
          meta: {
            title: 'router.profileCenter',
            requiresAuth: true,
            hideInMenu: true
          }
        }))
      }

      const messageName = `${layoutName}-message-center`
      if (!router.getRoutes().some(route => route.name === messageName)) {
        removeDynamicRoutes.push(router.addRoute(layoutName, {
          path: 'message-center',
          name: messageName,
          component: () => import('@/pages/self/MessageCenter.vue'),
          meta: {
            title: 'router.messageCenter',
            permissions: ['system:message:list:api'],
            requiresAuth: true,
            hideInMenu: true
          }
        }))
      }
    }

    const ensureLayoutRoute = (rootPath: string): string | null => {
      if (rootPath === '/') {
        return null
      }
      const existing = router.getRoutes().find(route => route.path === rootPath)
      if (existing?.name) {
        const existingName = String(existing.name)
        ensureCommonRoutes(existingName)
        return existingName
      }
      const segment = rootPath.replace(/^\/+/, '')
      const layoutName = `layout-${segment}`
      removeDynamicRoutes.push(router.addRoute({
        path: rootPath,
        name: layoutName,
        component: AdminLayout,
        meta: {
          title: segment,
          requiresAuth: true,
          layout: true
        }
      }))
      ensureCommonRoutes(layoutName)
      return layoutName
    }

    if (!firstMenuPath) {
      ensureLayoutRoute('/account')
      firstMenuPath = '/account/profile-center'
    }
    menus.forEach(menu => {
      if (menu.type === 'link') return
      const fullPath = menuPath(menu.path)
      const rootPath = getRootPath(fullPath)
      const layoutName = ensureLayoutRoute(rootPath)
      if (!layoutName) {
        removeDynamicRoutes.push(router.addRoute(menuToRoute(menu)))
        return
      }
      if (fullPath === rootPath && menu.children && menu.children.length > 0) {
        const landing = firstAccessiblePage(menu.children, userStore.hasPermission, rootPath, name => !!resolveMenuPage(modules, name))
        if (landing) removeDynamicRoutes.push(router.addRoute(layoutName, { path: '', redirect: landing }))
        menu.children.filter(child => child.type !== 'link').forEach(child => {
          removeDynamicRoutes.push(router.addRoute(layoutName, menuToRoute(child, rootPath)))
        })
      } else {
        removeDynamicRoutes.push(router.addRoute(layoutName, menuToRoute(menu, rootPath)))
      }
    })

    dynamicRoutesLoaded = true
  } catch (error) {
    if (generation === routeGeneration) resetDynamicRoutes()
    throw error
  }
}

// 基础路由（不需要动态生成的路由）
const baseRoutes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'Home',
    component: HomePage,
    meta: {
      title: 'router.home',
      requiresAuth: false
    }
  },

  {
    path: '/404',
    name: 'NotFound',
    component: () => import('@/pages/error/NotFound.vue'),
    meta: {
      title: 'router.notFound',
      requiresAuth: false,
      hideInMenu: true
    }
  }
]

// 初始路由（仅包含基础路由）
const routes: RouteRecordRaw[] = [
  ...baseRoutes
]

// 创建路由实例
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition
    } else {
      return { top: 0 }
    }
  }
})

// 路由守卫
router.beforeEach(async (to, from, next) => {
  const userStore = useUserStore()

  if (to.path.startsWith('/error=')) {
    let errorMessage = to.path.slice('/error='.length)
    try { errorMessage = decodeURIComponent(errorMessage) } catch { /* Keep malformed text readable. */ }
    next({ path: '/', query: { error: errorMessage } })
    return
  }

  // 设置页面标题
  if (to.meta.title) {
    const title = typeof to.meta.title === 'string' && to.meta.title.includes('.')
      ? t(to.meta.title)
      : to.meta.title
    document.title = `${title} - IceeBoot Admin`
  }


  const token = userStore.getToken()
  if (!token && to.path !== '/') {
    next({ path: '/', query: { redirect: to.fullPath } })
    return
  }

  if (token) {
    try {
      const wasLoaded = dynamicRoutesLoaded
      await loadDynamicRoutes()
      if (!wasLoaded) {
        next({ ...to, replace: true })
        return
      }
    } catch (error) {
      console.error('加载动态路由失败:', error)
      ElMessage.error(t('router.loadFailed'))
      if (to.path === '/') next()
      else next('/')
      return
    }
  }

  if (token && to.path === '/') {
    const redirect = to.query.redirect
    if (typeof redirect === 'string' && /^\/(?![\/\\])/.test(redirect)) {
      const target = router.resolve(redirect)
      if (target.path !== '/' && target.matched.length) { next(target.fullPath); return }
    }
    if (!firstMenuPath && userStore.user?.menus) {
      firstMenuPath = firstAccessiblePage(userStore.user.menus, userStore.hasPermission)
    }
    if (firstMenuPath) {
      next(firstMenuPath)
      return
    }
    next('/404')
    return
  }

  if (to.matched.length === 0) {
    next('/404')
    return
  }
  // 检查是否需要认证
  if (to.meta.requiresAuth) {
    if (!token) {
      ElMessage.warning(t('router.loginFirst'))
      next('/')
      return
    }

    // 如果有token但没有用户信息，尝试获取用户信息
    if (token && !userStore.user) {
      try {
        await userStore.getUserInfo()
      } catch (error) {
        console.error('获取用户信息失败:', error)
        next('/')
        return
      }
    }

    // 检查权限
    if (to.meta.permissions && Array.isArray(to.meta.permissions) && to.meta.permissions.length > 0) {
      const hasPermission = to.meta.permissions.some(permission =>
        userStore.hasPermission(permission)
      )

      if (!hasPermission) {
        ElMessage.error(t('router.noPermission'))
        next(firstMenuPath && to.path !== firstMenuPath ? firstMenuPath : '/404')
        return
      }
    }
  }

  next()
})

// SEO处理 - 仅对主页进行SEO优化
router.afterEach((to) => {
  // 只对主页进行SEO处理，其他页面不被搜索引擎收录
  if (to.path === '/') {
    const seoConfig = getSEOConfigByPath(to.path)
    const fullUrl = getFullUrl(to.path)

    setSEO({
      ...seoConfig,
      canonical: fullUrl,
      og: {
        ...seoConfig.og,
        url: fullUrl
      }
    })
  } else {
    // 其他页面设置为不被搜索引擎收录
    setSEO({
      robots: 'noindex,nofollow'
    })
  }
})

// 路由错误处理
router.onError((error) => {
  console.error('路由错误:', error)
  ElMessage.error(t('router.routeError'))
})

export default router

// 导出路由类型和工具函数
export type { RouteRecordRaw }
export { loadDynamicRoutes }
