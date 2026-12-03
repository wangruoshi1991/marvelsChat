# 妙讯全项目分模块审查

2026-12-02，基线是 `main` 的 `b17581e`（PR #20 合并后）。审查分 14 个模块，全程只读：没有改代码，没有访问生产，没有调用付费接口，也没有在真机上运行。下面的置信度都来自读代码和仓库文档，需要真机、生产或数据库复现的地方单独标出。

生产运行的是冻结包，不是 `main`（见 F8）。所以这份审查描述的是 `main` 的状态：`main` 上已修好的问题线上未必有，线上的问题也未必能在 `main` 里看到。

编号规则：中危和高危按发现顺序统一编为 F1–F12，低危按模块列出。[上线准备清单](../plans/2026-12-01-launch-readiness.md)里已经记录的问题只引用、不重复编号。

## 结论

| 编号 | 级别 | 模块 | 问题 | 置信度 | 修复类型 |
| --- | --- | --- | --- | --- | --- |
| F8 | 高 | 5 运维 | 生产运行冻结包，账本 75 份迁移，`main` 已有 92 份，线上代码无法从 Git 重建 | 高 | 需单独授权的生产迁移 |
| F10 | 高 | 6 AI，9、11 补充 | 付费生成没有全站花费上限，注册不需要验证 | 中（生产开关来自文档） | 运维配置加代码 |
| F1 | 中 | 1 认证 | 登录按昵称也能匹配，可以让别人登不上 | 高 | 代码 |
| F2 | 中 | 1 认证 | 登录、注册限流只按"IP + 标识"计数，且只在进程内存里 | 高 | 代码加 Nginx |
| F3 | 中 | 2 存储 | 站点媒体没有容量配额，预签名 PUT 不限大小 | 高（未在 OSS 实测） | 代码 |
| F4 | 中 | 2 存储 | 公开动态和相册的原始照片、视频可能带拍摄位置 | 中（需真机确认） | 先验证 |
| F5 | 中 | 3 聊天 | 普通消息和好友申请不限流，群消息放大 50 倍 | 高 | 代码 |
| F6 | 中 | 3 聊天，10 补充 | 不能删除好友；好友可直接把人拉进群；好友可见内容无法收回 | 高 | 代码 |
| F7 | 中 | 4 数据库，5 更正 | 每 6 小时 dump，没有 WAL；本机明文 dump 保留 30 天 | 高 | 运维 |
| F9 | 中 | 5 运维 | systemd 单元没有资源上限和文件系统保护，又和 PostgreSQL 同机 | 高 | 部署配置 |
| F11 | 中 | 9 后台 | 管理员会话和 App 会话没有区别，有效期 30 天 | 高 | 代码加迁移 |
| F12 | 中 | 13 RN 其他页面 | AI ID 含手机号后 6 位，搜索绕过"隐藏 AI ID"并可枚举全部用户 | 高（生产格式待核对） | 代码加迁移 |

没有发现越权读写、账号接管、路径穿越或 SQL 注入。

## 建议处理顺序

1. **当天能做的运维动作：** 在后台"媒体检索"页填上每用户每日次数、每用户每月预算和全站每日预算（F10）。预算表来自迁移 027、028、034，在生产的 75 份之内；生产后台是沿用的旧制品，先确认那一版有这个页面。
2. **小改动、影响大：**
   - F10：3D 生成加全站每日上限；漫画生图在配置 `MEDIA_GENERATION_*` 前补每用户次数和全站费用上限。
   - F12：AI ID 只允许精确匹配并遵守 `show_ai_id`，LIKE 转义，搜索和扫码加限流。随机化 AI ID 需要迁移，可以第二步做。
   - F1：按标识类型分开查并固定优先级。
   - F2：Nginx 对 `/api/auth/*` 加 `limit_req`，后端加按 IP 总量和按账号跨 IP 的上限。
3. **F11：** 会话表加 audience，`/api/admin/*` 只接受短期的后台会话。
4. **F8：** 按 launch-readiness §4.2 先在预发布环境用生产副本跑通 `main`，再只部署从 tag 由 CI 构建的制品。需要单独授权。
5. **上线前与隐私政策（§1.5）、举报拉黑（§2.2）一起做：** F6、F4 的真机核对、隐私默认值（模块 11 低危）、F5。
6. **基础设施：** F9、F7、F3。

## 高危

### F8 生产运行的代码不是 `main`，差距在扩大

- **现状：**
  - 生产跑的是冻结包 `miaoxun-album-chat-compat-091-20261201-frozen`，数据库账本只有 75 份迁移（`docs/handoffs/CURRENT.md`「2026-12-01 相册后端生产切换」）。`main` 现在有 92 份（编号到 093，064 从未存在），比 launch-readiness 写成时（90 份，到 091）多了 092、093 两份。
  - 这个冻结包"沿用在用 Web 前端制品，完整历史源码暂未恢复"（`docs/handoffs/CURRENT.md`「2026-12-01 相册专项发布预检」），线上代码无法从任何 Git 提交重建。
