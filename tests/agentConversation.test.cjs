const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const vue = require('vue')
// 模拟同一标签页重载和账号切换。
function page(api, permissions=()=>true, sessionStorage, owner=1, timer=()=>0, storage=new Map()) {
 api = { getSessions: async()=>[], getFiles: async()=>[], ...api }
 if (!api.invokeStream) api.invokeStream = (code, text, session) => api.invoke?.(code, text, session)
 const unmount=[]
 const source=fs.readFileSync(__dirname+'/../src/pages/admin/agent-console/components/AgentConversation.vue','utf8').match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]+`
 export const state={displayMessages,composerError,failureReason,receiptLabels,continuePlan,select,send,create,loadSessions,older,input,current,messages,failed,sending,sessionQuery,visibleSessions,renderMarkdown,traces,liveRunId,phase,interactionSignal,interactionRun,loadTrace,stop,streamError,showTrace,eventFailed,placement,setPlacement,inlineRunId,toggleTrace,upload,pasteImage,recover,reuseFile,removeAttachment,pendingAttachments,runFiles,uploading,historyVisible,historyError,chooseSession,inspectorOpen,inspectorTab,openInspector,inspectedRun,inspectedFiles,focusedRunId,thread,following,unseenChanges,onThreadScroll,bottom,mergeStored,olderLoading,flushStreaming:()=>flushStreaming()}`
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const context={exports:{},URL,sessionStorage,localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},AbortController,setInterval:()=>0,clearInterval:()=>{},defineProps:()=>({agent:{draft:{id:7,code:'chat'}}}),setTimeout:timer,clearTimeout:()=>{},require:(name)=>{
  if(name==='vue') return {...vue,onMounted:()=>{},onBeforeUnmount:(fn)=>unmount.push(fn)}
  if(name==='markdown-it') return {default:require('markdown-it')}
  if(name==='element-plus') return {ElMessage:{error:()=>{},warning:()=>{}},ElMessageBox:{confirm:async()=>{}}}
  if(name==='../message-format') return require('jiti').createJiti(__filename)('../src/pages/admin/agent-console/message-format.ts')
  if(name==='@/stores/user') return {useUserStore:()=>({user:{id:owner}})}
  if(name==='../run-metrics') return require('jiti').createJiti(__filename)('../src/pages/admin/agent-console/run-metrics.ts')
  if(name==='@/api/agentConsole') return {agentConsole:api}
  if(name==='@/utils/permission') return {hasPermission:permissions}
  throw Error(name)
 }}
 vm.runInNewContext(js,context)
 return {s:context.exports.state,unmount:()=>unmount.forEach(fn=>fn())}
}
const session=(id)=>({agentId:7,sessionId:id,title:id,version:1})
test('restored session is reused for consecutive messages and history is reloaded',async()=>{
 const calls=[]
 const {s}=page({getMessages:async()=>[],invoke:async(...args)=>calls.push(args)})
 await s.select(session('saved'))
 s.input.value='first';await s.send()
 s.input.value='second';await s.send()
 assert.equal(calls.length,2)
 assert.deepEqual([...calls[0]],['chat','first','saved'])
 assert.deepEqual([...calls[1]],['chat','second','saved'])
})
test('late history from a previous selection cannot replace current messages',async()=>{
 let resolve
 const {s}=page({getMessages:async(id,session)=>session==='old'?new Promise(r=>resolve=r):[{id:2,content:'new'}]})
 const previous=s.select(session('old'))
 await s.select(session('new'))
 resolve([{id:1,content:'old'}]);await previous
 assert.equal(s.messages.value[0].content,'new')
})
test('history failure prevents sending and a retry restores the conversation',async()=>{
 let failing=true,calls=0
 const {s}=page({getMessages:async()=>{if(failing)throw Error('offline');return []},invoke:async()=>calls++})
 await s.select(session('saved'));s.input.value='question';await s.send()
 assert.equal(calls,0)
 failing=false;await s.select(session('saved'));s.input.value='question';await s.send()
 assert.equal(calls,1)
})
test('failed send retains the input and reloads stored execution status',async()=>{
 let requests=0
 const {s}=page({getMessages:async()=>++requests===1?[]:[{id:1,status:'FAILED',content:''}],invoke:async()=>{throw Error('failed')}})
 await s.select(session('saved'));s.input.value='retry me';await s.send()
 assert.equal(s.input.value,'retry me')
 assert.equal(s.messages.value[0].status,'FAILED')
 assert.equal(s.sending.value,false)
})

