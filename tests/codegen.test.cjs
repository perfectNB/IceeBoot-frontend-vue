const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const { parse, compileTemplate } = require('@vue/compiler-sfc')
const vue = require('vue')
const jiti = require('jiti').createJiti(__filename)
const base = '../src/pages/admin/codegen/generators/'
const { generateVueCode } = jiti(base + 'vue-page.ts')
const { generateApiCode } = jiti(base + 'api.ts')
const { generateMockServiceCode, generateMockDataCode } = jiti(base + 'mock.ts')
const { validFields } = jiti(base + 'schema.ts')

function load(source, dependencies) {
  const compiled = ts.transpileModule(source, {
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  assert.deepEqual(compiled.diagnostics, [])
  const context = { exports: {}, require: name => {
    assert.ok(Object.hasOwn(dependencies, name), 'Unexpected import ' + name)
    return dependencies[name]
  } }
  vm.runInNewContext(compiled.outputText, context)
  return context.exports
}

const config = {fileName: 'Inspection', pageTitle: "部门's <设备>", pageDescription: '检查记录'}
const field = { englishName: 'amount', chineseName: '数量', formType: 'number', canAddEdit: true,
  required: true, searchable: true, showInTable: true, sortValue: 1, exampleValue: '10' }
const fields = [field, { ...field, englishName: 'serial', formType: 'input', canAddEdit: false,
  exampleValue: "O'Reilly", chineseName: '序号" & <' }]

function script(component) {
  const result = parse(component)
  assert.deepEqual(result.errors, [])
  const compiled = compileTemplate({ source: result.descriptor.template.content, id: 'test', filename: 'Form.vue' })
  assert.deepEqual(compiled.errors, [])
  return result.descriptor.scriptSetup.content
}

function editThenCreate(source, probe, entity, apiPath) {
  const requests = []
  const api = {
    ['get' + entity + 'Page']: async () => ({ records: [], total: 0, current: 1, size: 20 }),
    ['create' + entity]: async data => requests.push(['POST', { ...data }]),
    ['update' + entity]: async (id, data) => requests.push(['PUT', id, { ...data }]),
  }
  const page = load(source.replace("import.meta.env.VITE_STUDENT_EXAMPLE_API", "'false'") + '\nexport const probe = ' + probe, {
    '@/config/mock': { isMockEnabled: () => true },
    vue: { ...vue, onMounted() {} }, 'element-plus': { ElMessage: { success() {} } },
    'vue-i18n': { useI18n: () => ({ t: key => key }) }, '@element-plus/icons-vue': {}, [apiPath]: api,
  }).probe
  page.formRef.value = { validate: async () => true, clearValidate() {} }
  return { page, requests }
}

test('all 32 API selections generate parsable Vue and only import selected endpoints', () => {
  const options = ['list', 'create', 'update', 'delete', 'detail']
  for (let mask = 0; mask < 32; mask++) {
    const selected = options.filter((_, index) => mask & (1 << index))
    const source = script(generateVueCode(config, fields, selected))
    const api = load(generateApiCode(config, fields, selected), {
      '@/utils/request': {}, '@/config/mock': {}, '@/mock/services/inspection': {},
    })
    const imports = source.match(/import \{ ([^}\n]*) \} from '@\/api\/inspection'/)
    for (const name of imports?.[1]?.split(', ') || []) assert.equal(typeof api[name], 'function')
    for (const endpoint of ['getInspectionPage', 'createInspection', 'updateInspection', 'deleteInspections', 'getInspectionById']) {
      if (source.includes(endpoint)) assert.ok(Object.hasOwn(api, endpoint))
    }
  }
})

test('generated editor and student example submit only writable fields across edit and create', async () => {
  const generated = script(generateVueCode(config, fields, ['list', 'create', 'update']))
  const generatedRun = editThenCreate(generated, '{ open: openEditor, create: openEditor, submit, formRef, form }', 'Inspection', '@/api/inspection')
  const student = script(fs.readFileSync(path.join(__dirname, '../src/pages/admin/codegen/FrontendTest.vue'), 'utf8'))
  const studentRun = editThenCreate(student, '{ open: handleEdit, create: handleCreate, submit: handleSubmit, formRef, form: formData }', 'Student', '@/api/student')
  for (const {page, requests} of [generatedRun, studentRun]) {
    page.open({ id: 0, amount: 123, name: '甲', age: 8, sex: '女', serial: 'read only', createTime: 'yesterday' })
    await page.submit()
    page.create()
    await page.submit()
    assert.equal(requests[0][0], 'PUT')
    assert.equal(requests[0][1], 0)
    assert.equal(requests[1][0], 'POST')
    for (const name of ['id', 'createTime', 'serial']) assert.ok(!Object.hasOwn(requests[1][1], name))
  }
})

test('generated mock supports field filters, optional empty search schemas, empty tables and falsy writes', async () => {
  const { mockInspections } = load(generateMockDataCode(config, fields), {})
  const deps = { '../data/inspection': { mockInspections }, '@/config/mock': { mockLog() {}, mockDelay() {} } }
  const { MockInspectionService: mock } = load(generateMockServiceCode(config, fields), deps)
  assert.equal((await mock.getInspectionList({ serial: 'no match' })).total, 0)
  mockInspections.length = 0
  assert.equal((await mock.createInspection({ amount: 0 })).id, 1)
  assert.equal(mockInspections[0].amount, 0)
  const { MockInspectionService: noSearch } = load(generateMockServiceCode(config, [{ ...field, searchable: false }]), deps)
  assert.equal((await noSearch.getInspectionList({ keyword: 'anything' })).total, 1)
  assert.ok(!validFields([{ ...field, englishName: 'id' }]))
  assert.ok(!validFields([field, field]))
})

test('Java previews follow selected persistence framework, primary key and requested DTO/VO output', () => {
  const { javaOutputs, generateJava, validJavaConfig } = jiti(base + 'java.ts')
  const config = { moduleName: 'ticket', packageName: 'demo.app', tableName: 'tickets', author: '', framework: 'jpa' }
  const fields = [
    {fieldName: 'ticketNo', fieldType: 'String', primaryKey: true, nullable: false, comment: ''},
    {fieldName: 'price', fieldType: 'BigDecimal', primaryKey: false, nullable: false, comment: 'amount'},
  ]
  assert.ok(validJavaConfig(config, fields))
  for (const framework of ['spring-boot', 'mybatis-plus', 'jpa']) {
    const output = generateJava({...config, framework}, fields)
    assert.deepEqual(Object.keys(output).sort(), [...javaOutputs].sort())
    assert.match(output.dto, /class TicketDTO/)
    assert.match(output.vo, /class TicketVO/)
    assert.match(output.controller, /value.setTicketNo\(id\)/)
    assert.match(output.entity, /import java.math.BigDecimal;/)
    if (framework === 'spring-boot') assert.match(output.mapper, /WHERE ticketNo = #\{id\}/)
    if (framework === 'mybatis-plus') assert.match(output.mapper, /extends BaseMapper<Ticket>/)
    if (framework === 'jpa') assert.match(output.mapper, /extends JpaRepository<Ticket, String>/)
  }
})

test('student and generated CRUD enforce the writable payload at the HTTP boundary', async () => {
  for (const [entity, source] of [
    ['Student', fs.readFileSync(path.join(__dirname, '../src/api/student.ts'), 'utf8')],
    ['Inspection', generateApiCode(config, fields, ['create', 'update'])],
  ]) {
    const calls = []
    const route = '/api/v1/' + entity.toLowerCase()
    const api = load(source, {
      '@/utils/request': { request: {
        post: async (url, body) => calls.push(['POST', url, JSON.parse(JSON.stringify(body))]),
        put: async (url, body) => calls.push(['PUT', url, JSON.parse(JSON.stringify(body))]),
      } },
      '@/config/mock': { isMockEnabled: () => false }, ['@/mock/services/' + entity.toLowerCase()]: {},
    })
    const values = entity === 'Student' ? { name: '甲', age: 0, sex: '男' } : { amount: 0 }
    const row = { ...values, id: 9, createTime: 'old', serial: 'readonly' }
    await api['create' + entity](row)
    await api['update' + entity](2, row)
    assert.deepEqual(calls, [['POST', route, values], ['PUT', route, { ...values, id: 2 }]])
  }
})

test('generated writes accept keyword field names and preserve string primary keys', async () => {
  const calls = []
  const api = load(generateApiCode(config, [{ ...fields[0], canAddEdit: true, englishName: 'default' }], ['create', 'delete']), {
    '@/utils/request': { request: {
      post: async (_url, data) => calls.push(JSON.stringify(data)),
      delete: async (_url, _params, options) => calls.push(JSON.stringify(options.data)),
    } },
    '@/config/mock': { isMockEnabled: () => false }, '@/mock/services/inspection': {},
  })
  await api.createInspection({ default: 0 })
  await api.deleteInspections(['90071992547409931', 'order-a'])
  assert.deepEqual(calls, ['{"default":0}', '["90071992547409931","order-a"]'])
})
