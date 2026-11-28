import { mockDelay } from '@/config/mock'
import { ossProviders, ossKeys } from '../data/oss'
import type { OssKey, OssProvider, OssFile, OssBucket, CreateBucketData, UpdateBucketData, FileQueryParams, BucketQueryParams, UploadFileParams } from '@/api/oss'
import type { PageResult } from '@/types'

const mockOSSKeys = [...ossKeys]
let nextId = Math.max(...mockOSSKeys.map(k => k.id)) + 1

let mockBuckets: OssBucket[] = [
  {
    id: 1,
    bucketName: 'my-bucket-1',
    provider: 'aliyun',
    keyId: 1,
    description: '阿里云存储桶1',
    status: 'active',
    fileCount: 25,
    createTime: '2024-01-15 10:30:00',
    updateTime: '2024-01-15 10:30:00'
  },
  {
    id: 2,
    bucketName: 'my-bucket-2',
    provider: 'tencent',
    keyId: 2,
    description: '腾讯云存储桶1',
    status: 'active',
    fileCount: 12,
    createTime: '2024-01-16 14:20:00',
    updateTime: '2024-01-16 14:20:00'
  },
  {
    id: 3,
    bucketName: 'test-bucket',
    provider: 'qiniu',
    keyId: 3,
    description: '七牛云测试桶',
    status: 'inactive',
    fileCount: 0,
    createTime: '2024-01-17 09:15:00',
    updateTime: '2024-01-17 09:15:00'
  }
]

let mockFiles: OssFile[] = [
  {
    id: 1,
    fileName: 'avatar_20240115_001.jpg',
    originalName: '头像.jpg',
    fileSize: 1024000,
    fileUrl: 'https://example.com/files/avatar_20240115_001.jpg',
    fileType: 'image/jpeg',
    provider: 'aliyun',
    bucketName: 'my-bucket-1',
    fileMd5: 'abc123def456',
    status: 'active',
    fileSizeFormatted: '1.0 MB',
    createTime: '2024-01-15 10:30:00',
    updateTime: '2024-01-15 10:30:00'
  },
  {
    id: 2,
    fileName: 'document_20240116_001.pdf',
    originalName: '重要文档.pdf',
    fileSize: 2048000,
    fileUrl: 'https://example.com/files/document_20240116_001.pdf',
    fileType: 'application/pdf',
    provider: 'tencent',
    bucketName: 'my-bucket-2',
    fileMd5: 'def456ghi789',
    status: 'active',
    fileSizeFormatted: '2.0 MB',
    createTime: '2024-01-16 14:20:00',
    updateTime: '2024-01-16 14:20:00'
  },
  {
    id: 3,
    fileName: 'video_20240117_001.mp4',
    originalName: '演示视频.mp4',
    fileSize: 10240000,
    fileUrl: 'https://example.com/files/video_20240117_001.mp4',
    fileType: 'video/mp4',
    provider: 'qiniu',
    bucketName: 'test-bucket',
    fileMd5: 'ghi789jkl012',
    status: 'active',
    fileSizeFormatted: '10.0 MB',
    createTime: '2024-01-17 09:15:00',
    updateTime: '2024-01-17 09:15:00'
  }
]

let nextBucketId = Math.max(...mockBuckets.map(bucket => bucket.id)) + 1
let nextFileId = Math.max(...mockFiles.map(file => file.id)) + 1
const uploadedFiles = new Map<number, Blob>()
function occupied(bucket: OssBucket) {
  return mockFiles.some(file => file.provider === bucket.provider && file.bucketName === bucket.bucketName)
}
function bucketData(data: CreateBucketData, id?: number) {
  if (data.keyId == null) throw new Error('请选择密钥')
  if (mockBuckets.some(bucket => bucket.id !== id && bucket.provider === data.provider && bucket.bucketName === data.bucketName)) {
    throw new Error('同供应商下已存在相同名称的桶')
  }
  return { ...data, keyId: data.keyId, description: data.description ?? '' }
}

