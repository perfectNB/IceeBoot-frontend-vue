export interface FieldConfig {
  chineseName: string
  englishName: string
  searchable: boolean
  required: boolean
  sortValue: number
  canAddEdit: boolean
  showInTable: boolean
  formType: 'input' | 'number' | 'textarea' | 'select' | 'switch' | 'date' | 'datetime'
  exampleValue: string
}

export interface ConfigForm {
  fileName: string
  pageTitle: string
  pageDescription: string
}

export interface GeneratedCode {
  vue: string
  mockData: string
  mockService: string
  api: string
  types: string
}


const controls = new Set(['input', 'number', 'textarea', 'select', 'switch', 'date', 'datetime'])
const reserved = new Set(['id', 'createTime', 'updateTime', 'pageNum', 'pageSize', 'constructor', 'prototype', '__proto__'])

export function validFields(value: unknown): value is FieldConfig[] {
  if (!Array.isArray(value)) return false
  const names = new Set<string>()
  for (const field of value) {
    if (!field || typeof field.englishName !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(field.englishName)
        || reserved.has(field.englishName) || names.has(field.englishName)
        || typeof field.chineseName !== 'string' || typeof field.exampleValue !== 'string'
        || !controls.has(field.formType) || !Number.isFinite(field.sortValue)
        || !['searchable', 'required', 'canAddEdit', 'showInTable'].every(key => typeof field[key] === 'boolean')) return false
    names.add(field.englishName)
  }
  return true
}

export function fieldType(field: FieldConfig) {
  if (field.formType === 'number') return 'number'
  if (field.formType === 'switch') return 'boolean'
  return 'string'
}

export function fieldDefault(field: FieldConfig, example = false): string {
  const value = example ? field.exampleValue : ''
  switch (field.formType) {
    case 'number': return String(Number.isFinite(Number(value)) ? Number(value) : 0)
    case 'switch': return String(value === 'true')
    default: return literal(value)
  }
}

export function literal(value: string): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

export function attribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