test('history search filters titles without changing the selected conversation',async()=>{
 const rows=[{...session('first'),title:'项目计划'},{...session('second'),title:'代码审查'}]
 const {s}=page({getSessions:async()=>rows,getMessages:async()=>[]})
 await s.loadSessions()
 s.sessionQuery.value='  审查  '
 assert.equal(s.visibleSessions.value.length,1)
 assert.equal(s.visibleSessions.value[0].sessionId,'second')
 assert.equal(s.current.value.sessionId,'first')
 s.sessionQuery.value=''
 assert.equal(s.visibleSessions.value.length,2)
})
test('assistant Markdown formats text and code while escaping executable content',()=>{
 const {s}=page({})
 const html=s.renderMarkdown('**重点**\n\n```js\nconst value = 1\n```\n\n<script>alert(1)</script>\n\n[危险](javascript:alert(1))\n\n![图片](https://example.invalid/tracker.png)')
 assert.match(html,/<strong>重点<\/strong>/)
 assert.match(html,/<pre><code class="language-js">/)
 assert.ok(!html.includes('<script>'))
 assert.ok(!html.includes('href="javascript:'))
 assert.ok(!html.includes('<img'))
 const link=s.renderMarkdown('[文档](https://example.com)')
 assert.match(link,/target="_blank"/)
 assert.match(link,/rel="noopener noreferrer"/)
})

const progress=(type,sequence,extra={})=>({type,sequence,rootRunId:'run1',runId:'run1',parentRunId:'',agentCode:'chat',title:type,text:'',callId:'reply1',toolName:'',status:'RUNNING',timestamp:Date.now(),...extra})
test('messages and answer deltas appear before completion; child output stays in the trace',async()=>{
 let emit,finish
 const stored=[{id:10,runId:'run1',role:'user',content:'question',status:'SUCCEEDED'},{id:11,runId:'run1',role:'assistant',content:'final answer',status:'SUCCEEDED'}]
 let reads=0
 const {s}=page({getMessages:async()=>++reads===1?[]:stored,invokeStream:async(code,text,id,onEvent)=>{emit=onEvent;await new Promise(r=>finish=r)}})
 await s.select(session('saved'));s.input.value='question';const pending=s.send()
 await new Promise(setImmediate)
 assert.equal(s.messages.value[0].content,'question');assert.equal(s.sending.value,true)
 emit(progress('RUN_STARTED',1));emit(progress('MODEL_STARTED',2));emit(progress('TEXT_DELTA',3,{text:'first part'}));s.flushStreaming()
 assert.equal(s.messages.value[1].content,'first part');assert.equal(s.input.value,'')
 emit(progress('TEXT_DELTA',4,{runId:'child',parentRunId:'run1',text:'child internals'}));s.flushStreaming()
 assert.equal(s.messages.value[1].content,'first part')
 emit(progress('TOOL_STARTED',5,{toolName:'load_skill_through_path',title:'加载技能',text:'skill: example'}))
 assert.equal(s.traces.value.run1.at(-1).title,'加载技能')
 emit(progress('RUN_FINISHED',6,{status:'SUCCEEDED',text:'final answer'}));finish();await pending
 assert.equal(s.messages.value[1].content,'final answer');assert.equal(s.sending.value,false)
})
test('stop targets current run and interrupted streams retain the question for retry',async()=>{
 let emit,finish,cancelled
 let reads=0
 const {s}=page({getMessages:async()=>++reads===1?[]:[{id:2,runId:'run1',role:'assistant',content:'partial',status:'CANCELLED'}],
  invokeStream:async(code,text,id,onEvent)=>{emit=onEvent;await new Promise(r=>finish=r)},cancelRun:async id=>{cancelled=id}})
 await s.select(session('saved'));s.input.value='question';const pending=s.send();await new Promise(setImmediate)
 emit(progress('RUN_STARTED',1));await s.stop();assert.equal(cancelled,'run1')
 emit(progress('ERROR',2,{status:'CANCELLED',text:'执行已取消'}));finish();await pending
 assert.equal(s.messages.value[0].content,'partial');assert.equal(s.input.value,'question');assert.equal(s.streamError.value,'执行已取消')
})
test('unmount aborts an active stream and late progress cannot mutate messages',async()=>{
 let emit,signal,finish
 const {s,unmount}=page({getMessages:async()=>[],invokeStream:async(code,text,id,onEvent,abort)=>{emit=onEvent;signal=abort;await new Promise(r=>finish=r)}})
 await s.select(session('saved'));s.input.value='question';const pending=s.send();await new Promise(setImmediate)
 unmount();assert.equal(signal.aborted,true)
 emit(progress('TEXT_DELTA',1,{text:'late response'}));s.flushStreaming()
 assert.equal(s.messages.value[1].content,'')
 finish();await pending
})
test('late historical trace cannot replace a different selected conversation',async()=>{
 let resolve
 const {s}=page({getMessages:async()=>[],getProgress:async()=>new Promise(r=>resolve=r)})
 await s.select(session('old'));const previous=s.loadTrace({runId:'old_run'})
 await s.select(session('new'));resolve([progress('RUN_STARTED',1)]);await previous
 assert.equal(s.traces.value.old_run,undefined)
})