- **后果：**
  - 这次审查看的都是 `main`。例如模块 10 的媒体检索依赖迁移 087、089、091，生产上并没有在运行，生产跑的是冻结包里的旧实现，那部分无法从 Git 审查。
  - 回滚只能靠保留的旧 runtime 目录。每多一次发布，下一次对齐的风险就更大。
- **方向：** launch-readiness §4.2 已经给出方案，这里只确认问题仍在、并在扩大。执行需要单独授权一次生产迁移。

### F10 付费生成没有全站花费上限，注册也不需要验证

- **现状：**
  - `docs/deployment.md:109` 和 `:680-690` 记录生产使用 `AVATAR_3D_ALLOWLIST=*`，从 2026-09-29 起对所有账号开放。3D 生成只有每个账号每天 3 次（`backend/src/avatar-3d-feature.js:9-38`），每次 200–420 分，没有全站每日或总额上限。每日 3 次本身无法绕过：事务里锁住用户行再按上海时区计数，用户也没有删除任务的接口（`backend/src/avatar-3d-repository.js:56-113`）。
  - 媒体检索有完整的预算机制：调用前预扣，检查每用户每日次数、每用户每月预算和全站每日预算（`backend/src/media-retrieval-budget-admin-repository.js:175-215`），后台可改（`admin/src/OperationsPages.jsx:620-650`）。但生产上这些值为空，`docs/deployment.md:109` 写的"无次数上限/费用上限"指的就是这一点。
  - 漫画生图 `POST /api/station/comic-diaries/:id/render-tasks` 没有限流（`backend/src/routes/comic-render-routes.js:14-17`）。换一个幂等键就为同一篇日记新建一个任务，每一格付费生成一张图（`backend/src/comic-render-repository.js:120-138`），没有每日次数、费用预算或并发限制。生产目前没有开启（`docs/handoffs/CURRENT.md`「漫画真实生图保持未验收」：没有授权调用或费用验证）。
  - LLM 路由只有按进程、按小时的内存限流：Agent 120/h（`backend/src/routes/message-routes.js:129-141`）、聊天 AI 20/10 min、漫画 30/h、站点 20/h、workspace 10/min。
  - 注册不需要邮箱或手机验证，也没有验证码；注册限流又只在内存里（F2），可以批量注册。
- **后果：** 每多一个账号就多一份每日额度，花费随账号数线性增长，没有上限兜底。Debug 包默认连生产（模块 8 低危），测试花费也混在里面。
- **方向：**
  - 媒体检索：在后台填上预算，属于运维操作。
  - 3D：需要改代码，加全站每日上限。
  - 漫画：配置 `MEDIA_GENERATION_*` 之前，先补每用户每日次数和全站费用上限。
  - 长期：注册加验证，限流持久化。
- **置信度：** 中。代码路径已确认，生产开关的状态来自文档，没有在线核实。

## 中危

### F1 用昵称占用别人的登录标识，可以让对方登不上

- **现状：** 登录查询是 `WHERE email = ? OR login_name = ? OR lower(display_name) = ? OR phone_number = ?`，带 `LIMIT 1`，没有 `ORDER BY`（`backend/src/repositories.js:82`）。昵称只和其他人的昵称比重名（`backend/src/station-profile-repository.js:209-216`，唯一索引 `uniq_users_display_name_lower`），不和登录名、邮箱、手机号比，注册时也一样（`backend/src/routes/auth-routes.js:81`）。
- **后果：** 任何用户都能把昵称改成 `admin`（默认管理员的登录名）或别人的邮箱、手机号。之后对方用这个标识登录，查询可能先返回攻击者那一行，正确密码也会失败。拿不到对方账号，因为密码校验的是返回的那一行。avatar 网页登录用的是同一个查询。
- **方向：** 按标识类型分开查，固定优先级（邮箱、手机号、登录名、昵称）；禁止把昵称设成邮箱或手机号格式，或设成已存在的登录名。

### F2 登录和注册限流只按"IP + 标识"计数，且只在进程内存里

- **现状：** 键是 `${req.ip}:${identifier}`（`backend/src/routes/auth-routes.js:24-30`），实现是内存 Map（`backend/src/rate-limit-service.js`）。avatar 网页登录另有一个 12 次 / 5 分钟的桶（`backend/src/routes/avatar-3d-routes.js:21-29`）。仓库里没有主站的 Nginx 配置，边缘层有没有 `limit_req` 无法确认。
- **后果：** 同一个 IP 换着账号试密码、多个 IP 一起猜同一个账号、同一个 IP 换邮箱无限注册，都不受限制。avatar 网页登录让同一账号的尝试次数翻倍。服务一重启计数就清零。密码策略只要求 8 位、有大小写字母。
- **方向：** 增加按 IP 的总量上限和按账号的跨 IP 上限；Nginx 对 `/api/auth/*` 和 `/api/avatar-3d/session` 加 `limit_req`（launch-readiness §3.8）；扩到多实例时把限流迁到 Redis。

