import type { ConfigForm, FieldConfig } from './schema'

export function generateApiCode(configForm: ConfigForm, fields: FieldConfig[], selectedApis: string[]): string {
  const entityName = configForm.fileName
  const entityNameLower = entityName.toLowerCase()

  const writeKeys = fields.filter(field => field.canAddEdit).map(field => field.englishName)
  const writeHelper = selectedApis.includes('create') || selectedApis.includes('update')
    ? `function writableFields(data: ${entityName}CreateData) {\n  return { ${writeKeys.map(key => key + ': data.' + key).join(', ')} }\n}\n\n`
    : ''

  const apiMethods = selectedApis.map(api => {
    if (api === 'list') {
      return `// 获取${entityName}列表
export const get${entityName}Page = async (params: Record<string, string | number | boolean | undefined> & { pageNum?: number; pageSize?: number }): Promise<PageResult<${entityName}>> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return await Mock${entityName}Service.get${entityName}List(params)
  } else {
    // 调用真实API
    return await request.get<PageResult<${entityName}>>('/api/v1/${entityNameLower}', params)
  }
}

export const get${entityName}List = get${entityName}Page`
    } else if (api === 'create') {
      return `// 创建${entityName}
export const create${entityName} = async (data: ${entityName}CreateData): Promise<void> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    await Mock${entityName}Service.create${entityName}(writableFields(data))
  } else {
    // 调用真实API
    await request.post('/api/v1/${entityNameLower}', writableFields(data))
  }
}`
    } else if (api === 'update') {
      return `// 更新${entityName}
export const update${entityName} = async (id: string | number, data: ${entityName}CreateData): Promise<void> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    await Mock${entityName}Service.update${entityName}(id, writableFields(data))
  } else {
    // 调用真实API
    const requestData = { ...writableFields(data), id }
    await request.put('/api/v1/${entityNameLower}', requestData)
  }
}`
    } else if (api === 'delete') {
      return `// 删除${entityName}（批量删除）
export const delete${entityName}s = async (ids: (string | number)[]): Promise<boolean> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return await Mock${entityName}Service.delete${entityName}s(ids)
  } else {
    // 调用真实API
    await request.delete('/api/v1/${entityNameLower}', {}, {
      data: ids
    })
    return true
  }
}

// 删除单个${entityName}（兼容性保留）
export const delete${entityName} = async (id: string | number): Promise<boolean> => {
  return await delete${entityName}s([id])
}`
    } else if (api === 'detail') {
      return `// 获取${entityName}详情
export const get${entityName}ById = async (id: string | number): Promise<${entityName}> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return await Mock${entityName}Service.get${entityName}ById(id)
  } else {
    // 调用真实API
    return await request.get<${entityName}>('/api/v1/${entityNameLower}/' + encodeURIComponent(String(id)))
  }
}`
    }
    return ''
  }).filter(Boolean).join('\n\n')

  return `import { request } from '@/utils/request'
import type { ${entityName}, ${entityName}CreateData, PageResult } from '@/types'
import { isMockEnabled } from '@/config/mock'
import { Mock${entityName}Service } from '@/mock/services/${entityNameLower}'

${writeHelper}${apiMethods}`
}
