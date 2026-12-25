import axios, { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse, type InternalAxiosRequestConfig, type AxiosRequestHeaders } from 'axios'
import { ElMessage, ElMessageBox } from 'element-plus'
import { isMockEnabled } from '@/config/mock'
import { getBaseURL } from './env'
import { readEventStream } from './sse'
import { useUserStore } from '@/stores/user'
import router from '@/router'
import type { ApiResponse, ApiResponseLike, LoginResponse } from '@/types'
import { t } from '@/locales/useAppI18n'

type RequestConfig = AxiosRequestConfig & {
  skipErrorMessage?: boolean
  _retry?: boolean
  _skipAuthRefresh?: boolean
}

type InternalRequestConfig = InternalAxiosRequestConfig & {
  skipErrorMessage?: boolean
  _retry?: boolean
  _skipAuthRefresh?: boolean
}

export const normalizeApiResponse = <T = Record<string, unknown>>(payload: ApiResponseLike<T>): ApiResponseLike<T> => {
  if (!payload || typeof payload !== 'object') {
    return payload
  }
  const normalized = { ...payload } as ApiResponseLike<T>
  if (normalized.data === undefined) {
    if (normalized.result !== undefined) {
      normalized.data = normalized.result
    } else if (normalized.success && typeof normalized.message === 'string') {
      normalized.data = normalized.message as unknown as T
    }
  }
  return normalized
}

// 创建axios实例
const service: AxiosInstance = axios.create({
  baseURL: getBaseURL(),
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json;charset=UTF-8'
  }
})

const refreshService: AxiosInstance = axios.create({
  baseURL: getBaseURL(),
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json;charset=UTF-8'
  }
})

const refreshThresholdMs = 60 * 1000
let refreshPromise: Promise<LoginResponse | null> | null = null
let logoutInProgress = false

const isAuthInvalidCode = (code?: number): boolean => {
  return code === 401 || code === 40101 || code === 40102
}

const isRefreshInvalidCode = (code?: number): boolean => {
  return code === 40101 || code === 40102
}

const triggerLogout = (message?: string) => {
  if (logoutInProgress) return
  logoutInProgress = true
  const userStore = useUserStore()
  userStore.logout()
  const finalize = () => {
    logoutInProgress = false
    router.push('/')
  }
  if (message) {
    ElMessageBox.alert(message, t('common.tip'), {
      confirmButtonText: t('common.confirm'),
      type: 'warning'
    }).then(finalize).catch(finalize)
  } else {
    finalize()
  }
}

const refreshTokens = async (): Promise<LoginResponse | null> => {
  const userStore = useUserStore()
  const currentRefreshToken = userStore.getRefreshToken()
  if (!currentRefreshToken) {
    triggerLogout(t('request.loginExpired'))
    return null
  }

  try {
    if (isMockEnabled()) {
      const { MockAuthService } = await import('@/mock/services/auth')
      const data = await MockAuthService.refreshToken(currentRefreshToken)
      userStore.setAuthTokens(data)
      return data
    }
    const response = await refreshService.post<ApiResponse<LoginResponse>>(
      '/api/v1/auth/refresh',
      { refreshToken: currentRefreshToken }
    )
    const normalized = normalizeApiResponse<LoginResponse>(response.data)
    const { code, success, data, message } = normalized
    if (success || code === 200 || code === 0) {
      if (data) {
        userStore.setAuthTokens(data)
        return data
      }
      return null
    }
    if (isRefreshInvalidCode(code)) {
      triggerLogout(t('request.loginExpired'))
      return null
    }
    throw new Error(message || t('request.refreshFailed'))
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status
      const responseData = error.response?.data as ApiResponseLike<LoginResponse> | undefined
      const normalized = responseData ? normalizeApiResponse<LoginResponse>(responseData) : undefined
      if (status === 401 || isRefreshInvalidCode(normalized?.code)) {
        triggerLogout(t('request.loginExpired'))
        return null
      }
    }
    throw error
  }
}

const ensureFreshToken = async (): Promise<string | null> => {
  if (refreshPromise) {
    const result = await refreshPromise
    return result?.accessToken || null
  }
  refreshPromise = refreshTokens()
  try {
    const result = await refreshPromise
    return result?.accessToken || null
  } finally {
    refreshPromise = null
  }
}

