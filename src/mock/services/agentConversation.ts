import { searchDemoMemory } from './agentMemory'
import type { AgentConsoleApi, AgentInteraction, AgentFile, AgentMessage, AgentProgress, AgentSession, RunView } from '@/api/agentConsole'
import { agents, agentById, copy, nextId, release } from './agentCatalog'
import { demoUserId } from './auth'

// @author CodeIcee
interface DemoRun {
  run: RunView
  events: AgentProgress[]
  interactions: AgentInteraction[]
  resume?: () => void
  subscribers: Set<(event: AgentProgress) => void>
}
interface Conversation {
  user: number
  session: AgentSession
  messages: AgentMessage[]
  files: Map<string, { info: AgentFile; blob: Blob; runId: string }>
  runs: Map<string, DemoRun>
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
// 访问已超时的演示挂起任务时清理待办，离开页面无需保留轮询器。
function locate(runId: string) {
  for (const row of own()) {
    const entry = row.runs.get(runId)
    if (!entry) continue
    if (entry.interactions.some(item => item.status === 'PENDING' && item.expiresAt <= Date.now())) entry.resume?.()
    return entry
  }
  throw new Error('运行记录不存在')
}

// 关闭页面只取消订阅，用户回到会话时继续从同一演示任务接收事件。
function subscribe(entry: DemoRun, emit: (event: AgentProgress) => void, signal?: AbortSignal) {
  return new Promise<void>(resolve => {
    // 清理本次连接的监听器。
    function finish() {
      signal?.removeEventListener('abort', finish)
      entry.subscribers.delete(receive)
      resolve()
    }
    // 每个订阅者持有独立事件副本。
    function receive(event: AgentProgress) {
      emit(copy(event))
      if (event.type === 'RUN_FINISHED' || event.type === 'ERROR') finish()
    }
    if (signal?.aborted) return finish()
    signal?.addEventListener('abort', finish, { once: true })
    entry.subscribers.add(receive)
    entry.events.forEach(receive)
  })
}

// 演示任务独立于页面运行，挂起后只等人工答复或显式停止。
async function execute(code: string, input: string, sessionId?: string, emit?: (event: AgentProgress) => void, signal?: AbortSignal, attachments: string[] = [], skills: string[] = []) {
  const agent = agents.find(row => row.draft.code === code)
  if (!agent?.draft.id || !agent.activeVersion) throw new Error('请先发布智能体')
  const id = agent.draft.id
  const chat = conversation(id, sessionId || create(id, input.slice(0, 80)).sessionId)
  const runId = String(nextId())
  const run: RunView = { id: runId, rootRunId: runId, parentRunId: '', agentId: id, agentCode: code, version: chat.session.version,
    userId: String(chat.user), status: 'RUNNING', input, output: '', error: '', inputTokens: 0, outputTokens: 0, usageKnown: false, startedAt: now(), finishedAt: '' }
  const events: AgentProgress[] = []
  const interactions: AgentInteraction[] = []
  const entry: DemoRun = { run, events, interactions, subscribers: new Set() }
  chat.runs.set(runId, entry)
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
    if (!signal?.aborted) emit?.(copy(row))
    for (const listener of entry.subscribers) listener(row)
  }

