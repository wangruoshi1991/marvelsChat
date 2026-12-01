# 妙讯部署说明

当前运行版本、数据库迁移、客户端配套及最近一次只读核验统一记录在[当前交接](handoffs/CURRENT.md)。本文保存部署方法和历史证据；带日期的发布章节只描述当时状态，不作为当前部署或恢复指令。

## 隔离本地启动前置

`backend/.env` 只能由操作者显式创建，已有文件不得被样例覆盖。隔离验证的顺序是
迁移一次性数据库、按需执行显式 bootstrap、确认 `/api/ready`，再启动后台或客户端。
`node scripts/miaoxun-development.mjs ios` 是独立的日常 iOS 构建入口，不依赖本地 API、
数据库或后台进程。AI Task Worker 以数据库心跳和最后一次成功轮询判断活性，媒体检索
Worker 以自身数据库心跳和索引成功轮询判断活性，两个 Worker 都不复用 API HTTP 探针。

历史合同6/040–043 的升级顺序、旧客户端兼容边界和恢复条件见[2026-10-21 配套发布准备](reviews/2026-10-21-contract6-release-preparation.md)。该发布曾于 2026-10-22 按交接记录切换到生产；本文的部署步骤仍是操作方法，当前运行版本和是否可发布只以[当前交接](handoffs/CURRENT.md)为准。当前工作区 046–048 尚未据此宣称生产已部署。

039先锁`agent_workspace_nodes`再锁`station_site_drafts`，而在线草稿读取会先读草稿再读节点；并发可能形成PostgreSQL死锁。迁移窗口须先让Nginx进入503维护、停止API与两个Worker并排空在途请求/事务，在迁移连接显式设定`lock_timeout`和`statement_timeout`；失败时保持维护并确认事务回滚。新来源与任务写入后优先前向修复，禁止旧代码接新库或旧dump覆盖新数据。

## 2026-10-13配套升级记录（历史）

正式API、AI Worker及媒体Worker统一运行 `agent-preview-20261013-02`，来源 `c04385eb2583cd710735648b0380a9a67cb28ba1`；38项迁移，合同 `aiTasks:1 / siteDocuments:2 / agentWorkspaces:2`。451文件摘要一致，三个服务同源运行且零重启，双Worker持续推进，非终态任务及未知回执均为0，公网health/ready200。固定iPhone17已原位安装配套1.0(46)；TestFlight 1.0(46)在App Store Connect显示“正在测试”，已关联既有内部/外部群组，可在真机更新。详见[Build46发布记录](reviews/2026-10-13-testflight-46.md)。

本轮维护窗口为11:10:04–11:10:44 CST。新的037停写恢复点实际恢复55表1125行，并在临时库验证038、重复执行和退回037；正式038保留54张旧业务表、身份授权和3条序列，提交结果账本回填0行。6份页面/3份当前副本/15动作及完整资源读取一致，没有重做页面迁移。升级后038在线同快照备份实际恢复56表1127行，owner/ACL/locale/schema/序列一致；临时恢复库已删除。

受限恢复资料位于 `/opt/projects/marvels-chat/backups/agent-preview-20261013-02/`，旧f10495d runtime已完整归档并解压核对后移出releases。038入口已开放，后续须保留新增任务和提交回执并优先同合同前向修复；不能只退旧代码或用037 dump覆盖新写入。备份角色对新账本的只读权限及实际导出探针通过，既有定时备份保持启用。本轮本机恢复不代替OSS/异地完整灾难恢复。

固定Simulator安装记录为 `~/Library/Application Support/MiaoxunDevelopment/76237d6f8986/builds/2026-10-13T03-11-38-877Z/build.json`，JS SHA256 `ff69255f0a587f693bd0b1a232f414d2e9f72194e63c410aaad418d0e1e42f80`。本轮服务器聚合证据位于 `~/Library/Application Support/MiaoxunReleasePreparations/paired-testflight46-20261013/production/`；日常入口见[固定iPhone17联调](local-development-preview.md)。完整素材设备链、连续触摸与真机录音仍按实际验收结果记录，不能由部署或上传成功代替。

## 此前发布基线（2026-10-12 AI任务升级，历史）

正式API、AI Task Worker及媒体Worker统一运行 `ai-tasks-20261012-01`，来源 `5cbc27c02ea44dbd9299bcd1c8408e3a1672a26a`；36项迁移、三个服务零重启、两类心跳持续推进，公网TLS health/ready200。415文件哈希与Linux依赖检查通过。固定iPhone17原妙讯已更新1.0(46)、正式HTTPS并沿用原登录；TestFlight仍为45，本轮未上传。

维护停写后生成的新dump已实际恢复验证：51表摘要一致，原应用角色与ACL有效，临时恢复库已删除；036保留50张旧非账本表。恢复资料位于 `/opt/projects/marvels-chat/backups/ai-tasks-20261012-01/`。旧02/03已内容核验归档，releases只保留当前版本；新写入发生后不能恢复旧dump或仅切回03，应优先同合同前向修复。

日常客户端不再使用另一套开发App/API/数据库，默认构建46及正式origin，见[固定iPhone17联调](local-development-preview.md)。旧本地服务停用、缓存和空QA清理、制品SHA及实际验证边界见[正式AI升级记录](reviews/2026-10-12-production-ai-upgrade.md)。本轮没有付费模型验收或Git推送；旧Build45的相册和建站明确要求更新。

## Runtime 制品来源约束

`node scripts/prepare-runtime-release.mjs <release-id>` 只允许在无未提交、无未跟踪文件的
Git 工作区执行。脚本从 `HEAD` 重建临时源码树，在该树内按锁文件安装依赖并完成两项生产
构建，再按明确白名单生成 runtime；工作区的 `admin/dist` 与 `avatar-web/dist` 不会被读取或删除。
`deploy/` 也只收录代码中逐项列出的 systemd、Nginx、数据库和环境
模板。脚本不会将 `.env*`、凭据、数据库、`node_modules`、本地 storage 或整个工作目录打包。
runtime 包含服务源码、迁移、顶层 Agent 定义与运行时 helpers（含专业分派`specialist-dispatch.js`）、明确枚举的共享合同、运维入口及生产加固脚本。Chinese-CLIP 部分包含编码器 HTTP 服务、依赖锁及 systemd 模板。模型权重与评测程序各自保存在制品之外。制品中的后端 `package.json` 保留 API、两个 Worker 和已随包运维命令，Agent 包描述保留 ESM 与注册器导出。
`release-manifest.json` 记录 `sourceHead`、`sourceTree`、固定构建命令及每个运行文件的
SHA-256，并明确 `includesWorkingTreeChanges=false`。

发布前必须先把经审查的修改提交为一个可定位的 Git revision，再生成制品；不能以 dirty
worktree、手工复制的 dist 或“HEAD 加本地修改”作为生产来源。`npm run test:release-package`
在隔离的临时 Git 仓库中覆盖成功路径、前端重新构建、敏感配置排除、来源 revision 和清单哈希，并在解包产物中加载当前 Agent 和后端入口以发现相对模块漏包。该测试复用开发目录的已安装后端依赖，不能证明生产依赖声明或 Linux 安装完整；正式发布还需在隔离的目标架构环境按真实后端锁文件执行干净的生产依赖安装与导入验证，并单独记录 Node/npm/OS/架构。当前 manifest 没有工具链版本字段，不能仅凭文件摘要宣称完整可复现构建。

055/056 和 UI-Agent 的配套发布、锁失败分支及客户端验收要求见 [2026-11-05 发布执行草稿](reviews/2026-11-05-ui-agent-release-plan.md)。该草稿和本节均不构成提交、生产变更或 TestFlight 上传授权。

## 此前发布基线（2026-10-10，历史）

当时runtime为 `/opt/projects/marvels-chat/releases/retrieval-visual-20261010-03/runtime`，
来源 `3b001b426518cd196ec17653738b117f23968987`。389文件哈希通过，干净来源制品SHA256
`e291d1006b640d9386bd288e0f129781af74c77f4073555c9985ff3de93cc805`。
Linux按锁文件安装依赖，官方registry审计0漏洞；Node22.22.1、ffmpeg、原有生产配置保留。
本轮迁移0 applied/35 unchanged，API/Worker同时切换，代码root只读，环境root:marvels0640。
本机/公网health与ready200，服务active/NRestarts0，最终Worker心跳1秒、媒体与索引owner orphan0。

03停写恢复点 `marvels_chat-20261010T055106Z.dump`，SHA256
`ad80df5f85afc6010b252fb8bcf32808ed1d6b953eb3733928df96196bbc4cf9`，459行TOC、校验通过；
异地备份任务Result=success。本轮没有完整恢复演练。02恢复点为
`marvels_chat-20261010T053436Z.dump`（SHA256
`f3396d34788963868b2b683f99387d517e5997f825861826dd5193b0450871a8`）；01恢复点见专项发布证据。

即时回滚为 `retrieval-visual-20261010-02/runtime`（来源2feaae1，制品SHA256
`806e858521e2b0256df1d28c817b8a97853109e48e5cfcd9733ecc45928ad311`）。
02与03数据库schema相同，故应用故障可停API/Worker写入、同步最新storage到02、用临时软链接原子替换app，
然后核验权限、启动两个服务并检查health/ready/Worker；不要仅切换一个进程或恢复旧storage覆盖新文件。
02保留已知的旧聊天摘要否定问题，回滚只用于03更严重的运行故障；优先前向修复。涉及数据损坏时应隔离调查并
恢复配套数据库与存储，不将dump盲目覆盖仍有新数据的生产库。

