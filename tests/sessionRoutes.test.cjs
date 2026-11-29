const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const { createPinia, setActivePinia } = require('pinia')
const { ref } = require('vue')

function load(file, imports = {}, extra = {}) {
  const source = readFileSync(__dirname + '/../' + file, 'utf8')
    .replaceAll('import.meta.env.VITE_TOKEN_STORAGE', "'memory'")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  const context = { URL, exports: {}, require: name => {
    assert.ok(name in imports, 'Unexpected import: ' + name)
    return imports[name]
  }, console: {warn() {}}, ...extra }
  vm.runInNewContext(outputText, context)
  return context.exports
}

const { resolveMenuPage, firstAccessiblePage, navigableMenus } = load('src/router/menu-routes.ts')
test('menu component short names must be unique; exact names resolve independently', () => {
  const pages = {
    '../pages/admin/tasks/Settings.vue': 'tasks',
    '../pages/admin/system/Settings.vue': 'system',
    '../pages/admin/Dashboard.vue': 'dashboard',
  }
  assert.equal(resolveMenuPage(pages, 'Settings'), undefined)
  assert.equal(resolveMenuPage(pages, '/admin/tasks/Settings'), 'tasks')
  assert.equal(resolveMenuPage(pages, 'Dashboard'), 'dashboard')
})

test('default page respects permissions, directories, external links and relative children', () => {
  const rows = [
    { type: 'menu', path: '/hidden', component: 'Example', permissions: ['forbidden'] },
    { type: 'link', path: '/external' },
    { type: 'menu', path: '/admin/system', children: [{ type: 'menu', path: 'users', component: 'Example' }] },
  ]
  assert.equal(firstAccessiblePage(rows, () => false), '/admin/system/users')
  assert.equal(firstAccessiblePage(rows, () => true), '/hidden')
})

function fixture(auth, getUserMenus) {
  setActivePinia(createPinia())
  const { useUserStore } = load('src/stores/user.ts', {
    '@/config/mock': { isMockEnabled: () => false },
    vue: { ref }, pinia: require('pinia'),
    '@/api/auth': auth, '@/api/menu': { getUserMenus },
    '@/router': { resetDynamicRoutes() {} },
  })
  return useUserStore()
}
const response = { accessToken: 'new', refreshToken: 'refresh', user: { id: 1, permissions: [], roles: [] } }
test('failed login menu hydration rolls back provisional authentication', async () => {
  const store = fixture({login: async () => response}, async () => { throw Error('unavailable') })
  await assert.rejects(store.login({}), /unavailable/)
  assert.equal(store.getToken(), '')
  assert.equal(store.getRefreshToken(), '')
  assert.equal(store.user, null)
})
test('late profile response cannot restore logged-out identity', async () => {
  let finish
  const store = fixture({getCurrentUser: () => new Promise(resolve => { finish = resolve })}, async () => [])
  store.startSession(response)
  const result = store.getUserInfo()
  store.logout()
  finish(response.user)
  await assert.rejects(result, /登录状态/)
  assert.equal(store.user, null)
})
test('button permission checks and navigation honor the same wildcard', () => {
  const store = fixture({}, async () => [])
  const helpers = load('src/utils/permission.ts', { '@/stores/user': { useUserStore: () => store } })
  assert.equal(helpers.hasPermission('system:user:edit'), false)
  store.setUser({ ...response.user, permissions: ['*:*:*'] })
  assert.equal(helpers.hasPermission('system:user:edit'), true)
})

test('sidebar and route registration drop disallowed subtrees and non-navigation entries', () => {
  const child = { type: 'menu', path: 'people', component: 'People' }
  const menus = [
    { type: 'menu', path: '/denied', permissions: ['restricted'], children: [child] },
    { type: 'menu', path: '/empty', children: [{ type: 'api', path: '/data' }] },
    { type: 'menu', path: '/admin', children: [child, { type: 'button', path: 'edit' }] },
    { type: 'link', path: '/docs', link: 'https://example.test/docs' },
  ]
  const visible = navigableMenus(menus, () => false)
  assert.deepEqual(Array.from(visible, menu => menu.path), ['/admin', '/docs'])
  assert.deepEqual(Array.from(visible[0].children, menu => menu.path), ['people'])
})

function requestFixture() {
  let endRefresh
  const handlers = {}
  const alerts = []
  const push = []
  const store = {
    sessionVersion: 1, access: 'initial', getTokenType: () => 'Bearer',
    getTokenExpires: () => 1, getRefreshToken: () => 'refresh',
    getToken() { return this.access },
    setAuthTokens(payload) { this.access = payload.accessToken },
    logout() { this.access = ''; this.sessionVersion++ },
  }
  const client = { interceptors: {
    request: { use: (send) => { handlers.before = send } },
    response: { use: (receive, fail) => { handlers.receive = receive; handlers.fail = fail } },
  }, post: () => new Promise(resolve => { endRefresh = resolve }) }
  const messages = { error() {} }
  load('src/utils/request.ts', {
    axios: { default: {create: () => client, isAxiosError: () => false} },
    'element-plus': { ElMessage: messages, ElMessageBox: { alert: (...args) => {
      alerts.push(args)
      return Promise.resolve()
    } } },
    '@/config/mock': { isMockEnabled: () => false }, './env': { getBaseURL: () => '/' },
    '@/mock/services/auth': {}, './sse': {}, '@/stores/user': { useUserStore: () => store },
    '@/router': { default: { push: target => push.push(target) } },
    '@/locales/useAppI18n': { t: value => value },
  })
  return { store, handlers, alerts, push, finish: () => endRefresh({ data: {code: 200, data: {accessToken: 'renewed'}} }) }
}
test('an old token refresh cannot install credentials or sign out a replacement session', async () => {
  const { store, handlers, finish, alerts } = requestFixture()
  const old = handlers.before({ headers: {} })
  store.logout()
  store.access = 'replacement'
  finish()
  await assert.rejects(old, /loginExpired/)
  assert.equal(store.access, 'replacement')
  assert.equal(alerts.length, 0)
})
test('a rejected anonymous login reports its business error without refreshing or logging out', async () => {
  const { handlers, store, alerts, push } = requestFixture()
  const config = await handlers.before({ headers: {}, _skipAuthRefresh: true, skipErrorMessage: true })
  await assert.rejects(handlers.fail({ config, response: { status: 401, data: {message: '账号或密码错误'} } }), /账号或密码错误/)
  assert.equal(store.sessionVersion, 1)
  assert.equal(alerts.length, 0)
  assert.equal(push.length, 0)
})
