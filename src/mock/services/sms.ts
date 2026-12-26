import { smsProviders, smsKeys } from '../data/sms'
import type { SmsKey, SmsProvider } from '@/api/sms'

const mockSMSKeys = [...smsKeys]
let nextId = Math.max(...mockSMSKeys.map(k => k.id)) + 1

export class MockSMSService {
  // 获取SMS服务商列表
  static async getSmsProviders(): Promise<SmsProvider[]> {
    const providersWithKeys = smsProviders.map(provider => ({
      ...provider,
      keys: mockSMSKeys.filter(key => key.smsProvider === provider.providerName)
    }))
    return providersWithKeys
  }

  // 添加SMS密钥
  static async createSmsKey(data: Partial<SmsKey>): Promise<SmsKey> {
    const newKey: SmsKey = {
      id: nextId++,
      smsProvider: data.smsProvider || '',
      accessKeyId: data.accessKeyId || '',
      accessKeySecret: data.accessKeySecret || '',
      endpoint: data.endpoint || '',
      defaultSignName: data.defaultSignName || '',
      defaultTemplateId: data.defaultTemplateId || '',
      region: data.region || '',
      sender: data.sender || '',
      remark: data.remark || '',
      status: data.status || 'active',
      extraConfig: data.extraConfig || '{}',
      createTime: new Date().toLocaleString()
    }
    mockSMSKeys.push(newKey)
    return newKey
  }

  // 更新SMS密钥
  static async updateSmsKey(providerName: string, keyId: number, data: Partial<SmsKey>): Promise<SmsKey> {
    const keyIndex = mockSMSKeys.findIndex(k => k.id === keyId && k.smsProvider === providerName)
    
    if (keyIndex === -1) {
      throw new Error('密钥不存在')
    }

    const updatedKey = {
      ...mockSMSKeys[keyIndex],
      ...data,
      id: keyId,
      smsProvider: providerName
    }
    mockSMSKeys[keyIndex] = updatedKey
    return updatedKey
  }

  // 删除SMS密钥
  static async deleteSmsKey(providerName: string, keyId: number): Promise<void> {
    const keyIndex = mockSMSKeys.findIndex(k => k.id === keyId && k.smsProvider === providerName)
    
    if (keyIndex === -1) {
      throw new Error('密钥不存在')
    }

    mockSMSKeys.splice(keyIndex, 1)
  }

  // 更新SMS密钥状态
  static async updateSmsKeyStatus(providerName: string, keyId: number, status: string): Promise<void> {
    const keyIndex = mockSMSKeys.findIndex(k => k.id === keyId && k.smsProvider === providerName)
    
    if (keyIndex === -1) {
      throw new Error('密钥不存在')
    }

    mockSMSKeys[keyIndex].status = status as 'active' | 'inactive'
  }
  /** @deprecated 请使用 getSmsProviders。 */
  static getSMSProviders = MockSMSService.getSmsProviders
  /** @deprecated 请使用 createSmsKey。 */
  static addSMSKey = MockSMSService.createSmsKey
  /** @deprecated 请使用 updateSmsKey。 */
  static updateSMSKey = MockSMSService.updateSmsKey
  /** @deprecated 请使用 deleteSmsKey。 */
  static deleteSMSKey = MockSMSService.deleteSmsKey
  /** @deprecated 请使用 updateSmsKeyStatus。 */
  static updateSMSKeyStatus = MockSMSService.updateSmsKeyStatus
}