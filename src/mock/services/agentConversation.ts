import { searchDemoMemory } from './agentMemory'
import type { AgentConsoleApi, AgentInteraction, AgentFile, AgentMessage, AgentProgress, AgentSession, RunView } from '@/api/agentConsole'
import { agents, agentById, copy, nextId, release } from './agentCatalog'
import { demoUserId } from './auth'

interface Conversation {
  user: number
  session: AgentSession
  messages: AgentMessage[]
  files: Map<string, { info: AgentFile; blob: Blob; runId: string }>
  runs: Map<string, { run: RunView; events: AgentProgress[]; interactions: AgentInteraction[] }>
}
const history: Conversation[] = []
const now = () => new Date().toISOString()
function own() { return history.filter(row => row.user === demoUserId()) }
function conversation(id: number, sessionId: string) {
  const row = own().find(row => row.session.agentId === id && row.session.sessionId === sessionId)
  if (!row) throw new Error('会话不存在')
  return row
}
function create(agentId: number, title = '新对话') {
  const agent = agentById(agentId)
  const session = { agentId, sessionId: String(nextId()), releaseId: agent.activeReleaseId, version: agent.activeVersion, title, updateTime: now() }
  history.push({ user: demoUserId(), session, messages: [], files: new Map(), runs: new Map() })
  return copy(session)
}
function locate(runId: string) {
  for (const row of own()) {
    const entry = row.runs.get(runId)
    if (entry) return entry
  }
  throw new Error('运行记录不存在')
}

