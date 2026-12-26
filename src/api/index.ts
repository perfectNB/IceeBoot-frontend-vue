/**
 * API接口统一管理
 * 所有接口都通过此文件导出，便于统一管理和维护
 */

// 认证相关接口
export {
  login,
  logout,
  getCurrentUser,
  getUserInfo,
  refreshToken,
  getWechatQrCode,
  getWechatAuthUrl,
  exchangeWechatTicket,
  checkWechatLogin
} from './auth'

// 菜单相关接口
export {
  getUserMenus,
  getAllMenus,
  createMenu,
  updateMenu,
  deleteMenu
} from './menu'

// 权限相关接口
export {
  getPermissionPage,
  getPermissions,
  getAllPermissions,
  createPermission,
  updatePermission,
  deletePermission,
  getPermissionById
} from './permission'

// 角色相关接口
export {
  getRolePage,
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  getRoleById
} from './role'

// 用户管理相关接口
export {
  // 用户管理相关
  getUserPage,
  getUserList,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  deleteUsers,
  resetUserPassword,
  updateUserStatus,
  type CreateUserData
} from './user'

// 工作台相关接口
export {
  getDashboardStats,
  getVisitTrend,
  getUserDistribution
} from './dashboard'

// 其他业务接口
// export * from './business'

// OSS相关接口
export {
  getOssProviders,
  getOSSProviders,
  createOssKey,
  addOSSKey,
  updateOssKey,
  updateOSSKey,
  deleteOssKey,
  deleteOSSKey,
  updateOssKeyStatus,
  updateOSSKeyStatus
} from './oss'

// SMS相关接口
export {
  getSmsProviders,
  getSMSProviders,
  createSmsKey,
  addSMSKey,
  updateSmsKey,
  updateSMSKey,
  deleteSmsKey,
  deleteSMSKey,
  updateSmsKeyStatus,
  updateSMSKeyStatus,
  sendSms,
  getSmsStatus,
  getSmsBalance,
  querySmsStatus,
  querySmsBalance
} from './sms'

// Email相关接口
export {
  getEmailProviders,
  createEmailKey,
  addEmailKey,
  updateEmailKey,
  deleteEmailKey,
  updateEmailKeyStatus,
  sendEmail,
  getEmailStatus,
  queryEmailStatus
} from './email'

// 工作流相关接口
export {
  getWorkflowDefinitions,
  deployWorkflowDefinition,
  getWorkflowDefinitionXml,
  getWorkflowDefinitionDiagram,
  getWorkflowDefinitionNodes,
  startWorkflowProcess,
  getWorkflowProcess,
  deleteWorkflowProcess,
  getWorkflowProcessNodes,
  checkWorkflowProcessEnded,
  endWorkflowProcess,
  getUserTasks,
  getCandidateTasks,
  completeTask,
  getMyWorkflowTasks,
  myWorkflowTasks,
  claimWorkflowTask,
  getWorkflowInstanceDiagram,
  workflowInstanceDiagram
} from './workflow'

// 消息相关接口
export {
  getMessagePage,
  getMessages,
  markMessageAsRead,
  batchMarkAsRead,
  deleteMessage,
  batchDeleteMessages,
  getUnreadCount,
  markAllAsRead
} from './message'

/**
 * API接口类型定义
 */
export type {
  LoginForm,
  LoginResponse,
  User,
  MenuItem,
  Permission,
  Role,
  ApiResponse,
  PageParams,
  PageResult
} from '@/types'

// 第三方服务类型定义
export type {
  OssKey,
  OSSKey,
  OssProvider,
  OSSProvider
} from './oss'

export type {
  SmsKey,
  SMSKey,
  SmsProvider,
  SMSProvider,
  SmsSendDTO,
  SmsStatusQuery,
  SmsBalanceQuery,
  SmsResponse
} from './sms'

export type {
  EmailKey,
  EmailProvider,
  EmailSendDTO,
  EmailStatusQuery,
  EmailResponse,
  EmailSendResult,
  EmailAttachment
} from './email'

export type {
  WorkflowDefinition,
  WorkflowNode,
  ProcessInstance,
  ProcessStartDTO,
  ProcessInstanceDeleteDTO,
  TaskItem,
  TaskCompleteDTO
} from './workflow'

export type {
  MessageItem,
  MessageType,
  MessageQueryParams
} from './message'

// 支付相关接口
export {
  getPaymentConfigPage,
  getPaymentConfigs,
  createPaymentConfig,
  updatePaymentConfig,
  deletePaymentConfig,
  deletePaymentConfigs,
  updatePaymentConfigStatus,
  getPayRecordPage,
  getPayRecords,
  getPayRecordDetail,
  createPayQrCode,
  retryPaymentBusiness,
  type PaymentConfigVO,
  type PaymentConfigQueryParams,
  type PayRecordVO,
  type PayRecordQueryParams
} from './pay'

export { agentConsole } from './agentConsole'