// 请求拦截器
service.interceptors.request.use(
  async (config) => {
    if (isMockEnabled()) throw new Error('该请求尚未配置演示数据')
    const requestConfig = config as InternalRequestConfig
    const userStore = useUserStore()
    const token = userStore.getToken()
    const tokenType = userStore.getTokenType() || 'Bearer'

    // 添加token到请求头
    if (token) {
      const headers = (requestConfig.headers || {}) as AxiosRequestHeaders
      headers.Authorization = `${tokenType} ${token}`
      requestConfig.headers = headers
    }

    if (!requestConfig._skipAuthRefresh) {
      const expires = userStore.getTokenExpires()
      const refreshToken = userStore.getRefreshToken()
      if (expires && expires - Date.now() <= refreshThresholdMs) {
        if (!refreshToken) {
          triggerLogout(t('request.loginExpired'))
        } else {
          const newToken = await ensureFreshToken()
          if (newToken) {
            const nextTokenType = userStore.getTokenType() || 'Bearer'
            const headers = (requestConfig.headers || {}) as AxiosRequestHeaders
            headers.Authorization = `${nextTokenType} ${newToken}`
            requestConfig.headers = headers
          }
        }
      }
    }

    return requestConfig
  },
  // Axios 异常对象可能包含认证头和文档正文，日志只保留错误分类。
  (error) => {
    console.error('请求错误', error?.code)
    return Promise.reject(error)
  }
)

// 响应拦截器
service.interceptors.response.use(
  async (response: AxiosResponse<ApiResponse<unknown>>) => {
    if (response.config.responseType === 'blob' && response.data instanceof Blob) {
      if (!String(response.headers['content-type'] || '').includes('json')) return response
      response.data = JSON.parse(await response.data.text()) as ApiResponse<unknown>
    }
    response.data = normalizeApiResponse(response.data) as ApiResponse<unknown>
    const { data } = response
    const { code, message, success } = data
    const config = response.config as InternalRequestConfig

    // 请求成功
    if (success || code === 200 || code === 0) {
      return response
    }

    if (!config._skipAuthRefresh && isAuthInvalidCode(code)) {
      if (!config._retry) {
        config._retry = true
        const newToken = await ensureFreshToken()
        if (newToken) {
          const userStore = useUserStore()
          const nextTokenType = userStore.getTokenType() || 'Bearer'
          const headers = (config.headers || {}) as AxiosRequestHeaders
          headers.Authorization = `${nextTokenType} ${newToken}`
          config.headers = headers
          return service.request(config)
        }
      }
      return Promise.reject(new Error(message || t('request.loginExpiredShort')))
    }

    // 权限不足
    if (code === 403) {
      const normalizedMessage = message || t('request.forbidden')
      const skipErrorMessage = Boolean((response.config as RequestConfig | undefined)?.skipErrorMessage)
      if (!skipErrorMessage) {
        ElMessage.error(normalizedMessage)
      }
      return Promise.reject(new Error(normalizedMessage))
    }

    // 其他错误
    const normalizedMessage = message || t('request.requestFailed')
    const skipErrorMessage = Boolean((response.config as RequestConfig | undefined)?.skipErrorMessage)
    if (!skipErrorMessage) {
      ElMessage.error(normalizedMessage)
    }
    // 保留业务错误码，调用方可区分资源过期与临时网络错误。
    return Promise.reject(Object.assign(new Error(normalizedMessage), { status: code }))
  },
  // 人工答复和记忆查询失败时也不能记录原始请求或响应。
  (error) => {
    console.error('响应错误', error?.code, error?.response?.status)

    let message = t('request.networkError')

    if (error.response) {
      const { status } = error.response
      const config = error.config as InternalRequestConfig | undefined
      if (status === 401 && config && !config._skipAuthRefresh && !config._retry) {
        config._retry = true
        return ensureFreshToken().then((newToken) => {
          if (newToken) {
            const userStore = useUserStore()
            const nextTokenType = userStore.getTokenType() || 'Bearer'
            const headers = (config.headers || {}) as AxiosRequestHeaders
            headers.Authorization = `${nextTokenType} ${newToken}`
            config.headers = headers
            return service.request(config)
          }
          triggerLogout(t('request.loginExpired'))
          return Promise.reject(error)
        })
      }
      switch (status) {
        case 400:
          message = t('request.badRequest')
          break
        case 401:
          message = t('request.unauthorized')
          const userStore = useUserStore()
          userStore.logout()
          router.push('/')
          break
        case 403:
          message = t('request.forbidden')
          break
        case 404:
          message = t('request.notFound')
          break
        case 500:
          message = t('request.serverError')
          break
        case 502:
          message = t('request.badGateway')
          break
        case 503:
          message = t('request.serviceUnavailable')
          break
        case 504:
          message = t('request.gatewayTimeout')
          break
        default:
          message = t('request.connectionError', { status })
      }
      const responseData = error.response?.data as ApiResponseLike<Record<string, unknown>> | undefined
      const normalized = responseData ? normalizeApiResponse(responseData) : undefined
      if (isRefreshInvalidCode(normalized?.code)) {
        triggerLogout(t('request.loginExpired'))
      }
    } else if (error.request) {
      message = t('request.networkException')
    } else {
      message = error.message || t('request.requestFailed')
    }

    if (error && typeof error === 'object') {
      ;(error as Error).message = message
    }
    const skipErrorMessage = Boolean((error?.config as RequestConfig | undefined)?.skipErrorMessage)
    if (!skipErrorMessage) {
      ElMessage.error(message)
    }
    return Promise.reject(error)
  }
)