// 按会话发布版本决定演示任务是否等待提问和工具授权。
async function execute(code: string, input: string, sessionId?: string, emit?: (event: AgentProgress) => void, signal?: AbortSignal, attachments: string[] = []) {
  const agent = agents.find(row => row.draft.code === code)
  if (!agent?.draft.id || !agent.activeVersion) throw new Error('请先发布智能体')
  const id = agent.draft.id
  const chat = conversation(id, sessionId || create(id, input.slice(0, 80)).sessionId)
  const runId = String(nextId())
  const run: RunView = { id: runId, rootRunId: runId, parentRunId: '', agentId: id, agentCode: code, version: chat.session.version,
    userId: String(chat.user), status: 'RUNNING', input, output: '', error: '', inputTokens: 0, outputTokens: 0, usageKnown: false, startedAt: now(), finishedAt: '' }
  const events: AgentProgress[] = []
  // 模拟 SSE 进度包，人工协作阶段返回实际待办标识。
  function event(type: AgentProgress['type'], title: string, text = '', item?: AgentInteraction) {
    const row = { sequence: events.length + 1, type, rootRunId: runId, runId, parentRunId: '', agentCode: code,
      title, text, callId: runId, toolName: '', status: run.status, timestamp: Date.now() }
    if (item) {
      row.callId = item.id
      row.toolName = item.toolName
      row.status = 'WAITING_HUMAN'
    }
    events.push(row)
    emit?.(copy(row))
  }
  const interactions: AgentInteraction[] = []
  chat.runs.set(runId, { run, events, interactions })
  for (const key of attachments) {
    const file = chat.files.get(key)
    if (file) file.runId = runId
  }
  if (chat.session.title === '新对话') chat.session.title = input.slice(0, 80)
  chat.messages.push({ id: nextId(), runId, role: 'user', content: input, status: 'SUCCEEDED', createTime: now() })
  agent.callCount++
  event('RUN_STARTED', '开始演示')
  if (emit) {
    const spec = release(id, chat.session.releaseId).spec
    const base = { runId, agentCode: code, expiresAt: Date.now() + 60000, status: 'PENDING' as const }
    if (spec.askHumanEnabled) interactions.push({ ...base, id: String(nextId()), kind: 'QUESTION',
      question: '希望以什么格式查看演示结果？', options: ['简要说明', '详细列表'], toolName: 'ask_human', preview: '' })
    if (spec.confirmTools?.length) {
      let toolName = spec.confirmTools[0]!
      if (toolName === '*') toolName = 'metrics'
      interactions.push({ ...base, id: String(nextId()), kind: 'CONFIRM', question: '是否允许本次演示操作？',
        options: [], toolName, preview: '本地演示，不执行外部请求。' })
    }
    for (const item of interactions) event('PHASE', '等待你的回复', item.question, item)
    while (interactions.some(item => item.status === 'PENDING')) {
      if (signal?.aborted || run.cancelRequested || interactions.some(item => item.status === 'REJECTED')) {
        run.status = 'CANCELLED'
        break
      }
      if (Date.now() >= base.expiresAt) {
        run.status = 'TIMED_OUT'
        break
      }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    if (interactions.some(item => item.status === 'REJECTED')) run.status = 'CANCELLED'
    for (const item of interactions) {
      if (item.status !== 'PENDING') continue
      if (run.status === 'TIMED_OUT') item.status = 'EXPIRED'
      else item.status = 'CANCELLED'
    }
  }
  if (run.status === 'RUNNING') event('MODEL_STARTED', '生成演示回复')
  for (const part of ['这是本地演示回复。', '收到你的消息：', input]) {
    await new Promise(resolve => setTimeout(resolve, 100))
    if (run.status !== 'RUNNING') break
    if (signal?.aborted || run.cancelRequested) { run.status = 'CANCELLED'; break }
    run.output += part
    event('TEXT_DELTA', '输出回复', part)
  }
  if (run.status === 'RUNNING') {
    run.status = 'SUCCEEDED'
    const blob = new Blob([run.output], { type: 'text/plain;charset=utf-8' })
    const info: AgentFile = { id: String(nextId()), kind: 'ARTIFACT', name: '演示回复.txt', sizeBytes: blob.size, sha256: '', createTime: now() }
    chat.files.set(info.id, { info, blob, runId })
    event('ARTIFACT', '已生成回复文件', info.name)
  }
  run.finishedAt = now()
  chat.session.updateTime = run.finishedAt
  chat.messages.push({ id: nextId(), runId, role: 'assistant', content: run.output, status: run.status, createTime: now() })
  event(run.status === 'SUCCEEDED' ? 'RUN_FINISHED' : 'ERROR', '结束演示', run.status === 'SUCCEEDED' ? run.output : '已停止')
  return { sessionId: chat.session.sessionId, runId, output: run.output, inputTokens: 0, outputTokens: 0, usageKnown: false }
}

type ChatMethods = 'interactions' | 'reply' | 'recall' | 'sessions' | 'createSession' | 'messages' | 'invoke' | 'jobStatus' | 'resumeRun' | 'stopJob' | 'invokeStream' | 'progress' | 'runs' | 'run' | 'cancelRun' | 'uploadFile' | 'downloadFile' | 'deleteFile' | 'files' | 'recover' | 'quota'
export const chat: Pick<AgentConsoleApi, ChatMethods> = {
  // 待办只能返回到当前用户与智能体的执行。
  interactions: async (code, runId) => {
    const entry = locate(runId)
    if (entry.run.agentCode !== code) throw new Error('任务不存在')
    return copy(entry.interactions)
  },
  // 拒绝重复回答、错误答复类型和超时后的放行。
  reply: async (code, runId, id, value) => {
    const entry = locate(runId)
    const item = entry.interactions.find(row => row.id === id)
    if (entry.run.agentCode !== code || !item || item.status !== 'PENDING' || item.expiresAt <= Date.now()) return false
    if (item.kind === 'QUESTION' && 'answer' in value && value.answer.trim()) item.status = 'ANSWERED'
    else if (item.kind === 'CONFIRM' && 'approved' in value) {
      if (value.approved) item.status = 'APPROVED'
      else item.status = 'REJECTED'
    } else return false
    return true
  },
  // 模拟授权画像和已完成轮次的原文检索。
  recall: async (id, sessionId, request) => {
    const current = conversation(id, sessionId)
    const words = request.query.toLowerCase().split(/\s+/).filter(Boolean)
    if (request.scope === 'MEMORY') return { items: searchDemoMemory(id, words) }
    const rows = current.messages.filter(row => current.runs.get(row.runId)?.run.status === 'SUCCEEDED')
    const matches = rows.filter(row => words.some(word => row.content.toLowerCase().includes(word)))
    const items = []
    for (const row of matches) {
      if (request.messageId && String(row.id) !== request.messageId) continue
      let title = '智能体'
      if (row.role === 'user') title = '我的消息'
      items.push({ source: '本次会话', title, text: row.content, runId: row.runId, messageId: String(row.id) })
    }
    return { items }
  },
  sessions: async (id, offset = 0) => copy(own().filter(row => row.session.agentId === id).map(row => row.session)
    .sort((a, b) => b.updateTime.localeCompare(a.updateTime)).slice(offset, offset + 50)),
  createSession: async (id, title) => create(id, title),
  messages: async (id, session, before) => copy(conversation(id, session).messages.filter(row => before == null || row.id < before).slice(-100)),
  invoke: execute,
  invokeStream: async (code, input, session, onEvent, signal, attachments) => {
    await execute(code, input, session, onEvent, signal, attachments)
  },
  // 演示环境按当前用户和智能体查找会话回执。
  jobStatus: async (code, id) => {
    const { run, events } = locate(id)
    const session = own().find(item => item.runs.has(id))?.session
    if (!session || run.agentCode !== code) throw new Error('未找到任务')
    return { runId: id, sessionId: session.sessionId, status: run.status, lastSequence: events.length,
      output: run.output, error: run.error }
  },
  resumeRun: async (_code, id, onEvent) => { locate(id).events.forEach(onEvent) },
  stopJob: async (_code, id) => { locate(id).run.cancelRequested = true },
  progress: async (id, session, run) => copy(conversation(id, session).runs.get(run)?.events ?? []),
  runs: async () => copy(own().flatMap(row => [...row.runs.values()].map(entry => entry.run)).reverse()),
  run: async id => ({ agents: [copy(locate(id).run)], modelCalls: [], totalInputTokens: 0, totalOutputTokens: 0, usageKnown: false }),
  cancelRun: async id => { locate(id).run.cancelRequested = true },
  quota: async () => ({ usageDay: now().slice(0, 10), usedRequests: own().flatMap(row => [...row.runs.values()]).filter(row => row.run.startedAt.slice(0, 10) === now().slice(0, 10)).length, dailyLimit: 0, remainingRequests: null }),
  uploadFile: async (id, session, file, progress) => {
    const info: AgentFile = { id: String(nextId()), kind: 'ATTACHMENT', name: file.name, sizeBytes: file.size, sha256: '', createTime: now() }
    conversation(id, session).files.set(info.id, { info, blob: file, runId: '' })
    progress?.(100)
    return copy(info)
  },
  files: async (id, session, runId) => copy([...conversation(id, session).files.values()].filter(row => row.runId === runId).map(row => row.info)),
  downloadFile: async (id, session, fileId) => {
    const row = conversation(id, session).files.get(fileId)
    if (!row) throw new Error('文件不存在')
    return row.blob
  },
  deleteFile: async (id, session, fileId) => { conversation(id, session).files.delete(fileId) },
  recover: async (id, session, runId) => {
    const source = conversation(id, session)
    const entry = source.runs.get(runId)
    if (!entry) throw new Error('运行记录不存在')
    const next = conversation(id, create(id, source.session.title).sessionId)
    next.session.version = source.session.version
    next.session.releaseId = source.session.releaseId
    const index = source.messages.findIndex(row => row.runId === runId)
    next.messages = copy(source.messages.slice(0, index))
    const attachments: AgentFile[] = []
    for (const row of source.files.values()) {
      if (row.runId !== runId || row.info.kind !== 'ATTACHMENT') continue
      const info = { ...row.info, id: String(nextId()) }
      next.files.set(info.id, { ...row, info, runId: '' })
      attachments.push(info)
    }
    return { session: copy(next.session), input: entry.run.input, attachments, sourceRunId: runId }
  },
}
