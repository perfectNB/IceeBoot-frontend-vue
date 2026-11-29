<template>
  <el-table
    v-loading="fileLoading"
    :data="fileList"
    style="width: 100%"
    @selection-change="emit('select', $event)"
  >
    <el-table-column type="selection" width="55" />
    <el-table-column prop="id" label="ID" width="80" />
    <el-table-column prop="originalName" :label="t('fileManagement.originalName')" min-width="150" show-overflow-tooltip>
      <template #default="{ row }">
        <div class="file-name-cell">
          <el-icon class="file-icon" :style="{ color: getFileIconColor(row.fileType) }">
            <component :is="getFileIcon(row.originalName, row.fileType)" />
          </el-icon>
          <span class="file-name">{{ row.originalName }}</span>
        </div>
      </template>
    </el-table-column>
    <el-table-column prop="fileName" :label="t('fileManagement.fileName')" min-width="200" show-overflow-tooltip />
    <el-table-column prop="fileType" :label="t('fileManagement.fileType')" width="120" />
    <el-table-column prop="fileSizeFormatted" :label="t('fileManagement.fileSize')" width="100" />
    <el-table-column prop="status" :label="t('fileManagement.status')" width="100">
      <template #default="{ row }">
        <el-tag :type="row.status === 'active' ? 'success' : 'danger'">
          {{ row.status === 'active' ? t('fileManagement.fileStatusNormal') : t('fileManagement.fileStatusDeleted') }}
        </el-tag>
      </template>
    </el-table-column>
    <el-table-column prop="createTime" :label="t('fileManagement.uploadTime')" width="180" />
    <el-table-column :label="t('fileManagement.operation')" width="200" fixed="right">
      <template #default="{ row }">
        <el-button type="primary" size="small" v-if="hasPermission('system:file:download:api')" @click="emit('download', row)">
          <el-icon><Download /></el-icon>
          {{ t('fileManagement.download') }}
        </el-button>
        <el-button type="danger" size="small" v-if="hasPermission('system:file:delete:api')" @click="emit('remove', row)">
          <el-icon><Delete /></el-icon>
          {{ t('fileManagement.delete') }}
        </el-button>
      </template>
    </el-table-column>
  </el-table>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Delete, Document, Download, Picture, Grid, VideoPlay, Memo, Reading, Box, VideoCamera, Microphone } from '@element-plus/icons-vue'
import { hasPermission } from '@/utils/permission'
import type { OssFile } from '@/api/oss'

defineProps<{ fileList: OssFile[]; fileLoading: boolean }>()
const emit = defineEmits<{ select: [files: OssFile[]]; remove: [file: OssFile]; download: [file: OssFile] }>()
const { t } = useI18n()
const getFileIcon = (fileName: string, fileType: string) => {
  const extension = fileName.split('.').pop()?.toLowerCase() || ''

  // 根据文件扩展名或类型返回对应图标
  if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'svg', 'webp'].includes(extension) || fileType?.split('/')[0] === 'image') {
    return Picture
  }
  if (['doc', 'docx'].includes(extension)) {
    return Document
  }
  if (['xls', 'xlsx'].includes(extension)) {
    return Grid
  }
  if (['ppt', 'pptx'].includes(extension)) {
    return VideoPlay
  }
  if (['txt', 'md'].includes(extension)) {
    return Memo
  }
  if (extension === 'pdf' || fileType === 'application/pdf') {
    return Reading
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(extension) || fileType === 'application/zip') {
    return Box
  }
  if (['mp4', 'avi', 'mov', 'wmv', 'flv'].includes(extension) || fileType?.split('/')[0] === 'video') {
    return VideoCamera
  }
  if (['mp3', 'wav', 'flac', 'aac'].includes(extension) || fileType?.split('/')[0] === 'audio') {
    return Microphone
  }

  return Document // 默认图标
}

// 获取文件图标颜色
const getFileIconColor = (fileType: string) => {
  const colorMap: Record<string, string> = {
    image: '#67C23A',
    document: '#409EFF',
    video: '#E6A23C',
    audio: '#F56C6C',
    archive: 'var(--text-secondary)'
  }
  if (fileType === 'application/pdf' || fileType?.startsWith('text/')) return colorMap.document
  if (fileType === 'application/zip') return colorMap.archive
  return colorMap[fileType?.split('/')[0]] || 'var(--text-regular)'
}

</script>

<style scoped>
.file-name-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.file-icon {
  font-size: 16px;
  flex-shrink: 0;
}

.file-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