test('provider analysis streams separately and remains visible when history permission is stale',async()=>{
 let emit,finish,queries=0
 const {s}=page({getMessages:async()=>[],getProgress:async()=>{queries++;return []},invokeStream:async(code,text,id,onEvent)=>{emit=onEvent;await new Promise(r=>finish=r)}},code=>code!=='ai:session:events:api')
 await s.select(session('saved'));s.input.value='question';const pending=s.send();await new Promise(setImmediate)
 emit(progress('RUN_STARTED',1));emit(progress('MODEL_STARTED',2));emit(progress('REASONING_DELTA',3,{callId:'analysis',text:'模型返回的分析片段'}));s.flushStreaming()
 assert.equal(s.showTrace({runId:'run1'}),true)
 assert.equal(s.traces.value.run1.at(-1).text,'模型返回的分析片段');assert.equal(s.messages.value[1].content,'')
 emit(progress('REASONING_FINISHED',4,{callId:'analysis',text:'完整的模型分析内容',status:'SUCCEEDED'}))
 assert.equal(s.traces.value.run1.filter(row=>row.type.startsWith('REASONING_')).length,1)
 assert.equal(s.traces.value.run1.at(-1).text,'完整的模型分析内容')
 await s.loadTrace({runId:'run1'});assert.equal(queries,0)
 assert.equal(s.eventFailed(progress('TOOL_FINISHED',5,{status:'DENIED'})),true)
 emit(progress('ERROR',6,{status:'FAILED',text:'智能体达到最大执行轮次'}));finish();await pending
})

test('uploads stay in the selected session and oversized batches are rejected before transport',async()=>{
 const calls=[]
 const {s}=page({getMessages:async()=>[],uploadFile:async(id,sid,file)=>{calls.push([id,sid,file.name]);return {id:'file-1',name:file.name,sizeBytes:file.size,kind:'ATTACHMENT'}}})
 await s.select(session('files'))
 const picker={files:[{name:'data.csv',size:1024}],value:'selected'}
 await s.upload({target:picker})
 assert.deepEqual(calls,[[7,'files','data.csv']])
 assert.equal(s.pendingAttachments.value[0].id,'file-1')
 assert.equal(picker.value,'')
 await s.upload({target:{files:[{name:'big',size:21*1024*1024}],value:'selected'}})
 assert.equal(calls.length,1)
})
test('PDF and Word files can be added together in the current conversation', async () => {
  const { s } = page({
    getMessages: async () => [],
    uploadFile: async (_, sessionId, file) => ({
      id: sessionId + '/' + file.name, name: file.name, sizeBytes: file.size, kind: 'ATTACHMENT',
    }),
  })
  await s.select(session('docs'))
  const files = [new File(['pdf'], '说明.pdf'), new File(['docx'], '合同.docx')]
  await s.upload({ target: { files, value: 'selected' } })
  assert.deepEqual(s.pendingAttachments.value.map(item => item.id), ['docs/说明.pdf', 'docs/合同.docx'])
})
test('a conversation cannot switch during an attachment upload',async()=>{
 let resolve
 const {s}=page({getMessages:async()=>[],uploadFile:()=>new Promise(r=>resolve=r)})
 await s.select(session('original'))
 const pending=s.upload({target:{files:[{name:'file',size:1}],value:'selected'}})
 await s.select(session('other'))
 assert.equal(s.current.value.sessionId,'original')
 resolve({id:'a',name:'file',sizeBytes:1,kind:'ATTACHMENT'});await pending
 assert.equal(s.current.value.sessionId,'original')
})
test('recovery prepares an editable fresh session without invoking the model',async()=>{
 let invokes=0
 const {s}=page({getMessages:async()=>[],recover:async()=>({session:{...session('retry'),version:1},input:'task plus previous context',attachments:[{id:'copy',name:'data',sizeBytes:10,kind:'ATTACHMENT'}]}),invoke:async()=>invokes++})
 await s.select(session('failed'))
 await s.recover({runId:'failed-run'})
 assert.equal(s.current.value.sessionId,'retry')
 assert.equal(s.current.value.version,1)
 assert.equal(s.input.value,'task plus previous context')
 assert.equal(s.pendingAttachments.value[0].id,'copy')
 assert.equal(invokes,0)
})
test('reused generated files are removed from the next request without deleting history',async()=>{
 let deletes=0
 const {s}=page({getMessages:async()=>[],deleteFile:async()=>deletes++})
 await s.select(session('files'))
 s.reuseFile({id:'artifact',name:'report',sizeBytes:100,kind:'ARTIFACT'})
 await s.removeAttachment(s.pendingAttachments.value[0])
 assert.equal(s.pendingAttachments.value.length,0)
 assert.equal(deletes,0)
})

