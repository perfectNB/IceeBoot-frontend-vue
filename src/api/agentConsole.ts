import { isMockEnabled } from '@/config/mock'
import { mockAgentConsole } from '@/mock/services/agentConsole'
import { request } from '@/utils/request'
import type {
  Provider,
  CapabilityKind,
  ModelConfig,
  ToolConfig,
  McpDiscoveryInput,
  McpDiscoveredTool,
  Capability,
  SandboxInstance,
  SkillImportDraft,
  SkillImportPreview,
  SkillGithubRequest,
  SkillImportSource,
  SkillHistory,
  SkillVersionDiff,
  PublishAgentSkill,
  SwitchAgentModel,
  AgentSpec,
  AgentEventSettings,
  AgentEventUpdate,
  AgentDelivery,
  AgentView,
  ReleaseView,
  AgentSession,
  AgentMessage,
  AgentProgress,
  AgentFile,
  AgentPreflight,
  ReleaseDiff,
  AgentRecovery,
  InvokeResult,
  RunView,
  RunDetail,
  AgentQuota,
  SecretRotation,
  AgentScheduleRequest,
  AgentSchedule,
  AgentScheduleExecution,
  UsagePeriod,
  UsageOverview,
  KnowledgeImport,
  KnowledgeDocument,
  KnowledgeDocumentInput,
  KnowledgeDetail,
  KnowledgeHit,
  RecallRequest,
  RecallPage,
  AgentInteraction,
  InteractionReply,
  AgentJob,
} from '@/types/agent-console'
import type { PageResult } from '@/types'
import type { MemoryPolicyRequest } from './agentMemory'

export type AgentOption = { id: number; code: string; name: string; activeVersion: number }
export type AgentPageQuery = { pageNum: number; pageSize: number; keyword: string; published?: boolean }
export interface AgentDraftOptions {
  draftRevision?: number
  privatePolicy?: MemoryPolicyRequest
  sharedPolicy?: MemoryPolicyRequest
}

export type * from '@/types/agent-console'

const root = '/api/v1/agent-console'

// 路径中的编码与执行编号分别转义。
function jobRoot(code: string) {
  return '/api/v1/agents/' + encodeURIComponent(code) + '/runs'
}

// 状态接口可在首条对话写入之前找回排队回执。
function jobStatus(code: string, runId: string) {
  return request.get<AgentJob>(jobRoot(code) + '/' + encodeURIComponent(runId), {}, { skipErrorMessage: true })
}