### F3 站点媒体的存储用量没有上限

- **现状：**
  - 签发的 OSS PUT 预签名 URL 只签了 Content-Type，没有限制大小（`backend/src/oss-service.js:44-76`）。`upload-complete` 发现大小不符会拒绝，但对象已经留在 OSS 里。
  - 校验通过后，URL 在剩下的 10 分钟有效期内还能用，同一个 key 可以被换成更大的文件（`backend/src/routes/station-media-routes.js:156-216`），数据库里的大小和 etag 就和实际对象对不上了。
  - 站点媒体没有按用户的容量配额（聊天附件和自定义表情都有）。限流是每小时 120 次 `upload-url`，单个视频上限 250 MB，按正常客户端算一个账号每小时也能存约 30 GB。
  - 停在 `pending_upload` 的记录没有清理任务。
- **后果：** 加上 F2 的注册不限量，这是一个能直接推高 OSS 费用的入口。
- **方向：** 改用 OSS PostObject policy 的 `content-length-range`，或校验通过后让上传凭证失效；加按用户的容量和数量配额；定时清理超过 24 小时未完成的上传。
- **置信度：** 高，读代码得出，未在 OSS 上实测。

### F4 公开动态和相册里的原始照片、视频可能带着拍摄位置

- **现状：** 服务端对站点媒体不转码、不剥离元数据，原样返回给有权限查看的人（`backend/src/routes/station-media-routes.js:395-450`）。RN 端用 `react-native-image-picker`，`quality: 0.9`、`maxWidth: 2560`（`MiaoxunRN/src/services/stationMediaPicker.ts:22-35`）。iOS 重新编码时通常会丢掉 GPS，Android 是否保留没有核实；视频不转码，QuickTime/MP4 的位置元数据大概率还在。聊天图片、Agent 头像和自定义表情都经过 sharp 重新编码，元数据已去掉。
- **后果：** 动态默认公开（模块 11 低危），新用户的第一条带图动态就可能公开位置。
- **方向：** 先在 iOS 和 Android 真机各拍一张带定位的照片和一段视频，发到公开动态，再下载检查 EXIF 和 `©xyz`。有位置信息再决定在服务端还是上传前处理。
- **置信度：** 中，需要真机确认。

### F5 普通聊天消息和好友申请都没有限流

- **现状：**
  - `POST /api/threads/:threadId/messages` 只在 Agent 会话分支里调用 `enforceAgentMessageCreateLimit`（`backend/src/routes/message-routes.js:562, 718, 786`），普通私聊和群聊不限速。
  - 群里每发一条消息会给每个成员写一份副本并逐个推送（`backend/src/group-chat-repository.js:337-369`）。群上限 50 人，一条消息等于 50 行数据加 49 次推送。
  - 好友申请 `POST /api/social/friend-requests/:targetUserId` 没有限流（`backend/src/routes/social-routes.js:84-100`）。唯一约束只在待处理状态生效（`backend/src/social-repository.js:119-123`），被拒后可以立刻再发，每次都给对方生成一条通知。
- **后果：** 一个账号写个循环就能刷屏一个群，数据库和实时通道负载按 50 倍放大；被刷屏的人只能退群。
- **方向：** 按"用户 + 会话"和按用户总量分别限流（例如每分钟 30 条、每小时 600 条）；好友申请加每日上限和被拒后的冷却期。点赞、收藏也属于同一类（模块 11 低危）。

### F6 不能删除好友；好友可以不经同意把人拉进群；好友可见内容无法收回

- **现状：**
  - 后端没有删除好友的接口。`backend/src/social-repository.js` 唯一的 `DELETE` 只删 `follow` 关系（`:88-104`），RN 里也没有"删除好友"。
  - 建群和邀请时，被拉的好友直接成为群成员，不需要本人同意（`backend/src/group-chat-repository.js:28-66, 192-207`）。退群后对方随时可以再拉；建群限流是每小时 30 个。
  - 相册和动态的"好友可见"判断看 `social_relationships` 里是否有 `relation_type = 'friend'` 且 `status = 'active'` 的记录（`backend/src/station-library-repository.js:405-442`）。
- **后果：** 两个人一旦成为好友，这段关系就无法解除。被骚扰时既删不掉对方，也挡不住被反复拉进新群；对方也能一直看到你所有好友可见的相册、照片和动态。
- **方向：** 增加删除好友（把双向 friend 关系改为失效，现有代码各处都按 `status = 'active'` 检查，私聊、转发、通话和好友可见内容会自动失效）；增加拉黑；拉人进群改为邀请加确认，或允许设置"不允许被直接拉进群"。这几项和 launch-readiness §2.2 的举报拉黑都受 App Store 审核指南 1.2 约束，应该一起做。