test('inspector opens the requested historical turn using the selected session scope',async()=>{
 const calls=[]
 const rows=[{id:1,runId:'older',role:'assistant',createTime:'2026-11-12T12:00:00Z'},{id:2,runId:'latest',role:'assistant',createTime:'2026-11-12T12:01:00Z'}]
 const {s}=page({getMessages:async()=>rows,getProgress:async()=>[],getFiles:async(id,sid,run)=>{calls.push([id,sid,run]);return run?[{id:run+'-file',name:'report',sizeBytes:1,kind:'ARTIFACT'}]:[]}})
 await s.select(session('owned'))
 await s.openInspector('files',rows[0])
 assert.equal(s.inspectorOpen.value,true)
 assert.equal(s.inspectorTab.value,'files')
 assert.equal(s.inspectedRun.value.runId,'older')
 assert.equal(s.inspectedFiles.value[0].id,'older-file')
 assert.deepEqual(calls.at(-1),[7,'owned','older'])
})
test('late inspector data from a previous session cannot populate the new session',async()=>{
 let finish
 const {s}=page({getMessages:async(id,sid)=>[{id:1,runId:sid+'-run',role:'assistant',createTime:'2026-11-12T12:00:00Z'}],getProgress:async()=>[],getFiles:async(id,sid,run)=>sid==='old'&&run?new Promise(resolve=>finish=resolve):[]})
 await s.select(session('old'))
 const loading=s.openInspector('files',s.messages.value[0])
 await s.select(session('new'))
 finish([{id:'old-private-file',name:'private',sizeBytes:1,kind:'ARTIFACT'}]);await loading
 assert.equal(s.inspectedRun.value.runId,'new-run')
 assert.equal(s.inspectedFiles.value.length,0)
 assert.equal(s.runFiles.value['old-run'],undefined)
})
test('selecting the current history row closes history without clearing its draft',async()=>{
 let loads=0
 const {s}=page({getMessages:async()=>{loads++;return []}})
 await s.select(session('same'));s.input.value='unsent draft';s.historyVisible.value=true
 await s.chooseSession(session('same'))
 assert.equal(s.historyVisible.value,false)
 assert.equal(s.input.value,'unsent draft')
 assert.equal(loads,1)
})
test('history refresh failure does not invalidate a loaded chat',async()=>{
 const {s}=page({getMessages:async()=>[],getSessions:async()=>{throw Error('offline')}})
 await s.select(session('owned'));await s.loadSessions()
 assert.equal(s.failed.value,false)
 assert.ok(s.historyError.value.includes('无法加载'))
 assert.equal(s.current.value.sessionId,'owned')
})
test('the file inspector cannot request files without list permission',async()=>{
 let calls=0
 const {s}=page({getMessages:async()=>[],getFiles:async()=>{calls++;return []}},()=>false)
 await s.select(session('owned'));await s.openInspector('files')
 assert.equal(s.inspectorOpen.value,false)
 assert.equal(calls,0)
})

test('stream updates preserve reading position until returning to latest', async () => {
 const {s}=page({})
 const positions=[]
 s.thread.value={scrollHeight:2000,scrollTop:400,clientHeight:500,scrollTo:({top})=>positions.push(top)}
 s.onThreadScroll()
 await s.bottom()
 assert.equal(positions.length,0)
 assert.equal(s.unseenChanges.value,true)
 await s.bottom(true)
 assert.deepEqual(positions,[2000])
 assert.equal(s.unseenChanges.value,false)
})
test('stored refresh retains older history and replaces completed live turn', () => {
 const {s}=page({})
 s.messages.value=[{id:1,content:'older'},{id:10,content:'partial'},{id:-1,content:'optimistic'}]
 s.mergeStored([{id:10,content:'finished'},{id:11,content:'new'}])
 assert.deepEqual(Array.from(s.messages.value,row=>[row.id,row.content]),[[1,'older'],[10,'finished'],[11,'new']])
})

