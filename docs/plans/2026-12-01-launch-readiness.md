# 妙讯公开上线准备差距审计

日期：2026-12-01。代码基线：`main` 942f16a（GitHub `origin/main` 同一提交，CI 通过）。

## 范围与方法

- 读取 `AGENTS.md`、`README.md`、`docs/README.md`、`docs/handoffs/CURRENT.md`、`docs/mobile-launch-checklist.md`、`docs/production-operations.md`、`docs/deployment.md`，再逐项用 `main` 源码、迁移、部署模板和 GitHub 只读 API 核对。
- 未访问生产服务器、数据库或 App Store Connect，未调用付费供应商。生产现状只引用 CURRENT 中带日期的记录，标注为“据记录”。
- 法规与平台规则来自 2026-12-01 可访问的官方页面；官方页面不可读时使用律所或专业媒体的二手资料，并在来源中注明。标 **⚖️** 的结论需要中国执业律师确认后才能作为合规依据。
- 工作量写成“工程人日 + 外部等待”。外部等待是监管或平台审核时间，通常比工程更长。

## 结论：上线前十大阻断项

1. **生成式 AI 合规未开始。** 生产文字与相册模型据记录为 `gpt-6.2-sol` / `gpt-6.1-sol`，经服务端网关调用；漫画生图为 `api.cicadas.top` 上的 `gpt-image-2`。仓库没有任何已备案模型编号、模型方授权协议或属地网信办登记记录。Apple 中国区要求填写备案号并附模型方授权，否则新 App 不在中国区上架。
2. **没有 ICP 备案和 App 备案。** API 和后台运行在裸 IP `https://8.153.167.11`，域名 `marvelschat.com` 在发布检查里仍是 `clientHold` 警告。工信部要求 App 先备案再提供服务，应用商店不得分发未备案 App。
3. **没有安全评估报告。** 妙讯有私聊、群聊、扫码入群、默认公开的小站动态和 AI 生成内容分发，属于具有舆论属性或社会动员能力的服务。Apple 中国区对分发 AI 生成内容的 App 要求提交全国互联网安全管理服务平台的评估证明。
4. **用户内容与 AI 输入输出没有任何内容审核。** 文字、图片、群名、头像、公开动态、AI 回复和生图结果都直接入库和分发。
5. **没有举报、拉黑和后台处置。** App Store 审核指南 1.2 明确要求过滤、举报、拉黑和公开联系方式；《生成式人工智能服务管理暂行办法》第十五条要求便捷投诉举报入口和处理时限。
6. **App 内没有隐私政策、用户协议和首次同意。** 注册页直接创建账号；人脸照片、位置、语音、相册检索、第三方 AI 共享和可能的个人信息出境都没有单独同意。
7. **AI 生成内容没有标识。** 《人工智能生成合成内容标识办法》和强制国标 GB 45438-2025 自 2025-09-01 施行，要求显式标识和文件元数据隐式标识；3D 多视图调用还显式关闭了供应商水印。
8. **没有手机号真实身份验证。** 注册接受未验证的手机号或邮箱，无短信验证码。即时通信与社区类 App 的必要信息就是“注册用户移动电话号码”，深度合成规定要求先实名再提供信息发布服务。
9. **未成年人策略缺失。** 除 3D 形象要求确认“照片人物已成年”外，没有年龄声明、未成年人模式或仅限成年人的说明。社交服务依《未成年人网络保护条例》第四十三条需设置未成年人模式。
10. **生产无法从 `main` 复现，`main` 没有保护。** 生产据记录运行从旧生产归档抽出的冻结 runtime（75 份迁移，`main` 已有 90 份），记录写明“完整历史源码暂未恢复”；Build 73 的发布副本还漏带了 `main` 已有的修复。`main` 未开启分支保护，仓库是公开仓库并含运维细节。

工程侧另有两项应在公开上线前完成但不涉及法规：移动端与后台没有崩溃上报，生产没有可用性告警。见第 3 节。

按外部等待估算，中国区公开上线最早在约 3 个月后：ICP 与 App 备案各约 20 个工作日且通常串行，生成式 AI 登记据二手资料约 2–3 个月，可与备案并行。

## 1. 中国大陆合规

### 1.1 域名 ICP 备案

- **现状。** `README.md` 与 `docs/mobile-launch-checklist.md:31-41` 写明 iOS Debug/Release 均为 `https://8.153.167.11`，域名“不是 App Store 上架的技术前置条件”。`scripts/check-launch-readiness.sh:5-7,60-63` 只把 `marvelschat.com` 的 `clientHold` 记为 warning。`docs/deployment.md:472` 记录阿里云域名控制台显示“未实名”。全仓 `docs/` 中没有 ICP、App 备案或公安联网备案的记录。
- **差距。** 技术上 Apple ATS 接受 IP 证书，但合规上中国区上架需要 App 备案号；App 备案经接入商（阿里云）提交，接入商普遍要求备案主体、服务器和域名信息一致。裸 IP 还意味着 ECS 换 IP 即全量客户端失联（`docs/mobile-launch-checklist.md` iOS 清单第 2 条已承认）。
- **建议。** 先完成 `marvelschat.com` 实名，解除 `clientHold`，经阿里云提交 ICP 备案（主体须为境内企业或个人，社交 + AI 服务建议用企业主体 ⚖️）。备案通过后为 `api.marvelschat.com` 签发证书、加 Nginx server block，在发布检查里把域名项从 warning 改为 failure，再发一版客户端切换 origin（API 路径和数据库无需迁移，README 已说明）。网站开通后 30 日内办理公安联网备案。是否需要增值电信业务经营许可证（ICP 许可证）取决于是否收费，妙讯已有付费 3D 和妙点账本（`miao_point_ledger`），**⚖️** 需确认。
- **工作量。** 工程 2–3 人日（证书、Nginx、两端构建、发布检查）；外部：域名实名数日，ICP 备案约 20 个工作日。

### 1.2 App 备案与应用商店要求

