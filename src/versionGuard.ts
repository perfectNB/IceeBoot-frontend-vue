declare const __APP_VERSION__: string

export const setupVersionGuard = () => {
  if (!import.meta.env.PROD) return
  if (typeof window === 'undefined') return

  const currentVersion = __APP_VERSION__
  let checking = false

  const check = async () => {
    if (checking) return
    checking = true
    try {
      const res = await fetch(import.meta.env.BASE_URL + 'version.json', { cache: 'no-store' })
      if (!res.ok) return
      const payload = (await res.json()) as { version?: string }
      const remoteVersion = payload?.version
      if (!remoteVersion || remoteVersion === currentVersion) return
      const url = new URL(window.location.href)
      if (url.searchParams.get('v') === remoteVersion) return

      if ('serviceWorker' in navigator) {
        const scope = new URL(import.meta.env.BASE_URL, window.location.origin).href
        const registration = await navigator.serviceWorker.getRegistration(scope)
        if (registration?.scope === scope) await registration.unregister()
      }

      url.searchParams.set('v', remoteVersion)
      window.location.replace(url.toString())
    } catch {
      // 离线时等待下一次检查。
    } finally {
      checking = false
    }
  }

  void check()
  window.setInterval(() => void check(), 5 * 60 * 1000)
}