test('刷新后订阅运行中的消息，不重复提交或新增气泡', async () => {
  let finished = false
  let resumed = 0
  const { s } = page({
    getMessages: async () => {
      const reply = { id: 2, runId: 'r', role: 'assistant', content: '', status: 'RUNNING' }
      if (finished) Object.assign(reply, { content: '结果', status: 'SUCCEEDED' })
      return [{ id: 1, runId: 'r', role: 'user', content: '输入', status: 'SUCCEEDED' }, reply]
    },
    invokeStream: async () => assert.fail('不应重复提交'),
    resumeRun: async (code, id, emit) => {
      assert.equal(id, 'r')
      resumed++
      finished = true
      emit({ type: 'RUN_FINISHED', rootRunId: id, runId: id, sequence: 1, text: '结果' })
    },
  })
  await s.select(session('chat-session'))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(resumed, 1)
  assert.equal(s.messages.value.length, 2)
  assert.equal(s.messages.value[1].content, '结果')
  assert.equal(s.sending.value, false)
})

test('排队时刷新只恢复自己的回执，允许在首条消息落库前停止任务', async () => {
  const saved = new Map()
  const storage = {
    setItem: (key, value) => saved.set(key, value),
    getItem: key => saved.get(key),
    removeItem: key => saved.delete(key),
  }
  let finish, resume, stopped, submissions = 0
  const job = { runId: 'job-1', sessionId: 'queued', status: 'QUEUED', queuePosition: 4 }
  const api = {
    getSessions: async () => [session('newer'), session('queued')],
    getMessages: async () => [],
    jobStatus: async () => job,
    invokeStream: async (_code, _input, _session, _emit, _signal, _attachments, accepted, _retry, onStatus) => {
      submissions++
      accepted(job.runId)
      onStatus(job)
      await new Promise(resolve => { finish = resolve })
    },
    resumeRun: async (_code, id, emit) => {
      assert.equal(id, job.runId)
      await new Promise(resolve => { resume = () => {
        emit(progress('ERROR', 1, { runId: id, rootRunId: id, text: '已停止', status: 'CANCELLED' }))
        resolve()
      } })
    },
    stopJob: async (_code, id) => { stopped = id; resume() },
  }
  const first = page(api, () => true, storage)
  await first.s.select(session('queued'))
  first.s.input.value = '不可缓存的用户消息'
  const sending = first.s.send()
  await new Promise(setImmediate)
  assert.equal(first.s.messages.value.at(-1).status, 'QUEUED')
  assert.match(first.s.phase.value, /第 4 位/)
  assert.deepEqual([...saved.values()], [job.runId])
  first.unmount()
  finish()
  await sending
  const stranger = page(api, () => true, storage, 7)
  await stranger.s.loadSessions()
  assert.equal(stranger.s.current.value.sessionId, 'newer')
  assert.equal(stranger.s.liveRunId.value, '')
  const restored = page(api, () => true, storage)
  await restored.s.loadSessions()
  await new Promise(setImmediate)
  assert.equal(restored.s.current.value.sessionId, 'queued')
  assert.equal(restored.s.liveRunId.value, 'job-1')
  await restored.s.stop()
  await new Promise(setImmediate)
  assert.equal(stopped, 'job-1')
  assert.equal(restored.s.sending.value, false)
  assert.equal(submissions, 1)
  assert.equal(saved.size, 0)
})

test('expired queued receipt is removed without blocking the conversation', async () => {
  const saved = new Map([['iceeboot:agent-job:1:7:queued', 'expired']])
  const storage = { getItem: key => saved.get(key), removeItem: key => saved.delete(key) }
  const { s } = page({
    getMessages: async () => [],
    jobStatus: async () => { throw Object.assign(new Error('回执已过期'), { status: 404 }) },
  }, () => true, storage)
  await s.select(session('queued'))
  assert.equal(s.failed.value, false)
  assert.equal(saved.size, 0)
  assert.equal(s.sending.value, false)
})

// 模拟页面重载时仅有提交回执，尚无对话消息。
function queuedReceipt() {
  const saved = new Map([['iceeboot:agent-job:1:7:queued', 'job-1']])
  const storage = { getItem: key => saved.get(key), removeItem: key => saved.delete(key) }
  return { saved, storage, job: { runId: 'job-1', sessionId: 'queued', lastSequence: 1 } }
}

