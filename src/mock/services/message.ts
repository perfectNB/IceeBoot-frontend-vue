import { demoUserId } from './auth'
import { mockDelay } from '@/config/mock'
import type { MessageItem, MessageQueryParams } from '@/api/message'
import type { PageResult } from '@/types'
import { mockMessages } from '@/mock/data/message'

// 消息Mock服务
export class MockMessageService {
  private static messages = mockMessages.map(row => ({ ...row }))

  private static inbox() {
    const userId = demoUserId()
    return this.messages.filter(row => row.userId === userId)
  }

  // 获取消息列表
  static async getMessagePage(params: MessageQueryParams): Promise<PageResult<MessageItem>> {
    const inbox = this.inbox()
    await mockDelay()

    let filteredMessages = inbox

    // 按状态筛选
    if (params.status) {
      filteredMessages = filteredMessages.filter(msg => msg.status === params.status)
    }

    // 按类型筛选
    if (params.type) {
      filteredMessages = filteredMessages.filter(msg => msg.type === params.type)
    }

    // 按时间范围筛选
    if (params.startTime) {
      filteredMessages = filteredMessages.filter(msg => 
        new Date(msg.createTime) >= new Date(params.startTime!)
      )
    }
    if (params.endTime) {
      filteredMessages = filteredMessages.filter(msg => 
        new Date(msg.createTime) <= new Date(params.endTime!)
      )
    }

    // 按关键词搜索
    if (params.keyword) {
      const keyword = params.keyword.toLowerCase()
      filteredMessages = filteredMessages.filter(msg => 
        msg.title.toLowerCase().includes(keyword) || 
        msg.content.toLowerCase().includes(keyword)
      )
    }

    // 分页处理
    const pageNum = params.pageNum || 1
    const pageSize = params.pageSize || 20
    const total = filteredMessages.length
    const startIndex = (pageNum - 1) * pageSize
    const endIndex = startIndex + pageSize
    const records = filteredMessages.slice(startIndex, endIndex).map(row => ({ ...row }))

    return {
      records,
      total,
      current: pageNum,
      size: pageSize,
      pages: Math.ceil(total / pageSize),
      hasPrevious: pageNum > 1,
      hasNext: pageNum < Math.ceil(total / pageSize)
    }
  }

  // 获取单个消息详情
  static async getMessageById(id: number): Promise<MessageItem> {
    const inbox = this.inbox()
    await mockDelay()

    const message = inbox.find(msg => msg.id === id)
    if (!message) {
      throw new Error(`消息 "${id}" 不存在`)
    }

    return { ...message }
  }

  // 标记消息为已读
  static async markAsRead(id: number): Promise<void> {
    const inbox = this.inbox()
    await mockDelay()

    const message = inbox.find(msg => msg.id === id)
    if (!message) {
      throw new Error(`消息 "${id}" 不存在`)
    }

    if (message.status !== 'read') {
      message.status = 'read'
      message.readTime = new Date().toISOString()
    }
  }

  // 批量标记消息为已读
  static async batchMarkAsRead(ids: number[]): Promise<void> {
    const inbox = this.inbox()
    await mockDelay()

    for (const id of ids) {
      const message = inbox.find(msg => msg.id === id)
      if (message && message.status !== 'read') {
        message.status = 'read'
        message.readTime = new Date().toISOString()
      }
    }
  }

  // 删除消息
  static async deleteMessage(id: number): Promise<void> {
    const inbox = this.inbox()
    await mockDelay()

    const message = inbox.find(msg => msg.id === id)
    if (!message) throw new Error(`消息 "${id}" 不存在`)
    this.messages = this.messages.filter(row => row !== message)
  }

  // 批量删除消息
  static async batchDeleteMessages(ids: number[]): Promise<void> {
    const inbox = this.inbox()
    await mockDelay()

    const selected = new Set(inbox.filter(row => ids.includes(row.id)))
    this.messages = this.messages.filter(row => !selected.has(row))
  }

  // 获取未读消息数量
  static async getUnreadCount(): Promise<number> {
    const inbox = this.inbox()
    await mockDelay()

    return inbox.filter(msg => msg.status === 'unread').length
  }

  // 标记所有消息为已读
  static async markAllAsRead(): Promise<void> {
    const inbox = this.inbox()
    await mockDelay()

    const now = new Date().toISOString()
    inbox.forEach(msg => {
      if (msg.status !== 'read') {
        msg.status = 'read'
        msg.readTime = now
      }
    })
  }

  // 创建新消息（用于测试）
  static async createMessage(messageData: Omit<MessageItem, 'id' | 'createTime' | 'isRead' | 'readTime'>): Promise<MessageItem> {
    await mockDelay()

    const newMessage: MessageItem = {
      ...messageData,
      id: Math.max(0, ...this.messages.map(msg => msg.id)) + 1,
      createTime: new Date().toISOString(),
      status: 'unread'
    }

    this.messages.unshift(newMessage)
    return { ...newMessage }
  }

  // 重置消息数据（用于测试）
  static resetMessages(): void {
    this.messages = mockMessages.map(row => ({ ...row }))
  }

  // 获取消息统计信息
  static async getMessageStats(): Promise<{
    total: number
    unread: number
    read: number
  }> {
    const inbox = this.inbox()
    await mockDelay()

    const total = inbox.length
    const unread = inbox.filter(msg => msg.status === 'unread').length
    const read = inbox.filter(msg => msg.status === 'read').length

    return {
      total,
      unread,
      read
    }
  }

  // 全部已读
  static async allRead(): Promise<void> {
    return this.markAllAsRead()
  }

  /** @deprecated 请使用 getMessagePage。 */
  static getMessages = MockMessageService.getMessagePage
}