releases目录只留03与02。九个历史release连同依赖、源码、配置、storage和权限完整归档至
`/opt/projects/marvels-chat/backups/release-history-20261010`（约210MiB），root:root0700/归档0600；
每个归档经内容对比、可读性和SHA核验后才移除旧目录。旧schema制品须配套历史数据库恢复点，不能直接运行当前库。
备份、密钥、真实用户素材未清理，含独有提交的Git分支保留。范围见[清理审查](reviews/2026-10-10-redundancy-cleanup.md)。

生产公开素材与Simulator图片/视频回复闭环已验收，临时账号/token/OSS和测试设备已清理。
取证后五个服务器测试stage删除；最终证据归档为root-only
`backups/cleanup-20261010/retrieval-production-final-evidence.tar.gz`，SHA256
`f1aa33c81f57a9e709aefe11687c7e0b218e0d34e2566ed7a5af500734f0e1b3`，不含临时凭据。
相册Agent0.2.2、模型回归、失败及费用边界见[检索发布证据](agents/media-retrieval/release-evidence.md)。
2026-10-10已解除Apple协议与Distribution签名阻塞，使用现有Cloud Managed Apple Distribution导出并上传
TestFlight 1.0(45)，App Store Connect已显示“正在测试”，关联已有内部/外部测试群组。
移动端来源与当前代码一致、正式API origin及发布签名均已核验；来源SHA、上传日志和截图见
[Build45发布记录](reviews/2026-10-10-testflight-45.md)。上传仍有三项第三方framework dSYM警告，影响其崩溃符号化。
检索开发联调与本轮TestFlight更新为READY WITH CONDITIONS；完整移动端正式发布仍BLOCKED，
真机/Android、较大库与代表性视频、账单、恢复演练及独立复核仍需完成。

## 已核对的发布基线（2026-10-09，历史）

当前活动 runtime 为 `/opt/projects/marvels-chat/releases/album-assistant-20261009-01/runtime`，
来源提交 `a634fc45ba3551577598e337d44e682192b6ba95`。干净来源归档含 375 个文件，SHA-256 为
`95dae7c7e0362ff9ff2e3b3bf2f5431968489606c5d4f3d55258077d44543805`；服务器解包并安装 lockfile
生产依赖后执行 root 只读权限加固。生产依赖 `npm audit --omit=dev --audit-level=high`
使用官方 npm registry 检查为 0 漏洞；镜像站 audit endpoint 不兼容，不能将其 404 当作通过。

迁移 035 已在停写窗口应用，账本 35 项。升级回填涉及 17 条 `station_media_assets`，
`content_revision_at` 全部非空，并确认原 `updated_at` 值未被回填触发器改写。停写恢复点为
`marvels_chat-20261009T092124Z.dump`，SHA-256
`77246049bcff65647fe5b75810eafbf8f27bb26852212673994efb8c9b094a82`，`pg_restore --list` 为
455 项；私有 OSS 加密归档与 manifest 下载、解密校验后的明文 SHA 与本地 dump 一致。此处未做
完整隔离 PostgreSQL 恢复演练。

API、Worker、PostgreSQL 与备份 timer 均 active，服务重启计数为 0；本机及公网
`/api/health`、`/api/ready` 返回 200，ready 显示迁移 current，Worker 心跳可见。新环境文件保持
`root:marvels 0640`，已清空不兼容的新邮箱提权白名单与禁用的默认管理员密码，保留
`AVATAR_3D_ALLOWLIST=*`。媒体检索仍为 `limited_release`、无账号白名单/次数上限/费用上限，保留
瞬时限流和用户主动同意。没有读取生产用户媒体，也没有在本轮触发生产模型调用。

iOS Build 45 archive 成功，版本 `1.0 (45)`、Bundle ID `com.wangruoshi.miaoxun`、API origin 为
`https://8.153.167.11`。归档 JS 未发现 RN 构建期 `braces`、`micromatch`、Metro 依赖路径；但签名为
Development（`get-task-allow=true`）。`xcodebuild -exportArchive` 明确失败：缺少 `iOS Distribution`
证书，且日志提示 `PLA Update available`；TestFlight 未收到 Build 45。需要账号持有人确认并处理
Apple 待更新协议、提供/安装 Distribution 签名后重新归档或导出上传。完整上线验收仍未完成：生产对话
检索 E2E、held-out 大库质量、真机/Android 和完整恢复演练仍待补。

上一 runtime `media-retrieval-20261009-02` 是本次迁移前版本；较早 09:04 UTC 备份仍保留，不作本次
恢复点替代。032–034、limited-release 控制与公开素材检索证据见
[媒体检索发布记录](agents/media-retrieval/release-evidence.md)。

## 此前发布基线（2026-09-29，历史）

2026-09-29 只读核对：正式 runtime 仍为
`/opt/projects/marvels-chat/releases/app-integration-20260916-04/runtime`，数据库迁移账本有 31 项，
本机 `/api/health` 与 `/api/ready` 均返回 200。后端发布来源和限制见
[Build 43 后端发布记录](reviews/2026-09-16-production-and-testflight-43.md)；iOS TestFlight
`1.0 (44)` 的上传和测试群组状态见 [Build 44 发布记录](reviews/2026-09-18-testflight-44.md)。
后续账号级 3D 白名单变更记录在本文末尾。发布前仍需重新核对活动版本和服务状态，不能将
本文的日期性记录当成实时监控。

## 当前生产测试目标

TestFlight 只负责把 iOS App 分发给测试用户；登录、聊天、扫码解析、妙讯管家、通知、在线状态和定位名称解析都必须连接公网 HTTPS 后端。

当前后端要求 Node.js 22+ 和 PostgreSQL。阿里云生产测试环境由 ECS 上的
systemd 服务 `marvels-chat-backend` 直接运行 Node.js，数据库改为 ECS 本机 PostgreSQL，
缓存和文件分别使用 Tair / Redis 和 OSS。2026-08-04 只读核查时，线上 Node.js 为
`v22.22.1`，服务工作目录为 `/opt/projects/marvels-chat/app/backend`，环境文件为
`/opt/projects/marvels-chat/app/deploy/miaoxun-prod.env`，服务用户为 `marvels`。当前 release 的
代码和环境文件必须由 root 管理并对 `marvels` 只读；唯一允许应用用户写入的 release 子目录是
明确的数据目录 `backend/storage`。root 级 systemd 任务不得执行 `marvels` 可写的脚本。

仓库仍保留 `backend/Dockerfile` 和 `deploy/docker-compose.prod.yml`，CI 会构建镜像以
验证容器化产物，但当前生产进程不是 Docker 容器。切换运行方式必须作为独立运维变更，
不能在普通应用发布中混用两套命令。

当前阿里云资源：

```text
ECS：i-uf6ikxhmdl3az4qls99c，公网 IP 8.153.167.11，私网 IP 172.25.210.107
PostgreSQL：ECS 本机 127.0.0.1:5432，数据库 marvels_chat
Redis：r-uf6fvbi3bbux1cjwer.redis.rds.aliyuncs.com:6379
OSS Bucket：marvels-chat
```

PostgreSQL 只监听 ECS 回环地址，不开放安全组或公网端口。Redis 白名单只放行 ECS 私网 IP
`172.25.210.107`；当前应用尚未接入 Redis 运行时。

## 服务器目录

当前目录为：

```text
/opt/projects/marvels-chat
```

其中：

```text
/opt/projects/marvels-chat/app          # 当前发布文件
/opt/projects/marvels-chat/app/backend  # systemd WorkingDirectory
/opt/projects/marvels-chat/app/agents   # 后端运行时 Agent 定义
/opt/projects/marvels-chat/app/avatar-web/dist # 后端提供的 Avatar Web 静态产物
/opt/projects/marvels-chat/app/deploy/miaoxun-prod.env # systemd EnvironmentFile
```

真实 `miaoxun-prod.env` 只保存在服务器，不提交仓库。

## 管理台 Nginx 安全边界

生产 HTTPS `server` 中的 `/admin` 静态目录必须使用
[deploy/miaoxun-admin-location.nginx.example](../deploy/miaoxun-admin-location.nginx.example)
定义的两个 `location`。该配置将管理台限制为同源脚本、样式和 API 连接，禁止被第三方页面嵌入，
并为静态响应补齐 HSTS、`nosniff`、Referrer Policy、Permissions Policy 与 COOP。不要在另一个
`location` 中重复声明 `add_header`，否则 Nginx 的继承规则可能覆盖这些响应头。

该文件是待安装配置，不会由应用发布脚本自动改写系统 Nginx。安装前先比对实际 alias，随后执行：

```sh
sudo nginx -t
sudo systemctl reload nginx
curl --fail --silent --show-error --dump-header - --output /dev/null https://8.153.167.11/admin/
```

验收输出必须包含 `Content-Security-Policy`、`Strict-Transport-Security`、
`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy`、
`Permissions-Policy` 和 `Cross-Origin-Opener-Policy`；缺一项都不能把管理台标记为上线就绪。

## 必需环境变量

参考 [deploy/miaoxun-prod.env.example](../deploy/miaoxun-prod.env.example)。

必须设置：