- **现状。** 没有 App 备案号，App 内无备案号展示。iOS 仅 TestFlight；Android 只有 CI 的 Debug 编译（`.github/workflows/quality.yml` “Android debug compile”），没有正式 keystore 和真机验收记录（`docs/mobile-launch-checklist.md` Android 清单）。
- **规则。** 工信部《关于开展移动互联网应用程序备案工作的通知》（工信部信管〔2023〕105号）：在境内提供互联网信息服务的 App 须先备案；分发平台不得为未备案 App 提供分发服务，并在显著位置标注备案号；App 内也要显著展示备案号并链接备案系统。Apple App Store Connect 的中国大陆合规页另要求：AI 聊天、图片视频生成等功能须申报模型或算法备案号，调用他人模型须附授权协议；分发 AI 生成内容或端到端加密即时通信须提交安全评估证明；未验证前新 App 和新版本不在中国区上架，既有 App 须在 2027-01-31 前完成。
- **安卓市场。** 华为、小米、OPPO、vivo、应用宝普遍要求 App 备案号、隐私政策与用户协议入口、账号注销、同意隐私政策前不调用任何个人信息接口（含第三方 SDK）、社交类提交安全评估报告；多数还要求软件著作权证书（iOS 不需要）。各家规范以其开放平台当期文本为准，本轮只找到开发者论坛与经验贴，未取得官方页面。
- **建议。** ICP 通过后立即在阿里云提交 iOS 与 Android 两个包名 `com.wangruoshi.miaoxun` 的 App 备案；同时申请软件著作权。在“设置 → 关于”展示备案号并链接 `beian.miit.gov.cn`。
- **工作量。** 工程 1 人日；外部：App 备案约 20 个工作日，软著常见 1–2 个月（加急可缩短）。

### 1.3 生成式人工智能服务备案或登记

- **现状。** 后端只有一个 OpenAI 兼容通道 `NEW_API_*`（`backend/.env.example:34-47`），另有 DashScope（Tripo 3D、`wan2.7-image-pro`，`backend/.env.example:70-76`）和 Cicadas 生图（`docs/agent-model-configuration.md:24`，`https://api.cicadas.top/v1`、`gpt-image-2`）。生产模型据记录：2026-09-16 为 `deepseek-v4-flash`（`docs/deployment.md:316`）；11-30 起相册与分派为 `gpt-6.2-sol` / `gpt-6.1-sol`，经“原服务端模型连接”和“网关”调用（`docs/handoffs/CURRENT.md:151,164,234`）。文档写明 `agent_runs.provider=new-api` 只是通用标签，无法证明经过哪个中转（`docs/deployment.md:318`）。没有模型方授权协议、备案号或登记记录。
- **规则。**《生成式人工智能服务管理暂行办法》（2023-08-15 施行）第十七条：提供具有舆论属性或社会动员能力的生成式 AI 服务，须做安全评估并履行算法备案。实践中分两条路径：自研或自行运营模型走国家网信办“备案”；通过 API 调用他人已备案模型的应用走属地网信办“登记”，需提交所调用模型的备案名称与编号及授权协议（二手资料：AppInChina、techjacksolutions；截至 2026-06-30 已登记 598 款应用或功能）。Apple 中国区申报同样要求“已批准的备案编号和名称”与模型方出具、点名授权妙讯运营主体的协议。
- **差距。** `gpt-*` 型号名看起来是 OpenAI 系列模型，经第三方网关提供；这类模型不在网信办已备案名单中，也拿不到模型方授权，无法登记或通过 Apple 中国区验证。若网关在境外，用户消息和相册照片会出境（见 1.5）。DeepSeek、通义（DashScope）等已备案模型可以走登记路径，但需要逐项确认具体型号的备案信息。
- **建议。**
  1. 列出所有调用点（文字对话、管家分派、相册视觉检索、转写 `CHAT_MESSAGE_TRANSCRIPTION_*`、翻译、漫画生图、3D 多视图与建模）及各自生产型号，形成“模型清单”。
  2. 面向中国区的所有路径换成境内已备案模型，并从模型方（或其官方云渠道）取得点名授权协议。候选：DeepSeek、通义千问 / 通义万相（DashScope 已接入）、GLM 等。替换后重跑相册检索评测（`tools/chinese-clip-evaluation/`）和漫画样例，确认质量。
  3. 以运营主体向属地网信办申请登记；准备服务说明、安全评估材料、关键词库与测试题库、内容标识方案（1.7）。**⚖️** 是否需要单独算法备案（深度合成服务提供者，《互联网信息服务深度合成管理规定》第十九条）由律师判断。
  4. 登记完成前，中国区版本对 AI 功能按地区关闭，或在 Apple 申报中如实选择并接受中国区暂不上架。
- **工作量。** 工程 5–15 人日（模型替换、回归、评测、按功能开关）；外部：登记约 2–3 个月，备案队列据二手资料中位 61 天。

### 1.4 人脸与深度合成

- **现状。** 3D 形象从用户照片生成四视图和模型。后端要求 `acceptedPhotoRights`、`acceptedAdultSubject`、`acceptedFaceCompletion` 和费用版本（`backend/src/schemas.js:492-506`），记录 `consent_version`（`backend/src/avatar-3d-repository.js:137-145`）；App 文案为“确认拥有照片使用授权，且照片中的人物已成年”（`MiaoxunRN/src/features/station/Avatar3DCreateScreen.tsx:470`）。这是全仓最完整的同意链路。
- **差距。** 深度合成规定第十四条要求提示使用者告知被编辑的个人并取得其单独同意；第十五条要求对生成或编辑人脸等生物识别信息的工具做安全评估。人脸属于敏感个人信息，个人信息保护法要求单独同意并告知必要性和影响。现有勾选没有说明处理目的、第三方（DashScope / Tripo）、保存期限和删除方式。
- **建议。** 把 3D 同意改为单独的敏感信息告知页，列出供应商、用途、保留期和撤回入口；在评估报告中覆盖人脸生成工具。**⚖️** 确认“照片中人物不是本人”时的告知义务如何落实。
- **工作量。** 工程 1–2 人日，文本由律师提供。