test('排队期间已失败、超时或取消，刷新后显示结果并清除回执，不再订阅', async () => {
  for (const [status, error, expected] of [['FAILED', '登录已过期', '登录已过期'], ['TIMED_OUT', '排队超时', '排队超时'], ['CANCELLED', null, '已取消']]) {
    const { saved, storage, job } = queuedReceipt()
    let resumed = 0
    const { s } = page({
      getMessages: async () => [],
      jobStatus: async () => ({ ...job, status, error }),
      resumeRun: async () => { resumed++ },
    }, () => true, storage)
    await s.select(session('queued'))
    assert.equal(s.streamError.value, expected)
    assert.equal(s.composerError.value, expected)
    assert.equal(s.messages.value.length, 0)
    assert.equal(s.sending.value, false)
    assert.equal(saved.size, 0)
    assert.equal(resumed, 0)
  }
})

test('轮询发现排队任务已终止时保留失败原因，释放输入框', async () => {
  const { saved, storage, job } = queuedReceipt()
  const timers = []
  let status = 'QUEUED'
  const { s } = page({
    getMessages: async () => [],
    jobStatus: async () => ({ ...job, status, error: '队列等待超时' }),
  }, () => true, storage, 1, fn => timers.push(fn))
  await s.select(session('queued'))
  assert.equal(s.messages.value.at(-1).status, 'QUEUED')
  status = 'TIMED_OUT'
  await timers.shift()()
  assert.equal(s.streamError.value, '队列等待超时')
  assert.equal(s.messages.value.length, 0)
  assert.equal(timers.length, 0)
  assert.equal(saved.size, 0)
})

test('切换会话后迟到的终态不污染新会话，也不消费旧回执', async () => {
  const { saved, storage, job } = queuedReceipt()
  let finish
  const { s } = page({
    getMessages: async () => [],
    jobStatus: () => new Promise(resolve => { finish = resolve }),
  }, () => true, storage)
  const loading = s.select(session('queued'))
  await new Promise(setImmediate)
  await s.select(session('other'))
  finish({ ...job, status: 'FAILED', error: '旧会话失败' })
  await loading
  assert.equal(s.streamError.value, '')
  assert.equal(saved.size, 1)
  assert.equal(s.current.value.sessionId, 'other')
})

test('消息列表与完成回执发生竞态时，优先显示已返回的最终答案', async () => {
  const { saved, storage, job } = queuedReceipt()
  const { s } = page({
    getMessages: async () => [],
    jobStatus: async () => ({ ...job, status: 'SUCCEEDED', output: '执行成功' }),
  }, () => true, storage)
  await s.select(session('queued'))
  assert.equal(s.messages.value.at(-1).content, '执行成功')
  assert.equal(s.streamError.value, '')
  assert.equal(saved.size, 0)
})

// 子任务的人工协作由根任务收件，收到请求后仍保持原流直到完成。
test('waiting phase targets the root conversation and leaves the subscription open', async () => {
  let unblock, waiting
  const received = new Promise(resolve => { waiting = resolve })
  const gate = new Promise(resolve => { unblock = resolve })
  const { s } = page({
    getMessages: async () => [],
    invokeStream: async (_code, _text, _session, emit, _signal, _files, accept) => {
      accept('root')
      emit({ type: 'PHASE', status: 'WAITING_HUMAN', sequence: 1, runId: 'child', parentRunId: 'root', rootRunId: 'root',
        title: '等待用户答复', text: '是否继续', callId: 'id', toolName: 'ask_human' })
      waiting()
      await gate
      emit({ type: 'RUN_FINISHED', status: 'SUCCEEDED', sequence: 2, runId: 'root', rootRunId: 'root', text: '已完成' })
    },
  })
  await s.select(session('current'))
  s.input.value = '查询'
  const request = s.send()
  await received
  assert.equal(s.interactionRun.value, 'root')
  assert.equal(s.interactionSignal.value, 1)
  assert.equal(s.sending.value, true)
  unblock()
  await request
  assert.equal(s.sending.value, false)
  assert.equal(s.interactionRun.value, '')
})


