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
  SANDBOX: { provider: 'e2b-compatible', templateId: 'python-template', timeoutSeconds: 600 },
  KNOWLEDGE: { kind: 'HTTP', url: 'https://example.invalid/retrieve', method: 'POST', headers: {}, inputSchema: { type: 'object' }, script: '', projectApi: false, permissionCode: '' },
}
const field = { SKILL: 'skill', TOOL: 'tool', MCP: 'mcp', SANDBOX: 'sandbox', KNOWLEDGE: 'tool' }
for (const [kind, route] of Object.entries(routes)) {
  test(`${kind} uses its typed list/create/update/delete endpoints`, async () => {
    const base = { id: 7, name: 'resource', code: 'resource', description: '', enabled: true }
    const flat = { ...base, ...resources[kind] }
    const { api, calls } = apiWithMock((method, url, body) => method === 'get' ? [flat] : body)
    const listed = await api.getCapabilities(kind)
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
test('sandbox templates created before provider selection default to Aliyun', async () => {
  const { api } = apiWithMock(() => [{ templateId: 'existing', timeoutSeconds: 600 }])
  const [template] = await api.getCapabilities('SANDBOX')
  assert.equal(template.sandbox.provider, 'aliyun-e2b')
})

test('agent bindings aggregate all five resource catalogs', async () => {
  const { api, calls } = apiWithMock((method, url) => {
    const kind = Object.keys(routes).find((key) => url.endsWith('/' + routes[key]))
    return [{ id: 1, name: kind, code: kind, description: '', enabled: true, ...resources[kind] }]
  })
  const result = await api.getCapabilities()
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
  const query = { pageNum: 2, pageSize: 20, keyword: 'agent', published: false }
  await api.getAgentPage(query)
  assert.deepEqual(clean(calls.at(-1)), { method: 'get', url: '/api/v1/agent-console/agents', body: query })
  await api.getAgentOptions()
  assert.deepEqual(clean(calls.at(-1).body), { view: 'options' })
  await api.saveAgent({ id: 2, name: 'agent' })
  assert.equal(calls.at(-1).method, 'put')
  const options = { draftRevision: 3, privatePolicy: { revision: 1, prompt: 'remember' } }
  await api.saveAgent({ id: 2 }, options)
  assert.deepEqual(clean(calls.at(-1)), { method: 'put', url: '/api/v1/agent-console/agents', body: { id: 2, ...options } })
  await api.publish(2, { draftRevision: 4, activeReleaseId: 'v1', draft: { prompt: 'private' } })
  assert.deepEqual(clean(calls.at(-1)), { method: 'post', url: '/api/v1/agent-console/agents/2/publish', body: { draftRevision: 4, activeReleaseId: 'v1' } })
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

test('skill pickers request metadata and editing fetches the full skill by id', async () => {
  const base = { id: 7, code: 'demo', name: 'Demo', description: 'Example', enabled: true }
  const { api, calls } = apiWithMock((_method, url) =>
    url.endsWith('/7') ? { ...base, ...resources.SKILL } : [base])
  assert.deepEqual(clean(await api.getCapabilityCatalog('SKILL')), [{ ...base, kind: 'SKILL' }])
  assert.deepEqual(clean((await api.getSkill(7)).skill), resources.SKILL)
  assert.deepEqual(calls, [
    { method: 'get', url: '/api/v1/agent-console/skills', body: { view: 'summary' } },
    { method: 'get', url: '/api/v1/agent-console/skills/7', body: undefined },
  ])
})

test('agent directory renders while models are pending and fetches only the active capability tab', async () => {
  const vue = require('vue')
  const calls = []
  let resolveModels, mount
  const models = new Promise(resolve => { resolveModels = resolve })
  const api = {
    getAgentPage: async query => {
      assert.equal(query.pageNum, 1)
      calls.push('agents')
      return { records: [{ draft: { name: '助手' } }], total: 1, pages: 1 }
    },
    getModels: () => { calls.push('models'); return models },
    getCapabilityCatalog: async kind => { calls.push(kind); return [{ enabled: true, id: 5 }] },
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
  const sandbox = { provider: 'e2b-compatible', templateId: 'python', timeoutSeconds: 300, idleSeconds: 90, maxLifetimeSeconds: 3600, lazyStart: true }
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
  const [row] = await api.getCapabilities('SANDBOX')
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

test('instance list filters by connection, releases only idle rows with permission and clears timers on unmount', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/admin/agent-console/components/SandboxInstances.vue'), 'utf8')
    .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1] + '\nexport const state = { instances, release, idleCount, filtered, keyword }'
  const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  let mount, unmount, canRelease = false, timers = 0
  const released = []
  const now = Date.now()
  const active = { id: 'busy', provider: 'team-one', status: 'ACTIVE', expiresAt: now + 40000 }
  const idle = { id: 'idle', provider: 'team-two', status: 'IDLE', idleUntil: now + 30000, expiresAt: now + 40000 }
  const context = {
    exports: {},
    setInterval: () => ++timers,
    clearInterval: () => --timers,
    require(name) {
      if (name === 'vue') return { ...require('vue'), onMounted: fn => { mount = fn }, onBeforeUnmount: fn => { unmount = fn } }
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
  mount()
  await new Promise(setImmediate)
  assert.equal(timers, 1)
  assert.equal(state.idleCount.value, 1)
  state.keyword.value = 'team-two'
  assert.deepEqual(clean(state.filtered.value), [idle])
  state.keyword.value = ''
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

// 本地文档库和远程知识检索共用列表，禁止把隐藏的认证配置发到本地库。
test('local knowledge base strips HTTP settings and binds document CRUD to the correct library', async () => {
  const base = { id: 8, name: '资料库', code: 'docs', description: '手册', enabled: true, kind: 'LOCAL' }
  const { api, calls } = apiWithMock((method, url, body) => {
    if (method === 'get' && url.endsWith('/knowledge')) return [base]
    return body
  })
  const [row] = await api.getCapabilities('KNOWLEDGE')
  assert.equal(row.tool.kind, 'LOCAL')
  row.tool.headers.Authorization = 'discard-me'
  await api.saveCapability(row)
  assert.deepEqual(calls.at(-1).body, base)
  const input = { name: '帮助.md', content: '恢复密码' }
  await api.documents(8)
  await api.document(8, 32)
  await api.addDocument(8, input)
  await api.editDocument(8, 32, input)
  await api.searchKnowledge(8, '密码')
  await api.removeDocument(8, 32)
  const root = '/api/v1/agent-console/knowledge/8'
  assert.deepEqual(calls.slice(-6), [
    { method: 'get', url: root + '/documents', body: undefined },
    { method: 'get', url: root + '/documents/32', body: undefined },
    { method: 'post', url: root + '/documents', body: input },
    { method: 'put', url: root + '/documents', body: { ...input, id: 32 } },
    { method: 'post', url: root + '/search', body: { query: '密码', limit: 5 } },
    { method: 'delete', url: root + '/documents/32', body: undefined },
  ])
})

// 关键词、游标与人工回复不进入 URL。
test('recall and human interactions use encoded owner paths and separate request bodies', async () => {
  const { api, calls } = apiWithMock((method, url, body) => body)
  const draft = { id: 7, askHumanEnabled: true, confirmTools: ['search', 'files__save'] }
  const history = { scope: 'HISTORY', query: '上周', cursor: 'abc', messageId: '123' }
  const memory = { scope: 'MEMORY', query: '昵称' }
  await api.saveAgent(draft)
  await api.recall(7, 'a/b', history)
  await api.recall(7, 'a/b', memory)
  await api.interactions('a/b', 'r+s')
  await api.reply('a/b', 'r+s', 'q/1', { answer: '好的' })
  await api.reply('a/b', 'r+s', 'c/2', { approved: false })
  const recall = '/api/v1/agent-console/agents/7/sessions/a%2Fb/recall'
  const inbox = '/api/v1/agents/a%2Fb/runs/r%2Bs/interactions'
  assert.deepEqual(calls, [
    { method: 'put', url: '/api/v1/agent-console/agents', body: draft },
    { method: 'post', url: recall, body: history },
    { method: 'post', url: recall, body: memory },
    { method: 'get', url: inbox, body: {} },
    { method: 'post', url: inbox + '/q%2F1/reply', body: { answer: '好的' } },
    { method: 'post', url: inbox + '/c%2F2/reply', body: { approved: false } },
  ])
})

// 在独立上下文运行弹窗和待办面板，支持模拟工具选择的双向绑定。
function workbenchPanel(name, keys, props, api, permitted = () => true, emit = () => {}) {
  const vue = require('vue')
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/admin/agent-console/components', name + '.vue'), 'utf8')
    .match(/<script setup lang="ts">([\s\S]+?)<\/script>/)[1]
  const script = ts.transpileModule(source + '\nexport const state={' + keys + '}', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  let stop, mount, cleared = false
  const scope = vue.effectScope()
  const ctx = {
    exports: {}, URL, TextDecoder, defineProps: () => props, defineEmits: () => emit,
    setInterval: () => 43, clearInterval: id => { if (id === 43) cleared = true },
    require(name) {
      if (name === 'vue') return { ...vue, onMounted: f => { mount = f }, onBeforeUnmount: f => { stop = f } }
      if (name === '@/api/agentConsole') return { agentConsole: api }
      if (name === '@/utils/permission') return { hasPermission: permitted }
      if (name === 'element-plus') return { ElMessage: { success() {}, warning() {} }, ElMessageBox: { confirm: async () => {} } }
      throw Error(name)
    },
  }
  scope.run(() => vm.runInNewContext(script, ctx))
  return { state: ctx.exports.state, mount: () => mount(), stop: () => { stop(); scope.stop(); return cleared } }
}

// 会话切换、范围切换和继续读取不能混用游标。
test('recall discards stale pages, reads long originals and clears them on close', async () => {
  let delayed
  const requests = []
  const api = {
    recall: async (agent, session, request) => {
      assert.equal(agent, 7)
      assert.equal(session, 's')
      requests.push(clean(request))
      if (request.query === '旧') return new Promise(resolve => { delayed = resolve })
      if (request.messageId && request.cursor) return { items: [{ text: 'B' }] }
      if (request.messageId) return { items: [{ text: 'A' }], nextCursor: 'body' }
      if (request.cursor) return { items: [{ text: 'page 2' }] }
      return { items: [{ text: 'page 1' }], nextCursor: 'list' }
    },
  }
  const panel = workbenchPanel('AgentRecall', 'visible,query,results,scope,search,invalidate,nextCursor,readOriginal,detail,closeDetail,clear',
    { agentId: 7, sessionId: 's' }, api)
  const s = panel.state
  s.visible.value = true
  s.query.value = '旧'
  const old = s.search()
  s.invalidate()
  s.query.value = '新'
  await s.search()
  delayed({ items: [{ text: 'old' }] })
  await old
  assert.equal(s.results.value[0].text, 'page 1')
  await s.readOriginal('m')
  await s.readOriginal('m')
  assert.equal(s.detail.value, 'AB')
  s.closeDetail()
  await s.search(true)
  assert.equal(s.results.value.length, 2)
  assert.deepEqual(requests.map(row => row.cursor), [undefined, undefined, undefined, 'body', 'list'])
  s.scope.value = 'MEMORY'
  s.invalidate()
  await s.readOriginal('m')
  assert.equal(requests.length, 5)
  s.clear()
  assert.equal(s.results.value.length, 0)
  assert.equal(s.query.value, '')
  panel.stop()
})

// 已过期、其他执行、无答复权限及提交中的待办都不能放行。
test('human interaction filters by root task, rejects expired or duplicate answers and clears timer', async () => {
  const pending = { status: 'PENDING', runId: 'r', expiresAt: Date.now() + 30000 }
  const rows = [
    { ...pending, id: 'q', kind: 'QUESTION' },
    { ...pending, id: 'a', kind: 'CONFIRM' },
    { ...pending, id: 'old', kind: 'CONFIRM', expiresAt: 1 },
    { ...pending, id: 'other', kind: 'CONFIRM', runId: 'other' },
    { ...pending, id: 'done', kind: 'CONFIRM', status: 'APPROVED' },
  ]
  const replies = []
  const api = {
    interactions: async () => rows,
    reply: async (code, runId, id, reply) => {
      replies.push([code, runId, id, clean(reply)])
      rows.find(item => item.id === id).status = 'ANSWERED'
      return true
    },
  }
  const first = workbenchPanel('AgentInteractions', 'items,respond,answers,refresh', { code: 'chat', runId: 'r' }, api,
    permission => permission !== 'ai:run:reply:api')
  await first.state.refresh()
  await first.state.respond(first.state.items.value[1], true)
  assert.equal(replies.length, 0)
  first.stop()
  const panel = workbenchPanel('AgentInteractions', 'items,respond,answers,refresh', { code: 'chat', runId: 'r' }, api)
  panel.mount()
  await panel.state.refresh()
  const s = panel.state
  assert.deepEqual(Array.from(s.items.value, row => row.id), ['q', 'a', 'old'])
  await s.respond(s.items.value[2], true)
  await s.respond(s.items.value[0])
  assert.equal(replies.length, 0)
  s.answers.value.q = '  简洁  '
  await Promise.all([s.respond(s.items.value[0]), s.respond(s.items.value[0])])
  await s.respond(s.items.value[0], false)
  assert.deepEqual(replies, [['chat', 'r', 'q', { answer: '简洁' }], ['chat', 'r', 'a', { approved: false }]])
  assert.equal(s.answers.value.q, undefined)
  assert.ok(panel.stop())
})

// 文件解码失败保留编辑内容，替换检索词后不得显示旧查询结果。
test('local document panel accepts UTF-8 text only and prevents stale search results', async () => {
  let resolve, saved
  const panel = workbenchPanel('KnowledgeDocuments', 'openEditor,readFile,title,body,save,query,search,hits,invalidate',
    { libraryId: 5, name: '库' }, {
      documents: async () => [],
      addDocument: async (id, input) => { saved = clean(input) },
      searchKnowledge: () => new Promise(done => { resolve = done }),
    })
  const s = panel.state
  await s.openEditor()
  const read = bytes => s.readFile({ target: { files: [{ name: 'guide.md', size: bytes.length, arrayBuffer: async () => bytes }] } })
  await read(Buffer.from('说明'))
  await read(Buffer.from([0xff]))
  assert.equal(s.body.value, '说明')
  await s.save()
  assert.deepEqual(saved, { name: 'guide.md', content: '说明' })
  s.query.value = '说明'
  const request = s.search()
  s.invalidate()
  resolve([{ excerpt: 'old' }])
  await request
  assert.deepEqual(clean(s.hits.value), [])
  panel.stop()
})

// 确认名单的建议来自实际绑定的工具和沙箱，不得误收未挂载的工具。
test('confirmation picker includes bound and inherited tools and supports exclusive wildcard', async () => {
  const vue = require('vue')
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/admin/agent-console/HarnessAgents.vue'), 'utf8')
    .match(/<script setup lang="ts">([\s\S]+?)<\/script>/)[1]
  const script = ts.transpileModule(source + '\nexport const state={form,section,confirmationTools,changeConfirmTools,agents,models,save}', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const rows = {
    TOOL: [{ id: 2, code: 'unused' }, { id: 1, code: 'email' }, { id: 3, code: 'send' }],
    MCP: [{ id: 4, code: 'kb', mcp: { allowedTools: ['search'] } }],
    SKILL: [{ id: 5, code: 'writer' }, { id: 8, code: 'unbound' }],
    KNOWLEDGE: [{ id: 6, code: 'policy' }],
  }
  const skillRequests = []
  const api = {
    getCapabilityCatalog: async kind => rows[kind].map(item => ({ ...item, kind, enabled: true })),
    getAgentOptions: async () => [{ id: 7, code: 'helper', name: 'Helper', activeVersion: 1 }],
    getSkill: async id => {
      skillRequests.push(id)
      return { id, kind: 'SKILL', enabled: true, skill: { toolIds: [3] } }
    },
  }
  const ctx = { exports: {}, require(name) {
    if (name === 'vue') return { ...vue, onMounted() {} }
    if (name === '@/api/agentConsole') return { agentConsole: api }
    return {}
  } }
  const scope = vue.effectScope()
  try {
    scope.run(() => vm.runInNewContext(script, ctx))
    const s = ctx.exports.state
    assert.deepEqual(clean(s.form.value.runLimits), { maxModelRequests: 50, maxToolCalls: 50, maxCallsPerTool: 15, repeatWarn: 3, repeatStop: 5 })
    assert.equal(s.form.value.askHumanEnabled, false)
    assert.equal(s.form.value.confirmTools.length, 0)
    Object.assign(s.form.value, { toolIds: [1], skillIds: [5], mcpIds: [4], knowledgeIds: [6], childAgentIds: [7], sandboxEnabled: true })
    s.agents.value = [] // 子智能体不在当前分页中
    s.section.value = 'interaction'
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(skillRequests, [5])
    const codes = s.confirmationTools.value.map(item => item.code)
    for (const code of ['email', 'send', 'kb__search', 'policy', 'agent_helper', 'execute', 'deliver_artifact']) assert.ok(codes.includes(code))
    assert.equal(codes.includes('unused'), false)
    assert.equal(codes.includes('view_image'), false)
    s.models.value = [{ id: 101, visionEnabled: true }]
    s.form.value.modelConfigId = 101
    assert.ok(s.confirmationTools.value.some(item => item.code === 'view_image'))
    s.form.value.sandboxEnabled = false
    assert.equal(s.confirmationTools.value.some(item => item.code === 'view_image'), false)
    s.changeConfirmTools(['email', '*'])
    assert.deepEqual(clean(s.form.value.confirmTools), ['*'])
    s.changeConfirmTools(['*', ' send ', 'send'])
    assert.deepEqual(clean(s.form.value.confirmTools), ['send'])
  } finally {
    scope.stop()
  }
})


// @author CodeIcee
test('MCP 测试只发连接字段，已选择的签名可随配置往返', async () => {
  const result = { name: 'search', inputSchema: { type: 'object' }, description: '查找资料', signature: '1'.repeat(64) }
  const body = { ...resources.MCP, id: 3, name: '测试', code: 'test', toolSignatures: { search: result.signature }, enabled: true }
  const { api, calls } = apiWithMock((method, url, data) => {
    if (url.endsWith('/discover')) return [result]
    if (method === 'get') return [body]
    return data
  })
  assert.deepEqual(await api.discoverMcp(body), [result])
  assert.deepEqual(calls[0], { method: 'post', url: '/api/v1/agent-console/mcps/discover',
    body: { id: body.id, url: body.url, headers: body.headers } })
  const [row] = await api.getCapabilities('MCP')
  assert.deepEqual(clean(row.mcp.toolSignatures), body.toolSignatures)
  await api.saveCapability(row)
  assert.deepEqual(calls.at(-1).body.toolSignatures, body.toolSignatures)
  assert.deepEqual(calls.at(-1).body.allowedTools, ['search'])
})

// 变更需明确接受，已经下架和未授权的工具不能悄悄加入白名单。
test('MCP 目录保留白名单、提示缺失工具、拦截签名变化及认证头跨地址复用', async () => {
  const vue = require('vue')
  const config = { ...resources.MCP, allowedTools: ['search', 'removed'], toolSignatures: { search: 'old', removed: 'removed' } }
  const props = vue.reactive({ validHeaders: true, id: 1, originalUrl: config.url, modelValue: config })
  const allowed = vue.ref(false)
  let calls = 0
  const mock = { discoverMcp: async () => {
    calls++
    return [{ name: 'search', signature: 'new' }, { name: 'extra', signature: 'other' }]
  } }
  const panel = workbenchPanel('McpToolPicker', 'valid,changes,missing,select,toggle,discover,credentialsChanged,catalog',
    props, mock, () => allowed.value, (key, value) => { if (key === 'update:modelValue') props.modelValue = value })
  const d = panel.state
  try {
    await d.discover()
    assert.equal(calls, 0)
    allowed.value = true
    await d.discover()
    assert.equal(d.valid.value, false)
    assert.deepEqual(clean(d.changes.value), ['search'])
    assert.deepEqual(clean(d.missing.value), ['removed'])
    d.toggle('removed', false)
    assert.equal(props.modelValue.toolSignatures.search, 'old')
    assert.equal(d.valid.value, false)
    d.select(props.modelValue.allowedTools, 'search')
    assert.equal(d.valid.value, true)
    assert.deepEqual(clean(props.modelValue.allowedTools), ['search'])
    assert.deepEqual(clean(props.modelValue.toolSignatures), { search: 'new' })
    props.modelValue.url = 'https://second.example/mcp'
    await vue.nextTick()
    assert.equal(d.credentialsChanged.value, true)
    assert.equal(d.valid.value, false)
    assert.equal(d.catalog.value, undefined)
    assert.deepEqual(clean(props.modelValue.allowedTools), [])
    await d.discover()
    assert.equal(calls, 1)
  } finally { panel.stop() }
})

// 同一根任务挂起后重新排队，游标仍保持单调，不得重新提交输入。
test('等待人工的回执可以续接并跳过重复事件', async () => {
  let count = 0
  const { api, calls } = apiWithMock((method, url, emit) => {
    if (method === 'get') return { status: 'WAITING_HUMAN', runId: 'r' }
    count++
    if (count === 1) emit({ type: 'PHASE', status: 'WAITING_HUMAN', sequence: 1 })
    else {
      emit({ type: 'PHASE', status: 'WAITING_HUMAN', sequence: 1 })
      emit({ type: 'RUN_FINISHED', status: 'SUCCEEDED', sequence: 2 })
    }
  })
  const rows = []
  await api.resumeRun('chat', 'r', event => rows.push(event))
  assert.deepEqual(rows.map(event => event.sequence), [1, 2])
  assert.equal(calls.filter(row => row.method === 'post').length, 0)
  assert.equal(calls.at(-1).url, '/api/v1/agents/chat/runs/r/events?after=1')
})

// 模型视觉能力和预算直接随对应表单提交，历史配置缺省时不补预算。
test('模型和智能体配置分别传递图片开关和预算参数', async () => {
  const { api, calls } = apiWithMock((_method, _url, body) => body)
  await api.saveModel({ id: 9, name: '图片助手', visionEnabled: true })
  assert.deepEqual(calls[0], { method: 'put', url: '/api/v1/agent-console/models', body: { id: 9, name: '图片助手', visionEnabled: true } })
  const runLimits = { maxCost: 2, maxDailyCost: 10, maxSandboxSeconds: 300, maxInputTokens: 10000, maxOutputTokens: 2000,
    maxTotalTokens: 12000, maxModelRequests: 20, maxToolCalls: 50, maxCallsPerTool: 15, repeatWarn: 3, repeatStop: 5 }
  await api.saveAgent({ code: 'photo', runLimits })
  assert.equal(calls[1].method, 'post')
  assert.deepEqual(calls[1].body.runLimits, runLimits)
  await api.saveAgent({ id: 7, code: 'old' })
  assert.equal('runLimits' in calls[2].body, false)
})

// @author CodeIcee
// 文件传输沿用统一请求层，保存草稿完整保留授权范围。
test('knowledge multipart import and scoped search keep their contracts', async () => {
  let form
  const { api, calls } = apiWithMock((_method, url, body) => {
    if (url.endsWith('/import')) form = body
    return {}
  })
  const file = new File(['txt'], 'guide.csv')
  await api.importKnowledge(12, file)
  assert.equal(calls[0].url, '/api/v1/agent-console/knowledge/12/import')
  assert.equal(calls[0].method, 'post')
  assert.equal(form.get('file').name, file.name)
  const knowledgeSearch = { topK: 4, minScore: 3, documentIds: { 12: [34] } }
  await api.saveAgent({ id: 2, knowledgeIds: [12], knowledgeSearch })
  assert.deepEqual(calls[1].body.knowledgeSearch, knowledgeSearch)
  await api.downloadKnowledge(12, 34)
  assert.equal(calls[2].method, 'download')
  assert.equal(calls[2].url, '/api/v1/agent-console/knowledge/12/documents/34/source')
})

// 选中的资料有失败时只重新提交失败文件。
test('knowledge batch skips duplicates and retries failures only', async () => {
  const names = []
  let reject = true
  const panel = workbenchPanel('KnowledgeBatchImport', 'select,run,rows,failures,busy',
    { libraryId: 12, disabled: false }, { importKnowledge: async (id, file) => {
      assert.equal(id, 12)
      names.push(file.name)
      if (file.name === 'plan.docx' && reject) throw Error('failed')
      return { duplicate: file.name === 'copy.txt', name: file.name }
    } })
  const s = panel.state
  const files = ['price.xlsx', 'plan.docx', 'copy.txt'].map(name => new File(['file'], name))
  await s.select({ target: { files } })
  assert.deepEqual(clean(s.rows.value.map(row => row.status)), ['已导入', '失败', '已跳过'])
  assert.equal(s.failures.value.length, 1)
  reject = false
  await s.run(s.failures.value)
  assert.deepEqual(names, ['price.xlsx', 'plan.docx', 'copy.txt', 'plan.docx'])
  assert.equal(s.failures.value.length, 0)
  panel.stop()
})

// 仅在工具调用成功且有文档权限时允许点击查看原文。
test('knowledge source links use verified evidence even when the tool summary is truncated', async () => {
  const calls = []
  const events = [{
    type: 'TOOL_FINISHED', toolName: 'search_knowledge', status: 'SUCCESS',
    text: '{"sources":["【K4-D2-C2】"],"matches":[{"excerpt":"…',
  }]
  const props = { answer: '【K4-D3-C1】', events }
  const api = { document: async (library, id) => {
    calls.push([library, id])
    return { content: '😄'.repeat(620) + '第二段', name: '手册' }
  } }
  const panel = workbenchPanel('KnowledgeSources', 'sources,show,title,text', props, api)
  assert.deepEqual(clean(panel.state.sources.value), ['【K4-D2-C2】'])
  await panel.state.show('【K4-D3-C1】')
  await panel.state.show('【K4-D2-C2】')
  assert.equal(panel.state.text.value, '第二段')
  const denied = workbenchPanel('KnowledgeSources', 'show', props, api, () => false)
  await denied.state.show('【K4-D2-C2】')
  assert.deepEqual(calls, [[4, 2]])
})

// 版本差异和单项发布使用独立路由，禁止意外传入整个智能体草稿。
test('skill and model patch requests carry only selected change and active release id', async () => {
  const { api, calls } = apiWithMock(() => ({}))
  await api.skillHistory(20)
  await api.skillDiff(20, 2, 4)
  await api.restoreSkill(20, 2, 4)
  await api.checkSkillGithub(20)
  await api.publishAgentSkill(12, { expectedReleaseId: 'online', skillId: 20, version: 2 })
  await api.switchAgentModel(12, { expectedReleaseId: 'patched', modelId: 8 })
  const root = '/api/v1/agent-console'
  assert.deepEqual(calls, [
    { method: 'get', url: root + '/skills/20/versions', body: undefined },
    { method: 'get', url: root + '/skills/20/versions/diff', body: { from: 2, to: 4 } },
    { method: 'post', url: root + '/skills/20/versions/2/rollback?expectedVersion=4', body: undefined },
    { method: 'post', url: root + '/skills/20/github/check', body: undefined },
    { method: 'post', url: root + '/agents/12/releases/skill', body: { expectedReleaseId: 'online', skillId: 20, version: 2 } },
    { method: 'post', url: root + '/agents/12/releases/model', body: { expectedReleaseId: 'patched', modelId: 8 } },
  ])
})

test('指定技能目录和续接只使用会话与发布版本，普通调用省略可选项', async () => {
  const { api, calls } = apiWithMock((method, url, data) => {
    if (method === 'get') return [{ code: 'brief', name: '简报' }]
    if (method === 'post') return { runId: 'r-6' }
    data({ type: 'PLAN', sequence: 1 })
    data({ type: 'RUN_FINISHED', sequence: 2 })
  })
  await api.availableSkills(6, 's-1')
  assert.deepEqual(calls[0], { method: 'get', url: '/api/v1/agent-console/agents/6/available-skills', body: { sessionId: 's-1' } })
  const types = []
  await api.invokeStream('helper', '继续', 's-1', row => types.push(row.type), undefined, [], undefined,
    undefined, undefined, ['brief'], 'prior-run')
  assert.deepEqual(calls[1].body.skillCodes, ['brief'])
  assert.equal(calls[1].body.continuePlanRunId, 'prior-run')
  assert.deepEqual(types, ['PLAN', 'RUN_FINISHED'])
  await api.invokeStream('helper', '新问题', 's-1', () => {})
  assert.equal('skillCodes' in calls[3].body, false)
  assert.equal('continuePlanRunId' in calls[3].body, false)
})

// 未获原件下载权限和已手改的知识文档均不得向后台请求原件。
test('knowledge source download requires both source availability and separate permission', async () => {
  const calls = []
  const api = { downloadKnowledge: async (...ids) => { calls.push(ids); throw Error('removed') } }
  const denied = workbenchPanel('KnowledgeDocuments', 'downloadSource', { libraryId: 3 }, api,
    code => code !== 'ai:knowledge:source:api')
  await denied.state.downloadSource({ id: 6, hasSource: true })
  const allowed = workbenchPanel('KnowledgeDocuments', 'downloadSource,downloading', { libraryId: 3 }, api)
  await allowed.state.downloadSource({ id: 6, hasSource: false })
  await allowed.state.downloadSource({ id: 8, hasSource: true })
  assert.equal(allowed.state.downloading.value, undefined)
  assert.deepEqual(calls, [[3, 8]])
})

test('sandbox connections keep credentials write-only and route updates by immutable code', async () => {
  const calls = []
  const request = Object.fromEntries(['get', 'post', 'put'].map(method => [method, async (url, body) => {
    calls.push([method, url, body && clean(body)])
  }]))
  const source = fs.readFileSync(path.join(__dirname, '../src/api/sandboxConnections.ts'), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const context = { exports: {}, require: name => name === '@/config/mock' ? { isMockEnabled: () => false } : { request } }
  vm.runInNewContext(js, context)
  const client = context.exports.sandboxConnections
  const root = '/api/v1/agent-console/sandbox-connections'
  const input = { code: 'test-a', engine: 'E2B', revision: 0, apiKey: 'test-value' }
  await client.list()
  await client.save(input)
  await client.save({ ...input, revision: 1, apiKey: ' ', builtIn: false, credential: 'ignore' })
  await client.test(input.code)
  assert.deepEqual(calls, [
    ['get', root, undefined], ['post', root, input],
    ['put', root + '/test-a', { code: 'test-a', engine: 'E2B', revision: 1 }],
    ['post', root + '/test-a/test', undefined],
  ])
})