### 1.5 个人信息保护

- **隐私政策与同意。** `MiaoxunRN/src` 中没有“隐私政策”“用户协议”或首次启动同意弹窗；`MiaoxunRN/src/features/auth/AuthScreen.tsx` 注册只收昵称、手机号或邮箱、密码。《网络数据安全管理条例》（2025-01-01 施行）第二十一条要求处理规则集中公开、易于访问并以清单列明收集与共享。Apple 5.1.2(i) 要求明确披露与第三方 AI 共享个人数据并取得明确许可。安卓市场要求同意前不调用任何个人信息接口。
  - 建议：起草隐私政策、用户协议、个人信息收集清单、第三方共享清单（OSS、DashScope、Tripo、模型网关、高德、Nominatim 若仍启用）、儿童个人信息规则；首次启动弹窗，未同意不初始化定位、相机、麦克风、相册；注册页勾选；对人脸、位置轨迹、出境、与第三方 AI 共享分别做单独同意；设置页可随时查看和撤回。2–4 人日 + 法律文本。
- **账号注销。** 已实现：`DELETE /api/account` 校验密码后在一个事务内删除用户及关联数据并清理私有存储（`backend/src/routes/account-routes.js:18-31`，`backend/src/account-repository.js:117-191`），App 有“注销账号”入口（`MiaoxunRN/src/features/settings/SettingsScreen.tsx:569`、`DeleteAccountSheet.tsx`）。满足 Apple 5.1.1(v)。
  - 差距：注销同时删除 `agent_runs` 和 `usage_events`（`account-repository.js:171-174`）。标识办法第九条要求特定日志留存不少于六个月，网络安全法也有网络日志留存六个月的要求；条例第二十四条允许在法定保存期内只存储不使用。**⚖️** 确认哪些记录要在注销后留存，建议把必须留存的审计字段转入独立的、到期自动删除的留存表。2–3 人日。
- **数据查阅、复制与转移。** 没有导出接口（全仓无 `/api/me/export` 或同类路由）。条例第二十三、二十五条要求支持查阅、复制，并在条件满足时向指定处理者转移。建议提供异步导出（资料、消息、相册原图、日记、漫画）为加密压缩包，限时下载。3–5 人日。
- **个人信息出境。** 若模型网关或 `api.cicadas.top` 在境外，聊天文本、相册照片和语音转写都构成出境。《促进和规范数据跨境流动规定》第五、七、八条：当年累计不满 10 万人非敏感信息可免于申报；敏感信息（人脸、相册中可能含的敏感图片）不满 1 万人须签标准合同或认证，1 万人以上须安全评估。最简单的做法是让中国区路径只用境内模型（与 1.3 同一动作）。**⚖️** 确认现有网关的落地位置与历史数据是否已出境。
- **必要信息范围。**《常见类型移动互联网应用程序必要个人信息范围规定》：即时通信类必要信息为注册手机号和账号、联系人列表；网络社区类为注册手机号；不得因用户拒绝非必要信息而拒绝基本功能（第四条）。定位、相册、语音等应保持按需申请，现状大体符合（`docs/mobile-launch-checklist.md` 定位不作为首版必需）。

### 1.6 真实身份与未成年人

- **现状。** 注册 `contactType` 可选 `email` 或 `phone`，手机号只做格式校验（`backend/src/schemas.js:13,23-36`），认证路由中没有短信验证码或邮箱验证流程（`backend/src/routes/auth-routes.js`）。年龄只在 3D 流程以“照片人物已成年”勾选出现；全仓没有年龄声明、未成年人模式或监护人功能。
- **规则。** 网络安全法要求即时通信、信息发布类服务在提供服务时要求用户提供真实身份信息（2025-10-28 修正、2026-01-01 施行后条文编号有变化 ⚖️）。深度合成规定第九条：不得向未实名用户提供信息发布服务。《未成年人网络保护条例》（2024-01-01 施行）第三十一条要求信息发布和即时通信服务依法要求未成年人或监护人提供真实身份信息，第四十三条要求社交服务设置未成年人模式，第七条要求显著公布投诉举报途径。生成式 AI 办法第十条要求防范未成年人过度依赖或沉迷。个人信息保护法规定不满十四周岁者的个人信息属敏感个人信息，需监护人同意。Apple 新年龄分级（13+/16+/18+）的问卷须在 App Store Connect 回答，未答则不能提交更新。
- **建议。** 注册改为手机号 + 短信验证码（阿里云短信需签名与模板审核，属付费供应商，需单独授权）；已有邮箱账号在下次登录时补绑手机号。产品先决定是否面向未成年人：若不面向，在协议、注册页和商店分级中声明 18+，注册时年龄声明并拒绝未成年；若面向，需要未成年人模式（时段、时长、功能、内容限制和监护人管理），工作量另估。**⚖️** 律师确认“仅限成年人 + 年龄声明”是否满足条例第四十三条。
- **拟人化互动服务。**《人工智能拟人化互动服务管理暂行办法》（2026-04-10 公布，2026-07-15 施行，二手资料）覆盖模拟人格并提供持续情感交流或陪伴的 AI 服务，对未成年人有更严格要求。妙讯管家和“AI 伙伴”目前定位为任务助手，但小站文案有“AI 伙伴整理成漫画日记”（`MiaoxunRN/src/features/station/StationCreateSheet.tsx:164`）。**⚖️** 由律师判断是否落入范围；若落入，需 AI 身份提示和使用时长提醒等措施。
- **工作量。** 短信验证 3–5 人日；年龄声明与 18+ 路径 1–2 人日；未成年人模式 10 人日以上。

### 1.7 AI 生成内容标识

