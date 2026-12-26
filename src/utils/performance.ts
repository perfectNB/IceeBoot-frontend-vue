export interface WebVitalsMetric {
  name: string
  value: number
  rating: 'good' | 'needs-improvement' | 'poor'
  delta: number
  id: string
}

const thresholds = {
  LCP: [2500, 4000],
  FID: [100, 300],
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
} as const

type MetricName = keyof typeof thresholds

function observe(type: string, callback: (entries: PerformanceEntry[]) => void) {
  if (typeof PerformanceObserver === 'undefined') return
  if (PerformanceObserver.supportedEntryTypes && !PerformanceObserver.supportedEntryTypes.includes(type)) return
  try {
    const observer = new PerformanceObserver(list => callback(list.getEntries()))
    observer.observe({ type, buffered: true })
    return observer
  } catch {
    // 部分浏览器支持 PerformanceObserver，但不支持某些指标。
    return undefined
  }
}

export function monitorWebVitals(callback: (metric: WebVitalsMetric) => void) {
  const sessionId = Date.now()
  const reported: Partial<Record<MetricName, number>> = {}
  function report(name: MetricName, value: number) {
    const previous = reported[name]
    if (value === previous || !Number.isFinite(value)) return
    const [good, poor] = thresholds[name]
    reported[name] = value
    callback({
      name,
      value,
      delta: value - (previous ?? 0),
      id: name.toLowerCase() + '-' + sessionId,
      rating: value <= good ? 'good' : value <= poor ? 'needs-improvement' : 'poor',
    })
  }

  // CLS 取变化最大的会话窗口。同一窗口最长五秒，连续两次位移间隔小于一秒。
  let windowStart = 0
  let lastShift = 0
  let windowScore = 0
  let maxScore = 0
  const observers = [
    observe('largest-contentful-paint', entries => {
      const last = entries[entries.length - 1]
      if (last) report('LCP', last.startTime)
    }),
    observe('first-input', entries => {
      const first = entries[0] as (PerformanceEntry & { processingStart: number }) | undefined
      if (first) report('FID', first.processingStart - first.startTime)
    }),
    observe('paint', entries => {
      const paint = entries.find(entry => entry.name === 'first-contentful-paint')
      if (paint) report('FCP', paint.startTime)
    }),
    observe('layout-shift', entries => {
      for (const entry of entries) {
        const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number }
        if (shift.hadRecentInput) continue
        if (windowScore === 0 || shift.startTime - lastShift >= 1000 || shift.startTime - windowStart >= 5000) {
          windowStart = shift.startTime
          windowScore = 0
        }
        windowScore += shift.value
        lastShift = shift.startTime
        maxScore = Math.max(maxScore, windowScore)
      }
      report('CLS', maxScore)
    }),
  ]
  return () => observers.forEach(observer => observer?.disconnect())
}

export function getPagePerformance() {
  const performance = window.performance
  const entry = performance?.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  const legacy = performance?.timing
  const timing = entry ?? legacy
  if (!timing) return null

  const start = entry?.startTime ?? legacy.navigationStart
  const domStart = entry?.responseEnd ?? legacy.domLoading
  const duration = (end: number, begin: number) => Math.max(0, end - begin)
  const navigationTypes: Record<string, number> = { navigate: 0, reload: 1, back_forward: 2 }
  return {
    dnsTime: duration(timing.domainLookupEnd, timing.domainLookupStart),
    tcpTime: duration(timing.connectEnd, timing.connectStart),
    requestTime: duration(timing.responseEnd, timing.requestStart),
    domParseTime: duration(timing.domComplete, domStart),
    whiteScreenTime: duration(timing.responseStart, start),
    domReadyTime: duration(timing.domContentLoadedEventEnd, start),
    loadCompleteTime: duration(timing.loadEventEnd, start),
    redirectCount: entry?.redirectCount ?? performance.navigation?.redirectCount ?? 0,
    navigationType: entry ? navigationTypes[entry.type] ?? 255 : performance.navigation?.type ?? 255,
  }
}

export function getResourcePerformance() {
  const resources = (window.performance?.getEntriesByType?.('resource') ?? []) as PerformanceResourceTiming[]
  return resources.map(resource => ({
    name: resource.name,
    type: resource.initiatorType,
    size: resource.transferSize || 0,
    duration: resource.duration,
    startTime: resource.startTime,
    dnsTime: resource.domainLookupEnd - resource.domainLookupStart,
    tcpTime: resource.connectEnd - resource.connectStart,
    requestTime: resource.responseEnd - resource.requestStart,
  }))
}

export function monitorLongTasks(callback: (task: PerformanceEntry) => void) {
  const observer = observe('longtask', entries => entries.forEach(callback))
  return () => observer?.disconnect()
}

export function initPerformanceMonitoring() {
  const stopVitals = monitorWebVitals(({ name, value, rating }) => {
    console.log('[Performance] ' + name, { value, rating })
  })
  const stopLongTasks = monitorLongTasks(({ duration, startTime }) => {
    console.warn('[Performance] Long task detected', { duration, startTime })
  })

  let timer: number | undefined
  function queueReport() {
    // loadEventEnd 在 load 回调返回后才会确定。只输出汇总，资源 URL 可能带签名。
    timer = window.setTimeout(() => {
      console.log('[Performance] Page Performance', getPagePerformance())
      const resources = window.performance?.getEntriesByType?.('resource') ?? []
      console.log('[Performance] Resource count', resources.length)
    }, 0)
  }
  if (document.readyState === 'complete') queueReport()
  else window.addEventListener('load', queueReport, { once: true })

  return () => {
    stopVitals()
    stopLongTasks()
    window.removeEventListener('load', queueReport)
    window.clearTimeout(timer)
  }
}
