# IceeBoot 管理台

**简体中文** · [English](README.en.md)

这是 IceeBoot 的 Vue 3 管理台。业务人员从工作台发起审批，管理员配置菜单、接口权限、外部渠道和智能体；开发者可以先用本地 Mock 熟悉同一套页面，再连接 Java 服务验证真实数据。

[本机演示](#mock-start) · [联调后端](#live-start) · [让 AI 配菜单](#ai-menu) · [智能体与沙箱](#sandbox-start) · [记忆、调度与审批](#console-workflows) · [项目使用手册](https://gitee.com/woshinibaba438cnmlgb/iceeboot-document/blob/main/README.md)

![IceeBoot 首页](docs/screenshots/home.png)

<a id="mock-start"></a>

## 在本机登录演示管理台

在前端仓库根目录运行以下命令。Node 版本须满足 `^20.19.0 || >=22.12.0`。

```bash
npm ci
npm run dev:mock
```

打开终端显示的 URL（默认 http://localhost:4396 ），点击「登录」，演示账号为 `admin`、密码为 `111111`。先看工作台，再到智能体或工作流管理体验。Mock 使用演示数据，部分编辑在刷新后会重置。真实云沙箱、支付和消息投递需要配置后端渠道。

![账号登录入口](docs/screenshots/login.png)

<a id="live-start"></a>

## 改用真实后端

1. 按[后端指南](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/README.md#database-setup)初始化专用 MySQL 开发库、配置 Redis，启动 Java 服务。
2. 停掉刚才启动的 Mock 服务，在前端 `.env.local` 配置如下变量，运行 `npm run dev`。这里的端口和服务前缀需与实际部署一致。
3. 用开发库中已启用的用户登录。在浏览器网络面板找到菜单请求 `GET /iceeboot/api/v1/menus/user`，核对左侧导航和当前角色。前端环境变量会进入浏览器，数据库密码和供应商 Key 留在后端。

```dotenv
VITE_APP_BASE_API=http://localhost:9000/iceeboot
VITE_USE_MOCK=false
```

![基础地址与菜单请求](docs/screenshots/frontend-api.png)

<a id="ai-menu"></a>

## 让 AI 帮你加一个业务菜单

真实模式下，后端根据登录账号返回菜单，前端从 [src/pages](src/pages) 加载对应的 Vue 文件。下例准备新增「系统管理 → 巡检记录」。把前后端两个仓库加入同一工作区，将下方的角色编码占位符替换为你在「角色管理」中为巡检人员创建的角色编码，再把这段需求交给 AI 编程助手。

```text
请先阅读两个仓库的 AGENTS.md，参考系统管理中的现有页面和后端动态权限配置，
为角色 <巡检人员的角色编码> 增加只读「巡检记录」页面。先列出文件、菜单和权限映射，再实现。

1. 父菜单是「系统管理」，路由名 InspectionRecords，路径 /admin/system/inspection-records。
   页面文件为 src/pages/admin/system/InspectionRecords.vue，组件名为 InspectionRecords。
2. 先检查后端是否已有巡检列表接口。如果没有，按同项目的分页接口约定新增。
   页面查看权限为 system:inspection:view，GET /v1/inspections 的接口权限为 system:inspection:list:api。
   前端从 src/api 封装 GET /api/v1/inspections，后端使用 @RequirePermission(dynamic = true)。
3. 按后端现有机制新增可重复执行的版本迁移，登记菜单、权限与目标角色关联。
   通过父菜单、路由名和权限编码查找记录。保留已有授权，只给指定角色授予上述只读能力。
   检查迁移是否已登记，更新接口权限目录与测试。
4. 同步前端 Mock 菜单、角色权限和列表数据，保证 dev:mock 也能演示。
   在本地开发库验证一次有权限账号和一次无权限账号，然后列出检查结果。
```

完成代码修改、应用迁移后，登录开发环境，在下面三个页面核对结果。

1. **系统管理 → 菜单管理。** 找到目标菜单，核对父菜单、菜单标题、路由名、路径和组件。组件名填 `InspectionRecords` 即可匹配 `src/pages/admin/system/InspectionRecords.vue`，大小写要一致，省略 `.vue`。下图以已有的「用户管理」为参照。添加巡检功能时，换成上面给出的路由名、路径与组件。

   ![菜单管理表单，核对路由名、页面路径和组件名](docs/screenshots/menu-editor.png)

2. **系统管理 → 权限管理。** 找到列表权限，类型选「接口」，核对权限编码、请求方法 `GET`、接口路径 `/v1/inspections`。下图以用户列表 `GET /v1/users` 和权限码 `system:user:list:api` 展示填写位置。巡检接口要换成自己的编码和 Controller 路径。

   ![权限管理的接口权限表单，分别填写权限编码、路径和请求方法](docs/screenshots/permission-editor.png)

3. **系统管理 → 角色管理。** 在目标角色行点「菜单」，勾选父菜单和页面，点「保存菜单」。

   ![角色菜单配置，选择目标角色能进入的菜单](docs/screenshots/role-menus.png)

   再点同一角色的「权限」，勾选查看和查询权限，点「保存权限」。重新登录目标角色账号，菜单应能打开并列出数据。另用未授权账号验证直接请求该接口会被拒绝。超级管理员具备全量权限，验收时也要用普通角色。

   ![角色管理的权限配置窗口，选中该角色可以执行的操作后保存](docs/screenshots/role-permissions.png)

| 遇到的问题 | 从哪里查起 |
| --- | --- |
| 左侧没有菜单 | 看 `GET /api/v1/menus/user` 是否返回该路由，以及当前角色是否有父菜单和页面授权。 |
| 点击菜单后是空白页 | 在控制台查找「未找到菜单组件」，核对组件名、大小写和文件位置。 |
| 能进入页面，查询被拒绝 | 核对当前角色的列表接口权限、HTTP 方法和路径模板。 |

后端迁移与验收步骤见 [后端菜单配置](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/README.md#ai-menu)。

<a id="sandbox-start"></a>

## 配置一个能处理文件的智能体

**版本要求**：按模板选择供应商需要后端包含 V036 迁移、前端包含供应商选择框。较早版本使用阿里云 E2B 连接。

| 顺序 | 在哪里操作 | 如何确认 |
| --- | --- | --- |
| 1. 连接模型 | 模型连接 → 新建，选择协议、模型 ID 和 Base URL，配置密钥 | 启用并测试。在真实环境会发起模型请求。 |
| 2. 登记运行环境 | 沙箱模板 → 新建，选阿里云 E2B 或 E2B 兼容服务，填该服务的模板 ID、存活时间并启用 | 列表显示正确的供应商。后端进程需要持有该供应商独立的地址、域名和密钥。 |
| 3. 配置智能体 | 在基础信息选择模型，开启沙箱并选模板，填写提示词，按需挂载技能、工具、MCP 或检索服务 | 保存草稿后执行「技能与环境预检」，确认工作区与技能依赖。 |
| 4. 发布和验证 | 保存并发布，打开新会话，上传一份示例 CSV，请智能体处理并交付结果 | 从执行记录查到运行 ID、模型与工具步骤，下载产物核对内容。 |

同一个后台可以给不同智能体分配不同供应商的模板。模板唯一编码供管理台引用，供应商模板 ID 则指向实际云端环境；更换模板后需为使用它的智能体重新发布。[后端连接变量](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/README.md#e2b-setup)

![模型连接表单](docs/screenshots/model-connection.png)

![供应商与沙箱模板表单](docs/screenshots/sandbox-template.png)

![将已登记的模板绑定到智能体](docs/screenshots/agent-sandbox.png)

<a id="console-workflows"></a>

## 记忆、调度与业务办理

**用户偏好属于谁？** 在「智能体 → 配置 → 长期记忆」定义当前智能体的专属画像字段和公共经验规则。独立的「通用画像」菜单统一配置字段策略，按用户查看值。跨智能体使用个人字段还需共享授权。[配置示例](https://gitee.com/woshinibaba438cnmlgb/iceeboot-document/blob/main/doc/ai/memory.md)

![按用户管理通用画像](docs/screenshots/profiles.png)

**定时执行。** 从智能体列表打开「定时任务」，选择已发布智能体、提示词、频率和时区。每次触发使用当时最新的发布版本；从触发历史查本次运行是否开始、跳过或失败。系统监控的「定时任务」用于已部署的 Java Job。[调度规则](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/docs/agent-schedules.md)

**审批办理。** 管理员从「流程设计」建立字段、条件分支、审批和发起角色，发布后用户从「发起审批」填写申请。「我的申请」跟踪状态，「我的审批」处理分配给当前角色的待办。

![定时任务管理](docs/screenshots/schedules.png)

![演示环境的报销模板](docs/screenshots/launch.png)

| 其他模块 | 操作入口与验收 |
| --- | --- |
| 文件与通知 | 三方管理配置 OSS、邮件与短信渠道。分别通过上传再下载、测试邮件和测试短信验证。 |
| 支付 | 支付配置选择渠道，支付记录按商户订单号查询收款与权益发放状态。 |
| 系统监控 | 查询日志、Redis 键和任务状态，接口文档可用于核对真实请求参数。 |
| 代码生成 | 在表单填写字段和输出选项，预览 Vue 或通用 Java 模板。联调前对齐分页、批量删除和后端权限。[生成器指南](https://gitee.com/woshinibaba438cnmlgb/iceeboot-document/blob/main/doc/generator/frontend-generator.md) |

### 验证跨会话记忆

先用一个已连接模型的文本智能体验证读写。这个例子只用聊天和数据库，可以关闭沙箱。在「配置 → 长期记忆 → 专属画像」启用提取，填写规则“当用户明确说明当前居住城市时记录”，添加文本字段 `city`，选择保留期限。保存策略并发布，然后按下面的顺序试一次。

![在画像策略中为 city 选择保留期限](docs/screenshots/retention-policy.png)

1. 用测试账号新建会话，发送“请记住，我住在杭州”。查看回复下的回执。“已写入长期记忆”表示服务端记录了写入。如果只看到“已提交后台提取”，等任务完成后再做下一步。
2. 同一账号、同一智能体再开一个会话，问“我住在哪个城市？”。检查回复、召回回执和本会话版本。如果看到“本轮未收到记忆写入回执”，回到上一轮核对字段、提取规则和已发布版本。
3. 管理员在智能体列表点击「用户记忆」，按账号、昵称或用户 ID 搜索，展开对应用户。列表每页 20 人，展开后才读取详情。开启「关联实体」并发布后，还可以分别记录“我的女儿小禾住在成都”和“我的女儿小禾也叫果果”，再按别名询问她的城市。

![聊天中的写入与召回回执，标题旁显示当前及新会话版本](docs/screenshots/conversation-receipts.png)

![在智能体的用户记忆中按人查看画像、实体关系和别名](docs/screenshots/user-entities.png)

图中使用本地演示数据。字段到期后从召回中排除；用户也可在对话中发送 `/correct city 苏州` 或 `/forget city`。公共经验经过审核后可晋升为知识草稿，经发布后参与该智能体的召回。

[前端开发与联调指南](docs/development.md)

## 前端架构

页面调用 `src/api` 提供的业务方法。真实模式通过统一请求层发送凭据、处理刷新和接口错误；支持演示的模块在 Mock 模式下切换到本地服务。页面可以沿用同一套表单、查询和分页逻辑。

```text
首页 / 登录 / 管理台页面
        │
        ├── Vue Router + Pinia     路由守卫、登录状态、菜单和操作权限
        └── src/api               按业务组织的方法和类型
              ├── src/utils/request.ts → Java REST API / SSE
              └── src/mock             → 演示服务与样例数据
```

| 路径 | 开发时从哪里入手 |
| --- | --- |
| [src/pages](src/pages) · [src/layouts](src/layouts) | 首页、后台布局和业务页面。审批页面位于 `src/pages/admin/workflow`。 |
| [src/components](src/components) · [src/styles](src/styles) | 共享表单、登录框、品牌动效和主题样式。动画支持系统的「减少动态效果」设置。 |
| [src/router](src/router) · [src/stores](src/stores) | 页面注册、导航守卫、当前用户和菜单状态。操作授权最终由后端校验。 |
| [src/api](src/api) · [src/types](src/types) | 后端路径、请求参数、响应类型与分页契约。 |
| [src/mock](src/mock) · [tests](tests) | 演示数据、与真实接口对应的行为，以及权限、分页、状态变化等回归用例。 |
| [src/locales](src/locales) | 中英文文案。表单提示、按钮和状态文案在这里维护。 |

## 验证与部署

| 命令 | 结果 |
| --- | --- |
| `npm run type-check` | 检查 TypeScript 和 Vue 模板类型。 |
| `sh scripts/verify.sh` | 执行业务与 Mock 测试、ESLint、类型检查和生产构建。 |
| `npm run build` / `npm run build:mock` | 分别生成联调版和演示版静态文件，输出目录为 `dist/`。 |
| `npm run preview` | 在本机预览上一次构建。 |

首页和后台共用文档地址。自托管文档时，可在构建环境设置 `VITE_DOCS_URL`，例如 `/document/index.html`。

未设置 `VITE_APP_BASE_API` 时，生产构建默认请求同源的 `/iceeboot`。学生 CRUD 示例默认使用 Mock；部署了配套接口后，设置 `VITE_STUDENT_EXAMPLE_API=true` 即可在真实模式使用。生产环境的控制台限制由 `VITE_CONSOLE_PROTECTION=true` 显式启用。

编辑角色授权时，管理账号需要当前角色的授权明细读取权限。保存前会读取 `GET /api/v1/role-menus/role/{roleId}/menus` 或 `GET /api/v1/role-permissions/role/{roleId}/permissions`，以保留树中不可见的授权。

生产构建前在部署环境设置 `VITE_APP_BASE_API`。静态服务器以 `dist/` 为站点根目录，Vue Router 使用 History 模式，直接刷新 `/admin/…` 时应回退到 `index.html`。如果与 API 共用域名，先匹配 API 的反向代理路径，再处理页面回退。

页面缺少菜单时，先确认账号角色及后端菜单授权。列表正常但按钮不可用时，再检查按钮对应的接口权限。修改接口时同步更新真实请求、Mock 服务和测试，尤其要核对权限过滤后的总数与分页。

配套服务的数据库初始化、环境变量和接口文档见 [IceeBoot 后端 README](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/README.md)。
