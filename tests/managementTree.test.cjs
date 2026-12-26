const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const vm = require('node:vm')

const source = fs.readFileSync(path.join(__dirname, '../src/pages/admin/system/management-tree.ts'), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const context = { exports: {} }
vm.runInNewContext(compiled, context)
const { filterTree, parentMenuTree, treeRowFields } = context.exports

const rows = [{
  id: 1, type: 'menu', children: [
    { id: 2, type: 'menu', children: [{ id: 3, type: 'button' }] },
    { id: 4, type: 'menu' },
  ],
}]
const clean = value => JSON.parse(JSON.stringify(value))

test('nested search preserves only the matching path without altering the original hierarchy', () => {
  const result = filterTree(rows, row => row.id === 3)
  assert.deepEqual(clean(result), [{ ...rows[0], children: [rows[0].children[0]] }])
  assert.equal(rows[0].children.length, 2)
})

test('a parent picker excludes buttons, the current menu and its descendants for numeric or string ids', () => {
  assert.deepEqual(clean(parentMenuTree(rows, '2')), [{ ...rows[0], children: [rows[0].children[1]] }])
  assert.deepEqual(clean(parentMenuTree(rows, 1)), [])
  assert.deepEqual(clean(parentMenuTree(rows)[0].children[0].children), [])
})

test('editing a filtered row never submits its partial subtree', () => {
  const result = filterTree(rows, row => row.id === 3)
  assert.deepEqual(clean(treeRowFields(result[0])), { id: 1, type: 'menu' })
  assert.deepEqual(clean(rows[0].children.map(row => row.id)), [2, 4])
})
