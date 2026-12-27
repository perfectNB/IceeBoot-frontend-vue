import { isMockEnabled } from '@/config/mock'
import { request } from '@/utils/request'

export interface SandboxConnection {
  code: string
  name: string
  engine: string
  endpoint: string
  domain: string
  enabled: boolean
  revision: number
  builtIn: boolean
  reusable: boolean
  persistent: boolean
}

export type SandboxConnectionInput = Omit<SandboxConnection, 'builtIn' | 'reusable' | 'persistent'> & { apiKey?: string }
export type SandboxChoice = Pick<SandboxConnection, 'code' | 'name' | 'engine' | 'enabled' | 'reusable' | 'persistent'>

export const legacyChoices: SandboxChoice[] = [
  { code: 'aliyun-e2b', name: '阿里云 E2B', engine: 'E2B', enabled: true, reusable: true, persistent: false },
  { code: 'e2b-compatible', name: 'E2B 兼容服务', engine: 'E2B', enabled: true, reusable: true, persistent: false },
]
const root = '/api/v1/agent-console/sandbox-connections'
const item = (code: string) => root + '/' + encodeURIComponent(code)
const unavailable = async (): Promise<boolean> => { throw new Error('演示模式不支持连接操作') }

export const sandboxConnections = isMockEnabled() ? {
  list: async (): Promise<SandboxConnection[]> => legacyChoices.map(choice => ({
    ...choice, endpoint: '', domain: '', builtIn: true, revision: 0,
  })),
  save: unavailable,
  test: unavailable,
} : {
  list: () => request.get<SandboxConnection[]>(root),
  save: (input: SandboxConnectionInput) => {
    const { code, name, engine, endpoint, domain, apiKey, enabled, revision } = input
    const body = { code, name, engine, endpoint, domain, apiKey: apiKey?.trim() || undefined, enabled, revision }
    return revision ? request.put<boolean>(item(code), body) : request.post<boolean>(root, body)
  },
  test: (code: string) => request.post<boolean>(item(code) + '/test'),
}
