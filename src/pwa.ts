export const setupPWA = () => {
  if (!('serviceWorker' in navigator)) return
  // A waiting worker activates after the open tabs finish using this version.
  void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {
    // Registration can be retried on the next visit.
  })
}