### F7 备份最多丢 6 小时数据，本机明文 dump 保留 30 天

- **现状：**
  - 每 6 小时一次 `pg_dump`（`deploy/marvels-chat-database-backup.timer.example`），没有 WAL 归档和按时间点恢复。数据库和应用在同一台 ECS 上（`docs/deployment.md:606`）。
  - 本机明文 dump 保留 30 天（`scripts/backup-production-database.sh:118-121`），只有异地那份是加密的。已注销账号的数据在备份里最长还会保留 30 天。
  - 异地恢复演练做过：`docs/production-operations.md:8` 记录 2026-09-15 从 OSS 下载、解密并在隔离的 PostgreSQL 18 上恢复。按季度频率，下一次应在 2026-12-15 前完成。
- **后果：** 磁盘或 ECS 故障时，最坏丢掉最近 6 小时的聊天、注册和付费记录。
- **方向：** 按能接受的丢失时长决定是否开启 WAL 归档到 OSS 或缩短 dump 间隔；本机只保留最近几份 dump，或本机也加密；隐私政策写明备份保留期。
- **未核实：** 生产上备份定时任务现在是否在跑。

### F9 后端和 Worker 没有资源上限，又和 PostgreSQL 在同一台机器上

- **现状：**
  - API、AI Worker、媒体 Worker 的 systemd 单元只设了 `NoNewPrivileges` 和 `PrivateTmp`（`deploy/marvels-chat-backend.service.example`），没有 `MemoryMax`、`TasksMax`、`CPUQuota`、`ProtectSystem`、`ProtectHome`。CLIP 编码器单元有 `ProtectSystem=strict`，同样没有 `MemoryMax`。
  - 这些进程要解码用户上传的内容：sharp 在 3D 流程里最多处理 8000 万像素（`backend/src/avatar-3d-storage.js:274`），媒体 Worker 调 ffmpeg 抽帧（`backend/src/media-retrieval-media.js:151`）。ffmpeg 有超时，内存不受限。
- **后果：** 几张大图或几段视频就可能吃满内存，OOM killer 可能杀掉 PostgreSQL，所有服务一起中断。进程被攻破时，攻击者也能写系统里的其他目录。
- **方向：** 每个服务设 `MemoryHigh`/`MemoryMax` 和 `TasksMax`；用 `OOMScoreAdjust` 保护 PostgreSQL；加 `ProtectSystem=strict` 加 `ReadWritePaths`、`ProtectHome`、空的 `CapabilityBoundingSet=`、`RestrictAddressFamilies`。备份单元（`deploy/marvels-chat-database-backup.service.example`）就是现成的范本。

### F11 管理员会话和普通会话没有区别，有效期 30 天

- **现状：**
  - 后台登录走同一个 `/api/auth/login`，只多传 `audience: "admin"`（`admin/src/platform.js:107-116`）。`createSessionForUser` 只在登录那一刻检查 audience（`backend/src/repositories.js:210-231`），`auth_sessions` 没有 audience 字段，有效期和 App 一样是 `SESSION_TTL_DAYS=30`（`backend/src/config.js:272`），没有空闲超时。
- **后果：**
  - 后台令牌存在 sessionStorage，关掉标签页只清本地副本，服务端会话还能用 30 天。
  - 管理员只要在 App 里登录过，钥匙串里那个 30 天的令牌就能调用全部 `/api/admin/*`；这个令牌还可能随备份迁移到另一台设备（模块 7 低危）。
  - 后台没有 2FA 和 IP 白名单（launch-readiness §3.7），登录限流只在内存里（F2），管理员账号是全系统最值得攻击的凭证。
- **方向：** 会话表加 audience；`/api/admin/*` 只接受 admin audience 的会话，有效期缩短到几小时并加空闲超时。

### F12 AI ID 含手机号后 6 位，用户搜索可以绕过隐藏设置

- **现状：**
  - AI ID 是 6 位注册序号接手机号后 6 位（`backend/src/ai-id.js:14-27`）；邮箱注册的用户后 6 位是 sha256(邮箱) 对 10⁶ 取模。
  - AI ID 默认公开（`profile_visibility.show_ai_id DEFAULT TRUE`），主页、二维码 `miaoxun://ai/{aiId}` 和搜索结果里都会显示。
  - `searchPublicProfiles` 用 `lower(u.display_name) LIKE ? OR lower(p.nickname) LIKE ? OR u.ai_id LIKE ?` 加 `%输入%` 匹配（`backend/src/search-repository.js:94-115`），不看 `show_ai_id`；`%` 和 `_` 没有转义；查询最短 1 个字符（`backend/src/schemas.js:601-603`）；`/api/search/users` 和 `/api/scan/resolve` 都没有限流（`backend/src/routes/app-routes.js:417-440, 533-546`）。