// 退避等待期间离开页面立即清理计时器。
function retryDelay(attempt: number, signal?: AbortSignal) {
  return new Promise<void>(resolve => {
    // 连接恢复或页面离开都不再保留监听器。
    function finish() {
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    // 退出时取消延时任务。
    function abort() {
      clearTimeout(timer)
      finish()
    }
    signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(finish, 500 * 2 ** attempt)
  })
}

// 挂起时保留订阅资格，重连和重新排队均只读原任务，不重发用户输入。
async function resumeRun(code: string, runId: string, onEvent: (event: AgentProgress) => void, signal?: AbortSignal,
  reconnecting?: (attempt: number) => void, onStatus?: (job: AgentJob) => void) {
  let cursor = 0
  let complete = false
  const path = jobRoot(code) + '/' + encodeURIComponent(runId)
  for (let attempt = 0; attempt <= 4 && !signal?.aborted; attempt++) {
    let sync = false
    try {
      await request.stream<AgentProgress>(path + '/events?after=' + cursor, {}, event => {
        if (event.type === 'HEARTBEAT') {
          if (event.status === 'QUEUED' || event.status === 'WAITING_HUMAN' || event.title === '排队中') onEvent(event)
          return
        }
        if (event.sequence <= cursor) return
        onEvent(event)
        cursor = event.sequence
        if (event.type === 'RUN_FINISHED' || event.type === 'ERROR') complete = true
      }, signal, 'GET')
      sync = true
    } catch (error) {
      if (signal?.aborted || complete) return
      const status = (error as { status?: number })?.status
      if (status === 401 || status === 403 || status === 404) throw error
      sync = status === 410 || attempt === 4
    }
    if (complete || signal?.aborted) return
    if (sync) {
      const job = await jobStatus(code, runId)
      if (signal?.aborted) return
      onStatus?.(job)
      if (!['QUEUED', 'RUNNING', 'WAITING_HUMAN'].includes(job.status)) return
    }
    if (attempt < 4) {
      reconnecting?.(attempt + 1)
      await retryDelay(attempt, signal)
    }
  }
  if (!signal?.aborted) throw new Error('输出连接已断开，可重新打开会话查看执行结果')
}

const capabilityRoutes: Record<CapabilityKind, string> = {
  SKILL: 'skills',
  TOOL: 'tools',
  MCP: 'mcps',
  SANDBOX: 'sandbox-templates',
  KNOWLEDGE: 'knowledge',
}

interface CapabilityResource {
  id?: number
  code: string
  name: string
  description?: string
  enabled: boolean
  content?: string
  resources?: Record<string, string>
  toolIds?: number[]
  kind?: ToolConfig['kind']
  url?: string
  method?: string
  headers?: Record<string, string>
  inputSchema?: Record<string, unknown>
  script?: string
  projectApi?: boolean
  permissionCode?: string
  allowedTools?: string[]
  toolSignatures?: Record<string, string>
  provider?: string
  templateId?: string
  timeoutSeconds?: number
  idleSeconds?: number
  lazyStart?: boolean
  maxLifetimeSeconds?: number
}

// 恢复表单与已认可的 MCP 工具签名，历史配置缺省字段保持不变。
function capabilityFromResource(kind: CapabilityKind, value: CapabilityResource): Capability {
  const capability: Capability = {
    id: value.id,
    kind,
    code: value.code,
    name: value.name,
    description: value.description ?? '',
    enabled: value.enabled,
  }
  switch (kind) {
    case 'SKILL':
      capability.skill = {
        content: value.content ?? '',
        resources: value.resources ?? {},
        toolIds: value.toolIds ?? [],
      }
      break
    case 'TOOL':
    case 'KNOWLEDGE':
      capability.tool = {
        kind: value.kind ?? 'HTTP',
        url: value.url ?? '',
        method: value.method ?? 'POST',
        headers: value.headers ?? {},
        inputSchema: value.inputSchema ?? { type: 'object', properties: {} },
        script: value.script ?? '',
        projectApi: value.projectApi ?? false,
        permissionCode: value.permissionCode ?? '',
      }
      break
    case 'MCP':
      capability.mcp = {
        url: value.url ?? '',
        headers: value.headers ?? {},
        allowedTools: value.allowedTools ?? [],
        ...(value.toolSignatures && { toolSignatures: value.toolSignatures }),
      }
      break
    case 'SANDBOX':
      capability.sandbox = {
        provider: value.provider ?? 'aliyun-e2b',
        templateId: value.templateId ?? '',
        timeoutSeconds: value.timeoutSeconds ?? 600,
        ...(value.idleSeconds != null && { idleSeconds: value.idleSeconds }),
        ...(value.lazyStart != null && { lazyStart: value.lazyStart }),
        ...(value.maxLifetimeSeconds != null && { maxLifetimeSeconds: value.maxLifetimeSeconds }),
      }
  }
  return capability
}

async function listCapabilities(kind: CapabilityKind): Promise<Capability[]> {
  const values = await request.get<CapabilityResource[]>(`${root}/${capabilityRoutes[kind]}`)
  return values.map((value) => capabilityFromResource(kind, value))
}

// 本地库只保存基本信息，避免把临时填写过的 HTTP 地址和认证头传入本地库。
function capabilityPayload(value: Capability) {
  if (value.kind === 'KNOWLEDGE' && value.tool?.kind === 'LOCAL') {
    return { id: value.id, code: value.code, name: value.name, description: value.description, enabled: value.enabled, kind: 'LOCAL' }
  }
  const details =
    value.kind === 'SKILL' ? value.skill
      : value.kind === 'MCP' ? value.mcp
        : value.kind === 'SANDBOX' ? value.sandbox
          : value.tool
  return {
    ...details,
    id: value.id,
    code: value.code,
    name: value.name,
    description: value.description,
    enabled: value.enabled,
  }
}

// 对执行编号与智能体编码分别转义，待办不使用本地缓存。
function interactionPath(code: string, runId: string) {
  return jobRoot(code) + '/' + encodeURIComponent(runId) + '/interactions'
}

const liveAgentConsole = {
  // 只提交连接所需字段，不能混入工具选择和签名。
  discoverMcp: (value: McpDiscoveryInput) => request.post<McpDiscoveredTool[]>(root + '/mcps/discover',
    { id: value.id, url: value.url, headers: value.headers }, { timeout: 30000, skipErrorMessage: true }),
  // 当前根任务内可能有多条来自不同子智能体的待办。
  interactions: (code: string, runId: string) =>
    request.get<AgentInteraction[]>(interactionPath(code, runId), {}, { skipErrorMessage: true }),
  // 对一次待办只提交回答或确认决定，不在网络异常时自动重试。
  reply: (code: string, runId: string, id: string, value: InteractionReply) =>
    request.post<boolean>(interactionPath(code, runId) + '/' + encodeURIComponent(id) + '/reply',
      { ...value }, { _skipAuthRefresh: true, skipErrorMessage: true }),
  // 检索关键词只进入请求体，游标由服务端签发。
  recall: (agentId: number, session: string, value: RecallRequest) =>
    request.post<RecallPage>(root + '/agents/' + agentId + '/sessions/' + encodeURIComponent(session) + '/recall',
      { ...value }, { skipErrorMessage: true }),
  // 列表不携带文档正文，按需加载详情。
  documents: (id: number) => request.get<KnowledgeDocument[]>(root + '/knowledge/' + id + '/documents'),
  // 原始二进制文件使用单独下载权限，文档列表和详情不携带原件。
  downloadKnowledge: (id: number, documentId: number) =>
    request.download(root + '/knowledge/' + id + '/documents/' + documentId + '/source'),
  // 每个文件独立提交，失败时无需重放整批。
  importKnowledge: (id: number, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request.post<KnowledgeImport>(root + '/knowledge/' + id + '/import', form,
      { headers: { 'Content-Type': undefined }, timeout: 120000 })
  },
  // 获取当前库的一篇文档。
  document: (id: number, documentId: number) => request.get<KnowledgeDetail>(root + '/knowledge/' + id + '/documents/' + documentId),
  // 新文件和粘贴内容统一使用 UTF-8 文本请求。
  addDocument: (id: number, value: KnowledgeDocumentInput) =>
    request.post<KnowledgeDetail>(root + '/knowledge/' + id + '/documents', { ...value }),
  // 替换指定文档并让后端重新分段。
  editDocument: (id: number, documentId: number, value: KnowledgeDocumentInput) =>
    request.put<KnowledgeDetail>(root + '/knowledge/' + id + '/documents', { ...value, id: documentId }),
  // 删除时校验文档所属的知识库。
  removeDocument: (id: number, documentId: number) => request.delete<void>(root + '/knowledge/' + id + '/documents/' + documentId),
  // 试检索仅访问指定知识库。
  searchKnowledge: (id: number, query: string, limit = 5) =>
    request.post<KnowledgeHit[]>(root + '/knowledge/' + id + '/search', { query, limit }),
  // 获取当前节点与共享实例的管理视图。
  sandboxInstances: () => request.get<SandboxInstance[]>(root + '/sandbox-instances'),
  // 平台只有空闲实例可以被手工释放，后端再核对状态。
  releaseSandbox: (id: string) => request.post<boolean>(root + '/sandbox-instances/' + encodeURIComponent(id) + '/release'),
  usageOverview: (period: UsagePeriod) => request.get<UsageOverview>(`${root}/usage`, { period }),
  schedules: () => request.get<AgentSchedule[]>(`${root}/schedules`),
  createSchedule: (value: AgentScheduleRequest) => request.post<AgentSchedule>(`${root}/schedules`, { ...value }),
  updateSchedule: (id: number, value: AgentScheduleRequest) => request.put<AgentSchedule>(`${root}/schedules`, { ...value, id }),
  setScheduleEnabled: (id: number, enabled: boolean) => request.put<AgentSchedule>(`${root}/schedules/${id}/enabled`, { enabled }),
  deleteSchedule: (id: number) => request.delete<void>(`${root}/schedules/${id}`),
  scheduleExecutions: (id: number, offset = 0) => request.get<AgentScheduleExecution[]>(`${root}/schedules/${id}/executions`, { offset }),
  models: async () => {
    const values = await request.get<ModelConfig[]>(`${root}/models`)
    return values.map((value) => ({ ...value, generation: value.generation ?? { extra: {} } }))
  },
  saveModel: (value: ModelConfig) => value.id != null
    ? request.put<ModelConfig>(`${root}/models`, { ...value })
    : request.post<ModelConfig>(`${root}/models`, { ...value }),
  deleteModel: (id: number) => request.delete(`${root}/models/${id}`),
  invokeModel: (id: number, input: string) =>
    request.post<string>(
      `${root}/models/invoke`,
      { modelConfigId: id, input },
      { timeout: 150000, _skipAuthRefresh: true },
    ),
  capabilities: async (kind?: CapabilityKind): Promise<Capability[]> => {
    if (kind) return listCapabilities(kind)
    const groups = await Promise.all(
      (Object.keys(capabilityRoutes) as CapabilityKind[]).map(listCapabilities),
    )
    return groups.flat()
  },
  skillSummaries: async (): Promise<Capability[]> => {
    const rows = await request.get<CapabilityResource[]>(`${root}/skills`, { view: 'summary' })
    return rows.map(({ id, code, name, description, enabled }) => ({
      id, code, name, description: description ?? '', enabled, kind: 'SKILL',
    }))
  },
  getSkill: async (id: number) => capabilityFromResource('SKILL',
    await request.get<CapabilityResource>(`${root}/skills/${id}`)),
  saveCapability: async (value: Capability): Promise<Capability> => {
    const url = `${root}/${capabilityRoutes[value.kind]}`
    const payload = capabilityPayload(value)
    const saved = value.id != null
      ? await request.put<CapabilityResource>(url, payload)
      : await request.post<CapabilityResource>(url, payload)
    return capabilityFromResource(value.kind, saved)
  },
  deleteCapability: (id: number, kind: CapabilityKind) =>
    request.delete(`${root}/${capabilityRoutes[kind]}/${id}`),
  getAgentPage: (query: AgentPageQuery) => request.get<PageResult<AgentView>>(`${root}/agents`, query),
  getAgentOptions: () => request.get<AgentOption[]>(`${root}/agents`, { view: 'options' }),
  agents: () => request.get<AgentView[]>(`${root}/agents`),
  saveAgent: (value: AgentSpec, options: AgentDraftOptions = {}) => value.id != null
    ? request.put<AgentView>(`${root}/agents`, { ...value, ...options })
    : request.post<AgentView>(`${root}/agents`, { ...value }),
  deleteAgent: (id: number) => request.delete(`${root}/agents/${id}`),
  releases: (id: number) => request.get<ReleaseView[]>(`${root}/agents/${id}/releases`),
  publish: (id: number, expected?: Pick<AgentView, 'draftRevision' | 'activeReleaseId'>) =>
    request.post<ReleaseView>(`${root}/agents/${id}/publish`, expected?.draftRevision == null ? undefined : {
      draftRevision: expected.draftRevision, activeReleaseId: expected.activeReleaseId,
    }),
  // 按智能体读取业务事件绑定和签名占位符。
  eventSettings: (id: number) => request.get<AgentEventSettings>(root + '/agents/' + id + '/events'),
  // 保存时携带原版本，禁止并发覆盖。
  saveEventSettings: (id: number, body: AgentEventUpdate) => request.put<AgentEventSettings>(root + '/agents/' + id + '/events', body),
  // 每页读取最近五十条通知。
  deliveries: (id: number, offset = 0) => request.get<AgentDelivery[]>(root + '/agents/' + id + '/events/deliveries', { offset }),
  // 重投失败通知，沿用原投递编号。
  retryDelivery: (id: number, deliveryId: number) => request.post<void>(root + '/agents/' + id + '/events/deliveries/' + deliveryId + '/retry'),
  preflight: (id: number) => request.post<AgentPreflight>(`${root}/agents/${id}/preflight`, undefined, { timeout: 180000 }),
  releaseDiff: (id: number, from: string, to: string) => request.get<ReleaseDiff>(`${root}/agents/${id}/releases/diff`, { from, to }),
  rollback: (id: number, releaseId: string) => request.post<ReleaseView>(`${root}/agents/${id}/releases/${encodeURIComponent(releaseId)}/rollback`),
  uploadFile: (id: number, session: string, file: File, onProgress?: (percent: number) => void) => {
    const form = new FormData()
    form.append('file', file)
    return request.post<AgentFile>(`${root}/agents/${id}/sessions/${encodeURIComponent(session)}/files`, form,
      { headers: { 'Content-Type': undefined }, timeout: 120000, onUploadProgress: event => onProgress?.(Math.min(100, Math.round(event.loaded * 100 / (event.total || file.size)))) })
  },
  files: (id: number, session: string, runId: string) => request.get<AgentFile[]>(`${root}/agents/${id}/sessions/${encodeURIComponent(session)}/files`, { runId }),
  downloadFile: (id: number, session: string, fileId: string) => request.download(`${root}/agents/${id}/sessions/${encodeURIComponent(session)}/files/${encodeURIComponent(fileId)}`),
  deleteFile: (id: number, session: string, fileId: string) => request.delete<void>(`${root}/agents/${id}/sessions/${encodeURIComponent(session)}/files/${encodeURIComponent(fileId)}`),
  recover: (id: number, session: string, runId: string) => request.post<AgentRecovery>(`${root}/agents/${id}/sessions/${encodeURIComponent(session)}/runs/${encodeURIComponent(runId)}/recovery`),
  invoke: (code: string, input: string, sessionId?: string) =>
    request.post<InvokeResult>(
      `${root}/agents/by-code/${encodeURIComponent(code)}/invoke`,
      { input, sessionId },
      { timeout: 330000, _skipAuthRefresh: true },
    ),
  resumeRun,
  jobStatus,
  // 仅用户主动停止时调用，关闭面板不会触发。
  stopJob: async (code: string, runId: string) => {
    await request.post<AgentJob>(jobRoot(code) + '/' + encodeURIComponent(runId) + '/cancel')
  },
  // 只读取当前会话固定版本的技能名称。
  availableSkills: (agentId: number, sessionId?: string) =>
    request.get<{ code: string; name: string }[]>(root + '/agents/' + agentId + '/available-skills', { sessionId }),
  // 同一次提交的网络重试共用一个请求号，收到回执后只订阅事件。
  invokeStream: async (code: string, input: string, sessionId: string, onEvent: (event: AgentProgress) => void,
    signal?: AbortSignal, attachmentIds: string[] = [], accepted?: (id: string) => void,
    reconnecting?: (attempt: number) => void, onStatus?: (job: AgentJob) => void,
    skillCodes: string[] = [], continuePlanRunId?: string) => {
    const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
    const payload = { requestId, input, sessionId, attachmentIds,
      ...(skillCodes.length && { skillCodes: [...skillCodes] }), ...(continuePlanRunId && { continuePlanRunId }) }
    const submit = () => request.post<AgentJob>(jobRoot(code), payload)
    const job = await submit().catch(error => {
      if (signal?.aborted || error?.response || !['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error?.code)) throw error
      return submit()
    })
    accepted?.(job.runId)
    onStatus?.(job)
    await resumeRun(code, job.runId, onEvent, signal, reconnecting, onStatus)
  },
  progress: (agentId: number, sessionId: string, runId: string) =>
    request.get<AgentProgress[]>(`${root}/agents/${agentId}/sessions/${encodeURIComponent(sessionId)}/events`, { runId }),
  sessions: (agentId: number, offset = 0) =>
    request.get<AgentSession[]>(`${root}/agents/${agentId}/sessions`, { offset }),
  createSession: (agentId: number, title = '新对话') =>
    request.post<AgentSession>(`${root}/agents/${agentId}/sessions`, { title }),
  messages: (agentId: number, sessionId: string, beforeId?: number) =>
    request.get<AgentMessage[]>(`${root}/agents/${agentId}/sessions/${encodeURIComponent(sessionId)}/messages`,
      beforeId === undefined ? {} : { beforeId }),
  previewSkillArchive: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request.post<SkillImportPreview>(`${root}/skills/import/archive`, form,
      { headers: { 'Content-Type': undefined }, timeout: 120000, skipErrorMessage: true })
  },
  previewGithubSkills: (value: SkillGithubRequest) =>
    request.post<SkillImportPreview>(`${root}/skills/import/github`, { ...value }, { timeout: 270000, skipErrorMessage: true }),
  // GitHub 来源随首次导入保存，压缩包继续使用原请求结构。
  importSkills: (skills: SkillImportDraft[], source?: SkillImportSource) =>
    request.post<{ id: number; code: string; name: string }[]>(`${root}/skills/import`, { skills, ...source }, { timeout: 120000, skipErrorMessage: true }),
  skillHistory: (id: number) => request.get<SkillHistory>(`${root}/skills/${id}/versions`),
  skillDiff: (id: number, from: number, to: number) =>
    request.get<SkillVersionDiff>(`${root}/skills/${id}/versions/diff`, { from, to }),
  restoreSkill: (id: number, version: number, expectedVersion: number) =>
    request.post<SkillImportDraft & { id: number }>(`${root}/skills/${id}/versions/${version}/rollback?expectedVersion=${expectedVersion}`),
  checkSkillGithub: (id: number) =>
    request.post<SkillVersionDiff>(`${root}/skills/${id}/github/check`, undefined, { timeout: 270000 }),
  publishAgentSkill: (id: number, input: PublishAgentSkill) =>
    request.post<ReleaseView>(`${root}/agents/${id}/releases/skill`, { ...input }),
  switchAgentModel: (id: number, input: SwitchAgentModel) =>
    request.post<ReleaseView>(`${root}/agents/${id}/releases/model`, { ...input }),
  quota: () => request.get<AgentQuota>(`${root}/quota`),
  cancelRun: (id: string) => request.post<void>(`${root}/runs/${encodeURIComponent(id)}/cancel`),
  rotateSecrets: () => request.post<SecretRotation>(`${root}/secrets/rotate`, undefined, { timeout: 300000, _skipAuthRefresh: true }),
  runs: () => request.get<RunView[]>(`${root}/runs`),
  run: (id: string) => request.get<RunDetail>(`${root}/runs/${id}`),
}
export const providers: Provider[] = [
  'GPT',
  'CLAUDE',
  'GEMINI',
  'QWEN',
  'DEEPSEEK',
  'GLM',
  'KIMI',
  'MINIMAX',
]

export type AgentConsoleApi = typeof liveAgentConsole
const client: AgentConsoleApi = isMockEnabled() ? mockAgentConsole : liveAgentConsole
export const agentConsole = {
  ...client,
  getUsageOverview: client.usageOverview,
  getSchedules: client.schedules,
  getScheduleExecutions: client.scheduleExecutions,
  getModels: client.models,
  getCapabilities: client.capabilities,
  getCapabilityCatalog: (kind: CapabilityKind) =>
    kind === 'SKILL' ? client.skillSummaries() : client.capabilities(kind),
  getAgents: client.agents,
  getReleases: client.releases,
  getReleaseDiff: client.releaseDiff,
  getFiles: client.files,
  getProgress: client.progress,
  getSessions: client.sessions,
  getMessages: client.messages,
  getQuota: client.quota,
  getRuns: client.runs,
  getRun: client.run,
}