- **现状。** Agent 消息在聊天中以 Agent 身份头像展示（`MiaoxunRN/src/features/messages/AgentGlyphAvatar.tsx`），能区分发送者是 Agent，但消息正文、漫画图、生成图片、3D 模型及其下载或保存到相册的文件都没有“AI 生成”字样或元数据标记。3D 多视图请求显式设置 `watermark: false`（`backend/src/avatar-3d-wan-multiview.js:132`）。
- **规则。**《人工智能生成合成内容标识办法》（2025-09-01 施行）：第四条要求文本、音频、图片、视频、虚拟场景加显式标识，下载、复制、导出的文件也要带显式标识；第五条要求在元数据中加入内容属性、提供者名称或编码、内容编号等隐式标识；第六条要求内容传播平台核验元数据并对公开内容加提示；第八条要求在用户协议中说明标识方式。配套强制国标 GB 45438-2025 同日施行。
- **建议。** 在 AI 文字消息、漫画、生成图、3D 预览上加统一的显式标签（如“AI 生成”角标）；保存或转发的图片烧录可见标识；服务端写入隐式元数据（按 GB 45438-2025 与 TC260 实践指南的字段）；用户把 AI 图发到公开动态时保留标识并在动态页提示。重新评估 `watermark: false`。在评估报告与登记材料中附标识方案（办法第十一、十二条）。
- **工作量。** 4–6 人日。

### 1.8 安全评估与日志留存

- **现状。** 服务包括私聊、群聊（含二维码入群，`docs/api/chat-group-join.md`）、默认公开的小站动态（`backend/database/016_station_posts.sql:6` 默认 `'public'`）、公开主页和 AI 生成内容。没有安全评估记录。请求日志为结构化 JSON，含 `requestId`、路由、状态、耗时和 `userId`，不含客户端 IP 或端口（`backend/src/request-observability.js:11-49`），写入 journald，仓库中没有留存期配置。
- **规则。**《具有舆论属性或社会动员能力的互联网信息服务安全评估规定》（2018）把论坛、即时通信群组、公众账号、信息分享等列入范围，上线或新增相关功能时须自行安全评估，并通过全国互联网安全管理服务平台提交报告（官方页面本次未能机读，内容按原文记忆，需复核）。Apple 中国区要求该平台的“通过”截图与盖章报告。生成式 AI 办法第十四条要求发现违法内容时停止生成与传输、保存记录并报告。
- **建议。** 按妙讯实际功能编写评估报告：实名、内容审核、举报处置、日志留存、应急处置、AI 安全措施。日志集中到阿里云 SLS（或同类境内服务），留存不少于 180 天，补记客户端 IP 与源端口（经 `TRUST_PROXY_HOPS=1` 取得，`docs/deployment.md:209`）。**⚖️** 律师确认留存字段范围。
- **工作量。** 报告 3–5 人日（依赖第 2 节能力落地）；日志集中 2–3 人日。

## 2. 内容安全

### 2.1 用户内容与 AI 输出审核

- **现状。** 后端 185 个源文件中没有内容审核调用（检索 `moderat`、`审核`、`敏感词`、`textScan`、`imageScan` 只命中群管理撤回、Agent 发布审核和媒体检索提示词）。`backend/src/repositories.js:1039` 的发布能力自述 `needs: ["content_moderation", "post_audits"]`。3D 多视图只在供应商返回 `DataInspectionFailed` 等错误时识别拒绝（`backend/src/avatar-3d-wan-multiview.js:47`），属于供应商侧拦截，不是妙讯的审核。`docs/mobile-launch-checklist.md` 已把相册、语音消息、AI 建站、3D 的“内容审核”列为缺口。
- **范围。** 需要覆盖：昵称、简介、头像、群名与群公告、私聊与群聊文字、图片、视频、文件名、语音消息转写、自定义表情、小站动态、日记与漫画公开内容、AI 建站草稿；AI 侧覆盖用户输入（提示词）和模型输出（文字、生图、3D 参考图）。
- **建议。**
  1. 接入境内内容安全服务（例如阿里云内容安全文本与图片审核，属付费供应商，需单独授权）。同步审核：昵称、群名、公开动态、AI 输入与文字输出；异步审核：图片、视频、语音，结果回写状态并可撤下。
  2. 维护自有关键词库与 AI 测试题库（登记材料也需要），对模型输出加拒答与改写策略。
  3. 私聊内容审核的范围与告知方式 **⚖️** 由律师确认，并写入隐私政策。
  4. 审核结果、命中原因、处置动作写入独立审计表（见 2.3）。
- **工作量。** 8–15 人日。

### 2.2 举报、拉黑与处置

- **现状。** App 与后台都没有举报入口；`social_relationships.status` 在 003 迁移里允许 `'blocked'`（`backend/database/003_social_graph.sql:6`），但没有任何路由或代码写入或读取该值。已有处置能力：后台可停用账号（`PATCH /api/admin/users/:userId/status`，`backend/src/routes/admin-routes.js:288`）和撤销会话；群主或管理员可在 24 小时内撤回成员消息（`backend/src/message-repository.js:858-966`）。后台没有撤下单条消息、动态、图片或群的接口。
- **规则。** App Store 审核指南 1.2：UGC 和 AI 内容创作 App 必须有过滤、举报与及时响应、拉黑和公开联系方式；4.7.1 对聊天机器人同样要求。生成式 AI 办法第十五条要求便捷投诉举报入口、公布处理流程和反馈时限；《未成年人网络保护条例》第七条要求显著公布投诉举报途径。
- **建议。** 在消息、用户主页、群、动态、AI 回复上加“举报”（原因分类、可附证据、提交回执）；加“拉黑”（双方私聊与好友申请失效、对方内容不再出现）；后台新增举报队列、处置动作（撤下内容、限制功能、停用账号、上报）与处理时限；App 内与官网公布客服邮箱或电话和处理时限。
- **工作量。** 举报与拉黑 5–8 人日；后台处置队列 5–8 人日。

### 2.3 审计记录

- **现状。** 已有：`admin_account_mutations`（后台账号与权限变更，12-01 已改为与变更同事务，`docs/handoffs/CURRENT.md` 12-01 接手审查）、`agent_runs` 与 `agent_run_events`、`ai_task_events`、`usage_events`、相册编辑审计。没有内容审核、举报、处置和用户内容撤下的审计。
- **建议。** 新增 `content_moderation_events`、`content_reports`、`moderation_actions`，记录对象、版本、命中、操作人、时间与依据；只追加不改写；按 1.5 处理注销后的留存期。与 2.1、2.2 同批实现，不另计工作量。

