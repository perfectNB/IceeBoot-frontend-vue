const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const routes = { SKILL: 'skills', TOOL: 'tools', MCP: 'mcps', SANDBOX: 'sandbox-templates', KNOWLEDGE: 'knowledge' }
const clean = (value) => JSON.parse(JSON.stringify(value))
function apiWithMock(respond) {
  const calls = []
  const request = Object.fromEntries(['get', 'post', 'put', 'delete', 'download'].map((method) => [method, async (url, body, config) => {
    calls.push({ method, url, body: body && clean(body) })
    return respond(method, url, body, config)
  }]))
  const source = fs.readFileSync(path.join(__dirname, '../src/api/agentConsole.ts'), 'utf8')
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  request.stream = async (url, data, emit, signal, method) => {
    calls.push({ method, url })
    return respond(method, url, emit, signal)
  }
  const context = { exports: {}, FormData, crypto: require('node:crypto').webcrypto,
    setTimeout: callback => callback(), require: (name) => {
    if (name === '@/config/mock') return { isMockEnabled: () => false }
    if (name === '@/mock/services/agentConsole') return {}
    assert.equal(name, '@/utils/request')
    return { request }
  } }
  vm.runInNewContext(compiled, context)
  return { api: context.exports.agentConsole, calls }
}
const resources = {
  SKILL: { content: 'analyze data', resources: { 'guide.txt': 'reference' }, toolIds: [8] },
  TOOL: { kind: 'HTTP', url: 'https://example.invalid', method: 'POST', headers: {}, inputSchema: { type: 'object' }, script: '', projectApi: false, permissionCode: '' },
  MCP: { url: 'https://example.invalid/mcp', headers: { Authorization: '********' }, allowedTools: ['search'] },
  SANDBOX: { templateId: 'python-template', timeoutSeconds: 600 },
  KNOWLEDGE: { kind: 'HTTP', url: 'https://example.invalid/retrieve', method: 'POST', headers: {}, inputSchema: { type: 'object' }, script: '', projectApi: false, permissionCode: '' },
}
const field = { SKILL: 'skill', TOOL: 'tool', MCP: 'mcp', SANDBOX: 'sandbox', KNOWLEDGE: 'tool' }
for (const [kind, route] of Object.entries(routes)) {
  test(`${kind} uses its typed list/create/update/delete endpoints`, async () => {
    const base = { id: 7, name: 'resource', code: 'resource', description: '', enabled: true }
    const flat = { ...base, ...resources[kind] }
    const { api, calls } = apiWithMock((method, url, body) => method === 'get' ? [flat] : body)
    const listed = await api.capabilities(kind)
    assert.equal(listed[0].kind, kind)
    assert.deepEqual(clean(listed[0][field[kind]]), resources[kind])
    await api.saveCapability(listed[0])
    assert.equal(calls.at(-1).method, 'put')
    assert.equal(calls.at(-1).url, `/api/v1/agent-console/${route}`)
    assert.deepEqual(calls.at(-1).body, flat)
    const creating = clean(listed[0])
    delete creating.id
    await api.saveCapability(creating)
    assert.equal(calls.at(-1).method, 'post')
    await api.deleteCapability(7, kind)
    assert.equal(calls.at(-1).method, 'delete')
    assert.equal(calls.at(-1).url, `/api/v1/agent-console/${route}/7`)
  })
}
test('agent bindings aggregate all five resource catalogs', async () => {
  const { api, calls } = apiWithMock((method, url) => {
    const kind = Object.keys(routes).find((key) => url.endsWith('/' + routes[key]))
    return [{ id: 1, name: kind, code: kind, description: '', enabled: true, ...resources[kind] }]
  })
  const result = await api.capabilities()
  assert.equal(result.length, 5)
  assert.deepEqual(clean(result.map((value) => value.kind)).sort(), Object.keys(routes).sort())
  assert.equal(calls.length, 5)
  assert.ok(calls.every((call) => !call.url.includes('/capabilities')))
})
test('model and agent edits use PUT while new records use POST', async () => {
  const { api, calls } = apiWithMock((method, url, body) => body)
  await api.saveModel({ id: 1, name: 'model' })
  assert.equal(calls.at(-1).method, 'put')
  await api.saveModel({ name: 'model' })
  assert.equal(calls.at(-1).method, 'post')
  await api.saveAgent({ id: 2, name: 'agent' })
  assert.equal(calls.at(-1).method, 'put')
  await api.saveAgent({ name: 'agent' })
  assert.equal(calls.at(-1).method, 'post')
})
test('legacy model records with null generation remain editable', async () => {
  const { api } = apiWithMock(() => [{ id: 1, generation: null }])
  const models = await api.models()
  assert.deepEqual(clean(models[0].generation), { extra: {} })
})

