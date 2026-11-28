<template>
  <el-dialog
    v-model="createDialogVisible"
    :title="t('redisManagement.createDialog.title')"
    width="600px"
    :close-on-click-modal="false"
    @close="resetCreateForm"
  >
    <el-form
      ref="createFormRef"
      :model="createForm"
      :rules="createFormRules"
      label-width="100px"
    >
      <el-form-item :label="t('redisManagement.createDialog.keyName')" prop="key">
        <el-input
          v-model="createForm.key"
          :placeholder="t('redisManagement.createDialog.enterKeyName')"
        />
      </el-form-item>
      <el-form-item :label="t('redisManagement.createDialog.dataType')" prop="type">
        <el-select
          v-model="createForm.type"
          :placeholder="t('redisManagement.createDialog.selectDataType')"
          style="width: 100%"
          @change="handleTypeChange"
        >
          <el-option :label="t('redisManagement.dataTypes.string')" value="string" />
          <el-option :label="t('redisManagement.dataTypes.hash')" value="hash" />
          <el-option :label="t('redisManagement.dataTypes.list')" value="list" />
          <el-option :label="t('redisManagement.dataTypes.set')" value="set" />
          <el-option :label="t('redisManagement.dataTypes.zset')" value="zset" />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('redisManagement.createDialog.ttl')" prop="ttl">
        <el-input-number
          v-model="createForm.ttl"
          :min="-1"
          :placeholder="t('redisManagement.createDialog.ttlPlaceholder')"
          style="width: 100%"
        />
        <div class="form-tip">{{ t('redisManagement.createDialog.ttlTip') }}</div>
      </el-form-item>
      <el-form-item :label="t('redisManagement.createDialog.dataContent')" prop="value">
        <el-input
          v-if="createForm.type === 'string'"
          v-model="createForm.value"
          type="textarea"
          :rows="4"
          :placeholder="t('redisManagement.createDialog.enterStringContent')"
        />
        <div v-else-if="createForm.type === 'hash'">
          <div v-for="(item, index) in createForm.hashFields" :key="index" class="hash-field">
            <el-input
              v-model="item.field"
              :placeholder="t('redisManagement.createDialog.fieldName')"
              style="width: 40%; margin-right: 10px"
            />
            <el-input
              v-model="item.value"
              :placeholder="t('redisManagement.createDialog.fieldValue')"
              style="width: 40%; margin-right: 10px"
            />
            <el-button
              type="danger"
              size="small"
              @click="removeHashField(index)"
              :disabled="createForm.hashFields.length === 1"
            >
              {{ t('redisManagement.actions.delete') }}
            </el-button>
          </div>
          <el-button type="primary" size="small" @click="addHashField" style="margin-top: 10px">
            {{ t('redisManagement.actions.addField') }}
          </el-button>
        </div>
        <div v-else-if="createForm.type === 'list'">
          <div v-for="(item, index) in createForm.listValues" :key="index" class="list-item">
            <el-input
              v-model="createForm.listValues[index]"
              :placeholder="t('redisManagement.createDialog.listItemValue')"
              style="width: 80%; margin-right: 10px"
            />
            <el-button
              type="danger"
              size="small"
              @click="removeListItem(index)"
              :disabled="createForm.listValues.length === 1"
            >
              {{ t('redisManagement.actions.delete') }}
            </el-button>
          </div>
          <el-button type="primary" size="small" @click="addListItem" style="margin-top: 10px">
            {{ t('redisManagement.actions.addItem') }}
          </el-button>
        </div>
        <div v-else-if="createForm.type === 'set'">
          <div v-for="(item, index) in createForm.setValues" :key="index" class="set-item">
            <el-input
              v-model="createForm.setValues[index]"
              :placeholder="t('redisManagement.createDialog.setMemberValue')"
              style="width: 80%; margin-right: 10px"
            />
            <el-button
              type="danger"
              size="small"
              @click="removeSetItem(index)"
              :disabled="createForm.setValues.length === 1"
            >
              {{ t('redisManagement.actions.delete') }}
            </el-button>
          </div>
          <el-button type="primary" size="small" @click="addSetItem" style="margin-top: 10px">
            {{ t('redisManagement.actions.addMember') }}
          </el-button>
        </div>
        <div v-else-if="createForm.type === 'zset'">
          <div v-for="(item, index) in createForm.zsetValues" :key="index" class="zset-item">
            <el-input-number
              v-model="item.score"
              :placeholder="t('redisManagement.createDialog.score')"
              style="width: 30%; margin-right: 10px"
            />
            <el-input
              v-model="item.member"
              :placeholder="t('redisManagement.createDialog.memberValue')"
              style="width: 50%; margin-right: 10px"
            />
            <el-button
              type="danger"
              size="small"
              @click="removeZsetItem(index)"
              :disabled="createForm.zsetValues.length === 1"
            >
              {{ t('redisManagement.actions.delete') }}
            </el-button>
          </div>
          <el-button type="primary" size="small" @click="addZsetItem" style="margin-top: 10px">
            {{ t('redisManagement.actions.addMember') }}
          </el-button>
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="createDialogVisible = false">{{ t('redisManagement.actions.cancel') }}</el-button>
      <el-button type="primary" @click="handleSubmitCreate" :loading="creating">
        {{ t('redisManagement.actions.confirm') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { createRedisKey } from '@/api/redis'

const { t } = useI18n()
const createDialogVisible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ created: [] }>()
interface CreateForm {
  key: string
  type: string
  value: string
  ttl: number
  hashFields: Array<{ field: string; value: string }>
  listValues: string[]
  setValues: string[]
  zsetValues: Array<{ score: number; member: string }>
}

const creating = ref(false)
const createFormRef = ref()
const createForm = reactive<CreateForm>({
  key: '',
  type: 'string',
  value: '',
  ttl: -1,
  hashFields: [{ field: '', value: '' }],
  listValues: [''],
  setValues: [''],
  zsetValues: [{ score: 0, member: '' }]
})

// 表单验证规则
const createFormRules = {
  key: [
    { required: true, message: t('redisManagement.validation.keyRequired'), trigger: 'blur' }
  ],
  type: [
    { required: true, message: t('redisManagement.validation.typeRequired'), trigger: 'change' }
  ],
  value: [
    { required: true, message: t('redisManagement.validation.contentRequired'), trigger: 'blur' }
  ]
}

const resetCreateForm = () => {
  createForm.key = ''
  createForm.type = 'string'
  createForm.value = ''
  createForm.ttl = -1
  createForm.hashFields = [{ field: '', value: '' }]
  createForm.listValues = ['']
  createForm.setValues = ['']
  createForm.zsetValues = [{ score: 0, member: '' }]
  createFormRef.value?.clearValidate()
}

const handleTypeChange = () => {
  // 类型改变时重置相关字段
  createForm.value = ''
  createForm.hashFields = [{ field: '', value: '' }]
  createForm.listValues = ['']
  createForm.setValues = ['']
  createForm.zsetValues = [{ score: 0, member: '' }]
}

// Hash字段操作
const addHashField = () => {
  createForm.hashFields.push({ field: '', value: '' })
}

const removeHashField = (index: number) => {
  if (createForm.hashFields.length > 1) {
    createForm.hashFields.splice(index, 1)
  }
}

// List操作
const addListItem = () => {
  createForm.listValues.push('')
}

const removeListItem = (index: number) => {
  if (createForm.listValues.length > 1) {
    createForm.listValues.splice(index, 1)
  }
}

// Set操作
const addSetItem = () => {
  createForm.setValues.push('')
}

const removeSetItem = (index: number) => {
  if (createForm.setValues.length > 1) {
    createForm.setValues.splice(index, 1)
  }
}

// ZSet操作
const addZsetItem = () => {
  createForm.zsetValues.push({ score: 0, member: '' })
}

const removeZsetItem = (index: number) => {
  if (createForm.zsetValues.length > 1) {
    createForm.zsetValues.splice(index, 1)
  }
}

// 提交新增
const handleSubmitCreate = async () => {
  if (creating.value || !createFormRef.value) return
  creating.value = true
  try {
    if (!await createFormRef.value.validate().catch(() => false)) return

    // 根据数据类型进行额外验证
    let hasValidData = false
    let value: string | Record<string, string> | string[] | Array<{score: number, member: string}> = createForm.value

    switch (createForm.type) {
      case 'string':
        if (!createForm.value.trim()) {
          ElMessage.error(t('redisManagement.validation.enterStringContent'))
          return
        }
        value = createForm.value
        hasValidData = true
        break
      case 'hash':
        const hashValue: Record<string, string> = {}
        createForm.hashFields.forEach(item => {
          if (item.field && item.value) {
            hashValue[item.field] = item.value
            hasValidData = true
          }
        })
        if (!hasValidData) {
          ElMessage.error(t('redisManagement.validation.addHashField'))
          return
        }
        value = hashValue
        break
      case 'list':
        const listValues = createForm.listValues.filter(item => item.trim() !== '')
        if (listValues.length === 0) {
          ElMessage.error(t('redisManagement.validation.addListItem'))
          return
        }
        value = listValues
        hasValidData = true
        break
      case 'set':
        const setValues = createForm.setValues.filter(item => item.trim() !== '')
        if (setValues.length === 0) {
          ElMessage.error(t('redisManagement.validation.addSetMember'))
          return
        }
        value = setValues
        hasValidData = true
        break
      case 'zset':
        const zsetValues = createForm.zsetValues.filter(item => item.member.trim() !== '')
        if (zsetValues.length === 0) {
          ElMessage.error(t('redisManagement.validation.addZsetMember'))
          return
        }
        value = zsetValues.map(item => ({ score: item.score, member: item.member }))
        hasValidData = true
        break
    }

    if (!hasValidData) {
      ElMessage.error(t('redisManagement.validation.enterValidContent'))
      return
    }

    // 调用创建Redis缓存的API
    await createRedisKey({ key: createForm.key, type: createForm.type, value, ttl: createForm.ttl })

    ElMessage.success(t('redisManagement.messages.createSuccess'))
    createDialogVisible.value = false
    resetCreateForm()
    emit('created')
  } catch (error: unknown) {
    console.error('添加Redis缓存失败:', error)
    ElMessage.error(t('redisManagement.messages.createFailed'))
  } finally {
    creating.value = false
  }
}

</script>

<style scoped>
.form-tip {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 5px;
}

.hash-field,
.list-item,
.set-item,
.zset-item {
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}

.hash-field:last-of-type,
.list-item:last-of-type,
.set-item:last-of-type,
.zset-item:last-of-type {
  margin-bottom: 0;
}

</style>
