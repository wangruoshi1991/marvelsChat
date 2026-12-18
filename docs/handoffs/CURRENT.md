# 妙讯当前交接入口

更新：2026-12-18。先读 AGENTS、README、docs/README，再核对 Git 与实际运行。日期记录只证明当时状态，不延续部署、上传或付费授权；保留已有修改，不写入密钥、生产身份或私人内容。

11 月 17 日及更早阶段的实施、发布与设备验收记录见[历史交接档案](2026-11-18-handoff-history.md)。

#### 2026-12-18 四个并行功能 PR 合并

- PR #49 启动动画 token 收敛（+19/-10）：7 处硬编码字号/间距/圆角替换为 fontSizes/spaces/radii token，reduceMotion null 三态测试补齐。
- PR #48 我页日记/相册列表入口 + 收藏提示（+178/-12）：日记、相册从我页直达 StationContentListScreen，收藏接口缺失则显示提示，切号隔离有回归测试。
- PR #50 讯页会话列表拆分（+2781/-2166）：ThreadListScreen 2194→120 行，拆出 14 个 thread-list/ 模块，FlashList 行为、手势、Swift 桥接路径无变化。
- PR #51 聊天域五个大文件拆分（+7265/-5836）：五个入口均达到目标行数，对外签名未变，新模块落在 messages/chat/ 与 messages/group-chat/ 内。
- 整仓检查通过，架构例外及运行时环为 0，Metro iOS 4140 条。
- 下一步：设备验收（使用 docs/plans/2026-12-17-device-acceptance-checklist.md）。清单保存在本地 review-fixes-20261203 工作树。

#### 2026-12-17 移动端架构阶段 5，会话与协作依赖迁移

- `codex/architecture-phase5-collab` 基于 #46 合并提交 `eb5e1fa`，进入草稿 PR 审查。跨域例外 9 → 5 → 2 → 0，三批的 TypeScript、零警告 lint、架构检查和运行时环专项均通过。架构错误、运行时环和含类型引用的环均为 0。
- A 批移除 `agents` 4 条。语音快捷入口直接使用共享触感函数和 `miao/public.ts`，身份及相册授权复用消息和小站的公开入口。导航 1 套 68 项，拒权、取消、触感、授权和身份校验 4 套 128 项通过。Metro 4,088 项。
- B 批移除 `assist` 3 条。持久引用及任务、协作状态文案分别经过 `ai/public.ts`、`workspaces/public.ts`。类型环为 0，保留 `AIAssistObjectReference` 的原定义。辅助请求 1 套 10 项，任务与协作回归 4 套 68 项通过。Metro 4,090 项。
- C 批移除 `session` 2 条。消息来源解析与实时入群通知分别复用 `assist/public.ts`、`messages/public.ts`。按 `useMessageActions useRealtimeChannel` 筛选测试文件名命中 0，改用 `--findRelatedTests` 指定两个 hook 源文件，16 套 443 项通过，含 `sessionSync` 的入群队列查询失效。按套件名另跑消息来源、入群通知与切号等 7 套 87 项通过，两组有重叠。
- 全量 Jest 178 套 2,359 项通过。整仓检查与 11 项架构规则测试通过。Metro 从 `index.js` 解析 iOS 生产依赖 4,087 → 4,090 项，仅新增 3 个公开入口，原 9 条直接引用均已消除。压缩 JS 7,642,419 → 7,644,218 字节，增加 1,799 字节（约 0.024%），gzip 后增加 655 字节。两次构建均出现 React Native 的 `ReactNativeFeatureFlags` 文件路径解析提示。
- 下一步核对草稿 PR 的 CI 和独立审查。设备验收覆盖语音拒权与取消、相册授权与撤权、任务重试、协作状态、切号和实时入群通知。收藏列表接口、日记和相册列表入口 `StationContentListScreen` 的去留待 Gary 决定。

#### 2026-12-17 移动端架构阶段 4，展示与交互依赖迁移已合入 main

- [PR #46](https://github.com/wangruoshi1991/marvelsChat/pull/46) 经 Claude 独立审查和 Gary 确认，于北京时间 2026-12-17 15:52 合入 `main`。[合并提交 `eb5e1fa`](https://github.com/wangruoshi1991/marvelsChat/commit/eb5e1faeab64a3fef5ab38046fd2da94c5d788f0) 的父提交为 `153392b` 和 `2e14df9`，文件树与审查版本 `2e14df9` 一致。
- 合并前 CI 38/38 通过，含[分支推送检查](https://github.com/wangruoshi1991/marvelsChat/actions/runs/49999922761)和 [PR 检查](https://github.com/wangruoshi1991/marvelsChat/actions/runs/49999941996)。
- 妙页 12 条、搜索 3 条、公开资料、设置、站点文档各 1 条改用所属域公开入口。[跨域例外](../architecture-baseline.md) 27 → 15 → 9，剩余 9 条与原基线逐条一致，新增例外、架构错误、运行时环和类型环均为 0。
- 搜索从 `agents/index.ts` 读取 `VoiceShortcutDock`。首次全量 Jest 暴露聊天草稿读权限文案时连带加载语音动画，3 套测试因动画曲线缺失而中断。聊天草稿和协作面板改从 `agents/public.ts` 读取 `agentScopeListLabel`。Metro 验证该入口无法到达语音组件。10 个调用文件仅调整导入，7 个入口仅补导出。
- 两批定向 Jest 分别通过 2 套 46 项、4 套 90 项，补充回归 8 套 392 项。全量 Jest 178 套 2,359 项通过。TypeScript 零诊断、lint 零警告，`check-repository.sh`、`check-architecture.sh`、运行时环专项、架构规则测试 11 项和 `git diff --check` 通过。
- Metro 从 `index.js` 解析 iOS 生产依赖，前后均为 4,087 项，文件集合相同。18 处调用全部经 9 个公开入口到达原实现，旧直接引用为 0。压缩 JS 从 7,641,438 增至 7,642,419 字节，增加 981 字节（约 0.013%）。基线和本次构建均提示 React Native 的 `ReactNativeFeatureFlags` 通过文件路径解析。

#### 2026-12-17 移动端架构阶段 3，类型引用迁移已合入 main

- [PR #45](https://github.com/wangruoshi1991/marvelsChat/pull/45) 从 `3df5f97` 开发，经审查后合入 `main`，合并提交 `153392b`。36 个旧路径调用文件已直引 `models/language.ts`，含跨功能域 31 个、应用层 3 个、会话域内 2 个。旧路径语言导入和会话域语言重导出均为 0。
- 31 条涉及语言的跨域例外及其他 5 条类型例外已消除。混合导入中的会话类型以及头像、辅助和滚动类型改用所属域公开入口。[跨域例外](../architecture-baseline.md) 63 → 27，余下的运行时例外逐条与基线一致。39 个改动源码文件的 TypeScript 转译结果逐一比对相同。
- `npx tsc --noEmit` 零诊断，`npx jest --runInBand` 全量 178 套、2,359 项通过。零警告 lint、`check-repository.sh`、`check-architecture.sh`、运行时环专项和 `git diff --check` 通过。架构规则测试 11 项通过，架构错误、运行时环及类型环均为 0。
- 合并前 CI 38/38 通过，Metro iOS 生产依赖 4,087 项。

#### 2026-12-17 移动端第三轮，UI 偏好与调色板

- 分支 `codex/ui-preferences-palette-round3` 基于 #43 合并提交 `8ea5df8`。[PR #44](https://github.com/wangruoshi1991/marvelsChat/pull/44) 经 Claude 复核及 Gary 确认后合入 `main`，合并前 CI 38/38 通过。合并提交 `3df5f97` 与审查版本 `a5da28b` 的文件树一致。
- `4cfed69` 将妙页任务卡片、任务流、会话默认值和设置页接入 `features/ui`。预览与渲染共用页面和手势清单。RN 退出二楼的本地距离、速度阈值和动画时长为 88 / 0.55 / 220，服务端默认值为 55 / 0.35 / 160。已保存偏好优先。旧版 `/api/me/ui-preferences` 仍有独立读写路径，UI Agent 使用 `station_config.uiPreferences`。Jest 按 Metro 的依赖路径载入共享契约，验证默认值、受保护入口、注册控件和会话隔离。
- 调色板通过 `ThemeColors.variant` 区分具体用色，路由继续使用 `scheme`。二楼复用工作区颜色，检索卡片从小站公开入口读取颜色。测试逐项核对六种路由的明暗色值、嵌套工作区按钮和相同色值下的主题判断。
- 两次 `./scripts/check-repository.sh` 通过，含 RN 格式、零警告 lint、TypeScript 与全量 Jest。偏好定向 12 套 278 项，全量 178 套 2,358 项。调色板定向 12 套 250 项，最终全量 178 套 2,359 项。架构规则测试 11 项通过，`check-architecture.sh`、运行时环专项和 `git diff --check` 通过。[跨域例外](../architecture-baseline.md) 68 → 64 → 63，新增例外、架构错误、运行时环和类型环均为 0。
- Metro 从 `index.js` 解析 iOS 生产依赖 4,087 项，偏好、主题及成果、穿搭、建站入口均可达，六个已退役名称和服务端偏好脚本命中 0。验证范围为本地自动化与静态依赖，页面视觉和触控待设备验收。
- 下一步在设备验收时核对明暗切换、二楼手势和嵌套工作区控件。收藏接口与日记、相册入口去留待产品决定。

#### 2026-12-17 移动端旧小站第二轮，六件退役完成

- 分支 `codex/legacy-station-retire-round2` 基于 #42 合并提交 `94a5bd3`。成果和穿搭提交 `14499dc` 通过全量 Jest 177 套 2,343 项，iOS 生产 Metro 4,083 项。六件退役及承接入口见[旧小站清单](../legacy-station-files.md)。
- “我 → 我的成果 → 建站与草稿”使用 `SiteBuilder`、`useSiteSubmission` 和 `siteSubmission`。沿用正式包 Keychain 服务名和构建隔离规则。核对账号后恢复，用户提交时先存后发，原内容复用幂等键。收到任务回执后按键清除记录，任务完成或待确认时刷新成果。返回后重入保留未提交草稿。
- 上次导航测试的模拟冲突已解决。[独立套件](../../MiaoxunRN/__tests__/stationSiteBuilder.test.tsx) 使用真实 `useAITasks`，在 `aiTaskApi.list` 的第二个参数验证 `kind: 'site_draft'`。导航测试覆盖成果入口、原工作区、返回和建站草稿。删除前定向 Jest 2 套 73 项通过，删除后 4 套 88 项通过。
- 最终 `npx tsc --noEmit`、`npm run lint -- --max-warnings=0`、`./scripts/check-architecture.sh`、`./scripts/check-repository.sh` 与 `git diff --check` 通过。全量 RN Jest 178 套 2,355 项通过，跨域例外 68 条，架构错误、运行时环和类型环均为 0。每次删除均核查源码、测试与 iOS 生产依赖。最终从 `index.js` 解析 4,087 项，新入口均可达，六个旧名称命中 0。本轮证据来自本地自动化测试与生产依赖解析。
- 建站组提交 `8c46632` 完成独立审查。P2-A 核实 `AITaskDTO.id` 为必填 `string`，`stationAgentApi.createStationSiteDraft` 通过 `assertAITask` 校验类型，提交处保留非空判断。P2-B 将任务接收后的 Keychain 清除异常单独捕获，仅记录固定日志。回归覆盖成功任务展示、界面无错误、重开恢复、原键重试和后续清除。
- PR 前复跑建站定向 Jest 3 套 20 项、整仓 RN Jest 178 套 2,355 项全部通过。TypeScript、零警告 lint、整仓和架构检查通过，跨域例外 68 条、双环为 0。iOS 生产 Metro 4,087 项，六个旧名称命中 0。
- [PR #43](https://github.com/wangruoshi1991/marvelsChat/pull/43) 独立复审通过，CI 38/38 通过。Gary 确认后合入 main，合并提交 `8ea5df8` 与审查版本 `8bf69d6` 文件树一致。

#### 2026-12-17 移动端首轮技术债拆分

- 本地分支 `codex/debt-splits-round1`。开工时 GitHub #41 仍为开放草稿，远端 main 为 `57b4509`。本轮以其直系后代、#41 的 HEAD `0f31668` 为基线，与 GitHub 预合并提交 `9dbcc1c` 的文件树一致。正式合入前复核 main 和 #41 的实际差异。
- `c494671` 更新四个旧小站文件的处置、公开头像资源的缓存边界和底栏沉浸参数注释。共享标题改称 `StationPanelHeading`。
- `80a42ad` 将会话拆为账号、引导、资料、Agent、产品目录、小站、聊天同步和通知等模块，入口 1,986 → 416 行。原返回对象和记忆化依赖逐字一致。首轮类型检查发现删除账号回调依赖的可选访问缺失，恢复 `user?.id` 后会话同步 91 项及全量回归通过。
- `5de8c42` 将工作空间面板、提交与恢复、媒体预览分离，入口 1,720 → 290 行。`2259a14` 将聊天时间线、输入区、弹层及相关 Hook 分离，入口 2,009 → 102 行。基线 `chat/` 的 16 个文件均保留原名。
- 四次代码提交分别通过 `MiaoxunRN/` 下的 `npx tsc --noEmit`、`npx jest --runInBand`（各 177 套、2,341 项）、`npm run lint -- --max-warnings=0`，以及根目录 `./scripts/check-repository.sh`、`./scripts/check-architecture.sh` 和 `git diff --check`。运行时环、含类型的环和架构错误均为 0。四条跨域导入改用公开入口，例外由 72 条降至 68 条。架构规则测试 `node --test __tests__/architecture/*.test.mjs` 11 项通过。
- 相对 `0f31668`，`MiaoxunRN/__tests__` 和 `src/services` 差异为零。旧小站四个名称在 `MiaoxunRN/src` 的 grep 结果为 0。用 `metro get-dependencies` 从 iOS 生产模式入口 `index.js` 检查三次拆分，依次解析 4,063、4,069、4,078 项，三个入口均可达，旧名称命中 0。本轮证据为本地自动化检查及静态依赖清单。
- 下一步按[旧小站清单](../legacy-station-files.md)逐项复核六个候选。先确认 `StationOutcomesPanel.tsx`、`stationOutcomes.ts` 的历史成果与去重，再核对 `StationOutfitResult.tsx`、`AvatarViews.tsx` 的旧穿搭和形象配置。最后验证 `StationSiteBuilderPanel.tsx`、`siteTaskAttemptStore.ts` 的建站幂等记录继承、切号隔离和按键清除。

#### 2026-12-16 妙、讯、我三页设计映射

- 基于 `57b4509` 和 [SwiftUI 参考 aee4c3a](https://github.com/wangruoshi1991/meowchat/tree/aee4c3a/iOS/MeowChat) 的[三页映射](../plans/2026-12-16-three-tab-design-mapping.md)。二楼打开时显示浮动胶囊，底栏支持局部深色。妙页展示真实任务和协作，卡片接入明暗主题。连续浏览待确定内容来源。
- 我页集中展示本人资料、操作、六项工具与设置。二楼和我页共用工具面板与偏好。收藏只显示账号计数，列表待补可枚举接口。四个旧小站文件的迁移见[处置记录](../legacy-station-files.md)。讯页继续从会话列表进入，iOS 默认 RN FlashList。后续设计见[管家首页评估](../plans/2026-12-16-xun-restructuring.md)与[精灵评估](../plans/2026-12-16-spirit-floating-layer.md)。
- 本地代码提交 `5092cd2` 复验通过，RN Jest 177 套 2,341 项，运行时环、类型环和新增架构错误均为 0。底栏原生组件注册后，iOS 26.5 模拟器 21 项 XCTest 通过，日志有 ThreadListViewController 转场配对警告。下一步用真机核实胶囊触控、深浅色、VoiceOver、六项工具的返回与草稿恢复，复查转场日志后再决定旧工具入口的下线时间。

#### 2026-12-16 Swift 会话列表图形头像

- [PR #38](https://github.com/wangruoshi1991/marvelsChat/pull/38) 经 38 项检查通过后合并。头像分支 `codex/swift-avatar` 基于 `60c1686ef131a25bab7b0e19f274be9596e8eae6`。iOS 默认使用 RN FlashList。
- Swift 试点按已发布 Agent 的 WebP 地址加载圆形图片，鉴权仅经快照和同源请求头传递。用户和群会话当前提供文字与形象配置。图片缓存与列表实例绑定，切号或卸载时释放。[桥接约定](../../MiaoxunRN/README.md#ios-会话列表对照试点)
- 定向 Jest 4 套 27 项通过。iOS 26.5 模拟器 19 项 XCTest 通过，覆盖模拟 URLSession 成功、失败、切号清缓存、来源限制和复用取消。架构检查新增错误及循环均为 0。下一步在切换默认入口前用真机核对图形头像加载和滚动表现。

#### 2026-12-16 iOS 会话列表转场、动作去重与内存对照

- `21a5536` 在列表失焦期间暂停差量刷新，恢复时只应用最新快照。模拟器 14 项 XCTest 通过。真机返回补测每版 10 次，Swift 整轮卡顿率中位数 3.33%、最高 6.90%，均达标。
- `1ce1955` 在 TypeScript 侧按账号连接、快照版本和会话 ID 去重打开动作。已读及未读共享每个会话的请求锁，跨快照保留至操作完成，切号后隔离。新增 6 项正式回归，整仓 176 套、2,320 项 RN Jest 通过。架构检查新增错误、运行时环和类型环均为 0。
- 同台 iPhone 14 Pro 复用同一 QA 包，RN 和 Swift 分别连续往返 20 次。首次内存增量分别为 +6.82 和 +10.98 MiB，后续 19 次最高分别为 +7.31 和 +4.66 MiB。Swift 列表实例数稳定，现行标准下首轮越界 0.98 MiB。已移除临时包并关闭隔离服务。[逐轮数据及录制边界](../performance-comparison-swift-2026-12.md)
- iOS 默认 RN FlashList。首次进入与稳定态分轨验收的建议待 Gary 确认。下次决策需结合快滚峰值、首次内存差异和未读会话首次写入验证，由 Gary 在 TestFlight 构建前决定渲染路径。

#### 2026-12-16 阶段五第一批设计 token

- [PR #38](https://github.com/wangruoshi1991/marvelsChat/pull/38) 经 38 项检查通过后合并。设计分支 `codex/phase5-design-tokens` 从 `60c1686ef131a25bab7b0e19f274be9596e8eae6` 建立。默认渲染器为 RN FlashList。
- [主题入口](../../MiaoxunRN/README.md#设计-token) 提供明暗各 11 个语义色、6 档间距、4 档圆角和 28 组字号与行高。琥珀色参考 meowchat 的 MeowTheme，边框、状态色和新增行高为本批实现选值。Swift 试点从主题快照读取颜色。下一批可按组件逐步接入。
- 定向 Jest 3 套 35 项及 iOS 26.5 模拟器 16 项 XCTest 通过。Swift 与两套 TS 色板的语义键一致，模拟器验证同一列表明暗切换并导出对照截图。架构检查新增错误及循环均为 0。

#### 2026-12-15 iOS 会话列表对照试点

- [PR #37](https://github.com/wangruoshi1991/marvelsChat/pull/37) 在 38 项检查通过后合并，`origin/main` 合并提交 `07b663fb9776e8196ed8a6987758b052f41a3a5c`，第二父提交 `1de3804`。试点分支 `codex/swift-threadlist-pilot` 从该合并提交建立。
- 默认 RN FlashList，iOS 本地启动参数 `-MiaoxunSwiftThreadList` 选择 UICollectionView。两端共用只读行摘要、权限与 JS 动作分发。Fabric 管理视图，原生模块按实例和版本发送快照与离散事件。账号切换、卸载、行复用和按压期间的状态反转均有回归测试。[运行方式](../../MiaoxunRN/README.md#ios-会话列表对照试点)
- 整仓检查通过，RN Jest 175 套 2,314 项通过。架构检查 72 条存量例外，新增错误、运行时环和类型环均为 0。补齐 iOS scheme 原缺失的测试 target，iOS 26.5 模拟器 11 项 XCTest 全部通过。独立临时入口验证 Fabric 实例就绪、单行展示、动作回传、清空与卸载，并分别核验默认与带启动参数的渲染路径。
- 试点代码 `4a5b6ac` 已在 iPhone 14 Pro（iOS 17.6.1）完成 A/B/C/D 各 10 对交替采样。修复初版左滑误进聊天后，Swift 三个滑动场景共 0 / 960 卡顿帧，摘要就绪至首行可交互中位数从 RN 的 185.15 ms 降至 137.27 ms。真机 A → B → A 无旧账号内容，进出 010 共 11 次均回到原位，现场未见闪白。临时 QA 包已移除，隔离服务已关闭。[取样与结论](../performance-comparison-swift-2026-12.md)
- **保留 RN 默认入口。** Swift 置顶重排在历史范围内，快滚卡顿帧占比峰值 8.33% 超过历史 3.33%，3 个完整留存窗口中首次增量 +11.84 MiB 超过历史 +7.50 MiB。下一步补测快滚、用 Allocations 核对往返后的内存留存，补齐图形头像和真机未读会话首次已读写入验证。下一候选为图片大图缩放。

#### 2026-12-15 移动端架构第三阶段

- [PR #36](https://github.com/wangruoshi1991/marvelsChat/pull/36) 的 38 项检查均通过，合并基线 `a527227`。第三阶段分支 `codex/architecture-phase3`。消息元数据与相册、内容预览共同使用 `models/messagePreview.ts` 的引用类型。`node scripts/architecture/report.mjs` 类型循环 2 → 0，架构例外 72 条。预览定向测试 3 套 23 项通过。下一步提取会话行摘要与按 ID 分发的动作。
- `380f741` 提交前后双检通过，RN 2,283 项通过。会话列表按只读行摘要渲染，按稳定 ID 获取当前会话并分发动作。显示标题最长 80 个码点，读屏保留全文，角标上限 `99+`。列表统一订阅减弱动态效果，行缓存比较该偏好。短滑回弹回归修复后定向 7 套 155 项通过。下一步收窄会话订阅。
- `2297645` 提交前后双检通过，RN 2,290 项通过。会话列表通过账号隔离的 Query 订阅获取行摘要，仅展示变化或重排时更新快照和修订号。菜单和点击按 ID 读取当前数据。定向 12 套 310 项通过，覆盖历史修订跳过渲染、无关通知、切号后旧数据源清空。下一步统一已读可见性条件。
- `a89dc89` 提交前后双检通过，RN 2,291 项通过。会话已读按前台、顶层路由、交互遮挡、首帧定位和账号会话归属判断，`suspendReceipts(scope)` / `resumeReceipts(scope)` 支持嵌套挂起。私聊和群聊按实际可见序号推进。定向 10 套 285 项通过，涵盖挂起后新消息、恢复、通话与切号。下一步拆分聊天详情与历史、回执、滚动逻辑。
- `db8f0ff` 提交前后双检通过，RN 2,302 项通过。`MessagesScreen.tsx` 保留 17 行列表组合与对外导出，详情移至 `features/messages/chat/ChatScreen.tsx`。历史窗口与消息定位、回执、首帧测量及管家加载后跟随分别进入三个 hook。保留既有断言，定向 45 套 682 项通过。详情仍有 5,195 行，后续可按附件、编辑器等职责继续拆分。下一步拆导航与屏幕注册。
- `1c29e23` 提交前后双检通过，RN 2,302 项通过。`AppNavigator.tsx` 从 5,209 行缩至 664 行，按域注册的 28 条路由与原清单一致。改密、工作空间读取、消息定位与账号切换清理已拆出。定向 19 套 428 项通过，覆盖恢复登录、切号、RN 链接直达、边缘返回和草稿保留。Metro iOS 非开发包生成成功，RN 虚拟列表发出内部特性开关导出提示。外链验证始于 RN `Linking` 收到 URL，iOS URL scheme 与场景转发仍待单独接入和验收。配对 iPhone 14 Pro 断开，第七项挂起。下一步按方案 §6 在同台真机隔离数据下采集首帧、滑动和内存，判断 Swift 试点阈值。
- `3e76084` 提交前后双检通过，RN 2,305 项通过，类型环与运行时环均为 0。已完成同台 iPhone 14 Pro 的[会话列表性能基线](../performance-baseline-2026-12.md)。50 / 500 条会话冷启动至首行可交互的中位数为 2,290 / 2,275 ms，含启动动画。58 次左滑卡顿帧共 318 / 2,047（15.53%），触发 Swift 对照试点条件。隔离数据补齐双向好友关系后，14 次返回原行偏移均为 0 pt，连续往返占用增加 37.66 MiB。快滚有 6 次完整帧与 CPU 样本。临时测试包已移除，隔离服务已关闭。下一步评审试点范围，按场景短录补样，用 Allocations 核对内存留存。
- [PR #37](https://github.com/wangruoshi1991/marvelsChat/pull/37) 聊天详情补拆从 `4d7a802` 开始。`4563756` 提交前后整仓和架构检查通过，RN Jest 2,305 项通过。`ChatTimeline` 复用原 `FlatList`，统一组装时间线并渲染气泡、提及定位与加载状态。`chat/useChatAttachments.ts` 复用原上传队列，管理附件 ID、引用有效性及预览。`ChatScreen.tsx` 从 5,195 行降至 2,009 行，`MessagesScreen.tsx` 仍为 17 行。下一步复审两笔改动，重点核对聊天首帧、引用失效和附件直发重试。

#### 2026-12-15 移动端架构第二阶段

- [PR #34](https://github.com/wangruoshi1991/marvelsChat/pull/34) 的 38 项检查通过后合入 `main`，合并基线 `b5294ba`。第二阶段分支 `codex/architecture-phase2`。前五个提交前后均通过整仓和完整架构检查，RN 每次 171 套、2,283 项通过。[移动端检查说明](../../MiaoxunRN/README.md#移动端架构检查)
- `6b2efb2` 在整仓检查后接入运行时环检测，架构样例 11 项通过。临时草稿 [PR #35](https://github.com/wangruoshi1991/marvelsChat/pull/35) 在 CI 注入双向依赖，整仓步骤通过，Architecture check 命中 `no-runtime-cycle`，以 1 退出。草稿已关闭，临时分支已删除。[验收日志](https://github.com/wangruoshi1991/marvelsChat/actions/runs/49440781937/job/152189373183)
- `819b676`、`b0694cd`、`20084fb` 分别将媒体检索合约与共用错误类、UI 偏好类型、通话与回执能力迁入模型层。定向测试分别通过 65、137、204 项。底层反向依赖清零，例外由 356 降至 337。
- `f6b1e5c` 处理 messages、station、second-floor、ai 和 workspaces 共 265 条深层引用。16 个目标域提供具名公开入口，旧头像渲染和辅助请求分别经独立的 `public.ts`。已核对 145 个调用文件的非导入语句与本地绑定。134 个文件改为直接从模型层导入 `Language`，剩余 36 个旧路径调用方。定向测试 34 套 707 项通过。iOS Metro 依赖清单从 3,974 条增至 3,992 条，10 个[旧小站候选文件](../legacy-station-files.md)仍不可达。
- [依赖基线与修复计划](../architecture-baseline.md)逐条登记剩余 72 条跨域引用及责任模块。运行时环 0，另有 2 个含类型依赖的环和 30 处文件增长提示。下一步提交第二阶段 PR 供审查。后续建议先处理 36 条仅类型依赖，再分批处理展示交互与会话协作依赖。

#### 2026-12-14 移动端架构第一阶段

- 清理提交 `c834f58` 保留首轮全部 22 个路径。[整仓检查](/private/tmp/miaoxun-architecture-phase1.K78neV/repository-1.log)通过，RN 171 套 2,283 项。iPhone 17、iOS 26.5 隔离模拟器注入语音拒权结果，妙、讯两种外观的设置按钮均可命中，同一外观前后截图逐字节一致。系统拒权流程待真机验证。[模拟器回执](/private/tmp/miaoxun-architecture-phase1.K78neV/voice-safe.xcresult)
- [独立架构检查](../../MiaoxunRN/README.md#移动端架构检查)提交 `ef5b26e` 在清理后记录 358 条存量依赖，其中跨功能域 350 条、底层引用功能域 5 条、模型引用服务 3 条。规则正反例和回归样本 10 项通过，包含 iOS 文件解析和混合环。[整仓检查通过](/private/tmp/miaoxun-architecture-phase1.K78neV/repository-2.log)。
- `852a9c7` 下沉 [Language](../../MiaoxunRN/src/models/language.ts)。`shared/i18n.ts` 和 `shared/ui.tsx` 直接导入模型类型，原有三个文件转译出的 JS 逐一相同。`tsc --noEmit` 零诊断，底层引用功能域 5 → 3 条，例外共 356 条，含类型依赖的环 6 → 5 条，运行时环为 0。[整仓检查通过](/private/tmp/miaoxun-architecture-phase1.K78neV/repository-3.log)。
- [旧小站清单](../legacy-station-files.md)逐项登记 10 个 Metro 不可达文件，单列打包可达的 `StationContentListScreen`。重跑 [iOS Metro 清单](/private/tmp/miaoxun-architecture-phase1.K78neV/after-language-ios.txt)与首轮 3,974 条逐字节一致。下一步审查 PR，确认列表入口去向、文字文件格式和建站 Keychain 幂等数据继承方案。新版 UI 和 Swift 试点待另行确认。
- **TODO · 后续分批迁移**。按功能域迁移会话域外 168 个文件。另有会话域内 `sessionStore.ts`、`useMiaoxunSession.ts` 两个导入方。当前旧路径合计 170 个文件，分别从 `sessionTypes.ts` 导入 111 个、从 `useMiaoxunSession.ts` 导入 59 个。旧引用清零后移除两处 `Language` 类型重导出。

#### 2026-12-14 移动端架构独立复核，待产品确认

- 核对 `codex/mobile-architecture-cleanup` 和 PR #33 合并基线 `dc14bcc`。19 个移动端路径的补丁摘要与首轮一致，另有 3 个文档路径。本轮仅补充[方案第 9 节](../plans/2026-12-14-mobile-architecture-and-redesign.md#review-1214)和交接，现有清理仍在工作树中。
- 复跑定向 Jest 6 套 168 项及整仓检查，退出码 0。RN 171 套 2,283 项通过，后端默认 1,188 项通过、547 项条件跳过。对照上轮 Metro 清单，两端仅减少 9 个图标。iOS 真机性能和新版交互待验。[本轮整仓日志](/private/tmp/miaoxun-architecture-review-1214.V8MA6o/repository.log)
- 内存扫描 400 个非声明 TS/TSX 文件。5 条底层到功能域的引用含 4 条仅类型引用，另有 3 条模型到服务的类型依赖。按 RN Babel 配置转译后的内部静态图未发现运行时环。现有 41 个文件超过 600 行，CI 要求零警告。4 文件 Language 迁移的内存类型检查零诊断，方案与规则尚待实施。
- 下一步待 Gary 确认治理顺序、讯页首屏和主色。建议先收紧依赖边界，测现有列表与返回手势，再决定 UIKit 试点。若选管家优先，先验证遮挡时的已读判断和八个工具的旧偏好。10 个旧小站文件按真实入口、测试和 Keychain 记录逐项审查。

#### 2026-12-14 移动端首轮清理与新版架构待审

- 从 PR #33 合并基线 `dc14bcc` 建立本地分支 `codex/mobile-architecture-cleanup`。移除 2 个无调用方的导出和 9 张图标，统一小站可见范围控件与语音权限按钮，业务源码净减 120 行。旧小站 10 个文件涉及测试、间接调用及按账号隔离的任务记录，保留待专项复查。
- 定向 Jest 6 套、168 项通过。整仓检查退出码 0，RN Jest 171 套、2,283 项通过，后端默认测试 1,188 项通过、547 项按条件跳过。iOS、Android 的 Metro 依赖各由 3,983 条减至 3,974 条，仅移除上述 9 张图标。[整仓日志](/private/tmp/miaoxun-architecture-1214.dotR7R/verified-repository.log) · [依赖对照](/private/tmp/miaoxun-architecture-1214.dotR7R/verified-dependencies.txt)
- [架构与新版设计审查稿](../plans/2026-12-14-mobile-architecture-and-redesign.md)对照 `meowchat@aee4c3a`，列出功能归属、旧入口及偏好迁移、原生列表对照与回退条件。下一步由 Gary 交 Claude 只读审查本地差异和方案。Swift 试点与页面改版待审查，本轮暂缓 iOS 构建与设备复验。

#### 2026-12-14 聊天首屏与讯页左滑修复合并

- 北京时间 14:42，[PR #33](https://github.com/wangruoshi1991/marvelsChat/pull/33) 的 38 项 CI 全部通过后合入 `main`。已拉取并核对 `origin/main` 顶端 `dc14bcc`，文件内容与真机验收分支顶端 `a749e51` 一致。两项提交覆盖聊天首屏定位、管家加载闪白和讯页会话左滑。
- 下一步待确认是否从合并版本构建并上传新的 TestFlight 包。真机复验使用独立体验版 Build 67。

#### 2026-12-14 管家首屏加载提示衔接

- Build 66 中，协作记录返回后，原加载指示随空列表消失，消息要等最后一条完成布局和定位才出现。新候选把「正在加载管家对话」放到消息列表外，从首次请求持续到消息可见。空会话或加载失败时退出等待，沿用原错误提示及重试入口。
- 定向 Jest 13 项通过，覆盖请求返回后的定位等待、空会话和协作读取失败，以及私聊、群聊的首屏定位。 [定向验证](/private/tmp/miaoxun-butler-loading-targeted.log)
- 整仓检查通过，RN Jest 171 套、2,281 项。iOS 26.5 隔离模拟器将协作响应延迟 1.5 秒，对照旧版和候选。旧版复现消息区空帧，候选录屏相邻帧直接从居中的加载提示切到最新消息。 [整仓日志](/private/tmp/miaoxun-butler-loading.T5Zmdd/repository.log) · [模拟器验收](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/butler-loading-candidate.xcresult) · [录屏抽样](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/butler-loading-candidate-continuity.csv)
- 独立「妙讯体验验收」`1.0 (67)` 于北京时间 12:23:47 从 66 更新并在 iPhone 启动，设备同时保有 TestFlight `1.0 (78)`。用户确认通过本轮管家首屏与讯页左滑真机复验。两项修复分别提交至 `codex/device-chat-polish`，合在同一个 PR 审查。 [构建回执](/private/tmp/miaoxun-device-swipe-actions-build66.VWOSUT/device-build-receipt.json) · [安装回执](/private/tmp/miaoxun-butler-loading.T5Zmdd/device-install-receipt.json)

#### 2026-12-14 讯页操作按钮随会话行展开

- Build 65 真机反馈仍有分段感。本轮按 Gesture Handler 的 Apple 风格三按钮示例，让「置顶、标为未读、更多」共用会话行的横向位移，从右边同步展开及收起。图标在各自已露出区域居中，文字宽度足够后淡入。沿用 Build 65 的手势阈值、收尾曲线、单行展开和操作权限。 [三按钮参考](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/apps/common-app/src/new_api/components/swipeable/AppleStyleSwipeableRow.tsx#L62-L123)
- iOS 26.5 隔离模拟器使用相同慢滑比较 Build 65 和最终候选。会话行移开约 114pt 时，旧版只有「更多」完整露出，新版已显示三个完整图标。完全展开时保留原按钮位置与文案。 [同位移截图对照](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/swipe-panel-final-ab.png) · [慢拖验收](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/swipe-panel-slow-final.xcresult)
- 整仓检查通过，RN Jest 171 套、2,279 项。iOS 模拟器 4 项通过，覆盖慢拖展开、短滑回位、右滑收起和三个按钮实际操作。 [回归验收](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/swipe-panel-regressions-final.xcresult) · [整仓日志](/private/tmp/miaoxun-swipe-actions-qa.2y8y8u/repository-final.log)
- 独立「妙讯体验验收」`1.0 (66)` 于北京时间 11:48:19 从 65 更新并在 iPhone 启动，设备同时保有 TestFlight `1.0 (78)`。用户反馈左滑手感有所改善。 [构建回执](/private/tmp/miaoxun-device-swipe-actions-build66.VWOSUT/prior-build66-08f3dfe/device-build-receipt.json) · [安装回执](/private/tmp/miaoxun-swipe-actions-qa.2y8y8u/device-install-receipt.json)

#### 2026-12-14 讯页会话左滑展开衔接

- 真机 Build 64 仍反馈分段展开。把横向识别起手缩短至 8pt，保持纵向和双指仲裁，从零位移平滑跟上手指。松手用原生结束速度判定快甩，打开仍需累计 64pt，或同向 46pt 且速度至少 600pt/s。
- 松手后按朝向目标的实际速度进入同一段 UI 线程动画，并减速到位。保留减弱动态效果、单行展开、操作按钮和关闭行为。iOS 26.5 模拟器复测慢拖后停住再松手、拖动后立即松手、短滑回位和反向收起。对比首版弹簧候选和最终候选，同类停顿手势松手后的首个采样位移由约 34pt 缩至约 2pt。 [慢拖与停住复验](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/swipe-full-candidate2.xcresult) · [位移采样](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/swipe-full-candidate2-displacement.csv) · [短滑与反向](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/swipe-regressions-candidate2.xcresult)
- 加上快速左滑，模拟器原生复验共 5 项通过。整仓检查通过，RN Jest 171 套、2,278 项。 [快速左滑](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/swipe-fast-candidate2.xcresult) · [整仓日志](/private/tmp/miaoxun-swipe-followup.VWhpmi/repository-final.log)
- 独立「妙讯体验验收」`1.0 (65)` 于北京时间 11:23:49 更新到 iPhone 并启动，设备同时保有正式 TestFlight `1.0 (78)`。Build 65 基于 `bf9e298` 和上述已验证的客户端补丁，真机左滑手感待用户复验。 [构建回执](/private/tmp/miaoxun-device-swipe-build65.Rjkbws/device-build-receipt.json) · [安装回执](/private/tmp/miaoxun-swipe-followup.VWhpmi/device-install-receipt.json)

#### 2026-12-14 真机反馈：聊天首屏定位与讯页左滑

- 现有真机包基于 `bf9e298`。私聊、群聊和管家共用非倒序消息列表，原先先显示列表再等待原生尺寸做首屏定位。当前候选在最后一条实际完成布局并定位到底部后显示消息，不用旧视口触发已读和群回执。搜索、置顶和引用目标以无动画方式定位，仍保留历史加载与阅读位置。
- 「讯 → 对话」左滑识别后立即显示累计横向位移，后续跟手。保留方向识别、松手阈值、单行展开和无障碍交互。定向测试覆盖首次触点更新越过识别阈值时的位移，以及短滑回弹。
- iOS 26.5 隔离模拟器 XCTest 4 项通过。每类历史预置 60 条，管家协作接口延迟 1.5 秒。逐帧抽样中三个会话首个可读画面都显示最新消息，更早消息在主动滚动后出现。模拟器验证短滑松手后会话仍可点击，连续跟手的手感留给真机。 [模拟器结果](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/candidate-r3.xcresult) · [录屏抽样](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/followup/candidate-r3-frames.txt)
- 整仓检查通过，RN Jest 171 套、2,276 项。 [整仓日志](/private/tmp/miaoxun-device-followup-1214.pLD6Yx/repository.log)
- 基于 `bf9e298` 与通过验收的本地客户端补丁构建独立「妙讯体验验收」`1.0 (64)`。北京时间 11:00:53 在 iPhone 上从 63 更新至 64，并核对启动后进程持续运行。设备同时保有正式 TestFlight `1.0 (78)`。待用户复验聊天首屏和左滑手感。 [构建回执](/private/tmp/miaoxun-device-followup-build64.zueJpp/device-build-receipt.json) · [安装回执](/private/tmp/miaoxun-device-followup-1214.pLD6Yx/device-install-receipt.json)
- 生产语音通话能力为关闭状态。通话铃声、音频路由及记录相关的 099 草稿仍待接入。视频选项保留未开放状态，当前媒体实现仅支持采集音频。

#### 2026-12-14 第三轮体验修复合并与相册接口上线

- PR #32 的 38 项 CI 通过，合入 `main` 的提交为 `bf9e298e8888aa366f55df050b85605be560b5fe`，源码树与通过检查的 PR 顶端 `c546802` 一致。 [PR #32](https://github.com/wangruoshi1991/marvelsChat/pull/32)
- 北京时间 10:03:41 完成后端切换。395 个运行文件逐项验证，只有相册照片读取路由和仓储查询两个文件内容变化。停写备份已经隔离恢复并核对 101 张公开表。迁移账本前后逐条一致，共 101 项，顶端为 `103_profile_search_visibility.sql`。 [生产切换](/private/tmp/miaoxun-prod-round3.lvqZWC/cutover.log)
- API、AI 任务 Worker 和媒体检索 Worker 均运行本次制品，全部 `active`、`NRestarts=0`，备份定时器正常。公网 health 和 ready 均为 200，未认证 bootstrap 和新相册照片接口均返回 401。相册所有者操作已在隔离模拟器验收，生产鉴权操作随真机验收复核。 [服务只读复核](/private/tmp/miaoxun-prod-round3.lvqZWC/production-readonly.log) · [公网复核](/private/tmp/miaoxun-prod-round3.lvqZWC/public-readonly.log)
- 同一 `bf9e298` 已构建独立真机验收包「妙讯体验验收」。Debug 版本 `1.0 (63)`，使用 iPhoneOS 27.2 SDK、arm64 和正式 HTTPS。严格签名校验通过，内嵌 JS SHA-256 见回执。北京时间 10:13:28 已安装到 iPhone 并启动，5 秒后进程仍在运行。设备同时保有 TestFlight `1.0 (78)`。待用户验收私聊和群聊入口、相册读写、管家首屏定位。语音实际接通待服务开启。 [构建回执](/private/tmp/miaoxun-round3-device-main.GvSMm3/device-build-receipt.json) · [安装回执](/private/tmp/miaoxun-round3-device-main.GvSMm3/device-install-receipt.json)

#### 2026-12-11 第三轮体验修复

- 从 `main` 的 `6d3017c` 建立分支 `codex/ux-fixes-round3`。普通私聊的通话入口移到输入栏「＋ → 视频通话」，选单展示语音和视频。语音沿用现有控制器并显示服务端或设备不可用原因，视频显示「暂未开放」。群聊隐藏此入口。
- 二楼相册详情以三列显示鉴权照片，支持空态、长按多选、删除确认和原位改名。新增 `GET /api/station/albums/:albumId/photos`，只返回本人相册的全部照片。复用现有表和索引。新版客户端发布前先上线读取接口。 [数据库合同](../database.md) · [PostgreSQL 与路由合同验证 11 项](/private/tmp/miaoxun-round3-album-pg.EHmwWx/tests.log)
- 管家会话首次消息与协作时间线加载完成后无动画定位到最新消息。后续刷新沿用原滚动意图，用户在读历史时保留当前位置。
- iPhone 17（iOS 26.5）模拟器验证私聊通话选单与关闭提示、群聊入口隐藏及管家延迟加载后定位到最新消息。相册通过空态、鉴权缩略图、三列 2pt 间距、键盘改名与取消、多选删除和刷新验收。接口回执记录 1 次改名和 2 次删除成功。 [通话与管家验收](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/gate-final.xcresult) · [相册验收](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/gate-album-accessible.xcresult) · [接口回执](/private/tmp/miaoxun-ux-round3-ios.TSTNwt/album-smoke-receipt.json)
- 三项分别提交在本地分支，每个提交对应的整仓检查全绿。下一步等待推送确认及真机复验。语音实际接通待服务开启后验证。 [通话整仓检查](/private/tmp/miaoxun-round3-staged.tRMj9t/call.log) · [相册整仓检查](/private/tmp/miaoxun-round3-staged.tRMj9t/album.log) · [滚动与最终整仓检查](/private/tmp/miaoxun-round3-staged.tRMj9t/scroll.log)

#### 2026-12-11 群解散会话列表修复与 Build 77 复验

- PR #30 已合并，本地 `main` 与当次 `origin/main` 同步至 `a118b44cbd2ddacabfcb3206cb5d1400ca56f1ba`。该版本模拟器首轮因解散群仍留在「讯 → 对话」而暂停发布。 [PR #30](https://github.com/wangruoshi1991/marvelsChat/pull/30) · [首轮证据](/tmp/miaoxun-tf77-smoke.BcbzNy/smoke-02.xcresult)
- 客户端修复从「讯 → 对话」排除已解散群及其未读数。按群名搜索仍能打开原会话和只读历史。主动退出和被移出群的会话仍在对话列表。沿用现有群会话状态和历史接口。
- 整仓检查全绿，RN Jest 171 套、2,261 项。iPhone 17（iOS 26.5）连接隔离 PostgreSQL 和回环 API 重跑三项冒烟，屏蔽后旧会话消息消失且接口返回 404，群解散后会话行消失且搜索可打开只读历史，多步骤 Agent 规划确认后两步均进入队列。 [整仓检查](/tmp/miaoxun-tf77-disband-repository.log) · [屏蔽](/tmp/miaoxun-tf77-disband-smoke.FEHuNZ/smoke-01.xcresult) · [群解散](/tmp/miaoxun-tf77-disband-smoke.FEHuNZ/smoke-02.xcresult) · [规划确认](/tmp/miaoxun-tf77-disband-smoke.FEHuNZ/smoke-03.xcresult) · [排队回执](/tmp/miaoxun-tf77-disband-smoke.FEHuNZ/workspace-receipt.json)
- 本条随群解散修复提交。Build 77 待从包含此修复的 main 基线复验并归档。迁移 100–103 及语音通话草稿迁移 099 待另行授权。

#### 2026-12-11 Agent 规划确认与失败任务重试补全

- 协作详情原有规划确认。「妙」页多步骤规划卡新增「开始执行」，详情改为共用同一摘要和入口。两处都提交当前版本的 `approve_plan`。卡片应用服务端回执，单步任务直接执行。
- 「妙」页卡片、「讯 → 任务」及任务详情显示服务端允许的失败重试。服务端能确认普通建站或旧相册任务尚未调用模型时，任务所有者可以原位重排一次，保留任务标识和事件，清除当前错误。同一失败版本重复请求返回当前状态，Worker 以新租约领取并重新验证来源与权限。复用现有迁移及实时事件。 [任务 API](../ai-interaction-system.md#任务1页面2与协作6合同)
- 隔离 PostgreSQL 的任务与撤回 HTTP 集成 27 项、仓储集成 12 项通过，覆盖本人权限、版本冲突、并发重试、租约换新及模型结果不确定的任务。 [HTTP 集成](/tmp/miaoxun-user-task-retry-pg.3eziiY/http.log) · [仓储集成](/tmp/miaoxun-user-task-retry-pg.3eziiY/repository.log)
- iPhone 17（iOS 26.5）连接隔离 API 验证 3 项，通过「妙」页卡片确认规划、从「妙」重试及从「讯 → 任务」重试。三项均取得服务端排队回执，结果不确定的测试任务保持中断。 [模拟器验收](/tmp/miaoxun-app-completeness-ios.0sCMnc/smoke-agent-verified.xcresult) · [数据库回执](/tmp/miaoxun-app-completeness-ios.0sCMnc/agent-followup-receipt.json)
- `codex/app-completeness` 已推送，PR #30 目标为 `main`，基线 `e8871fb`，候选提交 `ad720acff373c6f3ed17468c10ddf8b8b8e61725`。推送和 PR 两轮各通过 19 项，GitHub 合计 38 项通过。PR 已合并，真机待验。 [PR #30](https://github.com/wangruoshi1991/marvelsChat/pull/30) · [PR CI](https://github.com/wangruoshi1991/marvelsChat/actions/runs/48720389489) · [推送 CI](https://github.com/wangruoshi1991/marvelsChat/actions/runs/48720268037)

#### 2026-12-11 全模块体验完善候选

- 工作树 `app-completeness` 从 `main` 的 `e8871fb` 建立。建群拆成选好友和填写群名两步，返回保留选择。群主可独立解散群聊，成员收到站内通知，历史记录保留，二维码失效。群公告新增长度提示，失去管理权限后草稿转为只读。转让、管理角色和禁言界面原有。多人群退出沿用先手动转让的规则。
- 删除好友撤销双方好友关系并通知对方。屏蔽在服务端过滤双方的主页、公开内容和会话，群聊隐藏双方消息并保留真实未读位置。已有私聊和主页在重新同步时核验失效。好友申请有待处理及结果状态，用户主页和他人长按消息可分类举报，举报仅入库。转发、删除、选图和录音发送沿用现有单页确认或直接发送流程。 [社交接口](../api/social-relationships.md) · [举报接口](../api/reports.md)
- 设置新增系统通知权限引导、可独立关闭的搜索可见性及密码修改。保持现有动态权限、好友私聊和站内通知规则。手机号修改待新号码归属验证合同。密码变更验证原密码并撤销其他会话。 [隐私规则](../social-graph.md#隐私设置) · [密码接口](../api/account-password.md)
- 多步骤 Agent 规划完成后显示步骤数和各步 Agent，任务所有者确认后 Worker 才能领取后续步骤。单步任务直接执行。普通用户任务接口尚无失败重试操作，现有重新加载入口保留。 [协作规划](../agent-workspace-architecture.md)
- 隔离 PostgreSQL 18 从 098 的 97 份迁移升级至 103 的 101 份，重跑新增 0，存量隐私选择保持。新增迁移 100 至 103，包括用户屏蔽、举报、协作规划确认和搜索可见性。通话草稿的迁移 099 继续留在原工作树。 [迁移验证](/tmp/miaoxun-settings-pg.9tRg89/upgrade.log)
- 隔离 PostgreSQL 的群聊、消息搜索、隐私、账号和社交集成共 90 项通过。屏蔽与相关群聊回归矩阵 100 项通过，站点媒体与互动授权专项通过。 [整合回归](/tmp/miaoxun-settings-pg.9tRg89/integrated-final-pg.log) · [屏蔽回归](/tmp/miaoxun-social-completeness.XxVDB0/F2-final-utf8-pg.log)
- iOS 26.5 模拟器连接隔离 API，验证两步建群、群公告计数、通知跳系统设置，以及从妙页查看两步规划并确认进入执行队列。 [建群与设置](/tmp/miaoxun-app-completeness-ios.0sCMnc/smoke-v2.xcresult) · [规划确认](/tmp/miaoxun-app-completeness-ios.0sCMnc/smoke-plan.xcresult)
- 修改密码表单可通过键盘「下一项」依次聚焦输入框，并在「完成」时提交。模拟器提交返回 200，旧测试密码登录返回 401，新密码登录返回 200。 [密码验收](/tmp/miaoxun-app-completeness-ios.0sCMnc/smoke-password-return.xcresult) · [接口回执](/tmp/miaoxun-app-completeness-ios.0sCMnc/password-receipt.log)
- 屏蔽模拟器验收从真实隔离私聊进入对方主页，屏蔽后该会话退出并从列表消失，设置的已屏蔽列表显示该用户，解除屏蔽后列表恢复为空。 [屏蔽验收](/tmp/miaoxun-app-completeness-ios.0sCMnc/smoke-block.xcresult)
- 本轮在本地按功能独立提交，推送待确认。生产发布、真实模型供应商调用、真机与 TestFlight 继续按各自范围验收。部署后端时应先应用 100 至 103，再分发客户端。

#### 2026-12-11 入群审批结果卡片修复候选

- 基于 `main` 的 `8442b50` 新建独立工作树及分支 `codex/group-join-result-status`。上次 Build 76 验收因同意后卡片消失而暂停。此次服务端一次查询返回待审批和最近 100 条已通过、已拒绝记录，仍只允许当前群主或管理员读取。客户端使用真实审批回执原地更新卡片、保持提交时间顺序，并取消处理后的操作按钮。任务角标仅统计待处理申请和本人未读结果。
- 复用迁移 079 的申请表，无新迁移。新客户端依赖服务端声明 `chatGroupJoinTaskResultsEnabled`，API 先于客户端发布。隔离 PostgreSQL 空库应用 97 份迁移，顶端 098。群聊 PostgreSQL 专项 69 项，整仓检查全绿，RN Jest 169 套、2,238 项。 [数据库专项](/private/tmp/miaoxun-group-results-backend.gMG2TP/group-pg.log) · [整仓检查](/private/tmp/miaoxun-group-join-result-repository.log)
- iOS 26.5 独立模拟器和真实回环 API 验收七项全部通过：实时申请与角标、同意保留卡片、申请人收到结果并进入群聊、拒绝保留卡片、申请人收到拒绝结果、「妙」页无入群入口、私聊原通话入口及关闭原因。退出并重新启动管理员 App 后已通过和已拒绝卡片仍存在。 [模拟器验收](/private/tmp/miaoxun-approval-results-ios.ieGenB/gate.xcresult) · [重启后卡片截图](/private/tmp/miaoxun-approval-results-ios.ieGenB/evidence/09-both-resolved-cards-after-relaunch.png)
- 修复留在独立工作树，待独立提交、CI、后端更新及新的 iOS 发布基线确认。Build 76 未归档或上传。原语音通话草稿及迁移 099 保留在原工作树。

#### 2026-12-11 入群审批 Build 76 候选验收暂停

- 已 fetch 并确认 `origin/main` 为 `8442b50c2bbc340f605fcfde3f545c05425d59dc`。使用未包含通话草稿的干净检出、同源 JS、独立 PostgreSQL 与回环 API（97 份迁移，顶端 098）进行 iOS 26.5 模拟器验收。
- 场景 1 通过：新申请实时出现在「讯 → 任务」，角标为 1。场景 2 未通过：点击同意后角标归零、后端申请状态为 approved 且申请人成为活跃群成员，但管理员原卡片消失，未保留「已通过」结果状态。按验收要求暂停场景 3–7；Build 76 未归档、未上传。待确认管理员已审批记录的展示规则后再复验。 [接收截图](/private/tmp/miaoxun-tf76-qa.dcxVkM/evidence/01-realtime-request-badge-1.png) · [审批后截图](/private/tmp/miaoxun-tf76-qa.dcxVkM/evidence/03-after-approval-settled.png) · [XCUITest](/private/tmp/miaoxun-tf76-qa.dcxVkM/gate.xcresult)

#### 2026-12-10 入群申请移至讯页任务上线

- 独立群聊提交 `3b4a1dfc32bc6d13b832447e4f55f35f2f4ea83e` 通过整仓检查及 PostgreSQL 群聊专项 68 项，RN Jest 169 套、2,235 项。PR #28 的分支与 PR CI 全绿，合并 SHA `8442b50c2bbc340f605fcfde3f545c05425d59dc`。 [PR #28](https://github.com/wangruoshi1991/marvelsChat/pull/28) · [PR CI](https://github.com/wangruoshi1991/marvelsChat/actions/runs/48513262023) · [独立整仓日志](/private/tmp/miaoxun-group-join-release.g2r87f/repository.log)
- 北京时间 17:48:40 完成生产后端发布。验证制品 387 个文件哈希，与上一版相比运行文件只变更 4 个群聊后端源码文件。停写备份恢复核对 99 张公开表行数。发布前后迁移账本逐条一致，共 97 项，顶端为 098。 [部署记录](/private/tmp/miaoxun-group-join-release.g2r87f/cutover-production.log)
- 生产只读复核确认 API、AI 任务 Worker、媒体检索 Worker 均从合并制品运行，全部 `active`、`NRestarts=0`，备份定时器已恢复。公网 `/api/health`、`/api/ready` 均为 200，未认证 bootstrap 和待审批接口均为 401。 [生产复核](/private/tmp/miaoxun-group-join-release.g2r87f/production-readonly.log)
- 语音通话和迁移 099 的未提交内容完整保留在原工作树，待独立提交。客户端待后续分发，交接记录随下次真实改动提交。

#### 2026-12-10 入群申请移至讯页任务

- 群主或管理员在「讯 → 任务」收到申请，卡片显示申请人和群名，可直接同意或拒绝。「任务」标签提示待审批数与申请人未读结果。申请人继续在同一位置查看状态和结果，「妙」页移除入群申请入口。
- 待审批查询按当前群主或管理员权限读取，提交、撤回与处理生效后通过现有实时连接刷新。使用现有申请表与审批 API，群聊变更无需新增迁移。隔离 PostgreSQL 群聊集成测试 68 项通过。 [群聊集成](/private/tmp/miaoxun-group-join-tasks.axYqwS/group-chat-final.log)
- 整仓检查全绿，RN Jest 169 套、2,252 项通过，覆盖「妙」页入口移除、任务内直接审批和实时变动刷新。改动保留在本地工作树。 [整仓检查](/private/tmp/miaoxun-group-join-tasks.axYqwS/check-repository-final.log)
- iOS 26.5 模拟器连接隔离 PostgreSQL 和真实 API，验证任务角标、同意与拒绝后留在原页、收到新申请后自动显示，以及「妙」页无入群入口。HTTP 复核批准后获得群成员身份、会话和结果通知，拒绝后只收到结果通知。群聊验收的临时服务和数据已清理。 [模拟器验收](/private/tmp/miaoxun-group-approval-ios.bhNYFE/group-approval-current.xcresult) · [结果复核](/private/tmp/miaoxun-group-approval-ios.bhNYFE/outcome.log)

#### 2026-12-10 TestFlight 构建（基于 3b2c347）

- 从 `main` 的 `3b2c347593d9a1b3cec0a4419eac317b67d3feb9` 归档 iOS Release `1.0 (75)`，SDK `iphoneos27.2`。内嵌 JS SHA-256 为 `2339cf2ba054af926d5e75937877e5b5ef230b55468b428b8bc21ae0b19421c8`。归档签名通过，App 与四个内嵌框架的 dSYM UUID 均匹配。 [归档核验](/tmp/miaoxun-tf-3b2c347/archive-verification.json)
- 用户确认第二轮真机手感、登录和实时连接恢复验收通过。整仓检查全绿，RN Jest 168 套、2,229 项通过，合并提交的 GitHub Actions 通过。 [合并后 CI](https://github.com/wangruoshi1991/marvelsChat/actions/runs/48471021094)
- 北京时间 2026-12-10 14:43:40，`xcodebuild -exportArchive` 返回 `Uploaded MiaoxunRN` 和 `EXPORT SUCCEEDED`。App Store Connect 已列出 Build 75，上传后显示「正在处理」。 [TestFlight 构建列表](https://appstoreconnect.apple.com/teams/f5083324-f212-4392-ad27-dcbc8402fe74/apps/6783301943/testflight/ios)

#### 2026-12-10 第二轮真机反馈修复合并

- 本次为客户端呈现与手势修复，涵盖「我」页 AI ID 纯文本显示与形象区加宽、讯页加号对齐、二楼按实测容器尺寸完成进出动画，以及聊天右滑露出原会话列表。合并 SHA 见对应 PR 的合并记录。 [第二轮真机反馈修复 PR](https://github.com/wangruoshi1991/marvelsChat/pulls?q=is%3Apr+is%3Amerged+base%3Amain+head%3Acodex%2Fdevice-acceptance-fixes+in%3Atitle+%22second+round+device+feedback+polish%22)
- 独立代码复核确认四项改动通过。二楼裁切由外层容器负责，聊天滑动层序、左上角返回和会话行滑动归属初始化符合设计。
- 待真机复验五项：二楼触发阈值、二楼松手过渡、聊天右滑返回、iPhone SE 字号和讯页加号对齐。通话全链路与 TestFlight 继续按各自验收流程推进。

#### 2026-12-10 真机反馈复验包

- 「我」页以纯文本 `AI ID:` 展示可复制的 16 位数字，去掉外层胶囊和数字分组。左侧形象区由资料卡内容宽度的 42% 加宽到 46%。iPhone 17 和 iPhone SE 模拟器均通过布局与切换复验，完整号码在默认字号下一行显示。 [窄屏截图](/private/tmp/miaoxun-station-polish.5mn2it/iosse-thread-list-candidate-ai-id-layout-final-shots/01-my-agents.png)
- 讯页加号与「对话／任务」垂直居中，向右移动 8pt，保留 44pt 点击区。二楼下拉和上滑使用实测容器尺寸，松手后沿当前位置完成过渡。iOS 27.2 两项测试通过，覆盖顶部进入、底部防误触、上滑退出和列表位置保留。 [讯页截图](/private/tmp/miaoxun-station-polish.5mn2it/xun-header-final.png) · [二楼测试](/private/tmp/miaoxun-device-gestures-ios.ZHfAP2/ios27-thread-list-candidate-floor-polish.xcresult)
- iOS 聊天右滑时随手势露出原会话列表。短划取消和长划退出已在 iOS 26.5 验证，抽查中间帧未见白页。点左上角返回会直接回到上一页。 [滑动中截图](/private/tmp/miaoxun-chat-edge-ios.SBrtvF/mid-swipe.png)
- 整仓检查全绿，RN Jest 168 套、2,229 项。连接正式 HTTPS 的开发签名包 `1.0 (63)` 已原位更新到 iPhone 14 Pro，设备锁屏阻止远程启动。解锁打开 App 后复验实际手感。 [整仓日志](/private/tmp/miaoxun-station-polish.5mn2it/check-repository-final.log) · [真机构建](/private/tmp/miaoxun-polish-iphone.QJOL3l/xcodebuild-final.log)

#### 2026-12-09 真机反馈修复上线（迁移 098）

- PR #26 通过 CI 并合入 `main`。生产后端在 2026-12-10 11:19（北京时间）恢复公网服务，运行合并提交 `6f9fefe4c1ff7ac778910c2dcab5f96f782c868c`，部署制品 387 项文件校验通过。 [PR #26](https://github.com/wangruoshi1991/marvelsChat/pull/26)
- 生产账本最新为 `098_random_user_friend_codes.sql`，共 97 条。098 为存量账号回填 16 位随机数字好友号，汇总核验全部符合格式且唯一。停写备份已实际恢复到隔离库，99 张公开表的行数及迁移账本一致。
- 首次启动时新制品的依赖目录权限导致服务账号无法读取模块。修正该制品的依赖权限后，服务账号成功加载全部 12 项直接依赖。开流后 API、AI 任务 Worker、媒体检索 Worker 均为 `active`、`NRestarts=0`，备份定时器已恢复。公网和本机 `/api/health`、`/api/ready` 均返回 200，未认证 bootstrap 和好友号搜索均返回 401。
- 12 月 10 日，开发签名验收包 `1.0 (63)` 已直接更新到 iPhone 14 Pro，iOS 客户端源码对应 `de22498`，与合并提交 `6f9fefe` 的文件树相同。已核对安装结果、启动和运行进程。
- 待用真机复验手势与滚动手感、登录与实时连接恢复、好友号和媒体流程。通话全链路需先具备可用的双设备测试环境，生产通话仍关闭。TestFlight 等待真机验收和单独授权。

#### 2026-12-09 真机反馈修复候选

- 基线为合并 PG 软依赖修复的 `ad6d7ff`。iPhone 14 Pro 上的开发签名 `1.0 (63)` 用于本轮反馈。原 PG PR #25 已经合入 `main`，降级库清理已经完成。此次生产只读复核返回 `/api/health` 200、`/api/ready` 200，未认证 bootstrap 401。
- 讯页必须从列表顶部起手才能下拉进入二楼，预览与正式打开保留同一页面实例，底边上滑由退出手势接管。会话行松手时直接滑到目标位置，聊天页边缘返回由 UI 线程驱动。iOS 26.5 模拟器 4 项通过，最终会话行复验 2 项通过，真机手感待复验。 [手势验收](/private/tmp/miaoxun-device-gestures-ios.ZHfAP2/ios26-thread-list-candidate-device-fixes.xcresult) · [会话行复验](/private/tmp/miaoxun-device-gestures-ios.ZHfAP2/ios26-thread-list-candidate-swipe-owner.xcresult)
- 新增迁移 098，为现有账号和新账号分配 16 位随机数字好友号。保留原 AI ID 和二维码。本人可从「我」页复制。「讯 → + → 添加朋友」按完整好友号查找可公开的账号，进入真实主页后可发送好友申请。申请人从「讯 → 任务」或「妙 → 任务实时动态」看入群进度，并接收共享已读状态的审批结果。隔离 PostgreSQL 18 空库应用 97 条，097 升级只应用 098，旧标识保持一致。搜索、群聊和通话专项 79 项通过，实际 HTTP 集成通过。 [迁移回放](/private/tmp/miaoxun-device-followup.79EBVH/migration-replay.log) · [升级](/private/tmp/miaoxun-device-followup.79EBVH/upgrade-migration.log) · [PG 专项](/private/tmp/miaoxun-device-followup.79EBVH/domain-pg-final.log) · [HTTP 集成](/private/tmp/miaoxun-social-http.IsrEHh/http.log)
- 相册、动态推迟屏幕外的鉴权媒体加载。发送前照片预览只渲染当前及邻近大图，视频源保持稳定。管家首次会话将消息与协作贡献一起呈现，后续更新保留浏览意图。「我」页切换栏与内容卡同宽。iPhone 17 模拟器的切换栏可点宽度从 336pt 增至 364pt，上下各留 9pt，iPhone SE 保持同样间距。 [媒体定向验证](/private/tmp/miaoxun-acceptance-media-final.log) · [我页模拟器截图](/private/tmp/miaoxun-device-station-ios.3QxcnT/ios26-thread-list-candidate-station-friendcode-shots/01-my-agents.png)
- `./scripts/check-repository.sh` 全部通过，RN Jest 168 套、2,229 项。并发写入的 80 个隔离账号均获得不同的有效好友号。iOS Debug `1.0 (63)` 候选已完成 Xcode 构建，核对正式 HTTPS、内嵌 JS 和签名。设备当前无法连接，候选尚待安装与真机复验。 [整仓检查](/private/tmp/miaoxun-device-followup.79EBVH/check-repository-final.log) · [iOS 构建](/private/tmp/miaoxun-device-followup.79EBVH/xcodebuild-final.log)
- 生产后端通话功能当前关闭。普通私聊可看到电话入口和不可用原因。现有通话实现支持隔离单进程前台测试，跨网认证 TURN、通话后台恢复尚未实现。全链路验收需要先确定配套后端与通话验证环境，再用两台设备验证登录、实时恢复、呼叫、接听、拒接、挂断、静音、扬声器、耳机、浮条及前后台行为。TestFlight 等待验收。

#### 2026-12-09 PG 软依赖修复入库

- 06:40（北京时间），`unattended-upgrades` 将 PostgreSQL 从 18.6 升到 18.7 并重启集群。后端、AI 任务 Worker 和媒体检索 Worker 因 `Requires=` 随之停止，生产 API 中断。恢复窗口发布 `main` 的 `b16cce4`，迁移账本由 75 条增至 96 条。`/api/health` 和 `/api/ready` 返回 200，未认证请求返回 401。
- 同日已在服务器三个单元文件中改用 `Wants=`。原文件备份在 `backups/systemd-pg-soft-dependency-20261209/`（权限 `0700`），回退时还原文件后运行 `systemctl daemon-reload`。`postgresql@18-main.service` 的 `RequiredBy` 仅余数据库备份单元。实际 PostgreSQL 重启演练待验证。
- 本次将三个 `deploy` 示例及对应部署测试同步为 `Wants=`，数据库备份单元继续使用 `Requires=`。合并后按停写转储核查结果清理降级库，TestFlight 等待真机验收。
- P7 旧小站内容列表、`AITaskInbox` 和 Expo 图片迁移已确认暂缓。P5 小站左滑草稿此前留在原工作树，后已单独提交 `e68f7ec` 并随 `b16cce4` 合入 `main`。

#### 2026-12-09 移动端基础架构迁移 P9 App 状态与导航收尾

- 会话数据已本地提交 `e0aecb7`，提交前整仓 RN Jest 168 套、2,224 项通过。`App.tsx` 只挂载 Provider 和导航器，移除无消费者的 `SessionContext`。聊天和管家路由使用会话 ID，入群路由携带账号 ID、请求序号与扫码加入参数，迟到响应仍由当前路由和会话检查拦截。
- 草稿 store 承载管家、请求和聊天草稿，账号更换或退出时清空。二楼工具与通话浮条各自持有 UI 状态。页面继续沿用既有文案、布局与交互。
- iOS 26.5 和 27.2 真 App 各通过 3 条 XCUITest，包含回环登录、聊天和二楼设置往返、退出。Android Pixel 7 API 36 的真 App 通过聊天历史搜索往返、二楼权限和设置往返、我的页签和浮条跨页恢复。Android 冷启动系统弹出 System UI 无响应，模拟器启动完成后重复同一流程通过。Android 通话状态由本地夹具提供。 [iOS 26.5](/tmp/miaoxun-p9-simulator.y55WEAqt/ios26-root-theme-candidate-p9-final.xcresult) · [iOS 27.2](/tmp/miaoxun-p9-simulator.y55WEAqt/ios27-root-theme-candidate-p9-final.xcresult) · [Android 导航](/tmp/miaoxun-p9-android.D95pkl86/p9-warm-status.log) · [Android 浮条](/tmp/miaoxun-p9-android.D95pkl86/p9-call-call.log) · [整仓检查](/tmp/miaoxun-p9-check.2fTGMy81/repository-e-final.log)
- P8、P9 批量本地改造已到收尾。真机登录、实时连接恢复和通话全链路按用户安排留到统一设备验收。下一步可从当前本地分支开展新需求，待另行授权后再安排分发。此前明确暂缓的 P7 条目和 P5 小站草稿仍在原记录。

#### 2026-12-09 移动端基础架构迁移 P9 会话数据

- 查询与实时事件已本地提交 `9466416`，提交前整仓 RN Jest 168 套、2,224 项通过。
- Zustand 承载身份、语言、外观和服务端能力。TanStack Query 保存 bootstrap、会话、通知、关系和搜索历史。每次认证会话切换取消并移除旧缓存。实时消息继续经过原有修订号、历史窗口和删除标记合并，再写入会话查询。
- 会话同步、账号隔离、群聊和 App 导航定向 RN Jest 10 套、183 项通过。下一组迁移 App 草稿、二楼、通话与路由状态。真机验证待统一安排。 [定向检查](/tmp/miaoxun-p9-check.2fTGMy81/p9d-focused.log) · [整仓检查](/tmp/miaoxun-p9-check.2fTGMy81/repository-d.log)

#### 2026-12-09 移动端基础架构迁移 P9 查询与实时任务事件

- P8 收尾本地提交为 `76555ba`，RN Jest 2,218 项通过。P9 接入 TanStack Query，应用前后台和 WebSocket 状态分别更新查询运行时，HTTP 请求在实时连接断开时继续。任务、协作、聊天预览、漫画和 3D 的原有轮询改由 Query 调度，延续现有错误界面和版本比较。
- API 迁移 097 通过事务提交后的 PostgreSQL 通知向有效的本人连接发送任务或工作区修订号。服务端声明支持时相关轮询放宽到 30 秒，断线、旧后端或监听器失效时保留 3 秒轮询。客户端收到提示后通过原 REST 接口重新读取。 [实时合同](../api/task-realtime.md)
- 使用现有本地 PostgreSQL 实例中的临时测试库应用 96 份迁移，账本顶端为 097。实时集成 1/1，覆盖提交、回滚、本人可见、其他连接不可见与能力降级。原 AI 任务 PostgreSQL 集成 19/19。定向 RN Jest 21 套、313 项通过。 [实时集成](/tmp/miaoxun-p9-pg.tLBgROTw/task-realtime.tap) · [AI 任务集成](/tmp/miaoxun-p9-pg.tLBgROTw/ai-task.tap) · [定向 Jest](/tmp/miaoxun-p9-check.2fTGMy81/focused-second.log) · [整仓检查](/tmp/miaoxun-p9-check.2fTGMy81/repository-a-c-final.log)
- 下一组迁移会话缓存和 App 状态，模拟器合并复验。真机登录、前后台与断线恢复按用户安排留到后续统一验收。

#### 2026-12-08 移动端基础架构迁移 P8 主题判定与检查

- 二楼显式主题已本地提交 `c74e21d`，提交前整仓通过，RN Jest 166 套、2,213 项。 [检查日志](/private/tmp/miaoxun-p8-floor-commit.Aelyuxlf/check-repository.log)
- 将剩余 39 处 Xun/V6 判断切换到明确的 scheme。颜色数据改名为 `ThemeColors`，在跨组件传递派生颜色时保留 scheme，站点文档的三个自定义主题明确使用文档控件样式。未调整颜色值、布局、手势或动画。
- `src/features` 的 ESLint 守卫拦截新增的十六进制或 `rgba` 字面量。基线按文件、颜色和出现次数记录 53 个文件的 512 处现有用法，减少现有字面量时同步收窄记录。
- 整仓检查通过，RN Jest 167 套、2,218 项，较二楼组多 5 项。Android 真实 App 四条流程通过，25 对截图的应用区域逐像素一致。iOS 26.5、27.2 的真实 App 通过聊天设置、二楼账号设置及我页资料与二维码流程。完整 33 态设计对照和真机验收仍待统一安排。下一阶段接入 P9 查询和会话数据层。 [整仓检查](/private/tmp/miaoxun-p8-theme-close.6qDAcrYJ/check-repository.log) · [Android 验收](/private/tmp/miaoxun-p8-scheme-android.SrySzEEW/evidence-summary.txt) · [iOS 验收](/private/tmp/miaoxun-p8-final-ios.Xp7LuAXE/evidence-summary.txt)

#### 2026-12-08 移动端基础架构迁移 P8 二楼显式主题

- 路由主题上下文已按用户确认本地提交 `8680209`，提交前 RN Jest 166 套、2,212 项通过。 [提交前整仓检查](/private/tmp/miaoxun-p8-route-theme-commit.310T6fTu/check-repository.log)
- 二楼从 `ThemeProvider` 读取明确的 `scheme`，生成外壳配色和工具面板配色。8 个工具及相册子列表共用父级派生结果，保留 Xun、V6 与基础浅深色分支，以及旧浅色面板的白底。嵌入式设置明确指定已有布局，二楼调用的工作区按钮和面板按显式 scheme 选择样式。工作区其余调用仍待后续迁移。
- 定向 9 套、184 项通过，覆盖颜色角色、下拉与返回、文件和相册、设置、通话以及偏好。与 `8680209` 逐项对照六套主题 × 浅深外观，颜色角色、工具面板、布局分支和强调色一致。二楼及内嵌设置共移除 23 处按颜色推断，工作区按钮合并重复判断后，全 RN 此类调用由 63 处降至 39 处。 [定向检查](/private/tmp/miaoxun-p8-floor-theme.nwAuepG1/focused.log) · [等值对照](/private/tmp/miaoxun-p8-floor-theme.nwAuepG1/theme-equivalence.log) · [调用统计](/private/tmp/miaoxun-p8-floor-theme.nwAuepG1/remaining-theme-usage.txt)
- 整仓检查全绿，RN Jest 166 套、2,213 项，比 `8680209` 多 1 项，两轮均包含原 P5 草稿测试。真机读屏、显示缩放和连续手势留到统一设备验收。 [整仓检查](/private/tmp/miaoxun-p8-floor-theme.nwAuepG1/check-repository.log)
- iOS 26.5 和 27.2 的真实 App 基线与候选均通过主套 5 项，另通过信息海、内嵌设置、下拉持有原生截图和登出的补验。48 对应用区截图逐像素一致，含 132pt 持有时二楼预览与讯页同时可见。使用回环文件、相册、关系及流水，发布只打开编辑器后返回。 [iOS 验收](/private/tmp/miaoxun-p8-floor-theme-ios.i8mX89Dc/evidence-summary.txt)
- Android Pixel 7 API 36 的真实 App 基线与候选各通过 4 组流程。28 对截图中 27 对应用区逐像素一致，关系页按相同滚动停点复拍后也一致。通过新素材 ID 重新验证鉴权封面及本地图标，相册和发布额外 12 对截图应用区一致，退出二楼保留原会话行。 [Android 验收](/private/tmp/miaoxun-p8-floor-theme-android.6EW3ss8i/evidence-summary.txt)
- 本组纳入用户已授权的 P8、P9 批量本地提交。下一组继续迁移讯页与聊天的主题判定，再完成其他调用和颜色 ESLint 规则。 [提交前整仓检查](/private/tmp/miaoxun-p8-floor-commit.Aelyuxlf/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P8 路由主题上下文

- 主题 token 首组已按用户确认本地提交 `204611a`，提交前 RN Jest 166 套、2,209 项通过。 [提交前整仓检查](/private/tmp/miaoxun-p8-theme-tokens-commit.snB6uIKT/check-repository.log)
- 28 个原生栈路由在 React Navigation 的页面选项声明主题归属，`screenLayout` 为每个页面提供 `ThemeProvider`。Root 按鉴权状态、页签和二楼状态选择主题，聊天与合并转发从页面上下文读颜色。群公告按实际来源区分讯页与聊天，设置、任务等共享页面沿用各自现有配色来源。
- 二楼预览与正式打开继续各用原有配色，底层会话列表和底栏保留讯页主题。通话面板和浮条固定 `xunV3`，个人二维码和讯页操作菜单沿用自己的范围。共享 Sheet 将来源主题传至独立窗口宿主及退出内容，无新增原生视图或样式值。
- 新增 3 项 App Jest，覆盖聊天设置和草稿、二楼预览及设置、登录主题与账号切换。现有用例补验群公告的两个来源及二维码的窗口宿主。定向复验 3 套、111 项通过。整仓检查全绿，RN Jest 166 套、2,212 项，比 `204611a` 多 3 项，两轮均含原 P5 草稿测试。初次整仓 ESLint 报告内联 `screenLayout`，移为模块级回调后通过。 [定向复验](/private/tmp/miaoxun-p8-route-theme.8JuuMgkl/focused-verified.log) · [整仓检查](/private/tmp/miaoxun-p8-route-theme.8JuuMgkl/check-repository.log)
- iOS 26.5、27.2 的基线与最终候选都通过真实 App 的 4 条导航链路。覆盖聊天设置、二楼账号设置、我页资料和二维码、妙页协作卡进入管家及逐级返回。36 对应用区截图中 34 对逐像素一致，另两对只差随过期时间变化的二维码绘制区域。妙页补验完善了回环协作贡献 DTO，两版均显示对应的贡献。 [iOS 验收](/private/tmp/miaoxun-p8-root-theme-ios.9aurZE0g/evidence-summary.txt) · [妙与管家截图](/private/tmp/miaoxun-p8-root-theme-ios.9aurZE0g/final-miao-comparison.txt)
- Android Pixel 7 API 36 的真实 App 基线与最终候选均通过 5 项。覆盖聊天历史搜索、二楼下拉及设置、我页与妙页切换、通话面板和浮条跨页。对齐通话计时后，27 对应用区截图逐像素一致。通话状态由测试夹具提供。 [Android 验收](/private/tmp/miaoxun-p8-route-theme-android.PIJjHoY1/evidence-summary.txt)
- 本组按用户确认完成本地提交。真机状态栏转场、读屏、显示缩放和实际通话留到统一设备验收。下一组逐域用 `theme.scheme` 替换按颜色推断的主题判定，再增加颜色字面量规则。 [提交前整仓检查](/private/tmp/miaoxun-p8-route-theme-commit.310T6fTu/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P8 主题 token 首组

- 用户确认暂缓 P7 旧小站内容列表、任务收件箱及 Expo 图片迁移，进入 P8。P7 照片选择列表已本地提交 `6310ce9`，旧 P5 左滑草稿继续保留在工作树中。
- `theme/tokens.ts` 汇总既有基础、V6、讯及工作区颜色角色，提供 `miao`、`xun`、`xunV3`、`floor`、`station`、`auth` 六套查询。`App` 原有的页签和聊天分支调用此查询。二楼外壳、二楼内容及保留在背景的讯页继续使用各自原有颜色，通话、原生状态栏和弹层沿用现有入口与优先级。
- 从正式 RN 源码核对到 28 个静态字号，含 11.5、15.5。共享样式、妙卡和二楼工具采用同值 token，逐项规范化对照 250 处字号替换及其余代码。工作区的间距、圆角、44pt 触区和文字行高沿用既有值。字号偏好及动态缩放仍走当前计算。 [样式等值核对](/private/tmp/miaoxun-p8-theme-tokens.zvCDbhsr/style-equivalence.log)
- 新增 15 项 Jest，按浅色和深色分别比较每套主题的 11 个颜色角色，并核对二楼内容、工作区、字号与间距。连同 App 导航、妙页、二楼、我页和字号偏好的定向检查共 6 套、167 项通过。整仓检查全部通过，RN Jest 166 套、2,209 项，比 P7 照片选择器提交前多 15 项，两轮均包含原有 P5 草稿测试。 [定向检查](/private/tmp/miaoxun-p8-theme-tokens.zvCDbhsr/focused.log) · [整仓检查](/private/tmp/miaoxun-p8-theme-tokens.zvCDbhsr/check-repository.log)
- iOS 26.5 与 27.2 的基线和候选四轮各通过 7 项，覆盖六套主题的 12 个稳态场景。24 对应用区截图中 18 对逐像素一致，余下 6 对均只差二楼同一物理像素，每通道最大差值为 1，基线截图间也有同样波动。候选夹具调用正式主题查询并渲染真实组件，App 根导航由 Jest 和源码对照覆盖。 [iOS 验收](/private/tmp/miaoxun-p8-theme-ios.NCaqYCAg/evidence-summary.txt)
- Android Pixel 7 API 36 的基线与候选各通过 7 项。12 对应用区截图初次有 11 对逐像素一致，妙页一对只差相对更新时间。待基线标签与候选相同后补拍，该对应用区亦逐像素一致。 [Android 验收](/private/tmp/miaoxun-p8-theme-android.Z8eqeH9h/evidence-summary.txt) · [妙页复验](/private/tmp/miaoxun-p8-theme-android.Z8eqeH9h/miao-matched-time-diff.log)
- 本组按用户确认完成本地提交。下一组实现由路由或入口声明的主题上下文，再逐域替换按色值推断的主题判定并加入颜色 ESLint 规则。两端模拟器覆盖已实现页面的代表场景，完整 33 项设计状态、真机读屏与显示缩放仍待验收，历史清单包含缺少实际产品实现或真实数据的状态。 [提交前整仓检查](/private/tmp/miaoxun-p8-theme-tokens-commit.snB6uIKT/check-repository.log) · [设计状态清单](../design-state-checklist.md)

#### 2026-12-08 移动端基础架构迁移 P7 旧内容列表核对与图片预检

- 小站照片选择列表在整仓检查通过后按用户确认本地提交 `6310ce9`。RN Jest 165 套、2,194 项。 [提交前整仓检查](/private/tmp/miaoxun-p7-album-picker-commit.kloUPk3x/check-repository.log)
- 从根导航核对 `StationContent` 的调用。正式「我」页传入日记新建或详情，编辑关闭回详情，新建和详情关闭回原页。旧「更多日记／相册」在仅由测试挂载的 `StationHome`。`StationContentListScreen` 当前无正式入口，P7 这一项暂缓，P5 的左滑源码和测试继续留在原工作树的未提交草稿中。 [正式调用](../../MiaoxunRN/src/features/station/StationScreen.tsx#L422) · [返回逻辑](../../MiaoxunRN/src/features/station/StationContentScreen.tsx#L111)
- 两份计划的列表范围有一处差异。仓库计划列了讯页 `AITaskInbox`，实施说明 4.5 未列。现有任务收件箱仍用 `SectionList`，任务与协作各读取最近 30 项。用户确认暂缓 P7 剩余项。 [仓库计划](../plans/2026-12-01-mobile-foundation-migration.md#p7-列表与图片) · [现有任务列表](../../MiaoxunRN/src/features/ai/AITaskInbox.tsx#L127)
- 图片迁移停在只读预检。npm 发布包 `expo@58.1.1` 的版本表对应 RN 0.88.1、React 19.3.0 和 `expo-image ~58.0.19`。项目仍为 RN 0.87.1、React 19.2.3，默认安装器没有 RN 0.87 的 SDK 映射。`expo-image@58.0.19` 最低要求 iOS 16.4，现有目标是 15.1。安装器和构建均未运行，模拟器与真机的图片链路待验。P1b 明确排除 RN 升级，用户确认暂缓 P7 剩余项并继续 P8。 [项目依赖](../../MiaoxunRN/package.json#L23) · [iOS 目标](../../MiaoxunRN/ios/MiaoxunRN.xcodeproj/project.pbxproj#L357) · [Expo 安装说明](https://docs.expo.dev/bare/installing-expo-modules/)

#### 2026-12-08 移动端基础架构迁移 P7 小站照片选择列表

- 相册助手聊天里的 `AlbumPhotoPickerSheet` 改用 FlashList v2。沿用最近 80 条上传记录的接口、16pt 列表内边距、10pt 行间距、58pt 鉴权缩略图和底部固定确认区。确认只将本人照片写入聊天草稿引用。行回收时按照片 ID 重新挂载按压区域和缩略图，阻止旧手势误选和迟到的加载失败影响当前行。
- 定向 `albumAssistantChat` 和 `albumChangePreview` 共 29 项通过。新增一项回归覆盖同一行更换照片后的旧手势、旧缩略图失败及新图请求鉴权。临时副本去掉照片键后，旧手势会使确认按钮错误启用。整仓检查全部通过，RN Jest 165 套、2,194 项，比 `35028ae` 多 1 项。两轮均含原有 P5 小站列表草稿测试。 [定向检查](/private/tmp/miaoxun-p7-album-picker-check.Kgr8hGna/focused.log) · [反向验证](/private/tmp/miaoxun-p7-album-picker-check.Kgr8hGna/without-row-key.log) · [整仓检查](/private/tmp/miaoxun-p7-album-picker-check.Kgr8hGna/check-repository.log)
- iOS 26.5 和 27.2 的基线与候选各通过 4 项，覆盖 76 张有效照片、鉴权缩略图、503 后重试、拒绝非本人数据、确认和取消。20 对应用区截图逐像素一致，首尾行和固定确认按钮的原生坐标一致。末行在旧缩略图测试响应释放前后均显示正确图片。 [iOS 验收](/private/tmp/miaoxun-p7-station-photo-picker-ios.leaEC5S9/evidence-summary.txt)
- Android Pixel 7 API 36 的基线与候选各通过 11 项。覆盖滚动回收、预选、空态、列表重试、拒绝重复 ID 和非本人数据、缩略图 404 后重新打开加载同一张图、系统返回。延迟返回尾部缩略图时抽查 6 行未显示旧图，返回后末行解码和确认 ID 正确。空态及错误态应用区逐像素一致。首行和固定区坐标一致，首屏后续行边界最多相差 5 个物理像素，末屏最多相差 2 个。 [Android 验收](/private/tmp/miaoxun-p7-album-picker-android.IYXTWYJe/evidence-summary.txt)
- 聊天转发列表已按用户确认本地提交 `35028ae`。本组按用户确认完成本地提交，使用真实选择器、鉴权图片请求和回环测试数据。真机读屏、真实账号私有照片及持续滚动性能留到统一设备验收。下一组按 P7 顺序核对小站内容列表的现有入口及草稿。 [提交前整仓检查](/private/tmp/miaoxun-p7-album-picker-commit.kloUPk3x/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P7 聊天转发目标列表

- `ChatForwardSheet` 的目标列表接入 FlashList v2，保留 16pt 内边距、8pt 行间距、随列表滚动的消息摘要及转发模式，以及固定的搜索和确认区。候选按会话 ID 复用，正在按压的行换成另一会话时取消旧按压。沿用逐条或合并转发、禁言提示和失败项重试。
- 新增 Jest 验证同一列表行被复用后，旧手势松开不会选择新目标。定向 3 套、179 项通过，整仓检查全绿，RN Jest 165 套、2,193 项，比 `d0dad1d` 多 1 项。两次整仓检查均含原有 P5 小站列表草稿测试。 [定向检查](/private/tmp/miaoxun-p7-chat-forward-check.iAF2SrHE/focused.log) · [整仓检查](/private/tmp/miaoxun-p7-chat-forward-check.iAF2SrHE/check-repository.log)
- Android Pixel 7 API 36 通过 10 项，覆盖 110 个会话的滚动与改选、键盘开启时点选、逐条与合并确认、失败项复用请求键、部分成功后取消、空态及禁言。空态、键盘开启时单条命中及失败结果截图逐像素一致。首屏行边界相差 0–1 个物理像素，末屏部分裁切行相差最多 6 个物理像素。 [Android 验收](/private/tmp/miaoxun-p7-chat-forward-android.GQhl0hw8/evidence-summary.txt)
- iOS 26.5 和 27.2 的基线与候选各通过 5 项，覆盖 61 个会话、键盘开启时点选、取消后保留原草稿和转发重试。每轮核对 8 个回环请求。22 对应用区截图中 17 对逐像素一致，另有 4 对长列表停在不同位置，对齐后 RGB 单通道最大差值为 3。余下一对 iOS 27.2 空搜索截图差异来自键盘过渡，等待键盘稳定后复验逐像素一致。 [iOS 验收](/private/tmp/miaoxun-p7-chat-forward-ios.IfGCyM3o/evidence-summary.txt) · [键盘复验](/private/tmp/miaoxun-p7-chat-forward-ios.IfGCyM3o/keyboard-settled-27.txt)
- 发送者筛选已按用户确认本地提交 `d0dad1d`。本组按用户确认完成本地提交。模拟器使用真实转发页及本地夹具。真机读屏、实际账号转发和持续滚动性能留到统一设备验收。下一组为相册选图列表 `AlbumPhotoPickerSheet`。 [提交前整仓检查](/private/tmp/miaoxun-p7-chat-forward-commit.TFEIqXe1/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P7 聊天记录发送者筛选

- `ChatHistorySenderFilter` 接入 FlashList v2。保留输入 220ms 消抖、同游标重试、按发送者 ID 去重、选中态及键盘点按。分页、加载和空态作为独立列表末项，发送者行复用时取消旧按压。选择或清除发送者后返回搜索页，下一次手动搜索才应用筛选。
- 新增 3 项 Jest，覆盖消抖及旧响应失效、分页重试保留选中项和顺序，以及选择和清除对下次搜索的影响。定向 3 套、16 项通过，整仓检查全绿，RN Jest 165 套、2,192 项，比 `dce8ca7` 多 3 项。两次整仓检查都包含原有 P5 小站列表草稿测试。 [定向检查](/private/tmp/miaoxun-p7-sender-filter-check.sERLRuxm/focused-final.log) · [整仓检查](/private/tmp/miaoxun-p7-sender-filter-check.sERLRuxm/check-repository.log)
- iOS 26.5 和 27.2 各通过 3 项，覆盖三页共 86 位发送者、503 后同游标重试、键盘开启时点选、选中后返回或清除。下一次搜索请求带上正确的发送者 ID。26 对截图中 23 对逐像素一致，另有一对滚动停止位置差 2 个物理像素，对齐后内容一致，另两对差异来自键盘和光标。独立测试宿主的软键盘会覆盖列表底部，长列表分页在收起键盘后验证。 [iOS 验收](/private/tmp/miaoxun-p7-chat-sender-ios.ilrOn2U9/evidence-summary.txt)
- Android Pixel 7 API 36 通过 9 项，另通过原生输入消抖和分页首次点击专项验证。110ms 内四次输入只发一次最终词请求，键盘开启时点一次得到正确发送者。列表行最大相差 1 个物理像素。 [Android 验收](/private/tmp/miaoxun-p7-sender-filter-android.bF1FznN9/evidence-summary.txt)
- 聊天记录搜索列表已按用户确认本地提交 `dce8ca7`。本组用回环夹具验证，真机读屏、正式设置页的键盘开启时分页、实际账号历史搜索留到统一 TestFlight 验收。本组按用户确认完成本地提交。下一组为聊天转发选择列表 `ChatForwardSheet`。 [提交前整仓检查](/private/tmp/miaoxun-p7-sender-filter-commit.VCZjUKQX/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P7 聊天记录搜索列表

- `ChatHistorySearch` 的搜索结果接入 FlashList v2，保留关键词、日期、成员和附件筛选、附件快捷入口以及键盘提交。加载、重试和空态在列表末项渲染，保留原有底部留白。结果按消息 ID 复用，旧按压不会跳转到复用该行的新消息。
- 新增 3 项 Jest，覆盖筛掉整页后仍可翻页、分页失败保留原游标、历史版本改变后从首页重试，以及回收行后取消旧按压。定向 3 套、13 项通过，整仓检查全绿，RN Jest 165 套、2,189 项，比 `42ba7e6` 多 3 项。两次整仓检查均包含原有 P5 小站列表草稿测试。 [定向检查](/private/tmp/miaoxun-p7-history-search-check.bhG3yQrC/focused.log) · [整仓检查](/private/tmp/miaoxun-p7-history-search-check.bhG3yQrC/check-repository.log)
- iOS 26.5 和 27.2 各通过 3 项，覆盖系统键盘提交、三页 79 条混合结果及同游标重试、空态重置、发送者和文件筛选。28 对应用区截图中 26 对逐像素一致，其余差异在键盘边缘和光标。相同结果的可见边界一致。 [iOS 验收](/private/tmp/miaoxun-p7-chat-search-ios.yUjynXeK/evidence-summary.txt)
- Android Pixel 7 API 36 通过 9 项及键盘开启时点选结果的专项验证，覆盖三页游标、分页失败原游标重试、历史版本变化、关键词和附件快捷入口、筛选及返回。分页重试额外按相同位置和时序复验，首次点击即发出请求。空闲、空结果和单条文件结果的截图逐像素一致，首屏第 9 行边界相差 1–2 个物理像素。 [Android 结果](/private/tmp/miaoxun-p7-history-search-android.fEcBziQP/candidate-status.log) · [键盘点选](/private/tmp/miaoxun-p7-history-search-android.fEcBziQP/candidate-keyboard-keyboard-hit.log) · [分页复验](/private/tmp/miaoxun-p7-history-search-android.fEcBziQP/candidate-strict-page-retry.log)
- 群聊邀请成员列表已按用户确认本地提交 `42ba7e6`。本组模拟器使用真实搜索页和回环搜索接口，结果点击由夹具核对消息 ID。真机读屏、真实账号搜索、输入手感及正式聊天中的跨页定位留到统一 TestFlight 验收。本组按用户确认完成本地提交。下一组是聊天记录发送者筛选列表 `ChatHistorySenderFilter`。 [提交前整仓检查](/private/tmp/miaoxun-p7-history-search-commit.JTTT4pkc/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P7 群聊邀请成员列表

- 群聊资料的「邀请好友」列表迁到 FlashList v2。每页仍是 40 位好友，保留手动加载、原游标重试、排除已有成员、跨页勾选和按勾选顺序提交。好友行按 ID 复用，按压中的旧行换成另一人时取消旧按压。
- Android 初版的独立列表底部按钮在分页失败重试后偶尔漏触发。加层叠顺序或只启用滚动结束事件仍能复现。最终用独立类型的末行渲染加载、重试和空态，分页按键在列表的正常测量及触摸区域内。
- 新增 3 项 Jest，覆盖翻页失败后保留勾选和带群版本的提交、首批好友全是成员时仍能翻页，以及复用行时不误选。定向检查 2 套、18 项通过。整仓检查全绿，RN Jest 165 套、2,186 项，比 `8f3a27f` 多 3 项。两次整仓检查均包含原有 P5 小站列表草稿测试。 [定向检查](/private/tmp/miaoxun-p7-group-invite-check.lwr4pBU2/focused-page-end.log) · [整仓检查](/private/tmp/miaoxun-p7-group-invite-check.lwr4pBU2/check-repository-page-end.log)
- iOS 26.5 和 27.2 各通过 3 项，覆盖三页 97 位好友、名额和已有成员过滤、分页与提交失败重试、返回后清空勾选。26 对应用区截图中 24 对逐像素一致，其余两对按同一行对齐后差异只在滚动条。 [iOS 验收](/private/tmp/miaoxun-p7-group-invite-ios.pgJNCprj/evidence-summary.txt)
- Android Pixel 7 API 36 最终源码通过 7 项，原漏触发场景用同一触摸位置和时序额外复跑两次通过。首屏至第 13 行的边界与 FlatList 基线累计相差 6 个物理像素，分页按钮点击区域和空态保持一致。 [Android 最终结果](/private/tmp/miaoxun-p7-group-invite-android.R8AB9quV/final-terminal-status.log) · [复验一](/private/tmp/miaoxun-p7-group-invite-android.R8AB9quV/final-terminal-strict-1-retry-page.log) · [复验二](/private/tmp/miaoxun-p7-group-invite-android.R8AB9quV/final-terminal-strict-2-retry-page.log)
- 妙卡任务流已按用户确认本地提交 `8f3a27f`。模拟器使用真实邀请选择页、回环好友读取和本地提交回执。真机读屏、真实好友分页和群邀请写入留到统一 TestFlight 验收。本组按用户确认完成本地提交。下一组为聊天记录搜索列表 `ChatHistorySearch`。 [提交前整仓检查](/private/tmp/miaoxun-p7-group-invite-commit.tIICWaYL/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P7 妙卡任务流

- `MiaoTaskFeed` 接入 FlashList v2，复用现有单双列分组和卡片身份。保留任务与协作各 30 项的查询上限、单列和双列间距、大字单列、展开占整行和失败重试。轮询保持滚动和卡片展开状态，下拉刷新沿用系统控件。
- 按压期间换入新任务时，原卡片的按压回调随组件卸载。新增 Jest 用例确认复用同一列表行也不会把松手动作发给新任务。定向 Jest 3 套、85 项通过。`./scripts/check-repository.sh` 全部通过，RN Jest 165 套、2,183 项，比 `f7ac13f` 多 1 项，两次均含原有 P5 小站列表草稿测试。 [定向检查](/private/tmp/miaoxun-p7-miao-feed-check.1PmNrnTU/focused-verified.log) · [整仓检查](/private/tmp/miaoxun-p7-miao-feed-check.1PmNrnTU/check-repository.log)
- iOS 26.5 和 27.2 各通过 4 项，覆盖单双列滚动、打开任务后原位返回、协作卡手势、双列展开与回收后保留状态、从内容菜单进入工作区。14 对固定状态应用区截图逐像素一致，滚动停止位置有差异，按相同卡片对齐后剩余差异集中在抗锯齿。 [iOS 验收](/private/tmp/miaoxun-p7-miao-feed-ios.0wXW0XDk/evidence-summary.txt) · [滚动截图](/private/tmp/miaoxun-p7-miao-feed-ios.0wXW0XDk/visual-scrolled-localized.txt)
- Pixel 7 API 36 通过 6 项，覆盖单双列及展开、大字体、轮询追加保位、真实下拉控件、空态和 503 后重试。正常字体的静态卡片边界差异为 1–2 个物理像素，大字体及空态的对照坐标一致。两端使用实际 App 卡片和回环任务接口。真机读屏、手势、真实账号同步和持续性能留到统一 TestFlight 验收。 [Android 验收](/private/tmp/miaoxun-p7-miao-feed-android.nzsEv9Ez/evidence-summary.txt)
- P7 讯页会话列表已按用户确认本地提交 `f7ac13f`。妙卡任务流按用户确认完成本地提交。下一组为群聊邀请成员选择列表。 [提交前整仓检查](/private/tmp/miaoxun-p7-miao-feed-commit.etHw65IL/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P7 讯页会话列表

- `ThreadListScreen` 接入 FlashList 2.3.3，使用稳定的会话键、渲染回调和 memo 会话行。保留间距、底部留白及置顶时的原有滚动策略。二楼手势继续从同一个原生滚动视图在 UI 线程读取偏移，聊天时间线继续使用 `FlatList`。
- 会话行被回收给新会话时立即重置旧滑动状态。按压期间若同步替换了行，旧短按或长按会被取消，菜单关闭也不会把读屏焦点还给另一个会话。两项新增 Jest 用例在修复前分别复现误打开新会话和误打开新会话菜单，修复后通过。
- iPhone 17 的 iOS 26.5 和 27.2 各验证 7 项，覆盖 320 条会话滚动、进入聊天和二楼后原位返回、置顶、标记未读、提及跳转、回收行及按压期间替换行。22 对同状态截图有 20 对逐像素一致，两对二楼截图各差一个像素。iOS 27.2 整组运行两次未识别回收用例的首次左滑，最终源码单独复跑通过，真机仍需复验该组合。 [iOS 验收](/private/tmp/miaoxun-p7-thread-list-ios.dMMcWrQp/evidence-summary.txt)
- Android Pixel 7 API 36 通过 5 项，覆盖左滑和置顶、未读提及、二楼入口、121 条会话滚动与追加后的保位，以及长按期间替换会话行。可见行顺序正确，稳态行边界最大差异为 2 个物理像素。模拟器无 TalkBack，FlashList 预渲染的屏外节点也留待真机确认。 [Android 验收](/private/tmp/miaoxun-p7-thread-list-android.OlPh9r6Y/evidence-summary.txt)
- `./scripts/check-repository.sh` 全部通过，RN Jest 165 套、2,182 项，比提交 `b1d223c` 前多 2 项，两次整仓检查均包含原有 P5 小站列表草稿测试。定向 Jest 5 套、85 项通过。 [整仓检查](/private/tmp/miaoxun-p7-thread-list-check.7SdfBBDK/check-repository-complete.log) · [定向检查](/private/tmp/miaoxun-p7-thread-list-check.7SdfBBDK/focused-compiled-mock.log)
- P6 原生对话框已按用户确认本地提交 `b1d223c`。本组模拟器使用真实列表和本地夹具，真机读屏、手势、真实账号同步与持续帧率留到统一 TestFlight 验收。本组按用户确认完成本地提交，下一组为 P7 的 `MiaoTaskFeed` 列表。 [提交前整仓检查](/private/tmp/miaoxun-p7-thread-list-commit.m9PITvfo/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P6 原生对话框

- 45 处直接调用统一到 `shared/dialog.ts`，包括 13 处通知、20 处确认和 12 处操作菜单。共享接口返回 Promise，内部仍用系统 `Alert`。逐项核对了按钮文案、顺序、破坏性样式、默认按钮和原有回调，Android 的多选项仍沿用系统三个按钮槽位。
- iPhone 17 的 iOS 26.5 和 27.2 各验证 4 项，覆盖删除时取消或确认、可见范围选择、相册照片超限通知及中文语言配置下的默认按钮。16 对稳态应用区截图逐像素一致。两版系统默认按钮都显示 `OK`，中文翻译仍待真机核对。 [iOS 验收](/private/tmp/miaoxun-p6-dialog-ios.g4pGQBBT/evidence-summary.txt) · [截图对照](/private/tmp/miaoxun-p6-dialog-ios.g4pGQBBT/screenshot-comparison.txt)
- Android Pixel 7 API 36 验证 4 项，覆盖通话占用提示、放弃日记、可见范围选择和可取消的图片操作。系统 Back、点外部和取消均按对话框原设置处理。按钮与弹窗边界一致，日记截图的应用区差异仅来自下层输入光标。 [Android 验收](/private/tmp/miaoxun-p6-dialog-android.FLSlxIb2/evidence-summary.txt)
- `./scripts/check-repository.sh` 通过，RN Jest 165 套、2,180 项，比气泡工具栏提交 `c87c59e` 的检查多 7 项，两轮都包含原有 P5 小站列表草稿测试。共享接口的单测覆盖默认按钮、确认与取消、关闭、异步回调和回调仅执行一次。 [整仓检查](/private/tmp/miaoxun-p6-dialog-check.XysgImkU/verified.log)
- 模拟器验收使用真实组件和本地夹具。真机读屏、相册权限及真实账号和通话留到统一 TestFlight 验收。按用户确认完成本地提交。源码仍保留三处无正式入口的旧 Modal（妙点弹窗、成果面板和其中的穿搭预览）。下一组是 P7，先核对 FlashList v2 与讯页会话列表的滚动和手势，聊天时间线继续用 FlatList。 [提交前整仓检查](/private/tmp/miaoxun-p6-dialog-commit.bALKPoXG/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P6 聊天气泡工具栏

- 「妙讯工具 → 更多」接入共享 `Popover`。根宿主管理层级、Android Back、Escape 和通话覆盖，工具栏和遮罩仍画在消息区，沿用气泡测量、箭头、边缘范围、字级适配和键盘时序。输入框、页头和缩小后的通话浮条仍可操作。
- 工具栏打开时消息列表退出无障碍树。当前聊天失焦、消息失效或移出可视区时关闭，延迟测量只对原会话及历史视图生效。来电覆盖工具栏，收起后仍显示同一消息的操作。保留方向菜单关闭后通过「更多」继续打开工具栏的异步链路。
- iOS 26.5 和 27.2 各通过 6 项 XCUITest，覆盖发送方和接收方气泡、展开更多、背景关闭、键盘与回复草稿、撤回或来源移除、通话和减弱动态效果。30 对应用区截图差异仅限于样例时间戳和系统键盘光标。16 次工具栏进出录屏均未采到过渡帧。两版均验证工具栏可用时原消息气泡从无障碍树隐藏。 [iOS 验收](/private/tmp/miaoxun-p6-bubble-ios.fu0gDt4T/evidence-summary.txt)
- Android Pixel 7 API 36 通过 6 项场景，含位置和过滤后的无障碍树、系统键盘与输入草稿、Back 和 Escape、复制与转发返回、消息撤回、通话覆盖后恢复及历史列表滚动。关闭工具栏后保留原滚动位置。新旧两处气泡的工具栏边界一致，稳态截图差异仅在样例聊天时间。 [Android 验收](/private/tmp/miaoxun-p6-bubble-android.JvvRE7xa/evidence-summary.txt)
- 整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,173 项，比上一组多 1 项。App 用例核对通话覆盖时无法操作工具栏，恢复后 Escape 只关工具栏。聊天回归核对滚动重测及气泡移出可视区后关闭。 [整仓检查](/private/tmp/miaoxun-p6-bubble-check.OS87OoE7/check-repository-final.log) · [定位回归](/private/tmp/miaoxun-p6-bubble-check.OS87OoE7/anchor-final.log)
- 模拟器使用真实聊天和原生键盘、本地消息样例和通话夹具。真机读屏、交互键盘手感、真实账号消息和通话留到统一 TestFlight 验收。用户确认本组本地提交。下一组统一 P6 的原生提示和确认接口。 [提交前整仓检查](/private/tmp/miaoxun-p6-bubble-commit.4Mof2Dye/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P6 讯页新建菜单

- 讯页「＋」改用根部共享 `Sheet`，保留测量坐标、23 pt 提示补偿、菜单样式和通话浮条。发起聊天、创建群聊、入群申请从讯页打开，返回仍到原讯页。关闭菜单后请求恢复「＋」焦点。
- 点扫码时等待面板退场，iOS 在原生 `Scan` 控制器出现后启动相机，Android 从讯页启动扫码 Activity。账号切换、退场期间进入通话或切到后台时取消尚未启动的扫码。通话中保持已有的相机资源限制。
- Android Pixel 7 API 36 共 7 项通过，最终源码定向复验位置、扫码和通话 3 项通过。原生扫码 Activity 打开，取消后返回讯页。遮掉系统栏后，正常锚点、提示补偿、默认锚点和返回的 6 对截图都逐像素一致。淡入淡出沿用 200 ms，减弱动态效果仍直切。 [Android 验收](/private/tmp/miaoxun-p6-new-menu-android.rCHMoTQv/evidence-summary.txt)
- iOS 26.5 和 27.2 各通过 7 项 XCUITest。初次截图在 iOS 27.2 抓到创建群聊页转场中的一帧，等两版页面稳定后复验，24 对应用区截图均逐像素一致。普通淡入淡出沿用测得的 500 ms 配置及 UIKit 曲线拟合，按稳态画面插值测得 10%–90% 入场 184–188 ms、退场 181–186 ms，旧版为 182–186 ms 和 181–187 ms。减弱动态效果仍直切。 [iOS 验收](/private/tmp/miaoxun-p6-message-menu-ios.rNoVcALT/evidence-summary.txt) · [稳态复验](/private/tmp/miaoxun-p6-message-menu-ios.rNoVcALT/static-settled-destinations.txt) · [逐帧](/private/tmp/miaoxun-p6-message-menu-ios.rNoVcALT/alpha-crossings-final.txt)
- 整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,172 项，比上一组多 3 项。App 用例验证安卓扫码退场、过期扫码回调、来电与无障碍焦点恢复。 [整仓检查](/private/tmp/miaoxun-p6-message-actions-check.ViOwCcMc/check-repository.log)
- 模拟器使用真实菜单、原生扫码链路和本地夹具。iOS 相机不可用时显示原生错误，镜头识码、真实账号、读屏焦点与通话全链路留到统一 TestFlight 验收。用户确认本组本地提交。下一组为 P6 的聊天消息气泡工具栏。 [提交前整仓检查](/private/tmp/miaoxun-p6-message-actions-commit.OyQXvzlA/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P6 我的二维码

- 「我 → 更多 → 我的二维码」改用根部共享 `Sheet`，保留原二维码版式、遮罩、两分钟有效期、刷新和下箭头退出。安卓系统 Back 和 Escape 由面板宿主接管。账号变化清除旧码，过期的菜单与关闭回调不能影响新账号的面板。扫码和群二维码沿用原有流程。
- 展开的通话盖住二维码，收起继续使用同一二维码和倒计时。浮条挂在二维码面板内，按下可以恢复通话，关闭二维码后回到来源页的浮条。面板打开后请求聚焦标题，关闭后请求聚焦「更多」。Android Pixel 7 API 36 共 7 项通过，截图可解码刷新前后的二维码，过滤后的无障碍树隐藏被覆盖内容。遮掉计时数字后，打开、重开和回源的应用区与旧版逐像素一致。 [Android 验收](/private/tmp/miaoxun-p6-my-qr-android.0S42HdmC/evidence-summary.txt) · [像素对照](/private/tmp/miaoxun-p6-my-qr-android.0S42HdmC/pixel-compare-final.txt)
- iOS 26.5 和 27.2 各通过 6 项 XCUITest，18 对稳态应用区截图逐像素一致。整窗滑动沿用原配置的 500 ms，用实测 UIKit 曲线拟合。正常模式退场的 10%–90% 采样为 178–183 ms，旧版 182–185 ms。两版正常和减弱动态效果仍滑动，候选在旧 UIKit 尾段的可见采样较短。Android 沿用 400 ms 与原加减速曲线。 [iOS 验收](/private/tmp/miaoxun-p6-personal-qr-ios.SrrLNBbf/evidence-summary.txt) · [iOS 截图对照](/private/tmp/miaoxun-p6-personal-qr-ios.SrrLNBbf/static-app-area-final.txt) · [iOS 逐帧](/private/tmp/miaoxun-p6-personal-qr-ios.SrrLNBbf/motion-full-exact.txt) · [Android 逐帧](/private/tmp/miaoxun-p6-my-qr-android.0S42HdmC/motion-summary-final.txt)
- 整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,169 项，比上一组多 2 项。新增 App 回归覆盖账号切换、旧回调、二维码刷新、通话和返回。相关导航、扫码和小站生命周期 3 套共 61 项通过。模拟器使用合成 AI ID 与本地通话状态，真实账号扫码、真机读屏及全链路通话留到统一 TestFlight 验收。用户确认接受 iOS 转场尾段差异，授权本组本地提交。下一组为讯页右上角「＋」菜单。 [提交前整仓检查](/private/tmp/miaoxun-p6-personal-qr-commit.11k5LwOE/check-repository.log) [整仓检查](/private/tmp/miaoxun-p6-personal-qr-check.AylcUNzJ/check-repository-final.log) · [相关回归](/private/tmp/miaoxun-personal-qr-navigation-focused.log)

#### 2026-12-08 移动端基础架构迁移 P6 相册助手与工作区图片预览

- 相册助手检索图和 Agent 工作区素材图共用 `StationPhotoPreview` 原生路由，路由只带来源页面和素材 ID。保留相册翻页、工作区单图、鉴权加载、图片操作和素材失效后的回源。通话面板接管返回，收起后保留当前图片。关闭预览返回原聊天草稿或原工作区，并在来源页转场结束时请求恢复原控件焦点。
- iOS 26.5 和 27.2 各通过 6 项 XCUITest，覆盖两个来源、翻页、下拉关闭、图片操作与保存回执、失效素材和通话恢复。28 对稳态截图中 26 对的应用区逐像素一致，其余两对显示了收起后的通话浮条。预览内容的退场采样为 183–188 ms，旧版为 182–187 ms，减弱动态效果时直接切换。候选黑底出现后，系统时钟稳定为白色约需 315–332 ms，旧版首个黑底画面即为白色。设置 `statusBarAnimation: 'none'` 和复用旧状态栏宿主的临时实验均未消除差异。 [iOS 验收](/private/tmp/miaoxun-p6-station-photo-ios.gZv1jaPF/evidence-summary.txt) · [状态栏逐帧对照](/private/tmp/miaoxun-p6-station-photo-ios.gZv1jaPF/status-motion-exact.txt)
- Android Pixel 7 API 36 通过两个来源、翻页、Back、Escape、失效素材、原有保存提示和通话恢复。两个入口返回后的应用区、状态栏和导航栏均与进入前逐像素一致。相册预览关闭图标的边缘渲染相差约半个像素，按钮范围一致。沿用系统 200 ms 淡入淡出资源，减弱动态效果时直接切换。 [Android 通话与返回](/private/tmp/miaoxun-p6-result-photo-android.H2X6i287/candidate-explicit-status.log) · [系统栏截图对照](/private/tmp/miaoxun-p6-result-photo-android.H2X6i287/candidate-explicit-system-bars.txt) · [动效](/private/tmp/miaoxun-p6-result-photo-android.H2X6i287/motion-summary.txt)
- 整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,167 项，比上一组多 2 项。App 用例验证了两个正式入口、原草稿与工作区保留、Android Escape、鉴权失效关闭，以及来源页转场完成后才请求恢复焦点。 [整仓检查](/private/tmp/miaoxun-p6-station-photo-check.z4U4CJTf/check-repository-final.log)
- 模拟器使用真实组件和原生导航，素材与通话走回环或本地夹具。真机读屏、PhotoKit 实际保存、真实账号和通话留到统一 TestFlight 验收。用户确认接受 iOS 系统状态栏过渡与 Android 图标渲染差异，授权本组本地提交。下一组核对「我的二维码」共用面板迁移。 [提交前整仓检查](/private/tmp/miaoxun-p6-station-photo-commit.GY35Qlyy/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P6 聊天独立系统相册

- 聊天输入栏的系统相册进入 `ChatPhotoAlbum` 原生路由，路由只带来源和会话标识。保留相册分组、多选、预览、编辑、原图授权及取消后释放临时照片。附件确认页内的「继续选择」仍由原页承载。
- 通话展开时接管返回，收起后恢复当前相册或所选图片。接受选图后沿用直发。上传失败在相册关闭、原聊天恢复后进入附件确认页，显式重试复用上传键。原聊天保留文字草稿。
- iOS 26.5 和 27.2 各通过 9 个场景（完整运行通过 8 项，修正 XCTest 对系统忙态文案的断言后，各定向通过取消慢导出）。最终源码各再通过 2 项，覆盖直发 503→同键 201、预览横滑、编辑与逐层返回。36 对应用区截图中 34 对逐像素一致，其余是收起通话后新增可见的浮条。默认退场采样 183–185ms，旧版 182–187ms，普通进场和减动接近单帧。深色预览和编辑页显示白色状态栏，网格恢复深色。 [iOS 验收](/private/tmp/miaoxun-p6-chat-photo-album-ios.WSELdvr0/evidence-summary.txt)
- Android Pixel 7 API 36 使用真实 MediaStore，通过分组跨选、编辑、原图发送、失败重试、取消慢导出及通话。独立相册在大图和网格切换时更新底栏，修复系统 Back 后残留的黑底或白字，系统与页头返回的最终网格都和进入大图前逐像素一致。新旧对照的 13 对应用区有 12 对一致，差异是旧窗口残留的黑底。Android 进退场沿用系统淡入淡出，减动均直切。 [Android 验收](/private/tmp/miaoxun-p6-chat-album-android.uFUGQSxI/evidence-summary.txt) · [底栏复验](/private/tmp/miaoxun-p6-chat-album-android.uFUGQSxI/candidate-fixed-footer-verify.log)
- App 导航测试 44 项和相册相关 Jest 190 项通过。新增回归覆盖来电时保留同一预览、选图直发失败后使用同一键重试，以及释放导出文件后返回原草稿。最终整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,165 项，比附件确认组多 1 项。 [App 导航](/private/tmp/miaoxun-p6-standalone-album-check.ihxzkwSn/app-navigation.log) · [相册 Jest](/private/tmp/miaoxun-p6-standalone-album-jest.rC9FZ9YE/focused-final.log) · [整仓检查](/private/tmp/miaoxun-p6-standalone-album-check.ihxzkwSn/check-repository-final.log)
- 模拟器使用真实相册、编辑器和原生导航，离线照片与通话配合回环上传。真机相册授权及导出、读屏、真实账号发送和实际通话留到统一 TestFlight 验收。本组按用户确认纳入本地提交。下一组核对 P6 剩余模态窗口和确认框。 [提交前整仓检查](/private/tmp/miaoxun-p6-standalone-album-commit.czemGCrY/check-repository.log)

#### 2026-12-08 移动端基础架构迁移 P6 聊天附件发送确认

- 文件、视频、位置和照片重试的确认页迁入 `ChatAttachmentReview` 原生路由，路由只记录来源和会话标识。附件、说明、引用、文件所有权和重试键仍由原会话持有。首次相册或相机直发失败可在通话面板下打开确认页，收起通话后继续重试。
- 继续选图保持内嵌相册、预览与编辑层的返回顺序。Android 键盘在确认页按返回时先收起，iOS 嵌入式相册的深色预览保留白色状态栏。发送和原生选取进行中拦截普通返回，最后一项移除、发送成功或源会话失效后关闭页。 [App 定向 Jest](/private/tmp/miaoxun-p6-attachment-review-check.z4IMlU06/app-navigation.log) · [附件定向 Jest](/private/tmp/miaoxun-p6-attachment-review-jest.2J99CmAc/focused-final.log)
- 从照片说明进入「继续选择」时先收起键盘。两版 iOS 和 Android 的软件键盘实测通过，增加或移除照片后说明仍在。Android 原生全屏视频收到来电时先暂停并退出 ExoPlayer 全屏，等待退场后释放播放器。接听、收起、结束通话后保留同一确认页，视频可重新打开并逐层返回。 [Android 键盘](/private/tmp/miaoxun-p6-attachment-review-android.hDpIlill/candidate-local-choose-ime.log) · [Android 全屏](/private/tmp/miaoxun-p6-attachment-review-android.hDpIlill/candidate-local-video.log)
- iOS 26.5 和 27.2 各通过 10 项 XCUITest，涵盖相机重拍、说明和引用、上传 503 同键重试、相册预览返回、位置重试、忙态及两次本地全屏来电。32 对确认页和相册截图中 25 对应用区域逐像素一致。差异为通话浮条、键盘抓帧与 2 个抗锯齿像素。默认进场接近单帧，退场采样 183–187ms，旧版 180–187ms，减动直切。 [iOS 26.5](/private/tmp/miaoxun-p6-chat-attachment-review-ios.MeHUUEcl/ios26-attachment-review-candidate-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-chat-attachment-review-ios.MeHUUEcl/ios27-attachment-review-candidate-final.xcresult) · [动效](/private/tmp/miaoxun-p6-chat-attachment-review-ios.MeHUUEcl/motion-baseline-candidate.txt)
- 两版 iOS 在最终源码上各通过 3 项定向复验和 1 项独立相册退场测试。独立相册选图后先关窗，直发收到 503 时正常打开确认页，显式重试复用同一键并收到 201，聊天草稿保留。 [iOS 完整记录](/private/tmp/miaoxun-p6-chat-attachment-review-ios.MeHUUEcl/evidence-summary.txt)
- Android Pixel 7 API 36 通过 5 项主流程及最终源码的键盘和全屏两项复验，覆盖定位、相册、忙态、重试和通话。12 对截图去除系统栏后 11 对逐像素一致，其余为搜索光标。测试外壳的原生状态栏图标深浅有差异。沿用系统 200ms 淡入淡出，录屏中间帧数量有差异，减动直切。 [Android 完整记录](/private/tmp/miaoxun-p6-attachment-review-android.hDpIlill/evidence-summary.txt)
- 整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,164 项，比转发组多 2 项。相关定向 Jest 3 套、215 项通过，包含来电下的相机上传失败重试和 Android 全屏退场回调。 [定向 Jest](/private/tmp/miaoxun-p6-attachment-review-check.z4IMlU06/focused-final.log) · [整仓检查](/private/tmp/miaoxun-p6-attachment-review-check.z4IMlU06/check-repository-verified.log)
- 模拟器使用真实确认页、播放器与本地夹具。真机相机、系统相册授权与导出、读屏、真实账号发送和实际通话留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组核对聊天的独立系统相册窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-attachment-review-commit.u3nJ8x9R/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 聊天转发选择窗口

- 消息菜单和多选工具栏共用 `ChatForward` 原生路由。路由只记录来源页面与会话标识，原聊天提供当前消息可用性、候选会话和幂等键。保留按标题搜索、显式确认、逐条及合并转发。来源撤回时隐藏原文并阻止初次发送。
- 逐条转发按原顺序发送，部分成功后返回只保留未确认项。重试沿用原接收方和幂等键。发送中拦截普通返回，完成后恢复同一聊天及草稿。来电可覆盖选择页和结果页，收起后保留当前转发进度；全部确认时只关转发页。切换账号或清空来源历史导致窗口失效后，迟到回执不再写入客户端。
- iOS 26.5 和 27.2 各通过 9 项 XCUITest，覆盖搜索和键盘、发送中左缘拦截、取消、部分失败与同键重试、有序合并转发、通话收起后恢复，以及通话展开中全部成功后只关闭转发页。30 对截图中 27 对应用区域逐像素一致，其余为通话浮条及 iOS 27.2 键盘与底部边缘的抓帧差异。两版正常进场接近单帧，候选退场标题淡出采样约 150ms，旧版 145–152ms，减动均直接切换。 [iOS 验收](/private/tmp/miaoxun-p6-chat-forward-ios.QtCyeDon/evidence-summary.txt) · [动效](/private/tmp/miaoxun-p6-chat-forward-ios.QtCyeDon/motion-candidate-final.txt)
- Android Pixel 7 API 36 通过 7 项，覆盖搜索取消、忙态 Back/Escape、逐条部分成功和剩余选择、合并同键重试、来源和目标失效、通话层接管返回及发送完成。遮掉系统栏的 16 对截图逐像素一致。继续使用 Android 200ms 淡入淡出资源，录屏中间帧数量有差异，减动直接切换。软键盘显示时系统 Back 先收键盘，旧版会连同转发页关闭。外接键盘 Escape 在两版均关闭键盘和空闲转发页。 [Android 验收](/private/tmp/miaoxun-p6-forward-android.MSGsTHMv/evidence-summary.txt) · [动效](/private/tmp/miaoxun-p6-forward-android.MSGsTHMv/motion-summary.txt)
- 相关定向 Jest 3 套、170 项通过。最终 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,162 项，比图片组多 2 项。新增覆盖 Android 忙态 Back/Escape、通话面板上成功返回，以及历史失效后忽略迟到回执。 [定向 Jest](/private/tmp/miaoxun-p6-chat-forward-check.Aq510OAA/focused.log) · [整仓检查](/private/tmp/miaoxun-p6-chat-forward-check.Aq510OAA/check-repository-final.log)
- 模拟器使用真实转发页、消息 API 和原生导航，回环夹具记录有序请求和重复使用的幂等键。真机读屏、外接键盘、真实账号转发与实际通话按用户安排留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组核对聊天附件发送确认窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-chat-forward-commit.B20mL8Gw/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 聊天图片预览

- 普通聊天的会话相册、单条消息与合并转发内的图片共用 `ChatImagePreview` 原生路由，路由只记录来源和打开的附件标识。保留会话相册鉴权、跨消息分页、失败重试、图片撤回后的不可查看提示和按当前图片显示的保存回执。返回恢复原草稿或原合并记录滚动锚点。退出账号和来源失效时释放对应预览。
- 通话面板可覆盖已打开的图片，收起后保留当前页和原位置。通话层退场期间的重复返回由通话层接管。保留横向分页、捏合、双击、下拉和读屏动作。相册助手与 Agent 工作区的独立查看页沿用其现有宿主。
- iOS 26.5 和 27.2 的最终全屏路由各通过 9 项 XCUITest，覆盖来电收起、原位置返回、两类重试、跨页时插入历史、捏合锁页、长下滑和减动。首轮透明窗口在黑底上丢失白色状态栏，改回全屏呈现后恢复。遮掉系统栏及底部系统指示区域，两版各 13/14 对截图内容逐像素一致，剩余差异是新增可见的最小化通话浮条。默认入场采样 102–120ms、退场 178–185ms，旧版为 97–112ms、183–188ms。减动均为直切。另在临时 iOS 26.5 模拟器以鉴权 JPEG 验证 PhotoKit 新增一张并显示成功回执。 [iOS 26.5](/private/tmp/miaoxun-p6-chat-image-ios.K1dktUYU/ios26-conversation-candidate-p6-full-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-chat-image-ios.K1dktUYU/ios27-conversation-candidate-p6-full-final.xcresult) · [逐帧](/private/tmp/miaoxun-p6-chat-image-ios.K1dktUYU/motion-full-final.txt) · [保存](/private/tmp/miaoxun-p6-chat-image-ios.K1dktUYU/ios26-conversation-candidate-save.xcresult)
- Pixel 7 API 36 通过 7 项，覆盖两种入口、原生 MediaStore 保存、两类 503 重试、捏合与历史插页、来源失效和两处来电。旧版 Escape 关闭图片后下一次 Back 会卡在合并记录，候选可逐层返回。18 对截图中 15 对逐像素一致，其余是加载转圈与放大后拖动停点。Android 继续使用 200ms 淡入淡出资源，候选录屏采到较少中间帧。开启减动后两版直接切换。 [Android 验证](/private/tmp/miaoxun-p6-chat-image-android.pgvuC2qv/evidence-summary.txt) · [动效](/private/tmp/miaoxun-p6-chat-image-android.pgvuC2qv/motion-summary.txt)
- App 导航 Jest 40 项和图片功能定向 Jest 3 套、38 项通过。最终 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,160 项，比视频组多 2 项，覆盖 Android 合并转发图片的通话与返回，以及会话图片实时撤回。 [图片 Jest](/private/tmp/miaoxun-p6-chat-image-jest-scope/focused-final.log) · [最终整仓检查](/private/tmp/miaoxun-p6-chat-image-check.YuRK605x/check-repository-fullscreen-ios.log)
- 模拟器使用真实预览和保存组件、回环鉴权附件及离线通话。真机手势手感、读屏、真实账号附件及实际通话按用户安排留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组核对聊天转发选择窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-chat-image-commit.7mX9vC2w/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 聊天视频预览

- 普通聊天与合并转发中的视频卡片使用原生 `ChatVideoPreview`，与文本文件共用预览来源校验。按需鉴权下载，默认暂停，失败后可重试。播放器全屏退出先回内嵌画面，再回原聊天草稿或原记录滚动位置。
- 接收通话占用音频或 App 切后台时退出播放并清理临时下载。通话中仍提示先结束通话。Android 来电时先退出 ExoPlayer 全屏，再关闭预览，通话面板在来源页面可操作。
- iOS 首轮复测复现全屏来电后收起通话时的黑屏，导航已回到合并记录。iOS 视频页现在让原生导航在 AVKit 退场时保留来源控制器，预览页沿用原有背景。iOS 26.5 和 27.2 的最终候选各通过 9 项 XCUITest，覆盖默认暂停、鉴权失败和重试、左缘返回、全屏切后台，以及两次全屏来电、接听并收起后恢复同一合并记录。关闭后已观察到临时视频清理。 [iOS 26.5](/private/tmp/miaoxun-p6-chat-video-ios.q1juyu/ios26-chat-video-candidate-transparent-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-chat-video-ios.q1juyu/ios27-chat-video-candidate-transparent-verified.xcresult) · [黑屏日志](/private/tmp/miaoxun-p6-chat-video-ios.q1juyu/native-final-26-first-call-detail.log) · [临时文件](/private/tmp/miaoxun-p6-chat-video-ios.q1juyu/native-temporary-files-transparent-final.log)
- Pixel 7 API 36 通过鉴权下载、503 重试、默认暂停、旧结果隔离、合并转发滚动位置、全屏来电、全屏切后台和来源移除。移除来源后临时 MP4 已清理。原版全屏来电须先退出播放器，候选直接显示来电。播放器、进度条和播放按钮位置一致，少数截图原生控制项随播放器状态变化。 [Android 验证](/private/tmp/miaoxun-p6-chat-video-android.z7sGcu/evidence-summary.txt) · [来源移除](/private/tmp/miaoxun-p6-chat-video-android.z7sGcu/candidate-final-revoke/qa.log)
- iOS 与旧窗口对照的 36 对截图中 32 对逐像素一致，其余涉及 AVKit 控件和视频画面的抓帧时点。默认退场标题同段约 183–187ms，旧版约 183–192ms，修正后的淡出直接露出来源页。Android 沿用 200ms 淡入淡出资源。开启减动后两端接近直接切换。 [iOS 截图](/private/tmp/miaoxun-p6-chat-video-ios.q1juyu/static-transparent-final.txt) · [iOS 逐帧](/private/tmp/miaoxun-p6-chat-video-ios.q1juyu/motion-transparent-final.txt) · [Android 减动](/private/tmp/miaoxun-p6-chat-video-android.z7sGcu/reduced-motion-summary.txt)
- 视频附件和 App 导航定向 Jest 3 套、69 项通过。最终 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,158 项，比上一组多 3 项。新增验证后台关闭、通话资源占用和 Android 全屏退回回调。 [定向 Jest](/private/tmp/miaoxun-p6-chat-video-jest.aPci3R/final-targets.log) · [整仓检查](/private/tmp/miaoxun-p6-chat-video-final-check.kMNuGVgM/check-repository.log)
- 模拟器使用真实播放器和附件组件、回环鉴权及离线通话。真实账号附件、实际通话和真机读屏按用户安排留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组为聊天图片预览。 [提交前整仓检查](/private/tmp/miaoxun-p6-chat-video-commit.4PSMeSYJ/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 聊天文本文件预览

- 聊天消息卡片、消息菜单与合并转发详情共用 `ChatFilePreview` 原生页面。打开后才用当前会话鉴权读取；沿用文本类型、大小限制、原文选择和失败重试。路由只带来源和附件标识。
- 关闭回到原聊天草稿或合并转发详情的原滚动位置。换号、来源消息撤回或附件失效时停止展示并忽略在途响应。合并转发卡片撤回时同时关闭文件和聊天记录详情。
- 根通话面板可覆盖文件。收起通话后恢复原文件，退场期间的连续 Back/Escape 由通话层接管。
- iOS 26.5 和 27.2 各通过 7 项 XCUITest，覆盖普通和合并转发文件、UTF-8、失败重试、无权限、慢响应、左缘返回、滚动锚点及来电。初轮 42 对截图中 36 对逐像素一致，其余涉及滚动停点、加载转圈和新增可见浮条。加入路由清理后，两版各复验 2 项默认和减动。正常退场正文连续淡出，录屏未见空白帧。 [iOS 26.5](/private/tmp/miaoxun-p6-file-preview-ios.rZzAL6/ios26-file-preview-candidate-verified.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-file-preview-ios.rZzAL6/ios27-file-preview-candidate-verified.xcresult) · [退场逐帧](/private/tmp/miaoxun-p6-file-preview-ios.rZzAL6/motion-body-summary.txt)
- Android Pixel 7 API 36 验证 503 重试、关闭后旧响应隔离、Back/Escape、合并转发滚动位置和两个来源的通话。旧窗口需先关闭文件才能看到来电，候选在当前文件显示来电。APK 保留 Android 200ms 淡入淡出，系统减动直切。标题、正文和重试控件位置一致，返回控件边缘有 1 个物理像素差异。 [主流程](/private/tmp/miaoxun-p6-file-preview-android.mqBaAo/candidate-final/qa.log) · [嵌套来电](/private/tmp/miaoxun-p6-file-preview-android.mqBaAo/candidate-final-call/qa.log) · [动画资源](/private/tmp/miaoxun-p6-file-preview-android.mqBaAo/fade-resources.txt)
- 文件预览和 App 导航定向 Jest 2 套、64 项通过。整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,155 项，比上一组多 2 项。 [定向 Jest](/private/tmp/miaoxun-p6-chat-file-preview-jest.PYnIBM/final-0.log) · [整仓检查](/private/tmp/miaoxun-p6-file-preview-check.W2bEaj/check-repository.log)
- 模拟器使用真实预览组件、回环附件和离线通话。真机读屏、系统文本选择手感、真实账号附件及实际通话留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组核对聊天视频预览窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-file-preview-commit.qvONqm/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 会话设置窗口

- 单聊、群聊的「聊天设置」改为 `ThreadSettings` 原生页面。同一聊天继续持有草稿、历史定位、群回执偏好和成员状态。点击搜索结果回到原聊天定位，查看公开主页后也回原聊天。已退出或移除的群聊仍可按原权限搜索既有记录。
- 返回依次退出日期或发送者筛选、历史搜索、群资料内页和设置。清空历史确认中拦截返回及重复提交，失败留在确认页重试。通话覆盖设置，收起后恢复当前子页。页面所属账号或会话变化时丢弃旧设置窗口。
- iOS 26.5 和 27.2 各通过 8 项 XCUITest。覆盖群资料和公告、群回执开关、两类筛选、原消息跳转、主页与草稿、清空失败重试、左缘、减动及来电。42 对截图中 36 对逐像素一致，其余差异为夹具成员行、通话浮条及淡出采样。默认入场近单帧，退场标题同段约 180–187ms，旧版约 183–188ms。 [iOS 26.5](/private/tmp/miaoxun-p6-thread-settings-ios.Hf5QuW/ios26-thread-settings-candidate-verified.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-thread-settings-ios.Hf5QuW/ios27-thread-settings-candidate-verified.xcresult) · [对照报告](/private/tmp/miaoxun-p6-thread-settings-ios.Hf5QuW/verification-summary.txt)
- Pixel 7 API 36 通过单聊搜索重试及定位、群成员筛选和公告逐级返回、清空确认忙态、来电及连续 Back/Escape。旧窗口两次复现清空请求中快速按键退出设置，候选保持确认页并可重试。33 对截图中 27 对逐像素一致。两张搜索截图中的系统手势导航条由旧 Dialog 的黑底变为 Activity 的浅底，两版键盘均收起，其余差异为底部像素取整和加载指示。APK 淡入淡出仍使用 Android 200ms 资源。开启减动后候选两轮均未采到中间帧，旧版采到一轮完整直切。 [Android 验证](/private/tmp/miaoxun-p6-thread-settings-android.wn4Tut/evidence-summary.txt) · [旧版忙态](/private/tmp/miaoxun-p6-thread-settings-android.wn4Tut/baseline-pending-repeat/qa.log) · [动效](/private/tmp/miaoxun-p6-thread-settings-android.wn4Tut/motion-summary.log)
- 会话设置与相关聊天定向 Jest 5 套、252 项通过。新增 App 回归验证打开公开主页再返回时保留原草稿，以及群回执偏好能保存、通话退场只返回一层。整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,153 项，比上一组多 2 项。 [定向 Jest](/private/tmp/miaoxun-p6-thread-settings-jest.LvRe9W/settings-final.log) · [整仓检查](/private/tmp/miaoxun-p6-thread-settings-check.Cre7hf/check-repository.log)
- 模拟器使用真实页面组件、合成群与聊天记录、回环 API 及离线通话。真实账号、群成员变更、真机读屏与实际通话留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组为聊天文本文件预览。 [提交前整仓检查](/private/tmp/miaoxun-p6-thread-settings-commit.Vye4Dx/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 群公告窗口

- 「讯」会话列表的公告提示与群聊公告横幅共用原生 `GroupAnnouncement` 页面。列表入口只打开公告，保留普通消息未读。群聊返回原聊天及草稿。群聊资料里的公告继续使用相同内容组件，发布仍在原管理流程。
- 继续按群权限和版本读取、确认已读和刷新投影。请求失败可重试，版本冲突先重读并显示新公告，成员再次点确认才会发出新版确认。换号、重登或失去成员权限清掉原详情，迟到结果不改变新页面。
- 通话可覆盖公告，收起后保留当前公告。顶栏、iOS 左缘、Android Back/Escape 统一走关闭入口，通话退场期间的连续返回由通话层接管。
- iOS 26.5 和 27.2 各通过 9 项 XCUITest。覆盖两个入口、失败重试、无权限、慢响应、版本变更后再次确认、管理员确认人数、左缘返回、减动和来电。群聊打开公告时收起键盘，返回保留编辑中的草稿。40 对截图中 38 对逐像素一致，其余两对是候选新增的可见通话浮条。默认入场近单帧，退场标题同段约 182–188ms，旧版约 183–187ms。开启减动后进出近单帧。 [iOS 26.5](/private/tmp/miaoxun-p6-announcement-ios.9PRGfV/ios26-announcement-candidate-verified.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-announcement-ios.9PRGfV/ios27-announcement-candidate-verified.xcresult) · [截图](/private/tmp/miaoxun-p6-announcement-ios.9PRGfV/static-compared.txt) · [逐帧](/private/tmp/miaoxun-p6-announcement-ios.9PRGfV/motion-summary.txt)
- Pixel 7 API 36 实测返回及重开、加载和确认失败、连点仅确认一次、版本冲突、关闭时迟到回执、通话与快速 Back/Escape。15 对相同状态的截图在状态栏下逐像素一致。APK 淡入淡出继续使用 200ms 和加速曲线，开启减动后两版均无中间帧。旧版 Escape 退出后复现卡片无法重开，候选通过同一操作。 [Android 验证](/private/tmp/miaoxun-p6-announcement-android.4XbG6Kdd/evidence-summary.txt) · [动效](/private/tmp/miaoxun-p6-announcement-android.4XbG6Kdd/motion-summary.log)
- 公告与相关会话、群管理定向 Jest 共 158 项通过。整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,151 项，比上一组多 3 项，覆盖列表普通未读独立、聊天通话及返回、成员移除后丢弃迟到回执。 [定向 Jest](/tmp/miaoxun-p6-announcement-jest.QwAYXj/announcement-related-final.log) · [整仓检查](/private/tmp/miaoxun-p6-announcement-check.Z6pG2C/check-repository-final.log)
- 模拟器使用离线通话、回环鉴权及合成公告。真实群成员同步、真机读屏和实际通话留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组核对会话设置窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-announcement-commit.15szrR/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 合并转发详情

- 聊天记录卡片打开原生 `MergedForward` 页面。路由只传会话、卡片、条数和用户标识。详情在打开后用当前会话鉴权读取，保留不可用提示和失败重试。卡片撤回、删除、换号或同账号重登时关闭旧详情并丢弃迟到结果。
- 顶栏返回、iOS 左缘和 Android Back/Escape 回到原聊天或引用定位的原历史窗口。保留草稿。图片、视频和文件关闭后回到合并转发详情的原滚动位置。
- 详情只承载一份前台通话浮条，根通话面板在退场结束前继续接管返回。Android 内层旧文件 Dialog 仍会遮住来电，关闭文件后通话面板出现在同一个详情页。 [Android 文件预览](/private/tmp/miaoxun-p6-merged-forward-android.8pqvV8/candidate-nested-call/qa.log)
- iOS 26.5 和 27.2 的最终候选各通过 7 项 XCUITest，覆盖长记录滚动、附件关闭后保留同一锚点、AVKit 全屏往返、短拖和斜拖停留、长边缘滑动返回，以及文件预览上接听并逐层退出。常规模式沿用旧窗口实测的直接进场和 UIKit 淡出，开启减动后进出均直接切换。50 对内容截图中 31 对逐像素相同，其余包含夹具新增长记录出现在屏幕底部、通话浮条、进度指示和播放器时间。 [iOS 26.5](/private/tmp/miaoxun-p6-merged-forward-ios.786LQo/ios26-merged-forward-candidate-verified.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-merged-forward-ios.786LQo/ios27-merged-forward-candidate-verified.xcresult) · [逐帧记录](/private/tmp/miaoxun-p6-merged-forward-ios.786LQo/motion-summary.txt) · [截图](/private/tmp/miaoxun-p6-merged-forward-ios.786LQo/static-verified.txt)
- Pixel 7 API 36 通过鉴权读取、404、503 重试、ExoPlayer 全屏逐层返回、滚动位置、Escape 退出后重开和通话优先级。新旧 APK 中的淡入淡出均使用同一份 200ms 时长和加速曲线，开启减动后均直接切换。截图中记录文字和附件坐标一致，差异集中在文件图标和播放器控制。 [Android 验证](/private/tmp/miaoxun-p6-merged-forward-android.8pqvV8/evidence-summary.txt) · [APK 动画资源](/private/tmp/miaoxun-p6-merged-forward-android.8pqvV8/fade-resources.txt)
- 合并转发和通话导航定向 Jest 共 34 项通过，其他附件及通话回归 98 项通过。整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,148 项，比任务窗口提交多 4 项。 [定向 Jest](/private/tmp/miaoxun-p6-merged-forward-check.kIuC1j/jest-final-targets.log) · [附件及通话](/private/tmp/miaoxun-p6-merged-forward-check.kIuC1j/jest-nested-viewers.log) · [整仓检查](/private/tmp/miaoxun-p6-merged-forward-check.kIuC1j/check-repository-final.log)
- 模拟器使用真实组件、回环鉴权夹具和离线通话状态。真实账号、真机读屏、播放器和通话全链路留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组核对群公告窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-merged-forward-commit.jvBew7/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 iOS 任务窗口

- iOS 移除旧任务 `Modal`，与 Android 共用 `Task` 原生路由。需求编辑、Agent 工作区和妙任务详情在同一窗口内切换，妙页卡片键盘入口继续原位编辑。关页返回原首页或原聊天，保留聊天草稿。打开原 Agent 对话后，任务页从返回栈移除。换账号回到讯页。
- 图片、视频和鉴权建站文档继续由任务页面承载。普通返回优先关闭当前预览，Android 键盘打开时先收键盘。退场期间保留本账号刚退出的任务画面。
- 全屏通话面板由根宿主统一承载，最小化时只显示当前页的一份浮条。通话层退场完成前继续拦截返回，退出通话后恢复同一任务表单的原输入框。
- iOS 26.5、27.2 各通过 7 项原生 XCUITest。验证草稿重开、来电接听和回焦、妙任务详情、文档阅读与失败重试、图片与日记层级、系统减动。AVKit 暂停后进出全屏，退出视频回到原文档滚动位置，再关闭文档回到工作区。 [iOS 26.5](/private/tmp/miaoxun-p6-task-ios.6wUzImR4/ios26-task-window-candidate-checked.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-task-ios.6wUzImR4/ios27-task-window-candidate-checked.xcresult)
- iOS 沿用 UIKit 的默认纵向滑动。常规首次进场的同段标题位移约 129–137ms。减动开启、键盘自动出现时，旧版同段约 134–138ms，候选约 184–185ms。两版自动弹键盘时都会重新布局，录屏中标题位移的时序有变化。46 对主体截图中 36 对逐像素一致，其余涉及文档停点、播放器进度和输入光标。旧版通话收起或挂断后要重新点输入框，候选回到原输入框并保留草稿。 [逐帧对照](/private/tmp/miaoxun-p6-task-ios.6wUzImR4/task-motion-summary.txt) · [截图对照](/private/tmp/miaoxun-p6-task-ios.6wUzImR4/task-static-pairs.txt)
- Pixel 7 API 36 实测 ExoPlayer 全屏返回、鉴权文档及视频失败重试、图片和日记的阅读位置、妙任务详情、通话浮条和快速 Back/Escape。候选的返回顺序与旧版一致，源页草稿保留。21 对截图中 13 对状态栏下逐像素相同，其余涉及独立滑动后的停点和播放器帧。沿用原有 200ms 动画资源，录屏采到候选退场的更多中间帧。开启减动后两版均无中间位移帧。 [工作区](/private/tmp/miaoxun-p6-task-host-android.n8Z2hD20/candidate/qa.log) · [妙任务](/private/tmp/miaoxun-p6-task-host-android.n8Z2hD20/candidate-miao/qa.log) · [通话](/private/tmp/miaoxun-p6-task-host-android.n8Z2hD20/candidate-call/qa.log) · [截图](/private/tmp/miaoxun-p6-task-host-android.n8Z2hD20/visual-final.txt) · [默认动效](/private/tmp/miaoxun-p6-task-host-android.n8Z2hD20/motion-default.txt) · [减动](/private/tmp/miaoxun-p6-task-host-android.n8Z2hD20/motion-reduced.txt)
- 任务定向 Jest 23 项通过，覆盖从聊天与管家打开任务、任务内预览优先返回、原 Agent 对话和通话优先级。整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,144 项，比上一组多 4 项，包含原有小站列表草稿的测试。 [定向 Jest](/private/tmp/miaoxun-p6-task-stack-jest.xk0qz2/task-navigation-targeted.log) · [整仓检查](/private/tmp/miaoxun-p6-task-check.oGXpCX/check-repository.log)
- 模拟器使用真实任务组件、离线通话状态与回环鉴权夹具。真实账号、真机键盘与读屏、系统播放器和通话全链路留到统一 TestFlight 验收。本组按用户确认纳入本地提交，下一组为 P6 聊天内的「合并转发详情」。 [提交前整仓检查](/tmp/miaoxun-p6-task-commit.OP7YiE/check-repository.log)

#### 2026-12-07 移动端基础架构迁移 P6 发帖窗口

- 二楼发布与聊天、管家漫画的发布入口共用 `StationPostComposer` 原生栈。取消回到原二楼工具或同一聊天，保留原聊天草稿。普通动态默认公开，漫画草稿仍带原文字、已上传图片和仅自己可见的默认值。成功后仍更新底层「我 → 动态」，漫画来源保留原聊天在栈顶。
- 发布中拦截返回和重复提交。放弃确认只清理本次新上传素材，借用的漫画图片由原记录持有。沿用原发布记录和幂等核验，结果不确定时保留正文和图片，核实状态后才继续。换号回讯页，旧请求的结果不会关闭其他账号的页面。
- 发帖浮条、通话面板和短提示改用现有根宿主。通话展开时 Back/Escape 按通话层顺序处理，收起后恢复同一编辑器。旧 Android 发帖 Dialog 的专用通话 `Modal` 已移除。
- iOS 26.5、27.2 各通过 7 项 XCUITest，使用真实发帖组件和原生导航、在离线夹具传入两种入口参数。覆盖普通草稿确认、漫画借用附件、发布或本地记录写入失败后的核验、系统减动、通话来电和浮条。候选在键盘打开时来电会先收起键盘，挂断后回到原输入框继续编辑。30 对主体截图中 28 对逐像素一致，另外两对为光标和系统键盘提示。iOS 仍用原生滑动，减动时沿用旧版实际行为。 [iOS 26.5](/private/tmp/miaoxun-p6-post-ios.XJysfJwl/ios26-post-window-candidate-initial.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-post-ios.XJysfJwl/ios27-post-window-candidate-initial.xcresult) · [借用图片复验](/private/tmp/miaoxun-p6-post-ios.XJysfJwl/ios26-post-window-candidate-comic-image.xcresult) · [截图](/private/tmp/miaoxun-p6-post-ios.XJysfJwl/post-static-pairs.txt) · [逐帧](/private/tmp/miaoxun-p6-post-ios.XJysfJwl/post-motion-summary.txt)
- Android Pixel 7 API 36 验证真实编辑器两类初稿、输入、放弃、失败核验及显式重试、忙态返回和重复提交阻断、通话浮条及连续 Back/Escape。旧版通话 Dialog 的 Escape 会使浮条消失，候选恢复浮条且按键不穿透。候选 Back 先收键盘并保留草稿。借用的合成图片通过回环鉴权加载，提交沿用原素材 ID。21 对截图中 13 对状态栏下逐像素一致，其余差异为输入光标、发布中动画及通话头像样例。原生滑动配置仍为 Android 200ms，但录屏候选入场采样位移段较长，减动时两版都没有持续滑动，只采到短暂安全区偏移。 [候选功能](/private/tmp/miaoxun-p6-post-android.lW2BA4L6/candidate/qa.log) · [旧版 Escape](/private/tmp/miaoxun-p6-post-android.lW2BA4L6/baseline-escape/qa.log) · [鉴权图片](/private/tmp/miaoxun-p6-post-android.lW2BA4L6/candidate-image/qa.log) · [截图](/private/tmp/miaoxun-p6-post-android.lW2BA4L6/visual-final.txt) · [默认动效](/private/tmp/miaoxun-p6-post-android.lW2BA4L6/motion-default.txt) · [减动](/private/tmp/miaoxun-p6-post-android.lW2BA4L6/motion-reduced.txt)
- App 导航 Jest 25 项通过，新增 2 项及两条现有用例复验，覆盖两个正式入口、原路由和草稿、忙态、换号和根提示。发帖与通话相关 Jest 另 2 套、31 项通过。`./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,140 项，比上一组多 2 项，包含既有列表草稿测试。 [App 导航 Jest](/private/tmp/miaoxun-p6-post-navigation-jest.d3yG0v/navigation-jest.log) · [定向 Jest](/private/tmp/miaoxun-p6-post-navigation-jest.d3yG0v/post-related.log) · [整仓检查](/private/tmp/miaoxun-p6-post-check.rptlHO/check-repository.log)
- 用户确认接受 Android 返回和模拟器录屏中的动效差异并授权本地提交。真机正式入口、系统相册权限、真实账号发布、实际通话和读屏留到统一 TestFlight 验收。下一组核对剩余 iOS 任务窗口的实际入口和原生宿主。 [提交前整仓检查](/private/tmp/miaoxun-p6-post-check.rptlHO/check-repository-precommit.log)

#### 2026-12-07 移动端基础架构迁移 P6 今日穿搭窗口

- 底栏「我」的 3D 舞台长按「更多 → 今日穿搭」进入 `StationOutfit` 原生栈。沿用原穿搭表单、私密默认值、可空备注和会话保存接口。保存失败保留表单，成功返回动态。保存中仍可用顶栏或系统返回离开，同账号重开等待原请求完成，旧回执无法关闭新开的表单，换号后忽略旧反馈。
- 通话面板可覆盖穿搭表单，原输入、可见范围和通话浮条保留。当前表单保存成功但通话仍展开时，收起或结束通话后再退出表单。
- iOS 26.5、27.2 各通过 3 项 XCUITest，覆盖真实舞台入口、备注与可见范围、保存失败及重试、短拉不关闭、长拉关闭及系统减动。页面和控件坐标与旧版一致，28 对截图的内容区中 27 对逐像素一致，一对差异来自输入光标。iOS 27.2 额外实测输入时接听、浮条反复恢复、挂断并回到备注继续输入。 [iOS 26.5](/private/tmp/miaoxun-p6-outfit-ios.cTo2SkvB/ios26-outfit-window-candidate-checked.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-outfit-ios.cTo2SkvB/ios27-outfit-window-candidate-checked.xcresult) · [iOS 通话](/private/tmp/miaoxun-p6-outfit-ios.cTo2SkvB/ios27-outfit-window-candidate-call.xcresult) · [截图](/private/tmp/miaoxun-p6-outfit-ios.cTo2SkvB/outfit-static-pairs.txt)
- Android Pixel 7 API 36 实测舞台入口、可空备注、可见范围、保存失败重试、旧回执隔离、通话浮条、Back/Escape 与减动。旧版 Back 在键盘打开时同时关闭表单，候选先收起键盘并保留输入。旧版回执会关闭重开的表单，候选保留该表单并解除等待。标题与输入框坐标一致，表单截图差异集中在原生边缘。两版仍用 Android 系统 200ms 滑动资源，录屏采样中候选退场可见位移持续较长；开启减动后两版均无中间位移帧。 [旧版](/private/tmp/miaoxun-p6-outfit-android.X2doUjnD/baseline/qa.log) · [候选](/private/tmp/miaoxun-p6-outfit-android.X2doUjnD/candidate/qa.log) · [截图](/private/tmp/miaoxun-p6-outfit-android.X2doUjnD/visual-frozen.txt) · [默认动效](/private/tmp/miaoxun-p6-outfit-android.X2doUjnD/motion-default-frozen.txt) · [减动](/private/tmp/miaoxun-p6-outfit-android.X2doUjnD/motion-reduced-frozen.txt)
- App 导航 Jest 23 项通过，新增 3 项覆盖舞台菜单、保存失败与重试、重复提交、重开与换号回执、通话存档回退。整仓自检通过，RN Jest 164 套、2,138 项，比上一组多 3 项，两轮均包含原有列表草稿中的用例。 [定向 Jest](/private/tmp/miaoxun-p6-outfit-navigation-jest.abD3yy/navigation-jest.log) · [整仓检查](/private/tmp/miaoxun-p6-outfit-check.xcyNOz/check-repository.log)
- iOS 仍用 UIKit 滑动，正常和减动下新旧的同段进退场相差约 0–4ms。旧版退场先清空表单，候选表单随窗口滑出。Android 冻结候选再次验证保存与通话并发、以及旧回执不丢新表单备注和可见范围。 [iOS 逐帧](/private/tmp/miaoxun-p6-outfit-ios.cTo2SkvB/outfit-motion-summary.txt) · [Android 保存并发](/private/tmp/miaoxun-p6-outfit-android.X2doUjnD/candidate-save-final/qa.log)
- 用户确认接受返回和动效差异并授权本地提交。模拟器使用合成数据和离线通话状态。真实账号保存、实际通话、真机下拉手感、键盘和读屏留到统一 TestFlight 验收。妙点弹窗在正式页面没有打开入口，下一组处理现有发帖窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-outfit-check.xcyNOz/check-repository-precommit.log)

#### 2026-12-07 移动端基础架构迁移 P6 日记新建和详情窗口

- 「我」里的漫画日记新建、动态日记详情和编辑由 `StationContent` 原生栈承载，详情和编辑仍复用同一管理组件。保留顶栏放弃确认、保存失败重试、编辑回详情及删除后回动态。新建保存期间仍拦截返回和重复提交，换号或离开旧页面后忽略旧回执。动态位置和已加载的 3D 舞台保持在下层，日记打开时仍轮询原有 3D 任务状态。
- 通话面板覆盖日记，收起后返回原表单和草稿。Android 旧版舞台菜单不显示第 4 项「漫画日记」，离线验证显式调用原回调进入真实新建组件。动态详情和编辑从原正式入口打开。新窗口在键盘开启时先收键盘、保留当前编辑草稿，旧版一次 Back 会同时退出编辑。
- iOS 26.5、27.2 各通过 3 项 XCUITest，覆盖真实舞台菜单新建、键盘与放弃确认、离线保存、编辑回详情再进入时的草稿，以及系统减动。34 对截图的内容区有 33 对逐像素一致，一对差异为闪烁的输入光标。减动开启时两版沿用 UIKit 淡出，同段均约 168ms。旧版关闭先清空正文，候选正文随窗口淡出。 [iOS 26.5](/private/tmp/miaoxun-p6-diary-ios.s60RcgTD/ios26-diary-window-candidate-checked.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-diary-ios.s60RcgTD/ios27-diary-window-candidate-checked.xcresult) · [截图](/private/tmp/miaoxun-p6-diary-ios.s60RcgTD/diary-static-pairs.txt) · [逐帧](/private/tmp/miaoxun-p6-diary-ios.s60RcgTD/diary-motion-summary.txt)
- iOS 日记编辑时，通话展开按当前输入焦点收起键盘。通话最小化或结束后恢复同一日记的原输入框。两版 iOS 额外各通过 1 项 XCUITest，实际输入草稿、接听、静音、三轮收起和恢复、挂断并继续输入。27.2 的旧候选从浮条重开时仍可见键盘遮住挂断，复验确认已修复。 [iOS 26.5 通话](/private/tmp/miaoxun-p6-diary-ios.s60RcgTD/ios26-diary-window-candidate-call-final.xcresult) · [iOS 27.2 通话](/private/tmp/miaoxun-p6-diary-ios.s60RcgTD/ios27-diary-window-candidate-call-final.xcresult)
- Android Pixel 7 API 36 验证创建与编辑草稿、Back/Escape 逐层返回、动态滚动位置和通话浮条。详情标题及正文坐标与旧版一致，部分边缘有 1px 取整差。进退场仍用 200ms 系统资源，录屏中的可见淡入段较长、淡出段较短。系统减动时改用无动画选项，两次进场均只采到单帧合成，退场直返动态。 [旧版新建](/private/tmp/miaoxun-p6-diary-android.rmAMS3rH/baseline-create/qa.log) · [候选功能](/private/tmp/miaoxun-p6-diary-android.rmAMS3rH/candidate/qa.log) · [截图](/private/tmp/miaoxun-p6-diary-android.rmAMS3rH/visual-frozen.txt) · [默认动效](/private/tmp/miaoxun-p6-diary-android.rmAMS3rH/fade-default-fixed.txt) · [系统减动](/private/tmp/miaoxun-p6-diary-android.rmAMS3rH/fade-reduced-fixed.txt)
- 定向 Jest 验证失效的删除确认不会发请求，已确认的删除在编辑返回同一详情后仍按原路径关闭。通话回归验证换号后旧保存回执失效，并覆盖两端仅恢复当前页面的输入焦点。整仓自检通过，RN Jest 164 套、2,135 项，比上一组多 5 项，两轮均包含已有的列表草稿测试。 [App 导航 Jest](/private/tmp/miaoxun-p6-diary-delete-jest.r6SVj3/navigation-jest.log) · [日记与通话 Jest](/private/tmp/miaoxun-p6-diary-check.d7x27c/jest-navigation-final.log) · [整仓检查](/private/tmp/miaoxun-p6-diary-check.d7x27c/check-repository-verified.log)
- 用户确认接受 Android 返回与模拟器录屏中的动效差异并授权本地提交。模拟器使用合成日记、进程内保存和离线通话。真实账号的保存与删除、真机读屏、键盘手感和实际通话留到统一 TestFlight 验收。下一项是「今日穿搭」窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-diary-check.d7x27c/check-repository-precommit.log)

#### 2026-12-07 移动端基础架构迁移 P6 3D 形象窗口

- 底栏「我」的创建和编辑入口共用 `StationAvatar3d` 原生栈页面。返回后回到原舞台，刷新 3D 数据，选中的模型仍由舞台持有。顶栏返回继续清理未提交照片，Android 系统返回和 Escape 关闭页面并刷新。账号切换与重新打开会使旧页面回调失效。
- 普通页面的通话层覆盖 3D 表单，收起通话后可继续填写，浮条在前台 3D 页面可操作。生成、验证照片和系统相册的业务调用沿用原入口。
- iOS 26.5、27.2 各通过 4 项 XCUITest，覆盖创建、系统相册取消、长按编辑离线模型、通话结束后保留表单及系统减动。表单、管理页和白色状态栏与旧版对齐。开启减动仍沿用旧版 UIKit 滑动，同区段实测差约 1–3ms。 [iOS 26.5](/private/tmp/miaoxun-p6-avatar-ios.BRfT8lFQ/ios26-avatar-window-candidate-preserved-motion.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-avatar-ios.BRfT8lFQ/ios27-avatar-window-candidate-preserved-motion.xcresult) · [截图](/private/tmp/miaoxun-p6-avatar-ios.BRfT8lFQ/avatar-final-static-pairs.txt) · [逐帧](/private/tmp/miaoxun-p6-avatar-ios.BRfT8lFQ/motion-paired-final.txt)
- Android Pixel 7 API 36 从真实舞台空态及长按「编辑」进入，复验系统相册取消、草稿保留、Back/Escape 重开、通话浮条与面板逐层返回。旧版和候选的标题、返回、安全区坐标相同。7 对截图中，相册图逐像素一致，资料页只差夹具按钮，其余表单的差异集中在三条单像素水平线。普通纵向转场沿用 Android 系统 200ms 资源，录屏的中间帧跨度有差异。关闭系统动效后两版均无中间位移帧。 [表单和通话](/private/tmp/miaoxun-p6-avatar3d-entry-android.kmN3eB/candidate-call/qa.log) · [舞台编辑](/private/tmp/miaoxun-p6-avatar3d-entry-android.kmN3eB/candidate-edit/qa.log) · [截图](/private/tmp/miaoxun-p6-avatar3d-entry-android.kmN3eB/visual-compare-final.txt) · [逐帧](/private/tmp/miaoxun-p6-avatar3d-entry-android.kmN3eB/motion-final-default.txt) · [减动](/private/tmp/miaoxun-p6-avatar3d-entry-android.kmN3eB/motion-final-reduced.txt)
- 定向 Jest 覆盖两端通话保留表单、Android 返回与顶栏清理、旧关闭回调和换号。连同漫画回归复验共 7 套、60 项通过。`./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,130 项，比上一组多 4 项，两轮均包含原有小站列表草稿中的测试。 [定向 Jest](/private/tmp/miaoxun-p6-avatar3d-check.wki3me/jest-related-final.log) · [整仓检查](/private/tmp/miaoxun-p6-avatar3d-check.wki3me/check-repository-final-motion.log)
- 用户确认本组本地提交。iOS 模拟器的模型编辑使用非交互条目。已加载 GLB 的 WebView 长按未能由脚本触发，退出 3D 表单后在「我」页的浮条点击仍待复验。真实账号的 3D 生成、实际通话、真机读屏和系统相册权限留到统一 TestFlight 验收。P6 下一处可达窗口是日记新建和详情共用的全屏窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-avatar3d-check.wki3me/check-repository-avatar3d-precommit.log)

#### 2026-12-07 P6 漫画画格查看器失焦回归

- 整仓检查和定向 Jest 均复现聊天失焦后旧画格仍留在 `Sheet` 的退场层。改为仅在用户主动关闭时保留原淡出，失焦直接移除查看器。既有失焦用例显式开启常规动效，旧回调、关闭回焦与逐层返回一同复验通过。 [首次整仓检查](/private/tmp/miaoxun-p6-avatar3d-check.wki3me/check-repository.log) · [定向 Jest](/private/tmp/miaoxun-p6-avatar3d-check.wki3me/jest-related-final.log)
- 用户确认此修复单独本地提交。真机读屏及在实际聊天切换时的画格关闭留到统一 TestFlight 验收。 [提交前整仓检查](/private/tmp/miaoxun-p6-avatar3d-check.wki3me/check-repository-comic-precommit.log)

#### 2026-12-07 移动端基础架构迁移 P6 通话面板

- 普通页面和 Android 任务页共用 Activity 上方的通话 `Sheet`。iOS 原生任务和发帖窗口各自挂同窗通话层，同一时刻由当前窗口承载。通话展开时优先于普通面板，收起后恢复原面板和草稿。浮条仍由当前页面承载，沿用原有拖动和位置。WebRTC、通话控制器和音频路由未改动。
- Android Escape 和 Back 在淡出完成前仍由通话层消费，连按不会关闭底下的任务或普通面板，稍后再按可正常返回。来电时只记录同一页面上原本已打开键盘的输入框，通话结束后恢复原输入焦点。Android 发帖原生 Dialog 保留旧通话 Modal，系统 Back 仍先收起通话，硬键盘 Escape 的旧行为随发帖窗口迁移再处理。
- iOS 26.5、27.2 各通过 6 项 XCUITest，包含普通页、原生表单、透明路由、任务和发帖窗口，以及来电优先于普通面板。实际发帖草稿、静音和离线扬声器状态均保留。31/32 组截图逐像素一致，唯一差异为任务页通话秒数。进场仍近乎即时，250ms 退场候选与旧版部分控件淡出段接近，背景较早恢复并省去 UIKit 录屏里的短暂变暗。 [iOS 26.5](/private/tmp/miaoxun-p6-voice-sheet-ios.0GhIFs5d/ios26-voice-sheet-candidate-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-voice-sheet-ios.0GhIFs5d/ios27-voice-sheet-candidate-final.xcresult) · [截图](/private/tmp/miaoxun-p6-voice-sheet-ios.0GhIFs5d/final-static-diffs.txt) · [录屏](/private/tmp/miaoxun-p6-voice-sheet-ios.0GhIFs5d/final-motion-paired.txt)
- Android Pixel 7 API 36 验证浮条外区域可点击、重开、接听处理中按返回不会拒接、通话淡出连按和减动。两次实测来电收起原键盘，结束后同一草稿恢复焦点并重新打开键盘。默认进退场配置仍为 200ms，录屏中的系统 Dialog 初段压暗消失，候选所采淡入段稍长。减动时两版均无中间颜色帧。 [Android 验收](/private/tmp/miaoxun-p6-voice-call-sheet-android.OeCMsX/candidate-fixed/qa.log) · [连续返回](/private/tmp/miaoxun-p6-voice-call-sheet-android.OeCMsX/key-probe-fixed/qa-final.log) · [键盘复验](/private/tmp/miaoxun-p6-voice-call-sheet-android.OeCMsX/keyboard-final/qa.log) · [截图](/private/tmp/miaoxun-p6-voice-call-sheet-android.OeCMsX/visual-final.txt) · [录屏](/private/tmp/miaoxun-p6-voice-call-sheet-android.OeCMsX/motion-final.txt)
- 通话及工作区定向 Jest 6 套、92 项通过。`./scripts/check-repository.sh` 全部通过，工作树的 RN Jest 为 164 套、2,126 项，比上一组多 6 项，两轮都包含已有的小站列表草稿测试。 [定向 Jest](/private/tmp/miaoxun-p6-call-sheet-check.VeUsUs/jest-verified.log) · [整仓检查](/private/tmp/miaoxun-p6-call-sheet-check.VeUsUs/check-repository-verified.log)
- 用户确认接受模拟器录屏中的动效差异并授权本地提交。模拟器使用离线通话状态，真机读屏、真实通话及音频路由留到统一 TestFlight 验收。下一组为底栏「我」里的 3D 形象窗口。 [提交前整仓检查](/private/tmp/miaoxun-p6-call-sheet-check.VeUsUs/check-repository-precommit.log)

#### 2026-12-07 移动端基础架构迁移 P6 建站任务文档预览

- Agent 工作区和妙任务详情共用任务窗口里的 `Sheet`，文档上的图片、视频和日记详情有独立的内层面板。返回与 Escape 先处理详情及其退场，再关闭文档并回到任务。内层关闭后保留文档滚动位置，关闭后回焦触发按钮。
- 账号、草稿、审核摘要或活跃周期切换时立即移除旧的私有详情及文档。审核仍与当前文档和引用摘要绑定，旧读取和旧播放器回调无法补齐审核或关闭新页面。保留失败重试、原有的素材鉴权和需要用户明确操作的保存入口。
- iOS 26.5、27.2 各通过 3 项 XCUITest。离线鉴权场景覆盖文档 503 重试、图片和日记返回同一滚动锚点、读至末尾、审核后启用保存、AVKit 播放暂停和全屏往返。旧版和候选的预览标题及安全区坐标相同，25 组截图中 21 组逐像素一致，剩余差异位于独立滑动后的滚动位置和原生播放器控件。沿用 500ms 配置，同段位移的候选进场约 209–223ms，旧版约 194–204ms，候选退场约 96–102ms，旧版约 103–105ms。 [iOS 26.5](/private/tmp/miaoxun-p6-site-document-ios.5EP0fF6j/ios26-site-document-candidate-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-site-document-ios.5EP0fF6j/ios27-site-document-candidate-final.xcresult) · [截图](/private/tmp/miaoxun-p6-site-document-ios.5EP0fF6j/final-screenshot-pairs.txt) · [录屏逐帧](/private/tmp/miaoxun-p6-site-document-ios.5EP0fF6j/final-motion-summary.txt)
- Android Pixel 7 API 36 从真实 `AgentWorkspaceScreen` 和 `MiaoTaskWorkspace` 打开离线文档。通过页面与视频重试、图片和日记归位、ExoPlayer 全屏逐层退回、审核后启用保存和 Escape 重开。9 组截图在状态栏以下有 7 组逐像素一致，另 2 组差异局限于返回和保存图标。Android 等系统减动设置读到后再注册面板，常规进退场为 200ms，旧版与候选的非等间隔录像分别采到约 101–119ms 和 167ms 的页面退场位移段。开启减动后，旧版和候选的文档及素材面板均无中间位移帧。 [工作区验收](/private/tmp/miaoxun-p6-site-document-android.tqbzvY/candidate-fixed/qa.log) · [妙任务验收](/private/tmp/miaoxun-p6-site-document-android.tqbzvY/miao-smoke/qa.log) · [截图](/private/tmp/miaoxun-p6-site-document-android.tqbzvY/visual-fixed.txt) · [录屏逐帧](/private/tmp/miaoxun-p6-site-document-android.tqbzvY/motion-fixed.txt) · [减动](/private/tmp/miaoxun-p6-site-document-android.tqbzvY/motion-fixed-reduced.txt)
- 当前代码没有 `StationOutcomesPanel` 或 `StationOutfitResult` 的正式入口。原有组件和隔离测试保留；本组从实际可达的建站任务和 Agent 工作区迁移。
- 定向 Jest 7 套、138 项通过，覆盖内外层返回、同一草稿或素材重开的旧回调、切后台即刻清理退场内容和读取 Android 动效偏好后再滑入。`./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,120 项，比上一组多 7 项。 [定向 Jest](/private/tmp/miaoxun-p6-site-document-check.fzHlz1/jest-verified.log) · [整仓检查](/private/tmp/miaoxun-p6-site-document-check.fzHlz1/check-repository-verified.log)
- 用户确认接受模拟器录屏中的动效差异并授权本地提交。真机读屏、实际相册保存、真实账号下的保存流程以及通话中打开文档留到统一 TestFlight 验收。下一组为 `VoiceCallSheet`。 [提交前整仓检查](/private/tmp/miaoxun-p6-site-document-check.fzHlz1/check-repository-precommit.log)

#### 2026-12-07 移动端基础架构迁移 P6 任务卡参与 Agent 详情

- 「妙 → 任务卡 → 参与 Agent → 详情」接入根 `Sheet`。保留原遮罩、长文独立滚动、固定底部按钮和对应的 Agent 对话／协作详情入口。关闭后回焦打开面板的行内按钮。离开列表、切换账号或轮次后的旧面板回调无法关闭新面板或打开对话。
- iOS 26.5、27.2 的最终候选均通过遮罩与顶栏关闭、长文滚动、固定底部按钮，以及通过离线导航夹具打开对应 Agent 对话或协作详情。16 组同场景截图逐像素一致。保留 500ms 进退配置，iOS 关闭时沿用旧版先收起内容再滑出边框。相同位移区间内，候选进退比旧录像慢约 10–28ms；两台模拟器切换系统减弱动态效果后，旧版和候选均直显。 [iOS 26.5](/private/tmp/miaoxun-p6-participants-ios.jAt0lVeY/ios26-participant-candidate-exitframe.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-participants-ios.jAt0lVeY/ios27-participant-candidate-exitframe.xcresult) · [截图](/private/tmp/miaoxun-p6-participants-ios.jAt0lVeY/screenshot-final-pairs.txt) · [逐帧](/private/tmp/miaoxun-p6-participants-ios.jAt0lVeY/final-motion-summary.txt)
- Pixel 7 API 36 验证长文滚动、固定底部按钮、顶栏和遮罩关闭、Back、Escape，以及回到同一展开卡片。旧版 Escape 后同一面板无法重开，候选可重开。10 组状态栏以下的截图中，8 组逐像素一致，另 2 组最大通道差 2，阅读区和底部按钮坐标一致。正常进退配置为 200ms，非等间隔录屏采到的退场位移段为候选 148–209ms、旧版 77–96ms。两版减动时均无中间位移帧。 [Android 验收](/private/tmp/miaoxun-p6-workspace-participants-android.bG3hnk/candidate/qa.log) · [截图对照](/private/tmp/miaoxun-p6-workspace-participants-android.bG3hnk/visual-compare.txt) · [默认动效](/private/tmp/miaoxun-p6-workspace-participants-android.bG3hnk/motion-default.txt) · [减动](/private/tmp/miaoxun-p6-workspace-participants-android.bG3hnk/motion-reduced.txt)
- `workspaceParticipantModal` 保留原有 6 项，新增 Android Back／Escape、读屏焦点恢复和旧回调失效 3 项。相关 Jest 6 套、114 项通过。`./scripts/check-repository.sh` 全部通过，含 RN Jest 164 套、2,113 项，比上一组多 3 项。 [定向 Jest](/private/tmp/miaoxun-p6-participant-check.yDL3lR/jest-exit-final.log) · [整仓检查](/private/tmp/miaoxun-p6-participant-check.yDL3lR/check-repository-final.log)
- 用户确认接受模拟器录屏中的动效差异并授权本地提交。真机读屏、长文手感、通话中操作和真实账号跳转留到统一 TestFlight 验收。下一组先核对 `StationOutcomesPanel` 在当前 App 的实际入口。 [提交前整仓检查](/private/tmp/miaoxun-p6-participant-check.yDL3lR/check-repository-precommit.log)

#### 2026-12-07 移动端基础架构迁移 P6 任务页与工作区视频预览

- Android 用一个全屏原生栈页面承载需求编辑器、Agent 工作区和妙任务详情。返回与 Escape 优先关闭视频预览，再处理输入法和任务页。首页、聊天和管家入口沿用原会话；切换任务内容时保留同一路由，换账号回讯页。任务退场只保留本账号的页面内容，通话控件跟随当前宿主。
- Android 离线 Debug APK 构建通过，确认任务页完整纵向位移和底层静止过渡都使用原 Dialog 的系统短时长，Pixel 7 API 36 上为 200ms。模拟器通过 4 秒匹配帧、失败重试、长按 Escape 松手只关视频并可重开、ExoPlayer 全屏逐层返回、保留聊天草稿及编辑器先收键盘。7 组截图在状态栏以下逐像素一致。非等间隔录屏采到的任务页退场位移段为候选 98–146ms、旧版 101–122ms，视频退场在候选录屏中捕捉到更长的位移段。关闭系统动效后，任务页和视频均与旧版一样无中间位移帧。 [构建日志](/private/tmp/miaoxun-p6-workspace-stack-android.jcAKlX/gradle-final.log) · [APK 资源](/private/tmp/miaoxun-p6-workspace-stack-android.jcAKlX/apk-resources.txt) · [验收](/private/tmp/miaoxun-p6-workspace-stack-android.jcAKlX/candidate-final-rm/qa.log) · [录像逐帧](/private/tmp/miaoxun-p6-workspace-stack-android.jcAKlX/motion-final-summary.txt) · [减动复验](/private/tmp/miaoxun-p6-workspace-stack-android.jcAKlX/reduced-motion-final-summary.txt)
- iOS 保留原生任务窗口，视频保留 500ms 配置。调整进退场曲线后，退场的同一段位移与旧版相差约 1–3ms。AVKit 改为在滑入结束后挂载，进场停帧消失，匹配帧在滑入结束后约 275–285ms 出现，期间显示原有加载指示。iOS 26.5、27.2 均通过 7 秒匹配起播、AVKit 暂停及全屏返回，12 组稳态截图逐像素一致。首次打开时的状态栏返回触点问题在旧版和候选均复现。 [iOS 26.5](/private/tmp/miaoxun-p6-workspace-ios.BkBI0Kfl/ios26-workspace-video-candidate-dec07-exact.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-workspace-ios.BkBI0Kfl/ios27-workspace-video-candidate-dec07-exact.xcresult) · [录屏逐帧](/private/tmp/miaoxun-p6-workspace-ios.BkBI0Kfl/dec07-motion-summary.txt) · [截图对照](/private/tmp/miaoxun-p6-workspace-ios.BkBI0Kfl/dec07-exact-static-diffs.log)
- 定向 Jest 4 套、95 项通过，覆盖首页、聊天和管家入口、工作区转编辑器、任务直接打开原聊天、换号重置和视频先于任务关闭。`./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,110 项，比 12 月 4 日工作台草稿多 5 项。 [定向 Jest](/private/tmp/miaoxun-p6-task-stack-check.lgS4E7/jest-reduced-motion.log) · [整仓检查](/private/tmp/miaoxun-p6-task-stack-check.lgS4E7/check-repository-dec07.log)
- 用户确认接受模拟器测得的动效和首帧差异，授权本地提交。真机读屏、真实账号鉴权、通话中打开视频和真机动效留到统一 TestFlight 验收。下一组为 P6 的 `AgentWorkspaceCard`。 [提交前整仓检查](/private/tmp/miaoxun-p6-task-stack-check.lgS4E7/check-repository-precommit.log)

#### 2026-12-04 移动端基础架构迁移 P6 Agent 工作区视频预览首轮验证

- 视频预览接入共享任务窗口内的 `Sheet`，保留素材鉴权、工作区版本校验和从匹配时间起播。关闭后回焦原素材卡片。图片仍走原有照片查看器。Android 系统返回优先关闭最上层视频，退场中重复返回由该面板消费。
- iOS 26.5 和 27.2 用回环鉴权素材验证 7 秒匹配帧及 AVKit 播放、暂停和全屏往返。退出全屏后恢复旧版的安全区位置，同一坐标可以返回工作区。首次打开时标题仍在旧版坐标，首次预览的返回按钮落在系统状态栏区，原版和候选的点按测试均复现。候选动效设置为 500ms，iOS 27.2 录屏里同一段关闭位移约 106ms，原版约 133ms。 [iOS 26.5](/private/tmp/miaoxun-p6-workspace-ios.BkBI0Kfl/ios26-workspace-video-candidate-fullscreen-insets.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-workspace-ios.BkBI0Kfl/ios27-workspace-video-candidate-fullscreen-insets.xcresult) · [截图对照](/private/tmp/miaoxun-p6-workspace-ios.BkBI0Kfl/screenshot-diffs.log) · [退场逐帧](/private/tmp/miaoxun-p6-workspace-ios.BkBI0Kfl/ios27-fullscreen-insets-chevron.csv)
- Android Pixel 7 API 36 通过 4 秒匹配帧、加载失败重试、ExoPlayer 全屏逐层返回和顶栏关闭。6 组对照截图在状态栏以下逐像素一致。新旧动画均设置为 200ms，录屏采样显示候选退场的可见位移持续更长。 [Android 验收](/private/tmp/miaoxun-p6-workspace-video-android.nBR4NtmK/candidate/qa.log) · [截图对照](/private/tmp/miaoxun-p6-workspace-video-android.nBR4NtmK/visual-compare.txt) · [录屏对照](/private/tmp/miaoxun-p6-workspace-video-android.nBR4NtmK/motion-summary.txt)
- Android Escape 仍阻止提交。Android 16 在按下时取消外层 RN Dialog，RN 的关闭监听只在松开时运行，任务窗口因此消失且 React 状态未同步。旧版会取消内层视频窗口，随后同一视频无法重开。现有 Android 构建使用 Maven 的 ReactAndroid，单改 Kotlin 源文件不会进入 APK。下一步验证用一个全屏 native-stack 页面承载任务编辑器、Agent 工作区和任务详情，覆盖首页、聊天和管家入口。Android 原生栈默认的纵向转场使用系统中等时长，任务窗口原来使用短时长，需在任务页面单独保留原有时长。再复测 Escape、逐层返回和动效。 [持键窗口证据](/private/tmp/miaoxun-p6-workspace-video-android.nBR4NtmK/trace-held) · [回调追踪](/private/tmp/miaoxun-p6-workspace-video-android.nBR4NtmK/trace2/trace.log)
- `agentWorkspaceScreen` 定向 Jest 41 项通过，覆盖两平台的关闭与回焦、iOS 全屏退出后切换安全区、旧回调及后台清理。整仓检查通过，含 RN Jest 164 套、2,105 项，比上一组多 2 项。该候选留在工作树待复验。读屏、真实账号鉴权及通话中打开预览留到统一真机验收。 [定向 Jest](/private/tmp/miaoxun-p6-workspace-check.H4M7Dzjz/jest-workspace-final.log) · [整仓检查](/private/tmp/miaoxun-p6-workspace-check.H4M7Dzjz/check-repository-final.log)

#### 2026-12-04 移动端基础架构迁移 P6 漫画画格查看器

- 消息卡片和漫画详情的画格查看器共用根 `Sheet`。打开在点中的格，保留横滑、按钮翻页和保存入口；关闭回焦原画格，从详情打开时保留其已展开的分镜。Android 返回和 Escape 由当前最上层面板处理，查看器退场时底层不会提前收到返回。换页、关闭或离开聊天后的旧保存回执不再显示。
- iOS 26.5、27.2 各 2 项 XCUITest 通过。12 组截图内容区逐像素一致。模拟保存失败后重试，仍保存当前画格。候选进场设为 400ms、退场设为 520ms。录屏第 1 格退场实测 430–433ms，旧版 440–450ms。第 2 格实测 350ms，旧版 447–450ms，淡出尾段有差异。 [iOS 26.5](/private/tmp/miaoxun-p6-comic-viewer-ios.Vjnmpxwr/ios26-comic-viewer-candidate-exit520.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-comic-viewer-ios.Vjnmpxwr/ios27-comic-viewer-candidate-exit520.xcresult) · [截图对照](/private/tmp/miaoxun-p6-comic-viewer-ios.Vjnmpxwr/visual-compare-exit520.txt) · [逐帧记录](/private/tmp/miaoxun-p6-comic-viewer-ios.Vjnmpxwr/image-motion-summary.txt)
- Android Pixel 7 API 36 用真实详情和离线画格，验证横划、箭头、模拟保存成功与失败、重开定位及逐层返回。关闭查看器后详情的分镜仍展开。14 组截图内容区与旧版逐像素一致。Android 仍设置 200ms 进退场，录像中的关闭段较旧版长。 [Android 验收](/private/tmp/miaoxun-p6-comic-viewer-android.RwOnKDyi/candidate/qa.log) · [状态保留](/private/tmp/miaoxun-p6-comic-viewer-android.RwOnKDyi/retention/qa.log) · [截图对照](/private/tmp/miaoxun-p6-comic-viewer-android.RwOnKDyi/visual-compare.txt) · [动效记录](/private/tmp/miaoxun-p6-comic-viewer-android.RwOnKDyi/motion-summary.txt)
- 定向 Jest 7 套、161 项通过，覆盖从消息卡片和详情进入、换页或重开时屏蔽旧保存回执、Android 返回优先级和聊天失焦。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,103 项，比上一组多 2 项。 [定向 Jest](/private/tmp/miaoxun-p6-comic-viewer-check.IXtcqV6u/jest-final.log) · [整仓检查](/private/tmp/miaoxun-p6-comic-viewer-check.IXtcqV6u/check-repository.log)
- 真机读屏、真实账号、系统相册权限和通话中的面板交互留到统一验收。用户已确认接受本组实测动效差异并本地提交。下一组为 `AgentWorkspaceScreen`。 [提交前整仓检查](/private/tmp/miaoxun-p6-comic-viewer-commit.68uUuZtU/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P6 相册助手结果预览

- 相册助手的视频结果改用根 `Sheet`，沿用白底安全区和无进退动画，iOS 保留原生播放器所需的视图控制器。读取已上传状态后按匹配时间播放，网络失败可重试，素材失效后只移除对应结果。关闭回焦原视频卡片，切页后忽略旧请求。图片结果仍使用共享照片查看器。
- iOS 26.5、27.2 各通过 4 项 XCUITest，覆盖回环鉴权视频在匹配 7.0 秒处起播和重试、失效关闭、返回草稿、照片翻页。两版各追加通过 1 项，验证原生播放、暂停、全屏和退出全屏后返回同一预览。12 组截图裁掉状态栏后与旧版逐像素一致。 [iOS 26.5](/private/tmp/miaoxun-p6-album-ios.cBb8NE44/ios26-album-results-candidate-seeded.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-album-ios.cBb8NE44/ios27-album-results-candidate-seeded.xcresult) · [26.5 原生控件](/private/tmp/miaoxun-p6-album-ios.cBb8NE44/ios26-album-results-candidate-controls-reveal.xcresult) · [27.2 原生控件](/private/tmp/miaoxun-p6-album-ios.cBb8NE44/ios27-album-results-candidate-controls-reveal.xcresult) · [截图对照](/private/tmp/miaoxun-p6-album-ios.cBb8NE44/visual-compare.txt)
- Android Pixel 7 API 36 验证 4.0 秒匹配帧、失败重试、Escape 重开、照片翻页和单独选用。真实聊天入口的 ExoPlayer 全屏先返回素材预览，再返回原聊天，保留草稿。9 组截图中 8 组内容区逐像素一致，错误态差异限于标题栏返回图标和按钮边缘。 [Android 组件](/private/tmp/miaoxun-p6-album-results-android.yPy8la64/candidate/qa.log) · [真实聊天入口](/private/tmp/miaoxun-p6-album-results-android.yPy8la64/chat-candidate/qa.log) · [截图对照](/private/tmp/miaoxun-p6-album-results-android.yPy8la64/visual-compare.txt)
- 定向 Jest 5 套、172 项通过，包含鉴权取图和视频 seek、Android 返回回焦、代际失效、切页不重新读取结果，以及原有照片浏览与选用回归。整仓 `./scripts/check-repository.sh` 复验通过，RN Jest 164 套、2,101 项，比上一组多 2 项。 [定向 Jest](/private/tmp/miaoxun-p6-album-results-check.UqqC6WbC/jest-final.log) · [整仓检查](/private/tmp/miaoxun-p6-album-results-check.UqqC6WbC/check-repository-final.log)
- 真机读屏、正式账号实际检索结果、系统相册及真实通话叠层留到统一设备验收。按用户确认本地提交 `256da99`，提交前 164 套、2,101 项 RN Jest 复验通过。下一组为 `ComicFrameGrid`。 [提交前整仓检查](/private/tmp/miaoxun-p6-album-results-commit.wU1F5rV7/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P6 群消息置顶

- 置顶、替换置顶和取消置顶迁到根 `Sheet`。沿用默认 24 小时、7 天和长期选项，确认后立即关闭并按当前置顶版本提交，失败回读后需要重新确认。返回或关闭后的旧回调不能操作新面板。打开时焦点到标题，从横幅打开后取消会回到横幅按钮，其他关闭路径回到聊天返回按钮。
- iOS 26.5、27.2 各通过 3 项 XCUITest，包含三种时长、替换、取消置顶、遮罩和底层点击隔离。10 组截图裁去状态栏后逐像素一致。普通入场直显，退场设置 400ms，候选录屏中罩色较早接近背景色。 [iOS 26.5](/private/tmp/miaoxun-p6-pin-ios.x92HdeVq/ios26-chat-pin-candidate-stable.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-pin-ios.x92HdeVq/ios27-chat-pin-candidate-stable.xcresult) · [截图对照](/private/tmp/miaoxun-p6-pin-ios.x92HdeVq/visual-compare.txt) · [动效记录](/private/tmp/miaoxun-p6-pin-ios.x92HdeVq/motion-summary.txt)
- Android Pixel 7 API 36 通过时长、取消、减动和 Escape 后重开。真实聊天菜单使用离线服务响应实测 409 回读，随后重新确认使用新版本，取消和完成取消置顶均保留草稿，退场期间连按返回只关闭面板。新旧候选静态截图差异限于边框 1px 取整或色阶差 1。 [组件验收](/private/tmp/miaoxun-p6-chat-pin-android.29e8JkJ1/candidate/qa.log) · [实际聊天入口](/private/tmp/miaoxun-p6-chat-pin-android.29e8JkJ1/chat-final/qa.log) · [截图对照](/private/tmp/miaoxun-p6-chat-pin-android.29e8JkJ1/visual-compare.txt)
- 定向 Jest 5 套、154 项通过，覆盖横幅关闭焦点、旧确认回调无效、Android 返回、默认时长复位和重复确认只发一次。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,099 项，比上一组多 2 项。 [定向 Jest](/private/tmp/miaoxun-p6-pin-check.Ry2wBhFE/jest-final.log) · [整仓检查](/private/tmp/miaoxun-p6-pin-check.Ry2wBhFE/check-repository.log)
- 真机读屏、实际群角色和真实通话内叠层留到统一设备验收。按用户确认本地提交 `1b01faf`，提交前 164 套、2,099 项 RN Jest 复验通过。下一组为 `AlbumAssistantResults`。 [提交前整仓检查](/private/tmp/miaoxun-p6-pin-commit.9ZGOsKgF/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P6 聊天删除确认

- 单条与批量删除共用根 `Sheet`，沿用确认文案、按钮、遮罩和底部安全区。忙态拦截重复提交、遮罩、返回与 Escape。部分成功只移除已确认项，重试只发送未确认项。离开聊天后已发出的请求可完成，旧回执不会操作当前面板。打开时焦点到标题，取消批量时回到删除按钮，单删退出或批量完成时回到聊天返回按钮。
- iOS 26.5、27.2 各 3 项 XCUITest 通过。8 组内容区截图与旧版逐像素一致。常规入场直显，旧版退场录屏约 390–403ms，候选退场设置 400ms，淡出中段更早接近背景色。减弱动态效果时直显直退。 [iOS 26.5](/private/tmp/miaoxun-p6-delete-ios.tKVwGzMI/ios26-chat-delete-candidate-stable.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-delete-ios.tKVwGzMI/ios27-chat-delete-candidate-stable.xcresult) · [截图对照](/private/tmp/miaoxun-p6-delete-ios.tKVwGzMI/visual-compare.txt)
- Android Pixel 7 API 36 的真实面板离线样例通过系统返回、Escape、遮罩取消、忙碌拦截和部分失败重试。旧 Modal 的离线样例在忙碌时按 Escape 提前退出，候选保持确认面板。真实聊天的长按菜单能打开确认，退出中连续按两次返回仍留在聊天，草稿保留。静态面板坐标一致，圆角边缘最大色阶差 1。 [Android 候选](/private/tmp/miaoxun-p6-chat-delete-android.5Ku6cLZV/candidate/qa.log) · [真实入口](/private/tmp/miaoxun-p6-chat-delete-android.5Ku6cLZV/chat-candidate-reopen/qa.log) · [截图对照](/private/tmp/miaoxun-p6-chat-delete-android.5Ku6cLZV/visual-compare.txt)
- 定向 Jest 5 套、194 项通过，覆盖真实聊天单条及批量入口、取消回焦、忙态返回优先级、仅重试未确认项和切页后旧回执失效。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,097 项，比上一组多 1 项。 [定向 Jest](/private/tmp/miaoxun-p6-delete-check.5PoFQ5vN/jest-final.log) · [整仓检查](/private/tmp/miaoxun-p6-delete-check.5PoFQ5vN/check-repository.log)
- 真机读屏、真实账号、真实通话内叠层留到统一设备验收。按用户确认本地提交 `9ec2e72`，提交前 164 套、2,097 项 RN Jest 复验通过。下一组为 `ChatGroupMessagePin`。 [提交前整仓检查](/private/tmp/miaoxun-p6-delete-commit.Cv41aCcE/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P6 聊天参考素材预览

- 聊天输入栏、已发消息和漫画卡片的参考图共用根 `Sheet` 预览，沿用全屏安全区和无进退动画。仍须取得已上传图片的元数据后才打开，用当前账号鉴权读取文件。关闭后恢复入口焦点和草稿。连续点按只发一次元数据请求，离开聊天后忽略旧请求和回调。
- iOS 26.5、27.2 各通过 3 项 XCUITest，覆盖鉴权加载、失败重试、素材失效关闭和返回草稿。8 组截图裁掉状态栏后与旧版逐像素一致。原生测试使用真实预览组件和离线样例。 [iOS 26.5](/private/tmp/miaoxun-p6-reference-preview.P8bYP6AR/ios26-reference-preview-candidate-image.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-reference-preview.P8bYP6AR/ios27-reference-preview-candidate-image.xcresult) · [截图对照](/private/tmp/miaoxun-p6-reference-preview.P8bYP6AR/visual-compare.txt)
- Android Pixel 7 API 36 在真实 `ChatScreen` 入口通过图片鉴权、失败重试、系统返回、Escape、顶栏返回和失效素材关闭。旧版在同一离线长流程中用 Escape 关闭后未能重开同一素材，候选两轮均通过。9 组静态截图裁掉状态栏后逐像素一致，加载截图差异限于旋转指示器。 [Android 候选](/private/tmp/miaoxun-p6-reference-android.DGERv6wR/candidate-final/qa.log) · [旧版](/private/tmp/miaoxun-p6-reference-android.DGERv6wR/baseline-final/qa.log) · [截图对照](/private/tmp/miaoxun-p6-reference-android.DGERv6wR/visual-compare.txt)
- 定向 Jest 7 套、188 项通过，覆盖同一次点按连发、打开和关闭焦点、切页后的过期查询、以及关闭后的旧回调。首轮整仓检查发现原缩略图回调断言缺少新增的焦点参数，更新断言后整仓复验通过，RN Jest 164 套、2,096 项，比上一组多 2 项。 [定向 Jest](/private/tmp/miaoxun-p6-reference-check.KGjLdSjL/jest-final.log) · [整仓检查](/private/tmp/miaoxun-p6-reference-check.KGjLdSjL/check-repository-final.log)
- 真机读屏、实际账号、系统相册权限和真实通话叠层留到统一设备验收。按用户确认本地提交 `0d13511`。提交前复验仍为 RN Jest 164 套、2,096 项通过。下一组为 `ChatDeleteSheet`。 [提交前整仓检查](/private/tmp/miaoxun-p6-reference-commit.48mGfqm3/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P6 聊天内漫画面板

- 漫画详情、「我的漫画」和素材选择移至根 `Sheet`，保留全屏安全区和无进退动画。消息直开详情后回到聊天，从历史打开详情后先回历史。返回和取消保留聊天草稿，确认素材只更新草稿引用。关闭时焦点回原入口，离开会话后的回调失效。
- iOS 漫画面板保留在应用视图控制器层级，以便弹出原生图片查看器。窗口层和视图控制器层分别保持挂载，切换时保留底层面板状态。最上层面板接管无障碍退出。内层图片查看器沿用既有淡入淡出。
- iOS 26.5、27.2 各通过 5 项 XCUITest。Pixel 7 API 36 通过翻图、查看器和详情逐层返回、历史重试及素材选择／取消，测后移除测试 APK 和端口转发。iOS 20 组和 Android 10 组截图裁掉顶部状态栏区域后，与旧面板逐像素一致。模拟器使用真实组件和离线样例。 [iOS 26.5](/private/tmp/miaoxun-p6-comic-sheet.vCdtCqZh/ios26-comic-sheet-candidate-stable-host.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-comic-sheet.vCdtCqZh/ios27-comic-sheet-candidate-stable-host.xcresult) · [Android](/private/tmp/miaoxun-p6-comic-sheet.vCdtCqZh/android-stable-host-qa.log) · [iOS 截图对照](/private/tmp/miaoxun-p6-comic-sheet.vCdtCqZh/stable-host-visual-compare.txt) · [Android 截图对照](/private/tmp/miaoxun-p6-comic-sheet.vCdtCqZh/android-stable-host-visual-compare.txt)
- 定向 Jest 7 套、183 项通过。整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,094 项，比上一组多 5 项。真实账号、真机读屏和实际通话中使用这些面板留到统一设备验收。 [定向 Jest](/private/tmp/miaoxun-p6-comic-jest.5HllEhzi/related-jest-stable-host.log) · [整仓检查](/private/tmp/miaoxun-p6-comic-sheet.vCdtCqZh/check-repository-stable-host.log)
- 按用户确认完成本地提交 `6c35ad7`。提交前复验仍为 RN Jest 164 套、2,094 项通过。下一组为聊天参考素材预览。 [提交前整仓检查](/private/tmp/miaoxun-p6-comic-commit.8E0yZywE/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P6 聊天内相册与照片选择

- 相册管理聊天的「选择小站相册／照片」从全屏 RN Modal 迁到根 `Sheet`。沿用全屏、无进退动画和四边安全区。选中项目只更新草稿引用，仍由用户决定何时发送。账号校验、带照片时只允许私密相册、分页、失败重试和取消均沿用现有行为。离开聊天会关闭面板，旧关闭和选择回调不能影响新面板。打开时把无障碍焦点交给标题，关闭后返回输入栏的「更多功能」。
- Pixel 7 API 36 验证了系统返回和外接键盘 Escape。原生 Modal 会处理 Escape，初版根面板没有收到。Android 只在根面板开启时转发 Escape，由 TypeScript 决定如何关闭。最终版在同一会话重新打开面板后仍能关闭，面板外的 Escape 不改变聊天状态。新版 APK 编译通过，原 APK 与端口转发恢复。 [键盘基线与初版](/private/tmp/miaoxun-p6-album-picker.JfCaZXe3/android-escape-probe.log) · [最终验收](/private/tmp/miaoxun-p6-album-picker.JfCaZXe3/android-final-qa.log)
- iOS 26.5 与 27.2 最终候选各通过 6 项，另各通过 1 项加载中禁用确认。iOS 20 组与 Android 8 组截图的状态栏下方均与旧版逐像素一致。测试使用真实选择器和离线合成目录、图片、聊天草稿。 [iOS 对照](/private/tmp/miaoxun-p6-album-picker.JfCaZXe3/escape-current-visual-compare.txt) · [Android 对照](/private/tmp/miaoxun-p6-album-picker.JfCaZXe3/android-final-visual-compare.log)
- `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,089 项，比上一组多 4 项。通话定向 Jest 6 套、47 项通过。真实账号、真机读屏与原生改动后的真实通话留到统一设备验收。 [整仓检查](/private/tmp/miaoxun-p6-album-picker.JfCaZXe3/check-repository-album-picker-final.log) · [通话 Jest](/private/tmp/miaoxun-p6-album-picker.JfCaZXe3/jest-voice-call-regression.log)
- 本组按用户确认完成本地提交。下一组为 `MessagesScreen` 的漫画详情、历史和素材选择面板。 [提交前整仓检查](/private/tmp/miaoxun-p6-album-picker-commit.A7g8Tg7r/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P6 会话操作面板

- 会话操作菜单迁到根宿主的 `Sheet`。会话列表仍持有菜单、确认和请求状态。取消、点遮罩、无障碍退出或 Android 返回，都沿用先退回菜单再关闭的顺序。提交期间拒绝关闭和重复提交，失败后保留原确认页供重试。关闭后焦点回到仍可用的原会话行。切页或换号会丢弃旧面板和回调。展开通话时暂停显示会话面板，收起通话后恢复原状态。
- iOS 26.5 和 27.2 的最终候选各通过 3 项 XCUITest。首轮发现根宿主多加了 34pt 的底部安全区，修正后面板标题和按钮坐标与旧版一致，10 组截图对照无像素差异。普通模式淡出约 400ms，与旧版约 392ms 接近，淡出中段遮罩更快变浅。减弱动态效果下直显和直退。 [iOS 26.5](/private/tmp/miaoxun-p6-conversation-sheet.rhmUKs7R/ios26-conversation-sheet-candidate-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-conversation-sheet.rhmUKs7R/ios27-conversation-sheet-candidate-final.xcresult) · [截图比对](/private/tmp/miaoxun-p6-conversation-sheet.rhmUKs7R/final-visual-compare.txt)
- Pixel 7 API 36 的原版与候选均通过打开、关闭、硬件返回、忙碌拦截和单次提交。候选静态坐标一致，沿用原生系统短动画的 200ms 和加速曲线，普通模式只淡入、淡出各一次。原版在系统偏好加载后会重建窗口。原 APK 和端口转发已恢复。 [Android 验收](/private/tmp/miaoxun-p6-conversation-sheet.rhmUKs7R/android-final-qa.log) · [坐标和录屏](/private/tmp/miaoxun-p6-conversation-sheet.rhmUKs7R/android-panel-final-compare.log)
- 定向 Jest 5 套、153 项通过。新增 5 项覆盖 Android 返回、忙碌关闭与重试、切页时清理旧请求、标题和原行焦点，以及通话和确认页的优先级。`./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,085 项，比上一组多 5 项。 [定向 Jest](/private/tmp/miaoxun-p6-conversation-jest.5ZLHzZ6f/targeted-jest.log) · [整仓检查](/private/tmp/miaoxun-p6-conversation-sheet.rhmUKs7R/check-repository-conversation-sheet.log)
- 模拟器使用真实面板、离线测试数据。VoiceOver、TalkBack、真实账号和真实通话留到统一真机验收。按用户确认完成本地提交 `dc4c72d`。下一组为聊天内的相册与照片选择面板。 [提交前整仓检查](/private/tmp/miaoxun-p6-conversation-commit.EsGm03dD/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P6 根提示层

- `OverlayHost` 挂在导航容器的同级。iOS 用 `FullWindowOverlay`，设置为非模态无障碍容器。现有短提示通过 `Toast` 渲染，沿用样式、文案和 1,600ms 时限。提示不会拦截点击，表单页的提示以应用窗口为定位基准。Android 任务和发帖原生 Dialog 使用独立窗口，提示仍在当前 Dialog 内显示一次。
- 初版尝试同时迁移通话浮条。Pixel 7 的试验宿主拦住页面点击，iOS 26.5 在普通 RN Modal 上能点浮条，恢复通话时却无法从底下页面弹出面板。首组因此只迁移短提示。`Sheet`、`Popover` 和通话呈现随相关原生窗口逐组迁移。 [Android 初版复现](/private/tmp/miaoxun-p6-overlay-android.l44xONO5/android-qa.log) · [iOS 浮条复现](/private/tmp/miaoxun-p6-call-overlay.q9HwsZMw/ios26-call-overlay-candidate-rn-unowned-real.log)
- iOS 26.5 和 27.2 各通过 7 项 XCUITest，覆盖根页、普通 push、原生表单、透明弹层、全屏栈页面、RN Modal 和连续提示。截图显示一个提示，底层按钮继续可点，旧计时器不会清掉不同文字的新提示。XCTest 对同一位置的提示文字报告两条引用，实际读屏行为留待真机。 [iOS 26.5](/private/tmp/miaoxun-p6-call-overlay.q9HwsZMw/ios26-call-overlay-candidate-toast-visual.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p6-call-overlay.q9HwsZMw/ios27-call-overlay-candidate-toast-visual.xcresult)
- Pixel 7 API 36 验证根页、普通 push、原生表单、透明弹层、全屏栈页面和 RN Dialog。每次只显示一个提示，页面按钮可继续操作。Android 返回只关闭 Dialog，根页保持原状态。APK 和端口转发已恢复。 [Android 验收](/private/tmp/miaoxun-p6-overlay-android.l44xONO5/android-toast-verified-final.log)
- `./scripts/check-repository.sh` 全部通过。RN Jest 164 套、2,080 项，比上一组多 1 项。App 回归核对了提示只显示一次、1,600ms 自动消失和 Android 发帖草稿保留。 [整仓检查](/private/tmp/miaoxun-p6-overlay-android.l44xONO5/check-repository-toast.log)
- 模拟器使用真实组件、原生导航和本地测试数据。真机读屏、真实账号触发的提示和通话全链路留到统一验收。按用户确认完成本地提交 `8cae30b`。下一组为会话操作面板。 [提交前整仓检查](/private/tmp/miaoxun-p6-toast-commit.mhKKkpq2/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 启动动画

- `LaunchAnimation` 的三行文字与遮罩由 Reanimated 驱动。文字仍在 100／410／720ms 开始，每行淡入 440ms、上移 6pt，相邻淡入重叠 130ms。开场 1,800ms 和账号恢复都结束后，遮罩才淡出 240ms。系统偏好未读到时保持原等待状态，减弱动态效果时文字直显。恢复状态在淡出中重新开始会暂停淡出，恢复结束后从当前透明度继续。卸载会取消淡出和待执行的关闭回调。
- iOS 26.5 和 27.2 的原版与候选各通过 3 项 XCUITest。逐帧确认相邻淡入重叠、慢恢复期间保留同步提示、恢复后只关闭一次，以及中文减动直显。两台模拟器的稳定标题和同步区域与原版逐像素一致。 [iOS 26.5](/private/tmp/miaoxun-p5-launch-animation.y23cFUAY/ios26-launch-animation-candidate-visual.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-launch-animation.y23cFUAY/ios27-launch-animation-candidate-visual.xcresult) · [截图对照](/private/tmp/miaoxun-p5-launch-animation.y23cFUAY/visual-crop-compare.txt)
- Pixel 7 API 36 原版与候选均验证慢恢复、等待系统偏好和减动早恢复。候选录屏确认英文相邻两组都有淡入重叠、中文三行同帧直显，三种场景的关闭回调各一次，稳定文字纵向像素边界与原版一致。已恢复原 APK 和端口转发。 [Android 逐帧结果](/private/tmp/miaoxun-p5-launch-animation.y23cFUAY/android-launch-summary.log) · [录屏和回调验证](/private/tmp/miaoxun-p5-launch-animation.y23cFUAY/android-launch-compare.log)
- 启动组件与 App 导航定向 Jest 共 40 项通过，包含实际透明度重叠、淡出暂停续接和卸载取消。`./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,079 项，比上一组多 2 项。 [整仓检查](/private/tmp/miaoxun-p5-launch-animation.y23cFUAY/check-repository-launch-final.log)
- 模拟器使用真实启动组件、Debug 外壳和模拟恢复状态及系统偏好。真实账号冷启动、系统减动开关、读屏和掉帧留到真机统一验收。聊天边缘返回仍依赖 `useStablePanResponder`。按用户确认完成本地提交 `db73059`，下一阶段为 P6 遮罩层、面板与确认框。 [提交前整仓检查](/private/tmp/miaoxun-p5-launch-commit.hxUFtsCw/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 二楼进出

- 讯页会话列表、二楼预览和正式二楼共用一份 Reanimated 进度。进入手势在 UI 线程核对起手和松手时的列表顶部，退出手势同样检查内容页的起手和松手滚动位置。保留当前的最短距离 168pt／128pt／160pt、原有方向和时长配置、减弱动态效果、触感与无障碍入口。退出时保留底下的讯页列表和当前位置。文件正文保持独立滚动。
- Android 最初复测发现信息页随手指上移时，原生滚动仍会计算相对页面的位移，把内容短暂拉离底边。底边上滑满足起手条件时，现在先由返回手势接管，其他方向和位置继续原生滚动。已移除 `SecondFloorTouchSurface.kt`、`SecondFloorTouchPackage.kt` 和对应的 JS 回调。旧激活周期的事件无法改动当前滚动位置或取消当前手势。 [修正前复现](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/android-focus-uninstrumented.log)
- iOS 26.5 和 27.2 均用最终源码通过 6 项 XCUITest。覆盖顶部进入、短拉和斜拉回位、从列表中途滑回顶部、固定返回区、信息页底边退出，以及通过按钮返回后保留会话列表位置。两台原版对照在 100pt 短拉后仍留有预览，最终候选的首行回到 y=205。 [iOS 26.5](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/ios26-second-floor-candidate-verified-current.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/ios27-second-floor-candidate-verified-current.xcresult) · [原版对照](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/ios26-second-floor-baseline-geometry.log)
- Pixel 7 API 36 重编 Debug APK 后通过 17 个原生检查点。包括从会话行下拉、短拉回位、回到列表顶端后仍留在讯页、固定返回区、信息页先读到底再另起一指退出，以及第二指从其他区域落下时取消。额外复测通过底边短滑后向回滚动，再次到底后只在下一次长滑退出。已恢复原 APK 和端口转发。 [APK 构建](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/android-build-removed-touch-surface.log) · [Android 验证](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/android-competing-smoke.log) · [滚动复测](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/android-competing-recheck.log) · [帧统计](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/android-candidate-competing/framestats.txt)
- `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,077 项，测试数与上一组相同。定向二楼和会话行回归共 145 项通过，通话相关 Jest 6 套、45 项通过。 [整仓检查](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/check-repository-second-floor-final.log) · [二楼 Jest](/private/tmp/miaoxun-second-floor-jest.PctabtvE/final.log) · [通话 Jest](/private/tmp/miaoxun-p5-second-floor.4mstrBoY/jest-voice-call-regression.log)
- 模拟器用 Debug 外壳、生产模式 JS bundle 和合成会话、通知验证手势与滚动。真机手感、读屏、Animation Hitches，以及 Android 原生包变更后的真实通话全链路，按用户安排留到统一设备验收。按用户确认完成本地提交 `c65ffd1`。下一组为 `LaunchAnimation`。 [提交前整仓检查](/private/tmp/miaoxun-p5-second-floor-commit.ZdzEEiAz/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 语音快捷菜单

- `VoiceShortcutDock` 用同一个 Gesture Handler 3 手势处理长按、滑选和松手。妙页保留 400ms／24pt，讯页保留 480ms／14pt。选区、高亮和松手命中在 UI 线程计算，触感和原有录音／权限／提交回调通过 `scheduleOnRN` 调用。保持选区中心、进入和离开容差及短点只收起的行为。
- 首轮 iOS 模拟中，第二指在按钮外但菜单内落下时，按钮上的原生识别器收不到它。识别器已移到整个菜单的共同父层，通过原按钮实测边界限制首指，追踪期间允许菜单接住第二指。iOS 26.5 用同一路径复测，多指立即取消，零确认和提交，下一次单指手势可用。 [首次复现](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/ios26-voice-shortcut-candidate-first.log) · [定向复验](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/ios26-voice-shortcut-candidate-scope-two-finger.xcresult)
- 径向开合、状态提示、取消标记和听写脉冲迁至 Reanimated，沿用原曲线、时长、延时和减弱动态效果。读屏仍可无录音展开、选择独立动作。真机麦克风、系统授权、触感和可比的掉帧数据留到统一 TestFlight 验收。
- iOS 26.5 与 27.2 各通过 8 项 XCUITest，另各通过 1 项触框边缘复测。含早到转写在松手前保持待确认、双指取消、三向快捷入口、权限准备，以及从按钮外起手拦截和按钮内偏心起手。验证使用真实触点和合成语音／触感回调。 [iOS 26.5](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/ios26-voice-shortcut-candidate-scope.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/ios27-voice-shortcut-candidate-scope.xcresult) · [触框边缘](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/ios27-voice-shortcut-candidate-geometry.xcresult)
- Pixel 7 API 36 最终候选通过 23 个原生检查点，包含同一菜单连续长按、重新挂载后的长按、三向滑选和第二指在按钮外落下后的取消。早期复测遇到系统 Search 无响应弹窗，关闭弹窗后的事件追踪和无插桩复跑均通过。原 APK 和端口转发已恢复。 [Android 验收](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/android-voice-shortcut-verified.log) · [滑选画面](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/android-final/06-butler-held.png) · [帧统计](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/android-final/framestats.txt)
- 语音快捷菜单 Jest 73 项通过。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,077 项，比上一组多 3 项，包含工作树上的日记／相册草稿测试。 [整仓检查](/private/tmp/miaoxun-p5-voice-shortcut.q2LF8wsY/check-repository-voice-final.log)
- 按用户确认完成本地提交 `cc36e20`。下一组为二楼的下拉进入与上滑退出。 [提交前整仓检查](/private/tmp/miaoxun-p5-voice-shortcut-commit.WOMfhm0B/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 妙卡横滑

- `useMiaoCardGesture` 与 `MiaoTaskCard` 的跟手、回弹和横向复位改用 Gesture Handler 3 与 Reanimated。保持 8pt、起手横纵比 1.25、松手横纵比 1.2、偏好内距离与速度、默认 230ms 过渡和 260ms 防误触窗口。横滑获准时从动画当前帧接手，多指或停用取消，偏好在下一次拖动生效。
- 状态切换仍由现有妙卡及任务流持有。展开时的纵向布局、详情／参与者按钮、内容菜单、普通单任务打开路径和减弱动态效果沿用现有行为。
- iOS 26.5 和 27.2 最终候选各通过 6 项 XCUITest，覆盖左右滑、短滑回弹、纵向列表滚动、详情离屏返回保留、长按内容菜单和现有按钮。Pixel 7 API 36 原版和候选通过共同交互序列，展开及收起时卡片位置一致。两版均保存帧统计。模拟器使用真实妙页任务列表和本地合成数据。 [iOS 26.5](/private/tmp/miaoxun-p5-miao-card.drYZ2yAl/ios26-miao-card-candidate-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-miao-card.drYZ2yAl/ios27-miao-card-candidate-final.xcresult) · [Android 对照](/private/tmp/miaoxun-p5-miao-card.drYZ2yAl/android-miao-card-summary.log)
- 妙卡定向 Jest 3 套、69 项通过，包括回弹中接手、未获原生接管时继续回弹、偏好刷新、停用和速度边界。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,074 项，比上一组多 2 项，包含工作树上的日记／相册草稿测试。 [定向 Jest](/private/tmp/miaoxun-p5-miao-card.drYZ2yAl/jest-miao-card-final.log) · [整仓检查](/private/tmp/miaoxun-p5-miao-card.drYZ2yAl/check-repository-miao-card-final.log)
- 两列瀑布流有 Jest 覆盖，原生模拟器本轮验证单列。真机妙卡手感、读屏及可比的掉帧数据留到统一 TestFlight 验收。按用户确认完成本地提交 `46496e0`。下一组为 `VoiceShortcutDock`。 [提交前整仓检查](/private/tmp/miaoxun-p5-miao-card-commit.A0WuJf6y/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 聊天位置地图拖动

- `ChatLocationMapPicker` 的拖动和瓦片平移改用 Gesture Handler 3 与 Reanimated。中心瓦片加载后才可拖动，沿用起手和提交各严格大于 8pt。接管后图钉保持固定，松手才结算坐标。取消和多指中断恢复原位。缩放按钮、回原点、读屏四向 96pt 和地图加载失败重试沿用现有路径。
- iOS 26.5 和 27.2 的最终候选各通过 5 条 XCUITest。覆盖瓦片门控、短拖、双指、重试、横竖拖、缩放、回原点、锁定和父级滚动。两版基线在原四项用例中各通过 2 项，长横拖未提交坐标。最终候选从结果列表起手时滚动 156pt 且没有坐标写入，从地图起手时父层保持在原位置。 [iOS 26.5](/private/tmp/miaoxun-p5-map-picker.JTnYUVBS/ios26-map-candidate-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-map-picker.JTnYUVBS/ios27-map-candidate-final.xcresult)
- Android 位置确认页的手势根包住地图及父级 ScrollView。Pixel 7 API 36 的最终候选在 12 条结果撑满列表时，地图内纵拖提交一次坐标，列表内纵拖正常滚动。按住地图时共 300,093 个底图像素变化，1,730 个图钉像素位置一致，坐标和新瓦片请求均等到松手。瓦片未就绪、短拖、多指和锁定均通过，原 APK 和 Metro 转发已恢复。 [Android 溢出对照](/private/tmp/miaoxun-p5-map-picker.JTnYUVBS/android-map-overflow-comparison.log) · [最终结果](/private/tmp/miaoxun-p5-map-picker.JTnYUVBS/android-map-final-summary.log) · [帧统计](/private/tmp/miaoxun-p5-map-picker.JTnYUVBS/android-candidate-root-full/framestats.txt)
- 地图、附件确认和地理计算相关 Jest 3 套、59 项通过。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,072 项，比上一组多 3 项，包含工作树上的日记／相册草稿测试。 [定向 Jest](/private/tmp/miaoxun-p5-map-picker.JTnYUVBS/jest-map-android-root.log) · [整仓检查](/private/tmp/miaoxun-p5-map-picker.JTnYUVBS/check-repository-map-android-root.log)
- 真机地图手势、读屏和掉帧留到统一 TestFlight 验收。按用户确认完成本地提交 `e406749`。下一组为 `useMiaoCardGesture`／`MiaoTaskCard`。 [提交前整仓检查](/private/tmp/miaoxun-p5-map-commit.TpIu7YmY/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 跨消息图片查看器

- `ChatConversationImageViewer` 复用已迁移的 `ChatAttachmentViewer` 手势。旧页在翻页中返回时，按选中图片 ID 重新对齐原生页，覆盖最终数字索引恰好相同的情况。旧页插入后，同一张放大的图片保留缩放和分页锁。单图没有横翻时，横向起手仍可转向下拉关闭。
- Android 的 Fabric 布局事件可能早于内容扩宽。内容尺寸反馈后的定位命令延至下一帧，避免目标偏移被旧宽度截断。用户开始横拖时取消尚未执行的定位。原生分页随缩放启停时曾重放打开偏移，Android 现在通过内容布局后定位。 [修复前事件](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/android-candidate-position-trace/pinch-trace.log) · [修复后事件](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/android-candidate-position-no-offset/pinch-trace.log)
- iOS 26.5 和 27.2 的最终候选各通过 4 项 XCUITest。两版基线均为 3 项通过，失败时页码为 3/5、屏幕仍显示前一张图。候选的截图和页码一致，缩放中的图片在历史前插后保持选中，缩回后恢复分页。还覆盖两种 503 重试和下拉关闭。 [iOS 26.5](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/ios26-conversation-candidate-final-offset.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/ios27-conversation-candidate-final-offset.xcresult) · [基线错位](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/ios27-conversation-baseline-first-shots/02-prepend-kept-swipe-target.png)
- Pixel 7 API 36 的最终候选通过 6 次冷启动和 13 个原生检查点。截图与无障碍节点核对了拖动期间回填、跨消息连续翻页、缩放后历史前插、恢复翻页、两种 503 重试和下拉关闭。模拟器恢复原应用和 Metro 转发，测试服务已停止。 [冷启动](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/android-final-run.log) · [截图对照](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/android-final-compare.log) · [帧统计](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/android-candidate-final/framestats.txt)
- 整仓 `./scripts/check-repository.sh` 通过。RN Jest 164 套、2,069 项，比上一组多 4 项，包含同一工作树内的日记／相册草稿测试。 [整仓检查](/private/tmp/miaoxun-p5-conversation-viewer.GOpfpKSP/check-repository-final-candidate.log)
- 基线与候选的 Jest 注入均复现一处已有的宽度变化问题。无惯性滚动等待结算时改变窗口宽度，可能按旧宽度算到另一张图。iPad／Android 旋转或多窗口留待设备复测。 [基线复现](/private/tmp/miaoxun-viewer-audit.A67JwSww/baseline/__tests__/audit.test.tsx:134) · [候选复现](/private/tmp/miaoxun-viewer-audit.A67JwSww/current/__tests__/audit.test.tsx:213)
- 真机图片手势、读屏和掉帧留到最终 TestFlight 验收。按用户确认完成本地提交 `6953a94`。下一组件为 `ChatLocationMapPicker`。 [提交前整仓检查](/private/tmp/miaoxun-p5-conversation-commit.c2sXntMF/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 聊天附件图片查看器

- `ChatAttachmentViewer` 的捏合、放大后平移和下拉改为 Gesture Handler 3 与 Reanimated。保留原生横向分页、1–4 倍缩放、220ms 单双击窗口、双击切换 2.5 倍、下拉关闭的原阈值及 170ms 回弹。手势可从动画当前位移接手。读屏前后翻页、缩放以及图片操作沿用现有入口。
- 第一版 iOS 原生横翻被查看器手势抢占。手势现在在原尺寸、明确横拖时交还给已有 ScrollView。缩放后的横拖移动图片，恢复原尺寸后可再翻页。
- iOS 26.5 原版和候选均通过双向分页、两次双击缩放和还原、放大后平移、捏合缩放及下拉回弹和关闭。iOS 27.2 候选通过分页、捏合、放大平移和下拉。同台同节奏的原版与候选在翻页后双击均曾关闭查看器。诊断包收到两次点击时正确缩放 2.5 倍，出现关页的那次只收到一次触摸序列，按单击关闭。iOS 27.2 双击留待真机复验。 [iOS 26.5 候选](/private/tmp/miaoxun-p5-attachment-viewer.Lll7ECaz/ios26-viewer-candidate-strict.xcresult) · [iOS 27.2 原版](/private/tmp/miaoxun-p5-attachment-viewer.Lll7ECaz/ios27-viewer-baseline-spaced.xcresult) · [iOS 27.2 候选](/private/tmp/miaoxun-p5-attachment-viewer.Lll7ECaz/ios27-viewer-candidate-spaced.xcresult) · [触摸诊断](/private/tmp/miaoxun-p5-attachment-viewer.Lll7ECaz/ios27-viewer-candidate-event-trace.log)
- Pixel 7 API 36 用原生双指和双击事件验证正常双向分页、捏合放大和缩回、放大后平移与分页互斥、双击放大和还原、短下拉回弹、长下拉关闭及长按打开图片操作。使用真实查看器弹层与本地合成图案，按实际图案位置和页码核对。 [Android 对照](/private/tmp/miaoxun-p5-attachment-viewer.Lll7ECaz/android-compare-horizontal.log) · [长按对照](/private/tmp/miaoxun-p5-attachment-viewer.Lll7ECaz/android-menu-compare.log) · [帧统计](/private/tmp/miaoxun-p5-attachment-viewer.Lll7ECaz/android-candidate/framestats.txt)
- 图片查看定向 Jest 4 套、55 项通过，覆盖放大时禁止翻页、取消回位、精确关闭阈值、减弱动态效果和现有无障碍操作。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,065 项，包含同一工作树内的日记／相册草稿测试。 [整仓检查](/private/tmp/miaoxun-p5-attachment-viewer.Lll7ECaz/check-repository-final.log)
- 真机手感、读屏和可比的掉帧测量留到最终 TestFlight 验收。按用户确认完成本地提交 `768b556`，提交前复验仍为 RN Jest 164 套、2,065 项通过。下一组为 `ChatConversationImageViewer` 的跨消息图片查看流程。 [提交前整仓检查](/private/tmp/miaoxun-p5-attachment-commit.ChsSiZ7S/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 聊天相册预览翻页

- `ChatPhotoAlbum` 预览图片区域改用 Gesture Handler 3 的 UI 线程手势。保留横向超过 12pt、横纵比大于 1.4、激活后横向超过 42pt 方可翻页。沿用上一张／下一张按钮、选中顺序和分页。第二根手指的静止或落下不会稀释或增加第一根手指的实际位移。Android 原生弹层增加局部手势根。
- 两版 iOS 模拟器的候选均通过左右翻页、短滑与竖滑停留、首尾边界、选择保留以及按钮和左缘返回。旧版在同一脚本的长横滑未翻页，原有按钮可以翻页。iOS 验证使用真实独立相册宿主和合成图片。 [iOS 26.5](/private/tmp/miaoxun-p5-chat-photo-album.aHe7sgUk/ios26-album-candidate-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-chat-photo-album.aHe7sgUk/ios27-album-candidate-final.xcresult) · [iOS 基线](/private/tmp/miaoxun-p5-chat-photo-album.aHe7sgUk/ios27-album-baseline-observe.log)
- Pixel 7 API 36 的独立和内嵌原生弹层均通过左右翻页、短滑与竖滑停留、末页边界及选择。独立相册通过顶部按钮关闭，内嵌样例通过两次系统返回回到网格并关闭。单独点内嵌样例的顶部返回按钮时，原版和候选都未关闭，完整附件确认页待复测。Android 已恢复原 Metro 端口。 [Android 独立](/private/tmp/miaoxun-p5-chat-photo-album.aHe7sgUk/android-album-candidate.log) · [内嵌系统返回](/private/tmp/miaoxun-p5-chat-photo-album.aHe7sgUk/android-album-embedded-system-back.log)
- `chatPhotoAlbum` 定向 Jest 18 项通过，新增 2 项覆盖阈值、取消、首尾以及静止第二指。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,063 项，包含同一工作树上的日记／相册草稿测试。 [整仓检查](/private/tmp/miaoxun-p5-chat-photo-album.aHe7sgUk/check-repository-release-final.log)
- iOS 内嵌宿主、真实系统相册权限、实际发送及真机交互留待后续验收。按用户确认完成本地提交 `04e6beb`，提交前复验仍为 RN Jest 164 套、2,063 项通过。下一组为聊天附件查看器手势。 [提交前整仓检查](/private/tmp/miaoxun-p5-chatalbum-commit.WX0PJGEp/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 「我」页固定头部拖动

- `StationScreen` 的固定头部拖动从 PanResponder 切到 Gesture Handler 3 和 Reanimated。保留纵向超过 8pt 且纵横比大于 1.4、从识别点接续和滚动范围约束。拖动在 UI 线程沿用同一个原生 ScrollView 和折叠进度。点按、列表原生滚动与读屏滚动入口沿用现有路径。
- iOS 26.5 和 27.2 上原版与候选四轮均通过，八个关键状态的布局坐标一致。WebView 仍接收横向、纵向触摸，纵拖可带动头部折叠，约 420ms 长按仍显示原有操作菜单。每轮 WebView 文档和 GLB 模型各加载一次。 [iOS 26.5](/private/tmp/miaoxun-p5-station-header-gestures.YM2h5t30/ios26-station-drag-candidate-first.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-station-header-gestures.YM2h5t30/ios27-station-drag-candidate-first.xcresult)
- Pixel 7 API 36 通过固定头部和列表折叠往返、舞台长按菜单及单次加载。前后截图验证横拖可改变模型投影。两版部分折叠的停点略有差异；不同原生运动采样只用于验证行为。已保存模拟器帧统计。 [Android 对照](/private/tmp/miaoxun-p5-station-header-gestures.YM2h5t30/android-compare-first.log) · [横拖复验](/private/tmp/miaoxun-p5-station-header-gestures.YM2h5t30/android-orbit-compare.log) · [帧统计](/private/tmp/miaoxun-p5-station-header-gestures.YM2h5t30/android-candidate/framestats.txt)
- `stationTabLifecycle` 通过 13 项，增加垂直判定、取消续接和不可用状态验证。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,061 项，包含同一工作树上的日记／相册草稿测试。 [整仓检查](/private/tmp/miaoxun-p5-station-header-gestures.YM2h5t30/check-repository-final.log)
- 真机 3D 手感、读屏和掉帧留到最终 TestFlight 构建验收。按用户确认完成本地提交 `93ed29e`，提交前复验仍为 RN Jest 164 套、2,061 项通过。下一组为聊天相册预览翻页。 [提交前整仓检查](/private/tmp/miaoxun-p5-stationscreen-commit.mVtoPwMB/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 小站内容列表左滑

- `StationContentListScreen` 的日记和相册行改用 Gesture Handler 3 与 Reanimated。保留左滑超过 8pt、起手横纵比 1.35、激活后 72pt 或向左 550pt/s 和结束横纵比 1.25。沿用 180ms 滑出、回弹参数和减弱动态效果。行手势遇多指会取消。新手势可以从动画当前帧接手，取消或离开列表后的旧动画不会打开编辑。读屏增加现有「编辑」动作，点按仍查看详情。
- 两版 iOS 模拟器各通过一条原生 XCUITest。原版与候选均通过日记的短滑回位、长滑一次编辑、点按查看、纵滑列表和筛选。Pixel 7 API 36 在原生 Modal 内验证日记和相册的短滑、编辑、点按和纵滚，已保存帧统计。模拟器测试使用本地样例，当前正式小站没有直接进入此列表的可见入口。 [iOS 26.5](/private/tmp/miaoxun-p5-station-content-list.f6tJfzqo/ios26-candidate-release-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-station-content-list.f6tJfzqo/ios27-candidate-release-final.xcresult) · [Android 日记](/private/tmp/miaoxun-p5-station-content-list.f6tJfzqo/android-final-compare.log) · [Android 相册](/private/tmp/miaoxun-p5-station-content-list.f6tJfzqo/android-album-final.log) · [帧数据](/private/tmp/miaoxun-p5-station-content-list.f6tJfzqo/android-candidate/framestats.txt)
- 小站列表定向 Jest 13 项通过，含 64ms 中断滑出后从当前位移接手。整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,058 项，比会话行左滑多 4 项。 [整仓检查](/private/tmp/miaoxun-p5-station-content-list.f6tJfzqo/check-repository-release-final.log)
- 这组改动曾作为未提交草稿保留，期间先完成了 `StationScreen` 及后续 P6–P9。2026-12-09 按用户确认在分支最新提交上单独提交，提交前整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 168 套、2,224 项。当前正式小站仍没有进入此列表的可见入口。真机手感、读屏和掉帧仍留到最终 TestFlight 构建验收。 [提交前整仓检查](/tmp/miaoxun-station-list-commit.qWSwwy/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 会话行左滑

- 会话行改用 Gesture Handler 3 与 Reanimated。沿用单指、有方向的 16pt 起手和 1.5 倍横纵比，从激活点计算 48pt 提交或同向 30pt、600pt/s 快甩。松手沿用原弹簧参数和减弱动态效果设置，重新起手时从当前位移继续。维持操作栏、会话菜单、读屏动作和现有样式。
- 列表纵滚可以接管触摸并收起操作栏，操作栏同时只展开一行。Pixel 7 原生对照发现，仅监听单行会漏掉落在另一行的第二根手指。加入列表范围的触点监听并主动结束被取消的行手势后，跨行多指与原版一样取消，同一次 App 运行中的下一次单指滑动可正常展开。 [Android 双指对照](/private/tmp/miaoxun-p5-thread-swipe.5l0B6GKR/android-multitouch.log) · [Android 取消与恢复](/private/tmp/miaoxun-p5-thread-swipe.5l0B6GKR/android-multitouch-cancel.log)
- Pixel 7 API 36 通过短滑回位、横滑展开、反向收起、切换展开行、单次置顶、纵向滚动。已收集 Android 帧统计，手势脚本没有控制系统负载。 [Android 操作](/private/tmp/miaoxun-p5-thread-swipe.5l0B6GKR/android-compare-release-final.log) · [帧数据](/private/tmp/miaoxun-p5-thread-swipe.5l0B6GKR/android-candidate/framestats.txt)
- Android 从页面头部下拉可进入二楼，原版与候选结果一致。从行内下拉时两版组件样例均未触发二楼，该入口留待完整 App 验收。 [二楼对照](/private/tmp/miaoxun-p5-thread-swipe.5l0B6GKR/android-floor-release-final.log)
- iOS 26.5 和 27.2 的最终候选各通过 3 条 XCUITest，覆盖短滑、单行展开、置顶、纵滚、反向收起、点按进聊天、长按进菜单及原生双指后恢复单指。iOS 未覆盖跨行双指。 [iOS 26.5](/private/tmp/miaoxun-p5-thread-swipe.5l0B6GKR/ios26-candidate-release-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-thread-swipe.5l0B6GKR/ios27-candidate-release-final.xcresult)
- 定向 Jest 4 套、62 项通过。整仓 `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,054 项，比小站头部折叠多 4 项。 [整仓检查](/private/tmp/miaoxun-p5-thread-swipe.5l0B6GKR/check-repository-release-final.log)
- 真机会话滑动手感、读屏、动画中途接手和可比的掉帧数据，留到最终 TestFlight 构建验收。按用户确认完成本地提交 `ab8e2da`，提交前复验仍为 RN Jest 164 套、2,054 项通过。下一组为 `StationContentListScreen` 的内容行左滑。 [提交前整仓检查](/private/tmp/miaoxun-p5-thread-commit.mzBYsyw1/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 小站头部折叠

- `StationHeader` 的折叠进度和样式插值由 Reanimated 在 UI 线程更新。沿用 72pt 折叠、16pt 展开、36pt 隐藏详情和空面板的滚动范围。头像区用真实宽高保留昵称换行和 3D 视口随布局变化，折叠期间保留同一个 WebView。固定头部拖动留在后续小站手势组。
- 在 Android API 36 上，原版和迁移版打开 3D 舞台时都因 Fabric 把 `dataDetectorTypes="none"` 按数组解析而退出。将其改为 `['none']` 并更新原测试断言，沿用关闭数据识别的行为。 [原版崩溃日志](/private/tmp/miaoxun-p5-station-header.nmzs8nb9/android-baseline/fabric-crash.log) · [迁移版修复前日志](/private/tmp/miaoxun-p5-station-header.nmzs8nb9/android-candidate/fabric-crash.log)
- iOS 26.5 和 27.2 的原版与最终候选各通过一条 XCUITest。展开、中间、完全折叠和恢复的布局坐标一致，卡片高度为 306 → 241 → 64 → 306pt。每次折叠往返中，WebView 文档、无缓存 GLB 请求及加载完成事件各出现一次。截图对照覆盖四个关键状态，连续动画逐帧和掉帧另验。 [iOS 26.5](/private/tmp/miaoxun-p5-station-header.nmzs8nb9/ios26-station-candidate-data-detector.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-station-header.nmzs8nb9/ios27-station-candidate-data-detector.xcresult)
- Pixel 7 API 36 的原版对照包和最新候选都使用数组参数，均通过原生滑动的展开、部分折叠、完全折叠和恢复。两组展开、完全折叠和恢复时的卡片高度一致，WebView 文档、无缓存 GLB 请求和加载完成事件各一次。已收集 `gfxinfo framestats`，两轮为不同滑动过程，不能对比掉帧。已还原模拟器的原 Debug APK 和 Metro 端口。 [Android 验证](/private/tmp/miaoxun-p5-station-header.nmzs8nb9/android-station-compare.log) · [帧数据](/private/tmp/miaoxun-p5-station-header.nmzs8nb9/android-candidate/framestats.txt)
- `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,050 项，比语音进度拖动多 2 项。 [整仓检查](/private/tmp/miaoxun-p5-station-header.nmzs8nb9/check-repository-array.log)
- 真实账号的 3D 手势、连续掉帧和读屏留待全部迁移结束后统一在最终 TestFlight 构建上验收。按用户确认完成本地提交 `af8b7a4`，提交前复验仍为 RN Jest 164 套、2,050 项通过。下一组为 `ThreadListScreen` 行左滑。 [提交前整仓检查](/private/tmp/miaoxun-p5-station-commit.oN1OWdgT/check-repository.log)

#### 2026-12-04 移动端基础架构迁移 P5 语音进度拖动

- 将 `VoiceSeekTrack` 的手势识别、拖动预览和波形进度迁到 Gesture Handler 3 与 Reanimated 的 UI 线程。单指点按或横拖在抬手时提交一次定位。沿用 8pt 长按移动容差、12pt 纵向取消判定、420ms 长按和触点菜单定位。保留读屏前后跳转 5 秒和工具菜单。
- 5 套定向 Jest 共 141 项通过。整仓 `./scripts/check-repository.sh` 通过，RN Jest 164 套、2,048 项，比通话浮钮提交多 7 项。 [整仓检查](/private/tmp/miaoxun-p5-voiceseek.Hdt5cksl/check-repository.log)
- iOS 26.5、iOS 27.2 和 Pixel 7 API 36 的组件测试通过。用真实原生触摸验证点按定位、横拖单次提交、纵向滚动由父列表接管、长按只打开菜单、外层气泡没有重复触发。Android 保存了模拟器帧统计。 [iOS 26.5](/private/tmp/miaoxun-p5-voiceseek.Hdt5cksl/ios26-voiceseek-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-voiceseek.Hdt5cksl/ios27-voiceseek-final.xcresult) · [Android](/private/tmp/miaoxun-p5-voiceseek.Hdt5cksl/android/smoke.log)
- 设备测试使用组件样例。真实语音播放中的进度、读屏及掉帧仍待最终 TestFlight 构建的真机验收。按用户确认完成本地提交 `042d25a`，下一组为 `StationHeader` 折叠。

#### 2026-12-04 移动端基础架构迁移 P5 通话浮钮

- 将 `VoiceCallBar` 的拖动迁到 Gesture Handler 3 和 Reanimated。在 UI 线程识别单指严格超过 6pt 的移动、跟手更新位置，结束时保存归一化坐标。沿用 56pt 尺寸、安全区边界、点按恢复和既有样式。读屏可向四个方向移动。Android 原生弹层内的浮钮使用独立手势根。
- 浮钮与通话导航定向 Jest 18 项通过，覆盖阈值、多指、取消、位置持久化和无障碍。iOS 26.5、iOS 27.2 组件 XCUITest 以及 Pixel 7 API 36 真实组件手势均通过，验证点击、拖动边界、重挂载、浮钮外控件。Android 额外通过原生 Modal 内拖动与点击。 [iOS 26.5](/private/tmp/miaoxun-p5-voicebar.J7NaiOWi/ios26-voicebar.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p5-voicebar.J7NaiOWi/ios27-voicebar.xcresult) · [Android](/private/tmp/miaoxun-p5-voicebar.J7NaiOWi/android/smoke.log)
- `./scripts/check-repository.sh` 全部通过，RN Jest 164 套、2,041 项，比 P3e 多 1 项。 [整仓检查](/private/tmp/miaoxun-p5-voicebar.J7NaiOWi/check-repository.log)
- 真机在全部迁移结束后用统一 TestFlight 构建验证，待验包含浮钮手感、读屏与真实通话期间的跨页面操作。按用户确认完成本地提交 `e9c26ae`。

#### 2026-12-04 移动端基础架构迁移 P4 键盘复验

- 在本地 P3e 提交 `346d596` 上复核 P4。原清单的 10 个 `KeyboardAvoidingView` 调用已由 `9c47ac3` 全部切到 keyboard-controller，聊天 `useChatKeyboard.ts` 与主线一致。本阶段没有新的键盘源码变更。
- 6 套定向 Jest 共 214 项通过，覆盖键盘帧、交互收起、输入框和面板高度、分类切换、系统 Send 及历史保位。iOS 26.5、iOS 27.2 和 Pixel 7 API 36 模拟器验证登录表单弹出软键盘、输入框焦点切换及清空。聊天键盘的真机复测延到最终 TestFlight 构建。 [定向 Jest](/private/tmp/miaoxun-p3e-commit.O4Rmxla7/p4-keyboard-jest.log) · [iOS 26.5](/private/tmp/miaoxun-p4-keyboard.w6DhFYlA/ios26-keyboard-final.xcresult) · [iOS 27.2](/private/tmp/miaoxun-p4-keyboard.w6DhFYlA/ios27-keyboard.xcresult) · [Android](/private/tmp/miaoxun-p3e-commit.O4Rmxla7/android-p4-smoke.log)

#### 2026-12-03 移动端基础架构迁移 P3e 导航收尾

- 基于 `origin/main` 的 `c94ad35` 建立本地分支 `codex/mobile-foundation-migration`。4.0 校验 Desktop 工作区干净、归档分支只有 `2906ffc` 超出本地 `main`、远端无同名分支。确认仓库外 bundle 包含完整历史后，Desktop 切到本地 `main` 的 `e07eef3` 分离检出，删除指定本地归档分支。 [可恢复备份](</Users/gary/Backups/miaoxun/archive-desktop-redesign-20261201.bundle>)
- 逐项复核主线源码。P4a 列出的 10 个文件已使用 keyboard-controller。JSX `Modal` 共 19 个文件、26 处，另外两处匹配是泛型。`FlatList` 共 10 个文件、11 处 JSX，另有类型引用及使用 `SectionList` 的任务收件箱。4 个 Jest 套件直接渲染 App。
- 搜索、入群、消息操作及公开主页由 native-stack 承载，删除 `ModalRoute` 与 `AppModals`。公开主页回到原聊天路由并保留草稿。入群确认和聊天离开接入 `usePreventRemove`。聊天继续使用原 iOS 边缘手势。切换账号重置到讯页并清空二楼，根屏关闭 `freezeOnBlur`。任务、发帖和其余弹层按 P6 接续处理。
- iOS 菜单出栈后可能收不到关闭回调，扫码改为等待下一个透明原生页面出现。各屏声明 iOS 状态栏样式，并保留相册和图片页的深浅图标。Android 淡入淡出沿用原窗口资源的系统时长和缓动。已迁的 `src/app` 用 lint 限制重新引入 RN Modal、PanResponder 和核心键盘避让。
- `./scripts/check-repository.sh` 全部通过。RN Jest 164 套 2,040 项，比主线记录多 5 项。测试使用真实 NavigationContainer 和 StackRouter，替代原生视图，覆盖账号切换、保留聊天、返回拦截和扫码的取消、账号切换、识别个人码和群邀请码。 [整仓检查](/private/tmp/miaoxun-p3e-devices.poSG8k1f/check-repository-p3e-final.log)
- iPhone 17 的 iOS 26.5 和 27.2 各通过一条 XCUITest，覆盖搜索进入私聊、从聊天设置打开公开主页、返回原聊天、沿用边缘返回、菜单退场后扫码显示相机不可用。Android API 36（Pixel 7 配置）Debug 构建及九项导航断言通过，包含系统返回。APK 确认沿用旧淡入淡出资源的时长与插值器。 [iOS 26.5 复验](/private/tmp/miaoxun-p3e-devices.poSG8k1f/ios26-p3e-passive-status.xcresult) · [iOS 27.2 复验](/private/tmp/miaoxun-p3e-devices.poSG8k1f/ios27-p3e-passive-status.xcresult) · [Android 复验](/private/tmp/miaoxun-p3e-devices.poSG8k1f/android-scan-handoff.log)
- iOS 27.2 补测发现，状态栏容器包裹相册内容时会拦截点击。改为独立不可交互的控制器后，切换相册、预览、编辑、取消和返回聊天全部通过。截图确认相册的黑色状态栏文字和图标在深色预览与编辑页切换为白色，返回时恢复。 [相册回归](/private/tmp/miaoxun-p3e-status.DmZbdZya/status-passive.xcresult)
- Android 收集 `gfxinfo framestats`，预测式返回动效待验。iOS 模拟器的 Instruments Animation Hitches 返回不支持该平台。
- 12 月 4 日，iPhone 14 Pro（iOS 17.6.1）已连接，独立 arm64 Debug 包完成构建、签名校验、安装和启动。XCUITest runner 在执行首条用例前以 74 退出。真机本地 HTTPS 健康接口可由 Safari 打开，App 仍提示网络连接失败，登录、导航手势、实体扫码、通话与掉帧测量均待验。 [真机构建](/private/tmp/miaoxun-p3e-devices.poSG8k1f/iphone14pro-build.log) · [真机 XCUITest](/private/tmp/miaoxun-p3e-physical.Rh6ybFRy/physical-navigation.log)
- 按用户要求，后续本地验收统一使用现有开发库 `miaoxun_development`，两套 iOS QA 入口已共用同一本地 API。临时真机局域网入口及旧 QA PostgreSQL 已停止，旧数据文件保留。12 月 4 日复跑整仓检查通过，RN Jest 164 套、2,040 项。 [整仓复验](/private/tmp/miaoxun-p3e-physical.Rh6ybFRy/check-repository-final.log)
- 用户决定将真机验收延至文档内迁移全部完成后的统一 TestFlight 构建。P3e 已获用户确认可本地提交。下一步按顺序复验 P4，再推进 P5–P9。

#### 2026-12-03 PR #22 聊天批量删除 PostgreSQL 回归

- `main` 的 `e07eef3` 在 CI run `47038077035` 中，`chat-message-batch-delete` 为 14 通过、3 失败。窗口用例向同一私聊连发 43 条，触发 F5 的每用户每会话 30 条/分钟限制；撤回与引用修正用例继续使用同一会话，也收到 429。第三个失败是父测试聚合结果。整仓检查默认未启用这个 PostgreSQL 门控套件。Android debug compile 通过。 [主线失败任务](https://github.com/wangruoshi1991/marvelsChat/actions/runs/47038077035/job/144020542274)
- PR #22 的 `b51e4a5` 导出了供测试调用的限流重置函数。复核后去掉通用 `send()` 的逐条重置，只在 43 条窗口消息前和第 31 条前重置，用两个计数窗口构造数据。撤回与引用修正沿用实际额度。同一函数在 `backend/src` 中仅有定义，服务端路由限额与调用路径保持原样。静态复核其他隔离 PostgreSQL 套件未发现意外触发同一限额的批量发送，群聊套件保留第 31 条和跨会话第 601 条返回 429 的用例。 [PR #22](https://github.com/wangruoshi1991/marvelsChat/pull/22)
- 回环隔离 PostgreSQL 18 应用 95 份迁移。批量删除套件 17 通过、0 失败、0 跳过。整仓检查通过，RN 164 套、2,035 项通过。临时库已停止并删除。 [PostgreSQL TAP](/tmp/miaoxun-pr22.FpmpF4Re/batch-delete-postgres.tap) · [整仓检查](/tmp/miaoxun-pr22.FpmpF4Re/check-repository.log)
- PR #22 已用普通 merge commit 合入 `main`。合并提交 `b37c496e057ba8eb532bce8c3ab1f5f78c34272c`，父提交为 `e07eef3` 和 `4c7b54c`。合并后的主线 push CI（run `47045338220`）18 项全部通过，`chat-message-batch-delete` 通过，Android debug compile 首次通过，耗时约 18 分钟，未遇到 Maven 429。 [主线 CI](https://github.com/wangruoshi1991/marvelsChat/actions/runs/47045338220)
- 确认远端 `claude/fix-batch-delete-rate-limit` 指向 `4c7b54c` 且该提交是 `origin/main` 的祖先后，已删除远端分支并用 `git ls-remote` 复核。本地分支、工作树与未跟踪的 `codex-merge-prompt.txt` 保留。
- 查询显示 `main` 无分支保护，仓库 rulesets 为空。用主线 CI 的实际 18 项任务配置严格必需检查时，GitHub API 返回 `404 Not Found`。当前 GitHub 凭据权限为 `admin: false`。回读确认 `main` 的 `protected` 仍为 `false`。
- 下一步由仓库管理员启用严格分支保护，并复核生效的 18 项必需检查。配置后若 Android 因 Maven 429 失败，使用 `gh run rerun <run-id> --failed` 重跑失败任务。

#### 2026-12-03 全项目审查修复合并与迁移预检

- 按用户确认在 `admin-lifecycle-release` 工作树将 `codex/review-fixes-20261203` 合入本地 `main`。合并提交 `ef30036`，父提交为 `64b3d32` 和 `db69949`。合并后的源码树与 `db69949` 一致。整仓检查退出 0，Backend 1,186 项通过、533 项环境门控跳过，RN 164 套、2,035 项通过。 [整仓检查](/tmp/miaoxun-review-merge.4hUEr3SP/check-repository.log)
- 迁移预检使用仅监听本地 Unix socket 的 PostgreSQL 18.4，基线应用至 093，按旧注册序列上限生成 `users`、`auth_sessions`、`social_requests` 各 999,999 行。094、095、096 分别耗时 0.045、2.128、55.678 秒，096 含回填及提交。迁移后 `ai_id_random` 空值和格式异常均为 0，抽查 3 行全部通过。历史会话全部为 `app`，好友申请新增索引均有效。重跑新增 0，账本 95 份。 [迁移预检](/tmp/miaoxun-review-merge.4hUEr3SP/migration-preflight.log)
- 验证采用合成数据和本机资源，生产实际行数及执行环境未核验。L1、L2 留待后续。下一步待用户明确授权后推送，生产迁移、切换和真机扫码仍按各自范围验收。

#### 2026-12-03 全项目审查修复

- 从 `64b3d32` 建立独立分支 `codex/review-fixes-20261203`，验证范围为本地源码、隔离 PostgreSQL 和独立 iPhone 17 模拟器。
- F12-a 已修复。公开用户搜索遵守 AI ID 可见性，AI ID 仅精确匹配，昵称按字面子串匹配，查询至少 2 字符。整仓检查和隔离 PostgreSQL 搜索回归通过。提交 `8110e08`。
- F12-b 已修复。搜索每用户每分钟 20 次，扫码解析 10 次，分别计数。整仓检查通过。提交 `bf099a4`。
- F1 已修复。登录按邮箱、手机号、登录名、昵称依次匹配。注册拒绝与已有标识重名的昵称。整仓检查和隔离 PostgreSQL 认证回归通过。提交 `fec28b1`。
- F11 已修复。迁移 094 将历史会话归为 `app`，后台接口要求专用会话，默认 8 小时有效，2 小时未活动失效。整仓检查和隔离 PostgreSQL 后台鉴权回归通过。提交 `962af7e`。
- F5 已修复。私聊和群聊按用户与会话每分钟 30 条、每用户每小时 600 条。好友申请按过去 24 小时最多 20 次，遭拒后的同人重试冷却 24 小时，迁移 095 补齐查询索引。整仓检查和隔离 PostgreSQL 回归通过。提交 `c92cf2d`。
- F2 已修复。注册和两条密码登录路径共用 IP 总量限制，账号按数据库 ID 跨登录标识计数，第 11 次跨 IP 尝试触发 1 小时锁定。整仓检查和认证限流回归通过。提交 `97e157a`。
- F13 已修复。后端将 `ws` 依赖更新为 `^8.23.0`。整仓和 WebSocket 回归通过。提交 `7b84833`，锁定版本 `8.23.1`。
- F11-migrate 已由迁移 094 完成，隔离库升级验证已有会话读为 `app`。对应提交 `962af7e`。
- F12-c 已修复。迁移 096 为现有账号回填随机 12 位 AI ID，搜索、扫码、主页和名片使用随机值，保留历史字段。提交 `4c472cf`。
- 验证：八项代码提交均通过 `./scripts/check-repository.sh`，最终 RN 164 套、2,035 项通过。隔离 PostgreSQL 18 空库及旧库回放均应用 95 份迁移，重跑新增 0 份。Agent 发布及 API HTTP 回归通过，搜索、群聊和附件生命周期的 PostgreSQL 定向套件共 79 项通过。iPhone 17（iOS 26.5）使用独立 Bundle 和回环地址构建并冷启动至登录页，扫码 JS 路径由 RN 与 API 回归覆盖。
- 下一步：在获准的发版环境先以新版客户端复验实体扫码，再安排迁移 094–096 和后端切换。切换后后台需重新登录，旧数字二维码需重新生成。

#### 2026-12-02 全项目分模块审查

- 以 `main` `b17581e` 为基线，按 14 个模块只读审查，未改代码、未访问生产、未调用付费接口、未在真机运行。结果见[全项目审查](../reviews/2026-12-02-full-project-review.md)：高危 F8（生产仍是 75 份迁移的冻结包，`main` 92 份）和 F10（3D 对所有人开放、媒体检索预算在生产为空、漫画生图无上限，注册不需验证），中危 10 项，没有发现越权、账号接管、路径穿越或 SQL 注入。
- PR #18–#20 已合并，集成分支 `codex/album-management-integration-20261202` 和两个交接文档分支已删除，本地与远端只剩 `main` 和 `archive/*`。上一节"删除已合并的集成分支"已完成。
- 下一步：在后台填上媒体检索预算（运维操作）；按审查文档的处理顺序先做 F10 的 3D 全站上限、F12 搜索与 AI ID、F1、F2；F8 需单独授权；季度恢复演练在 2026-12-15 前完成。审查列出的生产 Nginx、AI ID 格式和备份定时任务需要只读核对。

#### 2026-12-02 相册管理与原生导航集成

- 以远端主线 `d18972d` 为基线，在本地 `codex/album-management-integration-20261202` 合并已保全的相册分支 `c411774`。保留原生导航与键盘控制器、双方 CI 用例和交接条目。改名、移图、追加标签及迁移 092–093 随集成分支保留，功能开关默认关闭。
- 在新导航栈的聊天屏接回相册确认后的刷新。从聊天进入权限管理时先回到根屏，再显示小站 Agent 管理。相册聊天和妙管家保留聊天自己的 iOS 边缘返回及草稿保护，Android 返回仍由聊天处理。模拟器发现原生聊天页标题和返回键进入系统状态栏，已在聊天路由补回顶部安全区，保留底部和键盘处理。P4 键盘 hook、依赖版本与锁文件沿用主线。
- 整仓检查通过，RN 164 套 2,035 项。隔离 PostgreSQL 18 通过 89 项，应用全部 92 份迁移，重跑新增 0。Node 22 / PostgreSQL 16 通过相册 17 项、聊天附件生命周期 10 项，均零跳过。锁定 npm/CocoaPods 安装、iOS Debug 模拟器构建和 Android arm64 Debug 构建通过。 [整仓](/private/tmp/miaoxun-album-integrate.T6knw0/check-repository-final.log) · [PG18](/private/tmp/miaoxun-album-main-merge-pg.GVXs5i/pg18-regression.log) · [Android 构建](/private/tmp/miaoxun-album-integrate.T6knw0/android-build.log)
- 隔离 iPhone 17（iOS 26.5）实测改名预览、取消、确认及审计回执。最终构建复核已保存的状态、相册授权跳转小站、顶栏点击和慢速侧滑返回。两种返回均恢复原有三个底栏标签的位置。模型使用本地替身。 [iOS 验收](/private/tmp/miaoxun-album-main-regression.C4WGOq/integrated-ios-receipt.json)
- 经用户确认推送集成分支，开 PR #18 合入 `main`（基线 `d18972d`，合并提交 `0ee55e8`）。随后提交 `885485a`，修正 `MiaoxunRN/src/App.tsx` 导航栈上方的过时注释：聊天与妙管家已关闭原生侧滑（`gestureEnabled: false`），由聊天自己受保护的 iOS 边缘手势返回。只改注释，提交前整仓检查通过，RN 164 套 2,035 项。PR #18 对 `885485a` 的 CI 36 项全部通过，GitHub 显示无冲突、可合并。
- 经用户确认，PR #18 以普通 merge commit 合入 `main`：合并前 PR head 为 `fe6703e`，状态 CLEAN，检查无失败或进行中，合并时锁定该 head；合并提交 `9d0474f`，时间 2026-12-02 10:19 UTC。`main` 上 `9d0474f` 的 push CI（Repository Quality，run `46860009709`）首次运行通过，含 Android debug compile。本工作树已切到 `main` 并 fast-forward 到 `9d0474f`，本地 `main`、`origin/main` 与 GitHub `main` 一致，工作区干净。本地与远端集成分支 `codex/album-management-integration-20261202` 暂留。
- 经用户确认，交接文档 PR #19（分支 `docs/handoff-pr18-merged-20261202`）以普通 merge commit 合入 `main`：合并前 PR head 为 `ffaa494`，状态 CLEAN、MERGEABLE，36 项检查全部通过，合并时锁定该 head；合并提交 `bef1cc2`，父提交为 `9d0474f` 与 `ffaa494`，时间 2026-12-02 11:08 UTC。本地 `main` 当时未被任何工作树检出，引用直接 fast-forward 到 `bef1cc2`，本地 `main`、`origin/main` 与 GitHub `main` 一致。`main` 上 `bef1cc2` 的 push CI（Repository Quality，run `46868195400`，11:08:18–11:26:53 UTC）首次运行通过，18 个 job 全部成功，含 Android debug compile（约 15 分钟）。
- 删除前确认本地、`origin` 与 GitHub 上的 `docs/handoff-pr18-merged-20261202` 均指向 `ffaa494`，PR #19 已合并，分支没有 `main` 缺少的提交，也没有其他打开的 PR 使用该分支。本工作树切回 `main` 后，用 `git branch -d` 删除本地分支，用 `--force-with-lease` 删除远端分支；本地分支、`origin` 跟踪引用、`ls-remote` 和 GitHub API 均已查不到。主文件夹的 `d18972d` 与 iOS 发布准备目录的 `33de46e` 两个分离检出未动。本条记录在新分支 `docs/handoff-pr19-merged-20261202`（基于 `bef1cc2`）。
- CI 等待参考：Repository Quality 的 Android debug compile 要等 `quality` job（约 3 分钟）完成后才开始，近 6 次成功运行用时 13–21 分钟，整轮约 20 分钟，job 超时为 30 分钟。等待 CI 时至少留 25–30 分钟。
- 未部署、未上传 TestFlight、未调用付费服务。`main` 仍无分支保护，GitHub 不会拦截未经 CI 的合并。`ALBUM_CHANGES_ENABLED` 保持默认关闭，开启与生产迁移 092–093 需单独授权。Android 集成版本只构建未运行，真机与 TestFlight 未验。集成分支已于同日删除（见上节）。下一步：仓库所有者为 `main` 开启分支保护并要求 CI 通过；相册对话管理发版前补 Android 运行与真机验收。

#### 2026-12-02 P4 合入与工作树整理

- `main` 为 `49828d8`，含 P1a、P3a–P3d、P4a–P4b；本地 `main`、`origin/main`、GitHub `main` 一致。主文件夹为该提交的分离检出。P4 工作树 `.claude/worktrees/p3a-navigation` 与 `feat/keyboard-controller` 分支在本文档 PR 合入后删除；本地 `feat/navigation-shell`、`feat/navigation-chat` 已删除（内容均在 `main`）。
- 本机 Xcode 27.2 没有独立 Simulator.app，`open -a Simulator` 会失败。模拟器界面改用 Device Hub：`open -a /Applications/Xcode.app/Contents/Applications/DeviceHub.app`。不要删除或抹掉现有模拟器，包括相册 QA 设备。
- Codex 工作树 `admin-lifecycle-release` 的 53 处未提交改动已提交到本地分支 `codex/album-management-20261202`（`c411774`，相册改名、照片移入私密相册、追加标签、迁移 092–093），未推送。它基于旧 `main` `942f16a`，与新 `main` 预览合并在 `MiaoxunRN/src/App.tsx`、`docs/README.md`、`docs/handoffs/CURRENT.md` 冲突。下一步：在单独分支合并新 `main`，保留原生导航与键盘逻辑，把相册变更回调接入新导航下的 `ChatScreen`，保留双方 CI 用例与交接条目。
- 用户 iPhone 仍需从 TestFlight 重装 Build 73。

#### 2026-12-02 移动端迁移 P4b 聊天键盘

- 经 PR #16 以 rebase 合入 `main`，提交为 `49828d8`（P4a 为 `9c47ac3`）。
- 新增 `MiaoxunRN/src/features/messages/useChatKeyboard.ts`：用 keyboard-controller 的 `useKeyboardHandler` 在 UI 线程逐帧更新聊天面 `marginBottom`（键盘高度减底部安全区），包括时间线下拉收起时的交互帧；键盘目标变化时在 JS 线程调用 `prepareLayoutChange`，保留原来的跟随末条与浏览历史位置逻辑；减少动态效果时直接落到目标值。`MessagesScreen.tsx` 删除手写的 `Keyboard.addListener`、`Animated.timing`、Android `Keyboard.metrics()` 测量和 `keyboardBottomInset`，聊天面改为 `Reanimated.View`。`Keyboard.dismiss()` 调用、面板 196–280pt 固定高度和输入框 44–132pt 逻辑未改。
- 未按计划使用 `KeyboardStickyView`：输入栏和面板已在同一个随键盘抬升的聊天面内，改成 sticky 会让面板与键盘互换时的高度处理分成两套。时间线原有 `keyboardDismissMode="interactive"` 现在由交互帧驱动输入栏同步。
- Jest 改用 Reanimated 自带的 `react-native-reanimated/jest/resolver` 和 `setUpTests()`；聊天键盘测试改为驱动 keyboard-controller 的处理函数，另加 `useChatKeyboard` 单测。
- 证据：`./scripts/check-repository.sh` 全部通过（MiaoxunRN Jest 2014 项）；Metro 打包确认 worklet 插件编译了该 hook，App 在 iOS 26.5 模拟器冷启动无报错。真机 iPhone 14 Pro（iOS 17.6.1）安装本地 Debug 构建（替换了 Build 73，连正式 API，JS 由开发 Mac 上的 Metro 提供），用户人工验收通过：键盘抬升、时间线下拉收起时输入栏同步、表情/收藏/更多面板与键盘互换不跳且分类切换不改高度、输入框增高末行不裁切、系统 Send 键发送、末条跟随与浏览历史位置保留、中文候选栏、VoiceOver。模拟器只做了冷启动；PR #16 的 CI Android debug 编译两次均通过。未测外接键盘；Android 未实机运行；不是 TestFlight 构建。

#### 2026-12-02 移动端迁移 P4a 键盘控制器（表单页）

- 基于 P3d 提交 `75ac5e5`，与 P4b 一起经 PR #16 合入 `main`，提交为 `9c47ac3`。
- 10 个表单和面板文件的 `KeyboardAvoidingView` 改为从 `react-native-keyboard-controller` 导入，属性不变；`App.tsx` 在 `GestureHandlerRootView` 内包上 `KeyboardProvider`。键盘控制器依赖 Reanimated，补装 `react-native-reanimated` ~4.8.0 与 `react-native-worklets` ~0.14.1（对应 RN 0.87），`babel.config.js` 末尾加 `react-native-worklets/plugin`，`pod install` 后 `Podfile.lock` 含三个原生库。Jest 使用库自带 mock。
- 顺带清理 P3 遗留的 `AppModals.tsx` 未用导入和一处内联样式，否则 `check-repository.sh` 的 lint 失败；`onNavigateModal` 属性保留，测试依赖它切换弹层。
- 证据：`./scripts/check-repository.sh` 全部通过（MiaoxunRN Jest 162 套件 2016 项）。iOS 26.5 模拟器（iPhone 17）Debug 构建成功，App 冷启动进入消息列表无崩溃。尚未做中文输入法候选栏、外接键盘、VoiceOver 和 11 月 13、17 日键盘遮挡 XCUITest 复跑；未做真机。
- 下一步：P4b，把 `MessagesScreen.tsx` 手写的键盘监听与 `Animated.timing` 底部位移收拢为 `useChatKeyboard`，保持表情、收藏、更多面板固定高度和面板与系统键盘切换不跳动，单独成组提交。

#### 2026-12-01 公开上线差距审计

- 基于 `main` 942f16a 完成[公开上线准备差距审计](../plans/2026-12-01-launch-readiness.md)，覆盖中国大陆合规、内容安全、运维和发布流程，附官方来源与需律师确认的问题。只读源码与 GitHub API，未访问生产、未调用付费服务。
- 主要阻断：中国区模型未备案或登记、无 ICP 与 App 备案、无安全评估、无内容审核与举报拉黑、无隐私政策与同意、AI 内容无标识、无短信实名、未成年人策略缺失、生产不能从 `main` 复现且 `main` 未保护。下一步先启动外部等待最长的模型登记与域名备案，并请律师确认文中 8 个问题。

#### 2026-12-01 分支与工作树整理

- 本地与 GitHub 只保留 `main` 作为发布主线。旧发布分支和远程旧功能分支先打 `archive/*` 标签再删除：`archive/codex/*` 五个、`archive/feat/*` 三个，Build 68 发布准备源码打 `archive/ios-build68-source`。这些标签和下列归档分支只在开发 Mac 本地，未推送。
- Desktop 文件夹原在 `feature/redesign-by-prototype`，落后 `main` 45 个提交、有 375 项未提交修改，已整体提交到本地分支 `archive/desktop-redesign-20261201`。该分支于 2026-12-03 删除，完整历史保存于 `/Users/gary/Backups/miaoxun/archive-desktop-redesign-20261201.bundle`，Desktop 当前为本地 `main` 的分离检出（`e07eef3`）。四个有未提交修改的旧 Codex 工作树同样提交到 `archive/codex-worktree-<id>-20261201` 后移除，另有三个干净工作树直接移除。归档分支的 055 迁移与 `main` 不同，只能按需挑选，不能合并。
- 修复聊天分享 AI 任务卡查询不存在的 `ai_tasks.goal` 列导致 500 的问题，见 PR #11；仓库可见性和 `main` 分支保护需仓库所有者账号设置。

#### 2026-12-01 移动端基础架构迁移计划

- 基于 `main` 的 `942f16a` 写成[迁移计划](../plans/2026-12-01-mobile-foundation-migration.md)，分 P0–P11 阶段，每阶段可单独验收和回滚，不改页面设计。本轮只写文档，未改 App 代码。
- 发现一项发布风险：`main` 没有 SceneDelegate 和 `UIApplicationSceneManifest`，而 Build 73 用 iPhoneOS 27.2 SDK 归档。按 Apple 对 iOS 27 SDK 的要求，这样的包在 iOS 27 设备上可能无法启动。现有模拟器验收都在 iOS 26.5，真机为 iOS 17.6.1，均覆盖不到。下一步先用 iOS 27 模拟器冷启动同源构建确认。如果确认会启动失败，计划里的 P1a 只改 SceneDelegate、AppDelegate 和 Info.plist 三个原生文件，可以叠加进下一个 TestFlight 补丁；RN 0.88 升级和其他迁移阶段都不进入发布补丁，不阻塞当前 Build 73 流程。

#### 2026-12-01 相册对话移图与追加标签

- 聊天可点选一张小站已上传照片，也可选用检索结果中的照片。移图预览展示原归册、目标相册和私密可见性，源限本人私密相册或未归册，目标限另一册本人私密相册。标签预览展示原有、将新增和保存后的标签，保留原标签顺序并去掉重复新增，最多 12 个。一次确认只处理一张照片的一种变更。 [操作范围与合同](../agents/album-change-preview-plan.md)
- 服务端从鉴权引用解析照片与相册，复核用户原文中的目标名或标签。迁移 093 扩展提案表并保留已有改名记录。确认时先锁定涉及的相册，再锁照片，复核授权、可见性、照片归册、版本及提案来源。移动或追加、审计和确认回执同事务，保留文件、说明和视觉索引版本。手动移图和编辑标签也在同一事务写审计。
- 隔离 PostgreSQL 18 共 69 项通过，含真实消息与确认 HTTP 回归 41 项。Node 22 / PostgreSQL 16 专项 17 项通过，全部零跳过，覆盖越权、源或目标变更、并发、审计失败回滚。空库应用 92 份迁移，重复运行新增 0。092 的待确认改名在升级后沿用原快照确认与重放。Build 74 仍对应 `942f16a` 的 90 份迁移，三项新的对话管理与迁移 092–093 留在正式工作树，开关默认关闭。 [真实消息回归](/private/tmp/miaoxun-album-move-tag-http.KKBkuD/specialist-http.log) · [PG18 联合回归](/private/tmp/miaoxun-photo-mutations-pg.i9XWIT/focused-pg18.log) · [PG16 专项](/private/tmp/miaoxun-photo-mutations-pg.i9XWIT/pg16-test.log) · [旧提案升级](/private/tmp/miaoxun-photo-mutations-pg.i9XWIT/valid-upgrade.log)
- 整仓检查通过，RN 163 套 2,034 项。Android API 36 编译并实测确认移图、确认追加标签、取消追加标签与两次重开照片选择页。修复了 Android 复开后已返回照片却不显示的问题。移图、追加各仅写一条审计，取消无业务写入，原图、说明、内容版本和其他照片保持一致。 [整仓日志](/private/tmp/miaoxun-album-move-tag-gate.oEfgc4/check-repository-final.log) · [Android 选图复开](/private/tmp/miaoxun-album-photo-qa.Qq6YN4/android-photo-picker-repeat-2.png) · [Android 确认回执](/private/tmp/miaoxun-album-photo-qa.Qq6YN4/android-db-androidTagsConfirmed.json) · [Android 取消回执](/private/tmp/miaoxun-album-photo-qa.Qq6YN4/android-cancel-database.json)
- iPhone 17 模拟器复测 9 项通过，覆盖点选照片、输入精确目标册名、点选私密目标册、两种操作的预览与确认和取消，以及两次重开选图。修复 Android 复开后列表空白后，用最终布局重新打包复验标签以及重开场景。数据库八个检查点只记录两次确认写入。双端用真实隔离 API、PostgreSQL 与本地模型替身。 [iOS 复验](/private/tmp/miaoxun-album-photo-qa.Qq6YN4/recheck-ios/ios-final-recheck.json)

#### 2026-12-01 Build 74 预检与相册对话管理

- Build 74 从 `942f16a` 生成正式 Bundle、正式 HTTPS 的 iPhoneOS Release 签名归档，核对聊天返回底栏、全屏翻图和妙页语音入口、Hermes 输出及 App 和四个框架 dSYM。Organizer 已用云签名校验通过，时间 16:51:54，0 错误、0 警告。TestFlight 上传待单独确认。 [发布预检与归档](../reviews/2026-12-01-build74-preflight.md)
- 用户选择与 Build 74 同源的完整主线配套。生产只读核对 341 个现行文件和 75 条账本摘要一致。候选包含 API、双 Worker 和前端制品共 376 个文件，补齐 072–086 后为 90 条账本。隔离重放保留既有校验和与合成数据，重跑新增 0。Linux x86-64 用正式候选的 API 和双 Worker 实测就绪 200，停双 Worker 后就绪 503。生产切换窗口和真实付费模型复验待分别确认。 [生产差异与复验范围](../reviews/2026-12-01-build74-preflight.md#生产配套) · [本地配套切换手册](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build74-backend-942f16a.FjlyyJnr/CUTOVER.md>)
- 对话改名已在本地接通。输入完整名称或从「+ → 选择相册」点选本人相册，在原聊天卡核对原名、新名和可见性，再确认或取消。确认时复核权限、消息和相册快照，改名、审计和回执同事务。契约与开放开关分开，默认关闭。此功能及迁移 092 属于后续版本。 [操作范围与合同](../agents/album-change-preview-plan.md)
- 对话改名整仓检查通过，RN 163 套 2,028 项通过。默认后端跑 1,176 项，按环境门控跳过的 PostgreSQL 项不计作通过。独立 PostgreSQL 18 跑过改名、专业会话和手动相册 57 项，Node 22 / PostgreSQL 16 跑过新增 10 项，均零跳过。iPhone 17 模拟器 4 项通过，Android API 36 Debug 构建及模拟器通过选册、系统返回、确认和取消，二楼相册显示确认后的名称。双端隔离数据库确认预览和取消对相册和编辑审计零写入，确认只改一个标题并记一条审计。测试模型走本地替身。 [整仓检查](/private/tmp/miaoxun-album-management-gate.yvMr7h/check-repository.log) · [隔离 PostgreSQL](/private/tmp/miaoxun-album-rename-pg.mhZ4DO/regression.final.log) · [iOS 回执](/private/tmp/miaoxun-album-rename-ios.SSIKs4/final-fixture/rename-ios-verification.json) · [Android 回执](/private/tmp/miaoxun-album-rename-android.9KgV9F/completion.log)
- 已联网核对本地 `main`、`origin/main` 与 GitHub `main` 均为 `942f16aab737fcc7b7611d183a43d53e182098eb`。GitHub API 显示主分支当前没有保护规则。对话改名代码与预检交接留在工作区，暂存区为空。下一项对话管理能力为私密相册移图和追加标签。

#### 2026-12-01 正式工作树接手审查

- 接手时暂存区为空，本地 `main` 比 GitHub `main` 的 `eae185f` 多 5 个提交。复核并保留了 083、085 聊天与恢复候选、两次归档证据和统一相册检索。PR #10 保持开放供原型复现，当前相册对话沿用仓库现有 Agent、Worker 与 Chinese-CLIP 集成。
- 修复后台权限变更漏记审计、资料与权限编辑并发时的目标角色复查、后台登录与账号会话、断网退出和窄屏标题遮挡。权限变更和审计同事务。旧后台在新 API 上实测通过登录、受权限约束的读取及退出。
- 小站手动相册管理实测创建、编辑标题与说明、修改可见性、加图和删除。相册编辑与审计同事务，审计失败回滚，其他账号不能编辑。会话助手当前包含列相册与查询素材，整理、移动、打标签与删除仍待实现可确认的对话写操作。
- 统一 AI Worker 两条队列的本地与 API 就绪条件。视觉检索只有在成功回执已持久化后才能交付。Build 73 相册模型请求超时在本地返回独立错误码和用户提示，同键回放原失败结果。检索 Web 对未知回执沿用原请求键，区分超长查询与待处理。
- 移除单册选择组件、被统一转发入口替代的批量转发面板及已退役的旧检索执行器和专属配置。保留已发布客户端使用的路由、历史结果回读、迁移、账本、撤权清理与费用核销入口。更新 RN 和 Agent 的受影响传递依赖、Compose 回环发布、CocoaPods 资源目标和 CI 回归。
- 整仓检查通过。隔离 PostgreSQL 首轮 65 套 679 项零跳过，相册编辑专项新增 1 项零跳过。iOS 本地 74 制品含底栏修复，双端模拟器完成跨册、双向翻图及返回验证。按本轮最终要求，妙页语音直发以 iOS 模拟器验证，使用本地语音桥替身，真实 API 和隔离数据库各记录一次发送与回复。实体麦克风与系统语音识别留待实际发版验收。
- 生产公网只读检查确认 health、ready、Agent 目录、后台首页均为 200，未登录的后台概览、用户、任务、相册和检索状态均为 401。正式源码能在隔离环境从当时生产冻结制品的 75 份迁移补齐到 90 份，保留原账本与合成账号，重跑新增为零。线上当前发布记录见下文。
- 审查范围、当前能力与本轮验证回执见[接手审查记录](../reviews/2026-12-01-main-takeover.md)。生产部署、真实付费模型调用、TestFlight 上传与生产数据清理需分别授权。

#### 2026-12-01 Build 73 真机反馈排查

- 北京时间 14:22:17，生产相册分派调用在收到 HTTP 响应头前报 `ETIMEDOUT`，数据库有一条失败请求和零检索工作区。四次 503 对应同一条失败消息，日志仅记录一次模型阶段失败且无可确认的模型回执。API、双 Worker、编码器及公网健康检查正常。用同一服务身份后续探测默认线路和 IPv4 均收到未鉴权 HTTPS 响应，IPv6 无路由。原请求是否到达模型服务及模型请求能否稳定完成仍待验证。 [生产脱敏回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build73-return-fix.Lfy1BQ/build73-production-album-incident.json>)
- 本地后端针对相册分派的请求阶段超时返回可读提示和独立错误码，保留原消息。同键复用原失败结果，测试确认只尝试一次模型并且不创建任务。正式源码 90 迁移与部署基线 75 迁移的隔离 PostgreSQL 回归均通过 39 项。正式树整仓检查通过，RN 162 套 2,016 项。补丁已与部署归档比对，本轮无生产写入、付费模型调用或部署。 [后端补丁](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build73-return-fix.Lfy1BQ/album-model-request-timeout.patch>) · [回归回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build73-return-fix.Lfy1BQ/album-model-request-timeout-test.json>) · [整仓检查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build73-return-fix.Lfy1BQ/formal-repository-build73-incident.log>)
- Build 73 的相册发布副本漏带正式树已有的聊天安全区修复。iPhone 17 iOS 26.5 用同一隔离 App 流程实测「讯 → 相册管理会话 → 返回」。原版慢速侧滑的 44 个可测帧中 43 帧上移 34 pt，候选 44 帧均保持原位。顶栏返回和边缘侧滑通过，隔离数据库消息数不变。窄补丁基于最终 Build 73 仅改两处运行代码及一条测试，候选 RN 144 套 1,759 项通过。后续把补丁放入下一次 iOS 发布并复验真机。本轮未上传 TestFlight。 [客户端补丁](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build73-return-fix.Lfy1BQ/build73-return-safe-area.patch>) · [逐帧数据](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build73-return-fix.Lfy1BQ/frame-measurement.json>) · [模拟器验收](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-build73-return-fix.Lfy1BQ/simulator/simulator-receipt.json>)

#### 2026-12-01 妙讯 iOS Build 73 TestFlight 上传

- 用户关闭系统代理后，Organizer 已用 Cloud Managed Apple Distribution 为 1.0（73）云签名。北京时间 13:55:49 校验通过，13:59:59 上传成功，两个回执均为 0 错误、0 警告。上传携带 dSYM，保留构建号 73。 [上传回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/build73-final/build73-testflight-upload.json>)
- App Store Connect 的 Build 73 先显示「正在处理」，随后短暂显示「缺少出口合规证明」，最新复核为「正在测试」，已关联同名的内部及外部 yunzhi 测试组。下一步真机验收聊天内跨册找图、全屏预览和妙页语音直发。 [Build 73](https://appstoreconnect.apple.com/teams/f5083324-f212-4392-ad27-dcbc8402fe74/apps/6783301943/testflight/ios/2fcda171-eb68-475b-80c9-32d67db13162)

#### 2026-12-01 妙讯 iOS Build 73 TestFlight 连接排查

- 用户已授权云签名、Apple 校验及上传 Build 73。最终归档原样复制入 Organizer，严格验签通过。标准校验、分发访问预检和重启 Xcode 后的校验均停在 Apple 账户连接阶段。分发日志记录本机 Xcode 服务断连 4099，系统日志记录经本机代理的 TLS 错误 -1200。Apple 公共端点探测直连及代理均有 HTTP 响应，分发服务的故障原因仍需直连复验。 [尝试回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/build73-final/build73-organizer-attempts.json>)
- Apple 网页构建列表及上传记录最新均为 Build 70。Build 73 云签名、校验、上传尚未完成，Organizer 保留选中的最终归档。下一步让 Apple 分发流量走直连，再复核校验、上传和 Apple 处理状态。 [构建列表](https://appstoreconnect.apple.com/teams/f5083324-f212-4392-ad27-dcbc8402fe74/apps/6783301943/testflight/ios)

#### 2026-12-01 妙讯 iOS Build 73 本地归档

- Xcode 27.2 的 Apple Accounts 已识别开发团队。36 路径相册与妙页语音候选最初归档发现相机用途说明遗漏聊天和小站拍照，已在隔离发布副本恢复 Build 70 和正式工作树现用的文案。新归档为正式 Bundle 1.0（73），iPhoneOS 27.2，最低系统 15.1。本地 Apple Development 深度严格验签通过。 [归档](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/build73-final/MiaoxunRN-1.0.73.xcarchive>) · [单项文案修订](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/build73-final/restore-camera-purpose-copy.patch>)
- 正式 HTTPS、ATS、相机、麦克风、语音识别和照片权限字段与 Build 70 一致。Metro 源摘要匹配已验设备版，归一化构建路径后 Hermes 反汇编一致。包内链接系统 Speech，未发现模拟器替身标记，App 与四个框架的 dSYM UUID 均匹配。Organizer 云分发签名和 Build 73 TestFlight 上传待单独授权，真机语音和跨册检索待验证。 [归档校验](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/build73-final/build73-local-verification.json>)

#### 2026-12-01 相册与妙页语音 iOS TestFlight 预检

- App Store Connect 已登录核对妙讯 iOS 1.0 构建列表及上传记录，最新均为 Build 70。71 和 72 为本地开发归档，下一次用最新 36 路径相册与妙页语音候选准备 1.0（73），归档时覆盖构建号。现有内部测试组启用 Xcode 构建自动分发，当前 0 名测试员。 [构建列表](https://appstoreconnect.apple.com/teams/f5083324-f212-4392-ad27-dcbc8402fe74/apps/6783301943/testflight/ios)
- Apple 端账户角色满足云签名要求。本机 Xcode 的 Apple Accounts 当前提示登录，钥匙串有 3 个有效 Apple Development 身份、0 个 Apple Distribution 身份。需在 Xcode 登录同一开发团队，再验证 Organizer 云签名。本轮未签名、归档或上传。签名归档和 TestFlight 上传待用户确认，Apple 处理通过后再验真机跨册搜索及妙页语音直发。 [Apple 云签名说明](https://developer.apple.com/help/account/certificates/cloud-managed-certificates/)

#### 2026-12-01 相册后端生产切换

- 经明确授权，12:51:25 CST 完成切换并恢复公网流量，生产 API、AI Worker、媒体 Worker 统一运行 `miaoxun-album-chat-compat-091-20261201-frozen`。341 个运行文件摘要匹配，沿用现有 Web 文件与原 PostgreSQL，75 份迁移未变。前两次暂存分别遇到 npm 解包文件归属和生产配置属性校验，均停在开流基线，修正后暂存成功。 [切换日志](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/production-20261201/production-cutover.log>) · [暂存日志](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/production-20261201/production-stage.log>) · [独立复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/deploy-observer-postflight-125233-cst.json>)
- 本次停写备份实际恢复到独立临时库，13 组数据摘要与切换前后均一致，临时库已清除。4 个已授权账号仍保有 18 张原图及 18 条就绪索引。公网 health、ready 和后台首页 200，未登录相册及检索接口 401。编码器和备份定时器正常，未发起额外付费模型调用。新版 iOS 仍待签名与 TestFlight 单独授权。 [备份与覆盖](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/production-20261201/stop-write-and-coverage-receipt.json>) · [传输清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/production-20261201/production-transfer-cleanup.log>)

#### 2026-12-01 相册后端切换准备

- 12:27 CST 线上 341 个文件和 75 份迁移逐项通过，API 和两个 Worker 同版运行、编码器就绪、11 项队列为零。12:15 定时备份成功，12:33 复核已受理、进行中及已交付的新版相册记录均为零。现场只读。 [生产复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/production-readonly-preflight-122739-cst.json>) · [切换基线](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/production-readonly-stage-pins-043351-utc.json>)
- 本地暂存校验 18 项、切换门与故障分支模拟 24 项通过。隔离 PostgreSQL 18 的停写备份恢复核验覆盖 75 份迁移和 13 组数据摘要。采用沿用 Web 制品的相册后端归档，以及远程暂存和具体低峰停流窗口，待用户明确。 [暂存](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/operations/STAGING.md>) · [切换](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/operations/CUTOVER.md>) · [隔离恢复](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/operations/local-stop-write-restore-verification.json>)

#### 2026-12-01 相册 iOS 候选补回妙页语音直发

- 从 Build 70 归档核对语音回调和权限文案，把已提交的对应手势、语音提交和任务卡键盘入口补回 `eae185f` 相册候选。妙页滑到妙管家松手后发送识别文字，点选妙管家在识别自然完成后发送，取消不产生消息。任务卡发送前再核对工作区权限和版本，键盘保留单独草稿。新补丁可在干净基线重放，36 个路径逐项校验。 [源码补丁](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/miaoxun-album-voice-ios-source-eae185f.patch>) · [文件摘要](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/mobile-source-manifest.json>)
- 候选格式、lint、TypeScript 和完整 Jest 144 套 1,758 项通过。首次并发检查遇到超时和一条仍调用旧回调的导航测试，更新该测试后通过复跑。正式工作树整仓检查也通过。无模拟器替身的 iPhoneOS 27.2 unsigned Release 构建通过，麦克风、语音识别说明与 Build 70 归档一致。 [候选回归](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/mobile-jest-complete.log>) · [整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/formal-repository-check.log>) · [设备构建](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/iphoneos-unsigned-build-receipt.json>)
- 专用 iPhone 17 模拟器原地长按松手留在妙页，独立数据库证实发送数为 0。滑到妙管家松手后，截图与隔离数据库确认管家原会话只有一次发送和一条回复。首次 XCTest 因输入框无障碍选择器未命中报失败，纠正后只读复核既有消息通过。点选妙管家通过 XCTest，一次真实点按仅发一条，测试辅助调用现有无障碍动作打开菜单。相册 XCTest 通过，在原回复下回图并打开黑底全屏。三条独立请求各返回 201，语音转写、模型和查询向量使用本地替身，数据库及候选运行路径实际执行。模拟器保留全屏照片。 [iOS 回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/ios-miao-voice-album-ui-receipt.json>) · [取消回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/ios-miao-neutral-cancel-backend-readonly.json>) · [发送截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/02-ios-hold-direct-send.png>) · [后端复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/ios-miao-voice-and-album-backend-readonly.json>) · [全屏截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-voice-release-20261201.tN2POOWi/05-ios-album-black-viewer.png>)

#### 2026-12-01 相册专项发布预检

- 11:37 CST 生产只读复核确认线上 341 个运行文件、75 份 SQL 账本与候选基线一致。API、两个 Worker 及编码器正常，11 项队列计数和新版原位检索记录为 0，最近计划备份成功。隔离 Linux AMD64 验证锁定依赖及原生模块。候选另固化到独立干净 runtime revision `25fa3b7`，341 个文件内容同已验候选。此冻结包沿用在用 Web 前端制品，完整历史源码暂未恢复。采用继承制品的后端发布路径与维护窗口分别核对。 [生产预检](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/production-readonly-preflight.json>) · [制品来源](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/SOURCE-PROVENANCE.md>) · [发布预案](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/backend/ROLLOUT.md>)
- 隔离 API 和 AI Worker 实际以停接配置重启，已入队检索正常结束、原回复及结果保持可读、同键重放维持原回执。新版新请求返回 503，旧版工作区继续可用。线上一旦受理新版检索，优先保留读取和回写能力并暂停受理。 [重启演练](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/admission-pause-process-restart-receipt.json>)
- 精确窄范围源码用 iPhoneOS 27.2 完成 unsigned Release 设备构建。旧 Pod 资源目标使用现有应用最低版本 15.1 的构建参数通过，包内 Bundle、正式 HTTPS、最低系统、ATS 和加密声明与 Build 70 相同。相机、麦克风和语音识别文案存在差异。窄源码的妙页语音打开待确认草稿，Build 70 对应入口含直接发送行为。App Store Connect 可用编号和 Organizer 云分发资格仍待核对。此次没有生产切换、分发签名或上传。 [设备构建](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/iphoneos-unsigned-receipt.json>) · [签名与版本](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-release-preflight-20261201.O6F045I3/ios-signing-and-testflight-history.json>)

#### 2026-12-01 相册对话猫照真实模型复验

- 专用 iPhone 17 iOS 26.5 隔离模拟器使用正式 App、真实 Chinese-CLIP 和 `gpt-6.2-sol`。三条消息在原会话各发送一次，分别返回跨两册的三张猫照、唯一指定照片和一句无匹配提示。精确查询首位命中即达到数量上限。无匹配查询逐张复核三个候选，均判为不匹配。实际模型请求 16 次，完成回执 16 次，16,667 token。仅发送公开猫照与本次合成测试消息。 [题集](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/cases.jsonl>) · [素材来源](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/public-photo-sources.json>) · [模型回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/provider-relay-receipt.json>)
- 横滑保持黑底全屏，关闭返回原会话。结果和原图跨账号访问返回 404，同款外账号图片未混入。聊天无公开任务卡。该模拟器停在无匹配提示，真实模型中继已停止。 [跨册截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/01-cross-album-inline.png>) · [全屏翻图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/03-cross-album-swiped.png>) · [唯一命中](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/04-hard-negative-inline.png>) · [无匹配](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/05-no-match-inline.png>) · [设备回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/ios-simulator-ui-results.json>) · [后端回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/qa-final.json>)
- 发布候选增加明确的相册对话协议。新版相册会话原位交付，旧版继续从工作区查看任务。可暂停新版新请求，已受理任务及历史结果仍可交付和读取。源码在 90 项迁移隔离库上通过 61 项会话与相册接口回归。 [协议与回退](../agents/album-assistant.md) · [回归](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/album-contract-postgres.log>)

#### 2026-12-01 相册对话独立发布候选

- 从 11 月 30 日生产归档抽出相册后端候选，341 个文件中变更 14 个。75 份 SQL 摘要逐项一致，迁移复跑新增 0。隔离 PostgreSQL 候选专项 117 项通过，正式工作树整仓检查通过，RN 162 套 2,016 项。 [后端制品回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-candidate-compat-ios-20261201.SHe3mRVh/backend-candidate/release-receipt.json>) · [整仓检查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-ios-20261201.c70JjL2y/repository-check.log>)
- 同一 75 迁移后端上测试三个独立账号。Build 70 的归档 JS 及资源在模拟器外壳中打开工作区任务卡和照片，正式工作树与窄范围 iOS Release 模拟器构建都在原聊天展示并打开照片。三条测试各发送一次，使用本地编码器及模型替身。本轮未发布。 [兼容验证](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-candidate-compat-ios-20261201.SHe3mRVh/ios-candidate-ui-results.json>) · [三个账号后端复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-candidate-compat-ios-20261201.SHe3mRVh/backend-candidate/compat-three-ios-backend-receipt.json>) · [旧版任务卡](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-candidate-compat-ios-20261201.SHe3mRVh/01-build70-task-card.png>)
- 移动端从已提交基线 `eae185f` 单独生成 22 路径相册补丁，保留原生设置和依赖锁。补丁在干净基线重放并逐文件验摘要，TypeScript、ESLint、格式和完整 Jest 144 套 1,726 项通过。该源码的 iOS Release 模拟器构建通过，第三个独立测试账号单次发送后在聊天里收到正确图片并打开全屏。Build 70 兼容验收使用实际归档字节码。生产部署和客户端签名分发待另行授权。 [移动端补丁](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-candidate-compat-ios-20261201.SHe3mRVh/mobile-source-candidate/miaoxun-album-ios-source-eae185f.patch>) · [完整 Jest](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-candidate-compat-ios-20261201.SHe3mRVh/mobile-source-candidate/jest-full.log>) · [iOS 回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-candidate-compat-ios-20261201.SHe3mRVh/ios-narrow-candidate-ui-results.json>) · [窄范围新版截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-candidate-compat-ios-20261201.SHe3mRVh/06-narrow-inline-photo.png>)

#### 2026-11-30 相册 Agent 对话检索与全屏看图

- 在相册管理会话直接输入图片或视频描述，默认搜索当前账号已上传、已授权检索的素材，包含不同相册和未归册素材。原回复就地更新为图片、无匹配说明或失败提示。新检索的工作区仅供后台执行，聊天里无需选册或打开任务进度。历史任务及历史明确相册引用按原入口读取。 [产品及 API](../agents/album-assistant.md)
- 专用 iPhone 17 iOS 26.5 模拟器通过三次实图查询。红牌查询无匹配，绿牌查询返回正确图，骑行与狗狗查询在同一回复里展示分属两册的两张图。隔离 PostgreSQL、API 和两个 Worker 走正常应用链路，Chinese-CLIP 实际生成 4 条 512 维图片向量并处理三次查询。模型分派、查询解析、画面复核和存储使用回环测试替身。其他账号结果与素材访问返回 404，本人可读的原图与公开样本字节一致。 [命中截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-conversation-ios-20261130.n1n9JKIr/01-inline-cross-album.png>) · [无匹配截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-conversation-ios-20261130.n1n9JKIr/04-inline-no-match.png>) · [隔离回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-conversation-ios-20261130.n1n9JKIr/isolated-gallery-acceptance.json>)
- 检索图片复用聊天查看器，黑底原比例全屏，同一回复内横滑翻页。模拟器确认横图、竖图显示完整，缩放可切换。最终制品的 XCUITest 双向原生触摸均通过，右滑 2/2 到 1/2，左滑回 2/2，全程保持全屏。微信公开资料确认成组聊天媒体支持左右预览。 [滑到首张](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-conversation-ios-20261130.n1n9JKIr/05-gallery-native-swipe-first.png>) · [滑到第二张](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-conversation-ios-20261130.n1n9JKIr/06-gallery-native-swipe-second.png>) · [XCUITest 左滑回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-conversation-ios-20261130.n1n9JKIr/ios-simulator-native-swipe-left.log>) · [微信参考](https://eu.36kr.com/en/p/3849423430128901)
- 整仓检查通过，RN 162 套 2,014 项通过。隔离 PostgreSQL 应用 90 项迁移后通过 181 项回归，另有 11 项公开 DTO 和贡献列表专项通过。代码与验证仍在本地，专用模拟器和本地服务暂留供查看。发布需同步更新 API、AI Task Worker 和配套客户端，真实模型多图与真机待另行复验。 [整仓日志](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-chat-local-20261130.JuyUDZnC/repository-final.log>)

#### 2026-11-30 相册检索公开实拍 iOS 验收

- 基于本地相册提交 `2877335` 的 iPhone 17 iOS 26.5 正式 App 隔离副本，手动从相册管理会话选择包含日月潭骑行、狗和相机的相册。另一册保存同一骑行照片副本。真实 Chinese-CLIP 给 4 条素材建 512 维索引。绿牌查询只返回目标图并全屏加载。红牌查询核验同册 3 张后显示无符合素材。两次均只提交一次，跨册副本未读。 [实图命中](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-real-photo-ios-20261130.WpNObBbv/01-real-photo-positive-fullscreen.png>) · [红牌无匹配](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-real-photo-ios-20261130.WpNObBbv/02-red-sign-no-match.png>) · [后端回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-real-photo-ios-20261130.WpNObBbv/isolated-final-backend-acceptance.json>)
- 独立召回 6 条正例均将正确图排首位，3 条负例均仍有候选。绿牌和红牌的目标相似度分别为 0.459763 与 0.459745，最终结果依赖画面核验。本轮查询解析和画面判断由本地人工标注替身提供，外部模型调用为 0。首次测试替身因中文标点校验失败，修复后使用新隔离库复验。 [召回](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-real-photo-ios-20261130.WpNObBbv/real-photo-independent-recall.json>) · [红绿对照](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-real-photo-ios-20261130.WpNObBbv/red-vs-green-hard-negative-recall.json>) · [素材来源](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-real-photo-ios-20261130.WpNObBbv/public-photo-sources.json>) · [首轮证据](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-real-photo-ios-20261130.WpNObBbv/initial-parser-fixture-failure.json>)
- 模拟器留在正确照片预览页，回环环境暂留。当前版本仍待使用真实 `gpt-6.2-sol` 在同一批多图上复验。上一生产制品的真实模型单图验收和历史 60 图评测见后文。

#### 2026-11-30 相册检索 iOS 无匹配与撤权回归

- iPhone 17 iOS 26.5 正式 App 隔离副本 XCUITest 2/2。选定相册没有匹配时显示「未找到符合目标的可用素材」，撤回检索授权后再次提交显示需先授权。两次均只提交一次且没有结果卡片。暂留专用模拟器和回环环境，方便查看撤权提示。 [iOS 回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-negative-ios-20261130.jFlm8HNo/ios-negative-xcui-acceptance.json>) · [无匹配](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-negative-ios-20261130.jFlm8HNo/01-album-no-match.png>) · [撤权](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-negative-ios-20261130.jFlm8HNo/03-album-revoked.png>)
- 回环 API、双 Worker 和隔离数据库确认撤权后无视觉解析、向量请求、画面核验或素材读取。两张合成原图保留，检索索引已清除。没有真实供应商调用。 [后端回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-negative-ios-20261130.jFlm8HNo/isolated-final-backend-acceptance.json>)
- 相册检索与旧方案退役已整理为独立候选，包含 087–091 迁移。隔离源码整仓检查通过，RN 158 套 1,972 项。候选隔离 PostgreSQL 迁移 12 项及 CLIP HTTP 5 项通过，两项真实编码器用例门控跳过。普通聊天相关改动保留在工作树。 [候选检查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-negative-ios-20261130.jFlm8HNo/local-candidate-check.log>)

#### 2026-11-30 旧相册检索清理后复核

- 16:04 CST 生产只读复核确认活动制品的 341 个文件摘要一致，5 个旧运行模块和 14 项旧专用配置均缺席，API、两个 Worker 和 Chinese-CLIP 编码器正常且重启次数均为 0。公网健康、就绪和后台首页为 200，未认证相册和检索状态为 401。
- 旧图片、旧视频和暂存均为 0，两个清理标记仍有效。四个授权账号保留 18 张原图和 18 条可用新索引，11 项队列为空，13 组数据库摘要与首次清理后相同。54 条费用账本中的 7 笔历史未知费用继续留待单独核对。 [生产只读复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-post-purge-review-20261130.aAkC8XS8/review.json>)
- 正式工作树移除离线旧检索目录、可调用的旧供应商评测和仍留在正式后端的旧派发、1024 维检索及写入路径。旧索引任务安全退队，清理任务可重试，历史结果、费用和撤权清理继续可读或可运行。活动生产制品沿用本节所核验版本。本轮源码未提交和未部署。
- 整仓检查通过，RN 162 套 2,014 项。隔离 PG18 从空库应用 90 项迁移且复跑新增 0，迁移和旧队列退役 12 项、CLIP HTTP 5 项、工作区 6 项、费用清除和核销 2 项通过。两项真实本机编码器用例为门控跳过。隔离数据库已停止。 [整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-post-purge-review-20261130.aAkC8XS8/repository-final.log>) · [迁移](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-post-purge-review-20261130.aAkC8XS8/pg-upgrade-final.log>) · [CLIP HTTP](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-post-purge-review-20261130.aAkC8XS8/pg-clip-http-final.log>) · [工作区](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-post-purge-review-20261130.aAkC8XS8/pg-workspace.log>) · [费用](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-post-purge-review-20261130.aAkC8XS8/pg-cost.log>)
- iPhone 17 iOS 26.5 正式 App 隔离副本 XCUITest 1/1 通过。登录、取消另一个相册、选定目标相册、只提交一次、得到唯一正确图并全屏预览。真实隔离 API、双 Worker 和 PG18，编码、模型及存储走回环替身。模拟器覆盖检索路径，后续旧任务回收改动单独由上述 PostgreSQL 回归验证。模拟器及隔离服务已清理。 [iOS 验收](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-clean-ios-20261130.Y5yP6iQ5/ios-simulator-acceptance.json>) · [后端](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-clean-ios-20261130.Y5yP6iQ5/isolated-backend-acceptance.json>) · [清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-clean-ios-20261130.Y5yP6iQ5/cleanup.json>)

#### 2026-11-30 生产旧相册图片派生索引清除

- 结算凭证用于确认费用。终态未知费用的对账依赖账本、运行、任务、原素材及 UTC 汇总，不读取旧描述、向量或暂存。按账号清理已将终态未知费用改为报告字段，保留旧在途任务、未结预留、未终态未知费用、临时对象和新图片覆盖检查。隔离 PostgreSQL 验证清除后仍可按 090 核销，以及并发重复清理不会重复删除。 [清理规则](../agents/media-retrieval/runbook.md#按账号退役旧图片索引) · [PG](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-legacy-index-cleanup-20261130.YPRwJRpY/legacy-purge-postgres.log>) · [单文件候选验证](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-derived-index-purge-091-20261130.LJB2SOu6/isolated-derived-index-branch-smoke.json>)
- 15:49 CST 生产执行一次受限维护事务。先在同一库回滚预演，再对两个已停派账号提交，删除 5+1 条旧派生记录，旧暂存和旧视频均为 0，两账号标记已清除。保留 18 张原素材、18 张新图片索引、54 条费用账本及其 7 笔未知费用（含当次相关 5 笔）。11 组其余数据库指纹和相关历史运行、任务、事件与诊断指纹一致，迁移仍 75 条。 [预演](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-legacy-index-cleanup-20261130.YPRwJRpY/production-rollback-preview.json>) · [生产清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-legacy-index-cleanup-20261130.YPRwJRpY/production-purge-receipt.json>) · [生产覆盖](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-legacy-index-cleanup-20261130.YPRwJRpY/production-coverage-after.json>)
- 使用单文件候选中的清理实现处理该批数据，活动制品、API、两个 Worker 和编码器未重启或切换。公网就绪正常，临时维护目录已清理。本地通用清理修正在正式工作树，未知费用可继续按独立流程对账。 [生产健康](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-legacy-index-cleanup-20261130.YPRwJRpY/production-health-after.txt>) · [临时清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-legacy-index-cleanup-20261130.YPRwJRpY/production-transfer-cleanup.txt>) · [独立复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-legacy-index-cleanup-20261130.YPRwJRpY/independent-post-purge-receipt.json>)

#### 2026-11-30 旧相册检索配置生产退役

- 15:24 CST 开流，生产运行 `miaoxun-album-legacy-dispatch-retirement-091-20261130`。校验全部 341 个清单文件，5 个旧运行模块已从活动制品移除。API 与两个 Worker 使用新制品，从候选环境移除 13 个旧相册专用变量，清单中的另 1 个原先就不存在。三个进程都确认 14 个变量不存在，共享相册模型和独立 3D 配置仍有效。 [切换日志](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/production-promotion.log>) · [文件](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/production-files-after.json>) · [配置复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/production-environment-after.json>)
- 公网健康、就绪及后台首页均 200，未认证相册列表 401。API、两个 Worker 和编码器正常，启动后无异常重启。检索就绪校验只读数据库并请求本地编码器 ready，备份定时器正常。维护期间同一 PostgreSQL 及 75 条迁移账本在切换前后相同，13 组数据库指纹一致，开流后 11 项队列为空。 [健康](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/production-final-health.txt>) · [索引覆盖](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/promote-after.json>) · [数据库指纹](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/promote-fingerprint-after.json>) · [队列](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/production-queues-after.json>) · [开流后独立复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/independent-post-switch-receipt.json>)
- 切换时 4 个授权账号的新图保持 18/18，6 条旧派生索引处于停派状态。当时的通用清理规则受其中 5 笔未知费用约束，后续清除见上节。原图、历史、账本及回退基线保留。该次上线无真实模型请求或生产 App 单册查询，完整 App 隔离验收见下节。受限传输目录已清理。 [清理记录](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-production-20261130.3qXRGKkd/production-transfer-cleanup.txt>) · [逐笔取证](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/old-fee-followup.md>)

#### 2026-11-30 旧相册检索运行代码退役

- 正式 API、AI Workspace Worker 与媒体 Worker 固定使用 Chinese-CLIP、现有相册模型和显式授权范围。样例去掉旧检索专用百炼、旧模型和维度配置，拒绝启动旧模式。旧供应商、建索引执行器和 B7 检索移出运行制品，集中到离线历史回归目录。保留旧数据清理、费用账本与对账入口。独立 3D 使用的供应商配置维持原用途。 [当前运行说明](../agents/media-retrieval/runbook.md#图片和视频统一检索)
- 切换前的生产只读快照记录同一运行制品、4 个活跃授权账号、18/18 张新图片索引。三个进程仍加载旧相册专用配置。两个已停派账号共有 6 条旧图片派生索引，旧视频、暂存和在途任务均为 0；7 笔未结历史费用中 5 笔触发当时的清理门槛。此处为切换前快照，后续已完成索引清除。此次没有生产写入，原图、历史事件及账本继续保留。 [生产只读回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-review-20261130.w5dMsNOD/production-read-only.json>) · [费用核对清单](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/old-fee-followup.md>)
- 整仓检查通过。隔离 PG18 应用 90 项迁移，复跑新增 0。CLIP HTTP 和工作区 11 项、迁移 PG12 项、旧费用 PG2 项通过。两项独立真实编码器用例本轮未运行。 [整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-review-20261130.w5dMsNOD/repository.log>) · [CLIP 与工作区](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-review-20261130.w5dMsNOD/clip-workspace-postgres.log>) · [迁移](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-review-20261130.w5dMsNOD/migration-postgres.test.log>) · [费用及清理门槛](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-review-20261130.w5dMsNOD/cost-postgres.log>)
- iPhone 17 iOS 26.5 正式 App 回环副本通过 1/1。选择指定相册并提交一次查询，真实 API、双 Worker 和 PG18 创建一个 direct 工作区，返回并全屏展示唯一目标图。编码、模型与存储使用隔离替身，旧建索引任务与旧索引均为 0。首轮替身将相册 Agent 的 `store:false` 要求误用于检索 Responses，修正后在新库复跑通过。隔离进程、模拟器和凭据均已清理。 [App 验收](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-review-20261130.w5dMsNOD/ios-simulator-acceptance.json>) · [后端核验](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-review-20261130.w5dMsNOD/isolated-backend-acceptance.json>) · [清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-retirement-review-20261130.w5dMsNOD/album-simulator-cleanup.json>)
- 从已上线的相册制品派生 341 文件候选。保留生产 75 份 SQL 摘要、旧账对账程序和物理清理门槛，移除五个旧运行模块并核对所有相对导入。解包后 75 条迁移成功且复跑新增 0，生产模式隔离启动的 API 和两 Worker 通过。本地验证及生产切换见上节。 [候选回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-legacy-dispatch-retirement-091-20261130.UKRKbR7U/release-receipt.json>) · [隔离启动](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-legacy-dispatch-retirement-091-20261130.UKRKbR7U/isolated-runtime-smoke.json>) · [候选制品](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-legacy-dispatch-retirement-091-20261130.UKRKbR7U/miaoxun-album-legacy-dispatch-retirement-091-20261130.tar.gz>)

#### 2026-11-30 聊天照片编辑

- 普通私聊及群聊从「+ → 相册 → 照片预览 → 编辑」旋转、拖动裁剪或裁成居中正方形。完成后回到预览并沿用选图顺序，新编辑完成的照片自动勾选。当批原图与编辑互斥。所有编辑都留在此次选图，点发送才进入现有附件流程。取消编辑保留此前确认的版本，重置、取消勾选或退出可释放临时照片。
- React Native 管编辑参数和交互，PhotoKit、MediaStore 处理当前照片的正确显示方向、旋转、裁剪及临时 JPEG。本地最长边 2560 像素、每张 8 MiB。继续使用普通图片上传合同，无新后端接口、数据库迁移或供应商调用。 [操作说明](../../MiaoxunRN/README.md)
- 整仓 RN 162 套 2,014 项通过。定向测试含跨图发送顺序、裁剪、编辑与原图互斥、取消后的临时文件释放及发送前重试。iOS Release 模拟器构建、Android Debug 四 ABI 和 APK v2 验签通过。iPhone 17 iOS 26.5 原生测试覆盖四个旋转方向、带 EXIF 的裁剪、照片权限拒绝和临时文件清理。 [整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-edit-20261130.4QdqKNKw/repository.log>) · [iOS 构建](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-edit-20261130.4QdqKNKw/ios-release.log>) · [iOS 原生](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-edit-20261130.4QdqKNKw/native-edit-result.json>) · [Android 构建](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-edit-20261130.4QdqKNKw/android-debug.log>)
- iPhone 17 iOS 26.5 的独立 RN 测试入口挂载正式界面和 PhotoKit 模块。XCUITest 1/1 通过，覆盖取消、正方形、旋转、自由裁剪、编辑预览、原图互斥，点发送仅交接一次 512×641 JPEG 给本地测试接收器。此轮没有登录或请求后端。专用模拟器已删除。 [界面验收](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-edit-20261130.4QdqKNKw/ios-editor-ui-acceptance.json>) · [裁剪截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-edit-20261130.4QdqKNKw/ios-editor-free-crop.png>)
- 完整 iOS App 复验连接隔离 HTTPS API 和 PostgreSQL，编辑旋转并裁成正方形后仅上传和发送各一次，均 HTTP 201。数据库与收件人鉴权下载均为同一份 480×480 JPEG，像素方向符合预期，未携带源 EXIF 等元数据，未认证读取返回 401。首次脚本误查单图隐藏页码，同一张图只读预览复验通过。隔离服务、模拟器及临时凭据已清理。 [发送与收件](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-edit-20261130.4QdqKNKw/ios-full-app-edited-db-recipient.json>) · [界面验收](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-actual-edit-ui-20261130.nssin8Lg/actual-app-xcui-receipt.json>) · [清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-edit-20261130.4QdqKNKw/ios-full-app-edited-cleanup.json>)
- 改动留在正式工作树。Android 暂无设备运行证据，真机验收继续暂停。此阶段尚未发布。

#### 2026-11-30 普通聊天原图发送

- 普通私聊和群聊的相册网格、全屏预览底部均可勾选「原图」。默认关闭，一次选择共用模式，仍按勾选顺序一次确认。首版支持静态 JPEG，单张至多 8 MiB、2500 万像素。界面提示原图可能附带拍摄位置等信息。Android 10 及以上确认原图发送时请求照片位置元数据权限。原图准备失败可改选或关闭原图，已准备的临时文件会释放。
- 新客户端读取 bootstrap 和 sync 能力并确认设备支持，再显示原图入口。服务端在原鉴权附件 API 校验 JPEG 并写入原字节，回复原图模式与字节数，客户端随后提交消息。幂等、转发、私有下载和撤回沿用现有契约。iOS 保存聊天图片交由 PhotoKit 从原 JPEG 文件导入。 [接口](../api/chat-message-forward.md#图片原图)
- 整仓检查通过，RN 162 套 2,011 项，定向 166 项；隔离 PG18 从空库应用 90 项迁移，复跑新增 0，附件和查找集成 21 项零跳过，含原图字节、同键重放及读权限。iOS Release 模拟器和 Android Debug 四 ABI 构建通过，Android APK v2 签名验证通过。 [整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/repository.log>) · [隔离 PostgreSQL](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/postgres.log>) · [iOS 构建](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/ios-release-final.log>) · [Android 构建](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/android-debug.log>)
- iPhone 17 iOS 26.5 的隔离原生测试验证了 PhotoKit 原图导出、编辑前源文件 SHA、EXIF 方向、格式、字节、像素和授权边界。正式 Swift 保存模块经鉴权回环下载和 PhotoKit 导入后，原文件和保存文件 SHA 相同。测试模拟器及临时环境已清理。 [原图导出](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/native-photokit-original-export-result.json>) · [保存至相册](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/native-photokit-receiver-save-result.json>) · [原生测试清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/native-photokit-cleanup.json>)
- 完整 iOS App 在专用模拟器经隔离 HTTPS API 实际登录、授权、勾选原图并发送一次。发送方只出现一条图片气泡，数据库只有一份新附件及发件和收件两条消息引用。收件账号鉴权下载与设备照片的 227,553 字节和 SHA-256 一致，未登录读取返回 401。首次发送脚本误将单图预览的页数视为可见元素，已对同一条消息做零重发的全屏预览复验，XCUITest 1/1 通过。专用模拟器、回环 API、TLS 代理和隔离数据库已清理。 [完整 App 与收件校验](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/full-app-original-db-recipient.json>) · [App 操作与复验](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/ios-original-send-acceptance.json>) · [隔离环境清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-original-20261130.JFcaWHBp/full-app-original-cleanup.json>)
- 本轮改动在正式工作树，Android 设备和真机验收待补。生产发布尚未进行。照片编辑后续见上节。

#### 2026-11-30 聊天选图按系统相册分组

- 普通私聊和群聊从「+ → 相册」打开全部照片，点顶部可筛选当前授权能读取的本机相册。iOS 由 PhotoKit 返回用户相册及相关智能相册，Android 由 MediaStore 返回可见媒体分组。每册按独立范围分页，切换会丢弃上一范围迟到的结果。跨册勾选仍按点击顺序编号，可从「预览所选」跨册浏览并在一次确认后发送。
- 整仓检查通过，RN 162 套 2,005 项，选图定向 10 项覆盖跨册顺序、分页竞态、失败重试及权限提示。iOS Release 模拟器构建通过。普通 App 的隔离测试副本遇到钥匙串签名错误，改用相同正式选图组件与原生 PhotoKit 模块在 iOS 26.5 模拟器验证两个系统相册、跨册选择及全屏预览。完整聊天页面内的模拟器发送待验。Android Debug 四个 ABI 构建及签名验证通过，Android 权限交互和界面尚无设备证据。 [整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/repository.log>) · [选图回归](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/album-jest.log>) · [iOS 验收](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/ios-simulator-result.json>) · [相册截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/ios-system-album-directory.png>) · [Android 构建](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/android-build.log>) · [测试后端清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/loopback-chat-fixture-cleanup.json>)
- 分组改动留在正式工作树。原图发送和照片编辑的后续工作见上方记录。旧相册索引待核的 5 笔费用仍缺可配对的凭证，取证时间窗和要求已更新。 [旧费用取证清单](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-chat-photo-groups-20261130.tO07GuS1/old-fee-followup.md>)

#### 2026-11-30 相册直接交付生产验收通过

- 12:46 CST 切换至 `miaoxun-album-tool-delivery-091-20261130`。相对上一候选只在 `agent-runtime.js` 加入检索终态直接交付逻辑。API、AI Worker、媒体 Worker 共用 `NEW_API_ALBUM_MODEL=gpt-6.2-sol` 和原服务端模型连接。沿用原 PostgreSQL、75 条迁移账本、现有编码器和客户端。 [发布回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-091-20261130.uR6mGq77/release-receipt.json>) · [切换记录](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-091-20261130.uR6mGq77/production-promotion.log>)
- 专用 iOS QA122 仅提交一次现有公开单图相册查询。打开唯一新工作区，显示该相册的唯一预期图并成功全屏加载。服务端确认一个完成的直接 `media.select` 节点、零协调、五次模型回执含分派，查询解析和画面复核各一笔估算费用。模型回执四笔工作区和一笔分派均确认，最终总结没有派发。 [iOS 验收](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-091-20261130.uR6mGq77/production-ios-acceptance.json>) · [生产回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-091-20261130.uR6mGq77/app-after-result.json>) · [预览截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-091-20261130.uR6mGq77/production-ios-album-preview.png>)
- 生产保留该版本。验收后公网 ready 200、API 与两个 Worker 及编码器均运行、相关队列为零、4 个账号 18/18 张新图索引就绪。6 条旧图片派生索引继续停派，7 笔历史未知账本中有 5 笔直接阻塞旧索引清理。旧索引、原图、回退及审计记录保留。 [运行](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-091-20261130.uR6mGq77/production-final-health.txt>) · [覆盖](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-091-20261130.uR6mGq77/production-coverage-after-app.json>)

#### 2026-11-30 相册任务直接交付隔离复验

- 统一相册 Workspace 在检索工具返回终态后结束模型对话。列相册仍把结果交回模型以便选择搜索范围。命中后由原有执行器验证权限、素材版本和检索来源并生成结果卡片。空结果沿用未找到状态，已派发但未确认的检索调用仍中断且不自动重放。改动只在统一相册工作区的工具路径生效。 [相册调用合同](../agents/album-assistant.md#调用与数据边界)
- 正式工作树整仓检查通过，RN 162 套 2,002 项。定向 90 项通过。隔离 PG18 的 69 项集成覆盖命中、空结果、未知回执、同键重放和来源约束。把同一运行时改动应用到前一生产候选做隔离回放，75 份迁移基线的 69 项集成也全部通过。 [整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-20261130.FtzS4rFB/repository.log>) · [定向](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-20261130.FtzS4rFB/unit.log>) · [PG](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-20261130.FtzS4rFB/postgres.log>) · [候选基线回放](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-20261130.FtzS4rFB/mirror-postgres.log>)
- iOS QA121 隔离验收 1/1。真实 API、两个 Worker、PostgreSQL 18 和本地 Chinese-CLIP，模型 Responses 与存储使用回环测试服务。两张公开图实际建立 512 维索引，只提交一次指定相册查询。检索和预览未读另一册，唯一结果是所选册的预期图，全屏加载成功。仅收到分派、列册、工具、解析和复核五次模型替身回执，总结请求与真实供应商调用均为零。 [后端回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-20261130.FtzS4rFB/isolated-terminal-delivery-receipt.json>) · [iOS 验收](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-20261130.FtzS4rFB/ios-simulator-acceptance.json>) · [清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-tool-delivery-20261130.FtzS4rFB/backend-isolated-cleanup.json>)
- 本轮完成隔离验证，候选未部署。下一步以已核验的生产相册候选为基线，仅叠加终态交付修复形成新制品，再跑一次生产 App 单册验收。生产旧索引清理仍依赖直接影响退役的 5 笔逐调用结算佐证。

#### 2026-11-30 相册模型生产切换、单次验收和回退

- 完成候选暂存及切换，12:15 CST 起生产运行 `miaoxun-album-explicit-model-091-20261130`。候选配置仅追加 `NEW_API_ALBUM_MODEL=gpt-6.2-sol`，API 和两个 Worker 实际加载一致。暂存修正了归档外持久目录创建，切换检查使用 systemd 数字备份时间戳。沿用同一 PostgreSQL 数据库和 75 条原迁移账本，切换前后相册覆盖一致。 [暂存](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-stage.log>) · [切换](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-promotion.log>)
- iOS QA122 选定原有公开单图测试相册，提交一次并打开新任务。分派确认成功，任务里的两轮工具调用、一次查询解析和一次画面复核均收到指定模型回执。独立只读核对确认检索完成事件只返回该册预期的一张图，两笔检索预算均按估算落账。任务最后一轮模型没有可确认回执，任务标记 `WORKSPACE_MODEL_RESULT_UNKNOWN`，图片卡片未交付、全屏预览未执行。最终调用是否计费及未确认原因尚未知。App 显示执行中断，未重试。 [iOS 回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-ios-acceptance.json>) · [数据库回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/app-after-send.json>) · [检索回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-retrieval-receipt.json>)
- 12:18 CST 已在同一数据库回退到 `f20e874`，保留验收回执。公网 ready 200，API、两个 Worker、编码器和备份定时器正常，回退前后覆盖一致，4 个账号仍为 18/18 张新索引。6 条旧图片索引未清理，旧账仍有 7 笔未知，其中 5 笔直接影响清理。专用模拟器已退出、清除临时凭据及运行器并关机。 [回退](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-rollback.log>) · [回退后检查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-restored-check.txt>)
- 下一步评估让新相册任务在成功检索并完成既有权限、来源、索引代次和回执核验后直接生成图片卡片，去掉交付前仅用于总结的一轮模型调用。保留历史中断和未知回执。修复需先在隔离环境复验成功、空结果及未知费用等分支，再准备独立生产候选。

#### 2026-11-30 相册模型生产候选与只读预检

- 由生产 `f20e874` 已校验运行归档派生候选 `miaoxun-album-explicit-model-091-20261130`。产物 344 个运行文件，仅 9 个相册相关后端文件和 1 个环境样例与基线不同。保留现行前端、依赖锁、其他 Agent、数据库和全部 75 份 SQL，生产实际账本逐项匹配。正式工作树协作改动保留。 [制品回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/release-receipt.json>) · [运行包](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/miaoxun-album-explicit-model-091-20261130.tar.gz>)
- 正式工作树整仓检查通过。解包候选定向 106 项、隔离 PostgreSQL 18 集成 38 项零跳过。空库应用 75 份迁移，复跑新增 0。Linux x86_64 与 ARM64 在全新测试目录完成锁定生产依赖安装及原生模块加载。解包候选的 API ready、三项未认证入口 401 和两个 Worker 心跳通过。生产 systemd/Nginx 启停及回退脚本已做本地语法、归档、环境差异校验，尚待实际切换验证。 [定向](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/candidate-unit.log>) · [PG](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/candidate-postgres.log>) · [启动](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/candidate-startup-smoke.txt>) · [切换和回退](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/ops/PLAN.md>)
- 生产只读复核确认现行制品的 342 个清单文件匹配，公网 ready 200，API、两个 Worker 和编码器正常，最近计划备份成功。4 个同意账号的 18 张图均已就绪，预检时相关队列和处理租约为空。既有单册公开样张的有效 Agent 授权、本人检索同意、单图索引及预算已核对。候选未上线，旧 6 条派生索引仍停派。 [运行基线](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-platform.json>) · [覆盖](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-coverage.json>) · [授予状态](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-explicit-model-091-20261130.CeAAE46p/production-fixture-auth-check.json>)
- 候选切换需要一个低流量窗口，只给候选环境新增 `NEW_API_ALBUM_MODEL=gpt-6.2-sol`，短暂停流并重启 API 和两个 Worker。沿用原数据库。切换后通过专用 iOS 模拟器验既有公开单图相册的一次真实 Agent 请求，核对任务单图和全屏预览，失败保留回执并按计划同库回退。

#### 2026-11-30 相册 Agent 真实模型能力验收

- 只读核对生产 API、AI Worker、媒体 Worker 进程已加载同一服务端模型地址和 Key。三个进程都使用 Chinese-CLIP 检索，线上当前制品尚未加载 `NEW_API_ALBUM_MODEL`。本机测试配置无有效凭据。凭据留在服务端，生产配置和运行进程无本轮变更。 [配置核对](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-capability-20261130.qCOY2v1j/running-config-presence.json>)
- 使用当前工作树相册分派、工具运行时和检索适配器，对同一条合成单册查询和一张公开骑行图验收 `gpt-6.2-sol`。独立低权限进程发出 6 次请求，覆盖分派、列册、单册检索工具调用、查询解析、画面复核和工具结果续接。六次均 HTTP 200，模型标识均匹配，合计 8,032 token，命中唯一预期图片。验收未读生产账号、相册、消息或数据库。生产公网 ready 仍是 200。 [真实模型回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-live-capability-20261130.qCOY2v1j/live-capability-receipt.json>)
- 模拟器单册端到端与真实模型能力分别通过。正式候选仍需完成发布范围核对并在生产 App 中验证整条相册 Agent 链路。旧索引清理仍待 5 笔历史调用的逐笔结算佐证，旧适配器与生产回退入口暂留。

#### 2026-11-30 相册 Agent 单册检索模拟器复验

- 正式工作树的本地版本使用真实 API、AI Worker、媒体 Worker、隔离 PostgreSQL 18 和本地 Chinese-CLIP。应用 90 份迁移，同账号两本相册的两张图片均建成 512 维索引。iOS 26.5 QA121 XCUITest 1/1 通过，指定一本相册并发送一次查询，打开唯一工作区任务，结果只有该相册对应的一张图，全屏预览正常。检索及预览没有读取另一本相册或另一账号的素材。 [验收摘要](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-config-simulator-20261130/ios-simulator-acceptance.json>) · [数据库和模型回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-config-simulator-20261130/isolated-end-to-end-receipt.json>) · [预览](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-config-simulator-20261130/ios-album-preview.png>)
- 用不同的测试标识设置默认模型与相册模型。分派 1 次、工作区工具对话 3 轮、查询解析和画面复核各 1 次均命中显式相册模型。接口响应及对象存储使用回环替身，图像由公开骑行样张提供。两个早期尝试分别补齐隔离费用预留及修正替身对无工具终轮的识别，最终使用新的隔离数据库复验。整仓检查通过，RN 162 套 2,002 项通过。专用模拟器、隔离进程、测试数据库及凭据均已清理。 [整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-config-simulator-20261130/repository-check.log>) · [清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-config-simulator-20261130/isolated-cleanup.json>)
- 本地临时 Key 副本已清理。使用服务端共享模型配置的真实能力验收见上方记录。旧图已停派，仍须取得直接阻塞的 5 笔逐调用费用证据后再按账户复核和清理 6 条派生索引。生产应用、旧索引及回退配置无本轮变更。 [模型配置](../agent-model-configuration.md) · [旧检索清理](../agents/media-retrieval/runbook.md#旧检索未知费用人工对账)

#### 2026-11-27 相册模型运维配置与能力验收

- 统一相册 Agent 分派、Workspace 工具对话、CLIP 查询解析与图片或视频帧复核使用显式 `NEW_API_ALBUM_MODEL`。API 地址和 Key 沿用服务端共享配置。运行时代码无固定相册远程模型。缺少合法相册配置时分派在模型派发前返回 `ALBUM_MODEL_NOT_CONFIGURED`，检索就绪显示不可用。成功和失败回执按本次配置的模型核对。普通聊天、常规规划、漫画生图和 3D 继续按既有配置运行。 [模型配置](../agent-model-configuration.md)
- 已验证两个测试模型标识能分别发送和核对回执。整仓检查、97 项定向测试、67 项隔离 PG18 分派与 Workspace 集成、7 项隔离 CLIP HTTP 集成均通过。CLIP 和 FFmpeg 真实运行，并验证图片、视频和混合检索，远程模型调用使用本地替身。没有新增数据库迁移或远程付费请求。 [整仓](</private/tmp/miaoxun-explicit-album-model.7KAlzO6v/repository-final.log>) · [定向测试](</private/tmp/miaoxun-explicit-album-model.7KAlzO6v/unit.log>) · [Workspace](</private/tmp/miaoxun-explicit-album-model.7KAlzO6v/pg.log>) · [图片与视频](</private/tmp/miaoxun-explicit-album-model.7KAlzO6v/encoder-http-final.log>)
- 临时测试网关的连接问题保留作环境记录。下一步使用选定的兼容模型验收分派、函数工具续接、文本解析和画面复核，最后用单册 App 流程验证一张结果。正式配置发布时 API 和两个 Worker 同步加载；换远程模型无需重建已有本地向量。改动在本地工作树，旧索引生产退役仍取决于逐笔费用证据。

#### 2026-11-27 生产主机单次模型传输诊断

- 20:42 CST 经授权在生产主机使用独立 Node 22 进程，读取正在运行的 API 使用的网关配置并降权至同一服务身份。合成请求与 19:19 成功对照的 6,053 字节正文 SHA-256 一致，使用当前诊断适配器，未加载用户聊天或素材，无工具、无重试。唯一一次请求在约 663 毫秒后以 `request / ETIMEDOUT` 结束，Fetch 未交付 HTTP 状态或模型用量，网关是否接收和费用仍未确认。 [脱敏回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/production-host-synthetic-diagnostic.json>)
- 随后的按地址 TLS 检查未发送 HTTP 请求。网关解析出的两个 IPv4 地址均通过证书握手，两个 IPv6 地址均返回 `ENETUNREACH`。Node 默认启用地址族自动选择，单次尝试参数为 250 毫秒。结果将独立合成失败定位到 Fetch 向应用交付响应头前，尚不能确定原 App 同类错误的底层原因或归因于 IPv6。生产版本仍为 `f20e874`，公网就绪 200。后续可先补查主机地址族选择记录或做独立 IPv4 对照。 [地址族诊断](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/gateway-address-family-no-http.json>)

#### 2026-11-27 相册 Agent 641eb73 生产验收及回退

- 经授权 19:57 CST 将 API、AI Worker 和媒体 Worker 切至 `641eb73`。相对生产基线 `f20e874`，归档范围为新增 2 个、修改 3 个后端运行文件。三进程候选工作目录和环境一致，原 PostgreSQL OID、75 份迁移、索引覆盖及旧费用一致。就绪、鉴权、Worker 心跳及编码器检查通过。 [切换回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/promotion.log>)
- QA122 在此前核验过的私有单图相册提交一次公开骑行图的检索。App 收到 `SPECIALIST_MESSAGE_FAILED`（503），分派回执约 627 毫秒。诊断为 `stage=model`、`cause=responses_transport_failed`，没有可确认的 HTTP 状态或模型回执，是否到达上游和实际费用未知。现有归类也覆盖已收响应头后发生的 SSE 读取或 UTF-8 解码错误，因此空状态无法区分请求和读取阶段。零 Workspace、工具、检索和新增检索账本。未重发，专用模拟器已从 App 退出登录、清理临时资料并关机。 [数据库回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/after-submit.json>) · [脱敏诊断](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/failure-diagnostic.json>)
- 20:00 CST 回退到 `f20e874`，沿用同一 PostgreSQL 数据库，保留本次失败回执。公网、本机就绪 200，API、两个 Worker、编码器与备份定时器正常。当前 4 个账号 18/18 张新索引；6 条旧索引继续停派，7 笔旧费用待核实。回退后在同一主机以服务账号验证网关 DNS 和证书 TLS 握手成功，未发送 HTTP 请求。 [回退回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/rollback.log>) · [生产状态](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/final-health.log>) · [连接预检](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/gateway-no-http-preflight.json>)

- 本地新增请求阶段、SSE 读取和 UTF-8 解码的脱敏错误分类；收到 Fetch 响应时保留 HTTP 状态，包括 2xx。不会采集原始请求、响应或底层错误文本。Node 22 和 Node 26 各 71 项定向测试、隔离 PostgreSQL 18 的 67 项集成回归及整仓检查通过。回归验证 HTTP 200 后断流仍对用户返回 503，同键复用失败回执，只发一次模型请求且不创建任务。本轮诊断未部署。 [Node 22](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/diagnostics-unit-node22.log>) · [数据库回归](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/diagnostics-pg.log>) · [整仓检查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/diagnostics-repository.log>)
- 事故复核将 App 接收请求的时间收窄至 19:59:18.567 CST，分派于 19:59:19.212 CST 记为传输失败，App HTTP 503 的服务端耗时为 654 毫秒。网关普通用量日志以 19:19 成功对照的 1377/30 token 回执校准同一令牌。19:58:45–20:00:15 窗内按该令牌查询所有模型和日志类型返回零条；同模型的错误筛选也为零。普通用量页没有可定位到该请求的入口或流终止记录，无法据此确定网关是否接收或是否计费。 [本地时间线](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/incident-timeline-safe.json>) · [网关只读核查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/gateway-usage-lookup-safe.json>)
- Node 22 回环 TLS 使用真实 Fetch 和当前 Responses 适配器复测 302 拒绝、HTTP 200 后套接字断流和无效 UTF-8，三种分别记录请求、流读取和流解码阶段。每种只发一次回环请求，无外部调用。下一步如能取得网关入口或 SSE 记录，按上述时间窗核对；否则可单独授权一次从生产主机独立进程运行的合成分派诊断，保留脱敏传输元数据。 [回环测试](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/production-641eb73/diagnostics-node22-native-loopback.json>)

#### 2026-11-27 相册 Agent 最小修复候选及隔离 iOS 验收

- 以 `07bc62b` 为父提交构建隔离候选 `641eb73`。与此前归档比对，344 个运行文件中仅 Responses 适配器、共享 SSE 解析器和分派服务共 3 个文件变化，其余 341 个逐字节一致。75 份 SQL 逐字节一致，隔离 PostgreSQL 18 UTF-8 空库应用全部 75 份。候选源码整仓检查通过，RN 130 套 1,623 项通过。 [运行包](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/isolated-ios-641eb73/miaoxun-album-responses-no-json-format-091-20261127.tar.gz>) · [归档比对](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/isolated-ios-641eb73/archive-verification.json>) · [候选整仓](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/isolated-ios-641eb73/candidate-repository-check.log>)
- QA121 使用现有的回环构建。真实候选 API、AI 和媒体 Worker、PostgreSQL 18 与本地 Chinese-CLIP 一起运行。网关与 OSS 使用回环 TLS 替身，源图片为公开骑行照片。专用 iOS 模拟器选中本人相册，确认范围并发送一次。真实 Responses 适配器省略 `text.format`，结果为一个完成的直接任务和一个 `media.select` 节点，图片卡片仅含指定相册的一张图片，全屏加载成功。试点账号的两张图片均实际建立 512 维索引，其中另一本相册的同图在本次搜索中未被读取。 [XCUITest](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/isolated-ios-641eb73/simulator-test-summary.json>) · [回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/isolated-ios-641eb73/isolated-end-to-end-receipt.json>) · [任务卡片](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/isolated-ios-641eb73/workspace-result.png>) · [图片预览](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/isolated-ios-641eb73/image-preview.png>) · [图片来源](https://commons.wikimedia.org/wiki/File:People_cycling_on_the_dike_beside_Sun_Moon_Lake.jpg)
- 首次 UI 提交因隔离库没有显式检索预算而停止在画面解析前。配置隔离预算、恢复用于导航的空会话后通过完整复验。最终一次运行分派 1 次，节点中 Agent 工具 3 轮、检索解析和画面复核各 1 轮，证据均来自替身。未产生付费请求。临时库、容器、网关、登录资料和测试运行器已清理，专用模拟器已关机。
- 生产仍为 `f20e874`，三进程 active，公网就绪 200。候选尚未部署。生产中的真实模型工具往返及 App 整链路仍待验。旧索引继续停派，物理清理仍待历史费用逐笔核实。

#### 2026-11-27 相册 Agent 网关合成诊断

- 19:15 CST 经授权在 App 外向生产同一配置的网关发送一次 `gpt-6.2-sol` 流式 Responses 请求。用真实分派指令、虚构对话和相册描述，保留 `store:false`、消息数组和 `text.format=json_object`。请求仅含文本，无用户数据、图片或工具。无重试。 [脱敏回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/synthetic-dispatch-gateway-diagnostic.json>)
- 网关 HTTP 200 建立 SSE，约 1.28 秒后发出 `response.failed`。回执模型匹配，错误码投影为 `other`，未提供用量，实际费用未知。合成请求复现了同类模型阶段失败。现有回执无法定位具体错误码或请求字段。生产公网就绪复核仍为 200，本次未部署、未修改生产数据。
- 19:19 CST 经授权发送一次对照请求，保留同一合成输入和其他网关字段，仅移除 `text.format` 及其空容器。HTTP 200，约 2.56 秒返回 `response.completed`，妙讯分派校验接受 `workspace / media.select`。模型回执匹配，用量 1,407 token。无额外调用或重试。配对单样本支持移除该参数作为兼容修复，具体上游错误及 App 整链路仍待验证。 [对照回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/synthetic-dispatch-gateway-no-text-format.json>)
- 本地相册 Responses 适配器移除 `text.format`。分派指令仍要求 JSON 对象，服务端校验允许的字段和当前能力。新增回归验证带额外字段的成功终态返回 502，同键重放沿用失败回执，只调用一次模型且不创建 Workspace。69 项定向测试、66 项隔离 PostgreSQL 18 回归均通过且零跳过，整仓检查通过。首轮数据库夹具用错编码且并发运行，改为 UTF-8 后串行复跑通过。 [定向验证](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/no-text-format-unit-tests.log>) · [数据库验证](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/no-text-format-pg18-tests.log>) · [整仓检查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/no-text-format-repository-check.log>)
- 该修复后续进入最小候选 `641eb73`，打包和隔离模拟器验收见上方记录。旧图片索引清理仍待可逐笔核实的供应商账单。

#### 2026-11-27 相册 Agent 生产修复复验及回退

- 经授权 18:54 CST 将 API、AI Worker 和媒体 Worker 切至 `07bc62b`，原 75 份迁移、数据库 OID、环境及图片覆盖均一致。生产 health、ready、鉴权、两个 Worker 心跳及编码器就绪通过。 [切换回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/promotion.log>)
- QA122 在同一私有单图相册提交一条独立画面请求。18:56 CST 的分派约 1.2 秒后返回 503，生产持久记录确认已收到 `gpt-6.2-sol` 流式失败终态，但用量缺失，实际费用未知。失败发生在模型阶段，未创建 Workspace、工具节点或检索运行，检索费用账本仍 50。现有诊断把不同供应商终态合并为 `responses_terminal_failure`，不能还原本次具体终态和错误码。未重发，专用模拟器已退出、清理凭据并关闭。 [复验截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/simulator-retest-failure.png>) · [数据库回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/observe.json>) · [失败诊断](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/failure-diagnostic.json>)
- 于 18:58 CST 将运行包回退至 `f20e874`，保持同一 PostgreSQL 数据库和本次失败回执。公网、本机就绪均 200，三进程和编码器正常，备份定时器正常。当前统一图片检索仍为 4 个账号、18/18 张新索引，6 条旧索引、7 笔历史未结费用和停派状态保持。 [回退回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/rollback.log>) · [生产复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/final-health.log>)
- 本地增加固定类别的流式终态、响应状态、错误码和不完整原因诊断，记录模型匹配和总用量可用状态。异常仅投影模型和有效数值用量，日志仅记录脱敏字段。传输和运行时定向测试 70 项通过，隔离 PostgreSQL 18 专业分派与 Workspace 回归 65 项通过，均零跳过。Node 26.5.0 整仓检查全部通过，RN 162 套 2,002 项通过。诊断改动尚未部署。 [定向测试](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/diagnostics-unit-tests.log>) · [数据库回归](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/diagnostics-pg-tests.log>) · [整仓检查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/deploy-retest/diagnostics-repository-check.log>)

#### 2026-11-27 生产相册 Agent 单册验收及模型协议修复候选

- iOS QA122 从正式 RN 工作树构建、签名并装入专用 iPhone 17 模拟器。使用现有单图相册选择入口，确认唯一公开测试图及其 512 维索引，按授权从相册 Agent 对话提交一次明确限定一张图片的画面请求。18:12 CST 写入一条合法选册消息，约 1.3 秒后分派返回 `SPECIALIST_MESSAGE_FAILED`（503），未创建 Workspace、工具节点或检索运行，检索费用账本新增 0。旧分派没有可确认的上游回执，分派是否计费未知。App 显示失败且未自动重发，专用模拟器已退出并清除临时凭据。 [失败截图](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/simulator-failure.png>) · [数据库回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/submission-observation.json>)
- 生产 `f20e874` 相册专业分派仍走共享 `gpt-6.1-sol` 的非流式 Chat Completions，已通过的直连视觉检索走 `gpt-6.2-sol` 流式 Responses。配置与统一切换前一致，生产日志只有通用失败码，无法追溯这次上游拒绝或交接失败的详细原因。此前 6.2 非流式探测曾返回 400，实际流式文本和画面检索单样本已通过。
- 本地仅统一相册模式下的现代专业分派和 Workspace 工具计划改接共享 `gpt-6.2-sol` 流式 Responses。保留权限复验、单轮工具调用校验、超时及无自动重发。新增脱敏分派诊断，并在收到失败终态模型响应时记录可确认的用量。定向测试 69 项和独立 PostgreSQL 专业分派、Workspace、相册范围回归 65 项全通过，流式模型及检索链路使用测试替身。独立候选 `07bc62b` 仅变更 5 个运行文件，75 份 SQL 和其余生产文件字节一致，未部署。生产本机和公网 ready 均 200。 [定向验证](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/responses-local-final.log>) · [数据库验证](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/local-pg-workspace-verify-final.log>) · [候选校验](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/repair-archive-verification.json>)
- 阿里云费用中心最细账单无 Request ID，当前控制台会话没有目标北京业务空间模型审计权限。6 条旧索引的 5 笔阻塞记录仍为 unknown。需有权限的人员提供 10 月 9 日、10 月 19 日、11 月 27 日的逐调用账单证明，前两日需已保留的 SLS 或供应商核实。账本及旧索引保持原状态。 [日期和证据字段](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-agent-simulator-20261127/old-fee-evidence-required.md>)
- 待明确新候选的生产发布范围及单次实测后，验证共享网关的 JSON 分派和实际工具续接，由同一专用模拟器完成单册视觉结果查看。旧供应商物理清理由费用证据推进。

#### 2026-11-27 生产相册检索切换至统一方案

- 经授权于 17:38 CST 切换至 `f20e874`。维护期间停止写入并对 089 备份做独立恢复，校验历史表、序列、结构及旧账本。以受限应用数据库角色在克隆库只应用 090、091，原 73 份迁移摘要一致，复跑零新增，新账本 75 条。旧数据库保留且禁止连接。生产流量于 17:38:47 恢复。 [发布回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-20261127/promotion.log>)
- API、AI Worker、媒体 Worker 同用 `chinese-clip` 和全部当前同意范围，继续复用原固定回环编码器。4 个已同意账号全部激活，18/18 张照片为当前 512 维索引，新增补齐 12 张。已上传视频及旧视频索引均为 0。切换期间检索费用账本总数保持 50，未发起新的远端模型请求。制品的相册分页在公网未经认证返回 401。生产相册 Agent 真实画面端到端、真机及客户端分发待另行验收。 [覆盖回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-20261127/coverage-live.json>) · [服务状态](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-20261127/runtime-status.json>)
- 对有旧图片派生索引的两个账号执行 `quiesce-legacy`，均进入可恢复的 `quiescing`，账号分别有 4 笔和 1 笔未结旧调用。旧在途任务、检索和待清理临时对象均为 0。物理清理门槛未通过，6 条旧图索引仍在，旧暂存 0，用户原图无需处理。第三个账号另有 2 笔 unknown，合计 7 笔。取得可核实供应商账单后使用 090 逐笔对账，再重新核查 `purge-legacy` 条件。 [停派与清理结果](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-20261127/old-image-retirement.log>)
- 切换后生产备份已独立恢复并核验 75 条账本、4 个激活账号、18 张新索引、旧索引和未结账本、2 个旧图停派状态及 090 审计表备份权限。恢复验证库和部署临时文件已清除。公网 health、ready 和后台为 200，API、两个 Worker、编码器均运行且无异常重启，备份定时器已恢复。 [切换后复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/production-20261127/postflight.log>)

#### 2026-11-27 相册检索统一切换候选及旧费用对账

- 生产只读预检确认 4 个当前本人同意账号共 18 张已上传图片，唯一试点已新建 6/6 张，其余 12 张待迁移。2 个账号有已启用相册 Agent 产品授权。全库已上传视频、旧视频正式/暂存索引、关联任务和未结调用均为 0，另有 1 条尚未完成上传的视频。生产仍运行 `e1b31c6` 单账号试点，API、两个 Worker 和编码器正常，公网 health/ready 200。当前全局 6 条旧 ready 段、7 笔旧图描述费用 unknown、0 笔 reserved。新增一笔有 HTTP 400 诊断，七笔均缺供应商可核实结算回执。
- 090 提供受控人工对账 CLI。显式指定单笔账本、获权操作员、工单及供应商账单匹配摘要，在同一事务更新用户和全局 UTC 汇总并记录不可变审计。未核实账单及关联运行凭证持续保留。真实账单未取得，生产 7 笔状态仍为 unknown。 [费用手册](../agents/media-retrieval/runbook.md#旧检索未知费用人工对账) · [隔离对账测试](</private/tmp/miaoxun-cost-reconciliation-verification-zwoa5ze0/postgres-reconciliation.log>)
- 统一模式显式配置 `MEDIA_RETRIEVAL_BACKEND=chinese-clip`、`MEDIA_RETRIEVAL_CLIP_ALL_CONSENTED=true`，清空试点账号名单，保留回环编码器。Worker 对已有和后续本人授权的账号分批登记并索引，当前图片和视频覆盖完整后自动激活。091 使撤权清除后重新同意可以重建，明确运维暂停和早期原因不明的 `rolled-back` 标记保留。产品授权保持独立。本地 PG18 和真实本机 Chinese-CLIP/FFmpeg 专项 6/6，覆盖撤权重建、暂停、鉴权图片/视频/混合搜索和视频定位，远程模型使用测试替身。 [专项验证](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/local-encoder-http.log>)
- 从干净 `e1b31c6` 生成仅相册后端候选 `f20e874`，包含已有相册分页 API、全量同意模式及对账入口。342 个归档文件校验通过，原 73 份迁移和前端制品逐字节一致，新增 090、091，范围排除 072–086 和未发布聊天媒体。隔离 PG18 从生产候选对应 73 项升级为 75 项，复跑零新增，升级前后分别备份恢复并核验账本。旧二进制拒绝升级后的账本，切回旧检索模式优先使用同一新候选配置，退回旧二进制需恢复升级前数据库。 [运行包](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/miaoxun-album-unified-091-20261127.tar.gz>) · [归档核验](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/archive-verification.json>) · [候选专项](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/isolated-candidate-retest.log>)
- 正式树 Node 22 整仓检查通过，RN 162 套 2,002 项、后端 1,214 项通过。修复已有 AI Worker 续租超时测试依赖固定等待的计时竞争，改为等待实际超时回执，续租运行逻辑未改。正式树 `main` 保留在 `f36db21`，原协作修改保留。 [整仓检查](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/repository-check.log>)
- 正式 RN 增加相册 Agent「选择检索相册」单册范围入口，用户可取消或移除引用，澄清时改变范围会新开任务。专用 iOS QA121 从真实隔离 PostgreSQL 读取本人两册，限定其中一册后直接提交专业 Agent，三张同名合成图中仅命中该册的 1 张并全屏打开。只执行一个相册专业节点、零协调轮次和零费用账本。验证使用文件名检索和注入式模型替身，生产画面检索仍需实测。构建后只将等价字重移入 StyleSheet，最终整仓复核通过。隔离 API、数据库及专用模拟器已停止。 [选择相册](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/ios-qa121/scope-picker.png>) · [任务回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/ios-qa121/scope-receipt.json>) · [全屏预览](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-unified-091-20261127/ios-qa121/scope-preview.png>)
- 下一步在明确的维护范围内部署相册后端候选、应用 090–091、核对全部 18 张图片覆盖和生产服务状态，随后观察新方案。只有取得真实供应商账单证据且未结项归零，才能执行获授权的旧图索引物理清理。全库旧视频为零，本轮无需增设按账号旧视频删除动作。生产 Agent 画面端到端、真机和客户端分发仍需各自验证。 [切换手册](../agents/media-retrieval/runbook.md#图片和视频统一检索)

#### 2026-11-27 相册单账号生产检索与 iOS 模拟器验收

- 专用 iPhone 17、iOS 26.5 模拟器运行候选 `e1b31c6` 配套 QA120，通过正式 App 登录、创建仅本人可见相册、选择并上传一张公开测试照片。App 显示相册恰有一张照片，生产数据库确认单图已上传且当前 512 维索引 ready。测试图为 Wikimedia Commons 的日月潭骑行照片，作者 dennis，CC BY-SA 2.0。 [模拟器相册](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/simulator-production-20261127/public-album-preview.png>) · [图片来源](https://commons.wikimedia.org/wiki/File:People_cycling_on_the_dike_beside_Sun_Moon_Lake.jpg) · [数据库覆盖](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/simulator-production-20261127/album-scope.json>)
- 专业 Agent 的添加相册控件当前是本机素材上传，没有已有相册的显式范围选择。相册长按进入妙管家虽有服务端相册范围约束，但会额外处理妙管家会话及调度专业节点。因此本轮用正常用户认证调用 `POST /api/station/media-retrieval/search`，指定唯一测试相册、`kind=image` 和 `limit=1`，提交一次中文查询“蓝天下骑自行车的人”。HTTP 200，12.627 秒，方法 `chinese-clip-image-v1`，精确命中该公开照片，结果归属、图片类型、无视频帧时间均由生产数据库独立验证。数据库运行耗时 12.584 秒，查询解析和画面复核各一次，均为 `estimated`，新检索无 `reserved` 或 `unknown`。精确候选要求共享 Responses 返回 `gpt-6.2-sol`，直连没有持久化 Workspace 逐模型 Token/耗时回执。 [客户端回执](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/simulator-production-20261127/client-retrieval.json>) · [检索账本](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/simulator-production-20261127/retrieval-ledger.json>) · [结果范围](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/simulator-production-20261127/result-scope.json>)
- 生产直接图片检索和 App 相册上传、缩略图展示通过。此次没有提交完整 Agent/Workspace 对话，生产搜索结果卡片和全屏查看仍待验收。相册详情缩略图为不可点按的静态图片，已实际验证。专用 QA 模拟器通过正常退出操作回到空登录页，临时凭据与含凭据的测试产物已移除。试点使用的公开测试相册保留。日常模拟器未变更。
- 试点保留旧服务时上传触发了一笔旧 `image-description` 索引费用 `unknown`，新检索本身两笔费用回执成功。生产当前 1 个 CLIP 激活账号、4 个已启用检索并同意的账号，试点账号 6/6 张新索引 ready，旧索引仍 serving；旧运行任务、运行搜索和待清理对象均为 0，未结旧图片调用 1，全局历史及新增 unknown 共 7，旧就绪段 6。088 可在覆盖完整后停止派发旧图工作，未结费用硬阻止物理 purge。当前没有已 unknown 费用的受支持对账入口，下一阶段需核对供应商真实账单并补受审核的结算机制，补生产 Agent 端到端验收，迁移其他账号及视频，验证回退、备份和观察期，另行授权退役与清理。生产 API 公网与本机、编码器 readiness 均为 200，API、双 Worker、编码器零重启，备份定时器正常。 [退役门槛](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/simulator-production-20261127/retirement-gate.json>) · [服务状态](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/simulator-production-20261127/health.txt>)

#### 2026-11-27 相册单账号生产试点启用

- 按本次明确授权，在低峰将生产由 `b443f02` 切至相册专用候选 `e1b31c6`。已验证 338 个运行文件与 4 个固定权重，锁文件相同，目标机离线 npm 干净安装和原生模块加载通过。只应用 087–089 三份，生产账本 73 条且原 70 条校验和一致，复跑新增 0。最后停写备份已独立恢复、历史表与序列摘要一致，原 071 数据库保留并关闭连接。 [发布证据](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/production-pilot-20261127/promotion-2.log>)
- 独立编码器 systemd 单元正常运行，固定 Linux amd64 Python 3.12 CPU 镜像、非 root、只读文件系统、2 CPU、3 GiB、零 swap、256 PID、仅宿主回环监听 18772。容器以 host 网络服务三个本地进程，未安装系统级出站阻断，未映射端口。三个应用进程均设为 `legacy` 和已授权的唯一试点账号，旧供应商设置保留。已授权账号的 5 张图全部 512 维索引 ready，激活通过，失败 0。账号已有相册 Agent 产品授权，旧图索引状态仍为 serving，四项退役计数归零。 [激活](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/production-pilot-20261127/pilot-activation-2.log>) · [资格和索引](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/production-pilot-20261127/active-admin-gate.json>)
- 首轮发布在候选依赖目录 root-only 权限处停止，未有候选写者启动，071 自动恢复。修正 staged 依赖只读访问并以实际服务身份核验后第二轮成功。首次试点配置维护探测发生在 Nginx reload 尚未收敛，自动恢复 089 旧模式，增加有限轮询后激活成功。 [首次发布恢复](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/production-pilot-20261127/promotion-1.log>) · [试点重试](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/production-pilot-20261127/pilot-activation-2.log>)
- 生产公网 readiness 200，API、AI Worker、媒体 Worker、编码器均 active/running，重启计数 0，备份定时器 active/waiting。新增 089 在线备份已实际恢复，73 条账本、5 个新向量、唯一 active cohort、旧索引未退役和备份角色权限通过，独立后置恢复库与传输目录已清理。前置恢复、旧库与首轮试验数据库保留并全部关闭连接。全局仍有 6 笔历史 unknown 图像描述费用，试点账号未结调用 0，旧就绪记录 6。 [运行状态](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/production-pilot-20261127/postpilot-health.txt>) · [后置恢复](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/production-pilot-20261127/post-pilot-restore.txt>)
- 本阶段完成生产部署及单账号本地索引激活。正式真实检索待该账号所有者在配套客户端提交一次批准的测试图查询；现有相册没有合格单图测试范围，本轮未发起新的真实模型请求。旧检索保持 serving，生产退出或退役待实际业务试点和观察期。未进行 TestFlight 上传或 Git 推送。 [试点总结](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/production-pilot-20261127/result.json>)

#### 2026-11-27 相册编码器原生 x86_64 验收通过

- 经确认在生产主机低峰运行一次 `e1b31c6` 隔离验收。Docker 原生 Linux x86_64，限 2 vCPU、3 GiB、256 PID、最长 420 秒，无外网、无宿主端口、非 root。已校验两份传输归档和 56 个输入，包括 40 个哈希固定 CPU wheel 和四个固定权重。预检只调整了临时脚本的断网判定，容许内核创建但未启用的网卡，确认无非回环路由；另校验零 swap。候选编码器和依赖未改。 [实测日志](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/production-native-run-20261127/production-run.log>)
- 本地模型冷启动 18.05 秒，就绪 HTTP 3.16 毫秒。一张署名公开 JPEG 和中文描述各预热一次、测五次，12 次均得到有限、512 维、L2 归一的向量。五次正式图像耗时 396–442 毫秒，中位 401 毫秒；文本 103–318 毫秒，中位 107 毫秒。全部低于应用的 15 秒门槛。容器峰值含安装和推理共 2909 MiB，距本次 3072 MiB 限额约 163 MiB。以上为单样本串行编码，不包含 API 检索、远程复核或生产并发。 [验收结果](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/production-native-run-20261127/result.json>)
- 26 次生产健康采样均为 HTTP 200，API 与两个 Worker 的 PID、启动时间、重启计数及状态一致，主机可用内存最低 4610 MiB，两个 Worker 心跳最大 5 秒和 28 秒。测试容器、专用镜像标签和临时目录确认已清理，宿主编码器端口无监听，生产版本和迁移账本复核一致。无付费调用、生产部署或索引清理。 [清理](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/production-native-run-20261127/production-cleanup.log>) · [生产复核](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/production-native-run-20261127/production-postflight.txt>)
- 原生编码器性能门槛通过。剩余业务动作是单独授权的生产单账号图片试点，需确定维护窗口和已有同意与产品权限的账号。使用 `legacy` 加该账号名单保留旧链路，先备份，再发布候选、应用 087–089、补齐索引并验证。试点覆盖、服务指标和同版本回退确认后，再单独决定是否退役旧图片索引。

#### 2026-11-27 相册编码器原生 x86_64 预检准备

- 已为 `e1b31c6` 制作原生 x86_64 离线包和专用 Python 3.12 基础镜像。56 个输入摘要、两份传输归档及基础镜像的平台与 OCI 摘要校验通过。包括 40 个哈希固定 CPU wheel、四个固定权重和已署名公开图。4 项夹具验证通过，能拒绝 ARM64 宿主下的 QEMU 运行。原生验收只在目标 host 执行，要求全部图文请求小于应用 15 秒超时。 [预检资料](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/README.md>) · [校验和](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/SHA256SUMS>)
- 当前未发现获准可用的非生产原生 x86_64 主机。生产只读核验确认原生 4 核 amd64、cgroup v2、约 5.9 GiB 可用内存和约 179 GiB 可用磁盘，API ready 200，两个 Worker 正常并有近期心跳。配套 Python 镜像及专用标签尚未加载。如选择生产主机，先明确授权一次断网临时运行，限 2 vCPU、3 GiB 和 420 秒，并确认低峰、现场资源及监控。 [验收范围](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/生产主机临时验收范围.md>) · [主机状态](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/production-health-witness.txt>)
- 一次性 HMAC 只读比对确认生产 API、媒体 Worker、AI 工作区 Worker 的 Responses 地址和 Key 均与此前九次 `gpt-6.2-sol` 成功验收相同。只保留等价结果，未保存凭据、网关地址或 HMAC。本轮未发起付费请求，正式聊模型配置不需因相册检索改动。生产实际推理网络延迟仍待业务试点。 [配置等价核验](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/native-x86-preflight/production-platform-and-credential-equivalence.json>)
- 产出仅为本地离线验收资料与只读核验。生产未传输、加载镜像、运行编码器、部署或清理旧索引。待提供获准的原生测试主机，或明确授权使用上述生产主机临时验证。

#### 2026-11-27 基于线上 071 的相册单账号试点候选

- 找到与生产运行清单一致的干净 Git 源码 `b443f02bab567464c8f02125b80e64c92aded7a1`，树 `3e0433fe352a99f8799bfcc5ca62fe7363f24ea8`。按此基线单独提取 71 条相册变更路径，比较提交 `6924c7d`，再增加一项 Jest 测试夹具修正形成最终候选 `e1b31c64d38a606d022a6d0e674dff8df85a979f`。候选只新增 087–089，排除 072–085 和 086。归档 338 个运行文件与比较提交逐字节相同，校验线上 70 份迁移完全匹配。 [候选包](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/miaoxun-album-071-pilot-e1b31c6.tar.gz>) · [制品核验](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-071-pilot-e1b31c6/archive-verification.json>)
- 旧 `b443f02` 和比较候选的同一导航测试均有 9 个超时。拆开替身 HTTP 后超时仍在，Jest 保留真实 `setImmediate` 后正常。最终候选常规 Node 22 整仓检查全过，RN 130 套 1,623 项、相册定向 27 项。隔离 PG18 从真实迁移摘要对应的 071 起应用三份，复跑零新增，跨实例备份恢复、历史聊天和旧索引摘要、新媒体索引恢复一致。旧 071 二进制拒绝 089 账本。 [整仓](</private/tmp/miaoxun-album-071-pilot.eRH9iR/fixture-derivative-repository.log>) · [恢复演练](</private/tmp/miaoxun-album-071-pilot.eRH9iR/db-recovery/pg18-live-ledger-087-089.log>)
- Linux ARM64 Docker 使用匹配 422 个源码运行文件的本地镜像。配置 `legacy` 加一个已授权试点账号后，试点照片走 Chinese-CLIP，名单外照片及显式视频继续走旧链路，混合检索合并两路。关闭编码器后试点图片返回 503，名单外与旧视频仍 200；同一候选执行账号回退后旧图片恢复，三条旧索引摘要未变。两条模型路径均使用测试替身。隔离容器、数据库卷和模拟器回环桥已关闭。 [单账号激活](</private/tmp/miaoxun-album-single-cohort.8bxjwzzi/output/active.log>) · [故障](</private/tmp/miaoxun-album-single-cohort.8bxjwzzi/output/outage.log>) · [回退](</private/tmp/miaoxun-album-single-cohort.8bxjwzzi/output/rollback.log>)
- iOS QA119 iPhone 17 Simulator 闭环通过。登录隔离 API、打开相册 Agent、提交查询、查看任务、由真实 AI Worker 运行素材选择、打开返回的授权图片。客户端使用本地模型替身；Android ARM64 Debug 构建成功。生产只读核对有一份已发布 0.3.2 相册 Agent 产品版本，试点应选已同意且有该产品授权的账号。 [iOS](</private/tmp/miaoxun-album-client-089.IrIqB2/pilot-ui-workspace.xcresult>) · [Android](</private/tmp/miaoxun-album-client-089.IrIqB2/pilot-android-verify.log>) · [生产发布状态](</private/tmp/miaoxun-production-ro-album-20261127.57hooO/album-catalog-preflight.json>)
- x86_64 编码器的 CPython 3.12、40 个哈希固定 CPU wheel、四个固定权重已在断网 QEMU 验证。公开图和中文文本均返回 512 维单位向量。仿真单图 26.4 秒，高于应用 15 秒超时，不能用作原生 x86 结论。正式启用前需在目标架构实测启动、内存以及图片编码是否在超时内，并确认生产凭据的固定模型 Responses 权限。仅生产目录和账本做只读核查。未执行生产部署、旧数据清理、TestFlight 或付费调用。 [x86 依赖与实测](</private/tmp/miaoxun-clip-x86.FqAOMn77/result.json>)

#### 2026-11-27 相册统一检索生产只读预检与容量测试

- 生产运行 `paired-20261123-b443f02`。公网 health 和 ready 均为 200，API、媒体 Worker、AI 工作区 Worker 均运行，备份 timer 最近一次成功退出。PostgreSQL 18.6、pgvector 0.8.1，线上账本 70 条至 071，无 086；70 个文件与当前运行包及相册候选 `dbc057d` 的 SHA-256 一致。候选从线上升级会应用 072–085 和 087–089 共 17 份，包含聊天和通话改动。本地无 `b443f02` Git 对象，运行包清单和账本比对已完成，Git 祖先关系未核验。 [账本比对](</private/tmp/miaoxun-production-ro-album-20261127.57hooO/deployment-comparison.json>)
- 按线上 70 条账本在隔离 PostgreSQL 18.7 ARM64 重建 071，使用合成旧群聊与媒体数据。跨实例恢复 071 备份后应用全部 17 份，复跑新增 0。历史消息、成员记录和媒体 1024 维索引摘要一致，群主回填及默认关闭的共享已读通过。升级后再次恢复，新 512 维索引与旧数据摘要均一致。旧 071 运行包拒绝新账本。回退检索应在同一 089 制品切换配置并保留旧索引，整库恢复另按停写边界处理。 [迁移与恢复](</private/tmp/miaoxun-album-pilot-071.zhk1wxoo/pg18-live-ledger-recovery.log>)
- 线上目前 4 个已授权检索账号，共 17 张已上传图，6 张已有就绪旧向量，授权视频 0。近 30 天无媒体检索运行，这个窗口内未见未知或未结费用条目。生产三个 systemd 进程确实共享主机网络命名空间，18772 未占用，FFmpeg 和 ffprobe 可用。主机为 x86_64、4 核、约 7.1 GiB 内存，未发现编码器 unit、独立 Python 3.12 环境或权重目录。需准备锁定的 x86 依赖与权重，确认共享主机负载和生产共享凭据的实际 Responses 能力。制品的干净 Compose 模板不会自动共享应用进程网络。 [主机只读核验](</private/tmp/miaoxun-production-ro-album-20261127.57hooO/host-encoder-capacity.txt>)
- 089 在 `legacy` 配置下可按已同意账号试点图片，名单外保留现有检索，试点视频仍走旧链路。全局 `chinese-clip` 会使名单外画面检索不可用，完整图片加视频试点应使用隔离环境或先补按账号路由。已留档 Build 70 的直连接口校验只接受旧方法，实际相册 Agent 入口仍需用试点客户端回归。 [统一检索与回退](../agents/media-retrieval/runbook.md#图片和视频统一检索)
- 断网复跑已有授权公开照片 60 张和查询 36 条。24 条正例首位命中 20，前五和前二十均命中 24。12 条无目标查询都会产生候选，最终误报需另测画面复核。Linux ARM64 4 vCPU 编码器单图 p95 205 毫秒。单账号隔离 PG18 用 10,000 张图、1,000 段视频的合成向量测得混合召回 SQL p95 57.23 毫秒。真实图库分布、远程复核及整条 API 延迟仍待试点验证。 [离线召回](</private/tmp/miaoxun-clip-corpus.3RdRPjbb/report.json>) · [数据库容量](</private/tmp/miaoxun-clip-corpus.3RdRPjbb/pg-scale-report.json>)
- 本轮完成只读生产预检、隔离数据库恢复和离线容量测试。生产预检结论为暂缓启用。下一步先确定 17 份累计迁移的发布范围，再在配套客户端和有限账号范围验收。生产没有部署、迁移、重启或旧数据退役，本轮新增付费调用为零。

#### 2026-11-27 相册统一检索真实模型隔离验收

- 精确候选 `dbc057d` 在 Linux ARM64 Compose、隔离 PostgreSQL 18 和本地 Chinese-CLIP 上验证。测试账号仅有一张公开骑行照片和一段 4 秒合成视频。对象存储为隔离替身，检索解析和画面复核走妙讯现有服务端凭据及真实 `gpt-6.2-sol`。建索引生成一张图及六帧的 512 维向量，建索引未调用远程模型。 [图片来源](https://commons.wikimedia.org/wiki/File:People_cycling_on_the_dike_beside_Sun_Moon_Lake.jpg) · [验收报告](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-089-20261127-dbc057d/real-model-smoke-20261127.json>)
- 鉴权图片、视频和混合检索均是 HTTP 200。图片命中公开图，视频和混合结果均可定位到蓝色画面的 1333 毫秒。三个新请求各耗时 7.150、9.375 和 16.019 秒。同键重放的响应一致，耗时 9–22 毫秒，未新增模型请求或账本条目。 [检索证据](</private/tmp/miaoxun-clip-auth9.sSJRSJ/output/paid-search.jsonl>)
- 真实模型共 9 次请求，3 次解析、6 次复核，达到授权上限。九个回执均报告 `gpt-6.2-sol`，用量合计 7,777 token。应用账本九笔均按预算估算入账，在途、未知和旧检索派发均为零。限额与失败关停由仅转发已批准查询和素材摘要的本地中继验证。隔离容器、网络、数据库卷和临时凭据副本已移除。 [账本](</private/tmp/miaoxun-clip-auth9.sSJRSJ/output/live-verification.json>) · [限额演练](</private/tmp/miaoxun-clip-paid-relay.Pp6nIVEj/offline-tls-verification.log>) · [清理证据](</private/tmp/miaoxun-clip-auth9.sSJRSJ/output/cleanup-verification.log>)
- 小样本验收通过。正式试点前需核对部署基线、迁移 086 账本、三个进程的编码器拓扑、试点账号及客户端。混合检索约 16 秒是一次观测，扩大图库和视频覆盖后还需测命中质量与延迟。生产切换、旧索引删除各自是独立步骤，旧视频清理仍缺按账号停派、结算检查和定向清理入口。

#### 2026-11-27 相册统一检索本地发布候选

- 从正式工作树的 `f36db21` 单独提取 71 个相册相关文件，在隔离 Git 副本提交为 `dbc057d2d57c266c9ef7ddcc25f5b792fb08e9de`。正式主线和未提交的聊天媒体改动保留。候选新增 087–089，归档共 87 份迁移。候选省略聊天迁移 086，目标库已登记 086 时须先构建包含该迁移原文件的候选。目标库账本及部署基线待核对，`f36db21` 自身较本地 `origin/main` 领先四个提交。 [候选源码](</private/tmp/miaoxun-album-rc.0ksx_1kr/source>) · [运行包](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-089-20261127-dbc057d/miaoxun-album-089-20261127-dbc057d.tar.gz>)
- 用正式脚本从干净提交打包。外层 SHA-256、清单 370 个文件及 87 份 SQL 的 Git 内容一致。解包并安装锁定的后端生产依赖后，验证相册 Agent 和 API、媒体 Worker、AI 工作区 Worker 模块可加载。Node 22 整仓检查通过，RN 157 套 1,964 项，评测脚本 10 项，编码器 HTTP 契约 3 项通过。本次移动端证据为候选源码检查与测试。 [校验和](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/miaoxun-album-089-20261127-dbc057d/SHA256SUMS>) · [整仓](</private/tmp/miaoxun-album-rc.0ksx_1kr/repository-check.log>) · [解包加载](</private/tmp/miaoxun-album-rc.0ksx_1kr/archive-smoke.log>)
- 精确候选分别通过 PostgreSQL 16 和 18 的空库 87 份迁移与零新增复跑，以及 085 备份跨实例恢复后增量应用 087–089、升级后再次备份恢复。旧数据摘要及新 512 维图像和视频帧恢复一致，085 迁移器会拒绝升级后的账本。 [PG16](</private/tmp/miaoxun-album-085-release-pg.aj62CI/pg16-commit-recovery.log>) · [PG18](</private/tmp/miaoxun-album-085-release-pg.aj62CI/pg18-commit-recovery.log>)
- 精确候选源码使用项目 Dockerfile，在独立 Linux ARM64 Compose 运行真实 API、两个 Worker、FFmpeg、Chinese-CLIP 和 PG18。替身模型和对象存储通过隔离 TLS 提供。图片、视频、混合搜索、视频定位 1333 毫秒、同键重放通过，新模式旧供应商派发数为零。编码器停机和账号回滚给出明确 503，旧向量保留。三个进程改用同一候选的旧配置后，旧图片、视频检索恢复。再切回新配置后，撤权使三种检索返回 409，清除新向量并保留两件原素材。 [搜索](</private/tmp/miaoxun-clip-candidate-compose.miYFsR/output/search.log>) · [回滚](</private/tmp/miaoxun-clip-candidate-compose.miYFsR/output/rollback.log>) · [旧配置](</private/tmp/miaoxun-clip-candidate-compose.miYFsR/output/legacy.log>)
- 下一步需单独授权用真实共享模型做隔离验证，可先以一张公开图和一段合成视频验证图片、视频、混合及同键重放，三个新请求最多九次模型调用。真实质量、延迟、长视频和大图库覆盖、试点客户端及生产编码器拓扑待验。新模式对名单外账号关闭画面检索，生产试点需隔离流量或核对全部现有使用账号。待生产试点覆盖完整、旧请求和任务结清、回退及备份恢复复核并经过观察期，另行授权按账号清理旧图片。旧视频需补停派、结算检查和定向清理。生产、推送、TestFlight 和付费授权各自独立，本阶段在本地完成。 [切换手册](../agents/media-retrieval/runbook.md#图片和视频统一检索)

#### 2026-11-27 相册统一检索隔离切换演练

- 独立 Linux arm64 Compose 无外部路由，运行正式 API、媒体 Worker、AI 工作区 Worker、真实 Chinese-CLIP 和 PostgreSQL 18，远程模型和对象存储均使用私有 TLS 测试服务。空库应用 88 份迁移，复跑新增 0。正式容器 Dockerfile 构建通过。图片及视频索引重建出一个 512 维图向量和六帧，鉴权图片、视频与混合搜索均成功，命中视频 1.333 秒。确认 401、名单外 503、长描述 422 和同键重放，CLIP 模式下旧模型与非预期请求均为零。 [容器构建](</private/tmp/miaoxun-clip-compose-fixture.C7NHO0/dockerfile-build.log>) · [正式 Dockerfile 镜像搜索](</private/tmp/miaoxun-clip-compose-fixture.C7NHO0/dockerfile-final-search.log>)
- 停掉编码器和模拟连接卡住时，检索返回 503。新增就绪探测 2 秒上限，实测卡住时 API 在约 2.04 秒返回媒体未就绪，HTTP liveness 保持正常。账号回滚停止新检索，保留旧向量。三个进程改用旧配置后，旧图片与视频 API 恢复，随后切回新配置并实测撤权清除全部新向量，保留原图和原视频。旧路径也使用测试响应。 [卡住探测](</private/tmp/miaoxun-clip-compose-fixture.C7NHO0/hung-ready.json>) · [旧路径回退](</private/tmp/miaoxun-clip-compose-fixture.C7NHO0/legacy-search.log>) · [撤权](</private/tmp/miaoxun-clip-compose-fixture.C7NHO0/revocation.log>)
- PG16 和 PG18 分别做 088 备份恢复、增量 089、复跑与升级后备份恢复。旧 1024 维图片、视频、暂存以及任务指纹在迁移前后一致。Node 22 整仓检查、编码器 Python 三项测试、`git diff --check` 通过。 [PG16](</private/tmp/miaoxun-clip-cutover.XoW1keLb/pg16-recovery.log>) · [PG18](</private/tmp/miaoxun-clip-cutover.XoW1keLb/pg18-recovery.log>) · [整仓](</private/tmp/miaoxun-clip-compose-fixture.C7NHO0/repository-final.log>)
- 隔离演练通过，生产尚未切换。本轮无真实付费调用，隔离容器、网络和数据库卷已清理。正式运行包仍需从已提交的干净 Git 树生成，生产拓扑与真实样本复核待验。名单外账号在全局新模式不可用，超 10 分钟或不可索引视频会阻塞账号覆盖。切换或回退同时校验 API、媒体 Worker 和 AI 工作区 Worker 的配置与旧索引覆盖。 [切换手册](../agents/media-retrieval/runbook.md#图片和视频统一检索)

#### 2026-11-27 相册文件名、说明和标签查找

- 相册 Agent 对话和选材工作区已接入素材信息查询。文件名和说明按连续文字匹配，标签按完整值匹配。仅查本人已上传素材，可限制相册和图片或视频类型。查询无需视觉索引或检索模型，仍使用现有相册 Agent 授权，视频结果直接打开完整视频。画面内 OCR 及跨字段、画面与素材信息联合匹配待定。 [相册合同](../agents/album-assistant.md#调用与数据边界)
- 查询沿用单次调用和幂等。聊天结果回放与工作区交付校验当前素材版本、相册、授权代次和服务端记录的查询方式。编辑、移动、删除或撤权使旧结果失效。Agent 通用运行事件不返回这些素材结果或私有版本快照。
- 隔离 PG16、PG18 各过 6 组查询与锁检查。PG18 的 Agent 工具、现有视觉用例及工作区验证共 49 项全通过，覆盖三种字段、相册和类型限制、原样匹配特殊字符、伪造查询方式、撤权及零检索费用记录。88 份迁移复跑新增 0 份。本阶段无需数据库迁移、模型调用或生产变更。 [工作区和工具测试](</private/tmp/miaoxun-album-metadata.ALVYlt/final-metadata-tools.tap>) · [数据库检验](</private/tmp/miaoxun-clip-089.YNZ2Ywuk/metadata-repository-pg18.log>)
- Node 22 整仓检查通过，RN 161 套 1,994 项通过，确认按标签找到的视频显示匹配原因及普通视频标签。iOS Simulator Debug 构建通过，未进行设备 UI 验收。隔离数据库已停止。 [整仓检查](</private/tmp/miaoxun-metadata-final.h06bXv/repository.log>) · [iOS 构建](</private/tmp/miaoxun-metadata-ios.b8iORD/ios-build.log>)
- 下一阶段在接近生产的隔离环境验收统一检索部署、重建和真实模型复核效果，再决定生产试点及清理顺序。

#### 2026-11-27 相册图片和视频统一检索

- 正式 API 与 Worker 增加 `MEDIA_RETRIEVAL_BACKEND=chinese-clip` 模式，仍按账号名单和授权启用。图片与视频帧使用本机 512 维向量，共用 `gpt-6.2-sol` 做查询解析和画面复核。仅视频、仅图片、混合三种查询均可走该模式，命中视频保留帧时间。旧供应商凭据在此模式可留空，旧建索引队列不再消费，清理任务仍工作。漫画生图和 3D 使用各自配置。 [运行手册](../agents/media-retrieval/runbook.md#图片和视频统一检索)
- 089 增加独立视频索引，每段视频最多六帧，召回每段最多两帧。提交结果时复核 owner、相册、授权代次、素材版本及帧时间。独立 PG16 与 PG18 验证升级、复跑、并发领取、原子写入、撤权、删除及旧数据准确保留。 [数据库演练](</private/tmp/miaoxun-clip-089.YNZ2Ywuk/run.sh>)
- Node 22 的真实鉴权 HTTP、Worker、FFmpeg、Chinese-CLIP 和 PostgreSQL 集成 4 项全通过。合成视频实际定位到蓝色帧，实测混合搜索、同键重放、删除与撤权。远程模型使用流式替身。另用空旧凭据验证实际进程默认装配、心跳隔离和管理概览，首次授权失败可事务回滚。 Node 22 整仓检查通过，RN 161 套 1,993 项通过。隔离编码器和数据库均已停止。 [集成测试](</private/tmp/miaoxun-clip-video-e2e.8VUDPn/results.tap>) · [整仓](</private/tmp/miaoxun-clip-video-final.TX73g0/repository.log>) · [默认装配](</private/tmp/miaoxun-clip-video-config.sq0sfL/default-wiring.log>) · [授权事务](</private/tmp/miaoxun-clip-album-consent.1keMfRFy/consent-smoke.log>)
- 生产尚未切换或清理。现有 Compose 下编码器拓扑仍待验证，可用独立 systemd 示例在同一主机回环运行。长视频、大图库、真实模型复核准确率及延迟仍待验。精确标题、标签、身份或 OCR 的旧检索语义未迁移。

#### 2026-11-27 相册图片召回扩容与旧索引退役

- 已启用试点账号的图片路径召回上限从 5 提到 20。逐张读取和复核，达到请求结果数即停。未指定类型时合并新图片与既有视频，纯图片相册跳过旧模型，显式视频继续走原路径。RN 已识别两种新增的检索方法。含精确文字、身份或 OCR 条件的图片及混合请求仍返回无法验证。
- 088 迁移支持先按账号停派旧图片任务和调用，再独立清理旧图片正式、暂存索引。停派后仍有在途任务、未确认费用或临时对象待清理时拒绝删除。可在清理前恢复旧派发并显式回退。清理后的新上传经正式接口进入 512 维 Worker，不再进旧图片队列。移除试点配置也不会重新跑旧图片。保留原文件、视频、其他账号、运行记录和费用账本。默认不退役，应用迁移不删除数据。 [操作手册](../agents/media-retrieval/runbook.md#按账号停止和清理旧图片索引)
- 隔离 PostgreSQL 087→088 只应用一项，复跑零项，旧数据摘要一致。真实 Worker、回环编码器、鉴权和 PostgreSQL 跑通，远程模型使用流式替身。Node 22 专项 27 项通过，覆盖第 6 张找到后停止、混合搜索、长描述、授权、停派、清理范围与视频回归。公开样本 60 张、24 条正例，真实编码召回前 5 和前 20 均为 24/24。第 6 张用确定性排序用例验证。 [定向测试](</private/tmp/miaoxun-clip-retirement-final.HuyzsE/results.tap>) · [上传到新索引](</private/tmp/miaoxun-clip-retirement-upload.Hhq2EK/final-results.tap>) · [数据库退役证据](</private/tmp/miaoxun-clip-087-check/retirement-verification.log>) · [公开样本召回](</private/tmp/miaoxun-clip-top20.F7hmhK/recall.json>)
- Node 22 整仓检查与 `git diff --check` 通过，RN 161 套 1,992 项通过。iOS Simulator Debug 编译成功，移动端契约由 Jest 验证。隔离数据库和回环编码器已停止，本轮无付费调用、生产变更或设备 UI 验收。 [整仓日志](</private/tmp/miaoxun-clip-retire-quality.tT1sU5/repository.log>) · [iOS 编译](</private/tmp/miaoxun-clip-ios.IuaGck/ios-build.log>)
- 停派和清理只在隔离测试账号执行。生产启用前需确认 OCR/精确文字产品取舍、编码器部署方式、备份恢复、独立图库质量和串行复核的最坏延迟。扩大候选池不会直接减少响应时间。在 20 张范围内没有复核命中时只表示本次候选未命中。

#### 2026-11-27 相册 512 维图片路径接入与隔离验证

- 正式 API 和媒体 Worker 已接入默认关闭的账号试点。迁移 087 新增独立图片索引。Worker 用本机 Chinese-CLIP 生成 512 维向量，显式图片查询用现有服务端凭据调用 `gpt-6.2-sol` 做解析和逐图复核。只对列入试点、完成重建且已启用的账号路由。重建中明确不可用，长描述返回 422，视频和未限定类型的查询继续使用现有路径。 [试点运行手册](../agents/media-retrieval/runbook.md#512-维图片检索试点)
- PostgreSQL 18 从 086 升至 087 只应用一项，复跑新增零项，原文件记录、旧 1024 维索引、暂存行和任务摘要一致。另有 7 项数据库检查覆盖并发领取、租约恢复、图片与相册范围、素材变更、撤权、删除和回退。 [数据库验证](</private/tmp/miaoxun-clip-087-check/verification.log>)
- 真实 Worker、回环编码器、PostgreSQL 和鉴权 API 跑通公开图片入库及搜索。超长描述实测返回 422，相册移动后同键回放移除已移出的图片，回退后新请求可再次使用原图片索引。远程模型使用流式测试响应，原图使用本地公开文件。PostgreSQL 与 Provider 定向 20 项全部通过，Node 22 整仓检查与空白检查通过。隔离实例已停止。 [定向验证](</private/tmp/miaoxun-clip-combined.YhEUzA/results.tap>) · [整仓检查](</private/tmp/miaoxun-clip-formal-gate.JJZCBV/repository.log>)
- 现有索引和旧路径继续保留。上线前需以独立样本验收相关性，核对长尾请求、较大相册和并发压力，并验证 API 与 Worker 的编码器部署方式。旧图片检索退役前须确认图片路径已切换且无旧图片调用，并保留视频、未限定类型和精确文字检索的可用路径。

#### 2026-11-27 相册图片索引重建与性能续验

- PostgreSQL 18 / pgvector 从空库应用正式 85 项迁移至 086，复跑新增 0 项。现行检索、权限、工作区专项 86 项和真实 Express + PostgreSQL 历史结果 10 项 HTTP 断言通过。独立临时表演练 512 维图片索引中断续跑、召回范围、原图版本变化、撤权和删除，切回时旧 1024 维摘要一致，旧图片和视频查询正常。双索引用合成向量，暂未接正式 API/Worker。 [验收记录](</Users/gary/.codex/visualizations/2026/11/26/01a2172a-b067-7c61-aeba-a1ec66cc0069/pr10-validation/verification.md>)
- 断网 Linux arm64 容器按 4 vCPU、3 GiB 运行真实 Chinese-CLIP，60 张图均生成 512 维单位向量。单图编码 p95 305.5 ms，进程内存峰值约 1.85 GiB。现行搜索接收 240 字符，编码器最多 64 token，72 字自然描述实测返回 422，正式接入需明确处理。
- 用上轮真实调用耗时重放，双并发模拟的解析加复核 p95 为 11.40 秒，串行重放为 18.21 秒。9 项并发回归和 52 项现行搜索边界专项通过。本轮无付费调用。上线前仍需正式图片 API/Worker、重建与回退、长描述处理、真实并发及独立样本质量验收。旧图片和视频路径均保留。

#### 2026-11-27 相册检索单 Key 真实图片评测

- 对 60 张冻结公开图执行 10 道题。本机 Chinese-CLIP 召回，`gpt-6.2-sol` 通过流式 Responses 解析和逐图复核。5 道正例召回首位 3/5、前三 5/5，复核后全部只返回预期目标图。5 道负例全部正常核验后为空，覆盖错误颜色、数量与方位，零执行失败和未知回执。
- 外部请求共 60 次，其中查询解析 10 次、复核 50 次，返回总用量 82,468 token，实际费用待账单。单题 p95 18.4 秒，逐图复核阶段 p95 15.7 秒。本次通过小样功能诊断，正式切换前需验证延迟和更大独立样本。 [真实评测报告](</Users/gary/.codex/visualizations/2026/11/26/01a2172a-b067-7c61-aeba-a1ec66cc0069/pr10-paired/live-candidate.et1L0U/report.json>)
- 未运行旧方案同题对照、未切换正式图片 Provider 或索引。退役旧图片路径前，先验证正式 API/Worker 和 512 维索引重建、授权撤回、删除与回退，再核对旧图片调用清零。现有视频检索继续走原路径。

#### 2026-11-27 相册检索单 Key 评测

- 已有 Key 的 `gpt-6.2-sol` 通过流式 Responses 真实能力检查，查询 JSON 合同有效，同一张公开图通过绿牌查询并拒绝红牌查询。评测已支持同一个模型解析与复核，Chinese-CLIP 本机计算向量。目录发现未列出现行基线的图文向量型号。
- 候选单组最多 60 次请求，完整对照仍需现行基线索引模型。本轮完成小样能力验证和适配。单 Key 流程用 60 次替身调用通过，Node 22 定向 87 项、整仓校验通过。正式 Agent、漫画生图和检索运行时仍使用部署配置。 [评测方式](../../tools/chinese-clip-evaluation/README.md#单-key-候选评测)

#### 2026-11-27 相册检索同题对照准备

- 冻结 60 张公开图和 10 道题，其中正例与负例各 5。两组使用同样的图像字节和解析结果，前五名合并后复用画面复核。派发上限为百炼 170 次、文本解析 10 次，真实费用按对应评测账号用量。运行器写入用量和盲审结果，未知结果直接停止。
- 评测配置预检未找到可用专用凭据，未派发真实外部请求。同一批素材经真实本机 Chinese-CLIP 预检通过。等收到百炼及文本解析的评测配置和额度，再跑真实同题比对；正式 Provider 及索引待对比后决定。 [运行说明](../../tools/chinese-clip-evaluation/README.md#同题对照)
- 模型路由复核确认普通对话和相册查询解析共用 `NEW_API_MODEL`，Agent 规划可显式配置模型或继承同一文本模型。漫画日记的分派与分镜仍用文本路由，确认后由独立生图 Provider 出图。相册画面复核与图文向量沿用独立模型合同。Node 22 本机路由、漫画出图、消息 AI 与配对工具专项 103 项通过。模型调用使用替身，现有评测配置在本机仍不可用。 [模型路由](../agent-model-configuration.md)

#### 2026-11-27 PR #10 相册检索原型复审及候选评测

- 原型复审发现模型加载阻塞时退出会一直等待。修订后最多等待索引线程 1 秒，线程终止前仍持有相册锁。旧版 LAN 任务应从其原工作目录停止。修订补丁应用到固定 PR 基线的隔离副本，18 项定向通过。GitHub PR 保持原提交，既有聊天媒体修改保留。
- 仓库新增 [Chinese-CLIP 本机评测工具](../../tools/chinese-clip-evaluation/README.md)。固定权重离线推理，接口仅监听回环。60 张公开照片的 24 条正例首位 20/24、前五 24/24，12 条无目标题均返候选。现有相册工具合同复测覆盖找到、空结果和复核前撤权。分类与画面判断使用固定测试输入，真实模型只运行 Chinese-CLIP。
- 独立 PG18/pgvector 验证 512 维、账号和相册范围、撤权、旧索引代次与错误维度。数据库为合成实验表。正式 Provider 和索引未切换。下次先用同图同题运行真实现行 Provider 并人工盲审最终结果，再决定正式适配及索引迁移。真实付费调用、远端变更、生产部署及设备验收未发生。

#### 2026-11-26 聊天应用内相册、跨消息翻图与地图选点

- **相册。** 普通私聊和群聊从「+ → 相册」打开按时间分页的照片网格。iOS 用 PhotoKit，Android 用 MediaStore，有限授权仅显示已允许的照片，拒绝后可进入系统设置。最多选择六张，按顺序编号，黑底预览可滑动、改单张选择及从缩略图切换。点「发送（N）」才导出有大小限制的私有临时照片，经原认证附件上传及消息接口写入 PostgreSQL。取消不上传，照片准备失败保留选择，上传失败沿用原请求键和恢复界面。相册分组、原图发送及编辑仍待做。Android 若通过 Google Play 分发，仍需核对照片读取权限声明。 [相册操作](../../MiaoxunRN/README.md)
- **跨消息查看。** 普通聊天照片和消息工具的「查看大图」进入同一黑底查看器，定位到点中的照片，按发送顺序向两侧翻页，退出保留原聊天位置。认证 `GET /api/threads/:threadId/messages/images` 用账号可见的消息副本、真实附件与历史版本分页。撤回、删除和清空使图片失效。翻页或下载失败可重试，保存按当前附件和系统相册权限执行。迁移 086 添加部分索引，配套 API 经 bootstrap 和 sync 声明能力。 [接口与迁移](../api/chat-message-search.md#会话图片浏览)
- **地图和位置。** 在普通聊天「+ → 位置」打开确认页，使用系统定位初始化。地图启用后可拖动图钉选点、缩放、回到当前位置，或搜索附近地点。认证地图接口获取可用状态、图块和搜索结果，只有发送确认才通过原附件接口存储所选坐标和地址。上游未配置或失败有明确提示，可返回原聊天或发送当前位置。地图和附近地点配置分别显式启用，调用外部服务需要独立授权。 [位置合同和配置](../api/chat-message-forward.md#位置消息)
- **Agent 拍照。** Agent 从「+ → 拍摄」使用同一 iOS 全屏相机及 Android 设备相机。确认照片后走认证 `/api/station/media-assets` 上传链路，返回私有素材引用，用户确认发送聊天草稿后才由原有 Agent 权限链处理。取消不上传，失败不添加素材引用，过期拍摄结果清理临时文件，保留文字及回复草稿。无新 Worker。
- **本地验证。** Node 22 整仓检查和 `git diff --check` 通过，RN 161 套 1,990 项，后端 1,194 项通过、488 项按环境门控跳过。隔离 PG18 应用 85 项迁移，复跑 0，086 索引有效。认证搜索、图片和附件专项 20/20。地图和搜索用本地替身测试。iOS Simulator Debug 与 Android Debug 构建通过。 [整仓](</private/tmp/miaoxun-chat-media-followup.cLR8JU/repository-final.log>) · [数据库集成](</private/tmp/miaoxun-chat-media-followup.cLR8JU/postgres-integration.log>) · [iOS 构建](</private/tmp/miaoxun-chat-media-followup.cLR8JU/ios-build-final.log>) · [Android 构建](</private/tmp/miaoxun-chat-media-followup.cLR8JU/android-final.log>)
- **验证边界。** iOS 26.5 的 375pt 独立模拟器连接回环 API 和合成账号，最终 XCUITest 2 项通过，覆盖跨图组翻页、全屏相册授权、选两张预览再取消、重新单选发送，以及地图未配置时的提示和取消。实际截图修正了预览的空白区。API 每次成功发送只新增一条消息和一次附件上传，取消没有写入。实体相机、受限相册的实际系统交互、Android 模拟器界面、真机手感及实际地图供应商均待验。改动留在本地工作树，远端 Repository Quality 10 个成功 job 仍对应原基线 `eae185f`。 [隔离模拟器](</private/tmp/miaoxun-chat-media-followup.cLR8JU/sim-verified.xcresult>) · [预览截图](</private/tmp/miaoxun-chat-media-followup.cLR8JU/sim-verified-artifacts/album-preview.png>) · [发送复核](</private/tmp/miaoxun-chat-media-followup.cLR8JU/simulator-final-api.log>) · [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-26 普通聊天拍照、发图、长按与位置反馈

- **拍照和相册。** 普通私聊及群聊从「+ → 拍摄」打开相机。iOS 通过 AVFoundation 调用设备摄像头，支持切换镜头、预览、重拍，点绿色勾直接发送。Android 从设备相机确认照片后直接发送。iOS「+ → 相册」改为全屏系统选择器，最多六张，系统选图完成后直发。共用认证附件上传及消息接口和 PostgreSQL，原有好友、群成员及禁言限制继续生效。关闭相机或相册不上传，原文字和引用草稿保留。上传失败保留照片和原上传键，消息提交失败从原气泡重试。iOS 临时照片在发送确认、替换、丢弃或会话失效后清理，无 Worker 变更。 [移动端入口](../../MiaoxunRN/README.md) · [微信入口说明](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=1208117b2mai141125i7rrur&opcode=2&plat=android&t=help_center/w_topic_detail)
- **图片查看和消息工具。** 图片按比例或网格展示，点开黑底全屏，同一条消息内可翻页、缩放或退出到原聊天。加载失败可重试。图片、语音与文字统一长按时长，进入「妙讯工具 → 更多」后在原消息旁展示横向工具栏。语音波形长按不改变播放位置。普通聊天文字和语音统一圆角及收发对齐。图片工具保留所选附件 ID，保存使用认证内容下载和平台相册权限，从聊天工具保存后留在聊天。保存失败显示错误。给妙管家读图仍走原消息权限和用户确认，查看、退出及长按本身不触发模型调用。 [消息和附件操作](../../MiaoxunRN/README.md)
- **位置。** 发送方从「+ → 位置」请求系统定位，在确认页调用认证 `POST /api/location/resolve` 查询地名和地址。查询失败显示「重查地址」及「仅发送地图位置」，取消不写附件或消息，迟到结果丢弃。发送后可选名称和地址随坐标写入 PostgreSQL 附件 JSON，认证消息和转发展示相同内容，无新迁移或 Worker。接收方点卡片打开系统地图，无需向妙讯授予定位权限。历史坐标记录保留地图入口。未调用真实地理编码供应商。 [位置合同](../api/chat-message-forward.md#位置消息)
- **验证。** Node 22 下 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过。RN 157 套 1,969 项通过，后端 1,190 项通过、488 项按环境门控跳过。单独建立回环 PostgreSQL 18 库并应用 84 项迁移，认证附件集成 9/9，覆盖地址投影、重试冲突、历史坐标、收件和转发。iOS Simulator Debug 及 Android Debug 构建通过，未运行本轮模拟器或实体设备界面。用户已暂停 QA119 真机验收，实体相机、权限、触感、读屏、导航及真实地图应用均待验。 [整仓](</private/tmp/miaoxun-wechat-repository.JbnfNe/repository-verified.log>) · [PostgreSQL](</private/tmp/miaoxun-location-pg.Vp0kz3/final-test.tap>) · [iOS 构建](</private/tmp/miaoxun-chat-camera-ios.dEUCtb/ios-build-final.log>) · [Android 构建](</private/tmp/miaoxun-wechat-repository.JbnfNe/android-debug.log>)
- **剩余范围。** 相册网格与选择按钮仍由操作系统提供，微信式应用内相册及预览选图待做。图片查看可翻同条消息内的照片，会话全部图片滑动仍待做。位置支持当前定位，地图内挑点和搜索附近地点仍待做。Agent 拍照仍走素材引用链路和现有系统拍摄界面。改动保留在正式工作树的本地 `main`，最新远端 Repository Quality 的 10 个 job 均成功，对应 `eae185f`。本轮未推送、部署或上传 TestFlight。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-26 固化 085 发布候选与恢复演练

- **候选范围。** 本地提交 `735eaa14a208e2d5adb84d415967941b55301c3a`，源码树 `3d3020fa8b817fefad5a6928797a905069d35e3b`，固化 62 个变更路径，涵盖群成员禁言、聊天资料和输入栏、Agent 素材与草稿、窄屏转发及群聊回执。固化前修复回执视口的时序问题，共享确认后按消息保持连续可见 350 毫秒才提交，移出视口、切会话或历史窗口均取消等待。 [群回执合同](../api/chat-group-message-receipts.md) · [回归前复现](</private/tmp/miaoxun-085-review.FltJag/jest.log>)
- **后端制品。** Node 22 使用正式打包器从干净提交构建，API、后台、头像站、部署模板共 358 项与归档清单逐字节核验。归档 SHA-256 `cb675108c28f8a853f269f730c8192fad8cbd3604e2be31733ee0c00ff75d1f3`。Linux arm64 非 root 运行归档，PostgreSQL 18.7 与 16.15 各应用 84 项、复跑 0。API 拒绝未认证回执，任一个 Worker 停止时 readiness 从 200 变为 503，恢复后 200，liveness 保持 200。源码生产 Dockerfile 构建后通过断网、缺数据库时拒绝就绪检查。 [运行包](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/085-20261126-735eaa14/miaoxun-085-20261126-735eaa14.tar.gz>) · [归档核验](</private/tmp/miaoxun-085-candidate.OCF5Vy/archive-verified.log>) · [PG18](</private/tmp/miaoxun-085-candidate.OCF5Vy/runtime-pg18.log>) · [PG16](</private/tmp/miaoxun-085-candidate.OCF5Vy/runtime-pg16.log>) · [源码镜像](</private/tmp/miaoxun-085-candidate.OCF5Vy/production-image.log>)
- **升级恢复。** 从有历史、附件和群成员的 083 归档恢复，依次应用 084、085 各一项，复跑 0。旧消息、文件和同步标记保留，旧消息不生成回执。将 085 备份恢复到独立集群，核对 10 份业务及账本指纹、6 项行数和 1,395 条约束。PostgreSQL 对一个等价 CHECK 作语法规范化，审批以同归档独立恢复为准。缺约束审批拒绝切换，原库保持可读，随后实跑切换及回退。旧游标 409、外人游标 400、匿名 401，新游标只收到该条新消息一次。恢复后群聊及禁言 65 项、回执 10 项通过，Linux PG16 新库 10 项通过。 [跨集群](</private/tmp/miaoxun-085-db-drill.uO9Dlw/candidate-mac-completion.log>) · [恢复 HTTP](</private/tmp/miaoxun-085-db-drill.uO9Dlw/target-http.log>) · [回退演练](</private/tmp/miaoxun-085-db-drill.uO9Dlw/offline-switchover.log>) · [恢复操作](../database-recovery-owner-guide.md)
- **干净安装与浏览器。** 从同一提交导出源码，以 Node 22 执行 7 套锁文件 `npm ci`。首轮整仓有 1 项 RN 用例触及 5 秒超时，定向复跑 109 项通过，原样整仓复跑 157 套 1,960 项通过，`git diff --check` 通过。后台 5 条浏览器流程、头像站 30 项通过，使用本地 API 替身。后台仍有构建分包大小告警，入口 JS gzip 451 kB。 [首轮](</private/tmp/miaoxun-085-candidate.OCF5Vy/quality-clean.log>) · [定向复跑](</private/tmp/miaoxun-085-candidate.OCF5Vy/clean-jest-focused-retry.log>) · [整仓复跑](</private/tmp/miaoxun-085-candidate.OCF5Vy/quality-clean-retry.log>) · [浏览器](</private/tmp/miaoxun-085-candidate.OCF5Vy/browser>)
- **移动端。** 同提交 iOS 1.0（72）正式 Bundle 的本地 Release 归档采用 Apple Development 签名，严格验签、Hermes 和 5 份 dSYM UUID 均核对。iPhone 17 与 Pixel 7 独立 QA118 在新建回环 API/Pg 085 验证登录、送达、共享已读和关闭撤回。Android 正式 Debug 通过，独立 Release QA APK 已验签。首轮 iOS 测试脚本曾指向旧隔离 API，修正端口后通过。QA API、数据库已停止，模拟器包需搭配隔离服务启动。 [iOS 归档](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/085-20261126-735eaa14/MiaoxunRN-1.0.72.xcarchive.zip>) · [iOS 验签](</private/tmp/miaoxun-085-mobile.GIVlf3/ios-archive-verify.log>) · [iOS QA](</private/tmp/miaoxun-085-mobile.GIVlf3/ios-085-qa-final.xcresult>) · [Android QA](</private/tmp/miaoxun-085-mobile.GIVlf3/android-085-qa.log>) · [制品校验和](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/085-20261126-735eaa14/SHA256SUMS>)
- **发布判断。** 本地候选和隔离功能验收通过。GitHub 最新成功的 10 个 job 属于 `eae185f`，本候选尚无远端运行。生产 HTTPS health 和 ready 只读预检为 200，公开 readiness 响应只含数据库检查，不能用于判断本候选或两个生产 Worker 状态。TestFlight 交接记录仍为 Build 70。iOS 分发需要 Apple Distribution 签名和 App Store Connect 核对，Android 正式 Release 缺发布签名。实体 iPhone 14 Pro 已配对，Android 只发现模拟器。发布前需针对正式 API 及迁移账本复核停写、备份恢复、两个 Worker 和移动端签名，实体音频、相机、读屏和手势走独立验收。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310) · [Android 签名检查](</private/tmp/miaoxun-085-mobile.GIVlf3/android-formal-release-signing.log>)

#### 2026-11-26 群聊送达与共享已读回执

- **入口与权限。** 讯页群聊中，发送者只在自己的发件下方看到送达人数和共享已读人数。群成员可从「聊天设置 → 本群共享已读状态」开启或关闭本群披露，默认关闭。设置说明小群可能通过人数推断。群主和管理员沿用相同权限，不能查看其他人的发件回执或代开共享。个人未读游标及群公告确认继续独立。 [回执合同](../api/chat-group-message-receipts.md) · [发送者界面](</private/tmp/miaoxun-group-receipts.hbZUX9/ios-sender-counts.png>) · [隐私设置](</private/tmp/miaoxun-group-receipts.hbZUX9/recipient-consent-default-off.png>)
- **API、数据与错误。** `/api/threads/:threadId/group-message-receipts/` 下提供查询、确认和版本化偏好。085 在 PostgreSQL 按账号归并送达、记录发送时原始分母，回执只关联有效的原发件和收件副本，普通发送和转发共用。已读使用当前共享版本，撤销或退群即取消该成员的共享已读，延迟旧 ACK 无法恢复。旧消息保留原状态，数据库不生成历史回执。设置冲突刷新后重试，进出会话或遮挡会暂停确认，查询失败显示同步错误。无需 Worker 或第三方服务。 [查询计划](</private/tmp/miaoxun-group-receipts-explain.x8dOPQ/status.log>)
- **隔离数据库与质量。** PostgreSQL 18 全新库和有真实合成聊天数据的 084 升级库各通过 10 项专项，均零跳过。升级新增 1 项，重复迁移新增 0，旧消息及同步标记保持。Linux Node 22 加 PostgreSQL 16 复现新 CI job 同样通过 10 项。私聊回执、群聊、附件、批量删除相邻测试通过 101 项。模拟 50 人群、25,000 份消息副本时，50 个发件状态查询使用专用索引，执行约 5.2 毫秒。整仓通过，RN 157 套 1,959 项，回执相关定向 43 项。 [全新库](</private/tmp/miaoxun-group-receipts-pg.nn8QPd/fresh-http-final-locks.tap>) · [升级库](</private/tmp/miaoxun-group-receipts-pg.nn8QPd/upgrade-http-final-locks.tap>) · [PG16](</private/tmp/miaoxun-group-receipts-pg.nn8QPd/pg16-ci-http-final.tap>) · [相邻回归](</private/tmp/miaoxun-group-receipts.hbZUX9/pg-adjacent.log>) · [整仓](</private/tmp/miaoxun-group-receipts.hbZUX9/repository-final.log>)
- **模拟器与发布。** iPhone 17 与 Pixel 7 独立 QA117 连接回环 API 和 085。iOS 发送者看到从零确认到送达、共享已读和撤回的变化，驱动收件端使用认证接口。Android 真实收件端开启聊天、开启共享、收到新消息并关闭共享，分别验证送达、可见已读和撤回。Android 另验已开启共享的账号冷启动后打开群聊，未滚动也能确认首屏新消息。首次偏好晚于可见事件由定向测试验证，只有权威偏好确认后继续可见才提交。实体设备、生产和新 TestFlight 待独立验证。远端 Repository Quality 成功覆盖 `eae185f`，本轮改动与新增 CI job 留在本地，TestFlight 分发版为 70。 [iOS](</private/tmp/miaoxun-group-receipts.hbZUX9/ios-117.xcresult>) · [Android](</private/tmp/miaoxun-group-receipts.hbZUX9/android-117.log>) · [Android 冷启动](</private/tmp/miaoxun-group-receipts.hbZUX9/android-cold-start.log>) · [RN 定向](</private/tmp/miaoxun-group-receipts-rn-final.log>) · [远端](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-26 私聊、群聊与 Agent 组合走查

- **普通聊天。** 相册选择后直接发图，取消选择保留原文字和引用，拍照使用系统相机，确认使用照片后进入妙讯发送预览。保留失败附件和原幂等键，可按实际失败项重试。打开聊天设置或切换键盘、表情、更多、语音模式保留草稿。消息长按进入「妙讯工具」，经横向菜单使用回复、单条删除或多选。取消多选删除或转发保持原选择。删除只影响当前账号的记录，合并转发返回真实目标回执。 [Android 群聊与跨账号相册核验](</private/tmp/miaoxun-android-walkthrough.uSfg16/standard.log>) · [相册接收](</private/tmp/miaoxun-android-walkthrough.uSfg16/gallery-api.log>)
- **修复。** 转发页搜索固定在顶部，消息预览、转发方式和会话列表共享滚动区域。可用空间极小的消息横栏保留文字和独立「其他」入口。Agent 准备图片、文件或位置时显示处理状态并阻止提前发送，成功才加入引用或草稿。取消和失败保留原草稿，位置只返回文字时正常追加。独立 Agent 草稿及引用在同一登录会话内可恢复，任务贡献视图和其权限入口各自隔离，旧请求不能将迟到的素材绑定到新聊天。已被服务端接收的素材仍按原规则保存在用户小站。
- **接口与权限。** 沿用认证后的 `/api/threads/:threadId/messages`、附件、删除、转发与 `/api/station/media-assets` 合同。群成员资格、会话归属和素材权限由后端判定，保留显式拒绝、取消无消息、局部失败可重试的结果。无新增迁移或 Worker。本轮 Agent 隔离账号使用真实本地素材存储和本地发布合同夹具，验证引用及草稿。模型服务和付费供应商未调用。 [转发及删除合同](../api/chat-message-forward.md)
- **本地与数据库。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 通过，React Native 156 套 1,952 项通过。全新隔离 PostgreSQL 18 应用至 084，聊天附件、群聊、批量删除合计 91 项通过，零跳过。覆盖附件访问边界、幂等重试、转发回滚、批量删除等。菜单与转发定向 132 项，Agent 与输入定向 283 项通过。 [整仓日志](</private/tmp/miaoxun-chat-combined.433wqW/check-repository-final.log>) · [数据库回归](</private/tmp/miaoxun-chat-combined.433wqW/pg-combined.log>) · [转发回归](</private/tmp/miaoxun-menu-round.60WYHX/regression-after.log>) · [输入回归](</private/tmp/miaoxun-combo-media-final-focused.log>)
- **模拟器和发布。** iPhone 17 QA115 验证站内素材引用与 Agent 草稿恢复、私聊回复和键盘/面板切换、设置返回。QA114 实际使用 iOS 系统选图，取消不发消息，选图直接发送，图片可打开全屏。iOS 模拟器相机返回明确不可用。Pixel 7 QA115 验证普通消息菜单与取消、Agent 原生选图及草稿恢复、系统拍照确认与 App 返回取消、真实录音草稿丢弃后恢复键盘文字。全程使用隔离 API，真机音频、系统打断、读屏和生产待按发布范围验证，TestFlight 仍为 Build 70。 [iOS QA115](</private/tmp/miaoxun-chat-combined.433wqW/ios-115.xcresult>) · [iOS 选图](</private/tmp/miaoxun-chat-combined.433wqW/ios-final.xcresult>) · [Android Agent](</private/tmp/miaoxun-android-walkthrough.uSfg16/qa115-agent.log>) · [Android 相机和录音](</private/tmp/miaoxun-android-walkthrough.uSfg16/qa115-camera-voice.log>)

- **窄屏与下一项。** Pixel 7 调至 332dp、字体 1.6 倍后，点击「其他」仍可进入删除和转发。转发页键盘开启时搜索仍可输入，符合结果的会话可点击并进入确认。下一项为群聊送达与成员已读，先确认披露对象和同账号多设备合并规则。 [窄屏交互](</private/tmp/miaoxun-android-walkthrough.uSfg16/qa115-narrow-search.log>) · [键盘开启截图](</private/tmp/miaoxun-android-walkthrough.uSfg16/qa115-narrow-search-ime.png>)

#### 2026-11-26 群聊资料、设置及输入栏版式

- **群聊资料和设置。** 群资料首屏预览四个成员头像，名字在头像下方。人数更多时进入完整名单。群公告、群内昵称、入群和退出使用分隔行，群公告摘要最多两行，点开可看全文。聊天设置改用同一行样式。应用设置的主页展示和 AI 界面偏好默认收起，复杂的实际调整预览保留独立边界。小站资料默认显示昵称、签名，地区和职业资料按需展开。群资料和小站编辑使用平铺字段并保留保存、返回、取消及错误结果。
- **输入栏。** 语音切换和右侧更多保留独立触区，表情纳入输入区域，正文 16 点，编辑区在 44 至 132 点范围内增高，上限后原生滚动。保留系统键盘发送、面板发送、语音和草稿。普通群聊、私聊和 Agent 会话共用输入栏，工具可用范围沿用各会话合同。
- **合同和参照。** 本轮调整 React Native 布局。群管理、通知免打扰、资料和可见性沿用已认证 API 与原权限，数据库及 Worker 无变更。微信帮助核对群管理和聊天右下角入口，Signal iOS 核对设置分组、有限成员预览及文本区比例，Telegram Android 核对将表情放进输入区域的结构。QQ 公开截图可用范围限于能看到的会话界面。 [微信帮助](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=1208117b2mai141125j63i6j&opcode=2&plat=android&lang=zh_TW&t=help_center/w_topic_detail) · [Signal 群聊设置](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/src/ViewControllers/ThreadSettings/ConversationSettingsViewController%2BContents.swift#L931-L1007) · [Telegram 输入栏](https://github.com/DrKLO/Telegram/blob/21f7d109da6ab3506c9e9577f98c6a38771ab335/TMessagesProj/src/main/java/org/telegram/ui/Components/ChatActivityEnterView.java#L2734-L2789) · [QQ 上架页](https://apps.apple.com/cn/app/qq/id444934666)
- **本地质量。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 通过，React Native 156 套共 1,947 项通过。Backend 1,190 项通过、487 项按环境门控跳过。设置、资料与聊天设置定向 30 项，输入栏和消息交互定向 212 项，群聊资料定向 10 项。 [整仓日志](</private/tmp/miaoxun-ui-layout.1GZNgN/repository.log>)
- **模拟器与发布。** QA113 在 iPhone 17 和窄屏 iPhone SE（iOS 26.5）验证长文换行、键盘与更多面板切换、打开聊天设置后保留草稿、群成员首屏可点以及群资料编辑返回后保留已存值。iPhone 17 另验应用设置展开、小站资料折叠，以及群管理禁言的取消、提交、解除。Pixel 7（API 36）验证输入触区、长文、草稿、普通成员视图及原生键盘发送，隔离 API 收到一次新消息。读屏、触觉和实体设备仍待对应验证。此次改动保留在本地工作树，TestFlight 分发版为 70。 [iPhone 17](</private/tmp/miaoxun-ui-layout.1GZNgN/ios-layout-final.xcresult>) · [iPhone SE](</private/tmp/miaoxun-ui-layout.1GZNgN/ios-layout-se.xcresult>) · [Android](</private/tmp/miaoxun-ui-layout.1GZNgN/android-layout-final.log>) · [群聊资料](</private/tmp/miaoxun-ui-layout.1GZNgN/ios-group-info.png>) · [长文输入](</private/tmp/miaoxun-ui-layout.1GZNgN/ios-keyboard.png>) · [应用设置](</private/tmp/miaoxun-ui-layout.1GZNgN/ios-app-settings.png>) · [小站资料编辑](</private/tmp/miaoxun-ui-layout.1GZNgN/ios-station-edit.png>)

#### 2026-11-26 群成员临时禁言

- **入口、权限与状态。** 讯页进入群聊，在「聊天设置 → 群聊资料 → 成员」选择 10 分钟、1 小时、24 小时或 7 天并确认，也可单独确认解除。取消无写入。群主可管理管理员和普通成员，管理员可管理普通成员，自己和群主受保护。成员端在输入区显示截止时间，保留回复与草稿，仍可读历史、收消息与操作个人设置。解除或到期恢复输入。 [群管理合同](../api/chat-group-management.md#群成员禁言)
- **接口与数据。** 认证后的 `PATCH /api/chat-groups/:groupId/members/:userId/mute` 要求当前群版本。状态过期返回 409 并刷新资料，操作者须重新确认。本人和具备权限的管理者可见截止时间。新消息、转入该群的单条及合并转发、附件上传由服务端拒绝，返回 403 `GROUP_MEMBER_MUTED` 和当前截止时间与群版本。已提交的同键重放有效。084 将状态写入 PostgreSQL 群成员记录，离群或成为群主时清除。群管理先锁定受影响会话再刷新同步时间，避免转让群主遇到长锁等待时漏同步。复用 WebSocket 和增量同步，无新增 Worker。
- **数据库验证。** 隔离 PostgreSQL 18 上，全新 084 的群聊、输入状态及附件生命周期共 80 项通过。保留已有成员、会话与消息的 083 升级后，65 项群聊 HTTP 和 6 项 WebSocket 通过，均无跳过。升级新增 1 项，复跑 0 项。还原旧刷新函数可复现锁等待后的同步缺口。 [全新库](</private/tmp/miaoxun-group-mute-sync-lock.pMPSCN/regression.log>) · [旧函数复现](</private/tmp/miaoxun-group-mute-sync-lock.pMPSCN/prior-sync-lock.log>) · [升级](</private/tmp/miaoxun-group-mute-pg.zhCXZw/final-upgrade-fixture.log>) · [升级库群聊](</private/tmp/miaoxun-group-mute-pg.zhCXZw/final-upgrade-group-chat.log>) · [升级库实时](</private/tmp/miaoxun-group-mute-pg.zhCXZw/final-upgrade-chat-typing.log>)
- **模拟器验证。** 独立 QA112 包连接回环 API、最终版 084 数据库和隔离账号。iPhone 17（iOS 26.5）验证群主从成员资料取消、确认禁言、读取截止时间和解除，成员发送 HTTP 从 403 恢复到 201。Pixel 7（API 36）验证在线成员实时收到禁言和解除，历史与新来消息仍可见，恢复后可从输入框发出原草稿，群主会话可读到。React Native 定向回归覆盖旧回复聚焦清除及草稿、引用保留。 [iOS 结果](</private/tmp/miaoxun-group-mute-native.7zBfEG/ios-mute-112.xcresult>) · [Android 结果](</private/tmp/miaoxun-group-mute-native.7zBfEG/android-mute-112.log>)
- **整仓验证。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过。React Native 156 套共 1,945 项通过，Backend 1,190 项通过、487 项按环境门控跳过。禁言、线程同步和输入状态的数据库用例按上述隔离库结果验收。 [整仓日志](</private/tmp/miaoxun-group-mute-native.7zBfEG/check-repository-112.log>)
- **发布与待办。** 功能在本地和隔离模拟器验收。实体设备的触觉、读屏及系统音频仍待对应专项验证。远端 Repository Quality 的 10 个 job 全部通过，覆盖 `eae185f`。本轮改动留在本地工作树。现有 iOS 71 归档使用 083，TestFlight 分发版为 70，生产状态待发布时按 084 的 API 和数据库配套切换。群送达和成员已读披露另按多设备和隐私合同排期。 [远端运行](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-26 固化 083 候选与本地正式制品

- **审查与源码。** `b6be9781e043e72c2934a0965023d630b9ec500b` 固化累计 228 个变更路径，运行时 Git 树 `a5c1d205f3f5e268fb46947a57d3478bf8397675`。修复游标恢复时未发或失败消息丢失重试入口，以及旧历史请求同版本晚回覆盖权威窗口的问题。只为仍可写且历史版本相同的会话保留本地发送状态、附件和幂等键，服务器已接收的按消息请求键去重。iOS 权限描述同步实际聊天位置、相册、相机和语音用途。服务端归档与之前验证的 82 项迁移、220 份后端源码及 10 份共享合同字节一致。 [历史合同](../api/chat-message-history.md) · [归档来源核对](</private/tmp/miaoxun-clean-rc-verify.nlHmqD/prior-source-lineage.log>)
- **正式运行包。** 从干净 `b6be978` 用 Node 22 执行仓库打包器，API、后台与头像站运行包共 353 项逐文件与清单匹配。归档 SHA-256 `e97c495645f125a652865ef063ad8092ffd382799bbca740b209de8e9ce80fba`。Linux arm64 非 root 从该归档和锁文件启动，PostgreSQL 18.7 和 16.15 均应用 82 份至 083、复跑 0。未授权同步 401，任一 Worker 停止则 `/api/ready` 503、重启后 200，`/api/health` 保持 200。同提交生产 Dockerfile 构建并通过断网启动检查。付费功能保持关闭。 [后端归档](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/083-20261126-b6be978/miaoxun-083-20261126-b6be978.tar.gz>) · [归档核验](</private/tmp/miaoxun-clean-rc-verify.nlHmqD/archive-verified.log>) · [PG18](</private/tmp/miaoxun-clean-rc-verify.nlHmqD/linux-pg18-smoke-retry.log>) · [PG16](</private/tmp/miaoxun-clean-rc-verify.nlHmqD/linux-pg16-smoke.log>) · [源码镜像](</private/tmp/miaoxun-clean-rc-verify.nlHmqD/source-docker-smoke.log>)
- **移动端。** iOS Release 1.0（71）采用正式 Bundle 与 HTTPS，已本地归档，Apple Development 严格验签、内置 Hermes、App dSYM UUID 一致。归档待 Apple 分发签名与上传检查。Android 正式源码通过 Debug 编译，独立 QA110 Release 验签及安装通过。正式 Android Release 仍缺应用签名配置。iOS QA110 与 Android QA110 用同提交业务源码复验隔离恢复库，实际旧游标 409 → 自动 bootstrap → 新游标 200，历史原消息保留，恢复库新消息实时到达。待发保留和旧历史门控由新回归覆盖。 [iOS 归档](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/083-20261126-b6be978/MiaoxunRN-1.0.71.xcarchive.zip>) · [校验和](</Users/gary/Library/Application Support/MiaoxunReleasePreparations/083-20261126-b6be978/SHA256SUMS>) · [iOS 切换](</private/tmp/miaoxun-083-release-candidate.NsCNAZ/committed-ios/cutover.xcresult>) · [Android 切换](</private/tmp/miaoxun-083-release-candidate.NsCNAZ/committed-android/cutover.log>)
- **验证与发布边界。** 整仓检查通过，RN 156 套 1,941 项，Backend 1,190 项、482 项按环境门控跳过。候选 PostgreSQL 批量删除与输入状态 22 项单独通过。候选只保留本地提交及制品，远端成功运行覆盖基线 `eae185f`。公开生产 TLS、health、ready 只读检查通过。iPhone 14 Pro 已配对，Android 仅模拟器，本轮继续使用隔离模拟器。TestFlight 分发版 70，下一阶段需确认分发签名和实体设备验收，再按停写、备份恢复、迁移及双 Worker 就绪步骤安排生产切换。 [整仓](</private/tmp/miaoxun-083-release-candidate.NsCNAZ/repository-final.log>) · [PG16 专项](</private/tmp/miaoxun-rc-pg16.ikfitT>) · [生产恢复手册](../database-recovery-owner-guide.md#6-运行当前版本迁移)

#### 2026-11-26 083 跨集群恢复切换与发布候选

- **恢复与修正。** 用两套独立 PostgreSQL 18.4 集群做 083 `pg_dump` 与 `pg_restore`，SHA-256 和十组业务及迁移账本指纹通过。样本有 252 条消息、4 份附件和 4 个群，恢复后原登录会话、图片和语音原字节、群角色及离群权限经真实 API 验证。原清理步骤会触发会话更新时间变更，修正为同一事务内暂时停用并恢复对应触发器。三个同步印记全部清零，业务指纹及会话更新时间保持，注入失败时数据和触发器状态一并回滚。迁移重跑新增 0，82 份账本保持。 [恢复证据](</private/tmp/miaoxun-083-cross-cluster.zs4Kfu/archive-summary.log>) · [恢复手册](../database-recovery-owner-guide.md#6-运行当前版本迁移)
- **权限与切换。** 恢复库使用新的 `CHAT_SYNC_CURSOR_EPOCH`，原账号游标返回 409 `CHAT_SYNC_CURSOR_RESET`，他人游标 400、未认证 401。新 bootstrap 和分页同步在恢复库读到一次新消息，与历史和旧同步 ID 一致。iPhone 17（iOS 26.5）和 Pixel 7（API 36）独立 QA109 连接回环代理，从原库切至真实恢复库，实测 409 → 自动 bootstrap → 新游标 200。原消息仍展示，新发消息实时到达。模拟器登录发生在备份之后，代理只给各自合成账号复制刚认证的会话行，备份中原会话的验证独立完成。恢复库两个实际 Worker 达到 readiness，付费能力关闭。 [接口](</private/tmp/miaoxun-083-cross-cluster.zs4Kfu/switchover-api.log>) · [iOS](</private/tmp/miaoxun-recovery-candidate-gate.QCxO1S/ios-cutover.xcresult>) · [Android](</private/tmp/miaoxun-recovery-candidate-gate.QCxO1S/android-cutover.log>)
- **候选构建。** 基于正式树的 551 项源文件哈希快照，独立完成锁文件 `npm ci`、后台及头像站 Vite 构建、Linux arm64 非 root API 镜像以及 083 迁移重放。隔离后台拒绝无页面权限的管理员，授权账号可进入运营概览；实际 API、AI Worker、媒体 Worker 一起返回 readiness 200，两个 Worker 各自停止均返回 503，重启后恢复。iOS QA109 为带隔离入口的模拟器 Debug，Android QA109 为独立签名 Release。正式打包器因工作树存在未提交变更拒绝生成发布制品，需先审查并固化候选提交。 [候选源码清单](</private/tmp/miaoxun-083-candidate.qpL4za/source-manifest.json>) · [镜像构建](</private/tmp/miaoxun-083-candidate.qpL4za/logs/docker-build.log>) · [后台授权](</private/tmp/miaoxun-083-candidate.qpL4za/logs/admin-authorized.log>) · [Worker](</private/tmp/miaoxun-083-candidate.qpL4za/logs/workers-rehearsal.log>) · [正式打包门禁](</private/tmp/miaoxun-recovery-candidate-gate.QCxO1S/official-packager-gate.log>)
- **旧版兼容。** 实际 Build 70 归档的 Hermes 字节码原样放入独立 iOS 模拟器外壳，核对回环 API 配置后验证登录、原历史、旧 `updatedAfter` 同步、WebSocket 收件与文字发送，XCUITest 通过。该测试验证归档 JS 合同及聊天操作，外壳是本地模拟器包。另有 16 项接口检查覆盖旧同步、普通私群聊、图片及 AAC、消息权限、搜索和转发等链路。 [Build 70 走查](</private/tmp/miaoxun-083-candidate.qpL4za/old70-compat-final.xcresult>) · [附属接口](</private/tmp/miaoxun-083-candidate.qpL4za/logs/mobile-http.log>)
- **质量与设备边界。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过。RN 156 套 1,937 项；Backend 1,190 项通过，482 项按环境门控跳过。Git 基线 `eae185f` 的远端 10 个 job 均通过。公开生产 `/api/health` 与 `/api/ready` 只读检查均 200。本轮按用户选择做隔离验证，iPhone 14 Pro 已恢复局域网连接，Android 仅有模拟器。真机弱网、媒体、读屏与 083 生产维护窗口待验。TestFlight 分发版为 Build 70。 [整仓](</private/tmp/miaoxun-recovery-candidate-gate.QCxO1S/repository.log>) · [设备与历史签名](</private/tmp/miaoxun-physical-signing-preflight.dYeZIf/evidence.log>)

#### 2026-11-26 长离线聊天分批补齐

- **入口及失败。** 讯页在线重连时自动分批补普通私聊和群聊。成功合并才推进游标，连接失效时已合并内容保留，讯页提示重试。同一登录会话从最后已合并页继续，换账号丢弃原游标及迟到响应，冷启动从服务端重新取得最近 40 条，更早消息走原历史分页。后端识别到游标已失效时重新加载权威窗口。 [接口合同](../api/chat-message-history.md#分批补齐离线聊天)
- **接口和权限。** 新版经认证 `/api/app/bootstrap?history=windowed&chatSync=1` 获得游标。`/api/app/chat-sync` 每页最多处理 100 个消息或清空变化，按本人会话鉴权并禁用缓存。历史清空用当前历史版本屏蔽旧页，撤回与引用修正使用公开脱敏结果，删除只发本人副本的 ID。未选择新合同的旧客户端仍用原有同步，Agent、通知和会话状态继续走原接口。取消或退出不会修改服务器消息。
- **数据库和恢复。** PostgreSQL 迁移 083 增加普通消息及会话历史的事务印记和三个索引，旧表业务数据保留，无新增 Worker。分页按 PostgreSQL 快照水位推进，早写晚提交的事务仍可读到，未结束的旧事务可能暂缓更晚补齐。新建空库和 082 升级均到 083，重放零新增。逻辑恢复到新集群需在恢复库清理同步印记，所有 API 进程共享新的 `CHAT_SYNC_CURSOR_EPOCH`。注入超前印记时返回 503 `CHAT_SYNC_RESTORE_PENDING`，清理后原消息保持，新发消息可补齐。独立进程验证跨恢复版本返回 409，重新引导后可继续。实际备份切换及不同集群恢复窗口待演练。 [升级](</private/tmp/miaoxun-paged-sync-verify.7rvk5S/upgrade-083.log>) · [恢复保护](</private/tmp/miaoxun-paged-sync-verify.7rvk5S/restore-protection.log>) · [旧游标复验](</private/tmp/miaoxun-paged-chat-gate.a7uWtA/epoch-rotation.log>) · [恢复手册](../database-recovery-owner-guide.md#6-运行当前版本迁移)
- **接口压测。** 隔离 PostgreSQL 18.4 及真实 API 读完 10,000 条，100 页逐条与库比对，跨 API 进程可从保存的游标续读。响应每页约 50 KB，旧接口同一批数据单次约 4.89 MB，分页总传输仍约 5 MB。最终回环单页 p95 9.92 ms。持早事务、并发撤回、引用、删除和清空回归通过。非本人及畸形游标拒绝，强制数据库锁触发 503 超时后用原游标恢复。 [压测](</private/tmp/miaoxun-paged-sync-verify.7rvk5S/final-backlog-resume.log>) · [并发](</private/tmp/miaoxun-paged-sync-verify.7rvk5S/final-mutations.log>) · [超时](</private/tmp/miaoxun-paged-sync-verify.7rvk5S/query-timeout.log>)
- **候选验证。** iPhone 17（iOS 26.5）和 Android Pixel 7（API 36）独立 QA108 分别使用隔离账号和真实 API 补齐 322 条离线消息。代理令第二页返回 503，点讯页重试请求与失败请求使用相同游标，随后显示最后一条消息。定向 RN 118 项通过，隔离 PostgreSQL 相邻 111 项通过，加入恢复版本检查后重跑相关 17 项，均零跳过。真机弱网、真实账号体量和生产待验。TestFlight 分发版为 Build 70。 [iOS 走查](</private/tmp/miaoxun-paged-chat-ios.cfYJmY/paged-sync.xcresult>) · [iOS 请求时序](</private/tmp/miaoxun-paged-chat-ios.cfYJmY/proxy.log>) · [Android](</private/tmp/miaoxun-paged-chat-ios.cfYJmY/android-smoke.log>) · [Android 请求时序](</private/tmp/miaoxun-paged-chat-ios.cfYJmY/proxy-android.log>) · [PG 回归](</private/tmp/miaoxun-paged-sync-verify.7rvk5S/pg-adjacent.log>) · [最终 PG 回归](</private/tmp/miaoxun-paged-chat-gate.a7uWtA/pg-epoch.log>)
- **质量门。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过，RN 156 套 1,937 项。远端最新成功运行仍对应已提交基线 `eae185f`。 [最终整仓](</private/tmp/miaoxun-paged-chat-gate.a7uWtA/repository-final.log>)

#### 2026-11-26 长聊天、断线恢复与 071 → 082 演练

- **长聊天及权限。** 讯页打开普通聊天，初始读取 40 条，继续拖动查更早记录，也可点「回到最新」。认证 `GET /api/threads/:threadId/messages/history` 校验本人会话、游标与历史版本。失败时保留已加载内容并允许同游标重试，退出或会话失效后丢弃迟到结果。断线后复连 `/api/realtime`，通过认证 `/api/app/sync?history=windowed` 补齐。撤回、引用修正和本人删除仍分别传播。回环 PostgreSQL 一万条私聊历史完整读过 257 页，深页使用历史索引，页查询 p95 3.15 ms，普通 7 条补偿 p95 9.29 ms。 [接口](../api/chat-message-history.md) · [回环验收](</private/tmp/miaoxun-chat-history-live.43YGXO/backend-rehearsal.log>)
- **修复群重连漏消息。** 后续收件人会话行锁等待超过 5 秒时，旧路径会先给前面收件人的未提交副本写时间戳，等待期间取得的同步游标可能越过该副本。群发送和群转发现在按账号顺序先取得目标会话行锁，再写副本。权限、请求字段、幂等键、事务及提交后通知沿用现有合同，无新增迁移或 Worker。对真实 HTTP 发送和转发分别持锁约 5.4 秒，阻塞时同步未看到未提交消息，解除后用等待期间取得的游标均补得一条且与历史 ID 一致。相关隔离 PostgreSQL 回归 103 项通过，零跳过。 [发送和转发实测](</private/tmp/miaoxun-chat-history-live.43YGXO/delayed-commit-fixed.log>) · [回归](</private/tmp/miaoxun-chat-history-live.43YGXO/regression-fixed.log>)
- **双端模拟器。** iPhone 17（iOS 26.5）独立 QA103 用 241 条含长文和图片的消息，注入分页 503 后用原游标成功重试，翻到最早且额外拖动无请求，回到最新成功。断开 WebSocket 后复连触发一次增量同步，两条同伴消息各出现一次，阅读位置保留。Android Pixel 7（API 36）独立 Release QA107 从 260 条翻至第 1 条，确认开头后再拖动零请求。模拟连接中断、同伴发消息、恢复后保留原阅读锚点和文字草稿，回到最新只看到一条补发消息。两端使用回环真实 API、隔离账号和 PostgreSQL。 [iOS 分页](</private/tmp/miaoxun-history-ios.Fw0kc0/ios-paging.xcresult>) · [iOS 重连](</private/tmp/miaoxun-history-ios.Fw0kc0/ios-reconnect.xcresult>) · [Android](</private/tmp/miaoxun-long-chat-android.GU8A5c/verified-evidence.log>)
- **性能取样。** iOS 57 次拖动的录屏样本间隔 p95 为 21.67 ms，Instruments Animation Hitches 在该模拟器不可用。Android 软件渲染模拟器的 `gfxinfo` 共 2,253 帧，系统报 p95 109 ms、卡顿帧占 56.55%。两者采集口径及设备环境不同，实际设备帧耗时待复测。长离线 10,010 条变化仍由一次增量同步响应返回约 4.96 MB，回环 p95 95.13 ms。下一步为有界补偿及可持久化恢复游标，兼顾更一般的提交顺序、撤回、删除和历史清空。 [iOS 采样](</private/tmp/miaoxun-history-ios.Fw0kc0/ios-paging-frame-summary.log>) · [Android 帧记录](</private/tmp/miaoxun-long-chat-android.GU8A5c/scroll-framestats-current.txt>) · [长离线样本](</private/tmp/miaoxun-chat-history-live.43YGXO/long-backlog.log>)
- **隔离升级与恢复。** 归档 071 制品 326 项完整性通过，现有 70 份历史迁移字节一致。用 PostgreSQL 18.4 备份和恢复带数据的 071，恢复后 10 组数据与账本指纹一致。`npm run db:migrate` 应用 11 份到 082，复跑零新增，认证接口复核原会话、历史、旧幂等键、图片和语音、群角色及离群权限。072 和 078 人为锁超时各自完整回滚，早先已提交版本保留，可解除阻塞后从失败版本继续。全新和升级库各通过 118 项数据库回归。另用 150,250 条合成消息行验证升级，耗时 0.88 秒，历史索引生效。该隔离样本不用于估算生产维护窗口。 [升级、备份及恢复总表](</private/tmp/miaoxun-upgrade-071-082.lyXkjG/verified-summary.log>)
- **发布边界。** 082 和两个实际 Worker 一起通过 readiness；停止媒体 Worker 后 readiness 503，API liveness 仍 200。归档 071 程序接 082 库会因账本不匹配而返回 readiness 503。隔离恢复已验证匹配的 071 数据库备份和 071 制品一起恢复。正式维护需停写、验证备份可恢复、在明确锁等待上限内升级，再用匹配的 API 和 Worker 验证后开放流量。恢复决策需考虑升级后的写入。真机性能、实际弱网、生产体量与维护窗口待验。 [Worker 验证](</private/tmp/miaoxun-upgrade-071-082.lyXkjG/candidate-worker-rehearsal.log>) · [部署步骤](../deployment.md)
- **质量检查。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过。RN 156 套 1,933 项通过，Backend 1,189 项通过、482 项按环境门控跳过。首跑继承了证据目录使用的 `umask 077`，将一项文件权限测试预建的 0644 文件变成 0600。用仓库正常环境重跑通过。远端 Repository Quality 10 个成功 job 对应已提交基线 `eae185f`，本阶段改动在正式工作树。 [最终整仓](</private/tmp/miaoxun-long-history-gate.YdMjZJ/repository-final.log>) · [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-26 二楼跟手入场、聊天位置与聊天设置

- **二楼。** 在讯页列表顶部下拉，列表与二楼共用拖动进度。低于 168pt（或更严格的配置值）、拉回阈值以内或手势取消时回原列表。达到阈值后抬手进入，拖动预览期间屏蔽二楼触控和读屏焦点，减少动态效果设置使用淡入和直接切换。讯页「新建」的无障碍操作可打开二楼，停用入场手势或隐藏「新建」时可使用二楼按钮。进入后可用顶栏或上滑返回。拖动、取消及返回全部由 RN 管理，复用现有二楼访问权限与数据读取。
- **位置。** 普通私聊、群聊从「+ → 位置」调用现有原生前台定位权限，确认页显示坐标并说明本次分享范围。取消无附件或消息写入，保留文字和引用草稿。拒绝授权、定位失败、提交失败与地图不可用有提示，重试沿用原请求键。确认后通过认证 `POST /api/threads/:threadId/attachments` 写位置，再通过原消息接口发送。服务端按本人会话、当前群成员或私聊发消息权限检查，使用现有 PostgreSQL 附件、消息及引用关系。收件位置卡可点按打开系统地图、长按使用消息工具，接收端不申请定位。旧版正文显示位置摘要，转发生成独立位置副本。沿用迁移 082，无新增 Worker 或地图供应商接入。 [接口与权限](../api/chat-message-forward.md#位置消息)
- **设置。** 聊天右上角进入全屏设置，按联系人或群聊、通知、查找与共享内容、聊天记录管理分组。聊天图片、聊天文件直接打开对应筛选，选中结果定位本人可见原消息。免打扰复用会话偏好接口和 PostgreSQL 同步，群资料沿用成员与角色权限。清空在全屏确认后调用 `POST /api/threads/:threadId/clear-history`，只影响当前账号历史。取消确认零写入，普通返回保留聊天位置及草稿，冲突或失败显示原位错误及重试入口。 [会话状态合同](../api/chat-thread-management.md) · [历史读取](../api/chat-message-history.md)
- **隔离接口及数据库。** PostgreSQL 18 使用迁移 082。位置、群权限及转发相关套件 69 项通过，覆盖非本人会话、同键重放、收件坐标、改坐标冲突、转发复制与后续撤回。设置相关搜索、历史删除及角色套件 85 项通过，迁移重放无变更。两个运行均零跳过，部分群聊用例重合。 [位置](</private/tmp/miaoxun-location-pg.ANjCs3/regressions-final.tap>) · [设置](</private/tmp/miaoxun-chat-settings-pg.9drBzA/contracts.log>)
- **位置模拟器。** iPhone SE（三代，iOS 26.5）独立 QA102 验证确认、返回取消、真实发送后显示位置卡及「长按 → 更多」横栏。查询发送方、收件方及附件表，确认两次取消均无额外写入。Android 16 独立 QA103 验证发送方用合成坐标、取消零请求、确认一次落库、接收方没有定位权限仍可读卡片，并使用本机替身验证 `geo:` 分发。 [iOS 确认](</private/tmp/miaoxun-location-ios.PaAQ5v/confirm.xcresult>) · [iOS 长按](</private/tmp/miaoxun-location-ios.PaAQ5v/tools.xcresult>) · [接口核对](</private/tmp/miaoxun-location-ios.PaAQ5v/api-recheck.log>) · [Android](</private/tmp/miaoxun-android-floor-location.P2w2vE/location-103-roundtrip.log>)
- **设置模拟器。** iPhone 17（iOS 26.5）独立 QA102 两项通过，含图片、文件分类，结果打开原消息，边缘及页头返回，回聊天保留草稿与原消息位置。取消清空后经认证接口核对，原历史版本以及双方各 30 条消息保持一致。Android 16 QA103 验证图片和文件直达、系统返回、取消清空零请求并留在原聊天。 [设置 XCUITest](</private/tmp/miaoxun-settings-ios.0bFZkB/initial.xcresult>) · [接口核对](</private/tmp/miaoxun-settings-ios.0bFZkB/confirm.log>) · [Android](</private/tmp/miaoxun-android-floor-location.P2w2vE/settings-103-verified.log>)
- **二楼模拟器。** 双端在抬手入场时重新挂载可交互容器，修复预览结束后原生点击区域未复位。iPhone SE（三代，iOS 26.5）QA103 独立 XCUITest 通过斜拉拒绝、148pt 短拉取消、215pt 抬手进入、94pt 内容短退回位、196pt 内容长退及 147pt 底部手势返回。实际点击相册和顶部返回均成功，拖动录像可见手指抬起前已露出二楼。打开 iOS 系统「减弱动态效果」后复验短拉取消、达标进入和顶部返回，再恢复原系统设置。Android 16 QA107 验证短拉及拉回取消、达标后抬手进入、顶部返回、底部向上拖动返回、恢复后能进入原会话。 [iOS 走查](</private/tmp/miaoxun-floor-ios.AlBlxS/entry-103.xcresult>) · [减弱动态效果](</private/tmp/miaoxun-floor-ios.AlBlxS/reduced-103-retry.xcresult>) · [拖动帧](</private/tmp/miaoxun-floor-ios.AlBlxS/frames-103/frame-014.2.png>) · [Android 走查](</private/tmp/miaoxun-android-floor-location.P2w2vE/floor-107.log>)
- **整仓与发布边界。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过。RN 156 套 1,933 项，Backend 1,189 项通过、482 项按环境门控跳过。远端 Repository Quality 10 个 job 成功，覆盖提交 `eae185f`。本轮验证使用正式工作树的本地源码、隔离 API、PostgreSQL 和独立模拟器包。已配对 iPhone 14 Pro，ADB 只发现 Android 模拟器。实体设备手感、触感、读屏、真实地图应用及生产待验，TestFlight 分发版为 Build 70。下一阶段先测长聊天历史、重连和列表帧耗时，并演练 071 → 082 隔离升级。 [整仓](</private/tmp/miaoxun-floor-location-settings-gate.kCVIBy/repository-confirmed.log>) · [远端](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-26 相册直发与单图交给妙讯管家

- **用户入口。** 普通私聊和群聊「+ → 相册」选好后点系统完成，直接发送一条图片消息，保留文字和回复草稿。取消选择零上传。系统拍照保留检查、重拍和发送确认。发送失败显示原消息或附件恢复入口，只重试未确认项。
- **图片操作。** 纯图片和带说明的图片移除外层卡片边框，点图查看，长按任一张打开「妙讯工具」。各图保留独立的无障碍入口。「更多」锚定所选图片；已配置读图时可选「妙管家」，确认页和待发草稿显示所选缩略图。用户提交问题前不调用模型，取消回到原聊天。Android 需求页补测键盘遮挡和返回行为。
- **权限与数据。** 发送走原有授权上传及消息接口。管家读图需发布、启用及 `messages:read` 授权，`chat-image` 同时绑定当前账号消息 ID 和附件 ID，复验删除、撤回与消息引用。模型仅接收显式提交的问题及那张图。消息落在管家会话，图片按原权限读取。配置 `NEW_API_BUTLER_IMAGE_MODEL` 才开放；无需新增表、迁移或 Worker。 [接口](../api/chat-message-ai.md#妙讯管家读图) · [隔离 PostgreSQL 与模型替身 88 项通过](/private/tmp/miaoxun-chat-img-pg.wRWyGw/regressions-final.tap)
- **验证边界。** Android 16 独立 Release 92 验证两图直发和取消，93 验证点开第二张、长按工具和确认缩略图，取消无上传、消息或模型请求。95 验证 Android 返回先收键盘、键盘打开也可交给管家，显式发送后替身只收到第二张图片字节和本次提问，管家回复落库，原会话保持原消息。iOS、实体设备、VoiceOver/TalkBack 和实际供应商待复验，TestFlight 发布版仍为 Build 70。 [Android 相册](/private/tmp/miaoxun-android-image-context.vReXVe/gallery-92.log) · [指定图片](/private/tmp/miaoxun-android-image-context.vReXVe/image-context-93-final.log) · [模型替身及键盘](/private/tmp/miaoxun-android-image-context.vReXVe/image-submit-95.log)
- **整仓与后续。** 整仓检查及 `git diff --check` 通过，RN 156 套、1,927 项。其他消息对象继续按数据种类、所选对象和用户授权接入相同长按入口。下一阶段仍为二楼下拉入场、位置消息和聊天设置分组。 [整仓日志](/private/tmp/miaoxun-gallery-context-verified.P9Xt4O/repository.log)

#### 2026-11-26 聊天核心操作续修

- **气泡与消息操作。** 普通聊天的短文字与引用按内容收缩，长文在消息列内换行，图片网格按实际容器宽度分列，单图保留比例。发送中、已送达和重试沿气泡对齐，Agent 特殊失败保留原处理。长按后的「更多 → 其他」使用气泡当前一侧的空间，放不下整组时用带滚动提示的单排横栏。返回按钮、无障碍退出和 Android 返回优先收起当前菜单或结束多选，转发页继续使用全屏返回。
- **删除、回复和转发。** 单条删除显示待删摘要，返回保留原位置。单条与多条的取消不发请求，部分删除只重试未确认项。普通聊天和 Agent 单条删除仍鉴权本人会话。本人同一已删除副本重复请求返回原成功形状，无重复广播和时间更新，其他账号或不存在的副本仍为 404。多选转发仅启用于支持的私聊和群聊，逐条部分成功后返回保留未确认项，同一目标按原键重试。确认前发现删除或撤回时收起来源预览并提示重新选。回复聚焦输入，不改原文字草稿。 [API 合同](../api/chat-message-forward.md) · [隔离数据库 75 项通过](</private/tmp/miaoxun-chat-core-pg.OQQ18R/regressions-final.tap>)
- **拍照、选图与弱网。** 通过现有相册或相机系统权限选择，发送预览可滑动大图、点缩略图、移除后留在相邻图片、重拍原位置或继续拍摄。取消系统重拍保留原图，取消发送预览无消息写入。点发送才通过原认证附件上传和消息接口写入 PostgreSQL。部分上传失败标出对应照片，保留图序、照片说明和选中的引用，重试只提交未确认图片和原上传键。消息提交失败沿用原消息键。独立 Android Release 88 验相册、拍摄及重拍，89 经回环代理丢弃第二张照片已经提交的 201 响应，复验仅该图用原键重放且最终只新增一条两图消息。90 验 Android 键盘可同时显示说明和发送，返回先收起键盘，开启键盘也能发图。 [移动端说明](../../MiaoxunRN/README.md) · [相册相机](/private/tmp/miaoxun-composer-android.0lQyNd/photo-88-smoke.log) · [丢回执](/private/tmp/miaoxun-composer-android.0lQyNd/photo-89-verified.log) · [键盘](/private/tmp/miaoxun-composer-android.0lQyNd/photo-90-keyboard.log)
- **iOS。** 375pt iPhone SE（三代，iOS 26.5）独立 Debug 包连接回环 API、082 PostgreSQL 和合成账号。最终候选 3 项 XCUITest 通过，涵盖普通及辅助功能大字号、气泡和收到回执、六图原位返回、横栏可触达、单条及多条删除取消、选定合并转发目标后边缘返回。认证接口回查保留 9 条源消息，目标零新增。Android 附件预览键盘修正单独在 Android 校验。 [大字号](/private/tmp/miaoxun-chat-core-ios.aL5nXH/final-large.xcresult) · [普通字号](/private/tmp/miaoxun-chat-core-ios.aL5nXH/final-default.xcresult) · [API 复核](/private/tmp/miaoxun-chat-core-ios.aL5nXH/confirm-final-default.log)
- **整仓。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过。RN 156 套、1,920 项，Backend 1,188 项通过、481 项按环境门控跳过。Android 键盘回归夹具的订阅类型已按 RN 合同修正后复跑。 [整仓日志](/private/tmp/miaoxun-chat-core-verified.HKBAo7/repository.log)
- **范围与下一步。** 本阶段在正式工作树实施，配套迁移仍为 082。下一项为二楼下拉入场、普通聊天位置、聊天设置分组，再采集真机性能。配对 iPhone 14 Pro 在本轮可见，ADB 只发现模拟器。真机、实际弱网、读屏及生产验收待补，分发版仍为 Build 70。远端 Repository Quality 的 10 个成功 job 对应基线 `eae185f`。 [排序依据](../reviews/2026-11-25-build70-project-review.md#后续执行顺序) · [远端运行](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 Build 70 反馈 · 项目复核与本地修复

- **交互。** 妙页和讯页共用长按触感实现。妙页用同一根手指的原生坐标处理移动和抬手，原地或空白抬手取消，键盘和瀑布仍执行各自操作。讯页二楼进入距离下限为 168pt，二楼退出跟手，短滑回位。会话左滑打开操作，右滑收起已打开的一行。普通文字气泡调整宽度和留白，「妙讯工具 → 更多 → 其他」保持原消息锚点，额外操作可换行。 [完整复核](../reviews/2026-11-25-build70-project-review.md)
- **聊天入口与数据。** 私聊、群聊和 Agent 共用「+」四列网格。Android 系统返回先收起面板。相册、拍摄都经系统选取及妙讯确认，关闭预览零提交。普通聊天长按录音，录音状态、计时、试听、丢弃和发送在文字框外，确认后调用原附件及消息 API。Agent 的录音是转文字，编辑确认后提交文本。普通聊天位置已有结构化附件 API，定位授权、发送确认和收件卡片待接。系统设置显示系统推送暂未接入，站内通知仍通过实际接口读取。
- **跨层修复和清理。** 移除 32 个零引用聊天样式、不可操作的设置及资源占位、后台闲置布局和旧查询。管理撤回在 bootstrap、历史分页及增量同步保留管理类型，撤回正文、附件和执行人仍对普通用户隐藏。后台任务中心「部分成功」已可筛选，权限仍为 `tasks:read`，列表、详情、事件流和监控一致。隔离 PostgreSQL 18.4 至 082 的群聊、批量删除、输入状态回归 79 项通过、零跳过。后台权限和漫画任务回归 32 项通过，Chromium 筛选与详情通过，后台构建仍有既有包体警告。 [聊天接口回归](/private/tmp/miaoxun-post70-pg.W7hPsj/regressions.tap) · [后台回归](/private/tmp/miaoxun-admin-partial-task.CdAzB5/backend.tap) · [浏览器](/private/tmp/miaoxun-admin-partial-task.CdAzB5/admin-browser.log)
- **模拟器。** iPhone SE（三代、iOS 26.5）独立 Debug 包连接回环隔离 API，3 项 XCUITest 通过，覆盖二楼进入阈值与跟手退出、妙页释放与键盘、横栏返回原消息。Android 16 独立 Release QA 87 验证系统返回顺序、通用工具位置、拍照及相册多选预览和取消、正常录音试听和丢弃，以及点文字框外发送只产生一条语音消息。Android 模拟器界面验证使用隔离群聊，Agent 入口位置在 RN 测试层验证。 [iOS 结果](/private/tmp/miaoxun-build70-gesture-ios.9Ks6wy/gestures.xcresult) · [Android 录音和相机](/private/tmp/miaoxun-composer-android.0lQyNd/composer-smoke-87-final.log) · [Android 相册](/private/tmp/miaoxun-composer-android.0lQyNd/gallery-smoke-87.log)
- **小屏大字号。** 375pt iPhone SE 在辅助功能大字号下复现二楼工具标签裁切。工具栏现随字号增宽及增高，横向滚动逐项吸附，选中后保持滚动位置。修复后用同一小屏验证完整标签、滑到设置和打开设置，普通字号仍显示六项。两项 XCUITest 通过。 [辅助功能大字号](/private/tmp/miaoxun-build70-gesture-ios.9Ks6wy/large-tray-verified.xcresult) · [普通字号](/private/tmp/miaoxun-build70-gesture-ios.9Ks6wy/default-tray.xcresult)
- **整仓。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过。RN 156 套、1,907 项，后端 1,188 项通过、481 项按环境门控跳过。首轮使用的默认字号测试夹具与 RN Jest 默认字号倍率冲突，固定普通和辅助功能字号夹具后复验通过。 [整仓日志](/private/tmp/miaoxun-post70-verified.LPpBoq/repository.log)
- **剩余和验证边界。** 下一阶段统一气泡在回执和回复等状态的布局，验证多图和弱网发送，完成二楼入场跟手、普通聊天位置及聊天设置分组。管理员任务确认仍缺版本前置条件，增量同步仍会读取过宽的会话数据。iPhone 14 Pro 在本轮查询中不可连，实体 Android、触感、读屏、实际弱网和音频硬件仍待验。远端 45349429310 的 10 个 job 全部成功，对应 `eae185f`。本地候选留在正式工作树，发布版仍为 Build 70。 [实施顺序](../reviews/2026-11-25-build70-project-review.md#后续执行顺序) · [远端运行](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 TestFlight Build 70

- **构建范围。** 用户授权上传 iOS TestFlight。正式工作树 `main` 基线 `eae185f` 及当日已验候选归档为 `com.wangruoshi.miaoxun` 1.0（70），构建参数覆盖版本号，保留工作树已有改动。包内为 Hermes 字节码，API 使用既有正式 HTTPS，ATS 无公网 HTTP 例外。App、React、ReactNativeDependencies、WebRTC 和 Hermes dSYM 的 UUID 与二进制均匹配。 [归档](</Users/gary/Library/Developer/Xcode/Archives/2026-11-25/MiaoxunRN-1.0.70.xcarchive>) · [符号校验](/private/tmp/miaoxun-testflight-20261125.7Bx5JN/symbols-verified.log)
- **现行 API。** 生产健康和就绪均为 200，其路由及 ready 响应与现行 071 配套制品一致。用已核对 326 个文件 SHA-256 的 071 归档和全新隔离库运行当前 RN 合同，16 项通过，覆盖认证、启动、实时收发、常规历史、关键词搜索、图片/语音、单条转发、删除撤回和基础群聊。聊天工具栏、照片确认、草稿和返回等客户端调整随包进入测试。分页、群公告确认、群置顶、群审批、输入状态、批量删除、合并转发等需后端声明能力，生产缺少已核对的新路由，入口维持关闭。完整功能已在独立 082 QA 中按上轮范围验证。 [071 兼容日志](/private/tmp/miaoxun-testflight-071.bElRPV/mobile-contract-realtime.log)
- **本地与 Apple。** 整仓检查、`git diff --check` 通过，RN 156 套 1,890 项。上线预检 0 项失败，域名/RDAP 与 Android Java 环境共 4 项警告。Xcode Organizer 云分发签名校验后上传成功，Apple 仅报 iOS 26.5 SDK 的未来上传要求，2027 年 4 月起需 iOS 27 SDK。北京时间 18:28 Apple 收到上传，后续 App Store Connect 实读 Build 70 为「正在测试」，原内部和外部 `YU yunzhi` 群组均已关联。手机安装后的真机功能验收待记录。无生产切换、迁移、真实供应商调用或 App Store 正式送审。 [Build 70](https://appstoreconnect.apple.com/teams/f5083324-f212-4392-ad27-dcbc8402fe74/apps/6783301943/testflight/ios/f031975b-a943-49ef-a315-306159eb75f6) · [本地门禁](/private/tmp/miaoxun-testflight-20261125.7Bx5JN/repository.log) · [上线预检](/private/tmp/miaoxun-testflight-20261125.7Bx5JN/launch-readiness.log)

#### 2026-11-25 聊天 Release QA · 制品和真机接入

- **制品。** 从正式工作树当前候选构建两端独立 Release QA。iOS 为 `com.wangruoshi.miaoxun.qa.release` 1.0（77），Apple Development 严格验签通过，内嵌 Hermes 字节码，不依赖 Metro。Android 为 `com.wangruoshi.miaoxun.qa.chatrelease` 1.0-qa-release（84），arm64、内置 Hermes、非 debuggable，独立 QA 密钥及 APK v2 验签通过，包含 `lintVitalRelease`。临时源码副本仅允许指定 QA Bundle 和隔离端点。iOS 使用 Mac 局域网 HTTP，Android 用 ADB 反向转发和测试包专用 CA 验证本地 HTTPS。正式 Release 的公开 HTTPS 门禁和签名配置未改。 [iOS 制品](/private/tmp/miaoxun-device-release.wPMmYS/MiaoxunReleaseQA.app) · [Android 制品](/private/tmp/miaoxun-android-release-qa.iHyMJY/MiaoxunChatQA-Release-arm64.apk)
- **入口、权限与数据。** 用独立账号登录「妙讯 Release QA」，从讯页点会话或未读 @。两端各用独立测试群及 500 条合成消息，查询共 13 页，包含旧置顶、公告、六图和 AAC。既有认证 API 和 PostgreSQL 校验群成员权限、历史版本及媒体归属，跨群历史、公告及七份附件查询均返回 404。聊天测试 API 健康 200、数据库迁移齐全。两个 Worker 没有就绪，`/api/ready` 明确返回 503。 [权限校验](/private/tmp/miaoxun-isolated-release-fixtures.TGJwCM/isolation.log)
- **iOS 结果。** iPhone 14 Pro（iOS 17.6.1）经 LAN 配对曾掉线，重连后真实安装并启动 QA 77，复查仍有 QA 77 进程及既有正式 69、QA 76。物理 XCUITest runner 在首次界面操作前因 DTX 通道拒绝退出，Instruments 的 Animation Hitches 及 Time Profiler 均等待设备超时。iPhone 17（iOS 26.5）独立 Release 模拟器验证登录、首屏外未读 @、公告和置顶、键盘和草稿、全屏设置返回、AAC 播放和六图预览切换，1 项端到端通过。 [真机安装](/private/tmp/miaoxun-device-release.wPMmYS/ios-install-retry.log) · [模拟器验收摘要](/private/tmp/miaoxun-release-sim.J2UTjZ/verified-summary.log)
- **Android 结果。** ADB 只发现 Pixel 7（API 36）模拟器。QA 84 登录后同时显示公告和 @。返回公告保留提醒；定位第 24 条后，服务器只推进到 24，系统返回底栏不跳。首轮翻页明确显示失败，定位到模拟器 ADB reverse 条目消失。恢复转发后同一 APK 可快速滑到 #418，再返回 #500。键盘打开和关闭保留未发送草稿。授权图预览和保存到系统 Pictures 通过，成功提示对应新增一张可读 JPEG。主动切断转发时发送显示网络错误和失败气泡，服务端零写入。恢复后点原气泡重试，服务端仅新增一条，失败气泡由实际消息替换。 [分页复验](/private/tmp/miaoxun-android-release-qa.iHyMJY/release-history-restored.log) · [相册落盘](/private/tmp/miaoxun-android-release-qa.iHyMJY/media-save-current.log) · [断链重试](/private/tmp/miaoxun-android-release-qa.iHyMJY/offline-release-verified.log)
- **Android 模拟相机与录音。** 聊天附件入口授权相机后进入系统拍摄，用模拟镜头拍到图。系统确认后进入妙讯发送预览，相机取消和 App 预览取消均保留聊天，服务端没有新增消息。语音入口也验证了模拟器麦克风授权、长按进入 AAC 草稿、播放试听、丢弃后回到语音输入，服务端零写入。 [相机验收](/private/tmp/miaoxun-android-release-qa.iHyMJY/camera-smoke.log) · [录音验收](/private/tmp/miaoxun-android-release-qa.iHyMJY/recording-verified.log)
- **性能与设备操作。** Android Release 模拟器滚动采样 184 帧，72 帧记录为卡顿，p50 32 ms、p95 57 ms。键盘采样 117 帧，99 帧记录为卡顿，p50 61 ms、p95 133 ms。进程内存采样 PSS 178,673 KiB、RSS 298,676 KiB。模拟器为 SwiftShader，数据用于定位复验场景。iPhone 需用 USB 保持连接并由操作者实际点按，Android 需接入授权真机。登录后依次复验旧 @、长历史、公告/置顶、图片、系统相册，接着测相机权限、两次确认及取消零写入、有效和无效扫码、录音播放、读屏、二楼手势和系统返回。已生成合成账号二维码并通过认证解析 API，镜头识别待验。设备性能采样按相同操作记录帧分位、内存和录屏，弱网分别记录丢包、断链与恢复结果。 [滚动](/private/tmp/miaoxun-android-release-qa.iHyMJY/release-scroll-frames.log) · [键盘](/private/tmp/miaoxun-android-release-qa.iHyMJY/release-keyboard-frames.log) · [内存](/private/tmp/miaoxun-android-release-qa.iHyMJY/memory.log)
- **通话运行边界。** 单独回环 API 和新建隔离 PostgreSQL 启用前台通话、显式 `iceServers:[]`。两位测试成员从加好友到建立普通私聊，通过已认证通话接口发起、发现来电、拒绝、接听、挂断、取消及状态清除。17 项状态回归通过，覆盖丢回执、同进程租约和重启清理。这一轮验证到信令与数据库，听筒、扬声器、蓝牙、有线、系统打断、锁屏和后台仍待设备操作。当前接入未提供 TURN 短期凭据或系统后台来电。 [通话回执](/private/tmp/miaoxun-isolated-release-fixtures.TGJwCM/voice-verified.log) · [通话回归](/private/tmp/miaoxun-isolated-release-fixtures.TGJwCM/voice-regression.log)
- **整仓和发布边界。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh`、`git diff --check` 通过。RN 156 套 1,890 项，Backend 1,188 项通过、481 项环境门控跳过。远端基线 `eae185f` 的 10 个 job 完成且成功。未提交候选保留在正式工作树。QA 包仅用于当前隔离验证，生产和 TestFlight 实施留待单独阶段。 [整仓日志](/private/tmp/miaoxun-device-release.wPMmYS/repository.log) · [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 聊天组合验收 · 实时提醒、历史和多媒体

- **入口与操作。** 讯页的公告、未读 @ 和会话摘要在窄处换行，公告和 @ 各有入口。大字号的未读数量随标签和会话摘要排版，辅助功能属性保留准确数量。聊天顶部的公告和置顶共用一行，各自保留触控区，置顶预览可省略，辅助功能标签包含完整内容。长按经「妙讯工具 → 更多」打开横向工具栏。视口布局、内容或原生滚动位移后重新量取同一条消息的位置，旧测量回调失效。动作放不下时可点「其他」，返回只退出当前层，回复打开键盘并保留草稿。私聊和群聊使用短输入提示。
- **API、权限与状态。** 复用经认证的群公告与确认、群置顶、本人未读提及、聊天历史、消息发送/已读和授权媒体接口。公告/置顶的成员与管理权限、历史和附件的账号隔离仍由既有 PostgreSQL 规则校验，无新迁移或 Worker 依赖。浏览旧消息、横栏和全屏媒体期间暂停普通已读，@ 进入视口后只确认该目标。公告详情返回继续保留提醒。锚点移出视口或原消息失效时关闭工具栏。断网发送显示失败，复网可重试同一条待发消息。
- **隔离数据库与接口。** 两个独立测试群各有 500 条合成消息、首屏以外的 @、六张图片和一段 AAC。回环 PostgreSQL 从空库应用 81 份迁移，九套回归 120 项通过、零跳过。API 翻完 13 页，核对原有账号权限、历史游标和七份授权媒体。取最新 40 条的回环接口样本约 23 KB，中位 4.7 ms，p95 15.0 ms。该计时仅覆盖回环 HTTP。 [PG 回归](/private/tmp/miaoxun-chat-combo-ios.A8fqtZ/postgres-regression.tap) · [接口计时](/private/tmp/miaoxun-chat-combo-ios.A8fqtZ/api-timings.json)
- **回归稳定性。** 整仓首次执行时，输入状态测试的实际时钟差值未达到断言要求的 1,000 ms，定向复跑通过。改用受控时钟验证 999 ms 时仍限流、到 1,000 ms 才处理合并请求。Node 22 定向八项通过，Node 20 验证该时钟测试通过。Agent 内容菜单测试随锚点测量回调更新，继续验证显示、复制、分享以及原消息内容。
- **历史翻页。** iOS 快速向旧消息滑动时曾在第三次分页从 #389 跳回 #458。只用原生保位的试验在首个分页也出现回跳。最终保留测量校正，分页保位时暂停自动跟随，纯前插不会当作尾部新消息。iPhone 17（iOS 26.5）同一隔离群连续快速滑动 18 次，从 #494 到 #319，跨四个分页边界，停稳后未出现回跳。两次即时 XCUITest 快照没有量到消息行，逐帧流畅度待真机确认。Pixel 7 用最终逻辑滑出首屏后稳定在 #68，点「回到最新」回到 #110。 [iOS 复现](/private/tmp/miaoxun-combo-native-ios.NYYNGE/combo-history-fling.xcresult) · [iOS 复验](/private/tmp/miaoxun-combo-native-ios.NYYNGE/combo-history-fling-corrected.xcresult) · [Android 复验](/private/tmp/miaoxun-chat-combo-android.7H72NN/fast-paging-after-anchor.log)
- **iOS 组合与大字号。** 独立 Debug 包连接真实隔离 API。早期 @ 在首屏以外高亮；公告、置顶和实时消息同时变化时保留横栏，回复唤起键盘并保留草稿，聊天设置全屏返回后草稿仍在。iPhone SE 三代（375pt）系统辅助功能大字号，公告和置顶同排且各有 44pt 触控区，键盘无重叠，常用与其他动作可切换。列表和顶栏 99+ 数字完整，辅助功能属性正确报告 112 条未读。 [iOS 实时组合](/private/tmp/miaoxun-combo-native-ios.NYYNGE/combo-corrected.xcresult) · [iOS 大字号](/private/tmp/miaoxun-combo-native-ios.NYYNGE/combo-narrow-badge-corrected.xcresult)
- **iOS 媒体。** iPhone 17 模拟器显示六张图的独立可操作按钮，授权图片全屏可见并可从 1/6 切换到 2/6，关闭回到原图组，语音进入播放再回到可播放状态。 [iOS 媒体](/private/tmp/miaoxun-combo-native-ios.NYYNGE/combo-media-only-final.xcresult)
- **Android 模拟器。** Pixel 7（API 36）用隔离 Debug 壳、当前 Metro 和隔离 API/PostgreSQL。公告返回保留提醒，@ 从游标 5 定位 24 后仍有 476 条未读。新公告把横栏和原气泡一起移动 18px，打开工具栏时新消息未推进已读。点旧置顶定位到 #12，实时更新和媒体全屏均保留位置。六图全屏可切图并原位返回，AAC 进入原生播放。键盘打开时新消息不改草稿，返回讯页底栏位置一致。飞行模式发送 3.9 秒后展示失败，恢复后重试只有一条服务端写入。约 324dp、Android 系统字号 1.6 验证中文和英文公告、置顶、输入提示及键盘，中文横栏、其他操作和系统返回通过，未读 99+ 没有遮挡。 [流程](/private/tmp/miaoxun-chat-combo-android.7H72NN/verified-flows.log) · [大字号未读](/private/tmp/miaoxun-chat-combo-android.7H72NN/27-zh-narrow-list-unread-99plus.png)
- **性能和待验。** Android 模拟器 Debug 累计采样 796 帧，389 帧记录为卡顿，p50 32 ms、p90 65 ms。另一次聊天页采样 PSS 约 392 MiB、RSS 约 502 MiB。两项均受模拟器渲染、Metro 和自动化负载影响。已配对的 iPhone 14 Pro（iOS 17.6.1）当前未连通，ADB 只发现模拟器。后续用独立 Release 包和隔离 API 验实体设备帧时间、内存、抖动网络、VoiceOver/TalkBack、相机、录音和系统打断。本候选留在本地工作树，远端 10 个成功的 job 对应基线 `eae185f`，生产和 TestFlight 尚待发布阶段。 [帧采样](/private/tmp/miaoxun-chat-combo-android.7H72NN/perf-frames-so-far.log) · [内存](/private/tmp/miaoxun-chat-combo-android.7H72NN/perf-memory-pixel7-debug.log) · [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)
- **整仓检查。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过。RN 156 套 1,890 项，Backend 1,188 项通过、481 项按环境跳过。隔离 PG 专项结果见上。 [整仓日志](/private/tmp/miaoxun-combo-final-gate.m4aeVz)

#### 2026-11-25 聊天上线收口 · 消息、页面和操作统一

- **界面。** 保留讯页配色、气泡对齐和底栏。原消息定位直接高亮气泡或媒体自身。图片、视频、语音、贴图及引用压掉重复外框，合并转发详情使用内容行和分隔线。讯页群公告放到会话摘要同行，公告和 @ 各自可点。聊天设置、历史查找、群公告、附件预览、转发、建群和入群页面全屏打开，沿用左上返回。即时操作仍使用锚定横栏或简短确认。
- **操作与状态。** 「长按 → 妙讯工具 → 更多」继续打开横向消息栏。回复、复制、转发和多选优先，附加动作可走固定「其他」。点回复聚焦输入框，气泡里的引用可用原历史窗口定位，删或撤回后不可跳转。转发搜索范围明确为会话。发图预览可编独立说明、选择是否带当前引用，继续用原附件 ID 和发送权限，取消不上传。聊天设置保留待发录音，主动离开须确认丢弃。普通聊天根据前台实际可见消息调用原 `POST /api/threads/:threadId/read`，历史定位和全屏页面期间暂停，未读 @ 继续单独按目标确认。功能沿用现有认证、权限、消息接口、PostgreSQL 和实时同步，无本轮迁移或 Worker 改动。
- **验证。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过，RN 156 套、1,883 项。iPhone 17（iOS 26.5）独立包连接隔离 API/PostgreSQL 验证公告和聊天设置全屏、返回顺序和会话列表。Pixel 7（API 36）通过公告、设置和历史返回、消息横栏「其他」及回复唤起系统键盘。Android 首轮有消息时原生列表报 viewability 配置错误，补可见阈值后复验通过。自动化覆盖待发录音保留、回退确认、按可见游标读消息、照片说明与原草稿、原消息回跳及重复外框。 [整仓](/private/tmp/miaoxun-chat-polish-final.hDjkiq) · [iOS](/private/tmp/miaoxun-chat-polish-ios.KL0DdE/polish-final.xcresult) · [Android](/private/tmp/miaoxun-chat-polish-android.dDfOTD/smoke-final-retry.log)
- **剩余验收。** 下一轮用长历史、多图、键盘和公告/置顶同时变化的组合测试检查跳位、工具栏关闭及输入帧耗时，再据数据调整渲染和媒体尺寸。实体 iPhone 与 Android、VoiceOver/TalkBack、大字号、真实相机和录音、弱网与 Release 帧时间仍待验。候选留在正式工作树，发布和 TestFlight 待约定阶段。

#### 2026-11-25 聊天上线体验复核

- **产品范围。** 妙讯面向用户、群聊协作及 Agent 任务沟通。微信和开源聊天客户端用作高频交互与可靠性参照。先完成私聊、群聊、媒体、未读和任务接续的上线验收，红包、朋友圈等独立社交能力暂缓。
- **源码与现有界面证据。** 群聊和私聊已有原位多选、删除确认、单条及批量转发、拍摄及相册发送预览、历史定位。仍需收口几个高频入口。选「回复」只设置引用，关闭键盘时需再次点击输入框。气泡内引用未接入原消息定位。横向工具栏的后排操作没有溢出提示，分享及复制在两层重复。转发文案称可搜联系人，实际搜索已存在且可转发的会话。拍照已调用本机相机，系统确认使用图片、妙讯确认发送各自有作用。图片发送预览还缺可选说明及引用。 [聊天页](/Users/gary/.codex/worktrees/admin-lifecycle-release/marvelsChat/MiaoxunRN/src/features/messages/MessagesScreen.tsx:3445) · [横向菜单截图](/private/tmp/miaoxun-group-pin-android.cIpPiR/03-member-actions.png)
- **状态和样式。** 聊天设置会丢弃未发录音。普通会话的已读逻辑可在浏览历史或设置时按已收到消息推进游标，需按实际展示语义补验。公告、置顶和历史状态可能叠加，消息区布局变化会关闭横栏。讯页公告和提及按钮最小高度 36dp，讯页白底的删除红字对比度 3.34:1。聊天强制使用浅色讯页色板。下一轮同时验窄屏、大字号、键盘、系统返回、读屏和两种外观。原底栏跳动已在独立模拟器修复，当前候选要按聊天返回路径再验。 [未读定位截图](/private/tmp/miaoxun-unread-mention-android.FvutuB/final/01-first-and-next.png)
- **架构和性能。** 保留时间线、分页、消息操作及服务端权限。优先拆开会话容器、输入区、消息时间线、弹层和 Agent 专有展示的更新边界。草稿和滚动状态会重渲染 ChatScreen。历史累积并多次排序，单图到达后重算气泡尺寸，列表图和全屏共用授权下载，iOS 键盘避让走 JS 动画。这些是分析与实测目标。目前缺 iPhone 14 Pro 和普通 Android 的隔离 Release 帧时间、内存和网络数据，用长历史、多图、连发、返回、键盘切换和弱网恢复测试后再判断真实卡顿。
- **验证与顺序。** 本轮为源码和既有截图复核，产品代码未改。当前版本 RN 定向 11 套、176 项通过。整仓检查 RN 155 套、1,878 项通过，`git diff --check` 通过。远端 10 个成功 job 对应基线 `eae185f`。下一轮先修草稿和录音留存、历史窗口已读、回复与操作入口，并跑双端组合流程。随后按性能数据调整时间线和媒体。系统通知、跨网络及后台通话按实际交付范围另验，当前候选未进入生产或新 TestFlight。 [整仓日志](/private/tmp/miaoxun-chat-ui-audit-gate.MQVB6w)

#### 2026-11-25 微信聊天对标第二版 · 群公告变更提醒和已读确认

- **入口和展示。** 群主和管理员从「聊天设置 → 群聊资料 → 编辑群资料」编辑公告，先预览再确认发布或清除。返回编辑保留草稿，取消零写入。成员可从讯页「群公告更新」、聊天顶部横幅或群聊资料打开当前公告。返回保留提醒，只有明确确认才清除本人的提醒。从讯页直接查看与确认时，普通聊天未读独立保留。管理者可看当前启用成员的确认总数。内容更改后按新版本确认，清空撤去提醒。
- **接口、权限和数据。** 认证的群资料 PATCH 发布，`GET /api/chat-groups/:groupId/announcement` 查询，`POST .../announcement/read` 以当前版号确认。迁移 082 在群和成员增加版号与时间，存量公告保留正文且无新增提醒。群锁内校验角色与版本，发布时确认发布者，成功提交后才同步。旧确认返回 409，客户端重读并允许重新确认，超时先核对服务端已读状态。同版本重复确认幂等。非当前启用成员不能访问。后台系统推送仍是独立工作，本功能无需 Worker 或供应商。 [接口合同](../api/chat-group-announcements.md)
- **本地和隔离数据库。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过，RN 155 套、1,878 项。PostgreSQL 18.4 空库应用 81 份迁移至 082，从 081 升级应用一份，重跑无新增，升级前的公告仍可查看。九套相关回归 121 项通过、零跳过，覆盖版本并发、角色、重复确认、离群访问、其它读状态独立与失败回滚。 [整仓日志](/private/tmp/miaoxun-announcement-gate-final.OaUUwN) · [PG 回归](/private/tmp/miaoxun-group-announcement-pg.hF8vwd/serial-regressions-profile-field.tap) · [迁移升级](/private/tmp/miaoxun-group-announcement-pg.hF8vwd/legacy-upgrade-verified.log)
- **模拟器。** iPhone 17（iOS 26.5）和 Pixel 7（API 36）独立包连同一回环 API/PostgreSQL。iOS 群主验证预览、返回编辑、确认发布和人数展示，成员验证关闭后提醒保留、聊天横幅确认后消失。Android 在讯页实时收到同一新版公告，明确确认后原普通消息仍未读，隔离 API 查到确认总数从发布时的一人增长到两人。Android 首轮发现中文 App 时间跟随英文系统语言，改为按 App 语言格式化，双端复验通过。 [iOS 发布](/private/tmp/miaoxun-group-announcement-ios.OsShrj/owner.xcresult) · [iOS 成员复验](/private/tmp/miaoxun-group-announcement-ios.OsShrj/member-final.xcresult) · [Android 最终验证](/private/tmp/miaoxun-group-announcement-android.BT7z8r/latest-source.log) · [跨端记录](/private/tmp/miaoxun-group-announcement-android.BT7z8r/cross-device.log)
- **验证边界。** iPhone 14 Pro 可见且已配对，Android ADB 仅发现模拟器。本阶段实体设备、系统读屏和实际弱网待验。候选在正式工作树，远端 10 个成功 job 对应已提交基线 `eae185f`。生产与 TestFlight 留待既定发布阶段。后续按对标清单推进群治理与系统通知。 [对标清单](../reviews/2026-11-25-wechat-chat-benchmark.md) · [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 微信聊天对标第二版 · 未读提及定位

- **入口与结果。** 讯页点群聊旁的「有人 @ 我」或使用对应辅助操作，按投递顺序定位最早的一条。消息在最近 40 条之外时也能打开原消息附近的历史并标亮。原消息进入前台视口后才提交已读，游标只推进到这一条。可点「下一条未读提及」逐条处理，或返回列表保留后续提醒。点「回到最新」或从普通会话入口打开时按原规则读取。定位失败可重新定位，已读回执失败先读回服务端状态后再提示重试，定位完成前退出不会提交已读。消息已删除、撤回或历史版本变化后使用当前可见历史重新定位。
- **接口、权限与数据。** 认证的 `GET /api/threads/:threadId/unread-mentions/first` 只读本人普通群聊副本及当前历史版本，排除隐藏会话、已读、已删及撤回消息。返回目标 ID、投递游标和历史版本。复用 `GET .../messages/history?around=...` 定位及 `POST .../read` 提交有上限的已读位置。账户隔离、读取校验和同步由既有 API 和 PostgreSQL 承担，复用 080 部分索引，无新迁移和 Worker。离群成员可定位本人保留历史里的未读提及。 [接口合同](../api/chat-group-mentions.md#定位未读提及)
- **自动化证据。** 整仓检查和 `git diff --check` 通过，RN 154 套、1,863 项。隔离 PostgreSQL 18.4 的 9 个相关套件共 118 项通过、零跳过。验了目标超出最新 40 条、自己的消息副本、顺序、撤回、删除、清空和只读查询不动游标。实际查询使用部分索引直取第一条。 [整仓检查](/private/tmp/miaoxun-unread-mention-check.6G0Dit) · [数据库回归](/private/tmp/miaoxun-unread-mention-pg.pg2qVY/serial-regressions.tap) · [查询计划](/private/tmp/miaoxun-unread-mention-pg.pg2qVY/explain-target.log)
- **模拟器与边界。** iPhone 17（iOS 26.5）、Pixel 7（API 36）独立安装，连接真实回环 API/PostgreSQL。iOS 首轮发现靠近最新的第二个目标没滚进视口，改为让独立历史窗口测量实际气泡位置并复验。双端通过最早提及定位、后续提及保留和回到最新。Android 最终源码另验证「下一条」逐条推进，普通末条留待回到最新。实体设备、VoiceOver/TalkBack 播报、实际弱网和生产待验，TestFlight 留待聊天阶段齐备。远端 10 个 job 成功对应已提交基线 `eae185f`。下一项为群公告变更提醒和已读确认。 [iOS 复验](/private/tmp/miaoxun-unread-mention-ios.sjlcwQ/final-smoke.xcresult) · [Android 返回保留](/private/tmp/miaoxun-unread-mention-android.FvutuB/flows.log) · [Android 逐条定位](/private/tmp/miaoxun-unread-mention-android.FvutuB/final/next.log) · [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 微信聊天对标第二版 · 群消息置顶与原消息定位

- **入口与展示。** 群主和管理员在已发送的可见群消息上「长按 → 妙讯工具 → 更多 → 置顶消息」，选 24 小时、7 天或长期，默认 24 小时。每群一条置顶，替换和取消置顶均需确认，取消确认零写入。当前群成员点聊天顶部横幅可定位并标亮本人的原消息，超过首批 40 条时加载该消息附近的历史。「回到最新」返回主时间线。角色变化、消息失效、网络错误和并发冲突有显式提示。回执丢失或冲突后重新读取，若仍需修改再由用户确认。
- **接口、权限和数据。** 认证的 `GET/PUT/DELETE /api/threads/:threadId/group-pin` 使用本人会话 ID。迁移 081 保存群级逻辑消息键、置顶版本和期限。后台按当前成员角色及个人历史版本投影消息，只有群主或管理员可用当前版本修改。个人删除或清空只隐藏本人内容。新成员没有旧消息副本时也看不到原消息内容，管理者可取消不可见置顶。全局撤回与清除置顶在同一事务，成功后通知当前群成员，在线和重连读取权威状态。到期按服务端时间计算，无 Worker 依赖。 [接口合同](../api/chat-group-message-pin.md)
- **本地和隔离数据库。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过，RN 153 套、1,855 项。PostgreSQL 18.4 空库应用 80 份迁移至 081，从 080 升级应用 1 份，重跑无新增。群聊等 9 个回归套件共 117 项通过、零跳过，覆盖角色、并发、个人历史隔离、晚加入、撤回、到期和提交失败时的通知。 [整仓日志](/private/tmp/miaoxun-group-pin-check.kfkjBm) · [新库](/private/tmp/miaoxun-group-pin-pg.SE8SMm/api_migration-081.log) · [升级](/private/tmp/miaoxun-group-pin-pg.SE8SMm/upgrade_migration-081.log) · [PG 回归](/private/tmp/miaoxun-group-pin-pg.SE8SMm/serial-final-081.tap)
- **模拟器。** iPhone 17（iOS 26.5）与 Pixel 7（API 36）使用独立包、合成账户与同一套回环真实 API/PostgreSQL。iOS 验证原消息定位、回到最新、取消替换及取消置顶确认、完成替换和解除。Android 普通成员可定位 40 条之外的本人副本，菜单按权限隐藏写入动作。管理员取消两种确认后，服务端版本与原置顶保持；停在相同聊天时，收到 iOS 确认替换和解除并自动更新横幅。 [iOS 定位和取消](/private/tmp/miaoxun-group-pin-ios.vhbvk0/final-jump-cancel.xcresult) · [iOS 写入](/private/tmp/miaoxun-group-pin-ios.vhbvk0/final-write.xcresult) · [Android 普通成员](/private/tmp/miaoxun-group-pin-android.cIpPiR/member.log) · [Android 管理员](/private/tmp/miaoxun-group-pin-android.cIpPiR/manager.log) · [跨端同步](/private/tmp/miaoxun-group-pin-android.cIpPiR/cross-device.log)
- **验证边界与下一步。** 改动保留在正式工作树。远端 Repository Quality 的 10 个 job 成功，对应已提交基线 `eae185f`。实体 iPhone 和 Android、VoiceOver/TalkBack 播报、真实弱网和生产仍待验。TestFlight 留待聊天功能阶段齐备。接下来做点按未读提及定位原消息，再补群公告变更提醒和已读确认。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310) · [对标清单](../reviews/2026-11-25-wechat-chat-benchmark.md)

#### 2026-11-25 微信聊天对标第二版 · 全体提及与管理撤回

- **全体提及。** 在群输入框键入 `@`，群主和管理员可从成员列表选「全体成员」。发送二次确认，取消保留草稿和提及。认证消息 POST 发送 `userId: "all"` 及正文 UTF-16 范围。服务端在群行锁内检查权限，提醒提交时在群且账号启用的其他成员。转发与引用不再次触发提醒。本期通过站内会话和气泡提示，角色变化显示错误并可编辑文字重新选择。 [接口合同](../api/chat-group-mentions.md)
- **管理撤回。** 群消息「长按 → 妙讯工具 → 更多 → 管理撤回」确认后调用认证 recall 路由的 `moderation` 模式，取消零写入。群主可撤回其他发送者，管理员可撤回普通或已离群成员，管理窗口 24 小时，作者本人仍用 60 秒撤回，离群后保留本人原有撤回权限。服务端验证当时的角色及消息可见性，原文、各会话副本、引用、未读提及和附件访问同事务更新。新引用对没有原消息副本者仅显示「原消息不可用」，此次同时修复了旧引文在撤回后可能残留的预览。独立的已转发副本按原转发合同保留。App 显示「管理员撤回了一条消息」，WebSocket 和增量同步传播结果。沿用 PostgreSQL 及现有元数据，无新增迁移、Worker 或供应商。 [权限和失败状态](../api/chat-group-management.md#管理撤回群消息)
- **数据库与整仓。** 空库应用至 080，沿用已有字段。九套隔离 PostgreSQL 回归覆盖全体提及的角色、降权与重试、退群与停用、只对实际收件人提示、撤回时限与角色锁、发送者与管理员并发、旧引文清理和失败回滚。另用独立隔离库复验普通撤回、Agent 替身和 bootstrap 合同 9 项，修正两项在原 HEAD 即过期的实时事件断言。整仓检查 RN 151 套、1,845 项通过，Backend 1,188 项通过、473 项按环境跳过。 [整仓](/private/tmp/miaoxun-group-moderation-repository-final.06J4Wf) · [PG 相邻回归 112 项](/private/tmp/miaoxun-group-moderation-pg.oa6hT0/serial-regressions-with-race.tap) · [最终群聊 52 项](/private/tmp/miaoxun-group-moderated-recall.QbPr5Q/group-chat-final.tap) · [直聊与 Agent 替身](/private/tmp/miaoxun-group-moderated-recall.QbPr5Q/recall-contract-final.tap)
- **对标复核。** 按群主、管理员、普通成员和已退群成员重新盘点。明确剩余群消息置顶与定位、群公告提醒、禁言、举报与解散、提及定位、系统推送、群送达及已读披露，并保留当前微信版本及平台差异待对照。 [群聊场景表](../reviews/2026-11-25-wechat-chat-benchmark.md#群聊角色与常用操作复核)
- **双端模拟器。** iPhone 17 独立包接真实隔离 API，两个 XCUITest 通过，覆盖全体提及取消及确认、管理撤回取消及确认。Android Pixel 7 真正使用连续长按并滑入「更多」，取消零写入，确认后核对三个真实消息副本及撤回提示。同一 API 的实时连接把 iOS 全体提及送到 Android，已核对两个接收者和发送者的各自副本。Android 全体提及选择、取消零写入及确认发送均通过。用连续手势和键盘实际按钮复验，接收者两份副本带提醒且发送者无本人提醒。 [iOS 回归](/private/tmp/miaoxun-group-moderation-ios.BXw1EJ/qa-final.xcresult) · [Android 管理撤回](/private/tmp/miaoxun-group-moderation-android.lqCw9D/moderate-final-verified.log) · [Android 跨端提醒](/private/tmp/miaoxun-group-moderation-android.lqCw9D/00-ios-broadcast-on-android.png) · [Android 全体提及](/private/tmp/miaoxun-group-moderation-android.lqCw9D/mention-final-confirmed.log)
- **发布边界。** 已配对 iPhone 14 Pro 可见，ADB 只发现模拟器。实体设备、VoiceOver/TalkBack 和生产待验。改动保留在本地，远端 10 个成功 job 对应原基线 `eae185f`。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 微信聊天对标第二版 · 群内昵称与群聊提及

- **入口与结果。** 当前群成员从「聊天设置 → 群聊资料 → 我在本群的昵称」编辑本人昵称，留空恢复个人资料名称，取消零写入。新群聊消息和输入提示使用当前群昵称，既有气泡保留原发送名称。在群聊输入 `@` 后按昵称或资料名称筛选并选择成员，退回关闭保留文字，修改提及文字解除对应绑定，重开会话保留未发送草稿及绑定。发送后消息正文突出提及范围，只有被提及成员的副本展示本人提示和未读标记。引用或转发不会再触发提及。
- **接口、权限和数据。** 认证的 `PATCH /api/chat-groups/:groupId/nickname` 使用群版本并限定本人，`POST /api/threads/:threadId/messages` 校验至多 20 个显式 UTF-16 提及范围、目标仍在群且启用，成员变化时提示重新选人。失败消息可编辑文字后重新选择，原标识重试读取原提交结果。080 新增成员昵称字段和未读提及部分索引。群锁内更新成员、写入消息副本，提交后通过认证实时及增量同步推送变化。未读提示独立于最近 40 条，读取、删除、清空和撤回更新。不依赖 Worker 或付费供应商。 [接口合同](../api/chat-group-mentions.md)
- **本地与 PostgreSQL。** 整仓检查和 `git diff --check` 通过，RN 151 套、1,836 项，Backend 1,188 项通过、463 项按环境跳过。隔离 PostgreSQL 18.4 的空库、079→080 升级及重跑通过，群成员、历史、偏好、二维码及申请保留。九套相关回归共 103 项通过、零跳过。独立真实 WebSocket 验证同一接收账号双登录会话重复连接、旁观者无私有提示、改名后原请求幂等及撤回清标记。五万条消息的执行计划使用新索引。 [整仓日志](/private/tmp/miaoxun-group-mentions-repository-final.rvufqv) · [PG 回归](/private/tmp/miaoxun-group-mentions-pg.URgD9H/serial-regressions-verified.tap) · [升级](/private/tmp/miaoxun-group-mentions-pg.URgD9H/upgrade-verify.log) · [实时](/private/tmp/miaoxun-group-mentions-pg.URgD9H/realtime-verified.log)
- **双端模拟器连接真实隔离 API。** iPhone 17（iOS 26.5）独立签名包通过三项 XCUITest，验证保存群昵称、输入 @、选人发送、向 Android 发出提及和接收 Android 提及的会话及消息提示。Pixel 7（API 36）验证昵称取消零写入、确认保存、输入并选人、双向真实消息副本、实时收到 iOS 提及和读后清除会话提示。首轮 Android 键盘遮挡成员选项，按聊天区域与键盘实际重叠调整布局并复验通过。iOS 首轮测试修正登录字符输入及输入框定位。Android→iOS 的最终会话标记是重新进入后的持久状态验证。 [iOS 昵称与发送](/private/tmp/miaoxun-group-mentions-ios.ab4lfk/real-flows.xcresult) · [iOS → Android](/private/tmp/miaoxun-group-mentions-android.sqoZPO/cross-device.log) · [Android → iOS](/private/tmp/miaoxun-group-mentions-ios.ab4lfk/android-to-ios-final.xcresult) · [Android 键盘](/private/tmp/miaoxun-group-mentions-android.sqoZPO/debug-picker-inset.log)
- **发布边界与后续。** 本地候选保留在正式工作树。远端 Repository Quality 的 10 个 job 成功，对应基线 `eae185f`。本轮模拟器连接同一隔离 API/PostgreSQL，接口存活，整服务 readiness 因该环境未启动 AI 与检索 Worker 返回 503。实体真机、VoiceOver/TalkBack 和生产待验，TestFlight 留待功能阶段齐备。下一项为群重要消息。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 微信聊天对标第二版 · 群二维码与入群审批

- **入口与结果。** 群主或管理员从「群聊资料 → 群二维码」生成 24 小时有效的二维码，可确认换码或停用，从「入群审批」查看待处理申请并确认同意或拒绝。申请人经「讯 → + → 扫一扫」预览群名并确认提交，原名片扫描仍进入公开资料。在「讯 → + → 入群申请」可刷新状态、确认撤回待审批申请、打开已通过且仍可访问的群聊。扫码预览及取消确认均零写入。进入申请页或手动刷新可查看审批结果。
- **后端权限与数据。** 认证接口分离群主/管理员和申请人。079 新增二维码摘要与申请记录，每群仅有一个有效码，原码只在生成时返回，已提交申请不受换码、停用或过期影响。每账号每群只保留一条待处理申请。审批、角色校验、人数上限、成员关系、个人会话和群投影在同一事务中确认。新人只收到加入后的消息，重入保留原个人历史且不补缺席期。会话变化在提交后发同步提示。并发冲突、无效码、权限变化、群满与请求失败显示明确结果，无 Worker 依赖。 [接口及发布顺序](../api/chat-group-join.md)
- **隔离 PostgreSQL。** 18.4 新库应用 78 份迁移至 079，078 → 079 验证旧群、成员、消息副本及会话偏好保留，重跑零新增。九套真实认证 HTTP 与 WebSocket 回归共 98 项通过、零跳过，覆盖码摘要、轮换失效、无管理人、审批权限、并发批准与撤回、群容量和待审批上限、事务回滚和历史隔离。 [回归日志](/private/tmp/miaoxun-group-join-pg.OmttgU/serial-regressions-verified.tap) · [升级日志](/private/tmp/miaoxun-group-join-pg.OmttgU/upgrade-verified.log)
- **本地与 iOS 模拟器。** 整仓检查通过，RN 150 套、1,825 项，Backend 1,188 项通过、458 项按环境跳过，隔离数据库证据见上。iPhone 17（iOS 26.5）独立包对接回环替身，两项 XCUITest 通过，覆盖群码生成、取消重生成与停用、确认停用、取消拒绝、确认批准、申请列表、取消/确认撤回及同步打开群聊。首轮两条用例共用替身状态，拆开复位后通过。截图检查修复了主操作按钮对比度，重建后再次复测。 [整仓日志](/private/tmp/miaoxun-group-join-repository-verified.YDIaKF) · [iOS 管理端](/private/tmp/miaoxun-group-join-ios.VcNAlW/locale-manager.xcresult) · [iOS 申请端](/private/tmp/miaoxun-group-join-ios.VcNAlW/locale-applicant.xcresult)
- **Android 模拟器。** Pixel 7（API 36）使用新编译的隔离调试包、Metro 当前源码和回环替身。虚拟后摄识别合成群二维码，读取预览及返回取消时零提交，再扫码确认后进入待审批。生成、确认停用、审批、撤回和打开群聊的五项操作通过。复验修正了 Android 系统返回优先收起撤回确认，以及中文界面的日期和 24 小时时间显示。 [Android 编译](/private/tmp/miaoxun-group-join-android.bdIKJ3/compile.log) · [扫码](/private/tmp/miaoxun-group-join-android.bdIKJ3/camera-smoke-localized.log) · [最终界面复验](/private/tmp/miaoxun-group-join-android.bdIKJ3/smoke-localized.log)
- **发布边界与下一步。** 正式工作树保留本地候选。远端 Repository Quality 10 个 job 成功，覆盖已提交的 `eae185f`。主机识别到已配对 iPhone 14 Pro，ADB 只列出 Android 模拟器。实体摄像头、VoiceOver/TalkBack、两台设备连接同一隔离 API 的完整流程及生产仍待验。TestFlight 留待功能阶段齐备。下一项为群内昵称及群 @。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 微信聊天对标第二版 · 群聊资料与管理权限

- **入口、权限与结果。** 普通群聊从「聊天设置 → 群聊资料」查看群名称、公告和成员角色。群主和管理员可以编辑资料与邀请互为好友的用户，管理员只可移出普通成员。群主可设置管理员、移出其他成员或转让群主，多人群转让后才可退出。邀请仅提交所选好友，每群最多 50 人。移出、角色变更、转让和退出均有确认，取消零写入。失败维持上次确认状态。版本或权限冲突时读回当前状态，需要重新选择才能产生新写入。
- **API、数据库与同步。** 认证群资料、邀请、角色、移出、转让、退出接口以活跃群成员资格和服务端角色校验为准。078 将群主身份与建群幂等主体分离，存储公告、角色、离开原因和群版本。群管理和消息发送、转发共用群锁，资料及会话投影原子更新，提交后向受影响账号发增量同步提示。成员退群或被移出后保留个人历史、搜索与原有附件，停止当前资料读取、发送和新附件上传。重新受邀沿用原会话，离开期间消息不补发。注销账号后可由仍在群的成员接任群主。功能不依赖 Worker。 [接口与权限](../api/chat-group-management.md)
- **本地与 PostgreSQL。** 整仓检查和 `git diff --check` 通过，RN 148 套、1,814 项。隔离 PostgreSQL 18.4 从零应用 77 份迁移至 078，二次执行零新增。077→078 验证既有历史、偏好和建群幂等记录保留，并核对创建者在群、已退出、已注销、停用及空群等回填情况。九套串行专项共 90 项、零跳过，含角色权限、过期写入与事务回滚、群容量并发、移出后旧附件与新上传、再入群及注销继任。 [整仓日志](/private/tmp/miaoxun-group-management-repository.SavfBy) · [PG 回归](/private/tmp/miaoxun-group-management-pg.N2Slch/serial-regressions-verified.tap) · [升级](/private/tmp/miaoxun-group-management-pg.N2Slch/upgrade.log)
- **模拟器。** iPhone 17（iOS 26.5）用独立包和回环 HTTP/WS 替身通过 2 项 XCUITest，验证群主编辑失败重试、邀请、角色确认与取消、移出和转让，以及普通成员被移出后保留历史。首次测试在群成员按钮的组合无障碍标签中找独立角色文本，改用实际按钮标签后通过。Pixel 7（API 36）用隔离调试壳、Metro 当前源码和同合同替身，验证公告失败重试、邀请、系统返回取消移出、确认后移出，以及实时收到本账号被移出后进入历史只读状态。 [iOS 群主操作](/private/tmp/miaoxun-group-management-ios.WgDInA/owner-verified.xcresult) · [iOS 移出](/private/tmp/miaoxun-group-management-ios.WgDInA/group-removed.xcresult) · [Android 日志](/private/tmp/miaoxun-group-management-android.B1VwkH/retest.log)
- **交付边界。** 本轮源码留在正式工作树，`main` 和 `origin/main` 仍为 `eae185f`，对应远端 Repository Quality 10 个 job 成功。真机、VoiceOver/TalkBack 实际操作、两台 App 连接真实隔离 API 和生产链路待验。群二维码、入群审批、群内昵称、群 @ 和群重要消息为后续功能。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 微信聊天对标第二版 · 分类查找聊天记录

- **入口与结果。** 普通私聊、群聊经「聊天设置 → 查找聊天记录」可组合关键词、日期与图片、视频、文件、语音类型。日历支持单日及连续日期，按设备时区计算自然日。群聊可从本人留存记录中选择实际发言者，退群后的本人历史也可查找。筛选后由用户提交，结果展示摘要、媒体名称、发送者和时间，点结果定位原消息。取消日期或成员选择保留原条件，重置清空条件和结果。失败重试保留查询，空结果单独显示。清空历史、切换会话或更换条件后旧请求失效，已同步的删除和撤回移除结果，迟到的定位不会覆盖更新的选择。
- **认证接口与数据库。** `POST /api/threads/:threadId/messages/search` 支持组合过滤和游标，`GET /api/threads/:threadId/messages/search/senders` 仅返回本人的普通群聊历史发言者。两者只读登录者当前历史版本，排除删除、撤回与工作区消息，按权限验证会话归属。附件分类匹配真实关联记录。旧游标、查询超时分别返回明确的 409、503。新增 077 发送者索引，复用原聊天数据及 076 分页索引，功能无需 Worker 或外部供应商。 [接口合同](../api/chat-message-search.md)
- **本地与隔离库。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过，RN 147 套、1,807 项。隔离 PostgreSQL 18.4 从零应用 76 份迁移至 077。076→077 保留既有消息、发送者、偏好与历史版本，二次迁移无变更。分类、正文、分页、附件、跨账号权限及相邻聊天功能共 79 项通过、零跳过。复核转发时修正测试对已选来源副本时间的断言。跨套件迁移锁冲突后，用串行回归复验。 [整仓日志](/private/tmp/miaoxun-history-filters-repository.tRe34i) · [PG 回归](/private/tmp/miaoxun-history-filters-pg.Nzjxnt/serial-regressions.tap) · [升级记录](/private/tmp/miaoxun-history-filters-pg.Nzjxnt/verified-upgrade.log)
- **模拟器。** iPhone 17（iOS 26.5）用独立 QA 包与回环 HTTP/WS 替身跑通 4 项，覆盖关键词与旧消息定位、分类和日期、组合筛选与失败重试、同账号删除使未加载的旧结果消失。Pixel 7（API 36）使用隔离调试壳和 Metro 当前源码，验证媒体单筛、组合空态、系统返回取消日期、重置、旧消息定位，以及群成员叠加图片和昨天后原条件重试。修复 Android 跟随系统英文显示中文日历的问题和日历逐周布局，并在 iOS 与 Android 复验。 [iOS 最终源码定位复测](/private/tmp/miaoxun-history-filters-ios.h3mhgZ/delivery-keyword.xcresult) · [iOS 数据同步](/private/tmp/miaoxun-history-filters-ios.h3mhgZ/final-revoke.xcresult) · [iOS 中文日历](/private/tmp/miaoxun-history-filters-ios.h3mhgZ/final-calendar-media.xcresult) · [Android 验收](/private/tmp/miaoxun-history-filters-android.rfGicw/final-retest.log)
- **验证边界与下一步。** 既有 40 条为首次加载页大小，正常可继续翻到最早留存历史。「删除会话」隐藏列表项，清空聊天记录影响本人历史。改动留在正式工作树。最新远端 Repository Quality 的 10 个 job 通过，对应已提交基线 `eae185f`。双端连接真实隔离 API、实体设备、VoiceOver/TalkBack 及生产仍待验。下一阶段为群资料与管理权限。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 微信聊天对标第二版 · 聊天历史分页

- **入口与结果。** 讯页普通私聊和群聊先显示最新 40 条。向上滑至上边缘或点「加载更早消息」后在上方接入旧记录，按实际可见消息位置恢复滚动。加载中同一页只请求一次，失败保留已加载消息并可重试原游标，到头显示对应状态。聊天设置里的关键词搜索可定位现有消息或打开较早结果附近的独立窗口。查看旧记录期间收到的新消息留在主时间线，「回到最新」返回且显示最新消息。离开会话、切账号或清空历史后，旧请求结果失效。
- **接口、权限与数据库。** 已认证的 `GET /api/threads/:threadId/messages/history` 支持 `before`、`around` 与 1–80 的 `limit`。后端按账号会话副本、普通聊天及当前历史版本读取，已退出群聊可以读取本人的留存历史。单条删除游标所指消息后仍能翻页，清空后旧游标返回 409，已撤回和删除的目标不能重新定位。新版请求对 bootstrap、sync、联系人开聊和群创建重放启用窗口模式。增量同步保留新消息和本人删除回补，旧撤回及引用修正单列。迁移 076 增加三个索引，分页不依赖 Worker。 [接口合同](../api/chat-message-history.md)
- **数据库、质量门与 CI。** 隔离 PostgreSQL 18.4 新库应用 75 份迁移至 076，075 升级验证既有记录和偏好保留，迁移重跑零变更。认证 HTTP、实时同步及相邻聊天回归共 76 项通过、零跳过，覆盖同时间戳分页、删除游标边界、清空、群退出、越权、43 条增量突发、撤回与引用回补。50,000 条合成记录的执行计划使用分页索引倒序读取 41 行。修正转发重试补齐微秒字段，恢复首次和幂等重试响应一致。整仓检查和 `git diff --check` 通过，RN 145 套、1,799 项。远端基线 `eae185f` 的 Repository Quality 10 个 job 成功，当前改动留在正式工作树。 [PG 回归](/private/tmp/miaoxun-history-pg.V7uAOW/regressions-final.tap) · [升级](/private/tmp/miaoxun-history-pg.V7uAOW/upgrade.log) · [查询计划](/private/tmp/miaoxun-history-pg.V7uAOW/explain.log) · [整仓日志](/private/tmp/miaoxun-chat-history-final.IgdwMg) · [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)
- **模拟器与剩余。** iPhone 17（iOS 26.5）独立包连接回环 API/WS 替身，3 项 XCUITest 通过，覆盖实际气泡锚点、失败重试到头、搜索定位后收到新消息并返回最新，以及离开页面后的迟到请求。首轮发现原生列表自动保位不足，补实际气泡坐标校正和返回最新的滚动触发后复验。Pixel 7（API 36）独立调试壳以 Metro 当前源码连接同合同的回环替身，104 条历史分三次，保持同一条气泡 Y=865px，验证 503 后原游标手动重试、到头及回到最新。实体设备、VoiceOver/TalkBack 播报、App 连真实隔离 API 和生产链路待验。TestFlight 留待当前功能阶段齐备。下一项是按日期、群成员和媒体类型分类查找。 [iOS 分页](/private/tmp/miaoxun-history-pagination-ios.Lv3kOr/measured-anchor.xcresult) · [iOS 搜索](/private/tmp/miaoxun-history-pagination-ios.Lv3kOr/measured-search.xcresult) · [iOS 离开页面](/private/tmp/miaoxun-history-pagination-ios.Lv3kOr/measured-scope.xcresult) · [Android 日志](/private/tmp/miaoxun-chat-history-android.N55NCY/second-smoke.log)

#### 2026-11-25 微信聊天对标第二版 · 会话列表管理

- **入口与展示。** 讯页普通私聊和群聊点按进入原对话，左滑显示置顶、已读或未读和「更多」，一次展开一行。长按或读屏的「会话操作」打开菜单，可切换免打扰、删除会话或清空聊天记录。置顶调整排序，手动未读显示圆点，真实未读继续显示数量。删除会话只隐藏本人列表项并从最近转发目标和未读汇总移除，联系人仍可打开已有私聊，真实新消息会恢复列表项。清空保留会话和已有设置，仅软删除本人当时的历史，保留其他成员副本。取消确认零写入。服务端拒绝或回执丢失时显示错误，尝试读回真实状态，清空和删除不会自动重发。
- **接口、权限与数据。** 认证的 `PATCH /api/threads/:threadId/preferences`、`POST .../read`、`POST .../hide`、`POST .../clear-history` 和 `GET .../state` 管理本人会话副本。退出群聊后仍可管理本人历史。迁移 075 增加隐藏、手动未读和历史版本，复用偏好版本做并发检查。清空与发送使用同一会话锁，旧历史回包按版本过滤。认证 WebSocket 向同账号推送 `thread.management.changed`，断线后由增量同步补齐。功能无 Worker 依赖，免打扰目前为会话偏好。 [接口合同](../api/chat-thread-management.md)
- **隔离数据库。** PostgreSQL 18.4 的新库从零应用到 075，共 74 份迁移。另验了从 074 升级，原会话、消息及置顶、免打扰保留。真实认证 HTTP 和 WebSocket 的会话管理、群聊与转发、删除、输入、搜索、附件和回执等回归共 73 项通过、零跳过。定向服务端合同 21 项通过。 [回归日志](/private/tmp/miaoxun-thread-final-pg.M1xkZb/regressions.tap) · [升级日志](/private/tmp/miaoxun-thread-final-pg.M1xkZb/upgrade.log)
- **iOS 模拟器。** iPhone 17（iOS 26.5）用独立模拟器包及回环 API/WS 替身通过 3 项 XCUITest。覆盖点按进原聊天、左右滑和按钮可访问状态、长按、排序、手动未读、免打扰、两种确认的零写入取消、隐藏后唤回、清空历史、服务端 503 后状态保留与重试，以及同账号实时置顶。收起后的圆角露底已修正，最终包复测通过并核对闭合截图。 [偏好操作](/private/tmp/miaoxun-conversation-management-ios.mcsD4R/release-candidate-preferences.xcresult) · [历史操作](/private/tmp/miaoxun-conversation-management-ios.mcsD4R/release-candidate-history.xcresult) · [失败与同步](/private/tmp/miaoxun-conversation-management-ios.mcsD4R/release-candidate-remote.xcresult) · [圆角复测](/private/tmp/miaoxun-conversation-management-ios.mcsD4R/geometry-final-preferences.xcresult)
- **Android 模拟器。** Pixel 7（API 36）用隔离调试壳、Metro 当前源码和回环 API/WS 替身通过左滑、系统返回收起、长按操作菜单、取消零写入、确认隐藏后新消息唤回，以及确认清空后保留会话和相邻群聊。首轮脚本从系统返回边缘起手，改从列表内起手复测。闭合后按钮退出可操作与可访问状态，补了来回二楼时过期手势不会再展开会话的回归。最终包复验时模拟器 System UI 在冷启动后短暂无响应，恢复后 3 条流程通过。 [Android 日志](/private/tmp/miaoxun-conversation-management-android-final.eotuyV/smoke.log)
- **整仓检查。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 通过，RN 145 套、1,796 项，Backend 1,188 项通过、444 项按环境跳过。隔离 PostgreSQL 专项另跑并记录在上文。`git diff --check` 通过。 [整仓日志](/private/tmp/miaoxun-conversation-management-candidate.BAMowK)
- **交付边界。** 本次改动在正式工作树 `/Users/gary/.codex/worktrees/admin-lifecycle-release/marvelsChat`，`main` 与 `origin/main` 当前均为 `eae185f`，保留此前第一版改动。远端 Repository Quality 该基线 10 个 job 全部成功。双端 App 同连真实隔离 API、实体设备、VoiceOver/TalkBack 实际播报和生产链路仍待验，TestFlight 留待本轮聊天能力齐备后统一准备。下一项是长历史向前分页与滚动锚点，随后做按日期、成员和媒体类型分类查找。 [远端基线](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 微信聊天对标第一版

- **原位消息操作。** 聊天长按仍先打开妙讯工具，经「更多」进入贴着消息的横向栏。多选保留原消息列表、头像和时间，左侧勾选、顶栏计数、底部切换为转发和删除。在当前已加载消息内可选 20 条。单条和批量删除共用轻量确认，取消保留勾选，成功后返回聊天，部分失败只重试未确认项。现有单条 DELETE 与批量 POST 继续限制在调用者副本，普通聊天对本人设备发删除事件。草稿及历史过滤沿用原逻辑。
- **转发。** 单条与多条共用可搜索的最近会话、内容确认和收件人选择。逐条转发沿用原 API 与各条幂等键。合并转发提交一次事务，在目标会话显示实存的「聊天记录」卡片，点开后读取服务端快照。认证、来源归属、目标好友或群成员权限、目标副本附件读权限均由后端执行。合并读取只输出发送者名称、时间、正文与已经重新授权的附件。原消息删除或撤回不影响已转发快照；撤回目标卡片会撤销对应读取。无新增迁移、Worker 或供应商。 [接口合同](../api/chat-message-forward.md)
- **媒体发送。** 私聊和群聊的拍摄、相册、视频、文件都在原生选择后进入妙讯预览，预览点发送才上传并发消息。继续选图和重拍可以在预览中完成，退出或取消保留原文字与引用。照片独立发送，文件和视频展示会随消息发送的文字和引用。上传失败只重试未完成的附件，已有失败气泡继续按其原内容及请求键重试。文件和视频沿用 App 私有临时副本的显式释放，照片临时 URI 由系统选择器与操作系统管理。普通聊天中位置、联系人等未接通的入口暂不展示。
- **当前证据。** 隔离 PostgreSQL 18.4 应用 73 份迁移，输入状态、删除、群聊及单条/合并转发、搜索、附件和回执共 61 项通过、零跳过。iPhone 17（iOS 26.5）用独立包和回环替身通过 3 项，覆盖原位多选、取消删除零请求、一次确认删除、相邻消息保留、搜索目标后合并一次写入和打开目标记录，以及系统相册选两张、取消零上传、确认后两次上传和一条消息。相机不可用时没有写入。Pixel 7（API 36）用独立调试壳、Metro 当前源码和回环替身，通过原位勾选、转发取消保留选中并零写入、按顺序一次合并转发及目标卡片读取。相机实拍、文件和视频原生选择器的新版实机操作仍待验，相关取消、上传失败和重试已有 RN 测试。 [PostgreSQL 日志](/private/tmp/miaoxun-merged-forward-pg.2d96KU/verified-final.tap) · [iOS 删除](/private/tmp/miaoxun-chat-v1-ios.h1bNYL/inline-delete.xcresult) · [iOS 转发](/private/tmp/miaoxun-chat-v1-ios.h1bNYL/inline-forward.xcresult) · [iOS 相册](/private/tmp/miaoxun-chat-v1-media-ios.epPuLB/media.xcresult) · [Android 记录](/private/tmp/miaoxun-chat-v1-android.BfXYfa/smoke.log)
- **发布及后续。** 改动留在正式工作树。当前远端基线为 `eae185f`，真机、TestFlight 和生产链路留待既定阶段。会话列表管理、历史分页和分类找回、群管理、系统通知、跨端和通话按全量对标清单的后续阶段推进。 [对标清单](../reviews/2026-11-25-wechat-chat-benchmark.md)
- **界面和整仓复验。** Android 截图发现 App 切中文后转发记录仍按系统英文格式显示时间，已改为跟随 App 语言并复测通过。`MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过，RN 144 套、1,787 项。 [Android 最终记录截图](/private/tmp/miaoxun-chat-v1-android.BfXYfa/04-record-app-locale.png) · [整仓日志](/tmp/miaoxun-chat-v1-delivery.kwguvu)

#### 2026-11-25 微信聊天全链路对标

- 以个人微信的私聊、群聊和会话管理为范围，已完成当前源码与公开资料的首轮盘点。主要交互缺口包括多选离开原聊天、单条与多条转发分开、拍照与相册提交语义分叉、普通聊天展示未接通的位置和联系人入口。另列出列表手势、长历史分页、分类搜索、群管理、系统通知、通话、隐私与记录迁移等工作。微信版本与双平台真机交互待按场景核对。本轮更新对标文档。 [对标范围、现状和源码参考](../reviews/2026-11-25-wechat-chat-benchmark.md)

#### 2026-11-25 输入提示与删除同步修复

- **输入提示。** 普通私聊和群聊继续从聊天输入框经认证的 `/api/realtime` 发布状态。投递前由同一次 PostgreSQL 查询校验发送者在线模式、双方好友或群成员身份、会话归属及两端登录会话。校验使用查询开始时已提交的数据。默认每连接每秒最多发起一次开始状态校验，快速重输及跨会话切换只保留最新开始请求；停止、断开或过期会取消等候，已显示的状态按停止事件或最多 6 秒有效期清除。草稿仍留在本机，状态只在单 API 进程内存中。 [输入状态合同](../api/chat-typing.md)
- **消息删除。** 聊天横向工具栏的单条删除使用现有 `DELETE /api/threads/:threadId/messages/:messageId`，多选删除沿用原 POST 接口、确认取消及逐条状态。普通聊天的删除只写调用者副本的 `deleted_at`，向同账号的设备同步已删 ID，增量同步可补齐。迟到历史不会恢复已删气泡，当前或重开的草稿清除已确认删除的引用并保留文字。未确认或取消时保留引用，键盘发送与删除确认交错时保留最新文字并提示再次发送。Agent 历史删除沿用原响应。无新增迁移、Worker 或付费供应商操作。 [删除合同](../api/chat-message-forward.md#多选删除)
- **验证。** 新建回环 PostgreSQL 18.4 并应用 73 份迁移，输入状态、单条与批量删除、群聊、搜索、送达回执及附件共 59 项通过、零跳过。实连 WebSocket 验证同账号两个会话都收到单条删除、其他账号保留原副本。iPhone 17（iOS 26.5）回环替身实测旧包在删除后仍有引用，最终源码重建的独立包复测 1 项通过，确认引用消失、草稿和相邻消息仍在、只发送一次删除。整仓检查及 `git diff --check` 通过，RN 144 套、1,781 项。 [PostgreSQL 回归](/private/tmp/miaoxun-chat-fix-pg.yOPuaD/regressions.tap) · [iOS 复测](/private/tmp/miaoxun-chat-review-fix-qa.hRMv1D/final-quote.xcresult)
- **发布边界。** 批量删除 PostgreSQL 专项已加入 CI 矩阵，仍要求实际运行且零跳过。当前改动留在正式工作树，远端结果仍是 `eae185f` 的 10 个 job 成功。本轮未重跑 Android 模拟器，实体设备、两台 App 连接同一真实隔离 API 的完整联调、生产和 TestFlight 仍待验。Android 收键盘、iOS VoiceOver 和照片私有临时副本清理继续保留在复验清单。

#### 2026-11-25 聊天链路独立复核

- **结论。** 普通私聊和群聊的输入状态主路径成立。认证 WebSocket 使用接收方的会话副本，数据库只读权限，草稿留在本机。已复现快速清空重输时开始帧被每连接 1 秒限流丢弃，短输入可能完全不显示。权限名单查询与登录会话校验分两步，源码确认其间切隐身、退群或撤销好友时仍可能使用旧名单发送在途提示。先处理最新有效输入的限流合并和投递前的权限边界，补默认限流参数及权限时序回归。
- **相邻消息链路。** 单条删除成功后只移除当前界面的气泡，没有广播给本人其他设备，也没有记住已删 ID，较早的历史响应可能将其合并回来。批量删除的已删 ID 过滤已覆盖该类历史响应，但输入框里正在编辑的引用未随目标删除清理，发送会被后端拒绝且原重试仍保留失效 ID。调整时复用批量删除的同步处理，取消失效引用并保留文字草稿。
- **其余验收项。** 将批量删除 PostgreSQL 专项加入 CI 矩阵，当前常规流程会跳过。核对安卓系统返回收键盘、聊天设置遮挡时的输入提示清理，以及 iOS VoiceOver 播报。图片选择器生成的 App 私有临时副本尚无显式释放，后续覆盖取消、发送成功以及失败重试的生命周期。
- **证据与边界。** 本轮重跑整仓和 `git diff --check` 通过，RN 144 套、1,775 项。新建回环 PostgreSQL 18.4，应用 73 份迁移，真实 WebSocket 输入状态 4 项及批量删除 HTTP 6 项通过、零跳过。重新读取了既有 iOS 模拟器 2 项和 Android 私聊冒烟结果及截图，两端客户端验收都接回环替身。远端 `eae185f` 的 10 个 job 通过，本地候选暂无远端结果。两台客户端同时连接同一隔离真实 API、实体设备和 TestFlight 仍待验。本轮更新交接，产品源码未修改。 [整仓日志](/tmp/miaoxun-review-repository.FllPjU) · [PostgreSQL 结果](/private/tmp/miaoxun-chat-review-pg.cJEipN/regressions.tap) · [远端 Repository Quality](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 聊天正在输入

- **入口与展示。** 打开讯页的普通好友私聊或群聊，在系统键盘编辑文本时发布输入状态。对方的聊天顶栏显示「对方正在输入…」，群聊显示一人的昵称或输入人数。恢复本地草稿不触发提示。清空、失焦、发送、切换输入方式、返回及退后台停止，断线清除接收提示，停止事件丢失时最后一次提示在 6 秒内过期。重连后由新的键盘编辑触发。
- **接口、权限与数据。** `/api/app/bootstrap`、`/api/app/sync` 声明 `chatTypingEnabled`，认证 `/api/realtime` 传递 `thread.typing`。服务端依据 PostgreSQL 当前账号状态、双向好友关系或有效群成员身份查询接收方会话副本，并校验两端登录会话。主动离线和隐身时停止发布，仍可接收他人提示。每台设备分别计时、每个账号显示一次。短期状态只在单 API 进程内存中，草稿留在本机，无数据写入、迁移或 Worker 调用。权限变化后不再发送新的提示，已有提示最晚随有效期消失。 [实时事件合同](../api/chat-typing.md)
- **验证。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过，RN 144 套、1,775 项。隔离 PostgreSQL 18.4 应用 73 份迁移并经真实 WebSocket 通过 4 项、零跳过。iPhone 17（iOS 26.5）从最终源码重建独立模拟器包，连接回环 HTTP 和 WebSocket 替身，XCUITest 2 项通过。检查了私聊及群聊顶栏、恢复原在线状态、停止和过期、换会话和断线清理、恢复草稿零事件，以及真实键盘操作只产生三字段的开始和停止事件。首轮 XCTest 需按标签前缀定位原生输入框，修正定位后通过。 [PostgreSQL 结果](/private/tmp/miaoxun-chat-typing-postgres.x1sF0T/test.log) · [iOS 模拟器结果](/private/tmp/miaoxun-chat-typing-qa.xFBCrh/typing-final.xcresult)
- **Android 模拟器。** Pixel 7（API 36）使用独立 Debug QA 77 通过 Metro 加载当前源码，连接回环 HTTP 和 WebSocket 替身。普通私聊忽略其他会话的事件，收到开始事件显示「对方正在输入…」，收到停止事件恢复「在线」。键盘编辑和停顿各发一次状态，只有三字段，消息写入为零。验收脚本调整了 Metro 地址并先收起软键盘再登录。 [Android 测试记录](/private/tmp/miaoxun-chat-typing-android.tVnYw2/smoke.log)
- **远端与剩余。** 本地 `main` 和 `origin/main` 均为 `eae185f`。已重读该基线的远端运行，质量门、生产镜像、迁移回放、Android Debug、浏览器 E2E 及隔离 PostgreSQL 的群聊、聊天搜索、3D 形象、自定义表情、AI 任务共 10 个 job 均成功。输入状态和新增 CI 矩阵项留在本地。iOS 和 Android 实体机、生产环境与 TestFlight 均未验证，按功能齐备后统一准备测试包。接下来补群聊送达回执，已读回执仍待确认披露和多设备规则。 [远端 Repository Quality](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-25 聊天多选删除

- **用户入口与结果。** 普通私聊和群聊经「长按消息 → 更多 → 多选 → 删除所选」确认操作，每次最多 20 条已加载消息。取消保留原选择并且不调用接口。结果逐条显示本次删除、此前已删除或未能删除，失败项可单独重试。删除动作适用于已退出群聊的本人历史，同页转发保持原有条件。
- **API 与数据。** 已认证 `POST /api/threads/:threadId/messages/batch-delete` 由后端限定在本人普通会话副本，按原顺序返回结果，越权和缺失的消息使用同一不可用状态。数据库沿用 `deleted_at`，并发和重复提交安全，其他成员的消息及附件仍可访问。实时事件仅发给当前账号，增量同步基于删除时间带上受影响会话和最新预览，并重叠回放最近 5 秒的删除标记以覆盖正常提交时序。客户端会话内保留已确认删除 ID，过滤迟到的历史响应。沿用现有索引，无迁移或 Worker 变更。 [接口合同](../api/chat-message-forward.md#多选删除)
- **验证边界。** 整仓检查和 `git diff --check` 通过，RN 144 套、1,771 项。隔离 PostgreSQL 18.4 的批量删除 HTTP 专项 6 项及群聊、搜索和附件回归 36 项通过。iPhone 17（iOS 26.5）隔离模拟器对回环替身执行两项 XCUITest，覆盖取消零请求、三种逐项结果、503 无写入、单项重试和保留相邻消息。首轮 XCTest 需改用按行边界定位静态文本，修正后两项通过。Android 模拟器 UI、真实跨设备推送和实体机实测待验，生产与 TestFlight 未操作。下一项为「正在输入」，后续补群聊送达和已读合同。 [PostgreSQL 结果](/private/tmp/miaoxun-chat-batch-delete-pg.RzZAB1/batch-delete.tap) · [模拟器结果](/private/tmp/miaoxun-chat-batch-delete-qa.H8zoM0/verified.xcresult)

#### 2026-11-24 聊天拍照与相册发图

- **入口与确认。** 普通私聊和仍有发送权限的群聊从「更多 → 拍摄发送」调用手机原生相机，iOS 的「使用照片」或 Android 的「完成」作为唯一发送确认。重拍、取消、权限拒绝、相机不可用和迟到的旧会话结果均不会上传。拍摄和相册各自发送照片，不带入原文字草稿、回复或其他待发附件。相册通过系统选择器选最多六张，进入单张大图或多图网格，可点开大图、返回网格和移除。预览阶段不上传，点击发送才开始。临时照片不自动保存到系统相册。 [微信照片与拍摄入口](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=1208117b2mai141125i7rrur&opcode=2&plat=android&t=help_center/w_topic_detail) · [Signal iOS 发送预览参考](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/SignalUI/AttachmentApproval/AttachmentApprovalViewController.swift#L929)
- **存储与展示。** 沿用已认证 `POST /api/threads/:threadId/attachments/upload`、`POST /api/threads/:threadId/messages` 和私有图片读取 API。上传每张限 8 MiB，选图采用兼容格式和最长边 2560px 的普通发送设置，服务端仍验证格式并归一化 JPEG。消息、副本和引用由现有 PostgreSQL 事务保存，无新迁移或供应商。发送中有明确状态，照片上传失败保留原图及请求键，批量选图只重试未上传成功的项。消息提交失败由原消息用相同附件和幂等键重试。单张气泡按原比例，多张采用紧凑网格；全屏查看、长按和保存入口沿用原权限。
- **验证证据。** iPhone 17（iOS 26.5）隔离 XCUITest 从实际系统相册选两张合成图片，取消零请求，发送取得两次附件上传和一条消息。复测横图竖图均在放大预览内完整居中，大图查看可用。模拟器无系统相机时有明确提示。Pixel 7（API 36）隔离调试包通过原生虚拟相机取消零请求、确认一次上传和一次发消息，并验证相册取消零请求、两图一次消息。单独 PostgreSQL 18.4 迁移并执行附件 HTTP 套件，8 项通过、零跳过。整仓 RN 144 套、1,765 项通过，`git diff --check` 和 `plutil -lint` 通过。iOS/Android 真实镜头、系统权限及真实相册在本版功能齐备后统一复验，生产未操作。 [iOS 测试](/private/tmp/miaoxun-chat-image-qa.vlIFET/candidate-focus-fixed.xcresult) · [Android 相机](/private/tmp/miaoxun-chat-camera-android.F37PDY/scenario3.log) · [PostgreSQL 测试](/private/tmp/miaoxun-photo-postgres.IYs7Ov/test.log)

#### 2026-11-24 后续开发与 TestFlight 验收顺序

- **已确认的验收顺序。** 待本次拟纳入的功能实现完毕，并完成本地、隔离服务、模拟器及候选版本质量门后，统一准备一版 TestFlight 做 iOS 实体设备验收。现有开发签名 QA 76 保留为历史测试制品。Android 使用同一提交生成独立测试包。测试包需要与已验证的 HTTPS API 配套，上传和服务环境的上线按各自范围安排。
- **建议先做聊天。** 优先补本人批量删除，复用多选，明确删除范围、确认、逐项结果与失败重试。然后补输入状态，认证实时事件限于当前成员，按超时或离开清理。群聊送达以真实客户端 ACK 确认，群聊已读先定隐私开关、多设备同步、入退群与历史边界；本人未读位置不作为向他人披露的依据。
- **建议独立排期。** 一对一通话先加入短期 TURN 凭据和前台异网中继验证，再做 iOS/Android 系统来电与锁屏接听。PDF/DOCX 文本提取和扫描件 OCR 分开；视频成片、外部通知和真实漫画生图各自确认业务范围、Worker 和供应商验证。真实付费服务仍需单独授权。

#### 2026-11-24 聊天返回底栏与 QA 76

- **原因与修复。** 讯页进入普通聊天、妙页进入管家聊天后，聊天原来和根页共用底部安全区。iPhone 17 隔离模拟器侧滑返回时，逐帧测得后方底栏比稳定位置高 102px（34pt），持续 16 帧后落回。现在根页底栏按原 89pt 布局一直留在原位，聊天底部安全区随聊天一起滑动。登录后从聊天顶栏返回、iOS 左边缘侧滑或 Android 系统返回仍走原退出逻辑，键盘避让、草稿保留和取消侧滑行为沿用。此项只涉及布局，无新增 API、权限、数据库或 Worker 操作。
- **iOS 模拟器。** 同一隔离夹具测试五条路径通过，包括普通聊天顶栏返回、打开键盘后连续两次返回、边缘侧滑和妙页键盘进入管家后返回。逐帧测得修复后底栏图标在侧滑露出后保持稳定位置，列表停稳后的底栏高度仍为 88.67pt（设计 89pt，屏幕像素取整）。回环 API 收到 0 次消息发送。 [修复前结果](/private/tmp/miaoxun-tabbar-qa.TxKBCO/baseline-v3.xcresult) · [修复后结果](/private/tmp/miaoxun-tabbar-qa.TxKBCO/candidate.xcresult)
- **Android 模拟器。** Pixel 7（API 36）隔离 Debug APK 通过 Metro 运行当前 JS。普通聊天在键盘收起及实际弹出时点顶栏返回，底栏停稳边界均为 `(0,2166)–(1080,2400)` px。连续系统返回两次，先收键盘并留在聊天，再返回同一位置的底栏。Android 动画逐帧与实体设备待验。 [顶栏返回记录](/private/tmp/miaoxun-tabbar-android.047caz/qa.log) · [系统返回记录](/private/tmp/miaoxun-tabbar-android.047caz/system-back.log)
- **本地和安装。** 导航、键盘几何、聊天操作 104 项定向测试通过，覆盖 34pt 安全区下聊天前后保留同一根底栏。整仓 RN 144 套、1,753 项通过，`git diff --check` 通过。独立 QA 76 使用原隔离 API，五份 Mach-O 严格验签，在 iPhone 14 Pro 安装启动后同一进程运行至少 5 秒，清单同时有正式版 69。手机实测返回时的手感待验证，生产未操作。 [QA 76 构建包](/private/tmp/miaoxun-qa76.1TZzoG/QA76.app)
- **后续验证。** 手机返回、妙页触感和听写、聊天录播、相册及双设备通话的实体回归，按上方更新后的 TestFlight 顺序执行。当前最新远端 `eae185f` 的 Repository Quality 10 个 job 成功，覆盖提交到该版本的代码。 [Repository Quality](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310)

#### 2026-11-24 妙页长按、共用卡片与 QA 75

- **长按和反馈。** 妙页悬浮入口保持图标尺寸，实际触控框由 55×55pt 扩至 75×75pt，触发时间由 480ms 缩至 400ms，触发前容许 24pt 位移。选项放宽命中，靠近边缘时保留 6pt 余量以避免抖动，松手读取实际触点。展开、滑入选项和松手选中沿用讯页的原生触觉接口。滑入会高亮，离开后重新进入可再次反馈。所有物理长按在松手后收起菜单，无障碍入口仍可单独打开并点选。
- **卡片和取消。** 妙页悬浮入口和任务卡「键盘」使用与语音共用的顶部卡片，保留输入、草稿、关联任务、空输入校验和「理解并安排」，系统键盘打开时限制卡片高度。滑出妙管家到空白处，头像轻缩淡变并显示「松手取消」「滑回妙管家继续」。同一次按住滑回会恢复转写，开启系统减动时直接切换。原地或空白处松手取消录音，滑到键盘或瀑布隐藏语音卡片并取消录音，迟到识别不会发送。松手选中妙管家继续使用原语音权限、已认证消息 API、工作区权限和版本检查、数据库及 AI Worker。键盘仍进入管家会话确认草稿，瀑布只切换布局。
- **本地和模拟器。** Jest 手势 66 项、键盘与上下文 77 项通过。整仓 144 套、1,752 项 RN 测试通过，`git diff --check` 和 `plutil -lint` 通过。隔离 iPhone 17（iOS 26.5）实测四条场景，包含从图标中心左侧 33pt 起手、滑出和滑回、空白及原地松手关闭、键盘草稿和避让、共用卡片对齐、瀑布单列双列和聊天长按回归。第一组有一条使用旧测试手势脚本的失败，换新 runner 后同一 App 专项通过。录屏实见松手取消与滑回恢复提示，系统识别不可用有明确错误，转写保留由本地替身测试验证。隔离 API 收到 0 次消息发送。 [模拟器主结果](/private/tmp/miaoxun-card-qa.48ZRyY/miao-card-final.xcresult) · [修正手势复测](/private/tmp/miaoxun-card-qa.48ZRyY/shoulder-final.xcresult)
- **实体与发布边界。** 独立 QA 75 已在 iPhone 14 Pro 安装并启动，五秒后同一进程仍在运行，设备清单同时有正式版 69 和独立 QA 75。制品五份 Mach-O 严格验签，使用原隔离 API，其 `/api/ready` 为 200。触感、实际听写和真机手势流畅度仍待手机复验。Android 实体及生产本轮未验，改动保留在本地。 [QA 75 构建包](/private/tmp/miaoxun-qa75.wMLIVR/QA75.app)

#### 2026-11-24 妙页恢复按住说话与 QA 74

- **入口和结果。** 妙页悬浮按钮按住时展开菜单并启动已有权限的系统语音识别。滑到「妙管家」松手结束录音，最终文字直接进入管家会话并发送一次，去掉「说完了」。语音卡片只在滑到「妙管家」或明确点选时显示，名称仍在头像下方。滑到「键盘」打开已有底部输入面板和草稿，滑到「瀑布」切换单列、双列，两条路径都取消录音并丢弃转写。原地松手也取消录音，保留菜单供点选，拖到菜单外松手则关闭菜单。点选「妙管家」和任务卡的管家入口仍在自然识别结束后提交，支持取消。
- **权限、失败与后端。** 识别提前返回时，必须松手选中管家才使用结果。未开启语音权限、识别失败和空结果只在选中管家时提示，点错方向、离页、切换账号及取消后的迟到结果不会进入会话。iOS 语音权限说明与手势同步。管家发送沿用已认证的 `POST /api/threads/:threadId/messages`、会话和素材权限、幂等键、数据库及 AI Worker，关联任务仍在发送前核对轮次和版本。键盘草稿和瀑布切换不提交消息。
- **本地与模拟器。** 管家手势 Jest 51 项通过，整仓检查退出 0，RN 144 套、1,737 项，`git diff --check` 和 `plutil -lint` 通过。隔离 iPhone 17（iOS 26.5）XCUITest 3 项通过。滑选和点选键盘、草稿恢复、瀑布实际单列双列切换均未出现语音卡片。滑选管家显示模拟器语音不可用提示，可取消，未出现「说完了」。接入的回环 API 替身收到 0 次消息发送。模拟器包使用最终措辞更新前的系统权限说明。 [模拟器结果](/private/tmp/miaoxun-miao-gesture.2SIrg4/miao-gestures.xcresult)
- **实体与发布边界。** 独立 QA 74 已装到 iPhone 14 Pro，安装列表同时确认正式版 69 和 QA 74，QA 74 启动 5 秒后同一进程仍运行。五个 Mach-O 严格验签，包内 Hermes 和新版权限说明已核对，隔离 API `/api/ready` 返回 200。QA 74 实际听写、松手发送和取消待手机操作。Android 实体及生产本轮未验，变更保留在本地工作树。 [QA 74 构建包](/private/tmp/miaoxun-qa74.Cli0bH/QA74.app)

#### 2026-11-24 妙页管家语音直发与 QA 73 布局

- **QA 72 真机直发。** iPhone 14 Pro 用户已登录隔离账号，在妙页长按选「妙管家」后完成一轮系统听写。隔离库查询确认该账号有一条来自 `miao.feed` 的新需求、一条本地模型替身回复和一次成功运行。发送沿用登录后的 `POST /api/threads/:threadId/messages`、会话权限、幂等键及原 AI Worker。没有取得真机取消回执，取消和迟到结果处理已有本地替身测试，待设备复验。
- **QA 73 布局。** 仅将语音面板的「妙讯管家」名称放到头像正下方。右侧继续显示状态、转写和操作按钮。沿用现有系统语音权限及失败、取消处理，布局改动没有新增 API、数据库或 Worker 需求。独立包 `com.wangruoshi.miaoxun.qa` 1.0（73）使用原隔离 API，构建禁用 Debug dylib，5 份 Mach-O 严格验签通过，内置 Hermes 包已核对布局改动。iPhone 14 Pro 安装和启动成功，5 秒后同一进程仍在运行。手机实屏上的布局及 QA 73 重新录音待复验。 [QA 73 构建包](/private/tmp/miaoxun-qa73.X5x9eT/QA73.app)
- **检查结果。** 管家语音定向 Jest 46 项通过，`MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过，RN 144 套、1,732 项。隔离 API `/api/ready` 返回 200。本次布局的视觉核对留待 iPhone，没有新做模拟器、Android 真机或生产验收。源码改动留在本地，`main` 和 `origin/main` 均为 `eae185f`。

#### 2026-11-24 iPhone QA 70 启动闪退复盘

- iPhone 14 Pro（iOS 17.6.1）的构建 70 崩溃记录显示 `DYLD / Library missing`。主程序加载 `MiaoxunRN.debug.dylib` 时发现代码签名无 CDHash，应用在 JS 和网络之前退出。原手动签名覆盖外层 App 和框架，遗漏包根目录的两份 dylib。设备已安装、启动命令返回 PID 的早期记录不能视为实际进入界面。
- 保留原包，试作 QA 71，补签两份 dylib 并逐个验证包中 7 份 Mach-O。设备安装后的前台启动被系统以 CoreDevice 10002 / Security 拒绝。随后用原工作树、相同隔离 API 和开发团队构建 QA 72，Xcode 签名且 `ENABLE_DEBUG_DYLIB=NO`，逐个验 5 份 Mach-O，通过严格验签；内置 Hermes 字节码与 QA 70 散列一致。QA 72 安装成功，设备清单仍列正式版 69。
- Mac 对 QA 72 的前台启动仍收到同一 iOS Security 拒绝，设备没有新增 App 崩溃记录。原因范围为签名、能力或设备端开发者验证，尚无实屏证据区分。已请用户在解锁状态从图标打开一次并回报系统原文或登录页。隔离 API 就绪 200，实体登录、录音及直发保持待验。`MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh`（RN 144 套、1,732 项）与 `git diff --check` 通过。仓库源码、生产服务和 TestFlight 无改动。 [QA 72 构建包](/private/tmp/miaoxun-qa70-crash.g8tplg/QA72.app)

- **手机侧回报。** 打开独立 QA 72 后，用户确认 iOS 反复弹出「无法验证 App」。Mac 查询无正在运行的 QA 进程或安装、启动、测试任务。QA 72 的开发描述文件在有效期内，覆盖该设备，应用标识与权限匹配，Mac 严格验签通过。暂停重复安装和启动，待用户回到主屏幕后，从「设置 → 通用 → VPN 与设备管理」核对该开发者的验证状态。若显示「验证 App」，先用可访问 Apple 验证服务的网络完成一次验证。原因仍待设备侧回执。

- **QA 72 登录复验。** 用户已实见登录页。按用户要求在隔离库将同一测试用户的登录名简化为 `admin`，新密码用后端哈希写入，旧会话作废。原隔离引导管理员让出该登录名，保留原权限。实际 API 登录、bootstrap 和原任务读取均返回 200，测试用户维持普通用户权限及原会话和任务。凭据只保存在本机受限账号文件。手机上的登录和语音操作待用户复验。

#### 2026-11-24 Linux CI 定时器修复与 iPhone QA 70

- **CI 根因。** 重新取得 [45315554878](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45315554878) 和 [45309601090](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45309601090) 的完整日志。依赖均装好，三个 RN Jest 套件已在 20 分钟取消之前报告测试或钩子超时。Linux Node 22.23.2 可复现，精确匹配远端的 Linux Node 22.23.5 下旧配置亦卡住。定时器替身拦截 `setImmediate` / `clearImmediate`，使 React 异步 `act` 无法按预期完成调度。Jest 保留这两个原生调度函数，继续替换 timeout 和 interval，CI 工作流、测试断言和时限不变。
- **推送范围。** 单独将 Jest 配置提交 `2e00b63` 推到 `main`。模拟器已验证的妙页键盘、管家语音、聊天横栏、Worker 回归与文档改动继续留在本地。精确 Linux Node 22.23.5 下，提交候选 144 套 / 1,722 项通过，带本地交互改动的工作树 144 套 / 1,732 项通过。`MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 与 `git diff --check` 通过。[远端运行 45347023745](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45347023745) 的质量门、生产镜像、Android Debug 和浏览器 E2E 均通过。质量门用时 3 分 46 秒。
- **下游 CI 修复。** PostgreSQL 格式检查改用 runner 自带的 `grep`，保留通过数和零跳过的断言；迁移回放保留原历史数据，发布与 HTTP 集成共用另一个空库；HTTP 测试启动实际两类 Worker，并检查各自 readiness 和退出清理；AI 任务测试进入数据库容器的网络命名空间，严格回环断言不变。只将这两份 CI 与测试文件作为 `eae185f` 推送。Linux Node 22、pgvector PostgreSQL 16.15 的五组矩阵本地通过 62 项、零跳过，迁移回放、发布和 HTTP 集成在同主版本数据库通过。整仓与差异检查通过。[修复后远端运行 45349429310](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310) 最终 10 个 job 全部成功：整仓质量门、生产镜像、迁移回放及发布/API 集成、五组隔离 PostgreSQL、Android Debug、浏览器 E2E。
- **真机 QA 制品。** 本地从当前交互源码构建独立 `com.wangruoshi.miaoxun.qa` 1.0（70），核对 Hermes、Apple Development 严格签名、设备描述文件和显式 LAN API。iPhone 14 Pro（iOS 17.6.1）已安装并启动 QA 70，设备清单确认正式 69 仍在。独立 QA 69 签名制品保留，可按相同 QA Bundle 回装。未上传 TestFlight 或部署生产。[QA70.app](/private/tmp/miaoxun-direct-device-qa.iItWXg/QA70.app)
- **隔离后端与真机实测边界。** 新建只监听回环的 PostgreSQL 18 隔离库，应用 73 份迁移至 074；独立 API、AI Worker、媒体检索 Worker 和本地文本模型替身已启动，LAN `/api/ready` 为 200。两个普通好友测试账号、合成聊天和带版本的测试任务经实际接口可读。另用专用探针账号通过实际认证消息路由提交，收到替身回复，同一幂等键重放仍只有一条用户记录和一次模型替身请求。真机账号与探针隔离，开始验收前妙页管家消息为 0。已请用户在手机侧核对权限、听写、取消和一次发送；末次检查真机测试账号仍为 0 条管家请求，真实语音验收待用户操作，隔离服务保留运行。听筒、蓝牙、系统打断、VoiceOver、扫码、相册、录播和二楼手势等实体功能仍待人工操作。Android 真机仍不可用。付费服务和生产账号均未参与。
- **任务卡接口补验。** 使用独立探针账号，经隔离 API 和 PostgreSQL 验证本人读取 200、未登录 401、跨账号读取和提交 404、旧轮次或版本 409；合法任务讨论提交 201，原请求重放 200 返回相同消息。数据库只保存一条输入和一条本地替身回复，任务、轮次和节点未修改。首次夹具的结果节点键错误导致 500，修正隔离夹具后复验通过。真机测试账号仍为零条管家请求，实体听写与取消待验。 [探针证据](/private/tmp/miaoxun-physical-qa70.CVWFts/task-context-probe.log)

#### 2026-11-24 妙页键盘、管家直发与聊天长按

- 正式工作树 `/Users/gary/.codex/worktrees/admin-lifecycle-release/marvelsChat` 的 `main` 与 `origin/main` 均为 `0518ad8`。以下为该基线上的本地改动，未提交、推送、部署、上传 TestFlight 或调用付费供应商。
- **妙页键盘。** 悬浮按钮长按后可点选或滑选「键盘」「妙管家」「瀑布」。任务和协作卡片长按可选「键盘」，并带入当前对象。底部面板采用用户参考图的标题、多行输入和「理解并安排」，随键盘调整；关闭保留编辑，空输入禁用提交。点击后进入已登录用户的管家会话查看文字草稿，发送仍走原会话 API 与素材权限，面板本身不建任务、不写数据库。关联任务变化时显示更新提示并保留文字。「瀑布」继续切换任务布局。
- **妙讯管家语音。** 只有选中「妙管家」才启动现有系统语音识别，显示管家标识、「正在听…」「说完了」和取消。自然识别结束或点「说完了」后，正文本次识别结果随当次对象上下文进入管家会话并发送一次。页级入口发起新需求，旧键盘草稿单独保留。使用现有认证 `POST /api/threads/:threadId/messages`、素材授权和消息幂等键；协作任务发送前经 `GET /api/agent-workspaces/:id` 核对轮次及版本，服务端再次限制为有权的任务讨论，任务修改仍需详情页确认。数据库及 Worker 调度由原消息服务负责。权限、识别、空白、任务变更和旧消息在途等问题在语音界面显示；取消或切换账号后忽略迟到结果；已发往服务端的失败留在原消息供核对或重试。本轮更新 iOS 权限用途说明。
- **聊天消息长按。** 文本及气泡里的图片、语音、文件等先进入妙讯工具的方向菜单，选「更多」打开锚定在消息旁的单行横向操作栏。动作按当前消息和所选附件显示，项目多时可横向滑动。回复先填引用，转发仍需选目标并确认，删除保留确认，撤回仍受权限和时限约束。沿用现有消息、附件、转发、翻译和转写 API 及其数据库和 Worker 范围；关闭操作栏、取消确认均不提交对应动作，失败仍显示实际状态。操作栏参考 [Signal iOS](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/src/ViewControllers/MessageActionsToolbar.swift#L227)。
- **验证。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 退出 0，RN 144 套、1,732 项，Backend 1,183 项通过、440 项环境门控跳过，Agents 59、Admin 27、Avatar Web 44、检索 Web 13；`git diff --check` 和 iOS `plutil -lint` 通过。隔离 iOS 26.5 iPhone 17 使用独立包、回环 API 替身、专用测试账号，XCUITest 2 项通过，覆盖菜单停留及瀑布入口可见、系统键盘避让和草稿恢复、聊天两级菜单和回复、管家语音的原生模拟器不可用提示及取消。API 记录 0 次消息发送；语音成功直发、任务关联和晚回执边界通过 RN 替身测试，系统录音及真实识别留待真机。Android 使用显式回环测试地址完成 Debug 编译，未运行本轮 Android 界面。[模拟器测试结果](/private/tmp/miaoxun-menu-qa.SGnN36/final-smoke.xcresult)
- **实体设备。** 当前实读 iPhone 14 Pro 已配对，iOS 17.6.1 已启用开发者模式，已安装正式与独立 QA 1.0（69）。原隔离 QA API 端口 44909 无监听，本轮当前源码的实体 QA 包、可用隔离地址和测试账号组合未验。Android 已找到隔离 SDK 和 Homebrew JDK 17，ADB 与 USB 枚举均无 Android 真机。两端实体听音、听筒、扬声器、蓝牙、有线音频、系统打断、VoiceOver、锁屏和后台切换、相机、扫码、系统相册保存、语音录播以及二楼短长手势、滚动边缘与系统返回均无本轮真机通过记录。
- **通话与 Worker。** 新建回环 PostgreSQL 18 隔离库，应用 73 份迁移至 074，通话数据库及 HTTP 专项 9 项通过、零跳过，覆盖单进程租约、账号和好友边界、重启清理及明确失败；信令过期由本地单测覆盖。另补媒体检索 Worker 心跳过期或缺失时 `/api/ready` 返回 503 的回归，通话、Worker 和探针本地专项共 19 项通过。以夹具核对媒体 Worker 30 秒心跳边界和 AI Worker 缺少有效心跳的 503，未停运行中的实际服务。认证跨网 TURN、后台来电与锁屏接听仍缺少实现。
- **剩余产品能力与远端。** 群聊送达、已读、输入状态和批量删除、视频成片、PDF/DOCX/OCR、外部通知与真实漫画生图的现行范围见下方接手复核。最新 [Repository Quality #45315554878](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45315554878) 全部依赖安装成功，质量门到 20 分钟上限被取消。生产镜像、迁移回放、隔离 PostgreSQL、Android 编译、浏览器 E2E 五项依赖 job 均跳过。此前 #45307924678 才是移动端依赖安装失败。该次远端运行只覆盖 `0518ad8`。后续通过完整日志定位到 RN Jest 测试先超时，修复见上方。

#### 2026-11-24 接手复核与当前缺口

- 主分支 `ff90b34` 推送后的 GitHub Actions `Repository Quality` 运行 `45307924678` 曾在干净 `MiaoxunRN/npm ci` 阶段失败，原因为 `react-native-webrtc+155.0.1.patch` 的上下文空行和第二个 hunk 行数头不符合 `patch-package` 严格解析；后续任务因质量门依赖全部跳过。已修正 patch，干净 `npm ci` 本地验证两个原生 patch 均成功应用，待重新推送后复验远端运行。
- 正式工作树为 `/Users/gary/.codex/worktrees/admin-lifecycle-release/marvelsChat`，当前分支 `main`，远端与本地均指向 `ff90b34`。此前工作区原有 251 项已跟踪修改和 132 项未跟踪条目已纳入合并提交，本轮只补充本节交接记录。
- `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 退出 0：RN 144 套、1,722 项，Backend 1,178 项通过、440 项按环境跳过，Agents 59、Admin 27、Avatar Web 44、检索 Web 13；`git diff --check` 通过。跳过项没有计作 PostgreSQL 通过。
- 新建一次性本机 PostgreSQL 18.4 隔离库，先应用 071，再运行两次 `npm run db:migrate`，第一次应用 072–074 共 3 份，第二次 0 新增、73 不变。回归运行送达回执、附件、相册并发和前台通话 PostgreSQL 专项共 32 项，零失败、零跳过。
- 后台事务边界已修复。账号创建、修改管理员权限、修改资料和撤销 Agent 授权的业务写入与审计写入现在共用同一事务；账号创建一次性写入请求状态。审计故障回滚、并发幂等、会话撤销和凭据回执在隔离 PostgreSQL 18.4 通过。
- 后台权限与资料审计失败回滚定向测试共 22 项通过，Backend 源码检查 470 个文件通过。管理账号隔离 PostgreSQL 专项 1 项通过。
- 一对一通话仍是前台、单 API 进程信令的候选。被叫接听请求丢回执时，控制器现在先读取权威通话状态，服务端已接通则发送 `hangup` 清理，不再按旧响铃状态发送 `decline`。RN 定向控制器测试 9 项通过。跨网 TURN、系统后台来电、锁屏接听和实体设备听音、路由、打断、读屏仍待验。
- Agent 注册和 published 目录只证明可发现性。视频 Agent 仍产出脚本/镜头表，PDF/DOCX/OCR、外部通知和真实漫画生图供应商未接入或未完成验收。两个 Worker 有独立健康探针，`/api/ready` 现在检查数据库与必需 Worker readiness，不能单独证明供应商或媒体能力可用。

#### 2026-11-24 继续接手复核

- 当前正式工作树为 `/Users/gary/.codex/worktrees/admin-lifecycle-release/marvelsChat`，分支 `main`，`HEAD` 与 `origin/main` 均为 `0518ad886483b4410bd60478c39414aecc7ac529`。本轮没有业务代码改动，没有生产部署、TestFlight 上传或真实付费供应商调用。
- **设备验收仍阻塞。** 用户入口是登录后的私聊通话、聊天附件/扫码、语音录制播放和二楼手势。iPhone 14 Pro（iOS 17.6.1，正式 1.0（69））已配对且可读，当前没有隔离 QA 包、隔离 API 和隔离账号运行条件。Android 真机不可用，`adb`、本机 Android SDK 和 Java Runtime 均不存在。因缺少授权测试条件，本轮没有宣称听筒、扬声器、蓝牙、有线音频、系统打断、VoiceOver、锁屏/后台、相机权限、扫码、系统相册保存、语音录制播放或短/长手势通过。模拟器与历史测试只能作为代码和交互证据，不能替代实体设备结果。
- **通话运行边界已核对。** RN 入口为 `MiaoxunRN/src/features/voiceCalls/voiceCallController.ts`、`useVoiceCalls.ts`，API 为认证的 `POST/GET /api/voice-calls`、`/incoming`、`/:id`、`/:id/action`、`/:id/signals`。权限要求双方为 active direct friend，数据库迁移 074 保存通话和参与者槽位，信令仅在单 API 进程内存保留 90 秒。进程使用 PostgreSQL advisory lease，第二个启用进程返回 `VOICE_CALL_PROCESS_CONFLICT`，重启和优雅关闭分别结束旧状态并显示 `server_restart` / `server_shutdown`，lease 丢失返回 `VOICE_CALL_LEASE_LOST`。本地单测 `backend/test/voice-calls.test.js` 8/8 通过，隔离 PostgreSQL 18.4 的 `backend/test/voice-calls-postgres.test.js` 9/9 通过，覆盖重启清理、会话/好友撤销、信令隔离和显式失败。跨网络目前没有认证 TURN 短期凭据签发，`[]` 只支持同网 host candidate；后台来电、锁屏接听、CallKit/PushKit、Android Telecom/ConnectionService、前台服务、FCM、重连和重新协商仍未实现。Worker 停止时 `/api/ready` 当前会返回 503 依赖状态，不能把 readiness 当成媒体或供应商可用证明。
- **未完成聊天能力保持真实空缺。** 私聊送达接口和 App ACK 只适用于普通一对一会话。群聊目前只有事务性成员副本、本人未读位置和单条删除，群聊送达/对方已读回执没有 API、数据库字段或 UI；本人 `readThrough` 不等于对方已读。输入状态没有 API、WS 事件、数据库字段或 RN hook。批量转发已存在，但批量删除没有 API、请求 schema 或 UI。相关入口仍是聊天设置、消息菜单和 `/api/threads/:threadId/read`、`/message-receipts/*`，服务端对不支持范围显式拒绝，不返回伪造状态。
- **视频、文件和通知边界已核对。** `agents/video-production.agent.js` 及 `backend/src/routes/station-video-routes.js` 只提供文字脚本/镜头表和历史草稿读取，权限输出是 `video.script` 的 `text_result`，没有渲染、剪辑、上传或发布成片 API。文件入口 `/api/station/file-assets/upload` 只接受 TXT、Markdown、JSON、CSV、TSV，PDF/DOC/DOCX 返回 `415 FILE_FORMAT_UNSUPPORTED`，预处理状态为 `unsupported`，没有 PDF、DOCX 或 OCR Worker。`/api/notifications` 只有站内关注和好友通知，没有 SMTP、短信、APNs、FCM、Webhook 或外部通知 Worker。失败与取消均显示明确错误或状态，没有用摘要、站内通知或文字脚本冒充文件、外部发送或视频成片。
- **漫画真实生图保持未验收。** 入口为聊天确认后的漫画任务和后台/客户端任务详情，API 为漫画任务创建、列表、详情、事件和取消，权限需要当前产品授权、选定素材、AI Worker、图像供应商和 OSS。逐格 Worker 已有部分成功、已知失败、未知结果和取消状态，未知结果不会自动重试。真实供应商需要显式 `MEDIA_GENERATION_*` 配置，本轮没有授权调用或费用验证，故不能宣称真实成图完成。
- **本轮本地证据。** `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 退出 0，RN 144 套/1,722 项、Backend 1,182 通过/440 项环境门控跳过、Agents 59、Admin 27、Avatar Web 44、检索 Web 13；`git diff --check` 退出 0。环境门控跳过项没有计作 PostgreSQL 通过。最新 GitHub Actions `Repository Quality` 运行 `45315554878` 的依赖安装全部成功，但 `Run repository checks` 在 20 分钟 job 上限被取消，annotation 为 `The job has exceeded the maximum execution time of 20m0s`；生产镜像、迁移回放、隔离 PostgreSQL、Android 和 Web job 因质量门超时而跳过，不能计作通过。此前 `45307924678` 的失败仅发生在 `MiaoxunRN npm ci`，当前远端已能完成各目录依赖安装。该轮按当时可见的运行摘要归因为时间上限。后续通过完整日志定位到 RN Jest 测试先超时，修复见上方。

#### 2026-11-24 后续本地修复

- 账号创建审计失败已补真实隔离 PostgreSQL 回归。完整 001–074 迁移和有效 Butler 发布身份夹具下，审计异常会回滚 `users`、`user_profiles`、`user_agents`、`chat_threads` 和 `chat_messages`，管理员事务专项共 2 项通过。
- `/api/ready` 现在读取 AI Worker 新鲜心跳和媒体检索 Worker 的 readiness/liveness。数据库正常但任一必需 Worker 停止时返回 503 并给出依赖状态。媒体检索明确关闭时，健康的 Worker 不阻断基础 API readiness。readiness 定向测试 7 项通过。
- 本轮完整 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 通过，RN 144 套、1,722 项；`git diff --check` 通过。上述代码改动尚未提交，仍需在提交后重新验证远端 CI。

#### 2026-11-23 通话单次退出与音频输出

- 主动取消、拒绝或挂断直接关闭本机通话和控制页，返回原页面并保留草稿。后端确认异步处理。服务端无法确认时在原页提示。
- 接通后底部提供直接切换的扬声器按钮和静音按钮。系统提供一个通话耳机时可直接切换，多个耳机才显示选项。右上角独立缩小图标收起原通话。系统回读和路由事件决定选中状态。Android 12 及以上点击蓝牙后请求「附近设备」权限，旧 Android 的设备选择受系统接口限制。
- 通话交互参考 Signal 无外接设备时直接切扬声器，以及 Telegram 只有两个输出时直切、输出更多时才展开选项。 [Signal 通话控制](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/Calls/UserInterface/CallControls.swift#L690-L696) · [Telegram 音频输出交互](https://github.com/TelegramMessenger/Telegram-iOS/blob/24638bc69bd083981b178dd1e7f921eebbf7fc46/submodules/TelegramCallsUI/Sources/CallController.swift#L246-L283)
- iPhone 17 最终隔离安装包构建通过，有实际 WebRTC 通话的 XCUITest 验证扬声器状态、右上角缩小、浮钮拖动和跨页恢复、挂断一次即回到搜索页。独立取消呼叫测试也通过。模拟器系统只有扬声器输出，听筒、蓝牙、有线及实体出声待验。此前同一环境有一次 ICE 建连失败，本次最终链路通过。
- Android 隔离 SDK 已恢复，最终 QA 包构建并安装到 Android 16 模拟器。WebRTC 通话持续 90 秒，双向 RTP 计数增长。另验单次取消、右上角缩小、拖动及恢复浮钮、单次挂断返回聊天。模拟器仅报告扬声器输出，实际听筒、外接设备切换和出声留待实体机。
- 整仓检查通过，移动端 144 套、1721 项。跨网阶段需按通话签发短期 TURN 凭据，并在不同网络用 relay 候选复验，后台来电仍待接入。

#### 2026-11-23 通话收起与可拖动浮钮

- 接通后可收起全屏通话控制。浮钮是 56 点圆角方形，默认停在应用右侧约三分之一高度。拖动在安全区域内，松手保留位置。点按恢复同一次通话。静音和重连有对应图标。收起时对方挂断会移除浮钮并提示。
- 通话收起时可继续编辑和发送文字、切换会话、浏览小站。拍摄、扫码、录音、语音识别和音视频播放展示冲突提示。iOS 应用内选图与选文件仍可用，Android 需要离开妙讯的系统选择器会提示。系统后台仍会结束前台通话。
- iPhone 17 隔离安装包构建通过。模拟器与独立 Chromium 的实际 WebRTC 通话验证了默认位置和尺寸、拖动、发文字、录音与拍摄的冲突提示、切换到会话列表后保留位置、从搜索页恢复原通话及计时、再次收起保留搜索输入、静音和挂断。首次模拟器测试有一次本地 ICE 建连失败，随后聊天专项和最终搜索链路各通过一次。
- 整仓检查通过，移动端 143 套、1717 项。通话 PostgreSQL、HTTP 和信令专项 17 项通过。资料页与动态草稿通过 RN 回归测试，设备级原生验证覆盖聊天、会话列表和搜索。部分功能内的独立弹层可能盖住浮钮，关闭该弹层后可继续使用。
- 本轮改动保留在本地候选。Android 新候选构建受隔离 SDK 和 NDK 文件缺失影响。实体手机需要复验双向听音、音频路由和系统打断。系统级后台来电、锁屏接听和跨网络 TURN 待后续接入与验证。

#### 2026-11-23 一对一前台语音通话与聊天交互复核

- 普通好友私聊顶栏加入语音通话入口。前台来电可接听或拒接，发起者可取消。媒体连接建立后开始计时，通话中可静音、恢复麦克风或挂断。退出前台释放本地音频。聊天录音或语音识别在通话界面打开时停止。
- 复核语音初态、转写译文、视频卡片和多选结果。iPhone 17 最大辅助字号暴露了时长和倍速截断，调整语音布局后点播、暂停与截图复验通过。Pixel 7 在字号 1.6 下实点来电拒接，大字布局和可点击区域仍可用。实体设备读屏和首次起声延迟待验。
- iPhone 17 与 Pixel 7 的隔离妙讯包从普通私聊发起和接听真实 WebRTC 通话，确认接通、静音、恢复、主动挂断及另一端同步结束。Android 与独立 Chromium 互测时，模拟器输出测得浏览器的 440 Hz，浏览器收到注入 Android 虚拟麦克风的非静音信号。iOS 与 Chromium 验证双向 RTP。两个妙讯客户端之间已接通，iOS 侧未注入可辨识的测试音，实际听筒、扬声器和双端人声仍待实体机复验。
- WebRTC 155.0.1 已锁定在 npm、Pods 和 Android 解析。iOS 依赖归档 SHA-256 与官方值一致，最新隔离模拟器包构建通过。Android 通话隔离包构建成功，追加语音大字号布局后重建时本机临时 NDK 已缺少元数据和部分文件，因此最后这个布局的 Android 新包还未复验。
- PostgreSQL 由 073 升至 074，账本 73 条，重复迁移执行 0 份。通话 PostgreSQL、HTTP 和信令专项 17 项通过。整仓检查通过，移动端 140 套 1693 项。公网 health 和 ready 只读 200。
- 本阶段为同网前台候选，后端默认关闭。生产启用、试用包分发、系统后台来电和跨网中继待完成。用户手机复验应使用独立测试包和两个普通好友账号。 [运行配置与合同](../../backend/VOICE_CALLS.md)

#### 2026-11-23 语音转写翻译、播放反馈与普通聊天续修

- 语音点播前的等高竖条从 7 提高至 14 点。按下立即反馈，下载时保留圆形播放图标和气泡高度，可点按取消。原生播放就绪后更新为暂停按钮，实际波形晚到时保持进度。
- 聊天语音长按「转文字」，转写完成后可在同一消息下「翻译转写」。两项能力由服务端分别声明。翻译复用服务端短期转写结果，校验账号、会话和附件权限。未调用真实供应商。生产开关以最近一次生产配置记录为准，本轮仅只读复核公网 health 和 ready 均返回 200。
- 普通私聊增加接收客户端 ACK 驱动的「已发送 / 已送达」。最近已加载消息按有界批次确认，发送状态查询独立于收件 ACK。长按「多选」可对同一目标逐条转发最多 20 条并单独重试未确认条目。普通聊天「更多 → 视频」打开系统文件选择器，初版支持 60 秒、8 MiB 以内的 H.264 MP4，确认发送后由收件人在 App 内鉴权预览。 [送达合同](../api/chat-message-receipts.md) · [多选和视频合同](../api/chat-message-forward.md) · [转写与翻译合同](../api/chat-message-ai.md)
- 隔离 PostgreSQL 18 从 071 到 073 新增两份迁移，账本为 72 条，复跑新增 0。旧消息与文件见证保持，历史回执为 NULL。33 项 HTTP/PostgreSQL 定向检查通过，覆盖回执与账号删除、伪造/越权拒绝、视频上传读取、转发重放及撤回。整仓检查通过，移动端 138 套、1678 项。
- iPhone 17 和 Pixel 7 独立安装包均构建成功。在隔离 API 上，iOS 点播和暂停、转写后翻译、打开/关闭私有视频、一次转发语音和视频两条均通过，后端两次转发各 201。接收端打开私聊后，发送方查询获得实际「已送达」。Android 播放和暂停语音、播放视频、从系统文件选择器选择 MP4 并明确发送通过，上传与消息响应各 201。两端真机、首次点播实际起声延迟、iOS 系统选取视频及真实供应商效果待验。
- 本轮候选保留在本地。批量删除、群聊回执、已读与输入状态仍待实现。一对一语音通话按既有方案，下一步先验两台设备的前台呼叫、双向音频和挂断。 [开源参考与通话方案](../reviews/2026-11-23-chat-voice-and-calls.md#一对一语音通话分阶段方案)

#### 2026-11-23 语音录制试听、锁定与倍速

- 普通聊天录音松手进入本机待发状态。上滑丢弃，左滑锁定继续录，结束后可试听、丢弃或明确发送。语音波形支持跳转及读屏五秒步进。倍速为 1×、1.5×、2×，每次新播放恢复 1×，暂停时拖动或切换倍速保持暂停。
- iPhone 17 与 Pixel 7 隔离模拟器进入完整 App 和回环 API，验了播放进度、倍速、录音取消、锁定、试听和显式发送。试听未上传，两端各一次明确发送取得附件 201 和消息 201。整仓通过，移动端 132 套 1,631 项。公网 health、ready 只读返回 200。
- 此轮改动仍在本地候选。两端实体设备的实际听音、系统打断、锁屏和读屏继续待验。聊天下一步进入回执、多选、视频的需求选择。一对一语音通话仍待实施，按已有方案另行安排。[完整证据与通话方案](../reviews/2026-11-23-chat-voice-and-calls.md#第二阶段录音与播放控制)。

#### 2026-11-23 语音消息体验及开源参考

- 正式树已加入圆形播放与暂停、实际播放进度和 32 段音频波形。点播前显示等高刻度，暂停从原位置继续，失败可重试。退出页面、切换语音或切换账号释放原生播放。录制按住、上滑取消与原有发送回执继续适用。修复登录输入密码时键盘遮住提交按钮，并接通回车提交。开源源码、当前聊天能力和一对一通话方案见[聊天体验续修](../reviews/2026-11-23-chat-voice-and-calls.md)。
- iPhone 17 和 Pixel 7 隔离模拟器实点音频播放、暂停、续播、切换及错误状态。iOS 完整 App 另连隔离 Express/PostgreSQL 18，70 份迁移至 071，合成语音上传和发送各 201，收件人读回原字节 200，匿名拒绝 401。收件 App 聊天页面播放、暂停与继续通过。整仓检查通过，移动端 132 套 1,628 项。实际读屏、扬声器、蓝牙与系统打断留给真机，A09 待验。
- [上轮审查](../reviews/2026-11-23-takeover-audit.md)的缩略图失败重试与 3D Web 终态刷新修复已应用。3D Chromium 三种宽度共六条合成场景通过。后台创建账号、改权限与改资料的事务审计问题继续待修。公网 health、ready、后台首页、公开目录本轮只读复核为 200，精确部署和装机沿此前记录。
- 下一步优先做录音试听与锁定、波形拖动和倍速，再按需求补聊天回执、多选与视频。当前无实时语音通话，先按方案用隔离设备验证一对一信令和媒体，后续分别验系统来电和中继网络。此轮客户端改动尚待分发。

#### 2026-11-23 QA 残留清理

- 本机移除 16 个可重建的 iOS 和 Android 缓存目录，删除前测量合计 7.44 GiB。清理前把两份已签名的独立 QA 69、真机测试 runner 和五份测试结果另存至 `~/Library/Application Support/MiaoxunQA/A09-2026-11-23-cleanup`，签名复验通过。正式 Build 69 归档及符号、Android SDK/AVD、APK 均保留。关闭独立 QA 模拟器，主 iPhone 17 模拟器仍启动，本地开发 API 4391 返回 200。
- 停止闲置的 `miaoxun-a01-postgres` 前查到唯一非默认库为 `admin_account_migration_test`，无其他客户端。原计划保留数据卷，Docker 在停止时一并销毁容器和匿名卷，事件已核实。该隔离测试库可通过 A01 的 PostgreSQL 夹具重建。经用户授权，另移除两项已停止的本机容器 `miaoxun-album-qa-pg` 和 `miaoxun-postgres`，逐个核实容器已不存在、两个数据卷仍在。本地开发 API 与公网 ready 均返回 200。
- 生产先校验 071 上线后定时备份、三份正式 061 停写备份和保留库，再按库名移除五个已禁连接且无会话的恢复验证库，并删除两份与正式备份完全相同的临时副本，合计 78.98 MiB。旧 061 运行包、原库及正式备份保留。复查生产仍是 071、70 条账本，API、双 Worker 和备份定时器 active，公网 ready 和后台首页均 200。服务器清单位于 `/opt/projects/marvels-chat/backups/paired-20261123-b443f02/cleanup-20261123.tsv`。A09 真机状态仍待验。

#### 2026-11-23 生产 071 与 Build 69 配套开流

- 用户同意立即安排维护。北京时间 12:10，生产 API、后台和两个 Worker 已同时切换到 `paired-20261123-b443f02`。已复算 326 个制品文件，历史 61 份迁移 SHA 全部一致。生产 PostgreSQL 18.6 以正式受限角色将候选库从 061 升至 071，新增 9 份，复跑 0 份，当前账本 70 条。生产环境文件与旧版本一致，聊天翻译与语音转写仍关闭。
- 前两次短暂维护均在迁移前安全恢复 061。第一次是旧约束的类型转换表达式在 PG18 逻辑恢复后出现等价表示，第二次是 data-only dump 的导出顺序产生差异。第三次用同一服务器分别解析原库的结构导出与归档恢复结构，逐字匹配；再逐表比对保留全部行值和重复行、去除导出顺序影响的摘要及序列状态。停写的 061 自定义备份恢复验证、六表见证及物理克隆严格结构比对均通过。原 061 数据库已保留并禁用连接，旧运行时与停写备份保留。证据在服务器 `/opt/projects/marvels-chat/backups/paired-20261123-b443f02/attempt-3`；开流后修复须保留新写入。
- 开流后独立复核：公网 health、ready、后台首页及产品页均 200，后台首页字节与候选制品一致，公开目录 9 项。匿名 `/api/me` 及聊天搜索、转发、翻译和转写四条路由均 401，较切换前的四条 404 已配齐对应路由。API 与两个 Worker 的工作目录均指向同一新制品，重启次数 0，Worker 心跳新鲜，备份定时器 active，维护标记已清除。生产未使用真实用户会话或业务写入来做冒烟验证。已装 Build 69 可在正式 App 复验搜索、转发和真实听音；菜单关闭状态的客户端改动仍需下一次构建。没有重新上传 TestFlight。

#### 2026-11-23 聊天菜单修复与配套发布演练

- App 仅在登录后的后端响应明确开放时显示「翻译」或「语音转文字」。未提供能力字段的旧后端也隐藏两项。文字分享独立保留。无错误码的旧 404 提示服务暂未开放，`CHAT_MESSAGE_AI_NOT_FOUND` 才提示原消息不可用。iPhone 17（iOS 26.5）隔离 QA 1.0（72）验证关停时仍可打开系统分享，开启时两项走通本地 HTTPS 替身，未访问真实供应商。菜单改动随下一次客户端构建生效，现装 Build 69 保留旧菜单，配套后端关闭时会返回明确的暂未开放。
- 用独立本地干净快照 `b443f02` 打包了 326 个校验文件的 API、后台和双 Worker 制品。实际旧包 `38ba385` 按合成 061 库预置旧会话、文字和 AAC；Linux Node 22、PostgreSQL 18.7、pgvector 0.8.7 应用 9 份迁移，复跑 0 份，账本为 70 条至 071。受限角色复跑同样通过。旧登录、启动、同步及普通收发保持可用，新搜索和语音转发与重放通过，授权接收方读回原字节。后台四组 Chromium 实测通过。两个 Worker 心跳和停机通过。
- 同一候选库的恢复演练核对 6 表行数及 1,305 项约束，数据不符或约束缺失均拦住切库，匹配备份成功切换。回退 061 后，旧库 OID、见证记录、旧版 API 就绪、旧会话和语音读回均通过。候选包、SHA-256、运行命令及证据已保存于本机 `~/Library/Application Support/MiaoxunReleasePreparations/paired-20261123-b443f02`。
- 演练期间的生产基线为 `mobile-interaction-20261119-38ba385`、061 账本。生产 PostgreSQL 18.6、pgvector 0.8.1，隔离库为 18.7 和 0.8.7。实际切换和停写恢复证据见上方生产 071 记录。 [部署顺序](../deployment.md#发布与启动顺序)
- 采用正式 Build 69 归档的同一份 Hermes 字节码，隔离模拟器实测搜索命中并跳到旧消息、转发，以及 11.89 秒合成语音正常结束。iPhone 14 Pro 保留正式 69，另装独立 QA 69。独立 QA 能打开，两次真机 XCUITest runner 均在进入页面前因 IDE 会话断开以 74 退出。听音、打断、相册及二楼手势仍待真机回执，A09 保持待验。临时 runner 已卸载，隔离服务已停止。没有新增 TestFlight 上传。
- `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh`、`git diff --check` 通过，RN 130 套、1619 项。正式工作树原有改动保留。

#### 2026-11-23 Build 69 与线上配套复核

- 补读 11 月 20 日 18:30 的 Organizer 交付日志。正式 1.0（69）已上传成功，零错误、仅 `ITMS-90725` 一条 SDK 提示，三项 dSYM 警告均未再出现。归档包含聊天搜索、转发和语音播放入口，配置正式 HTTPS。配对 iPhone 14 Pro 实读正式 1.0（69）。当前 TestFlight 测试组状态没有实读。
- 生产 `GET /api/health`、`GET /api/ready`、`GET /admin/` 均 200，匿名 `GET /api/me` 401。使用无授权空请求和合成 ID 核对路由，普通消息 POST 返回 401，搜索、转发、翻译和语音转写四条 POST 均 404。同样请求在隔离候选四条均 401，隔离服务已停止。这次核对确认线上缺对应路由，公开就绪响应未提供精确迁移号。
- 正式工作树仍含未提交和未跟踪改动。复跑 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 均通过，RN 130 套、1617 项。下一步冻结完整配套候选，以同一制品演练 061 → 071、恢复和旧客户端兼容，再安排生产切换。旧 061 程序无法直接接已升级的账本。翻译和已发语音转写维持关闭，客户端需区分功能未开放与原消息不可用。已装 Build 69 可用于真机复验语音出声与打断、二楼进出和相册保存，A09 仍待验。 [部署顺序](../deployment.md#发布与启动顺序)

#### 2026-11-23 聊天语音播放复验

- iPhone 17 模拟器（iOS 26.5，独立 QA 1.0（71））以回环隔离 API 上传并发送 4.55 秒合成 AAC，上传和消息创建均 HTTP 201，附件读取 HTTP 200。XCUITest 从聊天页点语音条，进入「停止语音播放」，约 5 秒后恢复普通播放按钮，未进入重试状态。此次从 UI 确认播放正常结束，未采集扬声器输出。语音定向 Jest 6 项通过，隔离 API 和 PostgreSQL 已停止。证据：本地 `/private/tmp/miaoxun-nov23-voice.eGv9gzUg/playback.xcresult`。
- `devicectl` 读到配对 iPhone 14 Pro 当前安装正式 1.0（69）。未在该设备发送或点播消息，实际扬声器出声待验。Android 沿用 11 月 19–20 日模拟器点播证据。

#### 2026-11-20 TestFlight 上传警告处理

- 用户截图确认上传记录中 Build 66、67、68 已完成且带黄色警告，65 已完成。66–68 的 Apple 上传日志均含 `ITMS-90725`，归档采用 iOS 26.5 SDK，2027 年 4 月起需使用 Xcode 27 所带的 iOS 27 或更新 SDK。65 的本地上传回执已有三个框架缺 dSYM 的 Organizer 警告。本机 macOS 26.4、Xcode 26.6，用户选择暂缓升级。App Store Connect 站点权限拒绝读取，黄色标记详情尚未实读。
- 在正式工作树用 `xcodebuild` Release 归档当前源码，命令行覆盖本地候选号为 69。新增 `bash scripts/prepare-ios-archive-symbols.sh <archive> [symbol-download-directory]`，用官方锁定版本的符号包补齐 React、ReactNativeDependencies 和 Hermes，包 SHA-256 与 App 及三个框架的 arm64 UUID 全部匹配。复跑结果一致，损坏缓存被拒，`codesign --verify --deep --strict`、正式 HTTPS 配置校验、整仓检查和 `git diff --check` 通过。归档、符号包和证据保存在本机 `~/Library/Application Support/MiaoxunReleasePreparations/upload-warnings-20261120`。 [归档操作说明](../ios.md#上传警告检查)
- 命令行 App Store 导出因本地没有 Distribution 签名身份失败。复查 Build 68 的 Organizer 日志确认曾使用 Apple 云端分发签名。将本地 1.0（69）复制到 `~/Library/Developer/Xcode/Archives/2026-11-20`，核对签名及四份 dSYM。后续 Organizer 上传已成功，结果见 11 月 23 日复核。

#### 2026-11-20 会话内查找聊天记录及转发

- 单聊、群聊可通过「聊天设置 → 查找聊天记录」搜索当前会话正文。结果含发送人、日期和片段，可分页，点选返回并标亮原消息。关键词通过认证 POST 正文传递。搜索只覆盖当前账号可见历史，排除撤回、删除和工作区贡献等受保护内容。隔离 PostgreSQL 18.4 与 Linux PostgreSQL 16.15 各通过 7 项专项、零跳过，覆盖权限、字面匹配、精确分页和真实数据库锁超时。搜索专项已接入 CI。 [搜索接口](../api/chat-message-search.md)
- 长按普通消息可转发到另一个单聊或群聊。支持文字、图片、语音和文件，确认目的会话后发送。媒体复制到目标消息授权的新附件并计入转发人额度。同键重试复用回执，已转发的副本可按目标会话规则单独撤回。隔离 PostgreSQL 18.7 群聊与转发专项 21 项通过、零跳过，覆盖并发重试、越权、配额、字节一致和失败回滚。无需数据库迁移。 [转发接口](../api/chat-message-forward.md)
- iPhone 17（iOS 26.5）隔离 QA 1.0（71）两条 XCUITest 通过。命中早于 24 条后续消息的旧内容并跳到原消息，确认文字转发，另转发合成文件并从目标会话读回正文。正式工作树整仓检查及 `git diff --check` 通过，移动端 130 套、1617 项。真机验收暂缓。
- Pixel 7 模拟器（Android 16）使用本地 QA 包和本轮源码，实测搜索并跳转旧消息，转发文字、图片、语音及文件。目标会话可以打开图片、播放语音并预览文件正文。隔离 API 和数据库已停止。
- 用户要求模拟器复测后，重新构建 iPhone 17 隔离 QA 1.0（71），使用当次合成消息验证搜索命中、跳转高亮和全新文字转发，数据库确认一个转发请求及两个会话副本。另实测文件转发和正文读取。截图发现文件预览关闭按钮贴近状态栏，补安全区及 44 点点击区后，在 iOS 重测可点关闭并回到聊天。整仓检查通过，移动端 130 套、1617 项。
- 同轮 Pixel 7（Android 16，QA 1.0（20261120）与当前 Metro 源码）重新实测搜索旧消息及文字、图片、语音、文件转发，四次均收到发送成功回执。更新安全区后重开目标文件，读回合成正文，关闭控件约 44dp 并返回同一会话。

#### 2026-11-20 聊天气泡与消息操作、后台发布预演

- 语音、纯图片和纯文件各用一层消息内容，单聊和群聊按发送人和时间分隔合并连续头像。长按正文及附件直接打开按内容筛选的消息菜单，支持回复、复制、分享、预览、保存、撤回及删除。选「妙讯工具」继续使用方向菜单。界面参考 Signal 的语音播放和消息操作、Telegram Web K 的翻译和转写入口。 [移动端说明](../../MiaoxunRN/README.md)
- 单聊和群聊新增按需翻译及语音转文字。翻译目标为 App 当前语言（中文或英文），转写由供应商识别语言。结果仅在本次打开的聊天中保留，可收起。API 按当前账号可读的原消息读取输入，对第三方仅发送选中的单条正文或语音附件。两项默认关闭，真实供应商待验证。隔离 PostgreSQL 18、正式 Express 路由与 HTTPS 供应商替身已通过合法读取、会话与附件隔离、撤回、超时等验证。iPhone 17（iOS 26.5）隔离 QA 1.0（70）从实际长按菜单取得合成译文和转写，实测译文收起。真机验收暂缓。 [API 合同](../api/chat-message-ai.md)
- Pixel 7（Android 16）使用隔离 QA 1.0（20261120）加载本轮源码，验证单层语音条、菜单和内联译文、转写。复现靠近输入栏的文字长按菜单向下裁切，调整菜单定位后，六项操作均可见，翻译可点。修复后两端模拟器复验通过。整仓 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 及 `git diff --check` 通过，移动端 129 套、1613 项。
- 后台从 061 实际发布存档演练升级至 071，共新增 9 份迁移，复跑 0 新增。Linux PostgreSQL 18.7 和 pgvector 验证代表性数据或约束不匹配时停在原库，匹配时切换，回退恢复原库和见证数据。干净发布候选 `61178b5` 的原包解压运行后，浏览器复验账号权限、Agent 和产品发布同键重试、两标签页并发保存预算。后台候选包含 320 个校验文件，聊天翻译与转写另在当前工作树验证。整批证据位于本地 `/private/tmp/miaoxun-admin-061-to-071.108isJjr`，线上仍使用 061。

#### 2026-11-20 聊天交互续修与后台隔离联验

- 单聊和群聊的未发送文字及回复目标按登录会话、会话 ID 保存，关闭后重开恢复。切换账号清空。聊天设置打开对方主页后，返回原聊天。iOS 聊天与资料页共用左边缘返回，短滑或从页面中间起手留在当前页。Android 系统返回先收键盘，随后回对话列表。参考 Signal 的会话草稿保留，沿用本仓导航结构和原有 iOS 资料页边缘手势。 [移动端说明](../../MiaoxunRN/README.md)
- Android 二楼长内容区由 Kotlin 传递原生滚动边界和触摸事件，TypeScript 继续决定方向、距离、取消和返回。Pixel 7（Android 16 / API 36）隔离 QA 1.0（20261120）实测设置页未到底可正常滚动。到末尾后新起手，上滑约 99dp 留页，约 192dp 返回。二楼入口、首页及固定返回区短滑留页、长滑切换通过。系统返回和聊天草稿恢复通过，Android 真机待验。
- 聊天图片保存回执按图片隔离，菜单保存打开选中的图片。聊天图片、文件、发送预览和漫画查看器遵循系统减动。iPhone 17（iOS 26.5）隔离 QA 1.0（69）共 5 条 XCUITest 通过，覆盖聊天与资料返回、草稿、设置和注销页返回、二楼距离边界、聊天图片发送保存及漫画保存。
- 后台用同一正式树的 Vite 产物和真实 API 联验。隔离 PostgreSQL 18 加 pgvector 应用 70 份迁移，14 项数据库专项和 27 项后台单测通过。浏览器实测停用、启用、角色切换、重置密码和撤销会话。旧会话返回 401，只读管理员越权操作返回 403。Agent 与产品发布丢回执后同键重试，分别只写一条发布历史、回执和审计。两个标签页以同一版本修改不同媒体检索预算字段，数据库保留两处修改，同键重试返回原回执。修正新建账号和重置密码的临时密码提示及校验，与 API 的 8 至 128 字符和英文大小写要求一致。 [后台账号页](../../admin/src/UsersPage.jsx)
- `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check` 通过，移动端 129 套、1598 项。A09 继续待验，详见[设备续验](../reviews/2026-11-19-ticket-acceptance.md#11-月-20-日-qa-69-续验)。本轮候选仅在本地与隔离环境验证。

#### 2026-11-20 二楼防误触与交互复核

- 用户反馈正式 1.0（68）有震动，但下拉较短就容易进入二楼。源码中进入距离可低至 72pt，常规配置为 96pt，退出默认为 88pt。本地候选将下拉进入、底部返回区、末尾内容区的最低松手距离分别调到 140pt、128pt、160pt。列表起手、识别及松手均核对顶部。下拉页面位移按手指距离的一半计算，回拉到阈值内取消，完成切换时反馈一次触感。实现参考 AndroidX 的边缘资格、阻尼和松手判定，本轮沿用仓内手势实现。 [移动端说明](../../MiaoxunRN/README.md)
- 正式树整仓检查通过，RN 129 套共 1592 项。iPhone 17（iOS 26.5）隔离 QA 1.0（68）两项 XCUITest 通过。讯页下拉 96pt 留在原页、205pt 进入，底部返回区上滑 92pt 留在二楼、200pt 返回，二楼首页内容区上滑 120pt 留在二楼、230pt 返回。设置到注销页及两级返回通过。首次模拟器使用局域网地址无法到达 QA API，改用本机回环访问同一隔离库后复验通过。修复在本地候选，iPhone 真机手感及 A09 仍待验。
- Pixel 7（Android 16 / API 36）隔离 QA 1.0（20261120）加载正式工作树的 JS，短下拉约 101dp、底部返回区短上滑约 99dp、首页内容区短上滑约 118dp 均留在原页。对应长手势约 173dp、168dp、183dp 均切换。长设置页复现原生滚动与内容返回冲突：选择设置，滚动至注销账号下方，从页面内容再次上滑约 192dp，仍停在二楼。固定返回区可用。内容区退出仍需原生手势协调，Android 真机未验。
- App 下一轮优先收敛返回和草稿。iPhone 模拟器在普通聊天输入文字、点返回、重开同一会话，确认草稿丢失。源码中聊天全页左滑与资料页 iOS 左边缘右滑行为不同。按会话保存草稿可参考 Signal。标准页面返回可在讯页链路试用 React Navigation Native Stack。二楼长内容与原生滚动的手势冲突可用 React Native Gesture Handler 验证。媒体预览还需隔离逐图保存结果并统一系统减动。 [Signal 草稿](https://github.com/signalapp/Signal-iOS/blob/main/Signal/ConversationView/ConversationViewController.swift#L507) · [React Navigation 原生栈](https://github.com/react-navigation/react-navigation/blob/3bbbf6402663c8b1927060fc026d4bb39f285ac2/packages/native-stack/src/views/NativeStackView.native.tsx#L476-L493) · [RNGH 原生滚动组件](https://github.com/software-mansion/react-native-gesture-handler/blob/c09aaa6af4d4e9f5189247b59f72d5124b3911f2/packages/react-native-gesture-handler/src/v3/components/GestureComponents.tsx#L46-L113)
- 后台正式入口可访问，账号、发布、任务、监控、媒体检索接口在未认证时拒绝访问。本地后台 27 项单测和 5 套 Chromium 浏览器脚本通过，覆盖账号确认、任务重试、发布、监控、媒体检索控制和诊断。线上后台仍用 061 基线。下一轮以同一候选版本配对验证后台前端、API 和迁移，重点走通管理员账号变更与审计、Agent 和产品发布后重试、媒体检索并发保存与预算审计。

#### 2026-11-20 Build 68 安装核查与回归

- Mac 通过 `devicectl` 读到 iPhone 14 Pro（iOS 17.6.1）已安装正式妙讯 1.0（68），独立 QA 1.0（64）同时在机。App Store Connect 仍受已保存的站点权限限制，Apple 处理、出口合规和测试组状态待核对。生产 `/api/ready` 返回 200。
- Build 68 发布快照 `33de46e` 的启动、导航、资料页、语音与图片定向测试 39 项通过。同快照构建独立 iPhone 17 模拟器包 1.0（68），使用隔离数据执行 2 条 XCUITest，通过聊天图片保存和发送、设置与注销页返回及二楼上滑。实际 VoiceOver 播报、读屏手势和焦点仍待验，Android 未发现已授权真机。**A09 待验。** [验收报告](../reviews/2026-11-19-ticket-acceptance.md#11-月-20-日-build-68-续验)

#### 2026-11-19 开机动画细调

- 用户已确认三行逐渐出现的方案。保留「妙讯，」「与你一起成长的」「数字身份」，降低字重与上移幅度，缩短行间间隔，启动完成后淡出到目标页。iPhone 17（iOS 26.5）独立预览实测逐行淡入、登录交接与系统减动。整仓检查通过，移动端 129 套共 1592 项。iOS 1.0（68）基于 Build 67 快照追加启动改动，发布快照 126 套共 1561 项通过，Release 归档签名及正式 HTTPS 校验通过。 [移动端说明](../../MiaoxunRN/README.md)
- Build 68 已于 18:02 CST 上传并获 Apple 交付回执，上传错误为 0。仍有 React、ReactNativeDependencies 和 Hermes 框架缺 dSYM 以及未来 SDK 要求提示。App Store Connect 浏览器访问仍受站点权限约束，Apple 处理及测试组安装状态待核对。

#### 2026-11-19 移动端交互配套发布

- 线上 API 和两个 Worker 已于 17:17 CST 切换到 `mobile-interaction-20261119-38ba385`。配套改动为 Android 语音附件容器解析及扫码资料的待处理好友申请字段。新旧运行时各 309 个文件均核对哈希，61 份迁移与生产账本匹配。首次维护探测早于 Nginx 重载就绪，自动恢复原配置后重试成功。开流后 `/api/health`、`/api/ready`、`/api/agents` 和 `/admin/` 返回 200，未认证 `/api/me` 与 `/api/custom-stickers` 返回 401，两个 Worker 心跳已更新。上一个运行时及回退脚本已保留。
- iOS 1.0（67）采用独立快照 `209bcdb`，包含开机动画、身份码资料与好友、全屏扫码、语音、二楼和聊天图片，以及麦克风和照片用途说明。发布快照 RN 126 套共 1559 项通过，Release archive 严格签名校验及 App dSYM 匹配通过，Bundle 使用正式 HTTPS。17:19 CST Xcode Organizer 上传成功，回执为 `Uploaded with warnings`，错误列表为空。React、ReactNativeDependencies 和 Hermes 框架缺 dSYM，Apple 另报 SDK 提示 ITMS-90725。用户已重新登录并同意访问 App Store Connect，浏览器仍按已保存的站点权限拒绝读取。Apple 处理、出口合规及测试组可安装性待核对。A09 真机待验。

#### 2026-11-19 移动端交互调整

- 开机与登录采用「妙讯，与你一起成长的数字身份」。启动品牌图形向外展开一次，系统减动时显示静态画面，启动期间读屏焦点留在启动页。二楼切换从手指落点量到松手点，达到距离后松手触发一次轻触感。iPhone 17 模拟器核对启动、减动、二楼进出。Pixel 7 模拟器实测短拉留在对话页、长拉进入二楼、首页内容区上滑退出。Android 长内容页滚动到底后的手势及硬件触感仍待实测。 [移动端说明](../../MiaoxunRN/README.md)
- 身份码采用全屏取景。扫码后打开独立资料页，未加好友时可发申请，收到申请时可同意，已是好友可以发消息。Pixel 7 Android 16 模拟器实测首次权限、拒绝后恢复、扫码、发送及取消申请、页面与系统返回。iPhone 17 模拟器经聊天设置打开同一资料页，验证左边缘向右滑返回，短滑和从页面中间起手均留在原页。好友申请状态另用隔离 PostgreSQL 验证。 [社交关系与扫码](../social-graph.md)
- 普通单聊和群聊支持录制和播放语音消息，Agent 聊天保留转写。iPhone 17（iOS 26.5）和 Pixel 7（Android 16）模拟器均已走通上滑取消、录音发送与语音播放。Android 首次上传发现系统录音的扩展长度字段被拒绝，修正后原录音重试返回 HTTP 201，播放读取返回 HTTP 200。隔离 PostgreSQL 18 语音专项 8 项通过，覆盖单群聊、幂等和读取授权。 [聊天操作](../../MiaoxunRN/README.md)
- 聊天图片进入独立发送预览，聊天内点开大图，长按或通过图片操作菜单保存。iPhone 17 和 Pixel 7 模拟器实测系统选图、确认发送、大图查看和保存，隔离 API 上传及消息创建均返回 HTTP 201。Pixel 7 另在 MediaStore 查到新保存的合成图片，系统返回能关闭查看器和图片菜单。两端深色查看器的状态栏对比度已复核。 [聊天操作](../../MiaoxunRN/README.md)
- 正式工作树通过 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 和 `git diff --check`，移动端 129 套共 1590 项通过，iOS 最终模拟器构建成功。本轮真机镜头、硬件触感、麦克风及读屏待验，A09 维持原验收状态。

#### 2026-11-19 A09 真机专项续验

- 旁白保持关闭的真机补验定位了设置与注销页「返回」的按钮角色缺失。已从正式树修复并安装新版 QA 1.0（64），同机复验两个「返回」均识别为按钮。聊天语音增加旁白双击开始及结束录音，漫画保存增加 iOS 结果播报，定向测试通过。新版真机 5 条页面用例通过，录音打断后恢复通过，连续转写首次第二轮未匹配合成短句，调整播放时序后同包两轮通过。整仓检查通过，移动端 127 套、1576 项。新版 QA 与回执已归档，隔离服务已停止。实际旁白播报、读屏手势与跨页面焦点仍待验，Android 暂停，A09 保持待验。 [验收报告](../reviews/2026-11-19-ticket-acceptance.md#ios-无障碍续验)
- iPhone 14 Pro、iOS 17.6.1、独立 QA 1.0（64）的前一轮真机 XCUITest 已通过扫码入口打开、关闭及重开，并实扫合成码打开测试账号。聊天图和漫画从页面保存、显示结果并关闭，USB 相册读回 640×440 和 768×512 两张合成图。注销页两次返回及二楼上滑回讯通过，未提交注销。
- 真机语音连续两次转写 Mac 播放的合成短句。从录制中的 QA 切到系统设置并返回后，输入栏恢复操作并重新转写成功。中断后重录第一次未匹配到测试短句，调整播放时序及返回后直接重录的步骤后通过。本轮通过恢复后重新录音确认麦克风可再次使用，先前探针已直接观察音频会话停用和监听移除。
- 系统减动已有真机回执，讯页「新建」已有用户实际听读回执。旁白保持关闭，其他控件的实际播报和跨页面焦点待验。Android 无可用真机，本轮暂停。**A09 待验。** [验收报告](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)
- 本机已清理 A09 和往期妙讯 QA 的可重建构建产物。A09 的 iOS 签名包、Android APK、模拟器包、测试报告、隔离数据库及合成素材已归档到 `~/Library/Application Support/MiaoxunQA/A09-2026-11-19`。归档后已验证隔离 API 就绪和测试账号登录均返回 HTTP 200，随后停止 API 和数据库。补验时按归档内的《复测说明》启动。

此前各阶段记录如下。

- 修复包在 iPhone 上打开后显示「账号空间暂时无法同步」。Mac 隔离 API 的 20 分钟窗口已到期。用原测试库恢复 API，将本轮窗口延长至 4 小时。通过 `devicectl` 重新打开手机上的「妙讯 QA」，同一次启动的会话初始化与同步均返回 HTTP 200。随后聊天图片的鉴权下载返回 200，通过 USB 从系统相册读回本轮新增的 640×440 `A09 CHAT`。页面保存提示、关闭操作及漫画保存仍待确认。
- iPhone 旁白保持关闭，iPhone 17 模拟器（iOS 26.5，隔离 QA 1.0（64））补验了新建菜单、扫码和语音入口的按钮名称及可点状态，以及设置 → 注销页 → 设置 → 二楼的两次页面返回和上滑回讯。注销页仅打开和返回。
- 修复聊天图片和漫画预览的保存、关闭按钮被状态栏挡住的问题，聊天图片的保存结果改为在预览内显示。模拟器实点两处保存与关闭通过，系统相册新增 640×440 聊天图及 768×512 漫画图。3 条 UI 自动化用例和整仓检查通过，移动端 127 套 1572 项。 [验收步骤和证据](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)
- 含两处图片预览修复的独立 QA 1.0（64）已安装到 iPhone 14 Pro（iOS 17.6.1），设备读回同时存在正式 1.0（66）。先前 Mac 远程启动超时，两处图片保存和关闭待从手机打开 QA 后复测。其他 VoiceOver 播报、焦点、语音系统打断和真机页面手势待验。Android 暂停，A09 整体仍待验。
- iPhone 旁白实测已取得一项回执。用户聚焦讯页右上角按钮时听到「新建」，与源码的默认辅助功能标签一致。用户随后关闭旁白。其他按钮的播报、跨页面焦点和返回手势仍待验。[旁白记录](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)
- 系统减动开启后的 iPhone 真机复验通过。iOS 与 React Native 均识别为开启，启动和二楼设置入场动画跳过。设置、注销页与两级返回均收到原生展示或关闭回执，操作由临时探针触发原回调。已装回常规 QA 64，冷启动恢复会话返回 200。VoiceOver 播报、焦点及实际手势仍待验。[减动证据](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)
- iPhone 14 Pro QA 1.0（64）续验取得真机回执。底层音频引擎两轮均成功启动并在取消后释放，设置和注销页原回调均收到系统展示或关闭回执。完整语音识别、原页面点按、VoiceOver、减动和手势继续待验。[验收证据](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)
- 恢复本机设备访问后，隔离 API 就绪 HTTP 200。相机权限关闭时，同一部 iPhone 两次拒绝扫码，两个请求均结束。用户重新开启 QA 相机权限后，相机会话启动、取消后重开，实扫合成码后隔离 API 返回 HTTP 200，App 收到测试账号主页。相机权限恢复链路通过，聊天列表入口点按待验。已装回常规 QA 64，冷启动恢复会话 HTTP 200，设备同时查到正式 66。
- 后续尝试减动复测时，iPhone 在重装诊断包及常规 QA 64 后均拒绝启动 QA，报 CoreDevice 10002 Security。Mac 对两份包的严格签名校验通过，开发描述文件未过期，设备开发者模式开启。常规 QA 64 已装回，需在 iPhone 上确认实际提示。有「验证 App」入口时先完成设备端验证，再重跑减动和读屏。[验收记录](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)
- 用户确认 iPhone 反复弹出「无法验证 App」，取消后再次出现。Mac 未发现运行中的安装、启动或测试进程，已暂停 A09 启动操作。先恢复手机主屏幕可用，再核对设备端开发者 App 验证状态。
- 用户确认设备恢复后，登录提示无法连接。原 20 分钟隔离会话已到期，Mac 的 QA 端口没有监听，启动原隔离库和 API 后，iPhone Safari 就绪探针、QA 测试账号登录及会话初始化均返回 HTTP 200。重新安装常规 QA 64 并冷启动，恢复会话返回 200，正式 66 仍在。减动和读屏待验。
- iOS 真机相册落盘与读回通过。用户允许仅添加照片后，QA 64 的临时探针通过两条原保存桥接下载合成聊天图与漫画图，均 HTTP 200。PhotoKit 确认写入两个资产，USB Image Capture 从同一台 iPhone 读回两张照片，图中文字与 640×440、768×512 尺寸均匹配。已装回测试前的 QA 64，冷启动恢复会话 HTTP 200，正式 66 保留。页面保存按钮仍待实测。解锁状态下重跑 XCUITest 仍在启用自动化时超时，Accessibility Inspector 也没有可用远程 App 目标。相机、语音、读屏、减动和返回手势仍待验。逐项证据见[验收报告](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)。
- iPhone 登录复验已通过。先前请求到达隔离 API 并返回 401。使用预置合成账号，从临时 QA 包调用原登录表单的提交函数，真机登录与会话初始化均返回 200。已装回测试前的 QA 1.0（64），冷启动恢复会话返回 200。正式 1.0（66）保留。A09 后续功能仍待验。
- iOS QA 登录首测提示网络连接失败，隔离 API 在线且未收到登录请求。iPhone 上的原生探针在 QA 1.0（63）复现 IP 地址 `NSURLErrorDomain -1009` 和 `.local` 地址超时。临时 QA 1.0（64）加上独立显示名称和本地网络用途说明后，在同一设备用 App 进程访问两种地址均得到 HTTP 200。设备实读独立 QA 64 与正式 66 并存。当前等测试账号从 App 登录页复验，根因具体到本地网络权限或连接状态仍待确认。[网络复验](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)
- iOS 独立 QA 已签名、通过 `codesign --verify --deep --strict`、安装并启动。`devicectl` 确认 iPhone 14 Pro（iOS 17.6.1）上同时有 QA 1.0（63）和正式 1.0（66）。Xcode 图形界面已有开发团队，并取得团队 Development 描述文件，随后正式工作树命令行构建成功。等待手机端用隔离测试账号登录和人工实测，A09 仍待验。[安装证据](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)
- **A09 待验。** 当前树独立 QA 包都完成了构建阶段的核对。iPhone 14 Pro、iOS 17.6.1（21G93）已配对，现装正式 1.0（66）保留。iOS QA 1.0（63）无签名编译通过，签名缺少 `com.wangruoshi.miaoxun.qa` 开发描述文件。Android QA 1.0（20261119）APK 构建和签名验证通过，尚无已授权的 ADB 真机。
- 用户确认 Android 暂无真机，本轮暂停 Android。iPhone 已通过 USB 连接并解锁，真机 Safari 请求隔离 API 就绪端点得到 HTTP 200。现有描述文件仍只覆盖正式 Bundle，独立 QA 安装待签名。两端 App 登录、相机、语音、落盘、读屏、减动和返回均待真机验证。逐项预期、构建和验证命令见[真机验收报告](../reviews/2026-11-19-ticket-acceptance.md#a09-真机专项续验)。
- 用户已授权独立 QA Bundle 的 Xcode 自动签名。添加 `-allowProvisioningUpdates` 重构建退出 65，Xcode 报 `No Accounts`。已打开工作区，待用户在 Xcode 的 Settings → Accounts 登录有开发团队权限的账号后重跑。QA 尚未安装。

#### 2026-11-19 返工后的独立复验

- A02、A06、A13、A16、A17 的本地关闭条件已独立通过，整仓复跑退出 0。数据库、客户端、恢复演练结果见[独立复验](../reviews/2026-11-19-ticket-acceptance.md#返工后的独立复验)。
- A09 剩双端真机验收。准备能安装到测试 iPhone 的隔离 QA 签名包及已授权的 Android 真机，连接本地测试服务，记录相机、语音、相册、读屏和返回手势结果。

#### 2026-11-19 独立验收返工与补验

正式工作树 `/Users/gary/.codex/worktrees/admin-lifecycle-release/marvelsChat`，分支 `codex/ui-agent-candidate-20261105`。依据[独立验收第一张表](../reviews/2026-11-19-ticket-acceptance.md)，原有协作修改和未跟踪文件已保留。此次执行限本地和合成夹具。

| 工单 | 状态 | 原问题、修改文件及证据 |
| --- | --- | --- |
| A17 | 已通过 | 创建接口忽略请求键，丢回执后的重试会新建。App 在同一创建表单复用键，主动新建分配新键。PG 验到两连接同键并发只写一条相册和使用事件，丢回执后返回原相册，改参 409，新键同名成功。软删、硬删后同键 410，未复活相册。改动见 [StationCreateSheet](../../MiaoxunRN/src/features/station/StationCreateSheet.tsx)、[StationScreen](../../MiaoxunRN/src/features/station/StationScreen.tsx)、[SecondFloorAlbums](../../MiaoxunRN/src/features/second-floor/SecondFloorAlbums.tsx)、[useStationActions](../../MiaoxunRN/src/features/session/useStationActions.ts)、[stationContentApi](../../MiaoxunRN/src/services/api/stationContentApi.ts)、[路由](../../backend/src/routes/station-album-routes.js)、[仓储](../../backend/src/station-library-repository.js)、[迁移 071](../../backend/database/071_station_album_submissions.sql)、[数据库合同](../database.md)及[小站页面测试](../../MiaoxunRN/__tests__/stationModuleManagement.test.tsx)、[客户端合同测试](../../MiaoxunRN/__tests__/stationContentContract.test.ts)。API 使用新回执表，启动候选 API 前需完成 071。 |
| A06 | 已通过 | 执行完成仍等待永久挂起的续租。现在结束时取消，5 秒上限覆盖客户端、续租连接池等待和数据库语句。获得行锁后重新检查租约。永久挂起替身从启动到停机约 5 毫秒，回环 TCP 握手无响应时续租池约 5 秒关闭。真实 PG 行锁验证了超时、取消、跨到期点及旧凭据回写拒绝，恢复后的任务不会再次领取。改动见[运行器](../../backend/src/ai-task-runner.js)、[数据库连接](../../backend/src/db.js)、[仓储](../../backend/src/ai-task-repository.js)、[运行器测试](../../backend/test/ai-task-runner.test.js)、[HTTP 集成](../../backend/test/ai-task-integration.test.js)、[仓储集成](../../backend/test/ai-task-repository.integration.test.js)和[部署文档](../deployment.md)。 |
| A02 | 已通过 | DELETE 提交成功但回执丢失时旧登录界面可能残留。App 现在显示待确认，用发起账号的原凭据调用 `GET /api/me`。会话仍有效时可复核后重新确认操作，401 清除旧登录并保留待确认提示，切换账号会丢弃旧结果。提交前断线、提交后丢响应、普通撤销、切换账号及冷启动均有回归。待确认提示在当前进程内保留，冷启动单独验证原凭据。改动见[会话](../../MiaoxunRN/src/features/session/useMiaoxunSession.ts)、[注销页](../../MiaoxunRN/src/features/settings/DeleteAccountSheet.tsx)、[登录页](../../MiaoxunRN/src/features/auth/AuthScreen.tsx)、[应用入口](../../MiaoxunRN/src/App.tsx)、[弹窗](../../MiaoxunRN/src/app/AppModals.tsx)、[应用 API](../../MiaoxunRN/src/services/api/appApi.ts)、[登录 API](../../MiaoxunRN/src/services/api/authApi.ts)、[回归测试](../../MiaoxunRN/__tests__/sessionSync.test.tsx)和 [RN 文档](../../MiaoxunRN/README.md)。 |
| A13 | 已通过 | 恢复曾只打印行数，对完全缺失的约束没有期望清单。现在必须提供同一归档 SHA-256 和迁移版本绑定的审批 TSV，比对六张表的行数和 public 表约束。一次性无网络 Linux、PG18.7、pgvector 0.8.7、合成 070 归档和 1,296 条约束完成匹配切换与回退。少一条素材、缺相册外键和错误归档审批均被拒，原库 OID 和见证数据保持可读。停服状态由夹具模拟。改动见[恢复脚本](../../scripts/restore-production-database.sh)、[演练脚本](../../scripts/check-database-restore.sh)、[部署测试](../../backend/test/self-hosted-database-deployment.test.js)、[数据库说明](../database.md)、[备份说明](../database-backup.md)和[恢复手册](../database-recovery-owner-guide.md)。 |
| A16 | 已通过 | 独立验收缺少加入素材与删相册的并发证据。新增[隔离 PG 测试](../../backend/test/station-albums-postgres.test.js)，两连接分别执行业务事务，第三连接安排锁顺序。先加入时两份素材随相册隐藏，两对象进入清理清单。先删除时加入返回 404，游离素材保持原归属和本人可见，清单仅含原相册对象。此次只补测试。 |
| A09 | 待验 | 原缺口是双端物理功能实测。`xcrun devicectl device info details` 和 `device info apps --bundle-id com.wangruoshi.miaoxun` 读到 iPhone 14 Pro、iOS 17.6.1（21G93）、现装 1.0（66）。尝试 `xcodebuild -workspace MiaoxunRN/ios/MiaoxunRN.xcworkspace -scheme MiaoxunRN -configuration Debug -destination "platform=iOS,id=$device_id" PRODUCT_BUNDLE_IDENTIFIER=com.wangruoshi.miaoxun.qa MIAOXUN_API_BASE_URL="$isolated_origin" build`，退出 65，缺独立 QA Bundle 的 iOS 开发描述文件。现装 Build66 保留。Android 用本机 SDK 的 `adb devices -l` 返回空列表，机型、OS、构建均无实测记录。双端的相机权限与扫码、语音打断、系统相册落盘、读屏和返回手势全部待真机跑。 |

本轮回归命令及口径

- A17、A06、A02、A16 的共同 PG 回归在合成 `*_migration_test` 回环库运行。从空库 `npm run db:migrate` 应用 70 份迁移，再跑一次为 0 新增、70 不变。`cd backend` 后运行 `MIAOXUN_DOTENV_ENABLED=false NODE_ENV=test DEFAULT_ADMIN_ENABLED=false RUN_AI_TASK_INTEGRATION=1 RUN_ACCOUNT_STORAGE_CLEANUP_POSTGRES=1 node --test --test-concurrency=1 test/ai-task-integration.test.js test/station-albums-postgres.test.js test/account-storage-cleanup-postgres.test.js test/account-deletion.test.js test/ai-task-runner.test.js`，41 项通过，零失败、零跳过。`DATABASE_URL` 指向本次临时库，测试结束销毁。
- A17 App `npm --prefix MiaoxunRN test -- --runInBand stationModuleManagement.test.tsx stationContentContract.test.ts secondFloor.test.tsx stationTabLifecycle.test.tsx agentWorkspace.test.tsx`，5 套、85 项通过。小站套件有既有 `act()` 警告。
- A02 App `npm --prefix MiaoxunRN test -- --runInBand --silent __tests__/sessionSync.test.tsx`，53 项通过。已提交但响应中断由请求边界夹具模拟，账号级联删除及旧会话撤销由隔离 PG 回归验证。
- A06 仓储 `cd backend` 后运行 `MIAOXUN_DOTENV_ENABLED=false DEFAULT_ADMIN_ENABLED=false NODE_ENV=test RUN_AI_TASK_REPOSITORY_INTEGRATION=1 node --test test/ai-task-repository.integration.test.js`，用 `AI_TASK_REPOSITORY_DATABASE_URL` 指向另一空的回环 `*_migration_test` 库，12 项通过、零跳过。
- A13 `./scripts/check-database-restore.sh` 及 `MIAOXUN_DOTENV_ENABLED=false node --test backend/test/self-hosted-database-deployment.test.js` 分别退出 0，后者 7 项通过、零跳过。两份脚本均通过 `bash -n`。
- 整合树 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 退出 0。RN 127 套、1,571 项，Backend 1,159 项通过、432 项按环境跳过，Agents 59、Admin 27、3D Web 37、检索 Web 13 项通过。`git diff --check` 退出 0。
- 下一步为独立签名的 iOS QA 包和接入 Android 真机，使用隔离数据逐项补齐 A09。

#### 2026-11-19 工单实现后的独立验收

- 按原 A01 至 A23 核对本地整合树；整仓退出 0，独立 PG、浏览器和离线专项详见[验收结果与返工提示词](../reviews/2026-11-19-ticket-acceptance.md)。相册同键重试和 Worker 续租挂起已复现。注销丢回执及恢复切换前的摘要比对需补处理。
- 下一轮只处理 A17、A06、A02、A13 的剩余场景，补 A16 同时加入/删除的并发测试和 A09 双端真机记录。其他工单按已有本地证据交接。

#### 2026-11-18 续验与后台清理

- 完整容器镜像通过。用仓库原始 `backend/Dockerfile` 构建本地 arm64 `miaoxun-backend:local-070`，Debian FFmpeg 依赖下载及安装成功，`./scripts/check-backend-image.sh` 退出 0。镜像内的实际媒体检索代码用 FFmpeg 和 FFprobe 从 4 秒合成 MP4 提取 0、1、2、3 秒处的四张 WebP。
- 隔离 Compose 从空 PG18 应用 69 份迁移，API ready 200，API 与两个 Worker 均健康。分别暂停进程后，只有对应 Worker 变为不健康，恢复后重新健康。验证网络禁用外部访问，临时容器与数据库已清理。
- 后台 A15 清理完成。旧 DOM 样式、请求、路由、权限、渲染组件及页面模块共 16 个实现文件和 4 份旧测试退出引用链。保留的 `app-shell.js` 负责实际 React 挂载；媒体控制版本校验由正式页面消费。旧测试仍有效的角色、运营、发布与媒体控制断言迁入正式页面验证。独立的构建引用复核只找到正式 React 运行链及 Vite 配置。
- 正式后台请求校验 API 路径并附带请求编号，20 秒截止覆盖响应体。任务失败可在确认框沿用原键重试；媒体控制缺少服务端版本时显示错误并停用保存。后台 27 项单测、Vite 构建、5 个 Chromium 脚本通过，浏览器回归已接入 CI。
- Android 使用独立 SDK 安装目录和隔离构建配置，`assembleDebug` 完成四个 ABI 的 Debug APK 编译。Pixel 7 API 36 隔离模拟器完成安装、冷启动、登录和扫码异常实测。拒绝相机权限后返回聊天，再次打开会重新请求权限；授权后无镜头时退回聊天，再开扫码仍能启动。系统返回能关闭操作菜单。
- iOS 26.5 使用隔离 Bundle 和本地 API 构建、启动和登录，打开有 3 条未读的单聊并切换免打扰，后端回读未读 0、免打扰关闭、偏好版本 2。已配对 iPhone 当前断开，未发现 Android 真机。双端实际镜头、媒体保存、音频打断和辅助功能仍待真机验收。
- 清理完成后整仓 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 退出 0，RN 127 套 1,563 项、Backend 1,157 项通过及 425 项环境门控跳过、Admin 27 项。续验后的 `git diff --check` 通过。

#### 2026-11-18 指定工作树本地修复

工作树为 `/Users/gary/.codex/worktrees/admin-lifecycle-release/marvelsChat`，分支为 `codex/ui-agent-candidate-20261105`。已有改动和未跟踪文件保留。当前候选有 69 份迁移文件，最高编号 070，原有 064 空号保留。PG18 的空库迁移和带真实历史漂移的 `backend/scripts/check-migration-replay.sh` 均通过，复跑 0 新增、69 不变。

| 工单 | 本地状态与证据 |
| --- | --- |
| A01 | 后台状态、角色、密码和撤销会话提交与审计同事务，确认失败保留输入。同键重放返回原回执，实时投递复验会话。隔离 PG、实时网关与 React 浏览器账号确认通过。 |
| A02 | 注销受理与账号级联删除、清理清单同事务，旧凭据随提交失效。返回 `cleanupStatus`；对象延迟清理，逐项可恢复。隔离 PG 验证中途失败、重启续跑、旧凭据和其他账号的共享对象。 |
| A03 | Release/Product 转换记录原版本回执，事务内保存状态和审计。隔离 PG、离线重放和 React 发布确认通过。Chromium 覆盖 503、丢回执同键重试、切换版本重新确认、忙碌防重复与取消焦点恢复，页面错误为零。 |
| A04 | 好友请求创建与处理按账号对串行锁定，通知随事务提交。隔离 PG 覆盖并发请求、接受/拒绝及通知回执。 |
| A05 | 后台漫画取消、重试按当前任务版本和原请求核对，App 能读完整画格事件。定向 26 项通过，真实生图供应商待验。 |
| A06 | AI 单 claim 至多一条在途续租，失去 claim、停止或离开执行阶段后停止发起续租；媒体空闲轮询解绑监听。Worker 定向套件通过，慢续租及 50 轮空等夹具分别测得峰值 1 和剩余监听 0。 |
| A07 | 已读以所见消息为边界保留后续投递，免打扰按账号及会话排序并丢弃过期回执。群聊隔离 PG 和 RN 定向通过。 |
| A08 | 妙页任务打开对应的私有建站草稿，处理失效/无权访问和切换账号。RN 导航与权限定向通过。 |
| A09 | Android 扫码启动、绑定异常释放请求，八个 RN 弹窗接通 Android 系统返回。首次 iOS 26.5 Simulator Debug 构建通过，首次 Android SDK 缺失已解决。双端编译和模拟器实际操作见上方续验。 |
| A10 | 监控使用独立窗口去重人数，隔离 PG 验到 201 位用户、200 名排行。React Chromium 两种宽度通过切换、加载、失败重试和真实零值。 |
| A11 | 3D Web 四视图可原位读取重试，取消失败可见；RN 轮询丢弃迟到结果。Web Vitest 37 项及 Chromium Playwright 30 项通过，RN 同轮定向通过。 |
| A12 | 检索 Web 局部刷新保留输入节点、选区、IME 和焦点；账号切换回收迟到图片。13 项测试、构建和 Chromium 320/1440 验证通过。 |
| A13 | Linux PG18/pgvector 合成归档先恢复候选、核对审批版本账本，再事务换名。正常切换回退、目录可读但数据损坏、账本缺项、预备事务使切换失败，均验证原库安全；系统服务前置由停服夹具模拟。 |
| A14 | CI 四组独立 PG 套件在完整 070 数据库本地通过 48 项，零跳过。首次 Debian 下载失败时使用隔离镜像核对 Worker 探针，随后完整镜像和 Compose 复验已通过，见上方续验。原隔离启动器识别默认端口占用，临时副本改用独立端口从空库完成启停、重启及 ready 200，合成 `.env` 的 SHA-256 不变。 |
| A15 | 后台分两轮完成旧入口和旧模块清理，旧请求实现及其消费者已移除，正式 React 路由覆盖结果见上方续验。RN 十个测试可达候选保留，发布打包测试通过。 |
| A16 | 小站删除事务同时登记对象清单，排序锁协调相册加入与删除。重复请求复用记录，已删素材从关联读取隐藏，待上传键延迟处理。隔离 PG 验证移动、重复删除、其他账号、清单与使用事件。 |
| A17 | 二楼手稿使用稳定保存键。隔离 PG 验证同键并发、提交后重放、改参冲突、空正文及事件失败回滚。相册、素材、日记、搭配用真实 HTTP 路由断言事件失败时业务无写入，恢复后各一次写入。 |
| A18 | 协作相册节点分别公开授权、索引、服务失败与真实空结果状态；定向覆盖 8 类结果。 |
| A19 | 聊天相册预览按选择和关闭失效前一请求，RN 乱序回执定向通过。 |
| A20 | 隐私写入按当前账号串行，旧回执被隔离。RN 定向和隔离 PG 小站访问验证通过。 |
| A21 | 3D 四视图和模型的数据库 lease 挡掉新旧执行器争抢，过期提交不重放。隔离 PG 与运行器 12 项，含 51 个对象越页清理与续跑。 |
| A22 | 上传回执、索引任务和 run 归属原子关联，删除用迁移 070 收敛已取消的 upload run。隔离 PG 12 项，并验证旧孤立无费用 run 迁移后进入 blocked。 |
| A23 | 检索后台控制按字段版本并发更新，预算、审计与幂等回执同事务。隔离 PG 覆盖不相交修改、冲突、回滚及重放，React 浏览器通过 503、丢回执和原键重试。 |

移动端合同、设备限制与清理候选依据见[移动端复核](../reviews/2026-11-18-mobile-concurrency-and-native.md)。3D 客户端重放与 Worker 合同见[3D 提交合同](../api/avatar-3d-submissions.md)。手稿保存和恢复操作分别见[文件合同](../file-processing.md)与[恢复手册](../database-recovery-owner-guide.md)。

- 整仓 `MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh` 通过，包含 RN 127 套 1,563 项、Backend 1,157 项及 425 项环境门控跳过、Agents 59、Admin 48、Avatar Web 37、检索 Web 13。四个独立 PG CI 套件分别通过群聊 16、表情 7、AI 任务 17、3D 提交 8，均无跳过。另跑账号注销、小站删除、文件提交、四类小站创建事务 4 项及各工单专题。

发布状态仍以此前 061 / Build66 记录为准。该阶段后补的镜像、后台和设备证据见上方续验。

#### 2026-11-18 全仓审查派单

- 已盘点正式树 1,457 个文件，并检查 984 个 JS/TS 文件的语法与相对引用。离线复现了注销部分删除、产品暂停后的审计失败、Worker 续租积压与空轮询监听累积。源码定位、设备待验范围及历史证据见[全仓审查报告](../reviews/2026-11-18-project-audit-dispatch.md)。
- 正式树已完成本轮模块级源码审查，可以开始本地修复。[执行结论](../reviews/2026-11-18-project-audit-dispatch.md#执行结论)与[23 份提示词](../reviews/2026-11-18-implementation-prompts.md)记录优先级、并行边界和验收。末轮整仓退出 0；真实隔离 PG 复现 3D 双执行器提交回执丢失。真机、真实供应商及生产继续分别验收。

#### 2026-11-18 正式开发树跨端质量整理

- iOS 26.5 独立模拟器实测原生相册模块：添加照片权限下，小站和聊天图片均回执成功，DCIM 实增两张且尺寸匹配；损坏图没有新增文件。使用临时 UIKit 壳和合成图片。端到端 App 点按及实体 iPhone 验收待补。

- 第二轮补丁与后续修复均已应用到正式开发树本地。后台账号确认失败保留输入，3D Web 同标签刷新恢复，RN 主页、扫码、好友会话及搜索拒绝过期回执。最终整仓退出 0，RN 125 套 1,554 项、Backend 1,154 项通过及 412 项门控跳过、Agents 59、Admin 53、Avatar Web 34、检索 Web 13；隔离 PG18 的 Worker 与 3D 专项及真实 Chromium 验证见[第二轮源码审查](../reviews/2026-11-18-source-quality.md)。

- 第二轮针对代码自身的并发、生命周期与合同重复进行审查。3D 两端按原提交键核对，Worker 隔离异常队首，iOS 漫画保存等待真实回执，后台列表丢弃过期读取，检索 Web 使用共享状态合同。复核方式、剩余结构问题与设备验收见[第二轮源码审查](../reviews/2026-11-18-source-quality.md)。

- 本地候选修复 App 会话恢复和减少动态效果、Android 拍摄和语音、iOS 录音、后台请求合同与键盘详情、检索 Web 账号切换及注销。删除已退出小站入口的滚动组件、专属样式与测试；修正跨套件的 Worker 测试数据清理。各模块的处理依据和复核方式见[质量检查](../reviews/2026-11-18-project-quality.md)和[开发规范](../development-standards.md#模块链路与验收)。
- 整仓检查通过，RN 122 套 1,542 项，Backend 1,153 项通过、410 项默认跳过。61 项迁移回放、两组 HTTP 集成、79 项隔离 PostgreSQL 专项通过；Chromium 验证后台五类详情和检索 Web 两种宽度。下文 Build66 和生产 061 是此前发布记录。
- 本轮审查提出的后台账号事务、聊天静音和已读回执、旧后台入口及设备问题，后续结果见上方指定工作树本地修复。

#### 2026-11-18 聊天媒体配套生产061已开流，Build66正在测试

- 用户明确授权既定维护/停写备份恢复演练/061迁移/309文件候选切换及验证后开流。现行runtime为`chat-media-20261117-43bbe01`，001–061及checksum全部匹配；2026-11-18 09:40 CST开流完成。API/双Worker同源、active/running零重启，AI真实子进程poll及AI/media心跳推进；备份timer已恢复，原Nginx/env保持字节一致，维护marker已移除。
- 原v2隔离演练已提交061，但`name[]`与JS数组类型比较误判触发器，生产门禁正确停止在旧060并保留维护。v3改为JSON聚合，精确校验不放宽；补严格原回执验证与独立rehearse/resume命令，Python33/JS6和独立审查通过。原79张表数据/序列/权限/schema不变、两新表为空、隔离PG18已停止；生产单事务061、独立只读validate、open均通过。原失败证据保留。
- 公网health/ready/agents/admin200，公开目录9项，漫画0.1.6/UI Agent0.1.0保持published；未认证custom-stickers/me401，共享路由边界保持。registry/release/product及用户授权完整指纹不变。没有模型调用、测试业务写入、Agent发布或代用户授权。
- Build66已由Organizer成功上传，实屏/官方日志/元数据均确认1.0(66)、09:20 Uploaded with warnings、errors为空；实际分发重签名严格验证通过。90725为未来SDK要求，既有框架dSYM缺失限制保留。用户处理后，App Store Connect实读Build66为「正在测试」，群组栏列出内部及外部两个 `yunzhi` 组。Mac发现配对iPhone 14 Pro，读取妙讯版本时设备锁屏，真机安装和功能验收仍待核实。同期公网ready为200、Agent目录9项，漫画0.1.6及UI Agent0.1.0仍为published。
- 本轮更新部署与验收文档，未新提交/推送，保留全部既有修改。完整证据和剩余项见[本次部署与上传](../reviews/2026-11-18-chat-media-production-build66.md)。新鲜`MIAOXUN_DOTENV_ENABLED=false ./scripts/check-repository.sh`退出0：RN122套/1534项、Backend1153通过/410项PG环境门控跳过、Agents59、Admin52、avatar-web29、检索Web4；格式/lint/类型/构建及`git diff --check`通过。410项默认跳过不计PG通过；本次PG18停写恢复/061升级与生产验证另有实际回执。