test('operations expose quota, cancellation and server-side secret rotation without accepting keys', async () => {
  const { api, calls } = apiWithMock(() => ({}))
  await api.quota()
  assert.equal(calls.at(-1).url, '/api/v1/agent-console/quota')
  assert.equal(calls.at(-1).method, 'get')
  await api.cancelRun('run/with space')
  assert.equal(calls.at(-1).url, '/api/v1/agent-console/runs/run%2Fwith%20space/cancel')
  assert.equal(calls.at(-1).method, 'post')
  await api.rotateSecrets()
  assert.equal(calls.at(-1).url, '/api/v1/agent-console/secrets/rotate')
  assert.equal(calls.at(-1).method, 'post')
  assert.equal(calls.at(-1).body, undefined)
})

test('conversation endpoints scope histories by agent/session and retain sessionId on invoke', async () => {
  const { api, calls } = apiWithMock(() => [])
  await api.sessions(7, 50)
  await api.createSession(7, 'hello')
  await api.messages(7, 'thread_1', 30)
  await api.invoke('chat', 'next question', 'thread_1')
  assert.deepEqual(clean(calls), [
    {method:'get',url:'/api/v1/agent-console/agents/7/sessions',body:{offset:50}},
    {method:'post',url:'/api/v1/agent-console/agents/7/sessions',body:{title:'hello'}},
    {method:'get',url:'/api/v1/agent-console/agents/7/sessions/thread_1/messages',body:{beforeId:30}},
    {method:'post',url:'/api/v1/agent-console/agents/by-code/chat/invoke',body:{input:'next question',sessionId:'thread_1'}},
  ])
})

test('skill import uses multipart upload and JSON preview/commit contracts', async () => {
  const requests = []
  const { api } = apiWithMock((method, url, body, config) => { requests.push({ method, url, body, config }); return [] })
  const file = new File(['zip'], 'skills.zip', { type: 'application/zip' })
  await api.previewSkillArchive(file)
  assert.equal(requests[0].body.get('file').name, 'skills.zip')
  assert.equal(requests[0].config.headers['Content-Type'], undefined)
  assert.equal(requests[0].config.skipErrorMessage, true)
  assert.equal(requests[0].url, '/api/v1/agent-console/skills/import/archive')
  await api.previewGithubSkills({ url: 'https://github.com/owner/repo', ref: 'v1', path: 'skills/pdf' })
  assert.equal(requests[1].url, '/api/v1/agent-console/skills/import/github')
  assert.deepEqual(clean(requests[1].body), { url: 'https://github.com/owner/repo', ref: 'v1', path: 'skills/pdf' })
  await api.importSkills([{ code: 'pdf', content: '# PDF', resources: {} }])
  assert.equal(requests[2].url, '/api/v1/agent-console/skills/import')
  assert.equal(requests[2].body.skills[0].code, 'pdf')
})

test('workbench APIs preserve method, session scope and encoded identifiers', async () => {
  const { api, calls } = apiWithMock(() => ({}))
  await api.preflight(7)
  assert.equal(calls.at(-1).method, 'post')
  assert.equal(calls.at(-1).url, '/api/v1/agent-console/agents/7/preflight')
  await api.releaseDiff(7, 'old', 'new')
  assert.equal(calls.at(-1).method, 'get')
  assert.deepEqual(calls.at(-1).body, { from: 'old', to: 'new' })
  await api.rollback(7, 'release/a')
  assert.equal(calls.at(-1).url, '/api/v1/agent-console/agents/7/releases/release%2Fa/rollback')
  await api.files(7, 'session/a', 'run')
  assert.equal(calls.at(-1).url, '/api/v1/agent-console/agents/7/sessions/session%2Fa/files')
  assert.deepEqual(calls.at(-1).body, { runId: 'run' })
  await api.downloadFile(7, 'session', 'file/a')
  assert.equal(calls.at(-1).method, 'download')
  assert.equal(calls.at(-1).url, '/api/v1/agent-console/agents/7/sessions/session/files/file%2Fa')
  await api.recover(7, 'session', 'failed/a')
  assert.equal(calls.at(-1).method, 'post')
  assert.equal(calls.at(-1).url, '/api/v1/agent-console/agents/7/sessions/session/runs/failed%2Fa/recovery')
})

test('schedule APIs preserve request methods, task identifiers and pagination contracts', async () => {
  const { api, calls } = apiWithMock(() => [])
  const value = { name: 'daily', agentCode: 'report', input: 'summarize', scheduleType: 'CRON', cronExpression: '0 0 9 ? * *', zoneId: 'Asia/Shanghai', enabled: true }
  await api.schedules()
  await api.createSchedule(value)
  await api.updateSchedule(12, value)
  await api.setScheduleEnabled(12, false)
  await api.scheduleExecutions(12, 50)
  await api.deleteSchedule(12)
  assert.deepEqual(clean(calls), [
    { method: 'get', url: '/api/v1/agent-console/schedules' },
    { method: 'post', url: '/api/v1/agent-console/schedules', body: value },
    { method: 'put', url: '/api/v1/agent-console/schedules', body: { ...value, id: 12 } },
    { method: 'put', url: '/api/v1/agent-console/schedules/12/enabled', body: { enabled: false } },
    { method: 'get', url: '/api/v1/agent-console/schedules/12/executions', body: { offset: 50 } },
    { method: 'delete', url: '/api/v1/agent-console/schedules/12' },
  ])
})