- **后果：**
  - 知道一个人手机号后 6 位，就能搜出他的账号；看到别人的 AI ID，就等于看到他手机号的后 6 位。
  - 关掉"展示 AI ID"后，别人仍能用前缀逐位试 LIKE 查询，大约 60 次就能还原。
  - 按序号前缀逐个查询可以遍历所有活跃用户；没改默认设置的用户，还会暴露社区、活动区域和简介。
  - 前导 `%` 的 LIKE 全表扫描，每条结果再查一次主页，接口又不限流，可以被拿来制造数据库负载。
- **方向：** AI ID 改用随机值（已有用户需要一次迁移）；只允许精确匹配并遵守 `show_ai_id`；LIKE 转义并提高最短长度；搜索和扫码加按用户计数的持久化限流。
- **未核实：** 生产上 AI ID 的实际格式（冻结版本，见 F8）。

## 低危（按模块）

### 1 后端认证、会话、权限

- avatar 网页登录查不到用户时直接返回，没有用 dummy hash 拉平耗时，可以靠响应时间判断账号是否存在（`backend/src/avatar-3d-session.js:130-133`）。登录名本来公开，影响小。
- App 跳转网页时，App 的 bearer token 被直接写进 avatar cookie，网页上退出会把 App 会话也注销（`backend/src/avatar-3d-session.js:158-181, 213-221`）。
- `DELETE /api/account` 不区分角色（`backend/src/routes/account-routes.js:18-31`），唯一的超级管理员可以注销自己，之后只能用 `npm run admin:bootstrap` 恢复。
- `admin:bootstrap` 命中的账号会无条件提升为 `*`；重置密码时不注销已有会话，也不写审计（`backend/src/default-admin-bootstrap.js:33-85`）。只有运维会执行。
- 每个已认证请求都写一次 `last_used_at`（`backend/src/auth.js:103`）。
- WebSocket 没有限制单个用户的连接数（`backend/src/realtime-gateway.js`）。
- 后端没有用户自己改密码或找回密码的接口。

模块 1 原本把"audience 只在登录时检查"记为低危，模块 9 补充证据后升为 F11。

### 2 文件与存储

- 聊天"原图"模式原样保存 JPEG 及其 GPS（`backend/src/chat-attachment-service.js:235-239`）。界面已经提示"原图仅支持 JPEG，可能包含拍摄位置等照片信息"（`MiaoxunRN/src/features/messages/ChatPhotoAlbum.tsx:933`），这一条按已提示处理。
- 聊天附件全站只有 5 GB，每人 100 MB（`backend/src/chat-attachment-config.js:13-14`），大约 52 个账号就能占满，之后所有人上传都会收到 `CHAT_ATTACHMENT_GLOBAL_CAPACITY`。
- 每次上传聊天附件都拿同一把全局 advisory 锁，并在锁内对整张 `chat_attachments` 做 `sum`（`backend/src/chat-attachment-service.js:20-31, 326-334`），量起来以后要改成计数表。
- 3D 下载供应商结果时先查 DNS 再单独发请求（`backend/src/avatar-3d-storage.js:152-168, 319`），存在 DNS rebinding 窗口。URL 来自 Tripo 响应，风险低。
- Agent 头像先写磁盘再写数据库（`backend/src/agent-avatar-assets.js:63-66`），写库失败会留下孤立文件。只有管理员能触发。
- OSS 预签名用 V1（HMAC-SHA1），阿里云推荐 V4。

### 3 聊天与群组

- 私聊发送分两个事务，发送者副本先提交（`backend/src/routes/message-routes.js:951-967`，`backend/src/message-repository.js:232-248`）。中间失败时对方收不到，用同一个 `clientMessageId` 重试能补写；RN 重试会沿用原 id（模块 12），但失败消息只在内存里。
- 地图供应商的每用户限额是全局每分钟预算的一半（`backend/src/routes/chat-location-routes.js:15-22`），两个账号就能用完这一分钟的额度。
- 语音通话信令在进程内存里，配置禁止在 ICE 里写凭据（`backend/src/voice-call-config.js:1-16`），用不了需要账号密码的 TURN，蜂窝和对称 NAT 下很可能连不上。功能默认关闭，开启前要实测。
- 入群码预览会把群名返回给任何持码人。

### 4 数据库迁移与数据层

