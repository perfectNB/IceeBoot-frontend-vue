/**
 * SMS短信管理API
 */

import { request } from '@/utils/request'
import { isMockEnabled } from '@/config/mock'
import { MockSMSService } from '@/mock/services/sms'

// SMS密钥相关接口
export interface SmsKey {
  id: number
  smsProvider: string
  accessKeyId: string
  accessKeySecret: string
  endpoint?: string
  defaultSignName?: string
  defaultTemplateId?: string
  region?: string
  sender?: string
  remark?: string
  status: 'active' | 'inactive'
  extraConfig?: string
  createTime: string
}

export interface SmsProvider {
  providerName: string
  displayName: string
  description: string
  status: 'active' | 'inactive'
  keys?: SmsKey[]
}

export interface SmsSendDTO {
  keyId?: number
  provider?: string
  phoneNumber?: string
  phoneNumbers?: string[]
  content?: string
  templateId?: string
  templateParams?: Record<string, string>
  signName?: string
  smsType?: string
  countryCode?: string
  scheduleTime?: number
  validityPeriod?: number
  callbackUrl?: string
  userData?: string
  sendType?: string
}

export interface SmsStatusQuery {
  messageId?: string
  keyId?: number
  provider?: string
}

export interface SmsBalanceQuery {
  keyId?: number
  provider?: string
}

export interface SmsResponse {
  success?: boolean
  errorMessage?: string
  errorCode?: string
  messageId?: string
  messageIds?: string[]
  phoneNumber?: string
  phoneNumbers?: string[]
  content?: string
  status?: string
  sendTime?: string
  provider?: string
  responseTime?: number
  cost?: string
  smsCount?: number
  extraData?: Record<string, unknown>
  rawResponse?: string
  requestId?: string
  serialNumber?: string
}

// 获取SMS服务商列表
export const getSmsProviders = async (): Promise<SmsProvider[]> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    return await MockSMSService.getSmsProviders()
  } else {
    // 调用真实API
    return await request.get<SmsProvider[]>('/api/v1/sms-keys')
  }
}

// 获取SMS服务商详情
export const getSmsProvider = async (providerName: string): Promise<SmsProvider> => {
  const providers = await getSmsProviders()
  const provider = providers.find(row => row.providerName === providerName)
  if (!provider) throw new Error(`SMS服务商 "${providerName}" 不存在`)
  return provider
}

// 获取SMS密钥列表
export const getSmsKeys = async (providerName: string): Promise<SmsKey[]> => {
  const providers = await getSmsProviders()
  return providers.find(provider => provider.providerName === providerName)?.keys ?? []
}

// 创建SMS密钥
export const createSmsKey = async (data: Omit<SmsKey, 'id' | 'createTime'>): Promise<void> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    await MockSMSService.createSmsKey(data)
  } else {
    // 调用真实API
    await request.post('/api/v1/sms-keys', data)
  }
}

// 更新SMS密钥
export const updateSmsKey = async (smsProvider: string, keyId: number, data: Partial<SmsKey>): Promise<void> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    await MockSMSService.updateSmsKey(smsProvider, keyId, data)
  } else {
    // 调用真实API
    const requestData = { ...data, id: keyId }
    await request.put('/api/v1/sms-keys', requestData)
  }
}

// 删除SMS密钥（批量删除）
export const deleteSmsKeys = async (ids: number[]): Promise<boolean> => {
  if (isMockEnabled()) {
    // 使用Mock数据
    for (const keyId of ids) {
      const providers = await MockSMSService.getSmsProviders()
      const provider = providers.find(p => p.keys?.some((k: SmsKey) => k.id === keyId))
      if (provider) {
        await MockSMSService.deleteSmsKey(provider.providerName, keyId)
      } else {
        throw new Error(`SMS密钥 "${keyId}" 不存在`)
      }
    }
    return true
  } else {
    // 调用真实API
    await request.delete('/api/v1/sms-keys', {}, {
      data: ids
    })
    return true
  }
}

