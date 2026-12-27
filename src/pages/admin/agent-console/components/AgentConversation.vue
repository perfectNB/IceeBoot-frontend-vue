<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ChatLineSquare, CircleCheck, Clock, Cpu, Plus, Promotion, Search, User, VideoPause, Close, Document, Operation, Refresh, Paperclip, CopyDocument, ArrowDown, Fold, Notebook } from '@element-plus/icons-vue'
import { renderMarkdown } from '../message-format'
import { agentConsole, type AgentView, type AgentJob, type AgentSession, type AgentMessage, type AgentProgress, type AgentFile } from '@/api/agentConsole'
import { hasPermission } from '@/utils/permission'
import { useUserStore } from '@/stores/user'
import AgentInteractions from './AgentInteractions.vue'
import AgentRecall from './AgentRecall.vue'
import AgentRunSummary from './AgentRunSummary.vue'
import AgentPlanProgress from './AgentPlanProgress.vue'
import KnowledgeSources from './KnowledgeSources.vue'
import { eventFailed } from '../run-metrics'
import MemoryProfile from './MemoryProfile.vue'
import MemorySharing from './MemorySharing.vue'
import AgentInlineActivity from './AgentInlineActivity.vue'
import AgentTurnFailure from './AgentTurnFailure.vue'
import AgentTraceTimeline from './AgentTraceTimeline.vue'
const props = defineProps<{ agent: AgentView }>()
const sessions = ref<AgentSession[]>([])
const userStore = useUserStore()

// 标签页内按登录账号、智能体与会话划分回执，禁止缓存消息和访问凭据。
function receiptKey(sessionId: string) {
  const owner = userStore.user?.id
  if (owner == null) return ''
  return ['iceeboot', 'agent-job', owner, props.agent.draft.id, sessionId].join(':')
}

// 浏览器关闭存储权限时仍允许通过后端历史恢复。
function savedRun(sessionId: string) {
  const key = receiptKey(sessionId)
  if (!key) return ''
  try { return sessionStorage.getItem(key) || '' }
  catch { return '' }
}

// 使用提交时捕获的账号标识，旧任务的结束通知不能覆盖新任务。
function storeReceipt(key: string, runId: string, finished = false) {
  if (!key || !runId) return
  try {
    if (!finished) sessionStorage.setItem(key, runId)
    else if (sessionStorage.getItem(key) === runId) sessionStorage.removeItem(key)
  } catch { /* 不影响当前在线会话 */ }
}

// 队列位置由执行节点计算，尚未返回位置时只展示排队状态。
function queueTitle(job: AgentJob) {
  if (job.queuePosition && job.queuePosition > 0) return '排队中，当前第 ' + job.queuePosition + ' 位'
  return '任务已排队，等待执行'
}

// 消息持久化之前可在当前账号下按回执定位后台任务。
async function findPending(sessionId: string, rows: AgentMessage[]): Promise<AgentMessage | AgentJob | undefined> {
  const lastReply = [...rows].reverse().find(row => row.role === 'assistant')
  if (lastReply && inProgress(lastReply)) return lastReply
  const runId = savedRun(sessionId)
  if (!runId || !hasPermission('ai:run:status:api')) return
  const key = receiptKey(sessionId)
  if (rows.some(row => row.role === 'assistant' && row.runId === runId)) {
    storeReceipt(key, runId, true)
    return
  }
  let job: AgentJob
  try {
    job = await agentConsole.jobStatus(props.agent.draft.code, runId)
  } catch (error) {
    // 仅在服务端确认回执已失效时清除，临时断网仍保留恢复入口。
    const failure = error as { status?: number, response?: { status?: number } }
    const status = failure?.status ?? failure?.response?.status
    if (status !== 404 && status !== 410) throw error
    storeReceipt(key, runId, true)
    return
  }
  if (job.sessionId !== sessionId || job.runId !== runId) {
    storeReceipt(key, runId, true)
    return
  }
  if (!inProgress(job)) return job
  const pendingReply: AgentMessage = { id: optimisticId--, runId, role: 'assistant', status: job.status,
    content: '', createTime: new Date().toISOString() }
  return pendingReply
}

// 调用方确认会话仍然有效后再消费回执。排队阶段结束时，服务端可能没有生成对话消息。
function applyPending(result?: AgentMessage | AgentJob) {
  if (!result || 'id' in result) return result
  storeReceipt(receiptKey(result.sessionId), result.runId, true)
  if (result.status === 'SUCCEEDED') {
    messages.value.push({ id: optimisticId--, runId: result.runId, role: 'assistant', status: result.status,
      content: result.output || '', createTime: new Date().toISOString() })
    clearError()
  } else {
    reportError(result.runId, result.error || statusLabels[result.status] || '本轮未完成')
  }
}

