import { fieldType, type ConfigForm, type FieldConfig } from './schema'

export function generateTypesCode(config: ConfigForm, fields: FieldConfig[]): string {
  const entity = config.fileName
  const declare = (field: FieldConfig) => `  ${field.englishName}${field.required ? '' : '?'}: ${fieldType(field)}`
  return `export interface ${entity} {
  id: string | number
${fields.map(declare).join('\n')}
  createTime: string
  updateTime: string
}

export interface ${entity}SearchForm {
${fields.filter(f => f.searchable).map(f => `  ${f.englishName}?: ${fieldType(f)}`).join('\n')}
  pageNum?: number
  pageSize?: number
}

export type ${entity}CreateData = Pick<${entity}, ${fields.filter(f => f.canAddEdit).map(f => JSON.stringify(f.englishName)).join(' | ') || 'never'}>
`
}
