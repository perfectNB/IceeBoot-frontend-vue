# 管理台开发与联调

在仓库根目录运行 `npm ci`。用 `npm run dev:mock` 调整界面；要检查真实权限、版本和数据库写入，按 [README 的真实后端配置](../README.md) 启动前后端，使用同一开发账号复测。

## 从菜单走到 API

1. 在 `src/pages/admin` 实现页面，在路由注册表关联业务组件。菜单记录维护路径、组件名、父菜单与角色授权。菜单编辑和按钮权限的完整操作图见 [README](../README.md)。
2. 在 `src/api` 定义业务调用，按 `src/types` 的契约处理响应。普通请求、流式请求和令牌刷新共用 `src/utils/request.ts`。用普通角色测试页面入口、按钮和直接 API 请求。
3. 将可见文案同时写进 `src/locales/lang/zh-CN` 和 `src/locales/lang/en`。Mock 数据只放虚构的账号、画像和会话，便于截图、演示与自动化检查。

## 改动对话或记忆界面

| 用户动作 | 从哪里追踪 | 验证方法 |
| --- | --- | --- |
| 配置字段和保留期限 | `MemoryPolicyEditor.vue`、`MemoryRetentionSelect.vue`、`src/api/agentMemory.ts` | 分别选择长期、预设和自定义天数，保存后重新打开核对 |
| 从列表查看用户 | `HarnessAgents.vue`、`AgentUserMemories.vue`、`MemoryEntities.vue` | 搜索、翻页、快速切换两个用户；后返回的旧请求不能替换当前详情 |
| 从回复确认是否写入 | `AgentConversation.vue`、`src/api/agentConsole.ts`、`src/types/agent-console.ts` | 先看 SSE 实时回执，再重新打开会话核对持久化回执。后台提取成功后还要检查有没有生效修改或待审核候选 |
| 对照两个版本 | 配置页的已发布版本、会话对象的 `version` | 发布新版本后分别打开旧会话和新会话，核对标题与策略 |

上表的 Vue 组件位于 `src/pages/admin/agent-console` 或其 `components` 子目录。会话正文可以引用模型的承诺；状态标签需要使用服务端事件或任务结果。恢复历史时按同一轮的 `runId` 关联消息。关闭工作台或切换会话后应忽略旧轮询结果。

![在当前会话查看读写回执和发布版本](screenshots/conversation-receipts.png)

## 提交前验证

在前端仓库运行 `bash scripts/verify.sh`，依次执行 Node 测试、ESLint、类型检查和生产构建。修改记忆契约时，还要在后端运行同名验证脚本。联调时先用两个账号各写入不同的城市，再各自新开会话读取；管理员从用户记忆目录逐人核对。

![查看某个用户的已生效字段与关联实体](screenshots/user-entities.png)