- `HOST=127.0.0.1`：当前 systemd 进程只监听本机，由 Nginx 反向代理；不要直接暴露 Node 端口。
- `NODE_ENV=production`：启用生产错误隐藏和生产配置校验。
- `TRUST_PROXY_HOPS=1`：只信任最靠近后端的一层 Nginx 代理，以便登录限流和审计使用真实客户端 IP。
- `CORS_ORIGIN=https://8.153.167.11`：当前正式环境只允许 IP HTTPS 管理台 origin；不能设为 `true` 或多个 origin。域名可用后可显式切换为 `https://console.marvelschat.com`。
- `POSTGRES_HOST=127.0.0.1`、`POSTGRES_PORT=5432`、`POSTGRES_USER`、`POSTGRES_PASSWORD`、`POSTGRES_DATABASE`：ECS 自建 PostgreSQL 连接信息。数据库只监听回环地址，密码不得写入仓库。
- Tair / Redis 已作为预留基础设施开通，但当前代码没有运行时消费者，因此不写入应用环境变量；待 session、缓存、队列或限流正式接入后再补充明确配置。
- `OSS_REGION`、`OSS_BUCKET`、`OSS_ENDPOINT`、`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`：OSS 文件能力。AccessKey 后续应使用程序专用 RAM 用户。
- `NEW_API_BASE_URL`、`NEW_API_KEY`、`NEW_API_MODEL`：妙讯管家 AI 调用。
- `GEOCODING_PROVIDER=amap`、`AMAP_WEB_SERVICE_KEY`：定位坐标解析社区和活动区域。

## 发布与启动顺序

生产发布必须在明确的维护窗口内执行。移动端和管理台使用 IP HTTPS；数据库备份、安全开关、证书续期和 readiness 不得降级。不要直接覆盖当前目录后立即重启。

1. 冻结经验证的提交及制品，安装Linux锁文件依赖，验证哈希、配置与迁移的恢复边界；不覆盖当前运行目录。
2. Nginx HTTP/HTTPS进入维护，实际验证503与Retry-After。停止API、AI Task Worker和媒体Worker，确认在途连接/任务结束，再创建新的停写dump并验证SHA/TOC及隔离恢复。
3. 同步最新storage、受限env到新release，以明确的lock_timeout与statement_timeout执行待应用迁移；核验账本及旧业务数据。迁移失败保持维护，确认是否完整回滚。
4. 加固项目/release父目录和新runtime：父目录/代码为root不可被服务改写，env为root:marvels0640，只有storage由应用用户写入。原子切换app，启动同一制品的API与两个Worker。
5. 维护中检查health/ready、实际进程cwd、AI合同、任务摘要、Worker心跳及新表备份权限。验证通过后恢复Nginx并复核公网TLS和已有账号；不为冒烟新建生产测试账号或自动发起付费调用。
6. 配套客户端更新并核对Bundle、Build、origin、JS摘要和正常会话。TestFlight/真机上传另行明确；清理旧运行制品前验证受限归档和恢复关联。
7. 旧制品的严格迁移账本检查不能接受新增迁移，当前037来源f10495d也不能直接接038数据库。尚无新写入时可在维护中按已验证的匹配数据与制品受控恢复；已有新写入时保留任务、提交回执及用户数据，优先前向修复，不盲目恢复旧dump。

当前 systemd 运行方式的检查命令：

```sh
sudo systemctl status marvels-chat-backend --no-pager
sudo systemctl status postgresql@18-main --no-pager
sudo systemctl status marvels-chat-media-retrieval-worker --no-pager
sudo systemctl status marvels-chat-ai-task-worker --no-pager
sudo systemctl status marvels-chat-database-backup.timer --no-pager
sudo journalctl -u marvels-chat-backend -n 120 --no-pager
sudo journalctl -u marvels-chat-media-retrieval-worker -n 120 --no-pager
sudo journalctl -u marvels-chat-ai-task-worker -n 120 --no-pager
curl http://127.0.0.1:4390/api/health
curl --fail http://127.0.0.1:4390/api/ready
```

数据库备份 timer 必须同时具备 `/etc/marvels-chat/database-backup.env`、服务器公钥证书和
独立私有 OSS Bucket。它不复用业务 OSS 凭据；配置、部署、远端保留与恢复演练按
[生产数据库备份与恢复](database-backup.md) 执行。

systemd 单元应与 [deploy/marvels-chat-backend.service.example](../deploy/marvels-chat-backend.service.example)
保持一致，尤其是 `KillSignal=SIGTERM` 和 `TimeoutStopSec=90s`。后端收到终止信号后会先停止
HTTP/WebSocket 接入和 3D Job Runner，等待在途工作结束，再关闭数据库连接池；不要用 `SIGKILL`
作为常规重启方式。Docker Compose 同样保留 90 秒停止窗口。

媒体检索 worker 单元必须使用 `Restart=on-failure`、`StartLimitIntervalSec=300` 和
`StartLimitBurst=5`；Compose 使用 `on-failure:5`。达到限制后检查结构化日志中的
`errorCode`，修复数据库、DNS 或对象存储等明确依赖故障，再执行 `systemctl reset-failed`
和手动启动。不得通过提高重启上限掩盖持续故障，日志也不得输出连接地址或凭据。

迁移必须使用与systemd相同的受限数据库配置，并显式为迁移连接配置锁等待及语句超时；不能依赖node-postgres未显式读取的PGOPTIONS。本轮038与恢复证据见[配套发布记录](reviews/2026-10-13-testflight-46.md)。以下仅是维护中的服务检查/启停命令，不代替上面的停写备份与迁移验证步骤：

```sh
sudo systemctl stop marvels-chat-ai-task-worker marvels-chat-media-retrieval-worker marvels-chat-backend
# 完成停写备份、恢复验证、迁移、权限与同源切换后：
sudo systemctl start marvels-chat-backend marvels-chat-ai-task-worker marvels-chat-media-retrieval-worker
sudo systemctl status marvels-chat-database-backup.timer --no-pager
```

Docker API 在容器内绑定 `0.0.0.0`，宿主映射仍只在 `127.0.0.1:4390` 接收 Nginx 流量。Compose 启动时显式提供容器可达的 PostgreSQL 地址。启用相册检索的 systemd 部署使用同一宿主机的回环编码器。Compose 模板采用独立容器网络命名空间，直接使用模板时应保持检索关闭。

Docker API 容器使用 `/api/ready`。两个 Worker 分别使用本容器的进程号和健康回执，新进程启动时清除旧回执。AI Worker 在数据库检查成功，且 AI 任务与工作区两条队列均在执行或近期轮询成功时，向数据库登记就绪并更新容器回执。容器回执 75 秒过期，API 只采信最近 90 秒的数据库就绪记录。媒体 Worker 在成功轮询时更新回执，处理已领取任务期间由成功的数据库心跳续期，30 秒过期。

AI 任务每 30 秒尝试续租，同一领取最多一条续租查询。续租的客户端截止、连接池等待和 PostgreSQL 语句上限均为 5 秒。停机期间正在执行的任务可继续续租，执行结束会取消在途续租，超时会停止该领取的后续续租并记录 `AI_TASK_LEASE_RENEWAL_TIMEOUT`。续租拿到行锁后重新检查租约截止，过期任务转为 `interrupted` 并退出可领取队列。

`/api/health` 只检查进程存活；`/api/ready` 还会核对数据库连接、迁移文件、迁移账本和
历史校验和。账本缺失或存在待执行迁移时 readiness 返回 503 是预期行为，但完成迁移后
必须恢复为 200 才能结束维护窗口。

生产环境长期保持 `CREATE_FIRST_USER_AS_ADMIN=false`、空 `ADMIN_EMAILS` 和
`DEFAULT_ADMIN_ENABLED=false`。不要把初始化密码留在常驻环境文件中；管理员初始化应通过
单独、可审计的一次性流程完成。只有首次确实需要创建管理员时，才在迁移完成后临时注入
强密码并执行：

```sh
DEFAULT_ADMIN_ENABLED=true \
DEFAULT_ADMIN_PASSWORD='<至少 16 位的非占位强密码>' \
npm run admin:bootstrap
```

命令成功后立即清除这两个临时值。`db:migrate` 不创建管理员，也不执行账本外的结构修补。

## 线上冒烟测试

后端部署完成后需要至少验证以下链路：

```sh
curl http://127.0.0.1:4390/api/health
curl --fail http://127.0.0.1:4390/api/ready
curl --fail https://8.153.167.11/api/health
curl --fail https://8.153.167.11/api/ready
```

2026-06-23 线上已验证：

- 本机容器口 `http://127.0.0.1:4390/api/health` 连续返回 `ok: true`。
- 服务器自身访问 `https://miaoxun-api.pizelife.com/api/health` 连续返回 `ok: true`。
- 公网域名完成注册、登录、`/api/app/bootstrap` 和 `/api/realtime` WebSocket 连接测试。
- 测试账号只用于部署冒烟，不作为正式用户。

本地 Mac 如果开启代理或使用 Fake-IP DNS，`miaoxun-api.pizelife.com` 可能被解析到 `198.18.x.x`，会出现 `SSL_ERROR_SYSCALL` 或间歇性握手失败。排查时先用 `dig +short miaoxun-api.pizelife.com` 确认解析结果，必要时用 `curl --noproxy '*' --resolve miaoxun-api.pizelife.com:443:1.15.135.238 https://miaoxun-api.pizelife.com/api/health` 绕过本地代理解析。

2026-06-24 真机 TestFlight 发现首次打开或首次登录偶发网络超时；本机连续请求 `https://miaoxun-api.pizelife.com/api/health` 时也复现 TLS 握手阶段 `SSL_ERROR_SYSCALL`，成功请求约 0.1 秒返回，说明问题发生在 HTTPS 入口或本地/移动网络链路，而不是 `/api/app/bootstrap` 业务查询固定慢。客户端当时区分认证与网络失败；当前实现已进一步收紧为只有 401 才判定 session 失效，403 和网络错误都保留 Keychain token。服务器侧仍需持续检查 Nginx、证书和公网链路稳定性。