// @author CodeIcee
test('挂起后切换会话只释放读者，回到原任务后再排队且不重发输入', async () => {
  const savedReply = { id: 2, runId: 'r', role: 'assistant', content: '', status: 'WAITING_HUMAN' }
  let resumes = 0
  let posts = 0
  let stops = 0
  let detached = 0
  let finish
  const { s } = page({
    getMessages: async (_, id) => {
      if (id === 'a') return [{ ...savedReply }]
      return []
    },
    stopJob: async () => { stops++ },
    invokeStream: async () => { posts++ },
    resumeRun: async (code, id, emit, signal, _reconnect, status) => {
      assert.equal(code, 'chat')
      assert.equal(id, 'r')
      resumes++
      status({ runId: id, sessionId: 'a', status: 'WAITING_HUMAN' })
      if (resumes === 1) {
        await new Promise(resolve => signal.addEventListener('abort', () => { detached++; resolve() }))
        emit({ type: 'ERROR', text: '旧订阅', status: 'FAILED' })
        return
      }
      status({ runId: id, sessionId: 'a', status: 'QUEUED' })
      await new Promise(resolve => { finish = resolve })
      savedReply.status = 'SUCCEEDED'
      savedReply.content = '完成'
      emit({ type: 'RUN_FINISHED', sequence: 2, rootRunId: id, runId: id, text: savedReply.content })
    },
  })
  await s.select(session('a'))
  await new Promise(setImmediate)
  assert.equal(s.interactionRun.value, 'r')
  s.input.value = '禁止再次提交'
  await s.send()
  await s.chooseSession(session('b'))
  assert.equal(s.current.value.sessionId, 'b')
  assert.equal(s.streamError.value, '')
  assert.equal(detached, 1)
  await s.chooseSession(session('a'))
  await new Promise(setImmediate)
  assert.equal(s.messages.value.at(-1).status, 'QUEUED')
  finish()
  await new Promise(setImmediate)
  assert.equal(s.messages.value.at(-1).content, '完成')
  assert.equal(resumes, 2)
  assert.equal(posts, 0)
  assert.equal(stops, 0)
})


// 仅对有权限用户主动粘贴的截图进行上传，本地预览随卸载释放。
test('截图粘贴保留普通文本输入行为，屏蔽无权限上传', async () => {
  let calls = 0
  let blocked = 0
  let allowed = false
  const { s, unmount } = page({
    getMessages: async () => [],
    uploadFile: async (_, id, file) => {
      calls++
      assert.equal(id, 'photo')
      return { id: 'f', name: file.name, sizeBytes: file.size }
    },
  }, permission => permission !== 'ai:file:upload:api' || allowed)
  const photo = new File(['demo'], 'screenshot.png', { type: 'image/png' })
  const paste = text => s.pasteImage({ clipboardData: { files: [photo], getData: () => text },
    preventDefault: () => blocked++ })
  await s.select(session('photo'))
  await paste('')
  allowed = true
  await paste('文字')
  assert.equal(calls, 0)
  await paste('')
  assert.equal(calls, 1)
  assert.equal(blocked, 1)
  const url = s.pendingAttachments.value[0].previewUrl
  assert.match(url, /^blob:/)
  unmount()
  assert.equal(require('node:buffer').resolveObjectURL(url), undefined)
})

test('对话直接发送原始问题，不拦截斜杠或手动指定技能', async () => {
  const calls = []
  const { s } = page({
    getMessages: async () => [],
    invokeStream: async (...args) => {
      calls.push({ input: args[1], skills: args[9], plan: args[10] })
      args[6]('r-1')
      args[3](progress('RUN_FINISHED', 1, { status: 'SUCCEEDED', text: '完成' }))
    },
  }, code => code !== 'ai:agent:skills:api')
  await s.select(session('s1'))
  s.input.value = '/reports 里的数据请做成简报'
  await s.send()
  assert.deepEqual(calls, [{ input: '/reports 里的数据请做成简报', skills: undefined, plan: undefined }])
  const source = fs.readFileSync(__dirname + '/../src/pages/admin/agent-console/components/AgentConversation.vue', 'utf8')
  assert.doesNotMatch(source, /<TurnSkills\b|chooseSkill|availableSkills/)
})

test('继续未完成的计划时只提供原执行编号，技能由服务端恢复', async () => {
  const previous = { id: 5, role: 'assistant', status: 'FAILED', runId: 'previous', content: '' }
  let submission
  const { s } = page({
    getMessages: async () => [previous],
    getProgress: async () => [],
    invokeStream: async (...args) => {
      submission = { skills: args[9], plan: args[10] }
      args[3](progress('RUN_FINISHED', 1, { status: 'SUCCEEDED', text: '完成' }))
    },
  })
  await s.select(session('s1'))
  await s.continuePlan(previous)
  assert.deepEqual(submission, { skills: undefined, plan: 'previous' })
})