- 没有语句超时，API 连接池 `max: 10`（`backend/src/config.js:376`）；连接池和 `deploy/miaoxun-postgresql.conf` 都没设 `statement_timeout`、`idle_in_transaction_session_timeout`。
- CI 迁移回放用 `pgvector/pgvector:pg16`（`.github/workflows/quality.yml:89`），生产是 PostgreSQL 18。
- 每个迁移文件在一个事务里执行（`backend/src/migration-ledger.js:65-89`），不能用 `CREATE INDEX CONCURRENTLY`；080、083、085、086 都在 `chat_messages` 上建索引。
- `prepareSql` 把所有 `?` 都换成 `$n`（`backend/src/db.js:13-16`），包括字符串、注释和 JSONB 的 `?` 运算符。现在没有这种写法。
- `ROLLBACK` 失败时连接用普通 `release()` 放回池（`backend/src/db.js:96-101`），应为 `release(true)`。
- `/api/ready` 不需要登录也不限流，每次查 3 次数据库（`backend/src/routes/app-routes.js:102-117`，`backend/src/db.js:111-148`）。

### 5 运维与发布

- API 和两个 Worker 共用 `miaoxun-prod.env`，任何一个 Worker 被攻破，所有密钥都会泄露。
- Actions 按 tag 固定，包括第三方的 `android-actions/setup-android@v3`（`.github/workflows/quality.yml:279`）；CI 没有依赖审计和密钥扫描。
- CI 不构建 iOS。
- Docker 镜像 `chown -R node:node /app`（`backend/Dockerfile:36`），运行用户能改代码；存储目录没有挂卷。目前只用于 CI 启动检查。
- iOS Release 仍开着 `NSAllowsLocalNetworking`（`MiaoxunRN/ios/MiaoxunRN/Info.plist:37`）。

### 6 AI 与 Agent 运行时

- 用户把好友的聊天消息选作上下文时，内容会进入提示词发给模型供应商（`backend/src/ai-context.js`），对方不知情。隐私政策要写明（§1.5）。
- 管家的决策可以直接产生 workspace 并自动执行，只有站点草稿停在 `awaiting_confirmation`（`backend/src/butler-dispatch.js`，`backend/src/agent-workspace-service.js:327`）。被注入的上下文可以推高花费，受 workspace 每分钟 10 次限流约束。
- Agent 相关限流都在进程内存里，与 F2 同类。

### 7 RN 会话、状态与 API

- 登录令牌存钥匙串时没有传 `accessible`（`MiaoxunRN/src/services/tokenStore.ts:9`），react-native-keychain 10 默认 `AFTER_FIRST_UNLOCK`，不是 ThisDeviceOnly；草稿类记录用的是 `WHEN_UNLOCKED_THIS_DEVICE_ONLY`。30 天令牌会随加密备份恢复到另一台设备，删除 App 后重装会直接恢复登录（重装表现待真机验证）。
- 退出登录只清令牌和 3D 提交记录（`useMiaoxunSession.ts:101-118`），动态草稿、workspace 续写等按用户存放的记录留在钥匙串里。按 userId 隔离，不会串号。
- 服务端鉴权失败时直接 `socket.destroy()`（`backend/src/realtime-gateway.js:174-176`），客户端按 1/2/5/10 秒一直重连（`useRealtimeChannel.ts:155-172`，`sessionDefaults.ts:9`），不会触发会话过期。令牌在 `Sec-WebSocket-Protocol` 头里，Nginx 是否把它写进访问日志无法确认。
- 实时连接没有应用层心跳，切换网络后可能半开（§3.6），需要真机切 Wi‑Fi 和蜂窝验证。
- 退出时 `apiClient.logout(...).catch(() => undefined)`（`useMiaoxunSession.ts:1614`）吞掉错误，没网时服务端会话最长还能用 30 天；没有"退出所有设备"。

上面 RN 文件都在 `MiaoxunRN/src/` 下。

### 8 RN 原生层

- Debug 配置的 `MIAOXUN_API_BASE_URL` 也是生产地址（`MiaoxunRN/ios/MiaoxunRN.xcodeproj/project.pbxproj`，`docs/ios.md:87, 160` 写明是有意的）。调试时的账号、消息、上传和 3D 生成都进入生产。根源是没有 staging（§3.1）。
- Android 3D 查看器 WebView 开着 `allowUniversalAccessFromFileURLs`，令牌通过 `injectJavaScript` 注入（`MiaoxunRN/src/features/station/Avatar3DViewer.tsx:50-70, 232`）。导航和转义都有约束，只有查看器自身 JS 被攻破时才有风险；改用短期签名 URL 拉模型就不需要把令牌交给 WebView。
- Android 申请 `READ_MEDIA_IMAGES` 和 `ACCESS_MEDIA_LOCATION`，自建聊天相册没有用系统 Photo Picker，可能过不了 Google Play 的照片和视频权限政策。上架前再核对。
- Android Release `enableProguardInReleaseBuilds = false`（`MiaoxunRN/android/app/build.gradle:60`）。

### 9 后台管理前端

