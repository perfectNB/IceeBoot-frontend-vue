// @author CodeIcee
import type { AgentConsoleApi, KnowledgeDetail, KnowledgeDocumentInput, KnowledgeHit } from '@/api/agentConsole'
import { capabilities, copy, nextId, removeRow, saveRow } from './agentCatalog'
import { demoUserId } from './auth'

const documents = new Map<string, KnowledgeDetail[]>()
const sources = new Map<number, File>()

// 演示文档按登录用户和库隔离，外部知识连接没有本地目录。
function library(id: number) {
  if (!capabilities.some(row => row.id === id && row.kind === 'KNOWLEDGE' && row.tool?.kind === 'LOCAL')) {
    throw new Error('本地知识库不存在')
  }
  const key = demoUserId() + ':' + id
  if (!documents.has(key)) documents.set(key, [])
  return documents.get(key)!
}

// 本地预览按固定长度划分文本，检索结果始终能定位到原文。
function chunks(text: string) {
  return text.match(/[\s\S]{1,600}/gu) || []
}

// 更新操作只覆盖目标文档，不允许同名新增。
function save(libraryId: number, value: KnowledgeDocumentInput, id?: number) {
  const rows = library(libraryId)
  if (!value.name.trim() || !value.content.trim() || value.name.length > 160 || value.content.length > 200000) throw new Error('文档不符合要求')
  if (rows.some(row => row.id !== id && row.name === value.name)) throw new Error('文档名称重复')
  if (!id && rows.length >= 100) throw new Error('文档数量已达上限')
  const row = { id: id ?? nextId(), ...value, characterCount: value.content.length,
    chunkCount: chunks(value.content).length, updatedAt: new Date().toISOString() }
  if (!id) {
    rows.push(copy(row))
    return copy(row)
  }
  return saveRow(rows, row)
}

type DocumentMethods = 'downloadKnowledge' | 'importKnowledge' | 'documents' | 'document' | 'addDocument' | 'editDocument' | 'removeDocument' | 'searchKnowledge'
export const mockKnowledge: Pick<AgentConsoleApi, DocumentMethods> = {
  // 先按当前用户检查文档归属，再返回原始文件。
  downloadKnowledge: async (id, documentId) => {
    const row = library(id).find(row => row.id === documentId)
    const file = sources.get(documentId)
    if (!row?.hasSource || !file) throw new Error('原件不存在')
    return file
  },
  // 演示环境仅解析文本，二进制文档解析交由真实后端。
  importKnowledge: async (id, file) => {
    if (!/\.(txt|md|markdown|csv)$/i.test(file.name)) throw new Error('演示模式仅支持文本和 CSV')
    if (file.size > 2 * 1024 * 1024) throw new Error('单份文件不能超过 2 MiB')
    const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).replace(/\r\n/g, '\n')
    const match = library(id).find(row => row.content === content)
    if (match) return { documentId: match.id, name: match.name, duplicate: true }
    const created = save(id, { name: file.name, content })
    const row = library(id).find(item => item.id === created.id)
    if (row) {
      row.hasSource = true
      sources.set(created.id, file)
    }
    return { documentId: created.id, name: created.name, duplicate: false }
  },
  // 目录不包含正文。
  documents: async id => library(id).map(({ id, name, characterCount, chunkCount, updatedAt, hasSource }) =>
    ({ id, name, characterCount, chunkCount, updatedAt, hasSource })),
  // 仅访问当前库中的文档。
  document: async (id, documentId) => {
    const row = library(id).find(row => row.id === documentId)
    if (!row) throw new Error('文档不存在')
    return copy(row)
  },
  // 添加一篇文档。
  addDocument: async (id, value) => save(id, value),
  // 替换并重新分段。
  editDocument: async (id, documentId, value) => {
    const row = save(id, value, documentId)
    sources.delete(documentId)
    return row
  },
  // 删除后不再参与检索。
  removeDocument: async (id, documentId) => {
    removeRow(library(id), row => row.id === documentId)
    sources.delete(documentId)
  },
  // 演示模式用关键词命中数排序。
  searchKnowledge: async (id, query, limit = 5) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const hits: KnowledgeHit[] = []
    for (const row of library(id)) {
      chunks(row.content).forEach((excerpt, index) => {
        const score = words.filter(word => excerpt.toLowerCase().includes(word)).length
        if (score) hits.push({ name: row.name, documentId: row.id, chunkIndex: index + 1, excerpt, score })
      })
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit)
  },
}
