// @author CodeIcee
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const apiFile = require.resolve('../src/api/agentConsole.ts')
const component = fs.readFileSync(require.resolve('../src/pages/admin/agent-console/components/AgentEvents.vue'), 'utf8')

// 编译业务真实的请求封装和面板逻辑，替换网络请求与界面提示。
function execute(source, imports) {
  const output = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const context = { exports: {}, require: name => imports[name], defineProps: () => ({ agentId: 7 }), defineEmits: () => () => {} }
  vm.runInNewContext(output, context)
  return context.exports
}

// 读取、更新、翻页和重投必须落到同一智能体下的四个权限路径。
test('业务事件接口使用独立权限路径和正确的请求体', async () => {
  const calls = []
  const request = {}
  for (const method of ['get', 'put', 'post']) {
    request[method] = async (url, data) => calls.push([method, url, data])
  }
  const { agentConsole } = execute(fs.readFileSync(apiFile, 'utf8'), {
    '@/config/mock': { isMockEnabled: () => false },
    '@/mock/services/agentConsole': {},
    '@/utils/request': { request },
  })
  const path = '/api/v1/agent-console/agents/7/events'
  const data = { eventName: 'order.paid', revision: '', enabled: true, webhookUrl: '', noticeTypes: ['FINISHED'] }
  await agentConsole.eventSettings(7)
  await agentConsole.saveEventSettings(7, data)
  await agentConsole.deliveries(7, 50)
  await agentConsole.retryDelivery(7, 8)
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['get', path, null], ['put', path, data], ['get', path + '/deliveries', { offset: 50 }],
    ['post', path + '/deliveries/8/retry', null],
  ])
})

// 验证面板逻辑不会复制旧地址的密钥，不会向未授权的用户开放重投。
test('地址切换后清除旧掩码并要求新密钥，只有失败通知可以重投', async () => {
  const calls = []
  let allowed = false
  const api = {
    eventSettings: async () => ({ eventName: 'order.paid', webhookUrl: 'https://old.example.org', secret: '********' }),
    saveEventSettings: async (_, form) => { calls.push('save'); return { ...form, secret: '********' } },
    retryDelivery: async (_, id) => calls.push(id),
    deliveries: async () => [],
  }
  const script = component.split('<script setup lang="ts">')[1].split('</script>')[0]
  const { load, save, changeUrl, config, retry } = execute(script + '\nexport { load, save, changeUrl, config, retry }', {
    vue: { ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }), onMounted: () => {}, onBeforeUnmount: () => {} },
    'element-plus': { ElMessage: { success: () => {}, warning: () => {} } },
    '@/api/agentConsole': { agentConsole: api },
    '@/utils/permission': { hasPermission: code => allowed || code !== 'ai:event:retry:api' },
  })
  await load()
  config.value.webhookUrl = 'https://new.example.org'
  changeUrl(config.value.webhookUrl)
  assert.equal(config.value.secret, '')
  await save()
  await retry({ id: 2, status: 'FAILED' })
  assert.deepEqual(calls, [])
  config.value.secret = 'demo'.repeat(10)
  await save()
  assert.equal(config.value.secret, '********')
  allowed = true
  await retry({ id: 4, status: 'DELIVERED' })
  await retry({ id: 5, status: 'FAILED' })
  assert.deepEqual(calls, ['save', 5])
})