test('agent directory renders while models are pending and fetches only the active capability tab', async () => {
  const vue = require('vue')
  const calls = []
  let resolveModels, mount
  const models = new Promise(resolve => { resolveModels = resolve })
  const api = {
    agents: async () => { calls.push('agents'); return [{ draft: { name: '助手' } }] },
    models: () => { calls.push('models'); return models },
    capabilities: async kind => { calls.push(kind); return [{ enabled: true, id: 5 }] },
  }
  const script = fs.readFileSync(path.join(__dirname, '../src/pages/admin/agent-console/HarnessAgents.vue'), 'utf8')
    .match(/<script setup lang="ts">([\s\S]+?)<\/script>/)[1]
  const source = script + '\nexport const state = { agents, loading, edit, section, options, modelState }'
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const context = { exports: {}, require(name) {
    if (name === 'vue') return { ...vue, onMounted: callback => { mount = callback } }
    if (name === '@/api/agentConsole') return { agentConsole: api }
    return {}
  } }
  const scope = vue.effectScope()
  try {
    scope.run(() => vm.runInNewContext(compiled, context))
    const state = context.exports.state
    mount()
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(calls, ['agents', 'models'])
    assert.equal(state.loading.value, false)
    assert.equal(state.agents.value[0].draft.name, '助手')
    assert.equal(state.modelState.value, 'loading')
    await state.edit()
    for (const tab of ['skills', 'tools', 'skills']) {
      state.section.value = tab
      await new Promise(resolve => setImmediate(resolve))
    }
    assert.deepEqual(calls, ['agents', 'models', 'SKILL', 'TOOL'])
    assert.equal(state.options('SKILL')[0].id, 5)
    resolveModels([])
  } finally {
    scope.stop()
  }
})

test('usage overview requests the selected period and preserves provider totals', async () => {
  const response = { updatedAt: '2026-11-01T00:05:00', models: [{ label: 'example', cachedTokens: null }], days: [] }
  const { api, calls } = apiWithMock(() => response)
  for (const period of ['TODAY', 'MONTH', 'ALL']) {
    assert.deepEqual(await api.usageOverview(period), response)
    assert.deepEqual(calls.at(-1), { method: 'get', url: '/api/v1/agent-console/usage', body: { period } })
  }
})

test('提交重试沿用请求号，断线仅按游标读取，重复事件不重复渲染', async () => {
  const ids = []
  const events = []
  const { api, calls } = apiWithMock((method, url, payload) => {
    if (method === 'post') {
      ids.push(payload.requestId)
      if (ids.length === 1) throw Object.assign(new Error('断网'), { code: 'ERR_NETWORK' })
      return { runId: 'run-1' }
    }
    assert.equal(method, 'GET')
    payload({ type: 'TEXT_DELTA', sequence: 1 })
    if (url.endsWith('after=0')) throw new Error('连接断开')
    payload({ type: 'RUN_FINISHED', sequence: 2 })
  })
  await api.invokeStream('chat', '你好', 'session', event => events.push(event.sequence))
  assert.match(ids[0], /^[a-f0-9]{32}$/)
  assert.deepEqual(ids, [ids[0], ids[0]])
  assert.deepEqual(events, [1, 2])
  assert.deepEqual(calls.slice(2).map(row => row.url), [
    '/api/v1/agents/chat/runs/run-1/events?after=0',
    '/api/v1/agents/chat/runs/run-1/events?after=1',
  ])
})

test('提交被拒绝不重试，取消只请求当前智能体和执行编号', async () => {
  const { api, calls } = apiWithMock((_method, url) => {
    if (url.endsWith('/runs')) throw new Error('权限不足')
  })
  await assert.rejects(api.invokeStream('chat', '输入', 'session', () => {}), /权限不足/)
  assert.equal(calls.length, 1)
  await api.stopJob('chat', 'r1')
  assert.equal(calls[1].url, '/api/v1/agents/chat/runs/r1/cancel')
  assert.equal(calls[1].method, 'post')
})