- 后台页面的安全响应头：`deploy/miaoxun-admin-location.nginx.example` 已配好严格 CSP（`script-src 'self'`、`frame-ancestors 'none'`）、HSTS、`X-Frame-Options: DENY`、`no-store` 和 COOP。需要只读核对生产是否用了这份配置，以及 `alias` 指向的 `/opt/projects/marvels-chat/app/admin/` 放的是 `dist` 构建产物还是源码。
- 前端 `accessControlProvider` 写死了资源到权限的对应（`admin/src/platform.js:141-150`），后端在 `requireAdmin` 里各写一份。不一致只会导致按钮显示但 403，或按钮被隐藏，不会越权。

### 10 相册与媒体检索

- 本地 CLIP 编码服务只监听回环地址（`backend/src/media-retrieval-clip-provider.js:29-37`），但 `/internal/clip/v1/*` 本身没有鉴权，单元也没有 `MemoryMax`。本机任何进程被攻破都能用它占满 CPU，与 F9 同类。
- `searchOwnedAlbumMediaMetadata` 用 `strpos(lower(normalize(...)))` 逐行扫描（`backend/src/media-text-search.js:18-28`）。范围限定在单个用户自己的媒体，相册很大时才有影响。

### 11 小站、漫画与 3D

- 隐私设置默认全部公开：`profile_visibility` 各开关默认 TRUE（`backend/database/004_profile_visibility.sql:3-11`）；动态可见范围后端默认 `public`（`backend/src/schemas.js:204`），App 新建动态也默认 `public`（`MiaoxunRN/src/features/station/useStationPostComposer.ts:59-61`）。相册和日记默认 private。上线前和隐私政策（§1.5）一起确定默认值。
- 点赞和收藏不限流，每次切换都对动态、作者 `users` 行和 `profile_visibility` 行加 `FOR UPDATE`，再写一条 `usage_events`（`backend/src/station-interaction-repository.js:17-96`）。热门动态的点赞会在作者行上排队。

### 12 RN 聊天

- 只有 Agent 消息按 Markdown 渲染（`MiaoxunRN/src/features/messages/ChatMessageItem.tsx:601`），`[文字](地址)` 只显示文字，点击后 `openLink` 校验格式就打开（`ChatMessageText.tsx:25-36`）。被注入的上下文可以让 Agent 输出伪装成"妙讯官方"的链接。建议打开前显示真实域名。
- 语音转文字走系统云端识别：iOS 没设 `requiresOnDeviceRecognition`，Android 没传 `EXTRA_PREFER_OFFLINE`，`NSSpeechRecognitionUsageDescription` 没有说明。需要写进隐私政策的第三方共享清单。
- 发送失败的消息只在内存里（`useMessageActions.ts:119-216`），App 被杀后丢失且没有提示。动态和 workspace 都存了提交记录，聊天没有。

### 13 RN 其他页面

除 F12 外没有新问题。

### 14 Web 工具与共享契约

- 生产环境变量文件在 `deploy/miaoxun-prod.env`（`scripts/check-launch-readiness.sh:159`），`.gitignore` 只忽略 `.env` 和 `backend/.env`，`git check-ignore deploy/miaoxun-prod.env` 返回未忽略。仓库是公开的（§3.7），在部署目录或本地副本上误执行 `git add -A` 就会公开所有密钥。建议加 `deploy/*.env`。已扫描当前跟踪文件，没有发现密钥；Git 历史没有扫描。

## 已在 launch-readiness 中、这里只引用

审查时核对过，下列现状都没变：

- 没有隐私政策、首次同意和第三方 AI 共享同意（§1.5，Apple 5.1.2(i)）。好友消息进入提示词、云端语音识别、备份保留期都需要写进去。
- 没有举报和拉黑（§2.2），与 F6 一起做。
- 没有预发布环境（§3.1）、崩溃上报（§3.2）、拨测和告警，备份单元没有 `OnFailure`（§3.3）。
- 生产 API 和 WebSocket 的 Nginx 配置不在仓库里，没有 ping 心跳（§3.6）。
- 仓库是公开的；后台没有 IP 白名单和二次验证（§3.7）。
- `main` 没有分支保护（§4.1），没有发布 tag（§4.3）。仓库设为私有和开启分支保护需要仓库所有者操作，当前账号没有 admin 权限。
- `PrivacyInfo.xcprivacy` 的 `NSPrivacyCollectedDataTypes` 为空（§4.4）；没有推送。

## 审查过程中的更正

- **F7：** 模块 4 曾写"完整的异地恢复还没演练过"，这是错的。2026-09-15 做过一次（`docs/production-operations.md:8`）；`docs/deployment.md` 里那几句说的是单次发布。
- **F10：** 模块 6 曾写媒体检索"没有费用上限"。代码里有预算机制，只是生产上没有设置。
- **模块 9 后台安全头：** 曾写"仓库里看不到"，实际 `deploy/miaoxun-admin-location.nginx.example` 已有，问题改为核对生产是否使用。
- **模块 2 原图 EXIF：** 界面已有提示，按已提示处理。

## 已确认没问题（摘要）