2026-06-24 继续验证聊天实时体验时，再次连续请求线上 `/api/health`，5 次中 1 次在 TLS 握手阶段返回 `SSL_ERROR_SYSCALL`。客户端已把 WebSocket 生命周期收敛到登录 token，避免 presence 事件导致实时连接自重建；但如果 HTTPS/WSS 入口仍偶发握手失败，手机端仍会出现登录、聊天和定位解析请求间歇变慢或超时。该问题必须从服务器 Nginx、证书链、反向代理和公网网络稳定性继续排查。

## 当前模型配置（2026-09-16 核对）

只读核对 `marvels-chat-backend` 的运行进程环境：`NEW_API_BASE_URL=https://api.deepseek.com/chat/completions`，`NEW_API_MODEL=deepseek-v4-flash`，模型 Key 已配置；后端与媒体检索 worker 均为 active。安装中的 iPhone 17 模拟器包 API 为 `https://8.153.167.11`。本次未发送模型测试请求、未修改生产环境或重启服务。

上述配置没有对应的仓库配置变更记录，无法据此确定由谁设置。`agent_runs.provider=new-api` 是当前代码的通用提供方标签，不是模型名称，也不能证明经过独立中转服务。

本地 `.env` 和环境模板已同步 endpoint、模型名，清除了旧开发供应商 Key。本地 Key 留空；要运行独立开发后端，需配置独立开发凭据。生产 API 联调使用服务器配置。

## 历史线上配置快照（2026-08-04，已过期）

2026-08-04 对服务器 `/opt/projects/marvels-chat/app/deploy/miaoxun-prod.env` 做脱敏只读检查后的状态：

- 当时使用旧供应商配置，模型 Key 未配置，本地旧 Key 额度不足；该模型与凭据配置已停用，当前值见上节，勿按历史快照重新配置。
- 当时 `NEW_API_TIMEOUT_MS=30000`。
- 当前源码要求 `MIAOXUN_API_BASE_URL` 只能是无路径的 HTTP(S) origin；临时 IP 配置为 `http://8.153.167.11`，业务调用必须显式使用 `/api/*`，非规范路径会直接报错。
- `GEOCODING_PROVIDER=amap` 和 `AMAP_WEB_SERVICE_KEY` 已配置；正式上线前仍需确认高德逆地理编码的生产授权、配额和隐私披露。未被位置页调用的 MapLibre、地图票据和瓦片代理已从当前源码移除，服务器里的旧地图变量在下次部署时一并清理。
- 当前常驻环境仍保留 `CREATE_FIRST_USER_AS_ADMIN=true`、`DEFAULT_ADMIN_ENABLED=true`，且没有显式 `TRUST_PROXY_HOPS=1`。下次部署新版后端前必须先关闭两个管理员初始化开关、清空 `ADMIN_EMAILS` 和默认管理员密码，并补齐代理层配置；新版生产配置校验会拒绝以不安全的初始化开关启动。
- 当前线上后端尚未部署 `/api/ready`，请求返回 404。下次后端部署必须按“构建 -> 执行迁移 -> `/api/health` -> `/api/ready`”顺序验证，不能只用 liveness 判定可接流量。
- 注册模型已改为昵称唯一：发布新 TestFlight 前必须执行最新数据库迁移，迁移会把历史重复昵称追加短后缀；迁移后注册和资料改名都会由后端与数据库共同拒绝重复昵称。
- `marvels-chat-backend` 当前为 active，直接运行 Node.js，`NRestarts=0`；`/api/health` 返回 200，磁盘和内存余量充足。
- PolarDB 每天自动全量备份，数据和日志保留 7 天，最近 7 个快照均有效并支持按时间点恢复。迁移前仍需确认最新恢复点和单独导出受影响行。
- 生产数据库没有迁移账本，且 015 的 `likes_count` / `miao_point_ledger` 缺失；016-022 的主要结构已经存在。024 还会统一用户在线状态约束、删除重复用户索引并约束 12 位 AI ID。真实 PostgreSQL 重放测试已覆盖这些漂移，生产执行仍必须处于维护窗口。
- ECS 当前标记“需要重启”，`/var/run/reboot-required.pkgs` 包含 `libc6`。系统升级和应用发布必须拆成两个维护窗口，分别验证和回滚。

修改 `NEW_API_KEY`、`NEW_API_TIMEOUT_MS`、`GEOCODING_PROVIDER`、`GEOCODING_REVERSE_URL`、`GEOCODING_TIMEOUT_MS`、`AMAP_WEB_SERVICE_KEY` 或 `AMAP_REVERSE_URL` 后需要只重启妙讯后端服务：

```sh
sudo systemctl restart marvels-chat-backend
sudo systemctl status marvels-chat-backend --no-pager
```

## HTTPS 和移动端发布

iOS Release 当前正式 API 地址是：

```text
https://8.153.167.11
```

Let's Encrypt 证书的 SAN 直接包含该公网 IP，外部 TLS 校验和 Apple ATS 均通过。Release 不包含 HTTP ATS 例外；Nginx 443、证书自动续期和 WebSocket `/api/realtime` 反向代理必须持续正常。域名审核完成后可把 API origin 切换为 `https://api.marvelschat.com`，但这不是当前上架的技术前置条件，也不涉及数据库迁移。

2026-06-23 已在本机完成 iOS Release 未签名 archive 构建验证：

```sh
xcodebuild \
  -workspace MiaoxunRN/ios/MiaoxunRN.xcworkspace \
  -scheme MiaoxunRN \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath MiaoxunRN/ios/build/MiaoxunRN.xcarchive \
  clean archive \
  CODE_SIGNING_ALLOWED=NO
```

归档结果：

- Archive 路径：`MiaoxunRN/ios/build/MiaoxunRN.xcarchive`
- Bundle ID：`com.wangruoshi.miaoxun`
- Version：`1.0`
- Build：`1`
- 签名状态：未签名 archive，代码编译和 RN Release 打包通过。

普通自动签名 archive 当前会被 Apple 开发描述文件阻止：

```text
Your team has no devices from which to generate a provisioning profile.
No profiles for 'com.wangruoshi.miaoxun' were found.
```

这是因为 Xcode 账号页显示 `On Device Testing: 0 Provisioned Devices`，开发签名没有可生成 profile 的设备。TestFlight 分发本身不需要登记测试设备，但上传前必须具备 App Store Connect provider、同 Bundle ID 的 App 记录和 App Store 分发签名资料。

本机 Xcode 已识别正式团队：

```text
Team: Rose Wang
Team ID: R8K5DUTWB6
Role: Admin
Bundle ID: com.wangruoshi.miaoxun
```

iOS 工程 Target 使用 `CODE_SIGN_STYLE=Automatic`、`DEVELOPMENT_TEAM=R8K5DUTWB6`、`PRODUCT_BUNDLE_IDENTIFIER=com.wangruoshi.miaoxun`。工程级 `CODE_SIGN_IDENTITY[sdk=iphoneos*]` 手动覆盖已移除，避免 Release 自动签名和手动 `Apple Distribution` 身份冲突。

2026-06-23 已在 Apple 后台完成：

- Apple Developer App ID：`Miaoxun / com.wangruoshi.miaoxun`
- App Store Connect App：`妙讯`
- Apple App ID：`6783301943`

iOS AppIcon 已补齐 iPhone、iPad 和 `ios-marketing` 必需尺寸，`Info.plist` 已显式设置：

```text
CFBundleIconName=AppIcon
```

否则 App Store Connect 会拒绝上传并提示 `CFBundleIconName`、`120x120`、`152x152` 或 `167x167` 图标缺失。

2026-06-23 已从本机执行：

```sh
xcodebuild -allowProvisioningUpdates \
  -exportArchive \
  -archivePath MiaoxunRN/ios/build/MiaoxunRN.xcarchive \
  -exportPath /tmp/MiaoxunRNTestFlightUpload \
  -exportOptionsPlist /tmp/miaoxun-export-options.plist
```

上传结果：

```text
Uploaded MiaoxunRN
** EXPORT SUCCEEDED **
```

App Store Connect 已接收包并进入处理队列。上传过程中仍有第三方 framework dSYM warning：

```text
MapLibre.framework / React.framework / ReactNativeDependencies.framework / hermesvm.framework dSYM missing
```

这些 warning 不阻止 TestFlight 包上传，但会影响这些 framework 的崩溃符号化。后续需要按依赖供应方式补齐 dSYM 或调整上传符号策略。旧 Bundle ID `com.gary.miaoxun.rn` 无法注册到该团队，iOS 工程已切换为正式 Bundle ID `com.wangruoshi.miaoxun`。

2026-06-23 已继续完成 TestFlight 外部测试准备：

- App Store Connect 出口合规已确认并保存。
- iOS `1.0 (1)` 已关联外部测试群组 `YU yunzhi`。
- Beta App Review 测试信息已填写并提交，当前构建状态为“正在等待审核”。
- Apple 审核登录使用专用妙讯审核账号 `app-review-20260623@pizelife.com`；账号密码属于上线操作凭据，不写入仓库文档。

2026-06-24 已上传 iOS `1.0 (2)`，`CURRENT_PROJECT_VERSION=2`。该 build 包含 TestFlight 真机 3D 形象崩溃修复、公开主页入口闭环和 direct 线程 `peerAiId` 字段；本次已重新 archive/export，未复用 `1.0 (1)` 旧归档。

```text
Uploaded MiaoxunRN
** EXPORT SUCCEEDED **
```

