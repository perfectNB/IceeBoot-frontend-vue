import { request } from '@/utils/request'
import { isMockEnabled } from '@/config/mock'
import { MockAuthService, demoUserId } from '@/mock/services/auth'
import { MockUserService } from '@/mock/services/user'
import type { LoginForm, LoginResponse, User } from '@/types'
import type { AxiosRequestConfig } from 'axios'

type AuthRequestConfig = AxiosRequestConfig & { skipErrorMessage?: boolean }
const publicAuthConfig = (config?: AuthRequestConfig) => ({ ...config, _skipAuthRefresh: true })

// 登录接口
export const login = async (data: LoginForm, config?: AuthRequestConfig): Promise<LoginResponse> => {
  if (isMockEnabled()) {
    return await MockAuthService.login(data)
  } else {
    return await request.post<LoginResponse>('/api/v1/auth/login', data as unknown as Record<string, unknown>, publicAuthConfig(config))
  }
}

// 登出接口
export const logout = () => {
  if (isMockEnabled()) {
    // Mock模式：直接返回成功响应，不调用真实接口
    return Promise.resolve({ success: true, message: '退出登录成功' })
  } else {
    return request.post('/api/v1/auth/logout')
  }
}

// 获取用户信息
export const getCurrentUser = async (): Promise<User> => {
  if (isMockEnabled()) {
    // Mock模式：获取当前登录用户信息
    return MockUserService.getUserById(demoUserId())
  } else {
    return await request.get<User>('/api/v1/auth/user')
  }
}

// 刷新token
export const refreshToken = (refreshToken: string, config?: AuthRequestConfig) => {
  if (isMockEnabled()) return MockAuthService.refreshToken(refreshToken)
  return request.post<LoginResponse>('/api/v1/auth/refresh', { refreshToken }, publicAuthConfig(config))
}

// 微信登录二维码
export const getWechatQrCode = (config?: AuthRequestConfig) => {
  if (isMockEnabled()) return Promise.reject(new Error('演示模式请使用账号登录'))
  return request.get<{ qrCode: string; scene: string }>('/api/v1/auth/wechat/innerQrCodeInfo-url', undefined, publicAuthConfig(config))
}

export const getWechatAuthUrl = (config?: AuthRequestConfig) => {
  if (isMockEnabled()) return Promise.reject(new Error('演示模式请使用账号登录'))
  return request.get<{ url?: string; authUrl?: string; link?: string; data?: string; result?: string }>('/api/v1/auth/wechat/auth-url', undefined, publicAuthConfig(config))
}

export const exchangeWechatTicket = (ticket: string, config?: AuthRequestConfig) => {
  if (isMockEnabled()) return Promise.reject(new Error('演示模式请使用账号登录'))
  return request.post<LoginResponse>('/api/v1/auth/wechat/exchange-ticket', { ticket }, publicAuthConfig(config))
}

// 检查微信登录状态
export const checkWechatLogin = (scene: string, config?: AuthRequestConfig) => {
  if (isMockEnabled()) return Promise.reject(new Error('演示模式请使用账号登录'))
  return request.get<LoginResponse>(`/api/v1/auth/wechat/check/${scene}`, undefined, publicAuthConfig(config))
}

/** @deprecated 请使用 getCurrentUser。 */
export const getUserInfo = getCurrentUser
