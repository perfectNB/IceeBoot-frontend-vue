<template>
  <el-dialog
    v-model="visible"
    :title="t('fileManagement.uploadFile')"
    width="600px"
    @closed="emit('closed')"
  >
    <el-form ref="formRef" :model="form" label-width="100px">
      <el-form-item :label="t('fileManagement.bucketName')">
        <el-input :model-value="bucket.bucketName" disabled />
      </el-form-item>
      <el-form-item :label="t('fileManagement.provider')">
        <el-input :model-value="bucket.provider" disabled />
      </el-form-item>
      <el-form-item :label="t('fileManagement.key')">
        <el-input :model-value="keyDescription" disabled :placeholder="t('fileManagement.keyDescription')" />
      </el-form-item>
      <el-form-item :label="t('fileManagement.pathPrefix')">
        <el-input v-model="form.pathPrefix" :placeholder="t('fileManagement.pathPrefixPlaceholder')" />
      </el-form-item>
      <el-form-item
        :label="t('fileManagement.selectFile')"
        prop="file"
        :rules="{ required: true, message: t('fileManagement.fileRequired'), trigger: 'change' }"
      >
        <el-upload
          :auto-upload="false"
          :limit="1"
          :on-change="selectFile"
          :on-remove="() => { form.file = undefined }"
          drag
        >
          <el-icon class="el-icon--upload"><UploadFilled /></el-icon>
          <i18n-t keypath="fileManagement.dragFileText" tag="div" class="el-upload__text">
            <template #action><em>{{ t('fileManagement.chooseFile') }}</em></template>
          </i18n-t>
          <template #tip><div class="el-upload__tip">{{ t('fileManagement.uploadTip') }}</div></template>
        </el-upload>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">{{ t('fileManagement.cancel') }}</el-button>
      <el-button type="primary" :loading="uploading" @click="submit">{{ t('fileManagement.upload') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type FormInstance, type UploadFile } from 'element-plus'
import { UploadFilled } from '@element-plus/icons-vue'
import type { OssBucket, UploadFileParams } from '@/api/oss'

const props = defineProps<{
  bucket: OssBucket
  keyDescription: string
  upload: (params: UploadFileParams) => Promise<void>
}>()
const emit = defineEmits<{ closed: [] }>()
const { t } = useI18n()
const visible = ref(true)
const uploading = ref(false)
const formRef = ref<FormInstance>()
const form = reactive<{ file?: File; pathPrefix: string }>({ pathPrefix: '' })

function selectFile(file: UploadFile) {
  form.file = file.raw
  if (form.file) formRef.value?.clearValidate('file')
}

async function submit() {
  if (uploading.value || !formRef.value) return
  uploading.value = true
  try {
    if (!await formRef.value.validate().catch(() => false) || !form.file || !visible.value) return
    const { bucketName, provider, keyId } = props.bucket
    await props.upload({ bucketName, provider, keyId, pathPrefix: form.pathPrefix, file: form.file })
    ElMessage.success(t('fileManagement.uploadSuccess'))
    visible.value = false
  } catch (error) {
    ElMessage.error(error instanceof Error && error.message ? error.message : t('fileManagement.uploadFailed'))
  } finally {
    uploading.value = false
  }
}
</script>

<style scoped>
:deep(.el-upload-dragger) {
  width: 100%;
}
</style>
