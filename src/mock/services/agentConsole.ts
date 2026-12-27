import { mockSkillVersions, saveMockSkill } from './agentSkillVersions'
import { applyDraftPolicies } from './agentMemory'
import { mockUsageOverview } from './agentUsage'
import type { AgentConsoleApi, AgentEventSettings, AgentSchedule, AgentScheduleRequest, AgentSpec, SandboxInstance, SkillImportDraft } from '@/api/agentConsole'
import { agents, validateFallback, agentById, capabilities, copy, models, nextId, publish, release, releases, removeRow, saveRow } from './agentCatalog'
import { mockKnowledge } from './agentKnowledge'
import { chat } from './agentConversation'
import { demoUserId } from './auth'

const schedules = new Map<number, AgentSchedule[]>()
function tasks() {
  const user = demoUserId()
  if (!schedules.has(user)) schedules.set(user, [{ id: nextId(), name: '每日日志摘要', agentCode: 'ops-demo', input: '整理今天的日志',
    scheduleType: 'CRON', cronExpression: '0 0 9 ? * *', zoneId: 'Asia/Shanghai', enabled: false, nextFireAt: null, running: false }])
  return schedules.get(user)!
}
function updateTask(id: number, body: AgentScheduleRequest) {
  return saveRow(tasks(), { ...body, id, running: false, nextFireAt: body.enabled ? body.executeAt ?? null : null })
}
function preview(source: string) {
  const skill = { sourcePath: 'example/SKILL.md', code: 'example-skill', name: '示例技能', enabled: true, description: source,
    content: '# 示例技能\n汇总输入内容。', resources: {}, toolIds: [] }
  return { skills: [skill], warnings: ['此预览使用本地演示文件。'] }
}
// 首次导入同步生成技能历史。
function importSkill(skill: SkillImportDraft, source?: import('@/api/agentConsole').SkillImportSource) {
  const saved = saveMockSkill({ ...skill, kind: 'SKILL', skill: { content: skill.content, resources: skill.resources, toolIds: skill.toolIds } }, source)
  return { id: saved.id!, code: saved.code, name: saved.name }
}

const sandboxRows = new Map<number, SandboxInstance[]>()

// 演示实例按当前账号隔离，释放后再次打开仍显示最新状态。
function currentSandboxes() {
  const user = demoUserId()
  const existing = sandboxRows.get(user)
  if (existing) return existing
  const now = Date.now()
  const common = {
    templateId: 'demo-template', agentId: agents[0]?.draft.id ?? 1, userId: String(user),
    createdAt: now - 120000, expiresAt: now + 3480000,
  }
  const rows: SandboxInstance[] = [
    { ...common, id: 'demo-active', sessionId: 'session-1', lastStartMillis: 186, reuseCount: 3, status: 'ACTIVE', idleUntil: 0 },
    { ...common, id: 'demo-idle', sessionId: 'session-2', lastStartMillis: 1240, reuseCount: 1, status: 'IDLE', idleUntil: now + 600000 },
  ]
  sandboxRows.set(user, rows)
  return rows
}