test('activity follows the chosen turn and location while files remain available in the panel', async () => {
 const rows = ['a', 'b'].map((runId, i) => ({ id:i + 1, runId, role:'assistant', status:'SUCCEEDED' }))
 const api = {getMessages:async()=>rows,getProgress:async()=>[]}
 const storage = new Map()
 const {s} = page(api, ()=>true, undefined, 1, undefined, storage)
 await s.select(session('owned'))
 await s.openInspector('activity', rows[0])
 s.setPlacement('inline')
 assert.equal(s.inlineRunId.value, '')
 assert.equal(s.inspectorOpen.value, false)
 s.toggleTrace(rows[0])
 assert.equal(s.inlineRunId.value, 'a')
 s.toggleTrace(rows[0])
 assert.equal(s.inlineRunId.value, '')
 s.toggleTrace(rows[1])
 await s.openInspector('files', rows[0])
 assert.equal(s.inlineRunId.value, 'b')
 assert.equal(s.inspectorTab.value, 'files')
 const reopened = page(api, ()=>true, undefined, 1, undefined, storage).s
 await reopened.select(session('owned'))
 assert.equal(reopened.placement.value, 'inline')
 assert.equal(reopened.inlineRunId.value, '')
 s.setPlacement('side')
 assert.equal(s.inlineRunId.value, '')
 assert.equal(s.inspectorOpen.value, true)
 assert.equal(s.inspectedRun.value.runId, 'b')
 s.toggleTrace(rows[1])
 assert.equal(s.inspectorOpen.value, false)
 s.toggleTrace(rows[0])
 assert.equal(s.inspectorOpen.value, true)
 assert.equal(s.inspectedRun.value.runId, 'a')
})

test('memory badges distinguish an actual write, a candidate and an empty background extraction', () => {
 const {s}=page({})
 const badges = message => [...s.receiptLabels(message)]
 assert.deepEqual(badges({role:'assistant',status:'SUCCEEDED',content:'我记住了'}),['NO_WRITE_RECEIPT'])
 assert.deepEqual(badges({memoryReceipts:['RECALL_EMPTY','RECALLED']}),['RECALLED'])
 assert.deepEqual(badges({memoryReceipts:['QUEUED'], extractionStatus:'PENDING'}),['QUEUED'])
 assert.deepEqual(badges({memoryReceipts:['QUEUED'], extractionStatus:'SUCCEEDED'}),['NO_ACTIVE_CHANGE'])
 assert.deepEqual(badges({memoryReceipts:['SAVED','QUEUED'], extractionStatus:'SUCCEEDED',extractionApplied:true,extractionPending:true}),['SAVED','PENDING_REVIEW'])
 assert.deepEqual(badges({memoryReceipts:['QUEUED'], extractionStatus:'FAILED'}),['EXTRACTION_FAILED'])
})

test('失败原因随执行编号显示，历史消息不复用新错误，也不重复显示输入区提示', async () => {
  const old = { id: 1, role: 'assistant', runId: 'old', status: 'FAILED', content: '' }
  const reply = { ...old, id: 2, runId: 'run1', content: 'partial' }
  let sent = false
  const { s } = page({
    getMessages: async () => sent ? [old, reply] : [old],
    getProgress: async () => [
      progress('ERROR', 1, { runId: 'child', rootRunId: 'old', parentRunId: 'old', text: 'child error' }),
      progress('ERROR', 2, { runId: 'old', rootRunId: 'old', text: '执行失败，请检查模型、工具和沙箱配置' }),
    ],
    invokeStream: async (code, text, id, emit) => {
      sent = true
      emit(progress('ERROR', 1, { status: 'FAILED', text: '暂时无法读取任务状态，请稍后重试' }))
    },
  })
  await s.select(session('one'))
  s.input.value = 'who'
  await s.send()
  assert.equal(s.composerError.value, '')
  assert.equal(s.failureReason(old), '')
  assert.equal(s.failureReason(reply), '暂时无法读取任务状态，请稍后重试')
  assert.equal(s.displayMessages.value[1].unfinished, true)
  assert.match(s.displayMessages.value[1].html, /partial/)
  sent = false
  await s.select(session('two'))
  assert.equal(s.failureReason(reply), '')
})

test('新请求在取得执行编号之前失败，提示留在输入区，不覆盖上一轮', async () => {
  const previous = { id: 4, role: 'assistant', runId: 'previous', status: 'TIMED_OUT', content: '' }
  const { s } = page({
    getMessages: async () => [previous],
    getProgress: async () => [progress('ERROR', 1, { runId: 'previous', rootRunId: 'previous', text: '队列等待超时' })],
    invokeStream: async () => { throw new Error('offline') },
  })
  await s.select(session('chat'))
  s.input.value = 'question'
  await s.send()
  assert.ok(s.composerError.value)
  assert.equal(s.failureReason(previous), '队列等待超时')
  assert.equal(s.input.value, 'question')
})