## 3. 运维

### 3.1 预发布环境

- **现状。** 没有常驻预发布环境。验证依赖本机隔离 PostgreSQL、模拟器和“远程暂存”目录；生产切换从 `~/Library/Application Support/MiaoxunReleasePreparations/` 下的发布准备目录进行（`docs/handoffs/CURRENT.md:46-62`）。API、数据库、两个 Worker、编码器和备份都在同一台 ECS（`docs/deployment.md:606`）。
- **差距。** 真实 Nginx、证书、WSS、OSS 权限、systemd 重启和迁移锁只能在生产第一次遇到；12-01 切换就在生产暂存阶段两次遇到 npm 解包归属和配置校验问题（`docs/handoffs/CURRENT.md:46`）。
- **建议。** 开一台小规格 ECS 作为预发布：同一份 systemd、Nginx、PostgreSQL 配置模板，独立数据库、独立 OSS Bucket 和独立 RAM 账号，只用合成数据；独立域名如 `staging-api.marvelschat.com`（同样要备案）。发布流程固定为：`main` 打 tag → CI 构建制品 → 部署预发布 → 冒烟 → 同一制品部署生产。
- **工作量。** 5–8 人日，加一台 ECS 的费用。

### 3.2 崩溃与错误上报

- **现状。** `MiaoxunRN`、`backend`、`admin` 的 `package.json` 都没有 Sentry、Bugsnag、Crashlytics、EMAS 等依赖。RN 没有 `ErrorBoundary` 或全局 JS 错误处理，渲染异常会直接结束 App；后台 `admin/src/App.jsx:31-33` 有 ErrorBoundary，但只在页面上提示“当前模块加载失败”，不上报。后端没有 `uncaughtException` / `unhandledRejection` 处理，依靠 systemd `Restart=always`（`deploy/marvels-chat-backend.service.example:13`）。iOS 只有 Apple 自带的崩溃日志和随上传的 dSYM。
- **建议。** 选一套境内可落地的方案，避免把崩溃上下文（可能含用户内容）送出境：自建 Sentry（部署在境内 ECS）或阿里云 EMAS 崩溃分析 / ARMS 前端监控。RN 接入 Hermes source map 上传（Sentry 文档已有 Hermes 流程）、原生崩溃、ErrorBoundary 与“出错了，重试”页；后端接入请求错误与进程级异常并带 `requestId`；后台同一项目。上报内容去除消息正文与 token，写入隐私政策。
- **工作量。** 3–5 人日。

### 3.3 可用性监控与告警

- **现状。** `/api/health`、`/api/ready` 已有（README）；后台有 `/api/admin/monitoring` 只读视图。没有外部拨测、告警渠道（检索 `dingtalk`、`feishu`、`webhook`、`alert` 无结果）或值班约定。备份每周人工检查（`docs/production-operations.md`），备份 systemd 单元没有 `OnFailure`。
- **建议。** 阿里云云监控站点拨测 `/api/health`、`/api/ready`、WSS 握手和后台首页，每分钟一次，连续失败推送到负责人手机（短信或钉钉 / 飞书）；ECS 磁盘、内存、PostgreSQL 连接数与证书剩余天数阈值告警；备份与证书续期单元加 `OnFailure=` 通知；Worker 心跳超时告警。写一页值班与升级说明放进 `docs/production-operations.md`。
- **工作量。** 2–3 人日。

### 3.4 结构化日志

- **现状。** 后端请求日志已是 JSON 一行一条，带 `requestId` 并回写 `X-Request-ID` 响应头（`backend/src/request-observability.js:11-49`），错误响应在生产隐藏内部信息。`console.*` 直接调用仍在 9 个文件中。日志只在 journald，仓库无留存与轮转配置。
- **建议。** 统一用一个 logger 输出 JSON；补客户端 IP；journald 转发到 SLS 并设 180 天以上留存（与 1.8 同一动作）；客户端把 `X-Request-ID` 带进错误上报，便于端到端追查。
- **工作量。** 计入 1.8。

### 3.5 备份与恢复演练

- **现状（确认较强）。** 每六小时备份，本机保留 30 天，客户端 AES-256-GCM 加密后上传独立 OSS Bucket，当前版本保留 90 天（`docs/database-backup.md:8-29`）；备份、应用和人工只读身份分离（`docs/production-operations.md`）；恢复私钥只在负责人 Mac 钥匙串；2026-09-15 完成一次真实异地下载、解密和隔离恢复。每次生产切换都做停写 dump 并在隔离库实际恢复核对（例：`docs/handoffs/CURRENT.md:47`）。
- **差距。** 季度演练按 09-15 推算应在 2026-12-15 前完成下一次；备份失败没有主动告警（3.3）；OSS 业务媒体 Bucket `marvels-chat` 的版本控制或跨区域复制未在文档中说明；单台 ECS 故障时的 RTO 只能靠重建。
- **建议。** 按期完成季度演练并记录 RPO/RTO；确认业务 Bucket 开启版本控制；写一页“ECS 整机丢失”的重建步骤并在预发布环境演练一次。
- **工作量。** 2–3 人日。

### 3.6 WebSocket 代理

- **现状。** 后端 `ws` 服务 `noServer: true, maxPayload: 512`，会话失效时以 1008 关闭（`backend/src/realtime-gateway.js:38,54`），没有服务端 ping/pong 心跳。客户端断线按退避重连，也没有应用层心跳（`MiaoxunRN/src/features/session/useRealtimeChannel.ts:155-172`）。`deploy/` 只有后台的 Nginx `location` 示例，没有 API 与 `/api/realtime` 的 server 配置，生产 Nginx 配置不在版本库。`docs/deployment.md:310-312` 记录过 TLS 握手间歇失败。
- **差距。** 空闲连接会在 Nginx 默认 `proxy_read_timeout`（60 秒）后被断开，移动网络下半开连接要靠下一次发送失败才能发现；真实代理配置无法评审和复现。
- **建议。** 把生产 API server block（含 `Upgrade`/`Connection` 头、`proxy_read_timeout`、`proxy_send_timeout`、证书路径、`limit_req`）脱敏后提交到 `deploy/`；服务端每 25–30 秒 ping，两次无 pong 即 `terminate()`；客户端回到前台立即重连并增量同步。拨测覆盖 WSS 握手（3.3）。
- **工作量。** 1–2 人日。