  for (const key of attachments) {
    const file = chat.files.get(key)
    if (file) file.runId = runId
  }
  if (chat.session.title === '新对话') chat.session.title = input.slice(0, 80)
  chat.messages.push({ id: nextId(), runId, role: 'user', content: input, status: 'SUCCEEDED', createTime: now() })
  const response: AgentMessage = { id: nextId(), runId, role: 'assistant', content: '', status: 'RUNNING', createTime: now() }
  chat.messages.push(response)
  agent.callCount++
  event('RUN_STARTED', '开始演示')
  if (skills.length) event('SKILLS', '本轮指定技能', JSON.stringify(skills))
  if (emit) {
    const spec = release(id, chat.session.releaseId).spec
    const base = { runId, agentCode: code, expiresAt: Date.now() + 24 * 60 * 60 * 1000, status: 'PENDING' as const }
    if (spec.askHumanEnabled) interactions.push({ ...base, id: String(nextId()), kind: 'QUESTION',
      question: '希望以什么格式查看演示结果？', options: ['简要说明', '详细列表'], toolName: 'ask_human', preview: '' })
    if (spec.confirmTools?.length) {
      let toolName = spec.confirmTools[0]!
      if (toolName === '*') toolName = 'metrics'
      interactions.push({ ...base, id: String(nextId()), kind: 'CONFIRM', question: '是否允许本次演示操作？',
        options: [], toolName, preview: '本地演示，不执行外部请求。' })
    }
    if (interactions.length) {
      run.status = 'WAITING_HUMAN'
      response.status = run.status
      const decision = new Promise<void>(resolve => { entry.resume = resolve })
      for (const item of interactions) event('PHASE', '等待你的回复', item.question, item)
      await decision
      entry.resume = undefined
      if (Date.now() >= base.expiresAt) run.status = 'TIMED_OUT'
      else if (run.cancelRequested || interactions.some(item => item.status === 'REJECTED')) run.status = 'CANCELLED'
      else run.status = 'RUNNING'
      response.status = run.status
    }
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
    if (run.cancelRequested) { run.status = 'CANCELLED'; break }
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
  response.status = run.status
  response.content = run.output
  event(run.status === 'SUCCEEDED' ? 'RUN_FINISHED' : 'ERROR', '结束演示', run.status === 'SUCCEEDED' ? run.output : '已停止')
  return { sessionId: chat.session.sessionId, runId, output: run.output, inputTokens: 0, outputTokens: 0, usageKnown: false }
}

type ChatMethods = 'availableSkills' | 'interactions' | 'reply' | 'recall' | 'sessions' | 'createSession' | 'messages' | 'invoke' | 'jobStatus' | 'resumeRun' | 'stopJob' | 'invokeStream' | 'progress' | 'runs' | 'run' | 'cancelRun' | 'uploadFile' | 'downloadFile' | 'deleteFile' | 'files' | 'recover' | 'quota'
export const chat: Pick<AgentConsoleApi, ChatMethods> = {
  // 演示模式也固定到对应会话的发布快照。
  availableSkills: async (id, session) => {
    let key = agentById(id).activeReleaseId
    if (session) key = conversation(id, session).session.releaseId
    if (!key) return []
    return release(id, key).skills.filter(row => row.enabled).map(({ code, name }) => ({ code, name }))
  },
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
    if (entry.run.agentCode !== code || entry.run.cancelRequested || !item || item.status !== 'PENDING' || item.expiresAt <= Date.now()) return false
    if (item.kind === 'QUESTION' && 'answer' in value && value.answer.trim()) item.status = 'ANSWERED'
    else if (item.kind === 'CONFIRM' && 'approved' in value) {
      if (value.approved) item.status = 'APPROVED'
      else item.status = 'REJECTED'
    } else return false
    if (item.status === 'REJECTED' || !entry.interactions.some(row => row.status === 'PENDING')) entry.resume?.()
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
  // 模拟提交回执，在断线时立即释放页面等待，不取消任务。
  invokeStream: async (code, input, session, onEvent, signal, attachments, accepted, _reconnecting, _status, skills = []) => {
    if (skills.length) {
      const id = agents.find(row => row.draft.code === code)?.draft.id
      if (!id) throw new Error('当前智能体不可用')
      const available = await chat.availableSkills(id, session)
      if (skills.some(name => !available.some(item => item.code === name))) throw new Error('所选技能未绑定当前会话')
    }
    await new Promise<void>((resolve, reject) => {
      // 模拟事件到达前先交付原任务编号。
      const receive = (event: AgentProgress) => {
        if (event.type === 'RUN_STARTED') accepted?.(event.rootRunId)
        onEvent(event)
      }
      // 模拟卸载，只释放等待本次流的页面。
      const detach = () => resolve()
      signal?.addEventListener('abort', detach, { once: true })
      execute(code, input, session, receive, signal, attachments, skills).then(detach, reject)
        .finally(() => signal?.removeEventListener('abort', detach))
    })
  },
  // 演示环境按当前用户和智能体查找会话回执。
  jobStatus: async (code, id) => {
    const { run, events } = locate(id)
    const session = own().find(item => item.runs.has(id))?.session
    if (!session || run.agentCode !== code) throw new Error('未找到任务')
    return { runId: id, sessionId: session.sessionId, status: run.status, lastSequence: events.length,
      output: run.output, error: run.error }
  },
  // 只重放当前账号在指定智能体下的任务。
  resumeRun: async (code, id, onEvent, signal) => {
    const entry = locate(id)
    if (entry.run.agentCode !== code) throw new Error('任务不存在')
    await subscribe(entry, onEvent, signal)
  },
  // 取消后立刻唤醒挂起任务，禁止再答复。
  stopJob: async (code, id) => {
    const entry = locate(id)
    if (entry.run.agentCode !== code) throw new Error('任务不存在')
    entry.run.cancelRequested = true
    entry.resume?.()
  },
  progress: async (id, session, run) => copy(conversation(id, session).runs.get(run)?.events ?? []),
  runs: async () => copy(own().flatMap(row => [...row.runs.values()].map(entry => entry.run)).reverse()),
  run: async id => ({ agents: [copy(locate(id).run)], modelCalls: [], totalInputTokens: 0, totalOutputTokens: 0, usageKnown: false }),
  // 从运行记录取消同样唤醒本地等待任务。
  cancelRun: async id => {
    const entry = locate(id)
    entry.run.cancelRequested = true
    entry.resume?.()
  },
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
