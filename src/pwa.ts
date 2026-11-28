import { registerSW } from 'virtual:pwa-register'

export const setupPWA = () => {
  if (!('serviceWorker' in navigator)) return

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateSW(true)
    },
    onRegisteredSW(_swUrl: string, registration?: ServiceWorkerRegistration) {
      if (!registration) return
      const checkForUpdate = () => registration.update().catch(() => { /* Retry when online. */ })
      void checkForUpdate()
      window.setInterval(checkForUpdate, 60 * 60 * 1000)
    }
  })

  let refreshing = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return
    refreshing = true
    window.location.reload()
  })
}
