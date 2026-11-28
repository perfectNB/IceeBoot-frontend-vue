import type { InjectionKey } from 'vue'

export const updateUnreadCount: InjectionKey<(count: number) => void> = Symbol('updateUnreadCount')