// 演示配置只保存掩码，不访问真实回调地址。
const eventSettings = new Map<string, AgentEventSettings>()
export const mockAgentConsole: AgentConsoleApi = {
  // 按账号与智能体隔离事件配置。
  eventSettings: async id => copy(eventSettings.get(demoUserId() + '/' + id) ||
    { eventName: '', enabled: false, webhookUrl: '', secret: '', revision: '', noticeTypes: ['WAITING_HUMAN', 'ARTIFACT', 'FINISHED'] }),
  // 演示模式同样检查并发版本。
  saveEventSettings: async (id, body) => {
    const key = demoUserId() + '/' + id
    if ((eventSettings.get(key)?.revision || '') !== body.revision) throw new Error('请刷新配置')
    const next = { ...body, secret: '', revision: String(nextId()) }
    if (body.webhookUrl) next.secret = '********'
    eventSettings.set(key, next)
    return copy(next)
  },
  // 演示环境不生成真实通知。
  deliveries: async () => [],
  // 没有真实失败通知时不可重投。
  retryDelivery: async () => { throw new Error('暂无可重投通知') },
  // 模拟实例列表和运行状态校验。
  sandboxInstances: async () => copy(currentSandboxes().filter(row => row.expiresAt > Date.now()
    && (row.status === 'ACTIVE' || row.idleUntil > Date.now()))),
  // 活跃实例和其他用户的实例不能删除。
  releaseSandbox: async id => {
    const rows = currentSandboxes()
    const index = rows.findIndex(row => row.id === id && row.status === 'IDLE')
    if (index < 0) return false
    rows.splice(index, 1)
    return true
  },
  usageOverview: mockUsageOverview,
  ...chat,
  ...mockKnowledge,
  models: async () => copy(models),
  saveModel: async body => {
    if ((body.inputPricePerMillion == null) !== (body.outputPricePerMillion == null) ||
        [body.inputPricePerMillion, body.outputPricePerMillion].some(price => price != null && (!Number.isFinite(price) || price < 0))) {
      throw new Error('请填写有效的输入和输出单价')
    }
    return saveRow(models, { ...body, apiKey: body.apiKey ? '********' : '' })
  },
  deleteModel: async id => removeRow(models, row => row.id === id),
  invokeModel: async (_id, input) => '演示回复：' + input,
  capabilities: async kind => copy(capabilities.filter(row => !kind || row.kind === kind)),
  skillSummaries: async () => capabilities.filter(row => row.kind === 'SKILL')
    .map(({ id, kind, code, name, description, enabled }) => ({ id, kind, code, name, description, enabled })),
  getSkill: async id => {
    const skill = capabilities.find(row => row.kind === 'SKILL' && row.id === id)
    if (!skill) throw new Error('技能不存在')
    return copy(skill)
  },
  // 测试演示连接仅返回静态目录，不访问用户提供的地址。
  discoverMcp: async () => [
    { name: 'list_projects', description: '列出可访问的项目', signature: '1'.repeat(64), inputSchema: { type: 'object', properties: {} } },
    { name: 'search_docs', description: '根据关键词搜索文档', signature: '2'.repeat(64),
      inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', description: '关键词' } } } },
  ],
  // 演示模式同样不回显或保存 MCP 明文凭据。
  saveCapability: async body => {
    if (body.kind === 'SKILL') return saveMockSkill(body)
    if (body.kind !== 'MCP' || !body.mcp) return saveRow(capabilities, body)
    const headers = Object.fromEntries(Object.keys(body.mcp.headers).map(name => [name, '********']))
    return saveRow(capabilities, { ...body, mcp: { ...body.mcp, headers } })
  },
  deleteCapability: async (id, kind) => removeRow(capabilities, row => row.id === id && row.kind === kind),
  previewSkillArchive: async file => preview(file.name),
  previewGithubSkills: async body => preview(body.url),
  ...mockSkillVersions,
  // 模拟保存首次导入来源。
  importSkills: async (skills, source) => {
    const codes = new Set(capabilities.filter(row => row.kind === 'SKILL').map(row => row.code))
    for (const row of skills) {
      if (codes.has(row.code)) throw new Error('技能编码重复')
      codes.add(row.code)
    }
    return skills.map(skill => importSkill(skill, source))
  },
  getAgentOptions: async () => agents.map(({ draft, activeVersion }) => ({
    id: draft.id!, code: draft.code, name: draft.name, activeVersion,
  })),
  getAgentPage: async ({ pageNum, pageSize, keyword, published }) => {
    const rows = [...agents].sort((a, b) => b.draft.id! - a.draft.id!).filter(({ draft, activeVersion }) =>
      (published == null || published === (activeVersion > 0)) &&
      [draft.name, draft.code, draft.description].join(' ').toLowerCase().includes(keyword.toLowerCase()))
    const pages = Math.ceil(rows.length / pageSize)
    return { records: copy(rows.slice((pageNum - 1) * pageSize, pageNum * pageSize)), total: rows.length,
      current: pageNum, size: pageSize, pages, hasPrevious: pageNum > 1, hasNext: pageNum < pages }
  },
  agents: async () => copy(agents),
  saveAgent: async (body, options = {}) => {
    validateFallback(body)
    if (agents.some(row => row.draft.code === body.code && row.draft.id !== body.id)) throw new Error('智能体编码重复')
    if (body.id != null) {
      const agent = agentById(body.id)
      if (options.draftRevision != null && options.draftRevision !== agent.draftRevision) throw new Error('草稿已更新')
      applyDraftPolicies(body.id, options)
      agent.draftRevision = (agent.draftRevision ?? 1) + 1
      agent.draft = copy(body)
      return copy(agent)
    }
    const agent = { draftRevision: 1, draft: copy({ ...body, id: nextId() }), activeVersion: 0, activeReleaseId: '', callCount: 0, totalInputTokens: 0, totalOutputTokens: 0, totalCachedTokens: null }
    agents.push(agent)
    return copy(agent)
  },
  deleteAgent: async id => removeRow(agents, row => row.draft.id === id),
  preflight: async id => {
    const passed = models.some(model => model.id === agentById(id).draft.modelConfigId && model.enabled)
    return { passed, durationMs: 0, checks: [{ name: '演示模型连接', status: passed ? 'PASS' : 'ERROR', detail: passed ? '已配置可用的演示模型' : '请选择已启用的模型', durationMs: 0 }] }
  },
  publish: async (id, expected) => {
    const current = agentById(id)
    if (expected && (expected.draftRevision !== current.draftRevision || expected.activeReleaseId !== current.activeReleaseId)) throw new Error('版本已更新')
    return publish(id)
  },
  releases: async id => releases(id).map(({ id, version, createdAt, createdBy }) => ({ id, version, createdAt, createdBy })),
  releaseDiff: async (id, from, to) => {
    const a = release(id, from), b = release(id, to)
    const changes = (Object.keys(b.spec) as (keyof AgentSpec)[]).filter(key => JSON.stringify(a.spec[key]) !== JSON.stringify(b.spec[key]))
      .map(path => ({ path, sensitive: path === 'environment', before: path === 'environment' ? '********' : JSON.stringify(a.spec[path]), after: path === 'environment' ? '********' : JSON.stringify(b.spec[path]) }))
    return { fromVersion: a.version, toVersion: b.version, changes }
  },
  // 回滚必须恢复原技能内容，不带入最新编辑。
  rollback: async (id, target) => publish(id, release(id, target).spec, release(id, target).skills),
  schedules: async () => copy(tasks()),
  createSchedule: async body => {
    const row = { ...body, id: nextId(), running: false, nextFireAt: body.enabled ? body.executeAt ?? null : null }
    tasks().push(copy(row))
    return copy(row)
  },
  updateSchedule: async (id, body) => updateTask(id, body),
  setScheduleEnabled: async (id, enabled) => {
    const row = tasks().find(row => row.id === id)
    if (!row) throw new Error('任务不存在')
    return updateTask(id, { ...row, enabled })
  },
  deleteSchedule: async id => { removeRow(tasks(), row => row.id === id) },
  scheduleExecutions: async () => [],
  rotateSecrets: async () => ({ activeKeyId: 'demo', updatedRows: 0 }),
}