// 封装请求方法
const extractResponseData = <T>(response: AxiosResponse<ApiResponse<T>>): T => {
  const body = response.data as unknown as Record<string, unknown>
  if (body && typeof body === 'object' && 'data' in body) {
    return (body.data as T)
  }
  return response.data as unknown as T
}

export const request = {
  // GET 订阅只携带游标，原有 POST 流式接口保留请求体。
  async stream<T>(url: string, data: Record<string, unknown>, onEvent: (event: T) => void, signal?: AbortSignal, method: 'POST' | 'GET' = 'POST'): Promise<void> {
    const userStore = useUserStore()
    if (isMockEnabled()) throw new Error('该流式请求尚未配置演示数据')
    const expires = userStore.getTokenExpires()
    if (expires && expires - Date.now() <= refreshThresholdMs && userStore.getRefreshToken()) await ensureFreshToken()
    const token = userStore.getToken()
    const controller = new AbortController()
    let idle: ReturnType<typeof setTimeout> | undefined
    let stalled = false
    const resetDeadline = () => {
      clearTimeout(idle)
      idle = setTimeout(() => { stalled = true; controller.abort() }, 45000)
    }
    const abort = () => controller.abort()
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
    try {
      resetDeadline()
      const response = await fetch(`${getBaseURL().replace(/\/$/, '')}/${url.replace(/^\//, '')}`, {
        method, signal: controller.signal,
        headers: { 'Content-Type': 'application/json;charset=UTF-8', Accept: 'text/event-stream',
          ...(token ? { Authorization: `${userStore.getTokenType() || 'Bearer'} ${token}` } : {}) },
        ...(method === 'POST' && { body: JSON.stringify(data) }),
      })
      if (!response.ok || !response.headers.get('Content-Type')?.includes('text/event-stream') || !response.body) {
        const payload = await response.json().catch(() => undefined) as { message?: string; code?: number } | undefined
        if (response.status === 401 || isAuthInvalidCode(payload?.code)) triggerLogout(t('request.loginExpired'))
        let message = payload?.message || '无法建立流式连接'
        if (!payload?.message && response.status === 403) message = t('request.forbidden')
        // 保留 HTTP 和业务状态，便于订阅方区分游标过期和暂时断网。
        throw Object.assign(new Error(message), { status: payload?.code || response.status })
      }
      await readEventStream<T>(response.body, event => { resetDeadline(); onEvent(event) })
    } catch (error) {
      if (stalled) throw new Error('超过45秒未收到执行进度，连接已中断，请查看本轮状态后重试')
      throw error
    } finally {
      clearTimeout(idle)
      signal?.removeEventListener('abort', abort)
    }
  },
  async download(url: string): Promise<Blob> {
    const response = await service.get<Blob>(url, { responseType: 'blob', timeout: 120000 })
    return response.data
  },
  async get<T = Record<string, unknown>>(
    url: string,
    params?: Record<string, unknown>,
    config?: RequestConfig
  ): Promise<T> {
    const response = await service.get<ApiResponse<T>>(url, { params, ...config })
    return extractResponseData(response)
  },

  async post<T = Record<string, unknown>>(
    url: string,
    data?: Record<string, unknown> | unknown[] | FormData,
    config?: RequestConfig
  ): Promise<T> {
    const response = await service.post<ApiResponse<T>>(url, data, config)
    return extractResponseData(response)
  },

  async put<T = Record<string, unknown>>(
    url: string,
    data?: Record<string, unknown> | unknown[] | unknown,
    config?: RequestConfig
  ): Promise<T> {
    const response = await service.put<ApiResponse<T>>(url, data, config)
    return extractResponseData(response)
  },

  async delete<T = Record<string, unknown>>(
    url: string,
    params?: Record<string, unknown>,
    config?: RequestConfig
  ): Promise<T> {
    const response = await service.delete<ApiResponse<T>>(url, { params, ...config })
    return extractResponseData(response)
  },

  async patch<T = Record<string, unknown>>(
    url: string,
    data?: Record<string, unknown> | unknown[] | unknown,
    config?: RequestConfig
  ): Promise<T> {
    const response = await service.patch<ApiResponse<T>>(url, data, config)
    return extractResponseData(response)
  }
}

export default service
