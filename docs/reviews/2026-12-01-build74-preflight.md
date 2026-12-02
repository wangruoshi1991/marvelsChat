# 2026-12-01 Build 74 发布预检

预检对象是 GitHub `main` 的 `942f16aab737fcc7b7611d183a43d53e182098eb`。正式移动端源码树为 `55e8c154f427a10957ca6c194442b01a7492abb2`。构建前后工作树干净，GitHub CI 对该提交 16 项全通过。 [GitHub CI](https://github.com/wangruoshi1991/marvelsChat/actions/runs/46600721588)

## iOS 候选

- Xcode 27.2 从正式工作树重新生成未签名的 iPhoneOS Release 1.0（74）。本次从命令行传入构建号 74；工程默认值仍为 63。在未签名候选预检时，App Store Connect 最新上传为 73，状态为「正在测试」，当时列表未见 74。上传前再次核对版本占用。 [Apple 构建列表](https://appstoreconnect.apple.com/teams/f5083324-f212-4392-ad27-dcbc8402fe74/apps/6783301943/testflight/ios)
- 包含聊天安全区、跨册结果、全屏翻图和妙页语音入口，链接 iOS Speech。Metro 输出与已验候选字节相同，Hermes 反汇编在归一化 DerivedData 路径后完全一致。正式 Bundle、HTTPS、ATS、最低 iOS 15.1 和隐私用途通过比对。新 App 的 dSYM UUID 匹配，四个内嵌框架都有 UUID 匹配的既有 dSYM。
- 已留存同版本的本地未签名 `.xcarchive`。归档以正式 Bundle、正式 HTTPS 和系统 Speech 构建，归一化 Hermes 反汇编与已验候选完全一致，App 和四个框架的 dSYM 均通过 UUID 核验。 [本地归档](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-main-20261201.vwdxq0/MiaoxunRN-1.0.74-unsigned.xcarchive>) · [归档回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-main-20261201.vwdxq0/unsigned-build74-archive-receipt.json>)
- 从同一提交重新生成 Apple Development 签名归档。严格验签、正式 HTTPS、App 和四个框架 dSYM 核对通过，归一化 Hermes 字节码摘要与未签名候选相同。构建使用本机匹配锁文件的 CocoaPods 1.16.2 和既有 Pods，从零安装仍需补齐 `bundle check` 报告的 8 个锁定 gem。 [签名归档](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-signed-20261201.1PHXxmup/MiaoxunRN-1.0.74.xcarchive>)
- Xcode Organizer 从 1.0（74）进入 Validate App。Apple 云端签名覆盖 App 和四个内嵌框架。北京时间 16:51:54，App Store Connect 校验成功，0 错误、0 警告。Organizer 归档状态为 Validated，任务为 validate。TestFlight 上传仍待单独授权。 [脱敏校验回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-signed-20261201.1PHXxmup/build74-organizer-validation.json>)
- 定向后端 37 项、RN 4 套 108 项、隔离 PostgreSQL 18 专业会话 39 项通过。整仓 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 通过。此前已验模拟器覆盖底栏返回、全屏滑动、跨册回图及以转写替身触发的妙页语音直发。模拟器语音使用转写替身，实际麦克风和系统识别待设备验收。

## 生产配套

- 公网 HTTPS 的 health、ready、Agent 目录与后台首页为 200；未登录相册接口为 401。通过既有 SSH 运维入口只读确认 API、两个 Worker 和实际运行的 Chinese-CLIP 编码器正常，回环编码器 ready 为 200，定时备份最近一轮成功。
- 活动冻结制品 `miaoxun-album-chat-compat-091-20261201-frozen` 的 341 个清单文件摘要全匹配。生产迁移账本实读 75 份，全部与正式源码校验和匹配。正式主线候选有 90 份迁移，线上缺 072–086，087–091 已应用。当前生产有相册聊天协议，缺少本轮的超时错误投影及部分新聊天接口；公网图片历史和聊天地图入口均为 404，完整候选中的相关入口依赖服务端能力。
- 用户选择完整主线配套。候选以 `942f16a` 为边界，包含同源 API、AI Worker、媒体 Worker、后台和内嵌 Avatar Web 构建制品，runtime 清单 376 个文件。本地开发中的对话改名、私密相册移图、追加标签及迁移 092–093 留在后续版本。本次在隔离 PostgreSQL 18.4 从冻结包回放 75→90，原校验和、执行时间及合成账号、相册和照片行一致，重跑新增 0。上线窗口仍需以当时生产备份核对恢复点及实际数据。若新迁移已写入或已受理新合同请求，优先暂停受理并前向修复，旧程序和旧数据库快照回退须确认匹配恢复点及其后的写入影响。

- 已准备本地切换包，附 376 和 341 文件归档与逐项 SHA-256、升级前后的账本和 15 条待执行迁移清单。Linux x86-64 通过锁文件安装和原生 Sharp 校验。同一归档的 API 与双 Worker 在隔离 90 账本上实际启动，readiness 为 200。停止双 Worker 后，liveness 仍是 200，readiness 返回 503。未登录的相册、图片历史、聊天地图和后台接口为 401。用冻结 75 份归档在隔离 PostgreSQL 18 复验切换门槛。目标库不匹配时保持 75，正确库补齐 15 后为 90，再跑新增 0。切换手册列出停写、备份恢复验收、三服务同源和保留升级后写入的回退边界，并保留窗口内的现场复核步骤。 [切换手册](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-backend-942f16a.FjlyyJnr/CUTOVER.md>) · [制品回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-backend-942f16a.FjlyyJnr/artifact-receipt.json>) · [隔离迁移门槛](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-backend-942f16a.FjlyyJnr/migration-gate.log>) · [双 Worker 就绪](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-backend-942f16a.FjlyyJnr/linux-amd64-exact-runtime.log>)

## 真实模型复验范围

- 目标是一条正常 App 相册会话消息，使用认可的生产专用测试账号，仅含两张已授权并完成索引的公开测试图片，分属两个私密相册。确认模型分派、成功工作区、原回复就地交付两张、鉴权原图读取，以及同消息键读取原回执时不重复派发。保留脱敏的请求阶段、时间、状态和计量，测试正文、图片及凭据不进入交接。
- 一条用户消息会触发分派、工具规划、查询解析和对候选逐张复核。两张已索引图片的纯图片场景预计最多 5 次模型请求，先验证测试账号确实只有这两张可查图片。超时、响应状态不明或计量异常时停止并读取原结果，避免新建消息再试。准备素材或账号若涉及生产写入，以及试验后的生产数据清理，各按明确范围执行。

## 结论

同源 Build 74 已完成本地签名归档和 Apple 云签名校验。后端按完整主线准备。生产停写与切换窗口、真实模型复验及 TestFlight 上传仍待分别确认。