export class MockOSSService {
  // 获取OSS服务商列表
  static async getOssProviders(): Promise<OssProvider[]> {
    const providersWithKeys = ossProviders.map(provider => ({
      ...provider,
      keys: mockOSSKeys.filter(key => key.ossProvider === provider.providerName)
    }))
    return providersWithKeys
  }

  // 获取OSS服务商详情
  static async getOssProvider(providerName: string): Promise<OssProvider> {
    const provider = ossProviders.find(p => p.providerName === providerName)

    if (!provider) {
      throw new Error(`OSS服务商 "${providerName}" 不存在`)
    }

    return {
      ...provider,
      keys: mockOSSKeys.filter(key => key.ossProvider === providerName)
    }
  }

  // 创建OSS服务商
  static async createOssProvider(providerData: Partial<OssProvider>): Promise<OssProvider> {
    const newProvider: OssProvider = {
      providerName: providerData.providerName || '',
      displayName: providerData.displayName || '',
      description: providerData.description || '',
      status: providerData.status || 'active',
      keys: []
    }

    ossProviders.push(newProvider)
    return { ...newProvider }
  }

  // 更新OSS服务商
  static async updateOssProvider(providerName: string, providerData: Partial<OssProvider>): Promise<OssProvider> {
    const index = ossProviders.findIndex(p => p.providerName === providerName)

    if (index === -1) {
      throw new Error(`OSS服务商 "${providerName}" 不存在`)
    }

    const updatedProvider = {
      ...ossProviders[index],
      ...providerData
    }

    ossProviders[index] = updatedProvider
    return { ...updatedProvider }
  }

  // 删除OSS服务商
  static async deleteOssProvider(providerName: string): Promise<void> {
    const index = ossProviders.findIndex(p => p.providerName === providerName)

    if (index === -1) {
      throw new Error(`OSS服务商 "${providerName}" 不存在`)
    }

    ossProviders.splice(index, 1)
  }

  // 添加OSS密钥
  static async createOssKey(providerName: string, keyData: Partial<OssKey>): Promise<OssKey> {
    const provider = ossProviders.find(p => p.providerName === providerName)

    if (!provider) {
      throw new Error(`OSS服务商 "${providerName}" 不存在`)
    }

    const newKey: OssKey = {
      id: nextId++,
      ossProvider: providerName,
      accessKeyId: keyData.accessKeyId || '',
      accessKeySecret: keyData.accessKeySecret || '',
      endpoint: keyData.endpoint || '',
      defaultBucket: keyData.defaultBucket || '',
      region: keyData.region || '',
      customDomain: keyData.customDomain || '',
      remark: keyData.remark || '',
      status: keyData.status || 'active',
      extraConfig: keyData.extraConfig || '{}',
      createTime: new Date().toISOString()
    }

    mockOSSKeys.push(newKey)
    return { ...newKey }
  }

  // 删除OSS密钥
  static async deleteOssKey(providerName: string, keyId: number): Promise<void> {
    const keyIndex = mockOSSKeys.findIndex(k => k.id === keyId && k.ossProvider === providerName)

    if (keyIndex === -1) {
      throw new Error(`OSS密钥 "${keyId}" 不存在`)
    }

    mockOSSKeys.splice(keyIndex, 1)
  }

  // 更新OSS密钥
  static async updateOssKey(providerName: string, keyId: number, data: Partial<OssKey>): Promise<OssKey> {
    const keyIndex = mockOSSKeys.findIndex(k => k.id === keyId && k.ossProvider === providerName)

    if (keyIndex === -1) {
      throw new Error(`OSS密钥 "${keyId}" 不存在`)
    }

    const updatedKey = {
      ...mockOSSKeys[keyIndex],
      ...data,
      id: keyId,
      ossProvider: providerName
    }
    mockOSSKeys[keyIndex] = updatedKey
    return { ...updatedKey }
  }

  // 更新OSS服务商状态
  static async updateOssProviderStatus(providerName: string, status: 'active' | 'inactive'): Promise<OssProvider> {
    const provider = ossProviders.find(p => p.providerName === providerName)

    if (!provider) {
      throw new Error(`OSS服务商 "${providerName}" 不存在`)
    }

    provider.status = status

    return { ...provider }
  }

