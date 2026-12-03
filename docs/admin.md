# 后台管理

后台管理页面位于：

```text
http://127.0.0.1:5175
```

## 后台架构与参考

本后台采用资源型运营控制台，而不是把所有功能平铺成一个页面。左侧只保留五个一级工作域：工作台、账户中心、发布中心、运营中心、系统中心；进入工作域后，主内容区提供二级页签、筛选工具栏、完整数据表、详情面板和动作区。摘要指标只用于定位，明细和可追溯操作始终保留在表格、详情和审计中。

信息架构和交互模式参考了以下开源项目的公开实现与文档，未复制其代码或品牌：

- [Ant Design Pro / ProLayout](https://github.com/ant-design/ant-design-pro) 与 [ProTable](https://procomponents.ant.design/components/table)：侧栏、页面容器、资源列表、筛选和详情动作区。
- [Tabler](https://github.com/tabler/tabler)：紧凑侧栏、状态语义、表格密度和响应式空态。
- [Grafana](https://github.com/grafana/grafana)：大屏时间窗口、运行趋势、聚合明细、数据新鲜度和从监控下钻运营资源。
- [React-admin](https://github.com/marmelab/react-admin)：resource/data provider/auth provider 的模块边界和权限驱动操作思路；实现采用 Vite + React + TypeScript/JSX，并由 Refine 提供资源、鉴权和权限边界。

当前主内容的完整信息范围如下：

- **工作台**：窗口摘要、每日 Agent/task 趋势、每日运行明细、最近账号和数据新鲜度。趋势和表格只消费 `/api/admin/overview` 返回的 `daily` 与 `recentUsers`，没有前端假数据。
- **账户中心**：账号列表包含联系方式、角色、状态、会话、消息、Agent 和最近登录；详情展开资料、管理员权限、Agent 授权投影、会话、最近运行和审计摘要。
- **发布中心**：Agent release 展示完整 identity、contract hash、声明 scopes、readiness、registry 版本和上线流程；产品列表展示依赖 release 的发布/就绪/registry 门禁，并提供合同草稿、审核、发布和暂停动作。
- **运营中心**：任务列表展示类型、阶段、Agent 版本、用户、创建/更新时间和失败原因；使用监控按窗口展示 Agent、产品、用户和任务状态的完整聚合表，成本/token 缺失时保持未知。
- **系统中心**：审计记录和脱敏模型/运行配置仍由服务端权限控制，所有写操作保留请求 ID 和审计事件。

后台管理系统前端位于独立的 `admin/` 工程。后台 token 只保存在当前标签会话的 `sessionStorage` 中，不复用 App 的 Keychain 登录态；关闭标签后需要重新登录。App 登录页不提供后台入口，后台也不提供返回 App 的入口。

后台入口为 `admin/index.html` → `admin/src/main.jsx`，由 `admin/src/app-shell.js` 挂载 React 并配置 Ant Design 的 React 19 渲染适配。固定侧栏按工作台、用户与权限、Agent 与产品、任务与监控、审计与系统分组，各模块提供独立路由和对应的详情、加载、失败和空态。账号、运营、发布和媒体检索的回归使用正式 React 页面，旧 DOM 路由、样式与页面模块已移除。

后台管理系统的后端接口仍在 `backend/` 中，通过 `/api/admin/*` 提供；不单独拆一个后台后端，避免重复鉴权、数据库连接和审计逻辑。

React 页面经 `platform.js` 发送请求。客户端校验 API 路径、附带请求编号，20 秒截止时间覆盖响应体读取。任务操作在确认框显示失败，重试沿用原幂等键。媒体控制保存需要服务端版本，缺失时停用保存。退出请求遇到网络错误时清除当前标签的登录状态，并提示服务端尚未确认撤销该会话。

本地开发默认代理到官方开发运行器使用的 `http://127.0.0.1:4391`。如果需要管理其他本地后端（例如仍运行在 `4390`）或 TestFlight 正在使用的线上后端，启动后台时显式指定：

```sh
MIAOXUN_ADMIN_API_TARGET=http://127.0.0.1:4390 npm run dev
# 或
MIAOXUN_ADMIN_API_TARGET=https://8.153.167.11 npm run dev
```

也可以直接使用固定脚本：

```sh
npm run dev:prod-api
```

Vite 代理必须开启 `changeOrigin`，否则本地后台代理 HTTPS 线上域名时可能出现 502。默认管理员只用于开发或生产环境的一次性初始化，初始化密码不能常驻服务器环境文件。

登录后的顶栏显示实际 API host，用于确认正在管理本机后端还是线上后端。后台登录调用 `POST /api/auth/login`，提交 `audience: "admin"`。服务端核验密码并锁定账号后，仅为有效且有后台授权的管理员签发会话。`/api/admin/*` 只接受后台会话。绝对有效期由 `ADMIN_SESSION_TTL_HOURS` 配置（默认 8 小时），连续 2 小时未请求后台 API 时需要重新登录。部署迁移 094 后，已有会话归为 `app`，后台需重新登录一次。普通 App 的登录请求保持原合同。账号不存在和密码错误返回同一提示，网络失败显式显示连接错误。

开发默认管理员：

```text
账号：admin
密码：使用后端环境变量 `DEFAULT_ADMIN_PASSWORD`
显示名：妙讯管理员
```

完成数据库迁移后执行 `DEFAULT_ADMIN_ENABLED=true npm run admin:bootstrap` 创建或更新该账号；`db:migrate` 不再隐式创建管理员。

生产初始化流程见 [数据库说明](database.md#管理员)。生产环境禁止 `CREATE_FIRST_USER_AS_ADMIN=true` 和非空 `ADMIN_EMAILS`。

## 当前能力

- 概览：总用户数、24 小时活跃用户数、总会话数、今日消息、今日事件、今日 Agent 调用。
- 账号管理：创建账号、搜索筛选账号、启用/停用账号、设置管理员/普通用户、重置用户密码、撤销目标用户登录态。
- 账号详情：查看 AI ID、会话、最近事件、最近 Agent 调用，并编辑小站昵称、简介、社区和活动区域。
- Agent 授权：后台只能撤销用户已有的产品 entitlement；不能替用户启用 Agent。用户必须在 App 对已发布产品完成 consent，服务端再按产品依赖写入 `user_agents` 和 Agent 会话。
- Agent 发布中心：先从真实 registry 显式创建草稿，配置名称、简介、图形或受管图片头像；审核、发布和身份修订保持独立。完整操作、供应商密钥边界和图片发布顺序见 [代码 Agent 接入与上架](agent-onboarding.md)。
- Agent 注册：registry 与 release 列表 GET 均不创建草稿；运行 key、版本和权限来自代码，展示身份来自审核 release。产品发布且用户明确 consent 后才可使用，后台不代用户启用。
- 媒体检索：独立的运行诊断页面读取 Worker 可用性、队列、预算、最近运行和脱敏失败诊断；管理员可在服务端预算校验和审计保护下切换 Agent、Provider 调用和索引队列。页面不展示素材、查询内容或模型原文，也不使用前端示例数据。
- 媒体检索控制收到有效服务端版本后才可按字段提交。后台保留当前草稿的服务端版本，冲突时显示最新值可供重新载入，传输失败可在确认框用原编号重试。版本、预算校验、审计及回执在同一事务中完成。字段和状态见[媒体检索合同](media-retrieval-product-handoff.md#12-admin-api)。
- 使用监控按 7/30/90 天从 `agent_runs` 全量聚合运行次数、成功/失败、Token、成本和平均耗时。用户数按窗口内有关联账号的运行去重，用户排行按运行次数展示前 200 位。
- 任务运营：读取 `ai_tasks` 和 Agent workspace 的真实任务状态，按 Agent、用户、状态和时间窗口筛选；失败任务只允许在服务端确认合同仍有效后重试，运行中任务不会被强制重放，取消与重试均写入审计事件。
- 漫画逐帧任务仅在仍排队且所有画格均未派发时允许后台取消。取消与 App 共用状态转换，跳过待派发画格并写入带进度的事件。漫画任务没有后台重试操作。同一管理员对同一任务重放原编号时取得原版本回执。
- 产品发布：创建产品版本时必须提供完整产品 identity、平台和具体 `agent_release_id + agent_key + version + scopes` 依赖；提交/发布会重新校验 release 状态、就绪状态、identity 和合同哈希。用户启用产品必须显式同意声明权限，服务端原子写入 entitlement、`user_agents` 和 Agent 会话。
- 模型服务：只显示脱敏的 `NEW_API_*` 配置状态和实际 chat completions endpoint。当前后台不提供直接模型连通测试按钮，避免未确认的供应商调用和费用；需要测试时使用受控的后端运维流程。
- 事件流：读取 `usage_events`，包含登录、退出、消息和后台管理动作。
- Agent 调用记录：读取 `agent_runs`。

## 对应 API

```text
GET /api/admin/overview
GET /api/admin/operations/overview?days=7|30|90
GET /api/admin/users?page=1&pageSize=50&query=&status=&role=&sortBy=createdAt&sortOrder=desc
POST /api/admin/users
GET /api/admin/users/:userId
PATCH /api/admin/users/:userId/status
PATCH /api/admin/users/:userId/role
PATCH /api/admin/users/:userId/permissions
PATCH /api/admin/users/:userId/profile
POST /api/admin/users/:userId/revoke-sessions
PATCH /api/admin/users/:userId/agents/:agentId（仅撤销产品 entitlement；`enabled:true` 返回 `USER_CONSENT_REQUIRED`）
POST /api/admin/users/:userId/reset-password
GET /api/admin/events?page=1&pageSize=50&query=&sortBy=createdAt&sortOrder=desc
GET /api/admin/agent-runs?page=1&pageSize=50&query=&agentId=&userId=&status=&sortBy=createdAt&sortOrder=desc
GET /api/admin/agent-releases?page=1&pageSize=50&query=&status=&sortBy=updatedAt&sortOrder=desc
GET /api/admin/agent-releases/:id（release identity、readiness、状态历史、精确版本关联产品、App 目录诊断）
PATCH /api/admin/agent-releases/:id/identity
POST /api/admin/agent-releases/:id/review
POST /api/admin/agent-releases/:id/publish
GET /api/admin/products?page=1&pageSize=50&query=&status=&sortBy=updatedAt&sortOrder=desc
GET /api/admin/products/:id（产品依赖、状态历史、entitlement 状态汇总）
POST /api/admin/products
POST /api/admin/products/:id/submit
POST /api/admin/products/:id/publish
POST /api/admin/products/:id/pause
GET /api/admin/agent-usage?days=30
GET /api/admin/tasks?agentId=&userId=&status=&from=&to=&limit=
GET /api/admin/tasks/:taskId（AI task/workspace 状态元数据、状态事件或节点当前状态）
POST /api/admin/tasks/:taskId/retry
POST /api/admin/tasks/:taskId/cancel
GET /api/admin/monitoring?days=7|30|90
GET /api/admin/media-retrieval/overview
GET /api/admin/media-retrieval/runs?limit=
PATCH /api/admin/media-retrieval/controls
GET /api/admin/model-status
```

监控接口返回 `days`、`from`、`generatedAt`、`userCount` 和 `users` 排行。总数与排行在同一条 SQL 中使用相同窗口和非空账号条件，空窗口的 `userCount` 为 0。页面只在选中窗口成功返回后显示指标，读取失败可重试。

Web 浏览器 CI 从 React 构建产物验证总览与账号筛选、任务取消和原键重试、Agent 身份与审核发布、产品草稿与送审、监控窗口，以及检索控制和诊断。任务提交失败时可在确认框查看错误并用原编号重试。本地先构建管理台并安装 avatar-web 的 Chromium，测试命令见 `.github/workflows/quality.yml` 的 Web 浏览器任务。

登出接口：

```text
POST /api/auth/logout
```

这些接口都需要：

```text
Authorization: Bearer <token>
```

上述五个列表接口在传入 `page` 或 `pageSize` 时统一返回 `data: { items, total, page, pageSize }`。`query`、状态/角色/Agent/用户筛选和排序均在 PostgreSQL 查询中执行；`pageSize` 最大为 200。为兼容旧后台调用，不传分页参数时保留原数组响应，并接受 `limit` 作为 `pageSize` 的别名。

任务运营接口需要 `tasks:read`；任务取消和重试还需要 `tasks:write`。产品接口使用 `products:read` 和 `products:write`。监控和审计接口需要 `audit:read`。时间窗口只接受 7、30 或 90 天，成本和 Token 没有账单证据时返回 `null` 或“未知”，不使用估算值。

账号权限更新需要超级管理员，并在目标账号锁内核验角色。权限和对应的 `admin.user.permissions` 审计同事务提交，审计保留操作者、目标、权限及服务端请求 ID。管理员修改资料也在目标账号锁内检查修改权限。

任务列表和详情仅返回白名单运营元数据，不返回用户输入、目标正文、审批内容或供应商原始错误；失败仅显示格式受限的错误代码。`allowedOperations` 来自后端状态机，前端还校验 `tasks:write`：失败 AI task 可重试，排队/等待确认的 AI task 可取消，非终态 workspace 可申请取消，workspace 不提供后台重试。详情的 `eventKind` 区分 AI 状态事件与 workspace 节点当前状态，最多返回 200 条，超出时 `eventsTruncated=true`；节点快照不能当作历史时间线。

release 详情中的关联产品还需要 `products:read`，无权时 `productsVisible=false`，前端显示权限提示。三个新详情接口对非法 UUID 返回 400、未知记录返回 404；读取失败不回退列表快照或显示假空态。工作台及二级导航按独立资源权限裁剪，模块错误边界保留侧栏供切换和重试。

release 详情的 `catalogDiagnostics` 同样要求 `products:read`（接口本身仍要求 `agents:manage`），无权时为 `null`，不会额外读取或推断产品。`products[]` 包含精确 `productVersionId`；诊断返回 `checkedAt`、`sourceVersion`、`visible`（该 Agent 当前是否进入公开目录）、`selectedReleaseVisible`（所选 release 是否被目录采用）、`reasons[]` 和逐产品版本 `products[].reasons[]`。原因使用稳定 `code` 和可读 `message`，分别标明源码缺失/版本或权限过期、release 未发布、identity 不完整、产品未发布/合同失效、依赖 release/readiness/registry 门禁、目录采用其他产品版本以及身份冲突。目录判断复用 `/api/agents` 的产品合同与展示投影；读取目录 metadata 时显式关闭同步，不创建 registry/catalog、产品、授权或审计记录，也不调用供应商。内置管家继续按原目录身份发布规则诊断，不被改成必须依赖产品。

后台不能把“Agent release 已发布”当作 App 上架成功：详情显示当前目录诊断及每个关联产品的阻断原因。缺少或不完整的诊断合同显示“目录诊断不可用”；数据库读取失败保留详情错误和重试入口，不伪装为未发布。该诊断为多个只读查询组成的检查时刻快照，发布中的并发变化可通过刷新复核，不构成发布承诺。公开目录可见性、用户在 App 明确同意 `media:image:generate` 等权限、TestFlight 分发与实体设备验收分别核对。

当前源码的 release 列表与实际 registry GET 均只读；创建草稿为独立 POST。显式系统初始化的同步不扩展成普通 Agent 自动发布。产品改用结构化表单，支持草稿编辑、新增版本和精确版本详情；submit/publish/pause 必须提交 productVersionId，旧用户授权不会随发布自动升级。

用户授权生命周期：相同运行版本和权限声明下发布新的展示身份/产品版本，不会自动替换已有用户明确同意且仍可执行的精确版本；新源码版本、权限变化、release 撤回或产品暂停会使旧授权不可执行。用户可在 App 重新查看并明确同意当前产品的完整权限，由既有 `PATCH /api/me/agents/:agentId` 携带 `enabled:true`、精确 `productVersionId`、`grantedScopes` 和幂等键原位确认，不要求先移除 Agent。投影只聚合当前发布、依赖有效、合同和全部 scope 均与 consent 精确匹配的 entitlement；历史仍为 stored-enabled 但已失效的产品不贡献旧身份/权限，账本不会被静默升级。对同一产品明确同意新版本时，旧 enabled 版本在同一事务中停用；新版本不变更原会话 ID，后台也不能代用户确认。撤销可携带该用户已有的精确 `productVersionId`，仅撤销所选产品版本；没有明确版本且存在多个历史产品映射时仍返回歧义错误，不自动扩大撤权范围。

状态、角色、重置密码与撤销全部会话需要 `Idempotency-Key`（8–160 字符）。同一操作者、目标、动作和键的重试返回原回执。重试改变状态、角色或密码时返回 409。密码被后续操作更改时，旧重置键也返回 409。管理页保留失败确认并用原键重试，成功后重新读取账号。停用、改变角色、重置密码和撤销全部会话会在同一数据库事务中撤销目标的既有会话，并提交审计和回执。密码及其校验值只留在账号认证路径，回执的凭据代次为随机值。

2026-11-02 发布前依赖审计修复：后端锁定 Express 4.22.3、body-parser 1.20.9、qs 6.17.1 和 Zod 4.6.7。Zod 升级保持原有 API 默认与 PATCH 语义：avatar 初始化仍补齐内部版本，日记/相册 PATCH 不注入创建默认值，空 PATCH 仍拒绝；校验失败继续返回脱敏的 HTTP 400。压缩 JSON 验证覆盖正常输入、非法尾随数据、解压后超过 1MB 和失败后的继续服务。

空隔离库的 HTTP 验证顺序与 CI 一致：先执行当前全部迁移（本轮新增 049/050），再执行 `test:agent-publishing`，通过显式系统初始化建立默认妙讯管家发布合同，最后执行 `test:api-integration`。仅执行迁移后直接注册会明确返回 `AGENT_IDENTITY_CONTRACT_INCOMPLETE`，不能用注册时自动发布或授权 fallback 掩盖缺少的初始化。

## 保护规则

- 后端禁止管理员停用自己的当前账号。
- 后端禁止管理员移除自己的管理员权限。
- 后端禁止管理员通过撤销会话接口踢下线自己；当前管理员应使用“退出后台”。
- 后台重置密码会撤销目标用户已有登录会话。
- 后台管理动作会写入 `usage_events`，用于后续审计。

后台只展示和操作数据库真实记录。没有数据时显示空表，不使用模拟图表或前端假统计；概览数字来自 PostgreSQL 聚合查询。

已发布产品暂停或下架不会删除历史 entitlement；既有授权会按当前合同标记为不可用或需重新同意，新的推荐和启用会被服务端拒绝。新加入 `agents/` 的注册文件首次生成 draft release，必须完成 identity、就绪检查、审核和产品发布后才能进入 App。旧的直接 PATCH 目录上架入口已移除，避免绕过 release 合同。

## 妙讯管家模型状态

后台“服务配置”页面只读取脱敏的运行配置，不读取或展示明文密钥，也不提供直接供应商连通测试按钮。`GET /api/admin/model-status` 返回是否已配置、缺失的环境变量、模型名、provider 和最终请求 endpoint；真实消息链路仍通过受控的 Agent 会话触发并记录运行用量。

妙讯管家真实消息链路仍通过 `POST /api/threads/:threadId/messages` 触发。线程绑定 `agent_id = 'miaoxun-butler'` 时，后端会调用 `runAgent`，成功后在消息 metadata 和 `agent_runs` 中记录 provider 与 token 用量。

### 2026-11-02 自适应与运营动作验收

后台 shell 按视口固定高度，侧栏、主内容区和长表格分别滚动，表格横向滚动不扩大整页宽度。产品状态操作必须带精确 productVersionId；暂停会使对应授权 unavailable，恢复发布不代替用户重新 consent。审计顶栏刷新重新读取真实事件/运行列表并保留筛选。当前部署状态及桌面/窄屏、真实 HTTP 验收证据见 CURRENT。
