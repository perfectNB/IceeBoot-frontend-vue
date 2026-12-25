// @author CodeIcee
import type { AgentConsoleApi, Capability, SkillImportSource, SkillReference } from '@/api/agentConsole'
import { agents, agentById, capabilities, copy, models, publish, release, saveRow } from './agentCatalog'

const archives = new Map<number, { version: number; createdAt: string; value: Capability }[]>()
const sources = new Map<number, SkillImportSource>()

// 现有演示数据按需建立首版，保存时使用副本避免修改历史。
function versions(id: number) {
  const current = capabilities.find(row => row.kind === 'SKILL' && row.id === id)
  if (!current) throw new Error('找不到该技能')
  const list = archives.get(id) || [{ version: 1, createdAt: new Date().toLocaleString(), value: copy(current) }]
  archives.set(id, list)
  return list
}

// 对比实际内容，重复保存不产生新版本。
export function saveMockSkill(body: Capability, source?: SkillImportSource) {
  if (body.id) versions(body.id)
  const saved = saveRow(capabilities, body)
  const list = versions(saved.id!)
  if (JSON.stringify(list[0].value) !== JSON.stringify(saved)) {
    list.unshift({ version: list.length + 1, createdAt: new Date().toLocaleString(), value: copy(saved) })
  }
  if (source) sources.set(saved.id!, copy(source))
  return saved
}

// 版本必须属于指定技能。
function read(id: number, version: number) {
  const item = versions(id).find(row => row.version === version)
  if (!item) throw new Error('技能版本不存在')
  return copy(item.value)
}

// 仅允许从当前活动版派生，避免演示模式混入草稿。
function active(id: number, expected: string) {
  if (agentById(id).activeReleaseId !== expected) throw new Error('正式版已更新，请刷新')
  return release(id, expected)
}

type VersionApi = Pick<AgentConsoleApi, 'skillHistory' | 'skillDiff' | 'restoreSkill' | 'checkSkillGithub' | 'publishAgentSkill' | 'switchAgentModel'>
export const mockSkillVersions: VersionApi = {
  // 查询草稿和直接发布引用。
  async skillHistory(id) {
    const references: SkillReference[] = []
    const list = versions(id)
    for (const agent of agents) {
      const { id: agentId, name, code, skillIds } = agent.draft
      if (!agentId) continue
      const draft = skillIds.includes(id)
      let bound: Capability | undefined
      if (agent.activeReleaseId) bound = release(agentId, agent.activeReleaseId).skills.find(skill => skill.id === id)
      if (!draft && !bound) continue
      references.push({ agentId, name, code, draft, direct: !!bound, indirect: false, activeReleaseId: agent.activeReleaseId || '',
        activeVersion: agent.activeVersion, latest: JSON.stringify(bound) === JSON.stringify(list[0].value) })
    }
    const source = sources.get(id)
    return { references, versions: list.map(({ version, createdAt }) => ({ version, createdAt })),
      githubUrl: source?.github.url, githubRef: source?.github.ref, sourcePath: source?.sourcePaths[list[0].value.code] }
  },
  // 用演示快照展示内容差异。
  async skillDiff(id, from, to) {
    const before = JSON.stringify(read(id, from), null, 2)
    const after = JSON.stringify(read(id, to), null, 2)
    if (before === after) return { changes: [] }
    return { changes: [{ path: '技能内容', before, after }] }
  },
  // 还原只更新技能库。
  async restoreSkill(id, version, expected) {
    if (versions(id)[0].version !== expected) throw new Error('技能已更新，请刷新')
    const saved = saveMockSkill(read(id, version))
    return { ...saved, id, ...saved.skill! }
  },
  // 演示模式不下载外部仓库。
  async checkSkillGithub(id) {
    const { value } = versions(id)[0]
    return { changes: [], candidate: { ...value, id, ...value.skill! } }
  },
  // 替换指定快照内的单个技能。
  async publishAgentSkill(id, input) {
    const current = active(id, input.expectedReleaseId)
    if (!current.spec.skillIds.includes(input.skillId)) throw new Error('正式版未绑定该技能')
    const skills = copy(current.skills)
    const index = skills.findIndex(skill => skill.id === input.skillId)
    if (index < 0) throw new Error('找不到该发布技能')
    skills[index] = read(input.skillId, input.version)
    return publish(id, current.spec, skills)
  },
  // 保持正式技能和提示词，仅替换主模型。
  async switchAgentModel(id, input) {
    const current = active(id, input.expectedReleaseId)
    if (!models.some(row => row.id === input.modelId && row.enabled)) throw new Error('请选择启用的模型')
    return publish(id, { ...current.spec, modelConfigId: input.modelId }, current.skills)
  },
}
