const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const ts = require('typescript')

const source = fs.readFileSync(path.resolve(__dirname, '../src/utils/performance.ts'), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })

function load(globals) {
  const context = { exports: {}, ...globals }
  vm.runInNewContext(outputText, context)
  return context.exports
}

test('paint reports first-contentful-paint once and CLS uses the worst session window', () => {
  const handlers = new Map()
  const disconnected = []
  class Observer {
    static supportedEntryTypes = ['paint', 'layout-shift', 'largest-contentful-paint']
    constructor(callback) { this.callback = callback }
    observe({ type, buffered }) {
      assert.equal(buffered, true)
      handlers.set(type, entries => this.callback({ getEntries: () => entries }))
      this.type = type
    }
    disconnect() { disconnected.push(this.type) }
  }
  const { monitorWebVitals } = load({ PerformanceObserver: Observer })
  const reports = []
  const stop = monitorWebVitals(metric => reports.push(metric))
  assert.equal(handlers.has('first-input'), false)
  handlers.get('paint')([{ name: 'first-paint', startTime: 80 }])
  handlers.get('paint')([{ name: 'first-contentful-paint', startTime: 125 }])
  handlers.get('layout-shift')([{ startTime: 0, value: 0.125 }, { startTime: 900, value: 0.125 }])
  handlers.get('layout-shift')([{ startTime: 2000, value: 0.125 }, { startTime: 2500, value: 0.5, hadRecentInput: true }])
  handlers.get('layout-shift')([{ startTime: 2800, value: 0.25 }])
  handlers.get('largest-contentful-paint')([])
  assert.deepEqual(reports.map(({ name, value, delta }) => [name, value, delta]), [
    ['FCP', 125, 125],
    ['CLS', 0.25, 0.25],
    ['CLS', 0.375, 0.125],
  ])
  assert.equal(reports[1].id, reports[2].id)
  stop()
  assert.equal(disconnected.length, handlers.size)
})

test('load report works after load, uses navigation timing and omits resource URLs', () => {
  const calls = []
  const timers = new Map()
  const performance = {
    getEntriesByType: type => type === 'resource'
      ? [{ name: 'https://example.test/download?signature=private' }]
      : [{ startTime: 0, type: 'reload', redirectCount: 1, domainLookupStart: 1, domainLookupEnd: 4,
        connectStart: 4, connectEnd: 9, requestStart: 10, responseStart: 20, responseEnd: 30,
        domComplete: 68, domContentLoadedEventEnd: 60, loadEventEnd: 70 }],
  }
  const window = {
    performance,
    setTimeout: cb => { timers.set(1, cb); return 1 },
    clearTimeout: id => timers.delete(id),
    removeEventListener() {},
  }
  const { initPerformanceMonitoring, getPagePerformance } = load({
    document: { readyState: 'complete' }, window, console: { log: (...args) => calls.push(args) },
  })
  const stop = initPerformanceMonitoring()
  timers.get(1)()
  assert.equal(getPagePerformance().loadCompleteTime, 70)
  assert.equal(getPagePerformance().navigationType, 1)
  assert.doesNotMatch(JSON.stringify(calls), /signature|private/)
  stop()
  assert.equal(timers.size, 0)
})
