import { fieldDefault, type ConfigForm, type FieldConfig } from './schema'

export function generateMockServiceCode(configForm: ConfigForm, fields: FieldConfig[]): string {
  const entityName = configForm.fileName

  return `/**
 * Mock${entityName}服务
 */

import type { ${entityName}, ${entityName}CreateData, PageResult } from '@/types'
import { mock${entityName}s } from '../data/${entityName.toLowerCase()}'
import { mockLog, mockDelay } from '@/config/mock'

export class Mock${entityName}Service {

  // 获取${entityName}列表
  static async get${entityName}List(params: Record<string, string | number | boolean | undefined> & { pageNum?: number; pageSize?: number }): Promise<PageResult<${entityName}>> {
    await mockDelay()
    mockLog('获取${entityName}列表', params)

    let filteredList = [...mock${entityName}s]

    const searchable = ${JSON.stringify(fields.filter(f => f.searchable).map(f => f.englishName))} as const
    filteredList = filteredList.filter(row => searchable.every(key => {
      const value = params[key]
      return value == null || value === '' || String(row[key] ?? '').toLowerCase().includes(String(value).toLowerCase())
    }))
    if (params.keyword && searchable.length) {
      const term = String(params.keyword).toLowerCase()
      filteredList = filteredList.filter(row => searchable.some(key => String(row[key] ?? '').toLowerCase().includes(term)))
    }

    // 分页参数默认值
    const pageNum = params.pageNum || 1
    const pageSize = params.pageSize || 10

    // 分页
    const total = filteredList.length
    const start = (pageNum - 1) * pageSize
    const end = start + pageSize
    const records = filteredList.slice(start, end)
    const pages = Math.ceil(total / pageSize)

    return {
      records,
      total,
      current: pageNum,
      size: pageSize,
      pages,
      hasPrevious: pageNum > 1,
      hasNext: pageNum < pages
    }
  }

  // 获取所有${entityName}
  static async getAll${entityName}s(): Promise<${entityName}[]> {
    await mockDelay()
    mockLog('获取所有${entityName}')
    return [...mock${entityName}s]
  }

  // 根据ID获取${entityName}
  static async get${entityName}ById(id: string | number): Promise<${entityName}> {
    await mockDelay()
    mockLog('根据ID获取${entityName}', { id })

    const item = mock${entityName}s.find(r => String(r.id) === String(id))
    if (!item) {
      throw new Error('${entityName}不存在')
    }

    return item
  }

  // 创建${entityName}
  static async create${entityName}(data: ${entityName}CreateData): Promise<${entityName}> {
    await mockDelay()
    mockLog('创建${entityName}', data)

    const newItem: ${entityName} = {
      id: Math.max(0, ...mock${entityName}s.map(r => Number(r.id)).filter(Number.isSafeInteger)) + 1,
${fields.map(field => {
        const value = fieldDefault(field, true)
        return `      ${field.englishName}: ${field.canAddEdit ? `data.${field.englishName} ?? ${value}` : value}`
      }).join(',\n')},
      createTime: new Date().toISOString(),
      updateTime: new Date().toISOString()
    }

    mock${entityName}s.push(newItem)
    return newItem
  }

  // 更新${entityName}
  static async update${entityName}(id: string | number, data: ${entityName}CreateData): Promise<${entityName}> {
    await mockDelay()
    mockLog('更新${entityName}', { id, data })

    const index = mock${entityName}s.findIndex(r => String(r.id) === String(id))
    if (index === -1) {
      throw new Error('${entityName}不存在')
    }

    const updatedItem = {
      ...mock${entityName}s[index],
      ...data,
      id: id,
      updateTime: new Date().toISOString()
    }

    mock${entityName}s[index] = updatedItem
    return updatedItem
  }

  // 删除${entityName}（批量删除）
  static async delete${entityName}s(ids: (string | number)[]): Promise<boolean> {
    await mockDelay()
    mockLog('批量删除${entityName}', { ids })

    ids.forEach(id => {
      const index = mock${entityName}s.findIndex(r => String(r.id) === String(id))
      if (index !== -1) {
        mock${entityName}s.splice(index, 1)
      }
    })
    return true
  }

  // 删除单个${entityName}（兼容性保留）
  static async delete${entityName}(id: string | number): Promise<boolean> {
    await mockDelay()
    mockLog('删除${entityName}', { id })

    const index = mock${entityName}s.findIndex(r => String(r.id) === String(id))
    if (index === -1) {
      throw new Error('${entityName}不存在')
    }

    mock${entityName}s.splice(index, 1)
    return true
  }
}`
}


export function generateMockDataCode(config: ConfigForm, fields: FieldConfig[]): string {
  const entity = config.fileName
  const rows = Array.from({ length: 10 }, (_, index) => {
    const data = fields.map(field => `    ${field.englishName}: ${fieldDefault(field, true)}`)
    const date = `2025-08-${String(index + 1).padStart(2, '0')} 10:00:00`
    return [`  {\n    id: ${index + 1}`, ...data, `    createTime: '${date}'`, `    updateTime: '${date}'\n  }`].join(',\n')
  })
  return `import type { ${entity} } from '@/types'\n\nexport const mock${entity}s: ${entity}[] = [\n${rows.join(',\n')}\n]\n`
}