  // 更新OSS密钥状态
  static async updateOssKeyStatus(providerName: string, keyId: number, status: string): Promise<void> {
    const keyIndex = mockOSSKeys.findIndex(k => k.id === keyId && k.ossProvider === providerName)
    
    if (keyIndex === -1) {
      throw new Error(`OSS密钥不存在`)
    }
    
    mockOSSKeys[keyIndex].status = status as 'active' | 'inactive'
  }

  // 获取存储桶列表
  static async getBucketPage(params: BucketQueryParams): Promise<PageResult<OssBucket>> {
    await mockDelay()

    let filteredBuckets = [...mockBuckets]
    
    // 应用过滤条件
    if (params.bucketName) {
      filteredBuckets = filteredBuckets.filter(bucket => 
        bucket.bucketName.toLowerCase().includes(params.bucketName!.toLowerCase())
      )
    }
    if (params.provider) {
      filteredBuckets = filteredBuckets.filter(bucket => bucket.provider === params.provider)
    }
    if (params.status) {
      filteredBuckets = filteredBuckets.filter(bucket => bucket.status === params.status)
    }
    
    // 分页处理
    const pageSize = params.pageSize || 10
    const pageNum = params.pageNum || 1
    const startIndex = (pageNum - 1) * pageSize
    const endIndex = startIndex + pageSize
    const pagedBuckets = filteredBuckets.slice(startIndex, endIndex)
    
    return {
      records: pagedBuckets.map(bucket => ({ ...bucket, fileCount: mockFiles.filter(
        file => file.provider === bucket.provider && file.bucketName === bucket.bucketName,
      ).length })),
      total: filteredBuckets.length,
      size: pageSize,
      current: pageNum,
      pages: Math.ceil(filteredBuckets.length / pageSize),
      hasPrevious: pageNum > 1,
      hasNext: pageNum < Math.ceil(filteredBuckets.length / pageSize)
    }
  }

  // 创建存储桶
  static async createBucket(data: CreateBucketData): Promise<void> {
    await mockDelay()
    const now = new Date().toISOString()
    mockBuckets.unshift({ ...bucketData(data), id: nextBucketId++, fileCount: 0, createTime: now, updateTime: now })
  }

  // 更新存储桶
  static async updateBucket(data: UpdateBucketData): Promise<void> {
    await mockDelay()
    const bucket = mockBuckets.find(row => row.id === data.id)
    if (!bucket) throw new Error('桶不存在')
    if (occupied(bucket)) throw new Error('桶下存在文件，无法修改')
    Object.assign(bucket, bucketData(data, bucket.id), { updateTime: new Date().toISOString() })
  }

  // 删除存储桶
  static async deleteBuckets(ids: number[]): Promise<boolean> {
    await mockDelay()
    if (mockBuckets.some(bucket => ids.includes(bucket.id) && occupied(bucket))) {
      throw new Error('桶下存在文件，无法删除')
    }
    mockBuckets = mockBuckets.filter(bucket => !ids.includes(bucket.id))
    return true
  }

  // 获取文件列表
  static async getFilePage(params: FileQueryParams): Promise<PageResult<OssFile>> {
    await mockDelay()

    let filteredFiles = [...mockFiles]
    
    // 应用过滤条件
    if (params.fileName) {
      filteredFiles = filteredFiles.filter(file => 
        file.fileName.toLowerCase().includes(params.fileName!.toLowerCase())
      )
    }
    if (params.originalName) {
      filteredFiles = filteredFiles.filter(file => 
        file.originalName.toLowerCase().includes(params.originalName!.toLowerCase())
      )
    }
    if (params.fileType) {
      filteredFiles = filteredFiles.filter(file => file.fileType === params.fileType)
    }
    if (params.provider) {
      filteredFiles = filteredFiles.filter(file => file.provider === params.provider)
    }
    if (params.bucketName) {
      filteredFiles = filteredFiles.filter(file => file.bucketName === params.bucketName)
    }
    if (params.status) {
      filteredFiles = filteredFiles.filter(file => file.status === params.status)
    }
    
    // 分页处理
    const pageSize = params.pageSize || 10
    const pageNum = params.pageNum || 1
    const startIndex = (pageNum - 1) * pageSize
    const endIndex = startIndex + pageSize
    const pagedFiles = filteredFiles.slice(startIndex, endIndex)
    
    return {
      records: pagedFiles.map(file => ({ ...file })),
      total: filteredFiles.length,
      size: pageSize,
      current: pageNum,
      pages: Math.ceil(filteredFiles.length / pageSize),
      hasPrevious: pageNum > 1,
      hasNext: pageNum < Math.ceil(filteredFiles.length / pageSize)
    }
  }