App Store Connect 已接收 `1.0 (2)`，构建处理完成后已完成出口合规确认，已加入 TestFlight 外部群组 `YU yunzhi`，状态为“正在测试”。公开链接沿用现有 TestFlight 链接，不需要重新生成；测试手机必须在 TestFlight 中更新并安装 `1.0 (2)` 后再验证扫码、好友主页入口、关注/取消关注和小站 3D 形象稳定性。

当前外部群组公开链接已可用。后续上传新的外部测试 build 时，仍需要完成构建处理、出口合规确认和 Beta App Review；通过后，同一个公开链接会分发可用的新 build。

2026-06-24 真机回归后继续修复在线状态、登录首屏同步、状态菜单层级和小站 3D 稳定渲染。后端新增 `presence.changed` WebSocket 事件并已重新部署 `/home/ubuntu/miaoxun/app/backend`；iOS 端已上传 TestFlight `1.0 (3)`，并完成出口合规确认、加入外部测试群组 `YU yunzhi`，当前状态为“正在测试”。

```text
Uploaded MiaoxunRN
** EXPORT SUCCEEDED **
```

公开链接沿用现有 TestFlight 链接，不需要重新生成；测试手机更新到 `1.0 (3)` 后再验证本轮真机问题。

2026-06-24 已上传 iOS `1.0 (5)`，`CURRENT_PROJECT_VERSION=5`。该 build 包含启动恢复登录网络失败不清除 Keychain token、显示“账号空间暂时无法同步”重试页、在线/离线/隐藏菜单锚定名称旁状态按钮并固定显示在按钮下方居中，以及本机/网络 TLS 握手失败现象记录。本次 `xcodebuild -exportArchive` 已返回 `Uploaded MiaoxunRN` 和 `** EXPORT SUCCEEDED **`，App Store Connect 已完成出口合规确认，并已加入内部/外部 TestFlight 群组 `YU yunzhi`，状态为“正在测试”。公开链接仍沿用现有 TestFlight 链接；测试手机需要在 TestFlight 中更新到 `1.0 (5)` 后再验证。

2026-06-24 已上传 iOS `1.0 (6)`，`CURRENT_PROJECT_VERSION=6`。该 build 包含真机在线状态实时性修复、`presence.changed` 增量同步收敛、聊天列表左滑进入和聊天页左滑返回手势优化，以及高德瓦片场景下 WGS84/GCJ-02 坐标转换，避免真机地图底图和定位点偏移。本次 Release archive 使用 `MIAOXUN_API_BASE_URL=https://miaoxun-api.pizelife.com`，`xcodebuild -exportArchive` 已返回 `Uploaded MiaoxunRN` 和 `** EXPORT SUCCEEDED **`，App Store Connect 已接收包并进入处理队列。上传仍出现 MapLibre、React、ReactNativeDependencies、hermesvm 第三方 framework dSYM warning，不阻止 TestFlight 上传，但会影响对应 framework 崩溃符号化。构建处理完成后需要在 App Store Connect 完成出口合规确认，并加入内部/外部 TestFlight 群组 `YU yunzhi`；公开链接仍沿用现有 TestFlight 链接，测试手机必须更新到 `1.0 (6)` 后再验证。

2026-07-01 已上传 iOS `1.0 (7)`，`CURRENT_PROJECT_VERSION=7`。该 build 包含聊天输入框语音转文字入口、iOS Speech / 麦克风权限说明、模拟器语音识别防崩溃拦截，以及好友申请拒绝/取消等移动端更新。本次 Release archive 使用 `MIAOXUN_API_BASE_URL=https://api.marvelschat.com`，上传返回 `Uploaded MiaoxunRN` 和 `** EXPORT SUCCEEDED **`，App Store Connect 已接收包并进入处理队列。上传仍出现 MapLibre、React、ReactNativeDependencies、hermesvm 第三方 framework dSYM warning，不阻止 TestFlight 上传或安装，但会影响对应 framework 崩溃符号化。构建处理完成后需要在 App Store Connect 完成出口合规确认，并加入内部/外部 TestFlight 群组 `YU yunzhi`；手机 TestFlight 更新到 `1.0 (7)` 后再验证真机语音转文字。

2026-07-02 已上传 iOS `1.0 (8)`，`CURRENT_PROJECT_VERSION=8`。该 build 用于域名实名完成前的异地 TestFlight 体验测试，Release API 临时指向 `http://8.153.167.11`，并只为该 IP 放开 iOS ATS HTTP 例外。上传返回 `Uploaded MiaoxunRN` 和 `** EXPORT SUCCEEDED **`，App Store Connect 已接收包并进入处理队列。上传仍出现 MapLibre、React、ReactNativeDependencies、hermesvm 第三方 framework dSYM warning，不阻止 TestFlight 上传或安装，但会影响对应 framework 崩溃符号化。构建处理完成后需要在 App Store Connect 完成出口合规确认，并加入内部/外部 TestFlight 群组 `YU yunzhi`；手机 TestFlight 更新到 `1.0 (8)` 后再验证异地登录、聊天、好友、扫码和小站基础数据同步。

2026-07-02 已上传 iOS `1.0 (9)`，`CURRENT_PROJECT_VERSION=9`。该 build 包含好友申请通知红色数字提示、前台实时通知 toast、通过/拒绝好友申请后由后端自动更新通知已读状态，以及线上后端 8 秒延迟离线广播；模拟器 Debug 与 TestFlight Release 仍共同指向 `http://8.153.167.11`。本次已同步模块化后端到 `/opt/projects/marvels-chat/app/backend`，执行数据库迁移，配置智谱 Anthropic 兼容模型 `glm-4.6v`，并重启 `marvels-chat-backend`。当前定位仍使用 Nominatim/OpenStreetMap，阿里云 ECS 访问逆地理服务返回 `fetch failed`，正式测试定位前需要配置高德或其他合规地图服务 Key。

2026-07-07 已同步后端代码到 `/opt/projects/marvels-chat/app/backend` 并重启 `marvels-chat-backend`。本次包含小站媒体 OSS 短效上传/后端代理读取接口、我的动态真实内容聚合状态、相册/隐私/社交模块状态修正；无数据库迁移。服务器健康检查 `http://127.0.0.1:4390/api/health` 返回 `ok: true`，bootstrap 中 `posts`、`album`、`social`、`privacy` 均返回 `connected`。服务器 `miaoxun-prod.env` 仍缺少 `OSS_ACCESS_KEY_ID` 和 `OSS_ACCESS_KEY_SECRET`，媒体上传接口会按设计返回 503；域名 `marvelschat.com` 当前 RDAP 状态包含 `client hold`，阿里云域名控制台显示“未实名”，外部 DNS 不解析；Nginx 当前仍只监听 80，TestFlight 新包暂缓，正式测试包必须先完成域名实名、HTTPS 和 OSS 生产配置。

2026-07-07 曾调整移动端发布防线：iOS Debug 默认 `http://127.0.0.1:4390`，iOS Release 固定 `https://api.marvelschat.com`，并移除 `8.153.167.11` 的 ATS HTTP 例外。该策略已被 2026-07-09 临时 IP TestFlight 策略覆盖；正式上线前仍必须恢复 HTTPS 域名并移除临时 HTTP 例外。

2026-07-07 已新增 `scripts/check-launch-readiness.sh`。当前检查结果：权威 DNS 中 `api.marvelschat.com` 和 `console.marvelschat.com` 均指向 `8.153.167.11`；公开 DNS 因域名 `client hold` 不返回记录；HTTPS API 不可达；服务器后端健康；服务器 OSS AccessKey 未配置；iOS Release API 为 `https://api.marvelschat.com`；iOS 已无公共 HTTP ATS 例外；本机缺 Java Runtime，Android Gradle 校验暂不能运行。

2026-07-07 已创建程序专用 RAM 用户 `marvels-chat-oss-prod`，绑定仅面向 `marvels-chat` Bucket 的自定义 OSS 权限策略，并将 `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` 配置到服务器 `/opt/projects/marvels-chat/app/deploy/miaoxun-prod.env`；后端已重启，服务器健康检查正常。已在服务器用同一套后端 OSS 签名逻辑完成上传、读取、删除冒烟测试，返回 `OSS_SMOKE_OK`。密钥只保存在服务器环境变量中，不写入文档和代码仓库。

2026-07-07 已上传 iOS `1.0 (10)`，`CURRENT_PROJECT_VERSION=10`。该 build 误设为 `testFlightInternalTestingOnly=true`，只能用于内部测试，不能加入外部群组；后续不分发该 build。

2026-07-07 已上传 iOS `1.0 (11)`，`CURRENT_PROJECT_VERSION=11`。该 build 用于域名实名完成前的内部和外部 TestFlight 测试，Release API 临时指向 `http://8.153.167.11`，并只为 `8.153.167.11` 放开 iOS ATS HTTP 例外；Release 构建守卫要求同时设置 `MIAOXUN_TEMP_IP_TESTFLIGHT=1` 才允许该临时配置。`ExportOptions-AppStoreConnect.plist` 已设置 `testFlightInternalTestingOnly=false`，可加入外部群组。本次 `xcodebuild -exportArchive` 已返回 `Uploaded MiaoxunRN` 和 `** EXPORT SUCCEEDED **`。上传仍出现 MapLibre、React、ReactNativeDependencies、hermesvm 第三方 framework dSYM warning，不阻止 TestFlight 安装，但会影响对应 framework 崩溃符号化。App Store Connect 已完成构建处理、出口合规确认和外部 TestFlight 配置，`1.0 (11)` 当前状态为“正在测试”，已加入内部/外部群组 `YU yunzhi`；外部公开链接沿用 `https://testflight.apple.com/join/jKSqUnYU`。域名实名和 HTTPS 完成后必须切回 `https://api.marvelschat.com` 并移除临时 ATS 例外。

