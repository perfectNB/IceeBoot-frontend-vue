<template>
  <div class="redis-management admin-page">
    <AdminPageHeader :title="t('redisManagement.pageTitle')" :description="t('redisManagement.pageDescription')">
      <el-button
        type="primary"
        @click="handleCreate"
        v-if="hasPermission('monitor:redis:create')"
      >
        <el-icon><Plus /></el-icon>
        {{ t('redisManagement.actions.addCache') }}
      </el-button>
      <el-button
        type="danger"
        @click="handleBatchDelete"
        :disabled="selectedRedisItems.length === 0"
        v-if="hasPermission('monitor:redis:delete')"
      >
        <el-icon><Delete /></el-icon>
        {{ t('redisManagement.actions.batchDelete') }}
      </el-button>
    </AdminPageHeader>

    <!-- 搜索区域 -->
    <div class="search-section">
      <el-form :model="searchForm" inline>
        <el-form-item :label="t('redisManagement.search.keyName')">
          <el-input
            v-model="searchForm.key"
            :placeholder="t('redisManagement.search.enterKeyName')"
            clearable
            style="width: 200px"
          />
        </el-form-item>
        <el-form-item :label="t('redisManagement.search.dataType')">
          <el-select
            v-model="searchForm.type"
            :placeholder="t('redisManagement.search.selectDataType')"
            clearable
            style="width: 150px"
          >
            <el-option :label="t('redisManagement.dataTypes.string')" value="string" />
            <el-option :label="t('redisManagement.dataTypes.hash')" value="hash" />
            <el-option :label="t('redisManagement.dataTypes.list')" value="list" />
            <el-option :label="t('redisManagement.dataTypes.set')" value="set" />
            <el-option :label="t('redisManagement.dataTypes.zset')" value="zset" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleSearch" :loading="loading">
            <el-icon><Search /></el-icon>
            {{ t('redisManagement.actions.search') }}
          </el-button>
          <el-button @click="handleReset">
            <el-icon><Refresh /></el-icon>
            {{ t('redisManagement.actions.reset') }}
          </el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 数据表格 -->
    <div class="table-section">
      <el-table
        :data="redisData"
        v-loading="loading"
        stripe
        border
        style="width: 100%"
        @selection-change="handleSelectionChange"
      >
        <el-table-column type="selection" width="55" />
        <el-table-column prop="key" :label="t('redisManagement.table.keyName')" min-width="200" show-overflow-tooltip />
        <el-table-column prop="type" :label="t('redisManagement.table.dataType')" width="120">
          <template #default="{ row }">
            <el-tag :type="getTypeTagType(row.type)">{{ getTypeLabel(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="value" :label="t('redisManagement.table.value')" min-width="300" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="redis-value">{{ formatValue(row.value) }}{{ row.truncated ? '…' : '' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="ttl" :label="t('redisManagement.table.ttl')" width="120">
          <template #default="{ row }">
            <span v-if="row.ttl === -1">{{ t('redisManagement.table.neverExpire') }}</span>
            <span v-else-if="row.ttl === -2">{{ t('redisManagement.table.expired') }}</span>
            <span v-else>{{ row.ttl }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="size" :label="t('redisManagement.table.size')" width="100">
          <template #default="{ row }">
            {{ row.truncated && row.type !== 'string' ? '≥ ' : '' }}{{ formatSize(row.size) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('redisManagement.table.operation')" width="200" fixed="right">
          <template #default="{ row }">
            <el-button
              type="primary"
              size="small"
              @click="handleView(row)"
              v-if="hasPermission('monitor:redis:view')"
            >
              <el-icon><View /></el-icon>
              {{ t('redisManagement.actions.view') }}
            </el-button>
            <el-button
              type="danger"
              size="small"
              @click="handleDelete(row)"
              v-if="hasPermission('monitor:redis:delete')"
            >
              <el-icon><Delete /></el-icon>
              {{ t('redisManagement.actions.delete') }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-section">
        <el-pagination
          v-model:current-page="pagination.current"
          v-model:page-size="pagination.size"
          :page-sizes="[10, 20, 50, 100]"
          :total="pagination.total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 查看详情对话框 -->
    <el-dialog
      v-model="viewDialogVisible"
      :title="t('redisManagement.viewDialog.title')"
      width="60%"
      :before-close="handleCloseViewDialog"
    >
      <div class="redis-detail">
        <div v-if="currentRedisItem">
          <el-descriptions :column="2" border>
            <el-descriptions-item :label="t('redisManagement.viewDialog.keyName')">{{ currentRedisItem.key }}</el-descriptions-item>
            <el-descriptions-item :label="t('redisManagement.viewDialog.dataType')">
              <el-tag :type="getTypeTagType(currentRedisItem.type)">{{ getTypeLabel(currentRedisItem.type) }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item :label="t('redisManagement.viewDialog.ttl')">
              <span v-if="currentRedisItem.ttl === -1">{{ t('redisManagement.table.neverExpire') }}</span>
              <span v-else-if="currentRedisItem.ttl === -2">{{ t('redisManagement.table.expired') }}</span>
              <span v-else>{{ t('redisManagement.viewDialog.ttlSeconds', { ttl: currentRedisItem.ttl }) }}</span>
            </el-descriptions-item>
            <el-descriptions-item :label="t('redisManagement.viewDialog.size')">{{ currentRedisItem.truncated && currentRedisItem.type !== 'string' ? '≥ ' : '' }}{{ formatSize(currentRedisItem.size) }}</el-descriptions-item>
          </el-descriptions>

          <div class="value-section" style="margin-top: 20px;">
            <h4>{{ t('redisManagement.viewDialog.dataContent') }}</h4>
            <el-alert v-if="currentRedisItem.truncated" type="info" :closable="false" :title="t('redisManagement.viewDialog.previewOnly')" />
            <el-input
              :model-value="formatValueForDisplay(currentRedisItem.value)"
              type="textarea"
              :rows="10"
              readonly
              style="margin-top: 10px;"
            />
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="viewDialogVisible = false">{{ t('redisManagement.actions.close') }}</el-button>
      </template>
    </el-dialog>

    <!-- 新增Redis缓存对话框 -->
    <RedisCreateDialog v-model="createDialogVisible" @created="loadRedisData" />
  </div>
</template>

<script setup lang="ts">
import { useLatestLoad } from '@/composables/useLatestLoad'
import RedisCreateDialog from './components/RedisCreateDialog.vue'
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import { ref, reactive, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search, Refresh, View, Delete, Plus } from '@element-plus/icons-vue'
import { getRedisKeyPage, deleteRedisKey, deleteRedisKeys } from '@/api/redis'
import { hasPermission } from '@/utils/permission'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

interface RedisItem {
  key: string
  type: string
  value: string | number | object | boolean
  ttl: number
  size: string
  truncated?: boolean
}

interface SearchForm {
  key: string
  type: string
}

interface Pagination {
  current: number
  size: number
  total: number
  pages: number
}

// 响应式数据
const redisData = ref<RedisItem[]>([])
const viewDialogVisible = ref(false)
const currentRedisItem = ref<RedisItem | null>(null)
const selectedRedisItems = ref<RedisItem[]>([])

// 新增对话框相关
const createDialogVisible = ref(false)
// 搜索表单
const searchForm = reactive<SearchForm>({
  key: '',
  type: ''
})

// 分页
const pagination = reactive<Pagination>({
  current: 1,
  size: 20,
  total: 0,
  pages: 0
})

// 获取Redis数据
const { loading, load: loadRedisData } = useLatestLoad(
  () => {
    const params = {
      pageNum: pagination.current,
      pageSize: pagination.size,
      key: searchForm.key,
      type: searchForm.type
    }
    return getRedisKeyPage(params)
  },
  response => {
    redisData.value = response.records
    pagination.total = response.total
    pagination.current = response.current
    pagination.size = response.size
    pagination.pages = response.pages
  },
  () => ElMessage.error(t('redisManagement.messages.loadFailed')),
)

// 搜索
const handleSearch = () => {
  pagination.current = 1
  loadRedisData()
}

// 重置
const handleReset = () => {
  searchForm.key = ''
  searchForm.type = ''
  pagination.current = 1
  loadRedisData()
}

// 查看详情
const handleView = (row: RedisItem) => {
  currentRedisItem.value = { ...row }
  viewDialogVisible.value = true
}

// 删除
const handleDelete = async (row: RedisItem) => {
  try {
    await ElMessageBox.confirm(
      t('redisManagement.confirm.deleteMessage', { key: row.key }),
      t('redisManagement.confirm.deleteTitle'),
      {
        confirmButtonText: t('redisManagement.confirm.confirmButton'),
        cancelButtonText: t('redisManagement.confirm.cancelButton'),
        type: 'warning'
      }
    )

    await deleteRedisKey(row.key)
    ElMessage.success(t('redisManagement.messages.deleteSuccess'))
    loadRedisData()
  } catch (error: unknown) {
    if (error !== 'cancel') {
      console.error('删除失败:', error)
      ElMessage.error(t('redisManagement.messages.deleteFailed'))
    }
  }
}

// 分页大小改变
const handleSizeChange = (size: number) => {
  pagination.size = size
  pagination.current = 1
  loadRedisData()
}

// 当前页改变
const handleCurrentChange = (page: number) => {
  pagination.current = page
  loadRedisData()
}

// 关闭查看对话框
const handleCloseViewDialog = () => {
  viewDialogVisible.value = false
  currentRedisItem.value = null
}

// 获取类型标签类型
const getTypeTagType = (type: string) => {
  const typeMap: Record<string, string> = {
    string: 'primary',
    hash: 'success',
    list: 'warning',
    set: 'info',
    zset: 'danger'
  }
  return typeMap[type] || 'default'
}

// 获取类型标签文本
const getTypeLabel = (type: string) => {
  const typeMap: Record<string, string> = {
    string: t('redisManagement.dataTypes.string'),
    hash: t('redisManagement.dataTypes.hash'),
    list: t('redisManagement.dataTypes.list'),
    set: t('redisManagement.dataTypes.set'),
    zset: t('redisManagement.dataTypes.zset')
  }
  return typeMap[type] || type
}

// 选择变更
const handleSelectionChange = (selection: RedisItem[]) => {
  selectedRedisItems.value = selection
}

// 批量删除Redis键
const handleBatchDelete = async () => {
  try {
    await ElMessageBox.confirm(
      t('redisManagement.confirm.batchDeleteMessage', { count: selectedRedisItems.value.length }),
      t('redisManagement.confirm.batchDeleteTitle'),
      {
        confirmButtonText: t('redisManagement.confirm.confirmButton'),
        cancelButtonText: t('redisManagement.confirm.cancelButton'),
        type: 'warning'
      }
    )

    // 提取键名数组
    const keys = selectedRedisItems.value.map(item => item.key)

    // 批量删除Redis键
    await deleteRedisKeys(keys)

    ElMessage.success(t('redisManagement.messages.batchDeleteSuccess', { count: selectedRedisItems.value.length }))
    selectedRedisItems.value = []
    loadRedisData()
  } catch (error: unknown) {
    if (error !== 'cancel') {
      console.error('批量删除Redis键失败:', error)
      ElMessage.error(t('redisManagement.messages.batchDeleteFailed'))
    }
  }
}

// 格式化值显示
const formatValue = (value: string | number | object | boolean) => {
  if (typeof value === 'string') {
    return value.length > 100 ? value.substring(0, 100) + '...' : value
  }
  if (typeof value === 'object') {
    const str = JSON.stringify(value, null, 2)
    return str.length > 100 ? str.substring(0, 100) + '...' : str
  }
  return String(value)
}

// 格式化值用于详情显示
const formatValueForDisplay = (value: string | number | object | boolean) => {
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'object') {
    return JSON.stringify(value, null, 2)
  }
  return String(value)
}

// 格式化大小显示
const formatSize = (size: string | number) => {
  const sizeNum = typeof size === 'string' ? parseInt(size) : size
  if (isNaN(sizeNum)) {
    return size + ' KB'
  }
  // 假设后端返回的是字节数，转换为KB
  const sizeInKB = (sizeNum / 1024).toFixed(2)
  return sizeInKB + ' KB'
}

// 新增Redis缓存相关函数
const handleCreate = () => {
  createDialogVisible.value = true
}

// 组件挂载时加载数据
onMounted(() => {
  loadRedisData()
})
</script>

<style scoped>
.redis-management {
  padding: 20px;
}

.search-section {
  background: var(--bg-color);
  padding: 20px;
  border-radius: 8px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  margin-bottom: 20px;
}

.table-section {
  background: var(--bg-color);
  padding: 20px;
  border-radius: 8px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.pagination-section {
  margin-top: 20px;
  display: flex;
  justify-content: flex-end;
}

.redis-value {
  font-family: 'Courier New', monospace;
  font-size: 12px;
}

.redis-detail .value-section h4 {
  margin: 0;
  color: var(--text-primary);
}

:deep(.el-table .el-table__cell) {
  padding: 12px 0;
}

:deep(.el-button + .el-button) {
  margin-left: 8px;
}

</style>
