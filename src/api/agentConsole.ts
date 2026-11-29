import type {
  Provider,
  CapabilityKind,
  ModelConfig,
  ToolConfig,
  Capability,
  SkillImportDraft,
  SkillImportPreview,
  SkillGithubRequest,
  AgentSpec,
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
} from '@/types/agent-console'
import { isMockEnabled } from '@/config/mock'
import { mockAgentConsole } from '@/mock/services/agentConsole'
import { request } from '@/utils/request'

export type * from '@/types/agent-console'

const root = '/api/v1/agent-console'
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
  provider?: string
  templateId?: string
  timeoutSeconds?: number
}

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
      }
      break
    case 'SANDBOX':
      capability.sandbox = {
        provider: value.provider ?? 'aliyun-e2b',
        templateId: value.templateId ?? '',
        timeoutSeconds: value.timeoutSeconds ?? 600,
      }
  }
  return capability
}

async function listCapabilities(kind: CapabilityKind): Promise<Capability[]> {
  const values = await request.get<CapabilityResource[]>(`${root}/${capabilityRoutes[kind]}`)
  return values.map((value) => capabilityFromResource(kind, value))
}

function capabilityPayload(value: Capability) {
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

const liveAgentConsole = {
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
  agents: () => request.get<AgentView[]>(`${root}/agents`),
  saveAgent: (value: AgentSpec) => value.id != null
    ? request.put<AgentView>(`${root}/agents`, { ...value })
    : request.post<AgentView>(`${root}/agents`, { ...value }),
  deleteAgent: (id: number) => request.delete(`${root}/agents/${id}`),
  releases: (id: number) => request.get<ReleaseView[]>(`${root}/agents/${id}/releases`),
  publish: (id: number) => request.post<ReleaseView>(`${root}/agents/${id}/publish`),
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
  invokeStream: async (code: string, input: string, sessionId: string, onEvent: (event: AgentProgress) => void, signal?: AbortSignal, attachmentIds: string[] = []) => {
    let terminal = false
    await request.stream<AgentProgress>(`${root}/agents/by-code/${encodeURIComponent(code)}/stream`, { input, sessionId, attachmentIds }, event => {
      if (event.type === 'RUN_FINISHED' || event.type === 'ERROR') terminal = true
      onEvent(event)
    }, signal)
    if (!terminal) throw new Error('连接已中断，请查看本轮执行状态后重试')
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
  importSkills: (skills: SkillImportDraft[]) =>
    request.post<{ id: number; code: string; name: string }[]>(`${root}/skills/import`, { skills }, { timeout: 120000, skipErrorMessage: true }),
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