2026-07-07 已上传 iOS `1.0 (13)`，`CURRENT_PROJECT_VERSION=13`。该 build 用于验证去地图化位置确认、小站首页日记 4 格/相册 3 项展示、以及后端日记/相册/媒体资产更新和软删除接口。服务器已同步 `location-service.js`、`station-repository.js`、`station-routes.js`、`schemas.js` 到 `/opt/projects/marvels-chat/app/backend` 并重启 `marvels-chat-backend`；高德采样验证返回 `community=桂溪街道`、`activityArea=交子商圈`。本次 TestFlight 仍采用域名实名完成前的临时 API `http://8.153.167.11`，归档内确认 `CFBundleVersion=13` 和 `MiaoxunAPIBaseURL=http://8.153.167.11`；上传返回 `Uploaded MiaoxunRN` 和 `** EXPORT SUCCEEDED **`。上传仍出现 MapLibre、React、ReactNativeDependencies、hermesvm 第三方 framework dSYM warning，不阻止 TestFlight 安装，但会影响对应 framework 崩溃符号化。

## 2026-07-10 Build 23 Foundation（历史）

后端已从 `codex/build23-foundation` 部署到 `/opt/projects/marvels-chat/app/backend`。部署恢复日记、相册和媒体资产的 PATCH/DELETE 接口，以及媒体 `upload-url`、`upload-complete` 和鉴权文件读取接口；保留线上已有的 Agent 限流与自助授权 schema。无数据库迁移。

部署前备份位于：

```text
/opt/projects/marvels-chat/app/deploy-backups/backend-build23-foundation-20260710-183335
```

远端 `npm run check` 和 14 项既有/新增测试通过，新增 station 路由与 schema 4 项测试单独通过。服务进程由 systemd `Restart=always` 拉起，新进程健康检查 `http://127.0.0.1:4390/api/health` 与外网 `http://8.153.167.11/api/health` 均返回 200。

使用专用测试账号完成并清理了真实闭环：登录、bootstrap、日记创建/更新/删除、相册创建/更新/删除、媒体元数据创建、OSS 签名上传、OSS HEAD 校验、上传完成、鉴权代理读取、媒体更新/删除全部返回预期 2xx。日志不包含密码、token 或 OSS 签名 URL。

回滚时恢复上述备份中的 4 个 source 文件并终止当前 Node 主进程；systemd 会在 5 秒后按现有 `Restart=always` 策略重新拉起。回滚后必须再次检查本机与外网 health。

## 2026-07-11 iOS 1.0 (23)（历史）

已将 PR #1 完整合入 `feat/miaoxun-scaffold`，发布 iOS TestFlight `1.0 (23)`。本次移动端同步修复使用 ref 保存增量同步游标，合并并发 bootstrap/sync 请求，并让 `connection.ready` 只触发 `incrementalSync(false)`，避免恢复会话后重复 bootstrap 和 WebSocket 重建。

发布前已完成：

- `npm ci`
- `npx tsc --noEmit`
- `npm run lint -- --max-warnings=0`
- `npm test -- --runInBand`，3 个 suite、4 个测试通过。

Release archive 内确认：

```text
CFBundleShortVersionString = 1.0
CFBundleVersion = 23
MiaoxunAPIBaseURL = http://8.153.167.11/api
```

包内未发现 `https://miaoxun-api.pizelife.com`、`http://8.153.167.11/api/api` 或 `http://8.153.167.11/station/`。上传返回 `Uploaded MiaoxunRN` 和 `** EXPORT SUCCEEDED **`；MapLibre、React、ReactNativeDependencies、hermesvm dSYM warning 仍存在，不阻止 TestFlight 分发。App Store Connect 已处理完成，`1.0 (23)` 状态为“正在测试”，已加入内部和外部 TestFlight 群组 `YU yunzhi`；外部公开链接仍为 `https://testflight.apple.com/join/jKSqUnYU`。

尚未完成的是安装 build 23 后的真机 2 分钟网络验收；需要测试账号登录后确认不会再出现每秒 bootstrap/sync 或 WebSocket 重建，并继续验证日记、相册、照片上传和 Agent 接口闭环。

2026-06-24 本地 iPhone 连接设备 `7501195F-00E2-58E2-88E4-F3D68C3CBD0A` 已成功构建 Debug 包，签名为 Apple Development: Rose Wang，API 指向 `https://miaoxun-api.pizelife.com`。安装时设备上已有 TestFlight 版妙讯，`devicectl` 返回同 Bundle ID 已存在 App Store 安装协调记录，USB Debug 包不能直接覆盖 TestFlight 版；需要先在手机 TestFlight 更新到当前可用最新构建，或用户确认卸载现有 TestFlight 版后再安装 Debug 包。

正式上架 App Store 前，必须继续补 APNs 推送、隐私说明、账号找回/验证、内容审核和未接入模块的产品状态；当前阶段建议只走 TestFlight 给朋友测试。

## 2026-07-28 App 3D 接入（历史）

已在不修改伙伴建模核心的前提下，为妙讯 App 部署 Bearer 鉴权的 `/api/avatar-3d/app/*` 接口和私有 GLB 文件读取路由。线上 `avatar-3d-lifecycle-service.js`、Wan、Tripo、OSS 和多视图提示文件与 `origin/feat/avatar-3d-web-v1` 对应文件哈希一致；本次只新增 App 路由与公共路由辅助模块，并在服务器现有 `server.js` 中增加一次注册。

部署前备份位于：

```text
/opt/projects/marvels-chat/app/deploy-backups/avatar-app-native-20260728-150831
```

服务器远端 `npm run check` 和 App 路由 4 项契约测试通过。重启后 `/api/health` 返回 200，未登录访问 `/api/avatar-3d/app/bootstrap` 返回预期 401，systemd 服务无重启。`AVATAR_3D_PROVIDER_CALLS_ENABLED` 已在单账号受限白名单下启用；DashScope 和 OSS 必需配置均存在，未在日志或仓库输出配置值。尚未发起真实付费生成，最终闭环需要测试账号在 App 内完成照片授权和四视图确认。

回滚时恢复备份中的 `src/server.js` 和 `miaoxun-prod.env`，重启 `marvels-chat-backend` 后重新检查 health。新增但未注册的 `avatar-3d-app-routes.js` 和 `avatar-3d-route-support.js` 不影响旧运行路径。

## 2026-07-29 App 3D 查看器修复（历史）

App 内置查看器从 `file://` 页面读取私有 GLB，请求来源在 WebView 中表现为 `Origin: null`。后端仅对 `GET|HEAD|OPTIONS /api/avatar-3d/app/models/:uuid/file` 返回该来源的 CORS 授权，并且实际文件请求仍必须通过 Bearer 鉴权和模型归属校验；其他 API 继续使用 `CORS_ORIGIN`，不得全局允许 `null` 来源。

线上增量部署前备份位于：

```text
/opt/projects/marvels-chat/backups/20260729-avatar-viewer-cors.tgz
```

部署后需同时验证模型路由预检返回 `Access-Control-Allow-Origin: null`，普通 `/api/app/bootstrap` 预检仍返回配置的站点来源。精细模型文件可能达到数十 MB，App 在下载和 Three.js 解析期间显示已生成缩略图；等待四视图人工确认时停止任务轮询，后台处理阶段按 Runner 节奏查询。

iOS `1.0 (28)` 已完成 Release archive 并上传 App Store Connect，上传返回 `Uploaded MiaoxunRN` 和 `** EXPORT SUCCEEDED **`。MapLibre、React、ReactNativeDependencies 和 Hermes 的第三方 dSYM warning 仍存在，不阻止 TestFlight 分发。

## 2026-07-30 App 媒体与 3D 加载优化（历史）

生产后端已启用 OSS 内网读取、私有媒体长期缓存、3D 缩略图占位和 App 专用轻量 GLB。伙伴生成的原始 GLB 保持不变；新增 Worker 将 App 版本限制为最多 25 万三角面、最大 2048 像素纹理，并使用 `KHR_mesh_quantization`。App 模型接口不回退到原始大文件，轻量资产缺失时会明确返回错误，避免手机静默下载数十 MB 原件。

部署前备份位于：

```text
/opt/projects/marvels-chat/app/deploy-backups/media-loading-20260730-140933
/opt/projects/marvels-chat/app/deploy-backups/avatar-mobile-model-20260730-155317
```

已执行 `022_avatar_3d_mobile_model.sql` 和 `npm run avatar3d:backfill-mobile`。线上 4 个 active 模型均已生成轻量资产，原始文件总计 `198,908,508` bytes，App 文件总计 `25,736,428` bytes。当前测试账号模型从 `57,205,168` bytes 降至 `6,432,516` bytes，缩略图为 `11,418` bytes。鉴权 Range 冒烟测试返回 206，模型和缩略图均包含 `ETag`、`Vary: Authorization` 与 `Cache-Control: private, max-age=31536000, immutable`。重启后本机和公网 health 正常，systemd `NRestarts=0`。

服务端轻量模型对现有客户端直接生效；WebView 缓存和加载中缩略图属于客户端变更，必须随下一次 TestFlight 构建发布。上传前先确认 App Store Connect 已占用的最高 build 号，再递增 `CURRENT_PROJECT_VERSION`，不能仅依赖本文中的历史编号。

## 2026-08-04 仓库发布审查基线（历史）

本轮只完成本地代码审查、修复、构建验证和线上只读核查，没有上传 TestFlight、部署后端或修改生产数据库。iOS Release workspace archive 使用当前工程 `1.0 (30)` 成功生成，归档内 API 为域名审核期间的受控地址 `http://8.153.167.11`，ATS 只允许该 IP，`NSAllowsArbitraryLoads=false`。