  // 上传文件
  static async uploadFile(params: UploadFileParams): Promise<OssFile> {
    await mockDelay()
    
    const bucket = mockBuckets.find(row => row.provider === params.provider && row.bucketName === params.bucketName)
    if (!bucket || bucket.status !== 'active') throw new Error('存储桶不存在或已停用')
    const mockFile: OssFile = {
      id: nextFileId++,
      fileName: `upload_${Date.now()}_${params.file.name}`,
      originalName: params.file.name,
      fileSize: params.file.size,
      fileUrl: `https://example.com/files/upload_${Date.now()}_${params.file.name}`,
      fileType: params.file.type,
      provider: params.provider,
      bucketName: params.bucketName,
      fileMd5: `md5_${Date.now()}`,
      status: 'active',
      fileSizeFormatted: `${(params.file.size / 1024 / 1024).toFixed(1)} MB`,
      createTime: new Date().toISOString().replace('T', ' ').substring(0, 19),
      updateTime: new Date().toISOString().replace('T', ' ').substring(0, 19)
    }
    
    mockFiles.unshift(mockFile)
    uploadedFiles.set(mockFile.id, params.file)
    return { ...mockFile }
  }

  // 删除文件
  static async deleteFiles(ids: number[]): Promise<boolean> {
    await mockDelay()
    mockFiles = mockFiles.filter(file => !ids.includes(file.id))
    for (const id of ids) uploadedFiles.delete(id)
    return true
  }

  // 下载文件
  static async downloadFile(id: number): Promise<Blob> {
    await mockDelay()
    
    if (!mockFiles.some(file => file.id === id)) throw new Error('文件不存在或已被删除')
    const uploaded = uploadedFiles.get(id)
    if (uploaded) return uploaded

    // 预置演示文件只有元数据
    const content = `Mock file content for file ID: ${id}`
    return new Blob([content], { type: 'text/plain' })
  }

  /** @deprecated 请使用 getOssProviders。 */
  static getOSSProviders = MockOSSService.getOssProviders
  /** @deprecated 请使用 getOssProvider。 */
  static getOSSProvider = MockOSSService.getOssProvider
  /** @deprecated 请使用 createOssProvider。 */
  static createOSSProvider = MockOSSService.createOssProvider
  /** @deprecated 请使用 updateOssProvider。 */
  static updateOSSProvider = MockOSSService.updateOssProvider
  /** @deprecated 请使用 deleteOssProvider。 */
  static deleteOSSProvider = MockOSSService.deleteOssProvider
  /** @deprecated 请使用 createOssKey。 */
  static addOSSKey = MockOSSService.createOssKey
  /** @deprecated 请使用 deleteOssKey。 */
  static deleteOSSKey = MockOSSService.deleteOssKey
  /** @deprecated 请使用 updateOssKey。 */
  static updateOSSKey = MockOSSService.updateOssKey
  /** @deprecated 请使用 updateOssProviderStatus。 */
  static updateOSSProviderStatus = MockOSSService.updateOssProviderStatus
  /** @deprecated 请使用 updateOssKeyStatus。 */
  static updateOSSKeyStatus = MockOSSService.updateOssKeyStatus
  /** @deprecated 请使用 getBucketPage。 */
  static getBucketList = MockOSSService.getBucketPage
  /** @deprecated 请使用 getFilePage。 */
  static getFileList = MockOSSService.getFilePage
}
