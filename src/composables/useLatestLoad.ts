import { onScopeDispose, ref } from 'vue'

/** Keep the latest search or page selection when requests finish out of order. */
export function useLatestLoad<T>(fetchData: () => Promise<T>, apply: (result: T) => void, onError: (error: unknown) => void) {
  const loading = ref(false)
  let revision = 0
  function invalidate() {
    revision++
    loading.value = false
  }
  onScopeDispose(invalidate, true)

  async function load() {
    const current = ++revision
    loading.value = true
    try {
      const result = await fetchData()
      if (revision === current) apply(result)
    } catch (error) {
      if (revision === current) onError(error)
    } finally {
      if (revision === current) loading.value = false
    }
  }
  return { loading, load, invalidate }
}