App Store Connect 已有 `1.0 (30)`，上传时间为 2026-07-30 13:21，当前状态为“正在测试”，并已加入内部和外部 `YU yunzhi` 群组。因此下次上传必须先把工程号递增到 `1.0 (31)`；不能再次上传 30，也不能复用本轮验证归档。

MapLibre、地图票据、地图瓦片代理及其 iOS / Android 依赖已经从当前源码和归档移除。早期 build 日志中的 MapLibre dSYM warning 仅描述当时的历史构建，不再代表当前依赖状态；本轮归档只保留 React、ReactNativeDependencies 和 Hermes framework。下次上传前仍需按 App Store Connect 的实际 build 状态递增编号并重新 archive，不能直接复用本轮 `/tmp` 验证归档。

域名审核期间运行 `MIAOXUN_TEMP_IP_TESTFLIGHT=1 scripts/check-launch-readiness.sh`，域名、DNS 和 HTTPS 项按受控测试策略记录为 warning。其余发布检查保持严格：当前服务器仍需在下一次授权部署时上线 `/api/ready`，并设置 `TRUST_PROXY_HOPS=1`、`CREATE_FIRST_USER_AS_ADMIN=false`、`DEFAULT_ADMIN_ENABLED=false`；完成迁移后必须同时验证 `/api/health` 和 `/api/ready`。

## 2026-08-31 Build 42 小站崩溃修复（历史）

App Store Connect 的 Build 41 与 Build 42 真机报告均显示 `RCTExceptionsManager.reportFatal`，确认是 JavaScript 致命异常，不是 3D WebView 或 SVG 原生释放异常。线上 `/api/app/bootstrap` 的 `stationContent` 未返回 `posts`，而移动端生活页直接读取 `posts.length` 与 `posts.map`；Build 42 又同时挂载五个小站页签，因此故障从“切换生活时崩溃”扩大为“进入小站即崩溃”。

生产后端已复用现有 `station-post-repository.js` 的 `listStationPostsForUser()`，把真实动态列表接入 `getStationContentForUser()`。变更前文件备份位于：

```text
/opt/projects/marvels-chat/app/deploy-backups/build42-station-contract-20260831-1523/station-repository.js
```

线上 `npm run check` 通过；服务按 `User=marvels`、`Restart=always` 与 `KillSignal=SIGTERM` 的既有 systemd 策略平滑重启，主进程从 `427140` 切换到 `446437`。重启后 `/api/health` 返回 200，生产数据库级冒烟确认 `posts` 为数组，且移动端要求的九个小站字段全部为数组。

移动端源码同时恢复为只挂载当前选中的小站面板，不再同时保留五棵原生视图树；`/api/app/bootstrap` 与 `/api/station/content` 增加严格运行时契约校验。缺少 `posts` 等字段时明确报告服务端版本不匹配，不再让 `undefined` 进入页面后触发致命异常。本轮未上传新的 TestFlight build；Build 42 需完全退出并重新打开，重新获取线上 bootstrap 后再验证现有包。

## 2026-09-08 代码与依赖审查（历史）

本轮删除了已被小站真实建站 Agent 工作区替代的移动端占位建站页，妙讯管家的建站动作改为直接打开小站 `Agent` 页签；消息新建菜单不再展示尚未实现的创建群和独立添加好友入口。未被运行时消费的 `REDIS_URL` 已从后端配置与环境示例移除，Tair 只保留为尚未接入的基础设施记录。

后端通过固定 `qs@6.16.0` 消除了 Express 4 依赖链中的已知 DoS 告警，`npm audit` 为 0。移动端 RN CLI 已从 `20.1.0` 升级到同系列 `20.2.0`，并更新现有 semver 范围内的间接依赖；剩余 4 条高危审计项均来自 React Native 0.86 的 Metro / `image-size` 构建链，当前 npm 解析没有可应用修复。该链路不进入 App 运行时 bundle，但 CI 只应处理仓库内受信任的图片资源；待 React Native 提供兼容修复后单独升级并重新验证 iOS、Android 和 TestFlight。

本轮只修改本地仓库，没有部署服务器。线上仍未包含 `/api/ready`，并且常驻环境需要在下一次授权部署前设置 `TRUST_PROXY_HOPS=1`、`CREATE_FIRST_USER_AS_ADMIN=false`、`DEFAULT_ADMIN_ENABLED=false`。域名实名审核、公共 DNS 和 HTTPS 继续作为正式上架前置条件。

## 2026-09-09 自建数据库与 IP HTTPS（历史）

生产数据已从 PolarDB 恢复到同一 ECS 上由 systemd 管理的 PostgreSQL 18，并限制为 `127.0.0.1:5432`。移动端不直接连接数据库；公网请求通过 `https://8.153.167.11` 到 Nginx，再转发到本机后端。`/api/health`、`/api/ready`、29 个迁移、媒体检索 worker 和数据库备份任务均已验证。

IP HTTPS 证书使用 Let's Encrypt short-lived profile，自定义 `miaoxun-ip-cert-renew.timer` 每日两次检查并在续期后 reload Nginx。系统自带 `certbot.timer` 不具备该 IP 证书运行环境，不能与自定义任务并行启用。发布检查以当前 HTTPS origin 为硬门槛，域名 `clientHold` 只记录 warning。

Navicat 只允许通过 SSH 隧道查看生产库：SSH 连接 ECS 的 `22` 端口，数据库端填写 `127.0.0.1:5432`、数据库 `marvels_chat`、角色 `pize`。该角色默认只读、最多 3 个连接，并限制长查询；密码和 SSH 私钥不得写入仓库或共享文档。应用服务继续使用独立的 `marvels_chat` 数据库角色，不复用人工查看账号。

## 2026-09-11 仓库质量门禁补齐（历史）

`media-retrieval-web` 已纳入根 ESLint、`scripts/check-repository.sh` 和 GitHub Actions，CI 会安装其锁定依赖并执行语法检查、测试和生产构建。`avatar-web` 的 Vitest 已从 `4.1.10` 升级到修复安全公告的 `4.1.11`；完整依赖审计不再报告漏洞。

本轮验证通过全仓格式、ESLint、类型检查、453 项测试（另有 1 项显式 opt-in 数据库集成测试）、所有前端生产构建，以及 Avatar Web 在 desktop、iPhone SE 和 iPhone Pro Max 配置下的 21 项 Playwright 测试。此次改动不涉及后端运行时代码、数据库迁移或生产部署。

同日只读生产复核确认当前 release 为 `042c023`，后端、PostgreSQL、媒体检索 worker 和 Nginx 均运行且未发生服务重启；`/api/health`、`/api/ready`、001-029 迁移账本、worker 心跳、最新数据库备份校验和近 48 小时错误日志均正常。数据库 dump 仍与 PostgreSQL 位于同一 ECS 系统盘。仓库随后补齐了加密 OSS 异地备份实现与恢复手册，但专用 Bucket、RAM 身份、离线私钥和生产恢复演练必须在实际配置并验证后才能标记为完成。

同日进一步发现旧备份 timer 以 root 执行 release 中由 `marvels` 管理的脚本，形成不必要的
提权边界。当前 release 已在不重启服务的情况下改为代码 `root:root` 只读、生产环境文件
`root:marvels 0640`，仅 `backend/storage` 保持 `marvels` 可写；后端、worker、PostgreSQL、timer、
`/api/health` 和 `/api/ready` 随后均验证正常。仓库的新备份单元进一步改用独立
`marvels-backup` 用户和 root 管理的 `/usr/local/libexec/marvels-chat`，但在专用 OSS 与恢复密钥
准备完成前尚未替换线上 timer。

## 2026-09-15 加密异地数据库备份上线（历史）

生产数据库备份已从旧 root 任务切换为 `marvels-backup` 无登录系统账号，执行程序由 root 管理在
`/usr/local/libexec/marvels-chat`，配置为 `/etc/marvels-chat/database-backup.env` 的
`root:root 0600` 文件。PostgreSQL 使用独立 `marvels_chat_backup` 角色；该角色具备完整只读导出
所需的 `pg_read_all_data` 和 `BYPASSRLS`，但不具备超级用户、建库、建角色、复制或业务写入权限。
实际写入探针已确认被数据库拒绝。

加密副本使用专用 RAM 机器账号写入私有 Bucket `miaoxun-chats` 的 `postgresql/v1/` 前缀。
首次真实任务完成 custom dump 校验、AES-256-GCM CMS 加密、OSS `PUT + HEAD` 校验和 manifest
发布；随后使用同一账号的 `GetObject` 权限取回同一归档与 manifest，在受控 macOS 运维机通过
登录钥匙串解锁离线私钥。解密后的 dump 恢复到仅开放本机 Unix socket 的临时 PostgreSQL
18.4：29 个迁移全部匹配、pgvector 0.8.6 可用、50 张 public 表恢复，用户、聊天线程、消息、
3D 模型、小站动态和媒体检索任务等关键表均存在且可读。临时数据库、明文 dump、下载副本、
AccessKey CSV 和 ECS 部署暂存文件已在验证后精确删除。

安装验证期间发现备份父目录原为 `root:root 0700`，导致隔离账号无法穿过；安装脚本已固定为
父目录 `root:marvels-backup 0710`、备份目录 `marvels-backup:marvels-backup 0700`。切换后的正式
systemd 任务以新账号和新路径再次完成异地备份，timer 为 enabled/active 且无待 reload 配置。
PostgreSQL、后端、媒体检索 worker、Nginx、本机 `/api/ready` 和公网 HTTPS `/api/health` 均在
切换后验证正常。

