# 妙讯 Build 70 反馈与全项目复核

2026-11-25，正式工作树 `main` 基线 `eae185f` 加本地候选。Build 70 使用生产 071 合同，本地候选已经迁移到 082。功能入口按后端返回的能力显示，真机测试需注明使用哪个包和服务。沿用妙讯配色、气泡单层结构、全屏页面返回和妙页瀑布。

11 月 26 日完成第一阶段聊天核心操作的实现和复验。气泡、菜单、单条与多条删除、转发和发图的最新结果见[当前交接](../handoffs/CURRENT.md#2026-11-26-聊天核心操作续修)。

## 移动端改动

| 场景 | 当前问题与处理 | 验收依据 |
| --- | --- | --- |
| 妙页长按与讯页长按 | 语音启动和选中震动原先使用不同路径，滑动与抬手也可能使用不同坐标。统一在展开时触发一次震动，用同一根手指的原生坐标处理移动和抬手。多指取消，移入、滑出和返回按当前选中状态反馈。仍按妙页的管家、键盘和瀑布各自执行。 | 单指短按、进入、滑出、返回、抬手、多指、失去焦点和减弱动态效果分别验。实际震动强度和一致性在真机判断。 [快捷入口](../../MiaoxunRN/src/features/agents/VoiceShortcutDock.tsx) |
| 二楼下拉和上滑 | 下拉入口的最低距离从 140 调至 168pt，保留列表顶部、方向和取消判断。二楼内容到边后上滑跟手，短滑恢复，跨阈值后从当前帧完成退出。小屏大字号的工具卡会增宽增高，标签完整且可横滑。下拉入场仍是列表退场后挂载二楼，可继续做同一进度的交互过渡。 | 分别从列表顶部、中途滚到顶、屏幕两边及二楼内容末端开始，录屏对比开头和结束。普通和辅助功能大字号已在 iPhone SE 模拟器复验。 [手势判断](../../MiaoxunRN/src/shared/gestures/secondFloorGesture.ts) · [二楼](../../MiaoxunRN/src/features/second-floor/SecondFloorScreen.tsx) |
| 讯页左右滑 | 会话左滑露出操作，右滑只收起已展开的一行。短快划需要达到 30pt，正常滑动提交距离 48pt，斜滑、纵向滚动和多指取消按相同方向条件判断。点击已展开的会话先收起。系统边缘返回仍由平台处理。服务端按账号管理会话偏好，关闭菜单零写入。 | 单指左右滑与滚动分开验，检查窄屏、手势导航、置顶、标未读和取消。 [讯页](../../MiaoxunRN/src/features/messages/ThreadListScreen.tsx) |
| 气泡和长按菜单 | 普通文字气泡在原对齐方向上缩到最多 86% 行宽，减少边距，保留 44pt 触控高度；媒体和 Agent 富内容沿用各自布局。长按经「妙讯工具 → 更多」仍进入横栏。额外操作展开为可换行的网格，大字号减少列数，返回键位固定，空间很低时使用紧凑横栏。菜单逐项依据消息类型、状态及权限，取消零写入。 | 覆盖短句、长文、引用、图片、语音、文件、失败、权限及 320–430pt。键盘打开时核对位置、手势取消和大字号读屏。 [气泡](../../MiaoxunRN/src/features/messages/ChatMessageItem.tsx) · [菜单](../../MiaoxunRN/src/features/messages/ChatMessageMenu.tsx) |
| 聊天加号与图片 | 私聊、群聊和 Agent 复用四列网格。通用工具按妙猜猜、相册、拍摄、文件同序，其余按实际能力展示。Agent 保留可得到文本的定位，移除未接入的联系人、任务、文件库入口。Android 返回先关闭当前工具面板。普通会话的系统拍摄和相册选图都先进妙讯发送预览，确认才上传。 | 测相机拒绝、重拍、系统取消、App 取消、图片顺序和独立说明、上传中止、发送失败原键重试。长按保存需查询系统实际图片。 [加号网格](../../MiaoxunRN/src/features/messages/ChatComposerPanels.tsx) · [发图确认](../../MiaoxunRN/src/features/messages/ChatAttachmentReview.tsx) |
| 录音与语音转文字 | 私聊和群聊用音频模式，录音开始、上滑取消、左滑锁定各自反馈。录音区显示状态、时长和可执行提示，试听、丢弃、发送独立于文字输入框。Agent 长按是转文字，临时识别内容在单独区域显示，结束后可编辑并用独立按钮发送。 | 测授权、忙碌、短按、持按、取消、锁定、切后台、播放打断和重复提交。取消零上传；语音确认调用原附件上传和消息 API，失败保留原草稿和幂等键。Agent 仅发送用户确认的文本。 [录音](../../MiaoxunRN/src/features/messages/ChatVoiceInput.tsx) · [输入器](../../MiaoxunRN/src/features/messages/ChatComposer.tsx) |
| 聊天设置和通知 | 聊天设置已有全屏页、免打扰、找聊天记录、好友主页、群资料和群成员；群设置还含公告和退出。待把资料、查找与共享媒体、提醒、记录管理按用途排列，破坏性操作保持确认。系统设置纠正静态「开启」为「系统推送暂未接入」，站内通知仍可在讯页查看。 | 验普通好友、群主、管理员、成员、已退群的显隐、返回、读屏焦点及失败状态，区分系统通知和站内通知。 [聊天设置](../../MiaoxunRN/src/features/messages/ThreadSettingsSheet.tsx) · [系统设置](../../MiaoxunRN/src/features/settings/SettingsScreen.tsx) |

## 开源参考

- 唐僧叨叨 iOS 根据内容尺寸加边距计算气泡，并用同一渲染面放置正文。其菜单根据气泡位置对齐，外部点按退出。妙讯据此区分普通文字、媒体与富内容几何，保留自己的消息对齐和操作分层。 [气泡](https://github.com/TangSengDaoDao/TangSengDaoDaoiOS/blob/6913a3b320f6b278676ac22e4a45e416b64cb56f/Modules/WuKongBase/WuKongBase/Classes/Sections/Conversation/Cell/WKMessageCell.m) · [客户端仓库](https://github.com/TangSengDaoDao/TangSengDaoDaoiOS)
- Signal iOS 把附件动作统一放在附件键盘，对相机和相册使用共同的媒体审阅流，并区分实际录音开始、发送和停留草稿。妙讯复用布局原则和状态边界，保留自己的多图权限规则和发送确认。 [附件键盘](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/src/ViewControllers/Attachment%20Keyboard/AttachmentKeyboard.swift#L22-L82) · [媒体审阅](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/src/ViewControllers/Photos/SendMediaNavigationController.swift#L205-L244) · [录音](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/ConversationView/ConversationViewController%2BVoiceMessage.swift#L46-L101)
- Element X Android 依据事件种类、状态、发送者和权限生成操作列表；妙讯沿用同样的判断维度，额外操作保持贴着原消息。Telegram 的附件布局也保留原图选择及预览发送阶段。 [动作规则](https://github.com/element-hq/element-x-android/blob/bad5a42d71b8557936b1861e59b07ad9a6d12c96/features/messages/impl/src/main/kotlin/io/element/android/features/messages/impl/actionlist/ActionListPresenter.kt#L180) · [Telegram 选图](https://github.com/DrKLO/Telegram/blob/21f7d109da6ab3506c9e9577f98c6a38771ab335/TMessagesProj/src/main/java/org/telegram/ui/Components/ChatAttachAlertPhotoLayout.java#L2132)
- React Native Gesture Handler 长按可指定最大位移和手指数。React Navigation 的卡片用同一手势进度驱动手指拖动和收尾。适用于妙页多指取消及二楼跟手退出，后续可用同一思路做二楼入场。 [长按](https://github.com/software-mansion/react-native-gesture-handler/blob/main/packages/react-native-gesture-handler/src/handlers/gestures/longPressGesture.ts) · [页转场](https://github.com/react-navigation/react-navigation/blob/main/packages/stack/src/views/Stack/Card.tsx)
- Signal 将共享媒体、群成员和群管理分组，破坏性操作在页面末尾。唐僧叨叨在会话内确认清空记录。妙讯下一版可把头像和成员、提醒、查找与共享媒体、记录管理按用途组织，用户从任一二级入口返回时保留原聊天位置。 [Signal 会话设置](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/src/ViewControllers/ThreadSettings/ConversationSettingsViewController%2BContents.swift#L29-L90) · [唐僧叨叨会话设置](https://github.com/TangSengDaoDao/TangSengDaoDaoiOS/blob/6913a3b320f6b278676ac22e4a45e416b64cb56f/Modules/WuKongBase/WuKongBase/Classes/Sections/ConversationSetting/WKConversationPersonSettingVC.m#L219-L240)

## 全项目范围与收敛结果

| 模块 | 已复核结果和待处理事项 |
| --- | --- |
| RN 与原生 | `MessagesScreen` 同时处理时间线、键盘、发送、菜单、媒体、历史和 Agent，约 4,470 行。先量草稿编辑与实时新消息时的渲染，再提取有独立生命周期的时间线和发送预览。相机、相册、麦克风、定位和触感通过原生薄层，保持业务逻辑在 RN。移除 32 个零引用的历史聊天样式和三个不可操作的权限占位行。 |
| API、PostgreSQL 和实时服务 | 修复管理撤回在历史读取中丢失类型。窗口化 bootstrap、历史翻页和较旧消息的同步修正保留管理撤回标识，仍剔除被撤正文、附件和执行人。普通聊天支持按游标读取。输入状态和批量删除已在 082 隔离库实测，群送达和群成员已读披露仍待实现。`/api/app/sync` 仍会加载小站上下文和所有会话再过滤，注册 Agent 时也有目录写入。先记录调用次数、SQL 耗时与返回字节，再缩小读取和写入范围。旧客户端保留其所需合同。 [同步路由](../../backend/src/routes/app-routes.js) · [历史序列化](../../backend/src/chat-message-history.js) · [输入状态](../api/chat-typing.md) |
| 运营后台 | 正式 React 路由直接挂载 Agent 版本和产品页面。删除闲置的页面分派、两个布局组件及独占 CSS，以及后端三个无调用的旧账户创建/管理员列表/事件列表函数。漫画任务的「部分成功」现在可以筛选，任务列表、详情、事件流和监控使用同一状态；管理接口继续校验 `tasks:read`。任务确认缺少原版本回传，可能在确认期间对变动后的任务提交，需与并发状态一起修复。 [后台页面绑定](../../admin/src/ResourcesPage.jsx) · [任务状态操作](../../backend/src/admin-operations-repository.js) |
| Agent、Worker 和文件 | 动态 Agent 注册、权限、任务和 Worker 是独立边界。视频能力已有脚本和镜头表，成片待接；文件摘要支持 UTF-8 文本，PDF、DOCX 和 OCR 需分别接入。漫画已有真实供应商适配器和历史单次授权证据，实际环境仍受模型、权限、队列、Worker、存储配置约束。站内通知已接入数据库，系统推送及外部通知待接。先用隔离 Worker 与替身测取消、部分成功、撤权及未知结果。 [Worker](../../backend/src/ai-task-worker.js) · [就绪判定](../../backend/src/agent-readiness-service.js) |
| 3D Web、媒体检索与 shared | 3D 工作台和 RN 内嵌查看器均有实际入口，CI 同时构建并核对内嵌文件。媒体检索 Web 共享 API 合同，RN 还有限定版本、消耗与方法的校验。先对同一批成功、失败、未知计费和越界数据建立符号一致的合同测试，再合并真正相同的校验。 [独立 Web 构建](../../avatar-web/package.json) · [媒体合同](../../shared/media-retrieval-public-contract.js) |
| 部署、CI 和文档 | 现有就绪探针已分别覆盖 DB 及两个 Worker。远端 Repository Quality 运行 45349429310 的 10 项通过，对应 `eae185f`；本地累计候选包括批量删除和输入状态的 CI 矩阵增项。旧对标文档中的基线段落注明时点，以本次记录和现行合同决定后续。保留工作树、迁移、缓存和历史证据。 [CI](https://github.com/wangruoshi1991/marvelsChat/actions/runs/45349429310) |

## 后续执行顺序

1. **统一最常用的聊天操作。** 用同一隔离会话和长历史，记录短句、长文、回复、多图、语音、文件和失败气泡的布局。短消息随内容收缩，长文按可用宽度换行，回复和气泡共享对齐，图片保持比例；验证横栏在键盘、大字号和靠底部的消息上可打开且不跳位。核对快速回复、单条或多条删除、转发、重试和系统返回的步骤，取消后回到原消息。发图补逐张取消、删除、重拍、失败重试、系统保存和弱网断点。用独立 Release 在 iPhone 14 Pro 和获授权的 Android 复验触感、读屏、键盘、列表帧耗时和音频路由；设备不可用时继续先修源码可复现的问题。
2. **完成二楼入场、普通聊天位置及聊天设置。** 二楼入场把列表和二楼过渡交给同一拖动进度，取消回位；在实际滚动边缘复验左右滑与竖滑冲突。普通聊天位置使用 `POST /api/threads/:threadId/attachments` 暂存坐标，再由 `POST /api/threads/:threadId/messages` 确认发送。后端校验本人会话和在群成员，使用现有 PostgreSQL 附件和消息表。补系统定位授权、预览、收件位置卡、失败重试、转发、旧客户端显示。确认前零写入，接收方只读卡片时不申请定位。联系人名片和任务引用各自核对分享权限。设置将聊天资料、提醒、查找与共享媒体、记录管理分组，用现有会话偏好与权限接口，切换失败可见，清空记录和退群各自确认。
3. **收口配套发布与运行链。** 从生产已核对的 071 合同到 082 演练升级、校验、备份与回滚，隔离对照旧客户端和候选。补管理员任务按 revision 确认的 409 和同键回执重放，优化 sync 的读取边界，以及媒体临时副本和失败发件的归属。用长历史与重连的性能数据决定 RN 拆分，先抽取独立的时间线、发图和历史状态，再复验聊天入口和返回。生产部署、TestFlight 与真实供应商分别在对应阶段验证。
4. **按产品范围补跨端能力。** 群送达、公开已读、APNs/FCM、合规异网 TURN 和锁屏/后台通话分别定义权限、通知隐私、多端、错误与取消。PDF/DOCX、OCR、视频成片以及漫画运行可用性按各自的输入、确认、Worker、成本和结果验收，保留现有真实状态。