- **认证与权限：** PBKDF2-SHA256 31 万次迭代，`timingSafeEqual`；token 只存 sha256；生产禁止"首个注册即管理员"和 `ADMIN_EMAILS`，默认管理员密码至少 16 位。路由清点共 380 个，12 个不走统一 `authenticate`，都在预期内；68 个 `/api/admin` 路由都有权限检查。管理员账号变更要求幂等键、行锁和自我保护，审计同事务写入。
- **存储：** 本地路径拒绝 `..` 和越界；OSS key 由服务端生成；站点媒体和聊天附件的读取权限按归属、可见性和好友关系检查；上传有 MIME 白名单（无 SVG），聊天图片 sharp 重编码；删除走持久队列，删除前确认没有其他引用。
- **聊天与群组：** 每个用户有自己的线程副本，所有读写按本人过滤；私聊要求双向好友有效；群主、管理员、成员三级权限和撤回规则一致；入群码随机 token 只存哈希，24 小时过期；同一会话的发送、撤回、转发先拿同一把锁。
- **数据层：** 92 份迁移都在账本里记录 sha256，改动或删除已执行迁移会拒绝启动；迁移前拿 advisory 锁；所有拼进 SQL 的 `${…}` 都是常量或白名单，请求值一律参数化。数据库只监听 `127.0.0.1`，`scram-sha-256`。备份用只读角色导出，异地用离线公钥 CMS 加密。
- **运维：** 发布加固脚本把代码目录设为 root 所有，只开放存储目录；CI 只有 `contents: read`，不用 `pull_request_target`；Android Release 不用 debug 签名、关闭明文；IP 证书有续期 timer。生产环境变量样例默认关闭付费调用、3D、检索和默认管理员。
- **AI 运行时：** 每次执行调用 `assertCurrentAgentAccess`；上下文按 `user_id` 和授权范围过滤；图片和 `<selected_context>` 标注为数据；供应商地址要求 https 且不带凭据；任务结果未知时不自动重试，租约丢失后不重放供应商调用。
- **RN：** 服务地址必须是 origin；只有带令牌的 401 才过期会话；`updateToken` 重置同步状态，旧会话迟到的响应会被丢弃；有副作用的请求都带 Idempotency-Key。原生二进制请求只接受 `/api/` 路径、拒绝重定向、限制大小，临时文件 `FileProtectionType.complete` 并在启动时清空。聊天链接只放行 http/https，拒绝带 `@` 的主机；Markdown 图片只当链接，不加载远程图；文件附件只显示服务端提取的文本；地图走后端代理。
- **后台：** 令牌在 sessionStorage；每次 `check()` 通过 `/api/me` 重新拉权限；没有 `dangerouslySetInnerHTML`、`innerHTML`、`eval`；危险操作都有确认和 Idempotency-Key；涉及管理员角色的操作要求 `*`，不能降掉自己的 `*`。
- **媒体检索：** 开启必须带当前 consentVersion；每次调用模型前确认 epoch 和 CLIP 覆盖；提交结果前锁住候选并再核对；软删除和撤回同意由触发器删除向量（迁移 087、089、091）；付费调用都走 `reserveAndCall` 预扣。
- **小站与 3D：** 3D 每日次数在事务内锁用户行计数，不能靠删除绕过；修改类请求带 CSRF；点赞前检查可见性，不满足一律 404；漫画每格生成前重新核对快照哈希；站点文档是固定结构，不含 URL 或 HTML。
- **Web 工具与共享契约：** avatar-web cookie 为 `HttpOnly; Secure; SameSite=Strict; Path=/api/avatar-3d`，CSRF 双重提交加 Origin 校验（`backend/src/avatar-3d-session.js:43-118, 198-211`），页面 CSP `script-src 'self'`、`frame-ancestors 'none'`（`backend/src/avatar-3d-web-service.js:31-43`）。media-retrieval-web 令牌只在内存，动态内容经 `escapeHtml`。`shared/` 是唯一定义来源。`scripts/check-repository.sh` 用 `cmp` 比对内嵌 3D 查看器。`scripts/restore-production-database.sh` 只恢复到候选库并核对 SHA-256、迁移和基线。

## 还需要核对的地方

这些点读代码无法确认，修复或上线前需要分别验证：

- 生产：Nginx 是否使用后台安全头样例、`/api/auth/*` 有没有 `limit_req`、访问日志是否记录 `Sec-WebSocket-Protocol`；AI ID 的实际格式；备份定时任务是否在跑；媒体检索预算是否仍为空。都是只读核对。
- 真机：公开动态的照片和视频是否带位置（F4）；删除 App 重装后是否恢复登录；切换 Wi‑Fi 和蜂窝后实时消息是否停住。
- 上架：Google Play 照片和视频权限政策。
- 下一次季度恢复演练在 2026-12-15 前完成（F7）。
