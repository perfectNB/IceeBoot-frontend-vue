const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const vue = require('vue')

const clean = value => JSON.parse(JSON.stringify(value))
const roles = [
  { id: 42, name: '读取角色', code: 'reader', status: 'active' },
  { id: 43, name: '暂停角色', code: 'paused', status: 'inactive' },
]
const rows = [
  { id: 1, username: 'alice', status: 'active', roleList: roles },
  { id: 2, username: 'bob', status: 'active', roleList: [] },
]

function execute(source, dependencies, globals = {}) {
  const context = {
    exports: {},
    ...globals,
    console: { log() {}, error() {} },
    require(name) {
      if (Object.hasOwn(dependencies, name)) return dependencies[name]
      throw new Error(`Unexpected dependency: ${name}`)
    },
  }
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(compiled, context)
  return context.exports
}

function setup(records = rows, globals = {}) {
  const calls = []
  const messages = []
  const result = { records, total: records.length, pages: 1, current: 1, size: 20 }
  const api = execute(fs.readFileSync(path.join(__dirname, '../src/api/user.ts'), 'utf8'), {
    '@/utils/request': { request: { get: async (url, params) => {
      calls.push({ method: 'GET', url, params: clean(params) })
      return result
    } } },
    '@/config/mock': { isMockEnabled: () => false },
    '@/mock/services/user': { MockUserService: {} },
  })
  const component = fs.readFileSync(path.join(__dirname, '../src/pages/admin/system/UserManagement.vue'), 'utf8')
  const script = component.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
  const page = execute(script + '\nexport const probe = { loadUsers, handleExport, handleEdit, tableData, userForm, dialogVisible }', {
    vue: { ...vue, onMounted() {} },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'element-plus': { ElMessage: { error: message => messages.push(message) }, ElMessageBox: {} },
    '@element-plus/icons-vue': {},
    '@/api': api,
    '@/api/user': api,
    '@/api/role': { getAllRoles: async () => roles },
    '@/composables/useLatestLoad': require('./helpers/latestLoad.cjs'),
    '@/utils/permission': { hasPermission: () => true },
  }, globals).probe
  return { api, page, calls, result, messages }
}

test('user list keeps the GET route, pagination and role summaries without authorization trees', async () => {
  const { api, calls, result } = setup()
  assert.equal(await api.getUserPage({ pageNum: 1, pageSize: 20 }), result)
  assert.deepEqual(calls, [{ method: 'GET', url: '/api/v1/users', params: { pageNum: 1, pageSize: 20 } }])
  assert.equal(Object.hasOwn(result.records[0], 'menus'), false)
  assert.equal(Object.hasOwn(result.records[0], 'permissions'), false)
})

test('user page displays and edits summarized roles without fetching each user authorization', async () => {
  const { page, calls, messages } = setup()
  await page.loadUsers()
  assert.deepEqual(clean(page.tableData.value), rows)
  await page.handleEdit(page.tableData.value[0])
  assert.deepEqual(clean(page.userForm.roles), ['reader', 'paused'])
  assert.equal(page.dialogVisible.value, true)
  assert.equal(calls.length, 1)
  assert.deepEqual(messages, [])
})

test('empty summarized user page does not start detail or permission requests', async () => {
  const { page, calls, messages } = setup([])
  await page.loadUsers()
  assert.deepEqual(clean(page.tableData.value), [])
  assert.equal(calls.length, 1)
  assert.deepEqual(messages, [])
})

test('changing search keeps the latest result and suppresses stale errors even when they finish later', async () => {
  const { useLatestLoad } = require('./helpers/latestLoad.cjs')
  const results = []
  const errors = []
  const requests = []
  const { load, loading, invalidate } = useLatestLoad(
    () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    result => results.push(result),
    error => errors.push(error),
  )
  const old = load()
  const recent = load()
  requests[0].reject(new Error('previous query'))
  await old
  assert.equal(loading.value, true)
  requests[1].resolve('recent')
  await recent
  const closed = load()
  invalidate()
  requests[2].resolve('dialog already closed')
  await closed
  assert.deepEqual(results, ['recent'])
  assert.deepEqual(errors, [])
  assert.equal(loading.value, false)
})

test('user management actions follow their distinct button and API permissions', () => {
  const { parse } = require('@vue/compiler-dom')
  const component = fs.readFileSync(path.join(__dirname, '../src/pages/admin/system/UserManagement.vue'), 'utf8')
  const tree = parse(component.slice(0, component.indexOf('<script')))
  const guards = new Map()
  function visit(node) {
    if (node.tag === 'el-button' || node.tag === 'el-switch') {
      const click = node.props.find(prop => prop.name === 'on')
      const guard = node.props.find(prop => prop.name === 'if' || prop.arg?.content === 'disabled')
      if (click && guard) guards.set(click.exp.content, guard.exp.content)
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(tree)
  assert.equal(guards.get('handleCreate'), "hasPermission('system:user:create')")
  assert.equal(guards.get('handleEdit(row)'), "hasPermission('system:user:edit')")
  assert.equal(guards.get('handleResetPassword(row)'), "hasPermission('system:user:reset:password')")
  assert.match(guards.get('handleStatusChange(row)'), /!hasPermission\('system:user:status:api'\)/)
})


test('user export downloads only visible page fields and neutralizes spreadsheet formulas', async () => {
  let data
  let clicked = false
  let revoked
  const link = { click() { clicked = true } }
  const { page, calls } = setup([{ ...rows[0], username: '=formula()', nickname: 'a,"b"', internalNote: 'hiddenUserData' }], {
    Blob,
    URL: { createObjectURL(blob) { data = blob; return 'blob:csv' }, revokeObjectURL(url) { revoked = url } },
    document: { createElement: () => link },
    setTimeout: fn => fn(),
  })
  await page.loadUsers()
  page.handleExport()
  assert.equal(clicked, true)
  assert.equal(link.download, 'users-page-1.csv')
  assert.equal(revoked, 'blob:csv')
  assert.equal(calls.length, 1)
  const csv = await data.text()
  assert.match(csv, /"'=formula\(\)"/)
  assert.match(csv, /"a,""b"""/)
  assert.doesNotMatch(csv, /hiddenUserData/)
})
