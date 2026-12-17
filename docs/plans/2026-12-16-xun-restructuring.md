# 讯页从会话列表到管家首页的迁移评估

2026-12-16 · 基线 `57b4509` · [ConversationSecondFloor.swift](https://github.com/wangruoshi1991/meowchat/blob/aee4c3aa960911ce2a4859e7bc6027b508482367/iOS/MeowChat/ConversationSecondFloor.swift) · [三页映射](2026-12-16-three-tab-design-mapping.md)

## 产品决定与入口

当前「讯」进入会话列表，向下拉出个人工具。原型的「讯」先打开管家，再叠加「对话／任务」。切换需要先保证普通私聊、群聊和任务始终可达。建议先统一工具入口和返回语义，验证通知与未读，再决定是否改变启动页。

未来从冷启动进「讯」时，优先处理有效外链、通知或待审批对象。普通启动才考虑管家首页。管家未发布、无授权、加载中或失败时直接开放列表与任务，并提供明确的管家状态和重试。标题区常驻可点击的会话入口和未读数，手势关闭或使用读屏时同样可用。

## 文件与状态归属

以下路径相对 `MiaoxunRN/src/`。

| 位置 | 现有职责与拟议调整 | 主要回归风险 |
| --- | --- | --- |
| `AppNavigator.tsx`、`app/navigation/routes.ts`、`app/navigation/messagesRoutes.tsx` | 保留现有 Root、Chat、Butler 的参数和消息定位。根内管家复用聊天组合，明确根内展示和压栈展示的唯一所有者 | 复建管家、双重返回、错误的状态栏色 |
| `app/appUIStores.ts`、`app/navigation/useRootTabs.tsx`、`renderRootTabs.tsx` | 将会话层的关闭、预览、打开、关闭中与工具的 secondFloorTool 分开。按账号保留筛选段和滚动锚点，传递展开状态给 BottomBar | 返回原位、切栏清理、切号串数据 |
| `features/messages/ThreadListScreen.tsx`、`thread-list/ThreadListView.ios.tsx` | 复用列表摘要、置顶、静音、未读与动作分发。将现有 chat、tasks 分段放进覆盖层，独立 notice 继续可达 | 手势竞争、断连重试、转场中更新与长列表滚动 |
| `features/messages/chat/ChatScreen.tsx`、`useChatReceipts.ts`、`useChatScroll.ts`、`features/messages/timeline/receiptVisibility.ts` | 管家被覆盖时同步挂起已读、输入、读屏焦点和语音。只由可交互且首帧定位完毕的前台页更新已读 | 隐藏页面误读、复用上个账号的可见序号、重复回执 |
| `app/navigation/useMessageNavigation.ts`、`app/navigation/useExternalLink.ts`、`app/navigation/useNavigationLifecycle.ts` | 保留目标线程、消息锚点及来源。搜索、群公告与审批直达目标，退出先回相应来源段，再收起列表 | 失效会话、重复导航、返回错误页面 |
| `features/second-floor/SecondFloorEntranceLayer.tsx`、`SecondFloorScreen.tsx`、`useSecondFloorExitGesture.ts` | 复用预览进度及减动机制。六项工具、设置和权限沿用我页调用路径，过渡期保留旧入口 | 编辑中退出、手势冲突、工具的滚动位置及草稿丢失 |

## 偏好迁移

1. 盘点 `models/uiPreferences.ts`、`features/ui/uiPreferences.ts`、`uiPreferenceDiff.ts` 与服务端动作白名单。记录 revision、手势是否启用、方向、距离、速度、动画时长。旧 `messages.pullToSecondFloor` 的动作是打开工具；新入口需要独立动作标识及明确版本。已关闭的手势继续提供点按入口，旧方向仅在目标和冲突规则一致时复用。
2. `secondFloor.swipeToExit` 继续服务工具面板。新会话层单独验证上滑关闭、点按返回及读屏退出。只在列表滚动到对应边界后接管纵向拖动；左滑行、系统边缘返回、输入区和弹层优先。取消预览还原原焦点与滚动锚点。
3. 保留 `messages` 下的 threadList、taskInbox、hiddenModules、moduleOrder、buttonSlots、rowGap、cardRadius、字号及密度。工具的可见性与排序继续按 `secondFloor` 读取。预览、确认、撤销、恢复默认和旧客户端并存时使用原版本的解释规则，保留按版本回退能力。
4. 任务来源沿用任务收件箱、入群审批和通知，按服务端可访问的对象展示。消息正文中的关键词无法证明任务已创建。历史私聊、群聊、Agent 与消息 ID 继续沿用原值。

## 上线前的回归顺序

- 先测开合状态。拖动开始前绑定当前管家回执作用域，覆盖时调用 `suspendReceipts`，取消或关闭完成后只对原作用域配对 `resumeReceipts`。嵌套弹层、后台及切号仍需重新判断可见性。用请求计数核对覆盖期间零已读、恢复后仅推进到实际可见序号。
- 复验冷启动和登录恢复、深链直达、通知去重、审批详情、撤回权限、无管家与弱网重连。切号后确认旧头像、未读数、草稿和定位锚点已隔离。
- 覆盖输入法、草稿、附件、引用、消息搜索、慢拖取消、左滑行、置顶重排、VoiceOver、大字号、减动及来电。返回列表核对稳定 ID 和屏幕偏移，再返回原对话。
- 固定同一设备和数据量，分别记录 RN 与原生候选在展开、收回、中断和聊天返回时的帧、内存及存活实例。任一回执、导航或权限异常时保留列表首页及原偏好解释，并按复现路径定位。
