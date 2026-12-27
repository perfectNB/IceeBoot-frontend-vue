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
  inputPricePerMillion?: number
  outputPricePerMillion?: number
  contextWindow?: number
  visionEnabled?: boolean
  enabled: boolean
  generation: Generation
}
export interface ToolConfig {
  kind: 'HTTP' | 'SCRIPT' | 'LOCAL'
  url: string
  method: string
  headers: Record<string, string>
  inputSchema: Record<string, unknown>
  script: string
  projectApi: boolean
  permissionCode: string
}
export interface McpDiscoveryInput {
  id?: number
  url: string
  headers?: Record<string, string>
}
export interface McpDiscoveredTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  signature: string
}
export interface McpConfiguration {
  url: string
  headers: Record<string, string>
  allowedTools: string[]
  toolSignatures?: Record<string, string>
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
  mcp?: McpConfiguration
  sandbox?: {
    provider: string
    templateId: string
    timeoutSeconds: number
    idleSeconds?: number
    lazyStart?: boolean
    maxLifetimeSeconds?: number
  }
}
export interface SandboxInstance {
  provider?: string
  id: string
  agentId: number
  userId: string
  sessionId: string
  templateId: string
  createdAt: number
  expiresAt: number
  idleUntil: number
  lastStartMillis: number
  reuseCount: number
  status: 'ACTIVE' | 'IDLE'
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
export interface SkillImportSource {
  github: SkillGithubRequest
  sourcePaths: Record<string, string>
}
export interface SkillReference {
  agentId: number
  name: string
  code: string
  draft: boolean
  direct: boolean
  indirect: boolean
  skillVersion?: number
  latest: boolean
  activeReleaseId: string
  activeVersion: number
}
export interface SkillHistory {
  versions: { version: number; createdAt: string }[]
  references: SkillReference[]
  githubUrl?: string
  githubRef?: string
  sourcePath?: string
}
export interface SkillVersionDiff {
  changes: { path: string; before: string | null; after: string | null }[]
  candidate?: SkillImportDraft & { id: number }
}
export interface PublishAgentSkill {
  expectedReleaseId: string
  skillId: number
  version: number
}
export interface SwitchAgentModel {
  expectedReleaseId: string
  modelId: number
}
export interface AgentRunLimits {
  maxModelRequests?: number
  maxToolCalls?: number
  maxCallsPerTool?: number
  repeatWarn?: number
  repeatStop?: number
  maxInputTokens?: number
  maxOutputTokens?: number
  maxTotalTokens?: number
  maxCost?: number
  maxDailyCost?: number
  maxSandboxSeconds?: number
  requiredFiles?: string[]
  requirePlan?: boolean
  requireCitation?: boolean
  reviewCriteria?: string
}
export interface AgentSpec {
  runLimits?: AgentRunLimits
  id?: number
  code: string
  name: string
  description: string
  avatar: string
  prompt: string
  modelConfigId?: number
  fallbackModelConfigId?: number
  maxRounds: number
  enabled: boolean
  sandboxEnabled: boolean
  sandboxTemplateId?: number
  planMode: boolean
  askHumanEnabled?: boolean
  confirmTools?: string[]
  outputFormat: 'TEXT' | 'JSON_SCHEMA'
  outputSchema: Record<string, unknown>
  generation: Generation
  skillIds: number[]
  toolIds: number[]
  mcpIds: number[]
  knowledgeIds: number[]
  knowledgeSearch?: KnowledgeSearchOptions
  childAgentIds: number[]
  environment: Record<string, string>
}
export interface AgentEventSettings {
  noticeTypes: AgentDelivery['type'][]
  eventName: string
  enabled: boolean
  webhookUrl: string
  secret: string
  revision: string
}
export interface AgentEventUpdate extends Omit<AgentEventSettings, 'secret'> { secret?: string }
export interface AgentDelivery {
  id: number
  eventName: string
  runId: string
  channel: 'SPRING' | 'WEBHOOK'
  type: 'WAITING_HUMAN' | 'ARTIFACT' | 'FINISHED'
  referenceId: string
  runStatus: string
  status: 'DELIVERED' | 'FAILED' | 'PENDING' | 'SKIPPED' | 'SENDING'
  attempts: number
  nextAt: number
  updatedAt: number
  detail: string
}

export interface AgentView {
  draftRevision?: number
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
  type: 'RUN_STARTED' | 'MEMORY' | 'PLAN' | 'SKILLS' | 'PHASE' | 'PHASE_FINISHED' | 'MODEL_STARTED' | 'MODEL_FIRST_TOKEN' | 'MODEL_FINISHED' | 'ARTIFACT' | 'REASONING_DELTA' | 'REASONING_FINISHED' | 'TEXT_DELTA' | 'TOOL_STARTED' | 'TOOL_FINISHED' | 'AGENT_FINISHED' | 'RUN_FINISHED' | 'ERROR' | 'HEARTBEAT'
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
  agentId?: number
  agentName?: string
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
  agents: UsageRow[]
  models: UsageRow[]
  days: UsageRow[]
}
export interface KnowledgeSearchOptions {
  topK: number
  minScore: number
  documentIds: Record<number, number[]>
}
export interface KnowledgeImport { documentId: number; name: string; duplicate: boolean }
export interface KnowledgeDocument {
  id: number
  hasSource?: boolean
  name: string
  characterCount: number
  chunkCount: number
  updatedAt: string
}
export interface KnowledgeDocumentInput { name: string; content: string }
export interface KnowledgeDetail extends KnowledgeDocument { content: string }
export interface KnowledgeHit { documentId: number; name: string; chunkIndex: number; excerpt: string; score: number }
export interface RecallRequest { scope: 'HISTORY' | 'MEMORY'; query: string; cursor?: string; messageId?: string }
export interface RecallHit { source: string; title: string; text: string; runId?: string; messageId?: string; truncated?: boolean }
export interface RecallPage { items: RecallHit[]; nextCursor?: string }
export interface AgentInteraction {
  id: string
  runId: string
  agentCode: string
  kind: 'QUESTION' | 'CONFIRM'
  status: 'PENDING' | 'ANSWERED' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED'
  question: string
  options: string[]
  toolName: string
  preview: string
  expiresAt: number
}
export type InteractionReply = { answer: string } | { approved: boolean }

export interface AgentJob {
  runId: string
  sessionId: string
  status: string
  lastSequence: number
  queuePosition?: number
  output?: string
  error?: string
}