## 2026-09-15 GitHub Android SDK 初始化修复（历史）

Repository Quality 运行 `34931311492` 的 Android 任务在 `Set up Android SDK` 步骤失败，
日志为 `Warning: Failed to find package 'tools'`。`android-actions/setup-android@v3` 默认安装
`tools platform-tools`，但远端 SDK 仓库已无法提供旧的 `tools` 包；此次任务尚未进入 App 编译。
工作流现显式设置 `packages: platform-tools`，后续仍安装项目指定的 Android 36、Build Tools
36.0.0 和 NDK 27.1.12297006，并执行原有 `assembleDebug`。其余质量检查与失败退出规则保持开启。

## 2026-09-15 仓库审查后的发布检查补强（历史）

本地审查修复记录见 [仓库审查与修复](reviews/2026-09-15-repository-audit.md)。后端镜像增加必需的
`shared/` 目录；CI 在构建后实际启动隔离容器，验证健康接口、未配置数据库时的 503 就绪响应、
动态 Agent 加载和 worker 导入。数据库迁移重放后新增 `backend` 的 `npm run test:api-integration`，
验证注册、登录、内容读写、好友消息、跨账号权限与退出/注销。测试只允许专用测试库，不使用生产配置。

本轮没有生产部署和 App 上传。完整本地 Docker 构建因外部 Debian 包源返回 502 中止，需在网络
恢复后完成镜像启动检查；不能把此前“仅镜像构建通过”的记录当作本轮运行验证。

## 2026-09-22 3D 账号白名单修复（历史）

TestFlight 用户报告小站显示“3D建模服务未启用”。生产后端的 3D 总开关、Provider 配置和
`/api/health`、`/api/ready` 均正常；该提示实际来自账号未命中生产白名单时的 bootstrap 404。
自 2026-07-28 起的后端请求审计中，4 个唯一账号曾收到该路由的 404：其中 2 个后来已获准并
持续返回 200，仍未获准的活跃账号为 `@000014197161` 和 `@000015989954`。

本次仅将这两个账号的内部 UUID 追加到活动 release 的 `AVATAR_3D_ALLOWLIST`，保留原有 2 项，
没有使用通配符或开放全体用户。修改前的环境文件以 `root:root 0600` 备份至
`/opt/projects/marvels-chat/backups/avatar3d-allowlist/miaoxun-prod.env.20260922-114350`。
重启后运行中的白名单为 4 项，后端 active、重启计数 0，health/ready 均返回 200；在与生产
环境相同的配置和服务代码下，两账号的只读 bootstrap 均返回可用，未获准账号仍返回 404。
未创建建模任务或调用付费 Provider；仍需用户在 TestFlight 中重新打开小站验收。下一次发布
复制生产环境文件时须保留这两项账号授权，不能用仓库中的空白示例覆盖。

## 2026-09-29 3D 对全部账号开放（历史）

用户明确选择全量开放后，复用活动后端已有的通配规则，将生产
`AVATAR_3D_ALLOWLIST` 改为 `*` 并重启 `marvels-chat-backend.service`。
总开关和 Provider 开关原本均已开启，未修改凭据、个人每日 3 次额度、私有资源鉴权或迁移账本。
新注册并正常登录的账号同样匹配通配规则，无需逐个添加。

修改前环境文件备份为 root-only：
`/opt/projects/marvels-chat/backups/avatar3d-allowlist/miaoxun-prod.env.before-all-2026-09-29T10-15-32-289Z`。
活动文件仍为 `root:marvels 0640`。需要回滚时恢复该配置备份并重启后端，然后重新核对
health、ready、账号访问范围；此配置变更不涉及数据库恢复。

重启后运行进程的名单确认为 `*`，17 个活跃账号在只读数据库会话下调用实际 bootstrap 服务
均返回 feature enabled 与 generationAvailable；Provider ready 为 true。
公网 ready 为 200，未登录 bootstrap 为 401，服务 active、NRestarts=0。
本次没有建模任务、供应商调用、数据库写入、代码部署或 TestFlight 上传；
当前无全局费用硬上限，实际消费随用户使用增加。后续发布须保留全员配置。

## 037动态协作发布设计（历史）

以下保留037阶段的发布设计与验证依据；038配套见历史[Build46发布记录](reviews/2026-10-13-testflight-46.md)，当前运行与验证状态统一见[当前交接](handoffs/CURRENT.md)。

迁移037、`agentWorkspaces:1`、`siteDocuments:2`、管家0.2.2、相册0.3.0及建站0.3.1需要统一配套。协作节点复用现有AI Task Worker，未增加systemd服务；生产样例只保留 `AGENT_WORKSPACE_DEADLINE_SECONDS=1200` 执行时限，正式任务没有测试调用次数、节点数或费用配额。先冻结候选、盘点旧草稿/授权并验证备份恢复，再按明确授权升级API及两个既有Worker、迁移与同一客户端。不得先安装候选覆盖日常App再连旧生产合同。详细合同与验证见[协作闭环](reviews/2026-10-12-agent-collaboration.md)、[页面动作统一与迁移](reviews/2026-10-12-site-document-migration.md)。

### 037发布、备份与回退边界

正式运行单元仍是 `marvels-chat-backend`、`marvels-chat-media-retrieval-worker` 和 `marvels-chat-ai-task-worker`。同一 AI Worker 同时轮询原持久任务及协作节点，节点并发为 2 仅是 037 历史合同；当前并发由 `AGENT_WORKSPACE_MAX_CONCURRENT` 显式限制（1–20，默认 4），心跳约 30 秒。这不是两个 AI 服务。发布制品必须包含新迁移、共享页面合同、全部 Agent 模块及相同后端运行代码。沿用现有制品白名单与 `scripts/harden-production-release.sh`：运行代码与父目录由 root 保护，环境文件为 `root:服务组 0640`，仅素材存储目录由服务账号写入。页面迁移计划保存在 release 之外的受限恢复目录，不放入应用制品。

停止API及两个Worker后，先完成036完整备份及隔离恢复校验，再应用037和显式页面迁移，最后启动同一合同的三个运行单元并更新固定iPhone17。页面迁移中的两张表独占锁、时间戳触发器保护和精确恢复条件见[专项说明](reviews/2026-10-12-site-document-migration.md)。升级时保留现有授权和供应商配置，不以环境样例覆盖真实设置。

新增 `agent_workspaces` 与 `agent_workspace_nodes` 属于完整数据库备份范围。仓库配置的独立备份角色通过有效的 `pg_read_all_data`、`INHERIT` 和 `BYPASSRLS` 取得只读导出能力，覆盖后续新增表，无需给037另加逐表GRANT。本轮生产只读复核确认上述能力有效、非超级用户，现有public表缺少SELECT权限的数量为0；这不代替升级后真实备份。发布后应核对新dump目录包含两张新表，并在受控恢复中验证行数、所有者及应用/备份角色访问能力，不能只凭备份任务退出成功判断恢复完整。

原036来源 `5cbc27c` 的迁移账本检查会拒绝额外037记录；它也不能正确消费转换后的v2页面。**不可仅切换旧代码或只执行页面restore后启动旧服务。** 维护窗口内、尚未重新开放任何写入时，回到旧版本需要匹配的036完整数据库备份与旧制品。037开放写入后优先同合同前向修复；旧dump恢复可能覆盖新任务及用户修改，不能自动执行。未知供应商回执不能重放，恢复数据库也不代表外部调用未发生。

### 双队列运维检查

`npm --prefix backend run ops:ai-tasks` 使用可重复读只读事务及5秒单语句超时，先核对完整迁移账本，再返回原任务、协作目标、协作节点和模型回执的数值汇总。`ok:true` 表示查询完成；`workerLiveness:"not_checked"` 明确表示它没有验证Worker进程和心跳，不代表没有失败任务或供应商问题。

协作目标一旦开始就会保持 `running`，即使后续节点仍在等待。因此需要同时查看 `workspaceNodes.queued`、`ready`、`waiting_dependencies` 和 `inactive_parent`；只看目标层的排队数会漏掉停滞节点。`ready` 按当前父任务状态、执行时限及依赖完成情况计算，不把正常依赖等待误报为可执行队列。`oldest_ready_seconds` 是当前可执行节点自创建以来的年龄，包含此前可能的依赖等待时间，不是精确的可执行等待时长。

`workspaceCalls.dispatched` 表示已派发尚未收到回执，正常模型调用期间可以非零；`unknown` 与 `unknown_last_24h` 显示已转为结果未知的累计及近期调用。`dispatched_without_running_node` 表示仍未结算但节点已经不在运行，需要核对执行记录。汇总不返回目标原文、素材、用户或节点ID，不修改状态、不重新派发调用。

复核实际systemd状态与近期 `ai_task_worker_heartbeat`，同时检查 `lastSuccessfulPollAt` 和 `workspaceLastSuccessfulPollAt` 是否继续推进，以及 `activeTask`、`activeNodes`、排队年龄、过期租约/审批/期限和近期失败/中断。进程存活、数据库可连和API ready都不能替代两条队列进度；暂时非零的活动数也不是错误。媒体检索Worker仍需独立核对它原有心跳与索引队列。

本轮运维查询在空的隔离PostgreSQL应用37份迁移后4/4测试通过，覆盖运行中目标的待执行节点、依赖等待、未知回执、只读与连接释放，以及旧036来源不能认证037数据库。证据为 `/tmp/miaoxun-ai-operations-pg-tests.log`；清理后用户、协作目标及节点均为0，临时数据库已停止并删除。此记录不是生产部署证据。