// 删除单个SMS密钥（兼容性保留）
export const deleteSmsKey = async (keyId: number): Promise<void> => {
  await deleteSmsKeys([keyId])
}

async function setSmsKeyStatus(keyId: number, status: 'active' | 'inactive', providerName?: string): Promise<void> {
  if (isMockEnabled()) {
    const provider = providerName ?? (await getSmsProviders()).find(row => row.keys?.some(key => key.id === keyId))?.providerName
    if (!provider) throw new Error(`SMS密钥 "${keyId}" 不存在`)
    return MockSMSService.updateSmsKeyStatus(provider, keyId, status)
  }
  await request.put(`/api/v1/sms-keys/${keyId}/status`, { status })
}

export const enableSmsKey = (keyId: number) => setSmsKeyStatus(keyId, 'active')
export const disableSmsKey = (keyId: number) => setSmsKeyStatus(keyId, 'inactive')
export const updateSmsKeyStatus = (providerName: string, keyId: number, status: 'active' | 'inactive') =>
  setSmsKeyStatus(keyId, status, providerName)

export const sendSms = async (data: SmsSendDTO): Promise<SmsResponse> => {
  if (isMockEnabled()) {
    return {
      success: true,
      messageId: data.phoneNumber ? `mock-${Date.now()}` : undefined,
      messageIds: data.phoneNumbers?.map((_, index) => `mock-${Date.now()}-${index}`),
      phoneNumber: data.phoneNumber,
      phoneNumbers: data.phoneNumbers,
      content: data.content,
      status: 'mock',
      provider: data.provider,
      sendTime: new Date().toLocaleString()
    }
  }
  return await request.post<SmsResponse>('/api/v1/sms/send', data as Record<string, unknown>)
}

export const getSmsStatus = async (data: SmsStatusQuery): Promise<SmsResponse> => {
  if (isMockEnabled()) {
    return {
      success: true,
      messageId: data.messageId || `mock-${Date.now()}`,
      provider: data.provider,
      status: 'mock',
      sendTime: new Date().toLocaleString()
    }
  }
  return await request.post<SmsResponse>('/api/v1/sms/status', data as Record<string, unknown>)
}

export const getSmsBalance = async (data: SmsBalanceQuery): Promise<SmsResponse> => {
  if (isMockEnabled()) {
    return {
      success: true,
      provider: data.provider,
      responseTime: 1,
      extraData: { balance: 'mock' }
    }
  }
  return await request.post<SmsResponse>('/api/v1/sms/balance', data as Record<string, unknown>)
}

/** @deprecated 请使用 SmsKey。 */
export type SMSKey = SmsKey

/** @deprecated 请使用 SmsProvider。 */
export type SMSProvider = SmsProvider

/** @deprecated 请使用 getSmsProviders。 */
export const getSMSProviders = getSmsProviders

/** @deprecated 请使用 getSmsProvider。 */
export const getSMSProvider = getSmsProvider

/** @deprecated 请使用 getSmsKeys。 */
export const getSMSKeys = getSmsKeys

/** @deprecated 请使用 createSmsKey。 */
export const createSMSKey = createSmsKey

/** @deprecated 请使用 updateSmsKey。 */
export const updateSMSKey = updateSmsKey

/** @deprecated 请使用 deleteSmsKeys。 */
export const deleteSMSKeys = deleteSmsKeys

/** @deprecated 请使用 deleteSmsKey。 */
export const deleteSMSKey = deleteSmsKey

/** @deprecated 请使用 enableSmsKey。 */
export const enableSMSKey = enableSmsKey

/** @deprecated 请使用 disableSmsKey。 */
export const disableSMSKey = disableSmsKey

/** @deprecated 请使用 updateSmsKeyStatus。 */
export const updateSMSKeyStatus = updateSmsKeyStatus

/** @deprecated 请使用 createSmsKey。 */
export const addSMSKey = createSmsKey

/** @deprecated Use getSmsStatus. */
export const querySmsStatus = getSmsStatus

/** @deprecated Use getSmsBalance. */
export const querySmsBalance = getSmsBalance