test('实例查询和释放走独立的受控路径，沙箱模板保留续期、空闲和按需策略', async () => {
  const sandbox = { templateId: 'python', timeoutSeconds: 300, idleSeconds: 90, maxLifetimeSeconds: 3600, lazyStart: true }
  const { api, calls } = apiWithMock((_method, url, body) => {
    if (url.endsWith('/release')) return true
    if (url.endsWith('/sandbox-instances')) return [{ id: 'instance/1', status: 'IDLE', reuseCount: 4 }]
    if (body) return body
    return [{ name: '沙箱', id: 3, enabled: true, code: 'python', ...sandbox }]
  })
  const instances = await api.sandboxInstances()
  assert.equal(instances[0].reuseCount, 4)
  assert.equal(await api.releaseSandbox(instances[0].id), true)
  assert.equal(calls[0].method, 'get')
  assert.equal(calls[0].url, '/api/v1/agent-console/sandbox-instances')
  assert.equal(calls[1].method, 'post')
  assert.equal(calls[1].url, '/api/v1/agent-console/sandbox-instances/instance%2F1/release')
  const [row] = await api.capabilities('SANDBOX')
  assert.deepEqual(clean(row.sandbox), sandbox)
  await api.saveCapability(row)
  assert.equal(calls.at(-1).body.maxLifetimeSeconds, 3600)
})

test('游标失效时按执行编号读取终态，不提交或重跑任务', async () => {
  const receipt = { runId: 'old/1', sessionId: 'session', lastSequence: 100, output: '已完成', status: 'SUCCEEDED' }
  const { api, calls } = apiWithMock(method => {
    if (method === 'GET') throw Object.assign(new Error('游标失效'), { status: 410 })
    return receipt
  })
  const recovered = []
  await api.resumeRun('chat', receipt.runId, assert.fail, undefined, undefined, value => recovered.push(value))
  assert.deepEqual(recovered, [receipt])
  assert.deepEqual(calls.map(row => row.url), [
    '/api/v1/agents/chat/runs/old%2F1/events?after=0',
    '/api/v1/agents/chat/runs/old%2F1',
  ])
})

test('排队心跳不会占用游标，收到首条真实事件后从下一条继续', async () => {
  const { api, calls } = apiWithMock((method, url, emit) => {
    if (method === 'post') return { status: 'QUEUED', queuePosition: 3, runId: 'q', sessionId: 'session' }
    if (url.endsWith('after=0')) {
      emit({ type: 'HEARTBEAT', status: 'QUEUED', sequence: 0 })
      emit({ type: 'RUN_STARTED', sequence: 1 })
      throw new Error('断网')
    }
    emit({ type: 'RUN_FINISHED', sequence: 2 })
  })
  const events = []
  const queue = []
  await api.invokeStream('chat', '输入', 'session', row => events.push(row.type), undefined, [], undefined,
    undefined, receipt => queue.push(receipt.queuePosition))
  assert.deepEqual(queue, [3])
  assert.deepEqual(events, ['HEARTBEAT', 'RUN_STARTED', 'RUN_FINISHED'])
  assert.equal(calls.at(-1).url, '/api/v1/agents/chat/runs/q/events?after=1')
  assert.equal(calls.filter(call => call.method === 'post').length, 1)
})

test('instance drawer releases only idle rows with permission and clears timers on unmount', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/admin/agent-console/components/SandboxInstances.vue'), 'utf8')
    .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1] + '\nexport const state = { open, instances, release, idleCount }'
  const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  let unmount, canRelease = false, timers = 0
  const released = []
  const now = Date.now()
  const active = { id: 'busy', status: 'ACTIVE', expiresAt: now + 40000 }
  const idle = { id: 'idle', status: 'IDLE', idleUntil: now + 30000, expiresAt: now + 40000 }
  const context = {
    exports: {},
    setInterval: () => ++timers,
    clearInterval: () => --timers,
    require(name) {
      if (name === 'vue') return { ...require('vue'), onBeforeUnmount: fn => { unmount = fn } }
      if (name === 'element-plus') return { ElMessageBox: { confirm: async () => true }, ElMessage: { success: () => {} } }
      if (name === '@/utils/permission') return { hasPermission: key => key === 'ai:sandbox:instances:api' || canRelease }
      if (name === '@/api/agentConsole') return { agentConsole: {
        sandboxInstances: async () => [active, idle].filter(row => !released.includes(row.id)),
        releaseSandbox: async id => { released.push(id); return true },
      } }
      throw Error(name)
    },
  }
  vm.runInNewContext(script, context)
  const { state } = context.exports
  state.open()
  await new Promise(setImmediate)
  assert.equal(timers, 1)
  assert.equal(state.idleCount.value, 1)
  await state.release(idle)
  canRelease = true
  await state.release(active)
  assert.deepEqual(released, [])
  await state.release(idle)
  assert.deepEqual(released, ['idle'])
  assert.equal(state.idleCount.value, 0)
  unmount()
  assert.equal(timers, 0)
  assert.equal(state.instances.value.length, 0)
})