### 3.7 密钥与访问控制

- **现状（较好）。** 生产环境文件 `root:marvels 0640`、备份环境 `root:root 0600`，机器账号与人员账号分离，恢复私钥不上服务器（`docs/production-operations.md`）。对 `git ls-files` 做的常见密钥特征扫描没有命中，仅有 RN 模板自带的 `debug.keystore`。
- **差距。**
  - GitHub 仓库 `wangruoshi1991/marvelsChat` 为公开仓库（GitHub API `visibility: public`），其中有生产 IP、RAM 账号名、服务器路径、App Store Connect 团队与应用链接和完整运维流程。
  - 后台 `/admin/` 在公网 IP 上只靠账号密码，没有来源 IP 限制或二次验证（`deploy/miaoxun-admin-location.nginx.example`）。
  - 没有密钥轮换周期记录（模型 Key、OSS AccessKey、数据库密码）。
- **建议。** 仓库改为私有（需仓库所有者操作；当前账号无 admin 权限）；后台加 IP 白名单或 VPN，并加 TOTP 二次验证；写明各类密钥的轮换周期与负责人。
- **工作量。** 2–4 人日。

### 3.8 限流

- **现状。** 25 个文件使用进程内 `Map` 限流器（`backend/src/rate-limit-service.js:10-80`），例如登录 5 分钟 12 次、注册 10 分钟 8 次、注销 1 小时 5 次（`backend/src/routes/auth-routes.js:33-47`，`backend/src/routes/account-routes.js:5-10`），键使用经 `TRUST_PROXY_HOPS=1` 得到的客户端 IP。Tair/Redis 已开通但没有运行时消费者（`docs/deployment.md:212`）。
- **判断。** 单 API 进程时，进程内限流能起作用；缺点是重启清零、API 与 Worker 不共享、无法横向扩容。不算上线阻断。
- **建议。** 上线前在 Nginx 对 `/api/auth/*` 和生成类接口加 `limit_req` 作为第二层；扩到多实例之前把限流迁到 Redis（Tair）。生成类接口按账号的每日额度要与内容审核和计费一起设计。
- **工作量。** Nginx 层 0.5 人日；Redis 迁移 2–3 人日。

## 4. 发布流程

### 4.1 分支保护与必需 CI

- **现状。** `.github/workflows/quality.yml` 在每次 push 与 PR 上运行整仓检查、后端镜像、迁移重放、隔离 PostgreSQL 回归、Android Debug 编译和 Playwright；942f16a 的运行结论为 success。GitHub API 显示 `main` 未保护（`protected: false`，规则集为空），直接 push 到 `main` 不受 CI 约束。
- **建议。** 开启 `main` 保护：禁止 force push 与删除，合并前要求 `Repository quality gate`、`PostgreSQL migration replay` 等检查通过，要求线性历史。需要仓库 admin（当前账号只有 push 权限）。
- **工作量。** 0.5 人日。

### 4.2 生产与 `main` 对齐、可复现制品

- **现状。** 生产据记录运行 `miaoxun-album-chat-compat-091-20261201-frozen`，75 份迁移（`docs/handoffs/CURRENT.md:46`）；`main` 有 90 份迁移（`backend/database/` 到 `091_*`）。该冻结包“沿用在用 Web 前端制品，完整历史源码暂未恢复”（`docs/handoffs/CURRENT.md:62`）。Build 73 的发布副本漏带 `main` 已有的聊天安全区修复（`docs/handoffs/CURRENT.md:22`）。发布在 `~/Library/Application Support/MiaoxunReleasePreparations/` 下的副本和补丁中组装。
- **差距。** 线上运行的代码无法从某个 Git 提交重建，回滚依赖保留的旧 runtime 目录；修复可能在发布副本之间丢失。
- **建议。** 规定“生产只部署从带 tag 的 `main` 提交由 CI 构建的制品”。一次性工作：在预发布环境把 `main`（90 份迁移）部署到生产数据的恢复副本上验证，再按现有停写、备份、迁移流程把生产升级到 `main`；此后发布准备目录只存证据，不存源码补丁。iOS 与 Android 发布也从同一 tag 构建。
- **工作量。** 5–10 人日（含一次受控的生产迁移，需单独授权）。

### 4.3 版本、标签与回滚

- **现状。** 仓库只有 6 个 `archive/*` 标签，没有 GitHub Release。iOS `MARKETING_VERSION = 1.0`、`CURRENT_PROJECT_VERSION = 63`（`MiaoxunRN/ios/MiaoxunRN.xcodeproj/project.pbxproj:349-391`），而 TestFlight 最新为 73，构建号在归档时覆盖（`docs/handoffs/CURRENT.md:41`）。Android 版本由 `MIAOXUN_VERSION_CODE` 等参数传入，Release 要求 ≥48（`MiaoxunRN/android/app/build.gradle`）。回滚步骤按发布记录逐次写在 `docs/deployment.md`，原则是优先前向修复。
- **建议。** 每次生产部署打 `backend-YYYYMMDD-<sha>` 标签，每个上传的客户端打 `ios-1.x.y-<build>`、`android-1.x.y-<code>` 标签；构建号写回仓库；公开上线时把版本从 1.0 改成有含义的语义化版本并写更新说明。把“回滚到上一 runtime + 迁移只前进”的通用步骤写成一节，在预发布环境演练。
- **工作量。** 1–2 人日。

### 4.4 iOS 审核准备

