// @author CodeIcee
import type { AgentConsoleApi, KnowledgeDetail, KnowledgeDocumentInput, KnowledgeHit } from '@/api/agentConsole'
import { capabilities, copy, nextId, removeRow, saveRow } from './agentCatalog'
import { demoUserId } from './auth'

const documents = new Map<string, KnowledgeDetail[]>()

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

type DocumentMethods = 'documents' | 'document' | 'addDocument' | 'editDocument' | 'removeDocument' | 'searchKnowledge'
export const mockKnowledge: Pick<AgentConsoleApi, DocumentMethods> = {
  // 目录不包含正文。
  documents: async id => library(id).map(({ id, name, characterCount, chunkCount, updatedAt }) =>
    ({ id, name, characterCount, chunkCount, updatedAt })),
  // 仅访问当前库中的文档。
  document: async (id, documentId) => {
    const row = library(id).find(row => row.id === documentId)
    if (!row) throw new Error('文档不存在')
    return copy(row)
  },
  // 添加一篇文档。
  addDocument: async (id, value) => save(id, value),
  // 替换并重新分段。
  editDocument: async (id, documentId, value) => save(id, value, documentId),
  // 删除后不再参与检索。
  removeDocument: async (id, documentId) => { removeRow(library(id), row => row.id === documentId) },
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
