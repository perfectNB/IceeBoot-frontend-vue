export type Provider =
  | 'GPT'
  | 'CLAUDE'
  | 'GEMINI'
  | 'QWEN'
  | 'DEEPSEEK'
  | 'GLM'
  | 'KIMI'
  | 'MINIMAX'
export type CapabilityKind = 'SKILL' | 'TOOL' | 'MCP' | 'SANDBOX' | 'KNOWLEDGE'
export interface Generation {
  temperature?: number
  maxTokens?: number
  thinking?: boolean
  reasoningEffort?: string
  thinkingBudget?: number
  extra?: Record<string, unknown>
}
export interface ModelConfig {
  id?: number
  name: string
  provider: Provider
  protocol: string
  baseUrl: string
  apiKey: string
  model: string
  contextWindow?: number
  enabled: boolean
  generation: Generation
}
export interface ToolConfig {
  kind: 'HTTP' | 'SCRIPT'
  url: string
  method: string
  headers: Record<string, string>
  inputSchema: Record<string, unknown>
  script: string
  projectApi: boolean
  permissionCode: string
}
export interface Capability {
  id?: number
  kind: CapabilityKind
  code: string
  name: string
  description: string
  enabled: boolean
  skill?: { content: string; resources: Record<string, string>; toolIds: number[] }
  tool?: ToolConfig
  mcp?: { url: string; headers: Record<string, string>; allowedTools: string[] }
  sandbox?: { provider: string; templateId: string; timeoutSeconds: number }
}
export interface SkillImportDraft {
  code: string
  name: string
  description: string
  enabled: boolean
  content: string
  resources: Record<string, string>
  toolIds: number[]
}
export interface SkillImportItem extends SkillImportDraft { sourcePath: string }
export interface SkillImportPreview { skills: SkillImportItem[]; warnings: string[] }
export interface SkillGithubRequest { url: string; ref?: string; path?: string }
export interface AgentSpec {
  id?: number
  code: string
  name: string
  description: string
  avatar: string
  prompt: string
  modelConfigId?: number
  maxRounds: number
  enabled: boolean
  sandboxEnabled: boolean
  sandboxTemplateId?: number
  planMode: boolean
  outputFormat: 'TEXT' | 'JSON_SCHEMA'
  outputSchema: Record<string, unknown>
  generation: Generation
  skillIds: number[]
  toolIds: number[]
  mcpIds: number[]
  knowledgeIds: number[]
  childAgentIds: number[]
  environment: Record<string, string>
}
export interface AgentView {
  draft: AgentSpec
  activeReleaseId: string
  activeVersion: number
  totalInputTokens?: number
  totalOutputTokens?: number
  totalCachedTokens?: number | null
  callCount: number
}
export interface ReleaseView {
  id: string
  version: number
  createdAt: string
  createdBy: string
}
export interface AgentSession {
  agentId: number
  sessionId: string
  releaseId: string
  version: number
  title: string
  updateTime: string
}
export interface AgentMessage {
  memoryReceipts?: string[]
  extractionStatus?: string
  extractionApplied?: boolean
  extractionPending?: boolean
  id: number
  runId: string
  role: 'user' | 'assistant'
  content: string
  status: string
  createTime: string
}
export interface AgentProgress {
  memoryReceipt?: string
  sequence: number
  type: 'RUN_STARTED' | 'MEMORY' | 'PHASE' | 'PHASE_FINISHED' | 'MODEL_STARTED' | 'MODEL_FIRST_TOKEN' | 'MODEL_FINISHED' | 'ARTIFACT' | 'REASONING_DELTA' | 'REASONING_FINISHED' | 'TEXT_DELTA' | 'TOOL_STARTED' | 'TOOL_FINISHED' | 'AGENT_FINISHED' | 'RUN_FINISHED' | 'ERROR' | 'HEARTBEAT'
  rootRunId: string
  runId: string
  parentRunId: string
  agentCode: string
  title: string
  text: string
  callId: string
  toolName: string
  status: string
  timestamp: number
  cachedTokens?: number | null
  durationMs?: number | null
  inputTokens?: number | null
  outputTokens?: number | null
  usageKnown?: boolean | null
}
export interface AgentFile {
  id: string
  kind: 'ATTACHMENT' | 'ARTIFACT'
  name: string
  sizeBytes: number
  sha256: string
  createTime: string
}
export interface AgentPreflight {
  passed: boolean
  durationMs: number
  checks: { name: string; status: 'PASS' | 'WARN' | 'ERROR'; detail: string; durationMs: number }[]
}
export interface ReleaseDiff {
  fromVersion: number
  toVersion: number
  changes: { path: string; before: string; after: string; sensitive: boolean }[]
}
export interface AgentRecovery {
  session: AgentSession
  input: string
  attachments: AgentFile[]
  sourceRunId: string
}
export interface InvokeResult {
  sessionId: string
  runId: string
  output: string
  inputTokens: number
  outputTokens: number
  cachedTokens?: number | null
  usageKnown: boolean
}
export interface RunView {
  id: string
  rootRunId: string
  parentRunId: string
  agentId: number
  agentCode: string
  version: number
  userId: string
  status: string
  input: string
  output: string
  error: string
  inputTokens: number
  outputTokens: number
  cachedTokens?: number | null
  usageKnown: boolean
  startedAt: string
  finishedAt: string
  errorCode?: string
  traceId?: string
  cancelRequested?: boolean
}
export interface ModelCall {
  id: string
  runId: string
  rootRunId: string
  agentCode: string
  model: string
  input: string
  output: string
  inputTokens: number
  outputTokens: number
  cachedTokens?: number | null
  usageKnown: boolean
  createdAt: string
}
export interface RunDetail {
  agents: RunView[]
  modelCalls: ModelCall[]
  totalInputTokens: number
  totalOutputTokens: number
  totalCachedTokens?: number | null
  usageKnown: boolean
}
export interface AgentQuota {
  usageDay: string
  usedRequests: number
  dailyLimit: number
  remainingRequests: number | null
}
export interface SecretRotation {
  activeKeyId: string
  updatedRows: number
}
export interface AgentScheduleRequest {
  name: string
  agentCode: string
  input: string
  scheduleType: 'ONCE' | 'CRON'
  cronExpression?: string
  zoneId: string
  executeAt?: number
  enabled: boolean
}
export interface AgentSchedule extends AgentScheduleRequest {
  id: number
  nextFireAt: number | null
  running: boolean
}
export interface AgentScheduleExecution {
  id: string
  scheduledAt: number
  startedAt: number
  finishedAt: number | null
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'TIMED_OUT' | 'INTERRUPTED' | 'SKIPPED_OVERLAP' | 'SKIPPED_MISFIRE'
  message: string
  runId: string | null
  sessionId: string
}
export type UsagePeriod = 'TODAY' | 'MONTH' | 'ALL'
export interface UsageRow {
  label: string
  provider: string | null
  calls: number
  knownCalls: number
  pricedCalls: number
  inputTokens: number
  outputTokens: number
  cachedTokens: number | null
  cacheWriteTokens: number | null
  costCny: number | null
}
export interface UsageOverview {
  updatedAt: string
  models: UsageRow[]
  days: UsageRow[]
}
