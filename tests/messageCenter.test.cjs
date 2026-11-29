const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const vue = require('vue')

function page(api = {}, can = () => true) {
  const source = fs.readFileSync(__dirname + '/../src/pages/self/MessageCenter.vue', 'utf8')
    .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1] +
    '\nexport const state = { renderMarkdown, handleMessageClick, messageList, statsData, currentMessage, activeTab }'
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const context = { exports: {}, require(name) {
    if (name === 'vue') return { ...vue, onMounted() {}, inject: () => api.publishUnreadCount }
    if (name === '@/layouts/message-count') return {updateUnreadCount: Symbol()}
    if (name === 'vue-i18n') return { useI18n: () => ({t: key => key, locale: vue.ref('en')}) }
    if (name === 'markdown-it') return { default: require(name) }
    if (name === '@/utils/permission') return { hasPermission: can }
    if (name === '@/api/message') return api
    if (name === '@/composables/useLatestLoad') return require('./helpers/latestLoad.cjs')
    if (name === 'element-plus') return { ElMessage: { error() {}, success() {} } }
    if (name.endsWith('.vue') || name === '@element-plus/icons-vue') return {}
    throw Error(name)
  } }
  vm.runInNewContext(compiled, context)
  return context.exports.state
}
test('message detail preserves Markdown formatting and displays embedded HTML as plain text', () => {
  const rendered = page().renderMarkdown('**hello** <strong>literal markup</strong>')
  assert.match(rendered, /<strong>hello<\/strong>/)
  assert.match(rendered, /&lt;strong&gt;literal markup&lt;\/strong&gt;/)
})
test('opening a message with read-only access never marks it as read', async () => {
  const s = page({}, () => false)
  await s.handleMessageClick({id: 8, status: 'unread'})
  assert.equal(s.currentMessage.value.status, 'unread')
})
test('reading a message updates the unread list and counters together', async () => {
  const ids = [], unread = []
  const s = page({
    publishUnreadCount: value => unread.push(value),
    markMessageAsRead: async id => ids.push(id),
    getMessageStats: async () => ({read: 1, unread: 0, total: 1}),
    getMessagePage: async params => { assert.equal(params.status, 'unread'); return {records: [], total: 0} },
  })
  s.activeTab.value = 'unread'
  s.messageList.value = [{id: 8, status: 'unread'}]
  await s.handleMessageClick(s.messageList.value[0])
  assert.deepEqual(ids, [8])
  assert.deepEqual(unread, [0])
  assert.equal(s.currentMessage.value.status, 'read')
  assert.equal(s.statsData.value.read, 1)
  assert.equal(s.messageList.value.length, 0)
})