| 项目 | 现状 | 差距与建议 |
| --- | --- | --- |
| 账号注销 5.1.1(v) | App 内可注销（1.5） | 满足 |
| 登录方式 | 自有手机号 / 邮箱账号，无第三方登录 | 不触发“使用 Apple 登录”的要求；改短信验证后需准备审核演示账号 |
| UGC 1.2、聊天机器人 4.7.1 | 无过滤、举报、拉黑、公开联系方式 | 阻断，见第 2 节 |
| 第三方 AI 共享 5.1.2(i) | 无披露与同意 | 阻断，见 1.5 |
| 隐私清单 | `PrivacyInfo.xcprivacy` 声明文件时间戳、开机时间、UserDefaults 三类 API 原因，`NSPrivacyTracking=false`，无 `NSPrivacyCollectedDataTypes` | 补齐收集的数据类型（联系方式、用户内容、照片、音频、位置、用户 ID），与 App Store Connect 隐私标签一致 |
| 权限说明 | 相机、麦克风、语音识别、照片读写、定位、本地网络均有中文用途说明（`MiaoxunRN/ios/MiaoxunRN/Info.plist`） | 补英文本地化；每次归档核对文案（Build 73 曾遗漏，`docs/handoffs/CURRENT.md:36`） |
| 年龄分级 | 未记录新问卷答复 | 在 App Store Connect 回答，按 1.6 的决定选择 16+ 或 18+ |
| 中国大陆合规申报 | 未申报 | 需要 AI 备案号与授权、安全评估证明（1.2、1.3、1.8） |
| 支持与隐私网址 | 未在仓库中找到 | 需要可访问的隐私政策与支持页（域名备案后托管） |
| UIScene | 另一会话的移动端基础架构计划指出 `main` 没有 UIScene，Build 73 用 iPhoneOS 27.2 SDK 归档 | 按该计划的 P1a 先修，并在 iOS 27 真机上验证启动 |

- **工作量。** 除第 1、2 节已计入的部分外，约 2–3 人日。

### 4.5 Android 上架准备

- **现状。** `targetSdkVersion = 36`、`minSdkVersion = 24`（`MiaoxunRN/android/build.gradle:4-6`），满足 Google Play 2026-08-31 起 API 36 的要求。Release 构建强制要求外部提供的 keystore 与公网 HTTPS origin（`MiaoxunRN/android/app/build.gradle`），仓库没有正式 keystore 的保管记录。清单声明了 `READ_EXTERNAL_STORAGE`、`WRITE_EXTERNAL_STORAGE`、`ACCESS_MEDIA_LOCATION`、`BLUETOOTH_CONNECT` 等权限。没有 Android 真机验收记录，也没有推送。
- **建议。** 生成正式 keystore 并离线备份（丢失后无法更新已上架应用）；收紧旧存储权限到实际需要的 API 级别；首次启动隐私弹窗与“同意前不调接口”自检（华为等市场以调用栈驳回）；准备 App 备案号、软著、隐私政策链接、测试账号和安全评估报告；完成两款主流国产机型真机回归。国内发布以华为、小米、OPPO、vivo、应用宝为主，Google Play 不是中国区渠道。
- **工作量。** 5–8 人日（不含市场审核等待）。

## 5. 优先级清单

工作量为工程人日，不含律师和监管等待。

### 公开上线前必须完成

| # | 事项 | 章节 | 工程 | 外部等待 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| 1 | 中国区模型全部换成境内已备案模型，取得授权协议，办理属地登记 | 1.3 | 5–15 | 2–3 月 | 运营主体、律师 |
| 2 | 域名实名、ICP 备案、切换到域名 origin，App 备案并在 App 内展示备案号 | 1.1、1.2 | 3–4 | 各约 20 工作日 | 域名实名 |
| 3 | 安全评估报告并在全国互联网安全管理服务平台提交 | 1.8 | 3–5 | 视平台 | 4–8 项先落地 |
| 4 | 用户内容与 AI 输入输出审核 | 2.1 | 8–15 | 供应商开通 | 付费授权 |
| 5 | 举报、拉黑、后台处置队列、公开联系方式 | 2.2、2.3 | 10–16 | 无 | 无 |
| 6 | 隐私政策、用户协议、首次同意、单独同意、出境处理 | 1.4、1.5 | 3–6 | 律师起草 | 1.3 模型清单 |
| 7 | AI 生成内容显式与隐式标识 | 1.7 | 4–6 | 无 | 无 |
| 8 | 手机号短信验证 | 1.6 | 3–5 | 短信签名审核 | 付费授权 |
| 9 | 未成年人策略（18+ 声明与年龄门槛，或未成年人模式） | 1.6 | 1–2 起 | 律师判断 | 产品决定 |
| 10 | 生产对齐 `main`，tag 构建，`main` 分支保护 | 4.1、4.2、4.3 | 6–12 | 无 | 预发布环境 |
| 11 | 崩溃上报（RN、后端、后台）与 RN ErrorBoundary | 3.2 | 3–5 | 无 | 选型 |
| 12 | 拨测与告警、备份失败通知 | 3.3 | 2–3 | 无 | 无 |
| 13 | 日志集中与 180 天以上留存，补客户端 IP；注销后的审计留存 | 1.5、1.8 | 4–6 | 无 | 律师确认字段 |
| 14 | iOS 隐私清单、隐私标签、年龄分级、中国区申报、UIScene | 4.4 | 2–3 | Apple 审核 | 1–3 项 |
| 15 | Android 正式签名、权限收紧、市场材料、真机回归 | 4.5 | 5–8 | 市场审核、软著 | 1–3 项 |
| 16 | 仓库改私有，后台 IP 限制与二次验证 | 3.7 | 2–4 | 无 | 仓库所有者 |

合计工程约 65–115 人日。外部等待最长的是第 1、2 项，应最先启动并与工程并行。

### 上线后尽快完成

