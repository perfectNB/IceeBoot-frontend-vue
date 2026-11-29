import type { User } from '@/types'
import { mockPermissions } from '../data/permission'
import { mockRoles } from '../data/role'
import { mockUsers } from '../data/user'

// Seed accounts also represent roles without a directory record. Keep their
// initial permissions until an administrator configures grants for that role.
const seededRoles = new Set(mockRoles.map(role => role.code))
const initial = new Map<string, Set<string>>()
for (const user of mockUsers) {
  const primaryRole = user.roles?.[0]
  if (primaryRole && !initial.has(primaryRole)) initial.set(primaryRole, new Set(user.permissions))
}

export function permissionsForRole(code: string): Set<string> {
  const role = mockRoles.find(item => item.code === code)
  if ((!role && seededRoles.has(code)) || role?.status === 'inactive') return new Set()
  if (!role?.permissions) return code === 'superAdmin' ? new Set(['*:*:*']) : new Set(initial.get(code))
  const ids = new Set(role.permissions.map(String))
  return new Set(mockPermissions.filter(item => ids.has(String(item.id)) && item.status !== 'inactive').map(item => item.code))
}

export function defaultMenuGrant(code: string, required: string[] | undefined, permissions: Set<string>): boolean {
  if (code === 'admin' || permissions.has('*:*:*')) return true
  return Boolean(required?.some(permission => permissions.has(permission)))
}

export function effectiveUser(user: User): User {
  const permissions = new Set<string>()
  for (const code of user.roles || []) {
    for (const permission of permissionsForRole(code)) permissions.add(permission)
  }
  return { ...user, permissions: [...permissions] }
}