const current = ref<AgentSession>()
const messages = ref<AgentMessage[]>([])
const input = ref('')
const pendingAttachments = ref<(AgentFile & { reused?: boolean; previewUrl?: string })[]>([])
// 只保留本地待发送图片的临时预览，移除附件、切换会话或关闭面板时释放。
watch(() => pendingAttachments.value.map(file => file.previewUrl), (activeUrls, previousUrls) => {
  for (const url of previousUrls) {
    if (url && !activeUrls.includes(url)) URL.revokeObjectURL(url)
  }
})
const runFiles = ref<Record<string, AgentFile[]>>({})
const fileLoading = ref<Record<string, boolean>>({})
const fileErrors = ref<Record<string, string>>({})
const uploading = ref(false), uploadPercent = ref(0), recoveringRunId = ref('')
const recovering = computed(() => Boolean(recoveringRunId.value))
const filePicker = ref<HTMLInputElement>()
const attachmentHint = '可粘贴截图。每轮最多 5 个文件，共 20 MiB。无需沙箱可直接阅读 UTF-8 文本（TXT、MD、Markdown，每份 64 KiB 内）和普通 PDF、DOCX 正文（每份 2 MiB 内，PDF 最多 30 页，正文最多 64 KiB）。视觉模型可读 JPG、JPEG、PNG（每份 5 MiB、1600 万像素以内）。其他文件需使用沙箱。以本会话的发布版本为准。'
function fileSize(bytes: number) { return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KiB` : `${(bytes / 1024 / 1024).toFixed(1)} MiB` }
async function loadFiles(runId: string, event?: Event, refresh = false) {
  if (event && !(event.target as HTMLDetailsElement).open) return
  if (!current.value || !hasPermission('ai:file:list:api') || fileLoading.value[runId] || (!refresh && runFiles.value[runId])) return
  const token = generation, session = current.value.sessionId
  fileLoading.value[runId] = true; fileErrors.value[runId] = ''
  try { const rows = await agentConsole.getFiles(agentId(), session, runId); if (alive && token === generation) runFiles.value[runId] = rows }
  catch { if (alive && token === generation) fileErrors.value[runId] = '文件加载失败，请重试。' }
  finally { if (alive && token === generation) fileLoading.value[runId] = false }
}
async function download(file: AgentFile) {
  if (!current.value) return
  const bytes = await agentConsole.downloadFile(agentId(), current.value.sessionId, file.id)
  if (!alive) return
  const url = URL.createObjectURL(bytes)
  const link = document.createElement('a'); link.href = url; link.download = file.name
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function reuseFile(file: AgentFile) {
  if (pendingAttachments.value.some(row => row.id === file.id)) return
  if (pendingAttachments.value.length >= 5 || pendingAttachments.value.reduce((sum, row) => sum + row.sizeBytes, file.sizeBytes) > 20 * 1024 * 1024) { ElMessage.warning('本轮最多 5 个附件，总量不超过 20MiB'); return }
  pendingAttachments.value.push({ ...file, reused: true })
}
async function removeAttachment(file: AgentFile & { reused?: boolean }) {
  if (uploading.value || sending.value || !current.value) return
  if (!file.reused) await agentConsole.deleteFile(agentId(), current.value.sessionId, file.id)
  pendingAttachments.value = pendingAttachments.value.filter(row => row.id !== file.id)
}
// 只拦截主动粘贴的图片，普通文字仍由输入框接收。
async function pasteImage(event: ClipboardEvent) {
  if (!hasPermission('ai:file:upload:api') || !event.clipboardData || event.clipboardData.getData('text/plain')) return
  const images = [...event.clipboardData.files].filter(file => ['image/jpeg', 'image/png'].includes(file.type))
  if (!images.length) return
  event.preventDefault()
  await addAttachments(images)
}

// 清空文件选择器，移除之后仍可重复选取同一张图片。
async function upload(event: Event) {
  const picker = event.target as HTMLInputElement
  const files = [...(picker.files || [])]
  picker.value = ''
  await addAttachments(files)
}

// 仅校验通用限制，图片输入与沙箱权限由后端依据会话的发布版本确认。
async function addAttachments(files: File[]) {
  if (!files.length || uploading.value || sending.value || loading.value || pending.value || failed.value || recovering.value) return
  if (!hasPermission('ai:file:upload:api')) return
  if (!current.value && !hasPermission('ai:session:create:api')) {
    ElMessage.warning('请先选择已有会话，当前账号无法创建会话。')
    return
  }
  const total = files.reduce((sum, file) => sum + file.size, 0) + pendingAttachments.value.reduce((sum, file) => sum + file.sizeBytes, 0)
  if (files.some(file => !file.size || file.size > 20 * 1024 * 1024) || total > 20 * 1024 * 1024 || files.length + pendingAttachments.value.length > 5) { ElMessage.warning('本轮最多 5 个附件，总量不超过 20MiB'); return }
  uploading.value = true
  try {
    if (!current.value) {
      const session = await agentConsole.createSession(agentId())
      if (!alive) return
      current.value = session; sessions.value.unshift(session)
    }
    const session = current.value.sessionId
    for (const file of files) {
      uploadPercent.value = 0
      const saved = await agentConsole.uploadFile(agentId(), session, file, percent => { if (alive) uploadPercent.value = percent })
      if (!alive) return
      if (['image/jpeg', 'image/png'].includes(file.type) && file.size <= 5 * 1024 * 1024) {
        pendingAttachments.value.push({ ...saved, previewUrl: URL.createObjectURL(file) })
      } else pendingAttachments.value.push(saved)
    }
  } finally { if (alive) uploading.value = false }
}
async function recover(message: AgentMessage) {
  if (!current.value || sending.value || pending.value || uploading.value || recovering.value) return
  try { await ElMessageBox.confirm('创建独立会话，沿用原发布版本，带入此前上下文和本轮附件。确认内容后再发送，可能重新执行工具操作。', message.status === 'SUCCEEDED' ? '准备重新生成' : '准备重新执行', { confirmButtonText: '创建独立会话', type: 'warning' }) }
  catch { return }
  recoveringRunId.value = message.runId
  try {
    const recovery = await agentConsole.recover(agentId(), current.value.sessionId, message.runId)
    if (!alive) return
    sessions.value.unshift(recovery.session)
    await select(recovery.session)
    if (!alive) return
    input.value = recovery.input; pendingAttachments.value = recovery.attachments
  } finally { if (alive) recoveringRunId.value = '' }
}
const traces = ref<Record<string, AgentProgress[]>>({})
const traceErrors = ref<Record<string, string>>({})
const traceLoading = ref<Record<string, boolean>>({})
const liveRunId = ref('')
const elapsed = ref(0)
const stopping = ref(false)
const streamError = ref('')
const errorRunId = ref('')
const turnErrors = ref<Record<string, string>>({})
function clearError() {
  streamError.value = ''
  errorRunId.value = ''
}
function reportError(runId: string, reason: string) {
  streamError.value = reason
  errorRunId.value = runId
  if (runId) turnErrors.value[runId] = reason
}
function isUnfinishedReply(message: AgentMessage) {
  return message.role === 'assistant' && ['FAILED', 'TIMED_OUT', 'CANCELLED', 'INTERRUPTED'].includes(message.status)
}
// 排队或提交失败时可能还没有助手消息，保留输入区提示。
const composerError = computed(() => {
  if (!streamError.value) return ''
  if (errorRunId.value && messages.value.some(row => row.runId === errorRunId.value && isUnfinishedReply(row))) return ''
  return streamError.value
})
function failureReason(message: AgentMessage) {
  const event = traces.value[message.runId]?.find(row => row.type === 'ERROR' && !row.parentRunId && row.runId === message.runId)
  const reason = (event?.text || turnErrors.value[message.runId] || '').trim()
  // 历史版本对所有未分类异常都提示检查配置，不能据此判断故障来源。
  if (reason === statusLabels[message.status] || reason === '执行已取消' || reason === '执行失败，请检查模型、工具和沙箱配置') return ''
  return reason
}
let streamController: AbortController | undefined
let elapsedTimer: ReturnType<typeof setInterval> | undefined
let flushTimer: ReturnType<typeof setTimeout> | undefined
let flushStreaming = () => {}
let optimisticId = -1
const phase = ref('正在建立连接')
function showTrace(message: AgentMessage) {
  return Boolean(message.runId && (traces.value[message.runId]?.length || hasPermission('ai:session:events:api')))
}
async function loadTrace(message: AgentMessage, event?: Event, refresh = false) {
  if (event && !(event.target as HTMLDetailsElement).open) return
  if (!hasPermission('ai:session:events:api')) return
  if (!message.runId || traceLoading.value[message.runId] || (!refresh && traces.value[message.runId]?.length)) return
  const token = generation
  traceLoading.value[message.runId] = true
  traceErrors.value[message.runId] = ''
  try {
    const rows = await agentConsole.getProgress(agentId(), current.value!.sessionId, message.runId)
    if (alive && token === generation) traces.value[message.runId] = rows
  } catch { if (alive && token === generation) traceErrors.value[message.runId] = '过程加载失败，请重试' }
  finally { if (alive) traceLoading.value[message.runId] = false }
}
// 只有点击停止才会取消后台任务，关闭页面仅释放订阅。
async function stop() {
  if ((!sending.value && !pending.value) || stopping.value) return
  stopping.value = true
  try {
    let runId = liveRunId.value
    if (!sending.value) runId = messages.value.find(inProgress)?.runId || ''
    if (!runId) return
    if (typeof agentConsole.stopJob === 'function') await agentConsole.stopJob(props.agent.draft.code, runId)
    else await agentConsole.cancelRun(runId)
    phase.value = '正在停止执行'
  } catch { ElMessage.error('停止失败，请重试') }
  finally { if (alive) stopping.value = false }
}
const memoryVisible = ref(false)
const memoryTab = ref('profile')
const canReadMyMemory = computed(() => hasPermission('ai:memory:read:api'))
const canReadMyGrants = computed(() => hasPermission('ai:memory:grant-read:api'))
function openMyMemory() {
  memoryTab.value = canReadMyMemory.value ? 'profile' : 'sharing'
  memoryVisible.value = true
}
const historyVisible = ref(false)
const historyLoading = ref(false), historyError = ref('')
type TracePlacement = 'inline' | 'side'
const preferenceKey = `iceeboot.trace-placement.${userStore.user?.id ?? 'guest'}`
function savedPlacement(): TracePlacement {
  try { return localStorage.getItem(preferenceKey) === 'inline' ? 'inline' : 'side' }
  catch { return 'side' }
}
const placement = ref<TracePlacement>(savedPlacement())
const inlineRunId = ref('')
const inspectorOpen = ref(false)
const inspectorTab = ref<'activity' | 'files'>('activity')
const focusedRunId = ref('')
const activityTabButton = ref<HTMLButtonElement>(), filesTabButton = ref<HTMLButtonElement>()
function focusInspectorTab(tab: 'activity' | 'files') {
  if (tab === 'activity' && !sideActivity.value || tab === 'files' && !hasPermission('ai:file:list:api')) return
  void openInspector(tab)
  void nextTick(() => (tab === 'activity' ? activityTabButton.value : filesTabButton.value)?.focus())
}
const assistantMessages = computed(() => messages.value.filter(message => message.role === 'assistant' && message.runId))
const inspectedRun = computed(() => assistantMessages.value.find(message => message.runId === focusedRunId.value)
  || assistantMessages.value.find(message => message.runId === liveRunId.value)
  || assistantMessages.value[assistantMessages.value.length - 1])
function visibleEvents(runId: string) {
  return (traces.value[runId] || []).filter(event => event.type !== 'HEARTBEAT')
}
const inspectedEvents = computed(() => visibleEvents(inspectedRun.value?.runId || ''))
const inspectedFiles = computed(() => runFiles.value[inspectedRun.value?.runId || ''] || [])
const canViewActivity = computed(() => hasPermission('ai:session:events:api') || Object.values(traces.value).some(events => events.length > 0))
const sideActivity = computed(() => placement.value === 'side' && canViewActivity.value)
const inspectorActionKey = computed(() => sideActivity.value ? 'workbench.conversation.activityAndFiles' : 'workbench.files')
const canInspect = computed(() => sideActivity.value || hasPermission('ai:file:list:api'))
function runLabel(message: AgentMessage) {
  return `第 ${assistantMessages.value.findIndex(row => row.runId === message.runId) + 1} 轮 · ${messageTime(message.createTime)}`
}
async function openInspector(tab: 'activity' | 'files', message?: AgentMessage, refresh = false) {
  if (tab === 'files' && !hasPermission('ai:file:list:api')) return
  if (tab === 'activity' && !sideActivity.value) return
  inspectorTab.value = tab
  inspectorOpen.value = true
  const target = message || inspectedRun.value
  if (!target || !current.value) return
  focusedRunId.value = target.runId
  if (tab === 'files') await loadFiles(target.runId, undefined, refresh)
  else await loadTrace(target, undefined, refresh)
}
function toggleInspector() {
  if (inspectorOpen.value) inspectorOpen.value = false
  else void openInspector(sideActivity.value ? inspectorTab.value : 'files')
}
function isTraceOpen(message: AgentMessage) {
  return placement.value === 'inline' ? inlineRunId.value === message.runId
    : inspectorOpen.value && inspectorTab.value === 'activity' && inspectedRun.value?.runId === message.runId
}
function openTrace(message: AgentMessage) {
  if (placement.value === 'side') return openInspector('activity', message)
  inlineRunId.value = message.runId
  return loadTrace(message)
}
function toggleTrace(message: AgentMessage) {
  if (!isTraceOpen(message)) void openTrace(message)
  else if (placement.value === 'inline') inlineRunId.value = ''
  else inspectorOpen.value = false
}
function setPlacement(value: TracePlacement) {
  if (value === placement.value) return
  const target = assistantMessages.value.find(row => row.runId === inlineRunId.value) || inspectedRun.value
  placement.value = value
  try { localStorage.setItem(preferenceKey, value) } catch { /* Keep this choice for the current workspace. */ }
  if (value === 'inline') {
    if (inspectorTab.value === 'activity') inspectorOpen.value = false
    inspectorTab.value = 'files'
  } else {
    inlineRunId.value = ''
    void openInspector('activity', target)
    return
  }
  if (target) {
    focusedRunId.value = target.runId
    void loadTrace(target)
  }
}
// 挂起状态允许回到其他会话，切换仅断开当前订阅。
async function chooseSession(session: AgentSession) {
  if (cannotSwitch.value || uploading.value || creating.value || recovering.value) return
  if (current.value?.sessionId !== session.sessionId) await select(session)
  if (alive) historyVisible.value = false
}
function historyRowClass({ row }: { row: AgentSession }) {
  return current.value?.sessionId === row.sessionId ? 'is-current-session' : ''
}
const sessionQuery = ref('')
const visibleSessions = computed(() => {
  const query = sessionQuery.value.trim().toLowerCase()
  return sessions.value.filter(session => session.title.toLowerCase().includes(query))
})
function receiptLabels(message: AgentMessage, request = '') {
  const receipts = new Set(message.memoryReceipts || [])
  if (receipts.has('RECALLED')) receipts.delete('RECALL_EMPTY')
  const status = message.extractionStatus
  if (status) {
    receipts.delete('QUEUED')
    if (['PENDING', 'RUNNING', 'RETRY'].includes(status)) receipts.add('QUEUED')
    else if (status === 'SUCCEEDED') {
      if (message.extractionApplied) receipts.add('SAVED')
      if (message.extractionPending) receipts.add('PENDING_REVIEW')
      if (!message.extractionApplied && !message.extractionPending) receipts.add('NO_ACTIVE_CHANGE')
    } else if (status === 'FAILED') receipts.add('EXTRACTION_FAILED')
    else if (status === 'CANCELLED') receipts.add('CANCELLED')
  }
  const onlyReads = [...receipts].every(code => code === 'RECALLED' || code === 'RECALL_EMPTY')
  if (message.role === 'assistant' && message.status === 'SUCCEEDED' && onlyReads &&
      (/请记住|帮我记住|记住我的|please remember/i.test(request) || /我记住了|我已经记住|已保存到长期记忆|I've (?:saved|remembered)/i.test(message.content))) {
    receipts.add('NO_WRITE_RECEIPT')
  }
  return [...receipts]
}
const displayMessages = computed(() => messages.value.map((message, index, rows) => ({
  ...message,
  unfinished: isUnfinishedReply(message),
  receipts: receiptLabels(message, rows[index - 1]?.role === 'user' && rows[index - 1].runId === message.runId
    ? rows[index - 1].content : ''),
  html: message.role === 'assistant' && message.content ? renderMarkdown(message.content) : '',
})))
function messageTime(value: string) {
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}
function sessionDate(value: string) {
  const date = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return value
  const today = new Date()
  const day = date.toDateString() === today.toDateString() ? '今天' : date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
  return `${day} ${messageTime(value)}`
}
const loading = ref(false), sending = ref(false), failed = ref(false), creating = ref(false)
const moreSessions = ref(false), moreMessages = ref(false)
const thread = ref<HTMLElement>()
const following = ref(true), unseenChanges = ref(false), olderLoading = ref(false)
function onThreadScroll() {
  if (!thread.value) return
  following.value = thread.value.scrollHeight - thread.value.scrollTop - thread.value.clientHeight < 80
  if (following.value) unseenChanges.value = false
}
async function copyReply(message: AgentMessage) {
  try { await navigator.clipboard.writeText(message.content); ElMessage.success('已复制回答') }
  catch { ElMessage.error('复制失败，请手动选择内容复制') }
}
function mergeStored(rows: AgentMessage[]) {
  const saved = new Map(messages.value.filter(row => row.id > 0).map(row => [row.id, row]))
  rows.forEach(row => saved.set(row.id, row))
  messages.value = [...saved.values()].sort((a, b) => a.id - b.id)
}
const statusLabels: Record<string, string> = { WAITING_HUMAN: '等待答复', QUEUED: '排队中', RUNNING: '处理中', FAILED: '执行失败', CANCELLED: '已取消', TIMED_OUT: '执行超时', INTERRUPTED: '执行已中断' }
// 等待答复时仍保留原会话和任务回执，禁止重复发送。
function inProgress(row: { status: string }) {
  return row.status === 'QUEUED' || row.status === 'RUNNING' || row.status === 'WAITING_HUMAN'
}
// 内嵌进度将排队和等待答复保留为进行中，避免显示为已停止。
function activityPhase(message: AgentMessage) {
  if (message.status === 'WAITING_HUMAN') return statusLabels[message.status]
  if (sending.value && liveRunId.value === message.runId) return phase.value
  if (message.status === 'QUEUED') return statusLabels[message.status]
}
const pending = computed(() => messages.value.some(inProgress))
// 断线轮询也可从会话消息恢复根任务编号。
const interactionRun = computed(() => assistantMessages.value.find(inProgress)?.runId || '')
const interactionSignal = ref(0)
const waitingForReply = computed(() => assistantMessages.value.some(row => row.status === 'WAITING_HUMAN'))
const cannotSwitch = computed(() => stopping.value || (sending.value && !waitingForReply.value))
let poll: ReturnType<typeof setTimeout> | undefined
let generation = 0, alive = true
// 流订阅暂不可用时同步消息状态，未落库的排队回执继续保留。
function scheduleRefresh() {
  clearTimeout(poll)
  const extracting = messages.value.slice(-100).some(m => ['PENDING', 'RUNNING', 'RETRY'].includes(m.extractionStatus || ''))
  if (!alive || (!pending.value && !extracting) || !current.value || sending.value) return
  const token = generation
  const refreshTrace = pending.value
  poll = setTimeout(async () => {
    try {
      const sessionId = current.value!.sessionId
      const rows = await agentConsole.getMessages(agentId(), sessionId)
      if (!alive || token !== generation || sending.value) return
      const result = refreshTrace ? await findPending(sessionId, rows) : undefined
      if (alive && token === generation && !sending.value) {
        mergeStored(rows)
        if (!refreshTrace) { scheduleRefresh(); return }
        const reply = applyPending(result)
        if (reply && reply.id < 0) messages.value.push(reply)
        if (!result) clearError()
        if (inspectorOpen.value && inspectedRun.value) await openInspector(inspectorTab.value, inspectedRun.value, true)
        if (placement.value === 'inline') {
          const expanded = assistantMessages.value.find(row => row.runId === inlineRunId.value)
          if (expanded) await loadTrace(expanded, undefined, true)
        }
        await bottom()
      }
    } catch { if (alive && token === generation && pending.value) failed.value = true }
    if (alive && token === generation) scheduleRefresh()
  }, pending.value ? 2000 : 8000)
}
onBeforeUnmount(() => {
  alive = false; generation++; clearTimeout(poll); clearTimeout(flushTimer); clearInterval(elapsedTimer)
  streamController?.abort()
  for (const file of pendingAttachments.value) {
    if (file.previewUrl) URL.revokeObjectURL(file.previewUrl)
  }
})
const agentId = () => props.agent.draft.id!
async function bottom(force = false) {
  if (force) following.value = true
  await nextTick()
  if (following.value) { thread.value?.scrollTo({ top: thread.value.scrollHeight }); unseenChanges.value = false }
  else unseenChanges.value = true
}
// 重新进入会话时按原编号续接，切换只释放挂起会话的订阅和定时器。
async function select(session: AgentSession) {
  if (cannotSwitch.value || uploading.value) return
  const token = ++generation
  clearTimeout(poll)
  if (sending.value) {
    clearTimeout(flushTimer)
    flushTimer = undefined
    clearInterval(elapsedTimer)
    streamController?.abort()
    sending.value = false
  }
  current.value = session
  following.value = true; unseenChanges.value = false; olderLoading.value = false
  messages.value = []
  traces.value = {}
  turnErrors.value = {}
  inlineRunId.value = ''
  traceLoading.value = {}
  focusedRunId.value = ''
  liveRunId.value = ''
  runFiles.value = {}; fileErrors.value = {}; fileLoading.value = {}
  pendingAttachments.value = []
  traceErrors.value = {}
  clearError()
  input.value = ''
  loading.value = true
  failed.value = false
  try {
    const rows = await agentConsole.getMessages(agentId(), session.sessionId)
    if (!alive || token !== generation) return
    const result = await findPending(session.sessionId, rows)
    if (!alive || token !== generation) return
    messages.value = rows
    const waiting = applyPending(result)
    if (waiting && waiting.id < 0) messages.value.push(waiting)
    const lastReply = [...rows].reverse().find(row => row.role === 'assistant')
    if (lastReply) {
      if (!inProgress(lastReply)) void loadTrace(lastReply)
      if (inspectorOpen.value && inspectorTab.value === 'files') void loadFiles(lastReply.runId)
    }
    if (hasPermission('ai:file:list:api')) {
      try { const files = await agentConsole.getFiles(agentId(), session.sessionId, ''); if (alive && token === generation) pendingAttachments.value = files }
      catch { /* 附件列表失败不覆盖对话状态，上传时仍会校验归属。 */ }
    }
    if (!alive || token !== generation) return
    if (waiting && typeof agentConsole.resumeRun === 'function' && hasPermission('ai:run:events:api') && hasPermission('ai:run:status:api')) {
      void runConversation(waiting)
    } else {
      scheduleRefresh()
    }
    moreMessages.value = rows.length === 100
    await bottom()
  } catch { if (alive && token === generation) failed.value = true }
  finally { if (alive && token === generation) loading.value = false }
}
// 初次打开优先恢复未结束的提交，即使它尚未产生会话消息。
async function loadSessions(append = false) {
  const initial = !current.value
  historyLoading.value = true
  historyError.value = ''
  if (initial) { loading.value = true; failed.value = false }
  try {
    const rows = await agentConsole.getSessions(agentId(), append ? sessions.value.length : 0)
    if (!alive) return
    sessions.value = append ? [...sessions.value, ...rows] : rows
    moreSessions.value = rows.length === 50
    current.value = rows.find(session => session.sessionId === current.value?.sessionId) || current.value
    if (!current.value && rows[0]) {
      const active = rows.find(row => savedRun(row.sessionId))
      await select(active || rows[0])
    }
  } catch {
    if (alive) {
      historyError.value = '会话历史暂时无法加载，请刷新重试。'
      if (initial) failed.value = true
    }
  } finally {
    if (alive) { historyLoading.value = false; if (initial) loading.value = false }
  }
}
// 允许在待办处理前另开会话，原任务仍可从历史恢复。
async function create() {
  if (cannotSwitch.value || creating.value || uploading.value || recovering.value) return
  creating.value = true
  try {
    const session = await agentConsole.createSession(agentId())
    if (!alive) return
    sessions.value.unshift(session)
    sessionQuery.value = ''
    await select(session)
  } finally { if (alive) creating.value = false }
}
async function older() {
  if (!current.value || !messages.value[0] || olderLoading.value) return
  const token = generation
  olderLoading.value = true
  following.value = false
  try {
    const rows = await agentConsole.getMessages(agentId(), current.value.sessionId, messages.value[0].id)
    if (!alive || token !== generation) return
    const previousHeight = thread.value?.scrollHeight || 0
    const previousTop = thread.value?.scrollTop || 0
    const existing = new Set(messages.value.map(row => row.id))
    messages.value = [...rows.filter(row => !existing.has(row.id)), ...messages.value]
    moreMessages.value = rows.length === 100
    await nextTick()
    if (thread.value) thread.value.scrollTop = previousTop + thread.value.scrollHeight - previousHeight
  } catch { if (alive && token === generation) ElMessage.error('更早的消息加载失败，请重试') }
  finally { if (alive && token === generation) olderLoading.value = false }
}
// 键盘发送和按钮使用同一组权限。
function canSubmit() {
  return ['ai:run:submit:api', 'ai:run:events:api', 'ai:run:status:api'].every(code => hasPermission(code))
}

// 续接保留原会话、技能和已完成步骤。未发送的新草稿由用户决定如何处理。
async function continuePlan(message: AgentMessage) {
  if (sending.value || pending.value || uploading.value || !current.value || !canSubmit()) return
  if ((input.value && input.value !== messages.value.find(row => row.runId === message.runId && row.role === 'user')?.content)
      || pendingAttachments.value.length) {
    ElMessage.warning('请先处理输入框中的新草稿或附件')
    return
  }
  const sessionId = current.value.sessionId
  try {
    await ElMessageBox.confirm('将沿用原计划和技能，按新任务计费。再次使用之前的业务工具需要确认。', '继续未完成的步骤')
  } catch { return }
  if (current.value?.sessionId !== sessionId || sending.value || pending.value) return
  await runConversation(undefined, message.runId)
}

// 新消息单独提交一次。
async function send() {
  if (!canSubmit()) return
  if (sending.value || loading.value || uploading.value || recovering.value || pending.value || failed.value || !input.value.trim()) return
  await runConversation()
}

// 恢复挂起任务时重放原始事件，切换后忽略旧订阅的所有回调。
async function runConversation(resume?: AgentMessage, continuePlanRunId?: string) {
  sending.value = true
  clearError()
  liveRunId.value = ''
  focusedRunId.value = ''
  elapsed.value = 0
  phase.value = '正在建立连接'
  const token = generation
  let text = input.value
  if (continuePlanRunId) text = '继续上一次计划中未完成的步骤。'
  if (resume) {
    liveRunId.value = resume.runId
    traces.value[resume.runId] = []
    text = messages.value.find(row => row.runId === resume.runId && row.role === 'user')?.content || ''
    phase.value = '正在恢复执行进度'
    if (resume.status === 'QUEUED') phase.value = '任务已排队，等待执行'
    if (resume.status === 'WAITING_HUMAN') phase.value = '等待答复'
  }
  const attached = [...pendingAttachments.value]
  const now = new Date().toISOString()
  const user: AgentMessage = { id: optimisticId--, runId: '', role: 'user', content: text, status: 'SUCCEEDED', createTime: now }
  const reply: AgentMessage = resume || { id: optimisticId--, runId: '', role: 'assistant', content: '', status: 'RUNNING', createTime: now }
  if (!resume) messages.value.push(user, reply)
  await bottom(true)
  if (!alive || token !== generation) return
  elapsedTimer = setInterval(() => { if (!waitingForReply.value) elapsed.value++ }, 1000)
  streamController = new AbortController()
  let buffer = ''
  const analysisBuffer = new Map<string, { event: AgentProgress; text: string }>()
  let terminal = false
  let receipt = ''
  let started = false
  let streamedReply = ''
  const updateReply = (update: Partial<AgentMessage>) => {
    const row = messages.value.find(row => row.id === reply.id)
    if (row) Object.assign(row, update)
  }
  flushStreaming = () => {
    clearTimeout(flushTimer); flushTimer = undefined
    if (!alive || token !== generation) return
    const row = messages.value.find(row => row.id === reply.id)
    if (row && buffer) row.content += buffer
    buffer = ''
    for (const { event, text } of analysisBuffer.values()) {
      const rows = traces.value[event.rootRunId] ||= []
      let analysis = rows.find(row => row.type === 'REASONING_DELTA' && row.runId === event.runId && row.callId === event.callId)
      if (!analysis) { analysis = { ...event, text: '' }; rows.push(analysis) }
      analysis.text += text
    }
    analysisBuffer.clear()
    void bottom()
  }
  try {
    if (!current.value) {
      const session = await agentConsole.createSession(agentId(), text.slice(0, 120))
      if (!alive) return
      current.value = session
      sessions.value.unshift(session)
    }
    const sessionId = current.value.sessionId
    receipt = receiptKey(sessionId)
    // 挂起与答复后仍使用原任务，恢复排队不视作另一次提交。
    const syncStatus = (job: AgentJob) => {
      if (!alive || token !== generation || terminal || job.sessionId !== sessionId || job.runId !== liveRunId.value) return
      if (job.status === 'WAITING_HUMAN') {
        if (!waitingForReply.value) interactionSignal.value++
        phase.value = '等待答复'
        updateReply({ status: 'WAITING_HUMAN' })
        started = false
        return
      }
      if (job.status === 'QUEUED') {
        if (started) return
        phase.value = queueTitle(job)
        updateReply({ status: 'QUEUED' })
        return
      }
      if (job.status === 'RUNNING') {
        if (!started) phase.value = '任务已开始，等待输出'
        updateReply({ status: 'RUNNING' })
        return
      }
      flushStreaming()
      terminal = true
      updateReply({ status: job.status, content: job.output || '' })
      if (job.status === 'SUCCEEDED') input.value = ''
      else reportError(job.runId, job.error || statusLabels[job.status] || '本轮未完成')
    }
    // 处理挂起、重新排队与续跑事件，心跳只在状态改变或排队时核对回执。
    const receive = (event: AgentProgress) => {
      if (!alive || token !== generation || terminal) return
      if (event.type === 'HEARTBEAT') {
        if (event.status === 'WAITING_HUMAN' && waitingForReply.value) return
        if (!started && liveRunId.value) void agentConsole.jobStatus(props.agent.draft.code, liveRunId.value)
          .then(job => { if (!started) syncStatus(job) }).catch(() => { /* 保留 SSE 订阅，等待下次心跳 */ })
        return
      }
      if (!started) {
        if (waitingForReply.value && event.status !== 'WAITING_HUMAN') interactionSignal.value++
        started = true
        updateReply({ status: 'RUNNING' })
      }
      if (event.rootRunId) {
        liveRunId.value = event.rootRunId
        updateReply({ runId: event.rootRunId })
        const userRow = messages.value.find(row => row.id === user.id)
        if (userRow) userRow.runId = event.rootRunId
      }
      if (event.memoryReceipt && event.runId === event.rootRunId) {
        const row = messages.value.find(m => m.id === reply.id)
        if (row) row.memoryReceipts = [...new Set([...(row.memoryReceipts || []), event.memoryReceipt])]
      }
      if (!resume && event.type === 'RUN_STARTED' && !event.parentRunId) {
        input.value = ''
        pendingAttachments.value = []
        if (attached.length) runFiles.value[event.rootRunId] = attached
        if (current.value?.title === '新对话') current.value.title = text.slice(0, 120)
      }
      if (event.type === 'REASONING_DELTA') {
        const key = `${event.runId}:${event.callId}`
        const previous = analysisBuffer.get(key)
        analysisBuffer.set(key, { event: previous?.event || event, text: (previous?.text || '') + event.text })
        phase.value = event.title
        if (flushTimer === undefined) flushTimer = setTimeout(flushStreaming, 40)
        return
      }
      if (event.type === 'REASONING_FINISHED') {
        flushStreaming()
        const rows = traces.value[event.rootRunId] ||= []
        const index = rows.findIndex(row => row.type === 'REASONING_DELTA' && row.runId === event.runId && row.callId === event.callId)
        if (index >= 0) rows.splice(index, 1)
      }
      if (event.type === 'TEXT_DELTA') {
        phase.value = event.parentRunId ? `子智能体正在回复 · ${event.agentCode}` : '正在输出回复'
        if (!event.parentRunId) {
          if (streamedReply !== event.callId) { flushStreaming(); streamedReply = event.callId; updateReply({ content: '' }) }
          buffer += event.text
          if (flushTimer === undefined) flushTimer = setTimeout(flushStreaming, 40)
        } else {
          const rows = traces.value[event.rootRunId] ||= []
          let child = rows.find(row => row.type === 'TEXT_DELTA' && row.runId === event.runId)
          if (!child) { child = { ...event, title: `子智能体正在回复 · ${event.agentCode}`, text: '' }; rows.push(child) }
          child.text = (child.text + event.text).slice(0, 2000)
          phase.value = child.title
        }
        return
      }
      if (event.type === 'MODEL_STARTED' && !event.parentRunId) {
        flushStreaming(); streamedReply = event.callId; updateReply({ content: '' })
      }
      if (event.rootRunId) {
        const rows = traces.value[event.rootRunId] ||= []
        if (!rows.some(row => row.sequence === event.sequence)) rows.push(event)
      }
      if (event.type === 'PHASE' && event.status === 'WAITING_HUMAN') {
        flushStreaming()
        updateReply({ status: 'WAITING_HUMAN' })
        interactionSignal.value++
        started = false
      }
      if (eventFailed(event) && sideActivity.value) void openTrace({ ...reply, runId: event.rootRunId })
      if (event.type === 'ARTIFACT') void loadFiles(event.rootRunId, undefined, true)
      if (!['PHASE_FINISHED', 'MODEL_FIRST_TOKEN', 'MODEL_FINISHED', 'ARTIFACT'].includes(event.type)) phase.value = event.title
      if (event.type === 'RUN_FINISHED') {
        flushStreaming(); terminal = true
        if (inlineRunId.value === event.rootRunId) inlineRunId.value = ''
        updateReply({ content: event.text, status: 'SUCCEEDED' })
        input.value = ''
      } else if (event.type === 'ERROR') {
        flushStreaming(); terminal = true
        if (inlineRunId.value === event.rootRunId) inlineRunId.value = ''
        updateReply({ status: event.status || 'FAILED' })
        reportError(event.rootRunId || liveRunId.value, event.text)
        input.value = text
      }
      void bottom()
    }
    const reconnecting = (attempt: number) => {
      if (alive && token === generation) phase.value = '连接中断，正在续接输出（' + attempt + '/4）'
    }
    if (resume) {
      await agentConsole.resumeRun(props.agent.draft.code, resume.runId, receive, streamController.signal, reconnecting, syncStatus)
    } else {
      // 普通对话由模型按需加载已挂载的技能，续接时由服务端恢复原计划。
      await agentConsole.invokeStream(props.agent.draft.code, text, current.value.sessionId, receive,
        streamController.signal, attached.map(file => file.id), id => {
          storeReceipt(receipt, id)
          if (!alive || token !== generation) return
          liveRunId.value = id
          updateReply({ runId: id })
          phase.value = '任务已提交，等待执行'
        }, reconnecting, syncStatus, undefined, continuePlanRunId)
    }
  } catch (error) {
    if (alive && token === generation) {
      flushStreaming()
      if (!liveRunId.value) input.value = text
      reportError(liveRunId.value, error instanceof Error ? error.message : '连接已中断，正在同步执行状态')
    }
  } finally {
    if (token === generation) {
      clearTimeout(flushTimer); clearInterval(elapsedTimer)
    }
    if (terminal && token === generation) storeReceipt(receipt, liveRunId.value, true)
    if (alive && token === generation && current.value) {
      try {
        const rows = await agentConsole.getMessages(agentId(), current.value.sessionId)
        if (alive && token === generation) {
          const latest = messages.value.find(row => row.id === reply.id)
          mergeStored(rows)
          if (!terminal && latest && latest.id < 0 && savedRun(current.value.sessionId) === latest.runId
              && latest.runId && !rows.some(row => row.runId === latest.runId && row.role === 'assistant')) {
            messages.value.push(latest)
          }
          moreMessages.value ||= messages.value.length <= rows.length && rows.length === 100
          if (liveRunId.value && hasPermission('ai:file:list:api')) void loadFiles(liveRunId.value, undefined, true)
          await bottom()
        }
      } catch { if (alive && token === generation) failed.value = true }
    }
    if (alive && token === generation) {
      sending.value = false; stopping.value = false
      if (!terminal && !pending.value) updateReply({ status: 'INTERRUPTED' })
      scheduleRefresh()
      if (!failed.value) await loadSessions()
    }
  }
}
onMounted(() => loadSessions())
</script>
<template>
  <div class="conversation" :class="{ 'inspector-open': inspectorOpen }">
    <section class="chat" :aria-label="$t('workbench.conversation')">
      <header class="chat-heading">
        <div class="chat-heading-title"><strong :title="current?.title">{{ current?.title || '新对话' }}</strong><span v-if="current" class="version-badge">{{ $t('agentMemory.sessionVersion', { n: current.version }) }}</span><span v-if="current && agent.activeVersion > current.version" class="autosave-note">{{ $t('agentMemory.newVersion', { n: agent.activeVersion }) }}</span><span class="autosave-note"><el-icon aria-hidden="true"><CircleCheck /></el-icon>{{ $t('workbench.conversation.autosave') }}</span></div>
        <div class="workspace-actions">
          <div v-if="canViewActivity" class="trace-placement">
            <span class="placement-caption">{{ $t('workbench.conversation.tracePlacement') }}</span>
            <el-segmented class="placement-switch" :model-value="placement" :options="['inline', 'side']"
              :aria-label="$t('workbench.conversation.tracePlacement')" @change="setPlacement">
              <template #default="{ item }">
                <span class="placement-option">
                  <el-icon aria-hidden="true"><component :is="item === 'inline' ? ChatLineSquare : Fold" /></el-icon>
                  {{ item === 'inline' ? $t('workbench.conversation.inChat') : $t('workbench.conversation.sidePanel') }}
                </span>
              </template>
            </el-segmented>
          </div>
          <div class="session-actions">
            <AgentRecall v-if="current && hasPermission('ai:session:recall:api')" :key="current.sessionId"
              :agent-id="agentId()" :session-id="current.sessionId" />
            <el-button v-if="canReadMyMemory || canReadMyGrants" text :icon="Notebook" class="secondary-action"
              :title="$t('agentMemory.myMemory')" :aria-label="$t('agentMemory.myMemory')" @click="openMyMemory">{{ $t('agentMemory.myMemory') }}</el-button>
            <el-button text :icon="Clock" class="secondary-action" :aria-label="$t('workbench.conversationHistory')"
              :title="$t('workbench.conversationHistory')" @click="historyVisible = true">{{ $t('workbench.conversationHistory') }}</el-button>
            <el-button v-if="canInspect" text :icon="Operation" class="secondary-action" :class="{ 'is-selected': inspectorOpen }"
              :aria-label="$t(inspectorActionKey)" :title="$t(inspectorActionKey)" :aria-expanded="inspectorOpen" @click="toggleInspector">{{ $t(inspectorActionKey) }}</el-button>
            <el-button v-if="hasPermission('ai:session:create:api')" :icon="Plus" class="new-session-button" :disabled="cannotSwitch || loading || uploading || recovering"
              :loading="creating" @click="create">{{ $t('workbench.conversation.newConversation') }}</el-button>
          </div>
        </div>
      </header>
      <div class="workspace-main">
        <section class="chat-main" :aria-label="$t('workbench.conversation.chatHistoryAndInput')">
          <div v-if="failed" role="alert" class="load-error"><span>{{ $t('workbench.conversation.couldNotLoadConversationHistory') }}</span><el-button text :disabled="sending" @click="current ? select(current) : loadSessions()">{{ $t('workbench.reload') }}</el-button></div>
          <div ref="thread" v-loading="loading" class="thread" tabindex="0" @scroll="onThreadScroll" role="log" :aria-label="$t('workbench.conversation.messageHistory')" aria-live="polite" :aria-busy="loading">
            <div class="thread-content">
              <div v-if="moreMessages" class="older-messages"><el-button :icon="Clock" :loading="olderLoading" text @click="older">{{ $t('workbench.conversation.loadEarlierMessages') }}</el-button></div>
              <div v-if="!messages.length && !loading && !failed" class="chat-welcome"><span class="welcome-symbol"><el-icon aria-hidden="true"><ChatLineSquare /></el-icon></span><h3>{{ $t('workbench.conversation.with') }} {{ agent.draft.name }} {{ $t('workbench.startConversation') }}</h3><p>{{ $t('workbench.conversation.sendAQuestionOrTaskToGet') }}</p><small>{{ $t('workbench.conversation.conversationsAreSavedAutomaticallyResumeOneFrom') }}</small></div>
              <article v-for="message in displayMessages" :key="message.id" class="message" :class="message.role">
                <span class="message-avatar" aria-hidden="true"><el-icon><User v-if="message.role === 'user'" /><Cpu v-else /></el-icon></span>
                <div class="message-body">
                  <div class="message-label"><strong>{{ message.role === 'user' ? '你' : agent.draft.name }}</strong><time :datetime="message.createTime" :title="message.createTime">{{ messageTime(message.createTime) }}</time></div>
                  <AgentInlineActivity v-if="!message.unfinished && placement === 'inline' && message.role === 'assistant' && showTrace(message)"
                    :events="visibleEvents(message.runId)" :status="inProgress(message) ? 'RUNNING' : message.status"
                    :expanded="isTraceOpen(message)" :phase="activityPhase(message)"
                    :loading="traceLoading[message.runId]" :error="traceErrors[message.runId]"
                    @toggle="toggleTrace(message)" @reload="loadTrace(message, undefined, true)" />
                  <div v-if="message.content || (!message.unfinished && (placement !== 'inline' || message.status !== 'RUNNING' || !showTrace(message)))" class="message-bubble">
                    <div v-if="message.content && message.role === 'assistant'" class="markdown-content" v-html="message.html" />
                    <p v-else-if="message.status === 'WAITING_HUMAN'" class="message-text">已暂停，等待你的答复。可以先切换会话，稍后从历史记录继续。</p>
                    <p v-else-if="message.status === 'QUEUED'" class="message-text">任务已进入队列，可离开页面或停止任务。</p>
                    <p v-else class="message-text">{{ message.content || (message.status === 'RUNNING' ? $t('workbench.conversation.processing') : '本轮未返回内容') }}</p>
                  </div>
                  <div v-if="message.role === 'assistant' && message.runId
                    && (!message.unfinished || message.content || (hasPermission('ai:file:list:api') && runFiles[message.runId]?.length))" class="message-links">
                    <button v-if="message.content" type="button" @click="copyReply(message)"><el-icon aria-hidden="true"><CopyDocument /></el-icon>{{ $t('workbench.copy') }}</button>
                    <button v-if="message.status === 'SUCCEEDED' && hasPermission('ai:run:recovery:api')" type="button" :disabled="sending || pending || uploading || recovering" @click="recover(message)"><el-icon aria-hidden="true"><Refresh /></el-icon>{{ $t('workbench.conversation.regenerate') }}</button>
                    <button v-if="!message.unfinished && placement === 'side' && showTrace(message)" type="button" :aria-expanded="isTraceOpen(message)" :class="{ active: isTraceOpen(message) }" @click="toggleTrace(message)"><el-icon aria-hidden="true"><Operation /></el-icon>{{ $t('workbench.executionTrace') }}<span v-if="traces[message.runId]?.length">{{ traces[message.runId]?.length }}</span></button>
                    <button v-if="hasPermission('ai:file:list:api') && (!message.unfinished || runFiles[message.runId]?.length)" type="button" :class="{ active: inspectorOpen && inspectorTab === 'files' && inspectedRun?.runId === message.runId }" @click="openInspector('files', message)"><el-icon aria-hidden="true"><Document /></el-icon>{{ $t('workbench.files') }}<span v-if="runFiles[message.runId]?.length">{{ runFiles[message.runId]?.length }}</span></button>
                  </div>
                  <AgentTurnFailure v-if="message.unfinished" :status="message.status" :reason="failureReason(message)"
                    :can-retry="Boolean(message.runId) && hasPermission('ai:run:recovery:api')"
                    :busy="sending || pending || uploading || recovering" :retrying="recovering && recoveringRunId === message.runId"
                    :can-inspect="showTrace(message)" :expanded="isTraceOpen(message)"
                    @toggle="toggleTrace(message)" @retry="recover(message)" />
                  <span v-else-if="message.status !== 'SUCCEEDED'" class="message-status" :class="{ processing: inProgress(message) }">{{ statusLabels[message.status] || '未完成' }}</span>
                  <div v-if="message.unfinished && placement === 'inline' && showTrace(message) && isTraceOpen(message)" class="failure-trace">
                    <AgentTraceTimeline :events="visibleEvents(message.runId)" :loading="traceLoading[message.runId]"
                      :error="traceErrors[message.runId]" @reload="loadTrace(message, undefined, true)" />
                  </div>
                  <div v-if="message.receipts.length" class="chat-memory-receipts" role="status">
                    <el-icon aria-hidden="true"><Notebook /></el-icon>
                    <span v-for="receipt in message.receipts" :key="receipt">{{ $t('agentMemory.outcomes.' + receipt) }}</span>
                  </div>
                  <KnowledgeSources v-if="message.role === 'assistant' && message.runId && hasPermission('ai:knowledge:document:api')"
                    :key="message.runId" :events="traces[message.runId]" :answer="message.content" :loading="traceLoading[message.runId]"
                    @load="loadTrace(message)" />
                  <AgentPlanProgress v-if="message.role === 'assistant' && message.runId" :events="traces[message.runId] || []"
                    :status="message.status" :can-continue="canSubmit() && !sending && !pending && !uploading && !recovering
                      && assistantMessages[assistantMessages.length - 1]?.runId === message.runId && message.unfinished"
                    @continue="continuePlan(message)" />
                  <AgentRunSummary v-if="message.role === 'assistant' && (!message.unfinished || (isTraceOpen(message)
                    && traces[message.runId]?.some(event => ['MODEL_FINISHED', 'TOOL_FINISHED'].includes(event.type))))" :events="traces[message.runId] || []" />
                </div>
              </article>
              <div v-if="waitingForReply" class="thinking-note" role="status">
                <el-icon><Clock /></el-icon>
                <span v-if="hasPermission('ai:run:interactions:api')">等待答复，离开页面不会取消任务</span>
                <span v-else>任务已挂起，当前账号没有待办查看权限</span>
              </div>
              <div v-else-if="(sending || pending) && (placement !== 'inline' || !assistantMessages.some(m => inProgress(m) && showTrace(m)))" class="thinking-note" role="status"><span class="thinking-dots" aria-hidden="true"><i /><i /><i /></span><span>{{ sending ? phase : '正在执行，自动同步状态' }}<time v-if="sending" class="elapsed">{{ elapsed }}{{ $t('workbench.capabilities.seconds') }}</time></span></div>
            </div>
          </div>
          <button v-if="!following" type="button" class="jump-latest" @click="bottom(true)"><el-icon aria-hidden="true"><ArrowDown /></el-icon>{{ unseenChanges ? '有新内容，回到最新' : '回到最新' }}</button>
          <AgentInteractions v-if="interactionRun && current && hasPermission('ai:run:interactions:api')"
            :key="interactionRun" :run-id="interactionRun" :code="agent.draft.code" :signal="interactionSignal" :streaming="sending" />
          <div class="composer">
            <p v-if="composerError" class="stream-error" role="alert">{{ composerError }}</p>
            <div class="composer-card" @paste="pasteImage" :class="{ 'is-disabled': sending || pending || loading || failed }">
              <label for="agent-chat-input">{{ current ? '继续对话' : '发送消息' }}</label>
              <el-input id="agent-chat-input" v-model="input" type="textarea" :autosize="{ minRows: 2, maxRows: 5 }" :maxlength="100000" resize="none" :disabled="sending || pending || loading || failed" :placeholder="$t('workbench.conversation.describeTheTaskYouWantToComplete')" @keydown.ctrl.enter.prevent="send" @keydown.meta.enter.prevent="send" />
              <div v-if="pendingAttachments.length" class="pending-attachments"><span v-for="file in pendingAttachments" :key="file.id"><img v-if="file.previewUrl" :src="file.previewUrl" :alt="file.name" width="34" height="34" /><el-icon v-else aria-hidden="true"><Document /></el-icon><strong :title="file.name">{{ file.name }}</strong><small>{{ fileSize(file.sizeBytes) }}</small><button type="button" :disabled="sending || uploading || !hasPermission('ai:file:delete:api') && !file.reused" :aria-label="`移除 ${file.name}`" @click="removeAttachment(file)">×</button></span></div>
              <div class="composer-actions"><small><kbd>Ctrl / ⌘</kbd> + <kbd>Enter</kbd> {{ $t('workbench.conversation.send') }}
                <el-tooltip v-if="hasPermission('ai:file:upload:api')" placement="top" :content="attachmentHint" :show-after="200" popper-style="max-width: 320px;">
                  <button type="button" class="attachment-info" :aria-label="attachmentHint">附件说明</button>
                </el-tooltip>
              </small><div class="composer-tools"><input ref="filePicker" type="file" multiple hidden :aria-label="$t('workbench.conversation.selectAttachments')" :disabled="sending || pending || loading || uploading" @change="upload" /><el-button v-if="hasPermission('ai:file:upload:api')" text circle :icon="Paperclip" :loading="uploading" :disabled="sending || pending || loading || failed || recovering" :aria-label="uploading ? `上传中 ${uploadPercent}%` : '添加附件'" :title="attachmentHint" @click="filePicker?.click()" /><el-button v-if="(sending || pending) && hasPermission('ai:run:stop:api')" :disabled="sending && !liveRunId" class="send-button" :icon="VideoPause" :loading="stopping" @click="stop">{{ $t('workbench.conversation.stop') }}</el-button><el-button v-else-if="canSubmit()" class="send-button" type="primary" circle :icon="Promotion" :disabled="sending || uploading || recovering || !input.trim() || pending || loading || failed" :aria-label="$t('workbench.sendMessage')" :title="$t('workbench.sendMessage')" @click="send" /></div></div>
            </div>
          </div>
        </section>
        <aside v-if="inspectorOpen" class="run-inspector" :aria-label="$t('workbench.conversation.runActivityAndFilesPanel')">
          <header class="inspector-heading"><div class="inspector-tabs" role="tablist" :aria-label="$t('workbench.conversation.viewRunInformation')"><button v-if="sideActivity" id="activity-tab" ref="activityTabButton" type="button" role="tab" :tabindex="inspectorTab === 'activity' ? 0 : -1" @keydown.right.prevent="focusInspectorTab('files')" @keydown.left.prevent="focusInspectorTab('files')" :aria-selected="inspectorTab === 'activity'" aria-controls="inspector-content" @click="openInspector('activity')"><el-icon aria-hidden="true"><Operation /></el-icon>{{ $t('workbench.executionTrace') }}<span>{{ inspectedEvents.length }}</span></button><button v-if="hasPermission('ai:file:list:api')" id="files-tab" ref="filesTabButton" type="button" role="tab" :tabindex="inspectorTab === 'files' ? 0 : -1" @keydown.left.prevent="focusInspectorTab('activity')" @keydown.right.prevent="focusInspectorTab('activity')" :aria-selected="inspectorTab === 'files'" aria-controls="inspector-content" @click="openInspector('files')"><el-icon aria-hidden="true"><Document /></el-icon>{{ $t('workbench.files') }}<span>{{ inspectedFiles.length }}</span></button></div><el-button text circle :icon="Close" :aria-label="$t('workbench.closeRunDetails')" @click="inspectorOpen = false" /></header>
          <div v-if="assistantMessages.length" class="inspector-run"><span>{{ $t('workbench.selectTurn') }}</span><el-select :model-value="inspectedRun?.runId" size="small" :aria-label="$t('workbench.chooseConversationTurn')" @change="(id: string) => openInspector(inspectorTab, assistantMessages.find(message => message.runId === id))"><el-option v-for="message in assistantMessages" :key="message.runId" :value="message.runId" :label="runLabel(message)" /></el-select></div>
          <div id="inspector-content" class="inspector-content" role="tabpanel" :aria-labelledby="inspectorTab === 'activity' ? 'activity-tab' : 'files-tab'">
            <div v-if="!inspectedRun" class="inspector-empty"><el-icon aria-hidden="true"><Document /></el-icon><strong>{{ $t('workbench.conversation.noRunsYet') }}</strong><p>{{ $t('workbench.conversation.startAConversationToViewItsActivity') }}</p></div>
            <AgentTraceTimeline v-else-if="inspectorTab === 'activity'" :events="inspectedEvents"
              :loading="traceLoading[inspectedRun.runId]" :error="traceErrors[inspectedRun.runId]"
              @reload="loadTrace(inspectedRun, undefined, true)" />
            <template v-else>
              <p v-if="fileLoading[inspectedRun.runId]" class="panel-hint" role="status">{{ $t('workbench.conversation.loadingFiles') }}</p>
              <div v-else-if="fileErrors[inspectedRun.runId]" class="panel-error" role="alert"><p>{{ fileErrors[inspectedRun.runId] }}</p><el-button text size="small" @click="openInspector('files', inspectedRun, true)">{{ $t('workbench.reload') }}</el-button></div>
              <div v-else-if="!inspectedFiles.length" class="inspector-empty"><el-icon aria-hidden="true"><Document /></el-icon><strong>{{ $t('workbench.conversation.noFilesForThisTurn') }}</strong><p>{{ $t('workbench.conversation.uploadedAttachmentsAndFilesDeliveredByThe') }}</p></div>
              <ul v-else class="artifact-list"><li v-for="file in inspectedFiles" :key="file.id"><span class="artifact-icon"><el-icon aria-hidden="true"><Document /></el-icon></span><div class="artifact-details"><strong :title="file.name">{{ file.name }}</strong><small>{{ file.kind === 'ARTIFACT' ? '生成文件' : '用户附件' }} · {{ fileSize(file.sizeBytes) }}</small><div><el-button v-if="hasPermission('ai:file:download:api')" size="small" text type="primary" @click="download(file)">{{ $t('workbench.download') }}</el-button><el-button v-if="hasPermission('ai:file:upload:api')" size="small" text :disabled="sending || pending || uploading" @click="reuseFile(file)">{{ $t('workbench.conversation.addToThisTurn') }}</el-button></div></div></li></ul>
            </template>
          </div>
        </aside>
      </div>
    </section>
    <el-dialog v-model="memoryVisible" :title="$t('agentMemory.myMemory')" width="min(720px,94vw)" destroy-on-close append-to-body align-center>
      <div class="personal-memory-body">
        <el-tabs v-if="canReadMyMemory && canReadMyGrants" v-model="memoryTab">
          <el-tab-pane :label="$t('agentMemory.privateProfile')" name="profile" lazy>
            <MemoryProfile :key="agentId()" scope="AGENT_USER" :agent="agentId()" />
          </el-tab-pane>
          <el-tab-pane :label="$t('agentMemory.grants')" name="sharing" lazy>
            <MemorySharing :key="agentId()" :agent="agentId()" />
          </el-tab-pane>
        </el-tabs>
        <MemoryProfile v-else-if="canReadMyMemory" :key="agentId()" scope="AGENT_USER" :agent="agentId()" />
        <MemorySharing v-else-if="canReadMyGrants" :key="agentId()" :agent="agentId()" />
      </div>
    </el-dialog>
    <el-dialog v-model="historyVisible" :title="$t('workbench.conversationHistory')" width="min(960px,94vw)" class="conversation-history-dialog" append-to-body align-center :close-on-click-modal="false">
      <template #header="{ titleId, titleClass }"><div class="history-dialog-heading"><h2 :id="titleId" :class="titleClass">{{ $t('workbench.conversationHistory') }}</h2><p>{{ agent.draft.name }}</p></div></template>
      <div class="history-toolbar"><el-input v-model="sessionQuery" :prefix-icon="Search" clearable :placeholder="$t('workbench.conversation.searchLoadedConversationTitles')" :aria-label="$t('workbench.conversation.searchConversationHistory')" /><el-button :icon="Refresh" :loading="historyLoading" :aria-label="$t('workbench.refreshConversationHistory')" :title="$t('workbench.refreshConversationHistory')" @click="loadSessions()" /></div>
      <p v-if="historyError" class="panel-error" role="alert">{{ historyError }}</p>
      <el-table v-loading="historyLoading" :data="visibleSessions" :row-class-name="historyRowClass" class="session-history-table" max-height="min(52dvh,520px)" empty-text="暂无匹配的会话" @row-click="chooseSession"><el-table-column :label="$t('workbench.conversation.conversation')" min-width="260"><template #default="{row}"><div class="history-title"><el-icon aria-hidden="true"><ChatLineSquare /></el-icon><strong :title="row.title">{{ row.title }}</strong><el-tag v-if="current?.sessionId === row.sessionId" size="small" effect="plain">{{ $t('workbench.conversation.current') }}</el-tag></div></template></el-table-column><el-table-column :label="$t('workbench.conversation.releaseVersion')" width="100"><template #default="{row}"><span class="history-version">v{{ row.version }}</span></template></el-table-column><el-table-column :label="$t('workbench.conversation.recentActivity')" min-width="150"><template #default="{row}"><time :datetime="row.updateTime" :title="row.updateTime">{{ sessionDate(row.updateTime) }}</time></template></el-table-column><el-table-column label="" width="90"><template #default="{row}"><el-button text type="primary" :disabled="cannotSwitch || uploading || creating || recovering" @click.stop="chooseSession(row)">{{ $t('workbench.conversation.continueConversation') }}</el-button></template></el-table-column></el-table>
      <template #footer><div class="history-dialog-footer"><span>{{ $t('workbench.conversation.loaded') }} {{ sessions.length }} {{ $t('workbench.conversation.conversations') }}</span><el-button v-if="moreSessions" :loading="historyLoading" @click="loadSessions(true)">{{ $t('workbench.conversation.loadMore') }}</el-button><el-button @click="historyVisible = false">{{ $t('common.close') }}</el-button></div></template>
    </el-dialog>
  </div>
</template>
<style scoped>
.personal-memory-body { max-height: 66dvh; overflow: auto; }
.conversation { height: calc(100dvh - 72px); min-height: 0; overflow: hidden; color: var(--el-text-color-primary); background: var(--el-bg-color-page); font-family: var(--el-font-family); }
.chat { display: flex; flex-direction: column; height: 100%; min-width: 0; min-height: 0; }
.chat-heading { display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; gap: 20px; min-height: 54px; padding: 8px 26px; background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter); }
.chat-heading-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
.chat-heading-title > strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 500; }
.chat-memory-receipts { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-block: 8px; font-size: 12px; color: var(--el-text-color-regular); }
.chat-memory-receipts span + span { border-inline-start: 1px solid var(--el-border-color); padding-inline-start: 8px; }
.version-badge { flex-shrink: 0; padding: 2px 6px; border: 1px solid var(--el-border-color-lighter); border-radius: 5px; font-size: 10px; color: var(--el-text-color-regular); }
.autosave-note { display: inline-flex; align-items: center; flex-shrink: 0; gap: 4px; color: var(--el-text-color-secondary); font-size: 11px; }
.autosave-note .el-icon { color: var(--el-color-success); }
.workspace-actions, .trace-placement, .session-actions, .placement-option { display: flex; align-items: center; }
.workspace-actions { max-width: 100%; flex-wrap: wrap; gap: 12px; }
.trace-placement { gap: 9px; }
.placement-caption { font-size: 12px; color: var(--el-text-color-regular); }
.placement-switch {
  --el-segmented-bg-color: var(--el-fill-color-light);
  --el-segmented-item-selected-bg-color: var(--el-bg-color-overlay);
  --el-segmented-item-selected-color: var(--el-color-primary-dark-2);
  --el-border-radius-base: 8px;
  border: 1px solid var(--el-border-color-lighter);
  font-size: 12px;
}
.placement-switch :deep(.el-segmented__item-selected) { box-shadow: 0 1px 3px rgb(0 0 0 / 12%); }
.placement-option { gap: 5px; white-space: nowrap; }
.placement-option .el-icon { font-size: 14px; }
.session-actions { flex-wrap: wrap; gap: 4px; margin-left: auto; }
.trace-placement + .session-actions { padding-left: 12px; border-left: 1px solid var(--el-border-color-light); }
.workspace-actions .el-button { margin: 0; height: 32px; padding: 0 10px; font-size: 12px; border-radius: 7px; }
.workspace-actions .new-session-button, .workspace-actions .is-selected { color: var(--el-color-primary); border-color: transparent; background: var(--el-color-primary-light-9); }
.workspace-main { display: flex; flex: 1; min-height: 0; min-width: 0; position: relative; }
.chat-main { position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; min-width: 0; }
.thread { flex: 1; min-height: 80px; overflow-y: auto; overscroll-behavior: contain; padding: 26px 40px 12px; scrollbar-width: thin; }
.jump-latest { position: relative; z-index: 2; align-self: center; flex-shrink: 0; margin: -38px auto 8px; display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border: 1px solid var(--el-border-color); border-radius: 20px; background: var(--el-bg-color-overlay); color: var(--el-text-color-primary); box-shadow: var(--el-box-shadow-light); cursor: pointer; font: inherit; font-size: 12px; }
.message-links button:disabled { cursor: default; opacity: .45; }
.thread-content { display: flex; flex-direction: column; min-height: 100%; max-width: 1120px; margin: 0 auto; }
.older-messages { text-align: center; margin: 0 0 20px; }
.older-messages .el-button { font-size: 12px; }
.chat-welcome { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; min-height: 170px; padding: 24px 16px 64px; text-align: center; }
.welcome-symbol { color: var(--el-text-color-placeholder); font-size: 28px; opacity: .7; }
.chat-welcome h3 { margin: 18px 0 10px; color: var(--el-text-color-regular); font-size: 17px; font-weight: 500; }
.chat-welcome p { margin: 0; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.8; }
.chat-welcome small { margin-top: 7px; color: var(--el-text-color-secondary); font-size: 11px; }
.message { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 28px; }
.message-avatar { display: grid; place-items: center; flex-shrink: 0; width: 30px; height: 30px; margin-top: 1px; border: 1px solid var(--el-border-color-lighter); border-radius: 9px; background: var(--el-bg-color); color: var(--el-color-primary); font-size: 16px; }
.message-body { flex: 1; min-width: 0; max-width: calc(100% - 42px); }
.message-label { display: flex; align-items: baseline; gap: 9px; margin: 3px 0 10px; line-height: 1.3; }
.message-label strong { font-size: 12px; font-weight: 500; color: var(--el-text-color-regular); overflow-wrap: anywhere; }
.message-label time { color: var(--el-text-color-secondary); font-size: 10px; font-variant-numeric: tabular-nums; }
.message-bubble { font-size: 14px; line-height: 1.85; overflow-wrap: anywhere; }
.message-text { white-space: pre-wrap; margin: 0; }
.message.user { flex-direction: row-reverse; margin-left: 20%; }
.message.user .message-body { flex: initial; }
.message.user .message-label { justify-content: flex-end; margin-bottom: 7px; }
.message.user .message-avatar { color: var(--el-text-color-regular); background: var(--el-bg-color); border-color: var(--el-border-color-light); }
.message.user .message-bubble { padding: 12px 17px; background: var(--el-color-primary-light-8); border: 1px solid var(--el-color-primary-light-5); border-radius: 16px 4px 16px 16px; box-shadow: 0 2px 6px rgb(0 0 0 / 4%); }
html.dark .message.user .message-bubble, html[data-theme='dark'] .message.user .message-bubble { background: #303030; border-color: #606060; box-shadow: 0 2px 8px rgb(0 0 0 / 12%); }
.message-links { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 9px; }
.message-links button { display: inline-flex; align-items: center; gap: 5px; padding: 1px 0; border: 0; background: transparent; font: inherit; color: var(--el-text-color-secondary); font-size: 11px; cursor: pointer; }
.message-links button:hover, .message-links button.active { color: var(--el-color-primary); }
.message-links button:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 3px; border-radius: 3px; }
.message-links button > span { padding: 0 4px; border-radius: 3px; background: var(--el-fill-color); font-size: 10px; }
.message-status { display: inline-block; margin-top: 6px; color: var(--el-color-danger); font-size: 11px; }
.message-status.processing { color: var(--el-text-color-regular); }
.failure-trace { max-width: 600px; max-height: 320px; overflow: auto; margin: 12px 0; padding: 6px 16px; border-inline-start: 2px solid var(--el-border-color); }
.markdown-content { min-width: 0; }
.markdown-content :deep(> :first-child) { margin-top: 0; }
.markdown-content :deep(> :last-child) { margin-bottom: 0; }
.markdown-content :deep(p) { margin: 0 0 12px; }
.markdown-content :deep(h1), .markdown-content :deep(h2), .markdown-content :deep(h3), .markdown-content :deep(h4) { margin: 18px 0 9px; font-size: 16px; line-height: 1.6; font-weight: 600; }
.markdown-content :deep(ul), .markdown-content :deep(ol) { padding-left: 22px; margin: 10px 0; }
.markdown-content :deep(li + li) { margin-top: 4px; }
.markdown-content :deep(pre) { max-width: 100%; padding: 14px 16px; overflow-x: auto; border: 1px solid var(--el-border-color-lighter); border-radius: 8px; background: var(--el-bg-color); white-space: pre; line-height: 1.6; }
.markdown-content :deep(code) { padding: 2px 5px; border-radius: 4px; background: var(--el-fill-color); font-family: 'SFMono-Regular', Consolas, monospace; font-size: .9em; }
.markdown-content :deep(pre code) { padding: 0; background: transparent; }
.markdown-content :deep(blockquote) { margin: 12px 0; padding-left: 12px; border-left: 3px solid var(--el-border-color); color: var(--el-text-color-regular); }
.markdown-content :deep(a) { color: var(--el-color-primary); text-decoration: underline; text-underline-offset: 3px; }
.markdown-content :deep(table) { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
.markdown-content :deep(th), .markdown-content :deep(td) { padding: 7px 10px; border: 1px solid var(--el-border-color); text-align: left; }
.thinking-note { display: flex; align-items: center; gap: 9px; margin: 0 0 12px 42px; color: var(--el-text-color-regular); font-size: 11px; }
.thinking-dots { display: inline-flex; align-items: center; gap: 4px; height: 16px; }
.thinking-dots i { width: 4px; height: 4px; border-radius: 50%; background: var(--el-color-primary); animation: thinking 1.2s ease-in-out infinite; }
.thinking-dots i:nth-child(2) { animation-delay: .15s; }
.thinking-dots i:nth-child(3) { animation-delay: .3s; }
@keyframes thinking { 0%,70%,100% { opacity: .35; transform: translateY(0); } 35% { opacity: 1; transform: translateY(-3px); } }
.elapsed { margin-left: 8px; font-variant-numeric: tabular-nums; }
.load-error { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 24px; background: var(--el-color-danger-light-9); color: var(--el-color-danger); font-size: 12px; }
.stream-error { box-sizing: border-box; max-width: 1120px; margin: 0 auto 8px; padding: 9px 14px; color: var(--el-text-color-primary); background: var(--el-color-warning-light-9); border-radius: 9px; font-size: 13px; overflow-wrap: anywhere; }
.composer { flex-shrink: 0; padding: 8px 28px 20px; }
.composer-card { max-width: 1120px; margin: 0 auto; padding: 14px 18px 10px; border: 1px solid var(--el-border-color-light); border-radius: 14px; background: var(--el-bg-color); box-shadow: 0 2px 8px rgb(0 0 0 / 3%); transition: border-color .15s, box-shadow .15s; }
.composer-card:focus-within { border-color: var(--el-color-primary); box-shadow: 0 0 0 2px var(--el-color-primary-light-9); }
.composer-card.is-disabled { background: var(--el-fill-color-lighter); }
.composer label { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.composer :deep(.el-textarea__inner) { padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; color: var(--el-text-color-primary); font-family: inherit; font-size: 14px; line-height: 1.7; }
.composer :deep(.el-textarea__inner:focus), .composer :deep(.el-textarea__inner:hover) { box-shadow: none; }
.composer :deep(.el-textarea.is-disabled .el-textarea__inner) { background: transparent; }
.composer-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 8px; }
.composer-actions > small { color: var(--el-text-color-secondary); font-size: 10px; }
.composer-actions kbd { font: inherit; }
.composer-tools { display: flex; align-items: center; gap: 10px; }
.composer-tools .el-button { margin: 0; }
.send-button { min-width: 32px; height: 32px; }
.attachment-info { margin-left: 7px; color: var(--el-color-primary); border: none; background: none; padding: 0; font-size: inherit; cursor: help; }
.pending-attachments { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 10px; }
.pending-attachments > span { display: inline-flex; align-items: center; gap: 7px; max-width: 100%; padding: 6px 9px; border: 1px solid var(--el-border-color-lighter); border-radius: 7px; background: var(--el-fill-color-light); font-size: 11px; }
.pending-attachments img { object-fit: contain; border-radius: 4px; }
.pending-attachments strong { max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.pending-attachments small { color: var(--el-text-color-secondary); font-size: 10px; }
.pending-attachments button { border: 0; background: transparent; color: var(--el-text-color-regular); cursor: pointer; }
.run-inspector { display: flex; flex-direction: column; flex-shrink: 0; width: 360px; min-width: 0; margin: 14px 18px 20px 0; border: 1px solid var(--el-border-color-lighter); border-radius: 10px; background: var(--el-bg-color); overflow: hidden; }
.inspector-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 10px 10px 12px; border-bottom: 1px solid var(--el-border-color-lighter); }
.inspector-heading > .el-button { margin: 0; width: 26px; height: 26px; }
.inspector-tabs { display: flex; gap: 4px; }
.inspector-tabs > button { display: inline-flex; align-items: center; gap: 5px; padding: 7px 9px; border: 0; border-radius: 6px; background: transparent; color: var(--el-text-color-regular); font: inherit; font-size: 12px; cursor: pointer; }
.inspector-tabs > button[aria-selected='true'] { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.inspector-tabs > button:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
.inspector-tabs > button > span { font-size: 10px; opacity: .8; }
.inspector-run { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-bottom: 1px solid var(--el-border-color-lighter); }
.inspector-run > span { flex-shrink: 0; font-size: 11px; color: var(--el-text-color-secondary); }
.inspector-run .el-select { flex: 1; min-width: 0; }
.inspector-content { flex: 1; min-height: 0; overflow-y: auto; padding: 18px 16px; scrollbar-width: thin; }
.inspector-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 11px; padding: 52px 10px; text-align: center; color: var(--el-text-color-secondary); }
.inspector-empty > .el-icon { color: var(--el-text-color-placeholder); font-size: 27px; }
.inspector-empty strong { font-size: 13px; font-weight: 500; color: var(--el-text-color-regular); }
.inspector-empty p { margin: 0; max-width: 230px; font-size: 12px; line-height: 1.8; }
.panel-hint { margin: 0; color: var(--el-text-color-regular); font-size: 12px; }
.panel-error { color: var(--el-color-danger); font-size: 12px; line-height: 1.7; }

.artifact-list { list-style: none; margin: 0; padding: 0; }
.artifact-list > li { display: flex; gap: 11px; padding: 14px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.artifact-list > li:first-child { padding-top: 0; }
.artifact-icon { display: grid; place-items: center; width: 34px; height: 38px; flex-shrink: 0; border-radius: 7px; background: var(--el-fill-color-light); color: var(--el-color-primary); font-size: 19px; }
.artifact-details { flex: 1; min-width: 0; }
.artifact-details > strong { display: block; overflow-wrap: anywhere; font-size: 12px; color: var(--el-text-color-primary); font-weight: 500; }
.artifact-details > small { display: block; margin-top: 6px; color: var(--el-text-color-secondary); font-size: 10px; }
.artifact-details > div { display: flex; gap: 8px; margin-top: 6px; }
.artifact-details .el-button { margin: 0; height: 22px; padding: 0 3px; font-size: 11px; }
.history-dialog-heading h2 { margin: 0; font-size: 17px; font-weight: 600; color: var(--el-text-color-primary); }
.history-dialog-heading p { margin: 6px 0 0; color: var(--el-text-color-secondary); font-size: 12px; }
.history-toolbar { display: flex; gap: 10px; margin-bottom: 18px; }
.history-toolbar .el-input { flex: 1; min-width: 0; }
.history-toolbar .el-button { margin: 0; }
.history-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
.history-title > .el-icon { color: var(--el-text-color-secondary); font-size: 16px; flex-shrink: 0; }
.history-title > strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 500; }
.history-title .el-tag { flex-shrink: 0; }
.history-version { color: var(--el-text-color-regular); font-size: 12px; }
.session-history-table { --el-table-header-bg-color: var(--el-fill-color-lighter); }
.session-history-table :deep(.el-table__row) { cursor: pointer; }
.session-history-table :deep(.is-current-session > td) { background: var(--el-color-primary-light-9); }
.session-history-table time { color: var(--el-text-color-regular); font-size: 12px; }
.history-dialog-footer { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
.history-dialog-footer > span { margin-right: auto; color: var(--el-text-color-secondary); font-size: 12px; }
@media(max-width: 1100px) { .autosave-note { display: none; } .run-inspector { width: 320px; margin-right: 12px; } .thread { padding: 22px 26px 12px; } .composer { padding: 8px 20px 16px; } }
@media(max-width: 820px) { .run-inspector { position: absolute; z-index: 2; inset: 8px 8px 12px auto; width: min(360px,calc(100% - 16px)); margin: 0; box-shadow: 0 8px 30px rgb(0 0 0 / 10%); } .chat-heading { gap: 10px; padding: 7px 14px; } .chat-heading-title { max-width: 35%; } .workspace-actions { gap: 4px; } .workspace-actions .el-button { padding: 0 7px; } }
@media(max-width: 640px) { .chat-heading { flex-wrap: wrap; gap: 9px; padding: 10px 12px; } .chat-heading-title { max-width: 100%; flex: 1 1 100%; } .workspace-actions { width: 100%; justify-content: space-between; row-gap: 6px; } .placement-caption { display: none; } .trace-placement + .session-actions { border: 0; padding-left: 0; } .session-actions .secondary-action { width: 32px; padding: 0; } .secondary-action :deep(> span) { display: none; } .thread { padding: 20px 14px 10px; } .message { gap: 9px; margin-bottom: 24px; } .message-avatar { width: 26px; height: 26px; font-size: 14px; } .message-body { max-width: calc(100% - 35px); } .message.user { margin-left: 8%; } .message-bubble { font-size: 14px; } .composer { padding: 6px 12px 12px; } .composer-card { padding: 12px 14px 8px; border-radius: 12px; } .composer :deep(.el-textarea__inner) { font-size: 16px; } .chat-welcome { padding-bottom: 32px; } .chat-welcome h3 { font-size: 16px; } .history-title { gap: 6px; } }
@media(prefers-reduced-motion: reduce) { .placement-switch :deep(.el-segmented__item-selected), .composer-card { transition: none; } .thinking-dots i { animation: none; } }
</style>