| 事项 | 章节 | 工程 |
| --- | --- | --- |
| 常驻预发布环境（第 10 项可先用临时环境） | 3.1 | 5–8 |
| WebSocket 心跳与 Nginx 配置入库 | 3.6 | 1–2 |
| 数据导出（查阅、复制、转移） | 1.5 | 3–5 |
| 限流：Nginx `limit_req` 立即做；多实例前迁 Redis | 3.8 | 0.5 + 2–3 |
| 季度恢复演练（2026-12-15 前到期）、业务 Bucket 版本控制、整机重建演练 | 3.5 | 2–3 |
| 密钥轮换周期、值班与升级说明 | 3.3、3.7 | 1 |
| 拟人化互动服务适用性评估（若适用则转为阻断） | 1.6 | 视结论 |
| 未成年人模式（若选择面向未成年人则转为阻断） | 1.6 | 10 起 |

### 需要律师确认的问题

1. 运营主体类型，以及是否需要 ICP 经营许可证（已有付费 3D 与妙点）。
2. 走“登记”还是“备案”，是否另需深度合成算法备案。
3. 现有网关与 `api.cicadas.top` 的落地位置，历史数据是否已出境，需要补做什么。
4. 注销后哪些日志和审计必须留存、留存多久。
5. 私聊内容审核的范围与告知方式。
6. “仅限成年人 + 年龄声明”能否满足未成年人模式要求。
7. 妙讯管家与 AI 伙伴是否属于拟人化互动服务。
8. 2025 年修正后的网络安全法条文编号与新增 AI 条款对本服务的影响。

## 6. 来源

官方文本（2026-12-01 访问）：

- 国家网信办等七部门：[《生成式人工智能服务管理暂行办法》](https://www.cac.gov.cn/2023-07/13/c_1690898327029107.htm)，第十条、十二条、十四条、十五条、十七条。
- 国家网信办等四部门：[《人工智能生成合成内容标识办法》](https://www.cac.gov.cn/2025-03/14/c_1743654684782215.htm)，第三至九条、十一至十四条。配套强制国标 GB 45438-2025 的发布与施行日期见下方二手资料。
- 国家网信办等三部门：[《互联网信息服务深度合成管理规定》](https://www.cac.gov.cn/2022-12/11/c_1672221949354811.htm)，第九、十、十四、十五、十七、十九条。
- 国务院：[《网络数据安全管理条例》](https://www.gov.cn/zhengce/content/202409/content_6977766.htm)（国令第790号），第二十一、二十三至二十五条。
- 国务院：[《未成年人网络保护条例》](https://www.gov.cn/zhengce/content/202310/content_6911288.htm)（国令第766号），第七、二十、三十一、三十二、三十四、四十二、四十三条。
- 国家网信办：[《促进和规范数据跨境流动规定》](https://www.cac.gov.cn/2024-03/22/c_1712776611775634.htm)，第五、七、八条。
- 国家网信办等四部门：[《常见类型移动互联网应用程序必要个人信息范围规定》](https://www.cac.gov.cn/2021-03/22/c_1617990997054277.htm)，第四条、第五条。
- 国家网信办、公安部：[《具有舆论属性或社会动员能力的互联网信息服务安全评估规定》](https://www.cac.gov.cn/2018-11/15/c_1123716072.htm)。本次页面未能机读，条文需复核。
- Apple：[View China mainland compliance information](https://developer.apple.com/help/app-store-connect/manage-compliance-information/view-china-mainland-compliance-information/)（AI 备案与授权、安全评估、2027-01-31 期限）。
- Apple：[App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)（1.2、4.7.1、5.1.1(v)、5.1.2(i)）；[年龄分级新要求](https://developer.apple.com/news/upcoming-requirements/?id=07242025a)。
- Android Developers：[Meet Google Play's target API level requirement](https://developer.android.com/google/play/requirements/target-sdk)。
- Sentry：[Uploading Source Maps with Hermes](https://docs.sentry.io/platforms/react-native/sourcemaps/uploading/hermes/)。

二手资料（官方原文本次未取得）：

- 工信部 App 备案通知（工信部信管〔2023〕105号）：[AppInChina 英译全文](https://appinchina.co/government-documents/notice-of-the-ministry-of-industry-and-information-technology-on-the-record-filing-of-mobile-internet-apps/)、[Norton Rose Fulbright](https://www.nortonrosefulbright.com/en/knowledge/publications/9a7191d2/new-record-filing-requirements-for-internet-application-programs)、[腾讯云 APP 备案常见问题](https://cloud.tencent.com/document/faq/243/97691)。
- GB 45438-2025《网络安全技术 人工智能生成合成内容标识方法》：[Lexology](https://www.lexology.com/library/detail.aspx?g=b427f897-efdd-481d-90ca-a8fabf57ba87)、[DGC Briefings](https://dgcbriefings.substack.com/p/china-finalised-measures-for-labelling)。
- 生成式 AI 登记与备案的区别和统计：[AppInChina AIGC Registration](https://appinchina.co/blog/the-complete-guide-to-chinas-aigc-registration/)、[techjacksolutions CAC Filing Guide](https://techjacksolutions.com/ai-governance-china/cac-filing/)、[Digital Policy Alert](https://digitalpolicyalert.org/change/12565-chinese-cyberspace-administration-registration-of-generative-ai-services)、[China AI Dispatch](https://chinaaidispatch.substack.com/p/chinas-ai-filing-queue-has-lengthened)。
- 《人工智能拟人化互动服务管理暂行办法》：[China Law Translate](https://www.chinalawtranslate.com/en/human-like-ai/)、[JETRO](https://www.jetro.go.jp/biznews/2026/04/ce8f728783476688.html)。
- 网络安全法 2025 年修正：[Monolith Law](https://monolith.law/cross-border/china-cybersecurity-law-prc-penalties-extraterritorial-compliance)、[Sakiyomi](https://sakiyomi.co.jp/articles/china-20251028-national-peoples-congress-standing-committee-decision-on-revision-of-the-cybersecurity-law-of-the-peoples-republic-of-china/)。
- 安卓市场“同意前不得获取个人信息”驳回示例：[华为开发者论坛](https://developer.huawei.com/consumer/cn/forum/topic/0202621786307640056)。
