import { ref, watch } from 'vue'
import type { ThemeMode } from '@/types'

// 主题状态
export const isDark = ref<boolean>(false)
let sessionPreference: ThemeMode | undefined
let darkPins = 0

// 应用主题到DOM
const applyTheme = (dark: boolean) => {
  const html = document.documentElement
  if (dark || darkPins > 0) {
    html.setAttribute('data-theme', 'dark')
    // 兼容 Element Plus 暗色主题
    html.classList.add('dark')
  } else {
    html.setAttribute('data-theme', 'light')
    html.classList.remove('dark')
  }
}

// 官网及其挂载到 body 的弹窗固定深色，不覆盖后台的偏好或系统主题。
export function pinDarkTheme() {
  darkPins++
  applyTheme(true)
  return () => {
    darkPins--
    applyTheme(isDark.value)
  }
}

// 监听主题变化
watch(isDark, (newValue) => {
  applyTheme(newValue)
}, { flush: 'sync' })

// 切换主题
export const toggleTheme = (): void => {
  setTheme(isDark.value ? 'light' : 'dark')
}

// 设置主题
export const setTheme = (theme: ThemeMode): void => {
  sessionPreference = theme
  isDark.value = theme === 'dark'
  applyTheme(isDark.value)
  try { localStorage.setItem('iceeboot-theme', theme) } catch { /* Theme still applies in memory. */ }
}

// 获取当前主题
export const getTheme = (): ThemeMode => {
  return isDark.value ? 'dark' : 'light'
}

function savedTheme(): ThemeMode | undefined {
  if (sessionPreference) return sessionPreference
  try {
    const stored = localStorage.getItem('iceeboot-theme')
    if (stored === 'light' || stored === 'dark') return stored
  } catch { /* Storage can be unavailable in privacy mode. */ }
}

// 初始化主题
export const initTheme = (): void => {
  const saved = savedTheme()
  if (saved === 'dark' || saved === 'light') {
    isDark.value = saved === 'dark'
  } else {
    // 默认跟随系统主题
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    isDark.value = prefersDark
  }
  applyTheme(isDark.value)
}

// 监听系统主题变化
export const watchSystemTheme = (): (() => void) => {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')

  const handleChange = (e: MediaQueryListEvent) => {
    // 只有在没有手动设置主题时才跟随系统
    const saved = savedTheme()
    if (!saved) {
      isDark.value = e.matches
    }
  }

  mediaQuery.addEventListener('change', handleChange)

  // 返回清理函数
  return () => {
    mediaQuery.removeEventListener('change', handleChange)
  }
}
