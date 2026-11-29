const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const vue = require('vue')

function loadView(relativePath, exposed, context) {
  const filename = path.join(__dirname, '../src/pages/admin/system', relativePath)
  const script = fs.readFileSync(filename, 'utf8').match(/<script setup lang="ts">([\s\S]+?)<\/script>/)[1]
  const compiled = ts.transpileModule(script + '\nexport const view = { ' + exposed + ' }', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(compiled, context)
  return context.exports.view
}

function uploadDialog(upload, validate = async () => true) {
  const messages = []
  const ctx = {
    exports: {},
    defineProps: () => ({ bucket: { id: 8, bucketName: 'images', provider: 'minio', keyId: 32 }, keyDescription: '', upload }),
    defineEmits: () => () => {},
    require(name) {
      if (name === 'vue') return vue
      if (name === 'vue-i18n') return { useI18n: () => ({ t: key => key }) }
      if (name === 'element-plus') return { ElMessage: { error: text => messages.push(text), success: text => messages.push(text) } }
      throw Error(name)
    },
  }
  const view = loadView('components/FileUploadDialog.vue', 'visible, uploading, form, formRef, selectFile, submit', ctx)
  view.formRef.value = { validate, clearValidate() {} }
  return { ...view, messages }
}

test('a selected file is uploaded once with the chosen bucket, key and path prefix', async () => {
  const calls = []
  let complete
  const pending = new Promise(resolve => { complete = resolve })
  const view = uploadDialog(params => { calls.push(params); return pending })
  const file = new Blob(['image'])
  view.selectFile({ raw: file })
  view.form.pathPrefix = 'icons/'
  const first = view.submit()
  const second = view.submit()
  assert.equal(view.uploading.value, true)
  complete()
  await Promise.all([first, second])
  assert.deepEqual(calls.map(params => ({ ...params })), [{ bucketName: 'images', provider: 'minio', keyId: 32, pathPrefix: 'icons/', file }])
  assert.equal(view.visible.value, false)
  assert.equal(view.uploading.value, false)
})

test('missing files and failed uploads keep the dialog available for retry', async () => {
  let attempts = 0
  const view = uploadDialog(async () => {
    attempts++
    if (attempts === 1) throw Error('offline')
  })
  await view.submit()
  assert.equal(attempts, 0)
  const file = new Blob(['retry'])
  view.selectFile({ raw: file })
  await view.submit()
  assert.equal(view.visible.value, true)
  assert.equal(view.form.file, file)
  assert.equal(view.uploading.value, false)
  await view.submit()
  assert.equal(attempts, 2)
  assert.equal(view.visible.value, false)
})

test('a successful upload refreshes the bucket count and only the relevant open file list', async () => {
  const calls = []
  const page = { records: [], total: 0 }
  const api = {
    getFilePage: async () => { calls.push('files'); return page },
    getBucketPage: async () => { calls.push('buckets'); return page },
    uploadFile: async () => { calls.push('upload') },
  }
  const parent = loadView('FileManagement.vue', 'uploadBucketFile, currentBucket, fileDialogVisible', {
    exports: {},
    require(name) {
      if (name === 'vue') return { ...vue, onMounted() {} }
      if (name === 'vue-i18n') return { useI18n: () => ({ t: key => key }) }
      if (name === '@/composables/useLatestLoad') return require('./helpers/latestLoad.cjs')
      if (name === '@/api/oss') return api
      if (name === 'element-plus' || name === '@element-plus/icons-vue') return {}
      throw Error(name)
    },
  })
  const params = { bucketName: 'images', provider: 'minio', file: new Blob(['image']), keyId: 32 }
  parent.currentBucket.value = { bucketName: 'images', provider: 'minio' }
  await parent.uploadBucketFile(params)
  assert.deepEqual(calls.splice(0), ['upload', 'buckets'])
  parent.fileDialogVisible.value = true
  await parent.uploadBucketFile(params)
  assert.deepEqual(calls.splice(0), ['upload', 'buckets', 'files'])
  await parent.uploadBucketFile({ ...params, provider: 'qiniu' })
  assert.deepEqual(calls, ['upload', 'buckets'])
})
