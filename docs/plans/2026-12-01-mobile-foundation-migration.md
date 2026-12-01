# 妙讯移动端基础架构迁移计划

日期：2026-12-01。状态：计划，未实施，未提交。适用于 `MiaoxunRN/`。

## 1. 目的与边界

- 目标：让现有设计跑得顺。页面跟手、转场原生、键盘可交互、长列表不掉帧、遮罩层不打断通话控件。实现路径是替换底层运行机制，不改页面设计。
- 不改页面设计：颜色、字号、间距、圆角、图标、文案、手势阈值和动效时长保持现值。迁移中如果某个原生组件做不到原设计，保留自定义实现，不用原生外观替代。
- 每个阶段单独成一组提交、单独构建、单独验收，可以单独回滚。阶段之间不留长期双实现。
- 不涉及生产部署、付费模型调用或 TestFlight 上传。真正实施时，每个阶段按 AGENTS 的要求另行授权和验证。
- 不阻塞当前发布线：`docs/handoffs/CURRENT.md` 记录的 Build 73 流程（聊天安全区补丁、真机验收）和之后的 TestFlight 补丁照常在 `main` 上进行。迁移在单独分支上做，每个阶段只在两次发布之间合入 `main`，不和发布补丁混在同一个构建里。唯一可能需要随补丁一起出的是第 7.1 节的最小 UIScene 修复（P1a），它不依赖迁移的其他部分，是否随补丁出由用户决定。

### 1.1 本计划依据的源码

- 依据 `main` 的 `942f16a`（与正式工作树同一提交）。下文数字都在该提交上重新统计。
- 发起这次审查的会话读的是 `~/Desktop/myproject/marvelsChat`。那里检出的是 `feature/redesign-by-prototype`，停在 `ca9925d`（10 月 29 日），比 `main` 落后 45 个提交，另有 376 项未提交改动。所以原审查里的部分数字和这里不同，例如 `App.tsx` 是 1,833 行对 2,805 行，`MessagesScreen.tsx` 是 1,288 行对 5,021 行，聊天列表的 `initialNumToRender` 现在是 12/17，已经不是全部消息。
- 原型重设计改动和本迁移会改到同一批文件。哪个先合入 `main`，需要用户先定（见第 9 节）。

## 2. 现状（`942f16a` 实测）

| 方面 | 现状 | 影响 |
| --- | --- | --- |
| 规模 | `src/` 下 344 个 TS/TSX 文件，约 99,300 行 | 只能分阶段迁 |
| 运行时 | RN 0.87.1 bare，React 19.2.3，New Architecture 和 Hermes 已开启，iOS 最低 15.1，Android minSdk 24 / targetSdk 36。原生依赖含 `react-native-webrtc` 155.0.1（一对一语音通话，带本地补丁 `patches/react-native-webrtc+155.0.1.patch`）、react-native-video、react-native-webview、react-native-image-picker、react-native-keychain、react-native-svg（带补丁） | 满足 Reanimated 4、FlashList v2、React Navigation 8 的架构前提。每次升级 RN 都要重打两个补丁 |
| iOS 生命周期 | `AppDelegate.swift` 自建 `UIWindow(frame: UIScreen.main.bounds)`，`Info.plist` 没有 `UIApplicationSceneManifest`，也没有 SceneDelegate | 用 iOS 27 SDK 构建的 App 在 iOS 27 上会启动失败（见第 7.1 节）。Build 73 正是用 iPhoneOS 27.2 SDK 归档的 |
| 导航 | 没有导航库。`App.tsx` 2,805 行、42 处 `useState`。根页签靠状态切换。`ModalRoute` 有 12 个取值，由 `app/AppModals.tsx` 渲染。另有 `isPostComposerOpen`、`requestComposerOpen`、`miaoTask`、`agentWorkspace`、`secondFloorOpen` 等状态各自充当路由 | 没有原生 push/pop。聊天页的 iOS 返回手势靠 `shared/gestures/useIOSBackGesture.ts` 在 24pt 边缘区用 PanResponder 模拟 |
| RN `<Modal>` | 源码里 `<Modal` 出现 33 次，其中 2 次是 `useState<ModalRoute>` 的类型参数，实际是 19 个文件里的 31 个 `<Modal>` 组件。聊天页本身也是全屏 `<Modal>`（`features/messages/ChatPageModal.tsx`） | iOS 原生 Modal 会盖住根视图，所以通话浮条、通话面板和 toast 要在每个 Modal 里各渲染一份（`App.tsx` 里的 `callOverlay` / `callHost`） |
| 手势与动画 | 13 个文件用 PanResponder（共 124 处引用），20 个文件用核心 `Animated`。`useNativeDriver: true` 有 26 处。`features/station/StationHeader.tsx` 插值 `minHeight`、`height`、`width`、`padding`、`fontSize`，这些属性不能走原生驱动 | 手势和跟手动画都在 JS 线程算，JS 一忙就掉帧。Android 另有原生 `SecondFloorTouchSurface` 补 ScrollView 抢走的触摸流 |
| 键盘 | `KeyboardAvoidingView` 出现 34 次，分布在 10 个文件。聊天页在 `MessagesScreen.tsx` 里手动订阅 21 次 `Keyboard` 事件 | 键盘动画和布局不同步，没有交互式下拉收起键盘 |
| 列表 | 67 处 `<ScrollView>`，11 个文件用 `FlatList`/`SectionList`。聊天时间线是非倒置 `FlatList` 加 `maintainVisibleContentPosition`，分页保位已经在 11 月修过多轮 | 会话列表、任务流和小站列表没有回收复用 |
| 弹窗 | 45 处 `Alert.alert`，集中在小站（`useStationPostComposer.ts` 7 处） | 调用点直接依赖系统弹窗，以后设计换成自定义确认框时要逐个改 |
| 主题 | `shared/theme.ts` 加 `v6Palette.ts`、`xunPalette.ts`、`workspacePalette.ts`。`App.tsx` 按页签和二楼状态挑选调色板。`isV6Palette` / `isXunPalette` 靠比对颜色值判断当前主题，共 104 处调用。63 个文件里有 310 个不同的十六进制色、46 个不同的 rgba，字号 28 种，`shared/styles.ts` 749 行 | 调色板一改，判断就可能失效。没有主题类型可以防止拼错 |
| 数据 | `features/session/useMiaoxunSession.ts` 1,972 行、53 处 `useState`，内含多组修订号 ref。`setTimeout(poll` 共 12 处、分布在 9 个文件：任务、工作区、漫画、消息预览等 7 个文件在页面活跃且 App 在前台时每 3 秒轮询，`useAvatar3d.ts`、`useAvatar3dWorkflow.ts` 按 3D 任务状态变延迟轮询。`useRealtimeChannel.ts` 的 WebSocket 处理消息、会话管理、通知、关系、在线和输入状态，后端没有任务或工作区事件 | 有实时通道也照样轮询。服务端状态散在各个 hook 里，各自去重、各自防旧响应 |
| 图片 | 44 处 RN `<Image>`。私有图片用 `headers: { Authorization }` 加载 | 没有统一缓存策略、占位和淡入，也没有在退出登录时清理缓存 |
| 原生模块 | iOS 有 11 个 legacy bridge 模块（`RCT_EXTERN_MODULE`），其中 `QRCodeScannerModule.swift` 一个文件放了 Config、QR、Location、Speech 四个类。Android 对应模块在 `android/app/src/main/java/com/wangruoshi/miaoxun/`，另有 `SecondFloorTouchSurface` 原生视图 | 目前经 interop 层在 New Architecture 下运行。没有类型化接口，也没有统一测试入口 |
| 3D 头像 | `features/station/Avatar3DViewer.tsx` 用 WebView 加载内嵌的 `avatar-viewer.html`，舞台随小站头部折叠改尺寸，注释要求 WebView 不重载 | 页面冻结、卸载和手势竞争都可能影响它 |
| 测试 | Jest 162 套，配合 react-test-renderer。`jest.setup.js` 手写 mock 6 个原生库 | 新增运行时库都需要配 mock |

## 3. 目标技术栈

版本按 2026-12-01 各项目官方文档核对。实施当天还要用 `npm view <包> peerDependencies` 和各库的兼容表再查一次，再锁定版本。

| 层 | 选择 | 版本基线 | 理由 | 本轮不选 |
| --- | --- | --- | --- | --- |
| RN 运行时 | 升级到 RN 0.88.x | 0.88 于 2026-10-19 发布，官方说明无破坏性变更，加入了 SceneDelegate 支持 | iOS 27 SDK 要求 UIScene 生命周期，0.87 的 `RCTReactNativeFactory` 没有 scene 入口。Expo SDK 58 也基于 0.88 | 停在 0.87 |
| Expo 模块 | 在 bare 工程里用 `npx install-expo-modules` 引入 `expo`，对应 Expo SDK 58。CNG（`expo prebuild` 托管原生目录）放到最后，可选 | SDK 58 于 2026-10-15 发布，含 RN 0.88，用 `ExpoAppSceneDelegate` 提供 scene 支持 | 能直接用 expo-image、expo-haptics、expo-document-picker、expo-location 和 Expo Modules API。Expo Modules API 也用来把自有原生模块改写成有类型的接口 | 现在就上 CNG：11 个自有 iOS 模块、Android 扫码 Activity 和 `SecondFloorTouchSurface` 都要先改成本地 Expo 模块或 config plugin，CNG 才能接管原生目录 |
| 导航 | `@react-navigation/native` 7 + `@react-navigation/native-stack`，底层 `react-native-screens` 4.x。根页签保留现有 `BottomBar`，用 JS 页签容器 | v7 为稳定版。v8 仍是预发布，要求 RN ≥ 0.86、screens ≥ 4.30、safe-area-context ≥ 5.5；本计划完成后都满足，v8 稳定后再升 | iOS 用 `UINavigationController`、Android 用 Fragment，转场和边缘返回由系统处理。iOS 的 `pageSheet` / `formSheet` 由原生 sheet 呈现 | Expo Router：要按文件路由重排 344 个源码文件，而现有路由依赖运行时对象和账号归属，不依赖 URL；SDK 58 的 Router 已不再沿用大部分 React Navigation API。原生 tab bar：会改变 89pt 自定义底栏的设计 |
| 动画 | `react-native-reanimated` 4.x + `react-native-worklets` | RN 0.88 需 Reanimated ≥ 4.7，配 worklets 0.13 / 0.14 / 0.15 对应 4.7 / 4.8 / 4.9。只支持 New Architecture | 动画和手势回调在 UI 线程运行，JS 忙时不掉帧。可以按帧驱动布局属性，原 `StationHeader` 的尺寸动画可以平移过去 | 继续用核心 `Animated` 写手势驱动的动画 |
| 手势 | `react-native-gesture-handler` 3.x | 2.x 支持到 RN 0.87 为止，0.88 需要 3.x，每个版本支持最近三个 RN 小版本 | 手势识别在原生侧完成，能和 ScrollView、原生返回手势、WebView 声明同时识别或互斥，可以替代 Android 的 `SecondFloorTouchSurface` | PanResponder |
| 键盘 | `react-native-keyboard-controller` 1.2x | 1.18+ 支持 RN 0.81+ Fabric，最新 1.24 | 逐帧拿到键盘位置，支持交互式收起，提供聊天用的 `KeyboardChatScrollView` 和 `KeyboardStickyView` | 核心 `KeyboardAvoidingView`、手动订阅 `Keyboard` 事件 |
| 列表 | `@shopify/flash-list` v2，先用于会话列表、任务流、小站列表、成员选择器 | v2 只支持 New Architecture，不再需要预估尺寸 | 视图回收，长列表内存和首屏时间更稳 | 先迁聊天时间线：v2 用 `maintainVisibleContentPosition.startRenderingFromBottom` 替代 `inverted`，官方仓库仍有分页保位问题（issue #1844、#1872），聊天时间线留到专项实测之后 |
| 图片 | `expo-image` | 随 SDK 58 | 支持 `headers`、内存/磁盘缓存策略、`placeholder`、`transition`，解码不占主线程 | 继续用 RN `Image` 加载私有图 |
| 底部面板 | 标准面板用 native-stack 的 `pageSheet` / `formSheet`；设计专属面板用仓库内一个基于 Reanimated + Gesture Handler 的 `Sheet` 组件，挂在统一的遮罩层宿主里 | — | 现有设置、资料编辑已经是 `pageSheet`，换成原生 sheet 外观不变。消息操作、会话操作、删除确认等形状特殊，自己实现更容易对齐设计 | `@gorhom/bottom-sheet`：官方文档仍写 Reanimated v1–3，社区报告 v4 下有触摸失效和挂载不可见的问题（issue #2600、#2721）。`react-native-true-sheet` 已适配 UIScene，可以在 P6 里试做对比 |
| 服务端状态 | `@tanstack/react-query` v5 | v5 为当前主版本，React Native 下用 `focusManager` 接 `AppState`，用 `onlineManager` 接网络状态 | 缓存、去重、取消、重试和失效统一处理，取代各 hook 里手写的代次 ref | 自写缓存层 |
| 客户端状态 | `zustand` v5，小 store 按领域拆（会话身份、草稿、通话浮条位置、二楼状态） | — | 选择器订阅，改一个字段不会重渲染整棵树 | Redux：对当前规模来说样板太多 |
| 实时 | 保留 `useRealtimeChannel.ts` 的 WebSocket，事件写入 Query 缓存或使其失效。后端补 `tasks.changed`、`workspaces.changed` 事件 | 后端目前只发消息、会话、通知、关系、在线和输入事件 | 连接正常时停止 3 秒轮询，断线时退回轮询 | 只在前端加开关关掉轮询 |
| 主题 | `ThemeProvider` + 有类型的 token（`scheme`、颜色角色、字号、间距、圆角、阴影），token 值从现有调色板原样导出 | — | 用 `theme.scheme === 'xun'` 取代颜色比对，加 lint 规则禁止新增散落的十六进制色 | 这一轮不合并、不改动任何颜色或字号的取值 |

## 4. 原生与自定义 UI 的分工规则

判断顺序：先看设计有没有规定外形或动效。没有规定，或者规定的就是系统样式，用原生。设计有专属外形或动效，用自定义，但必须满足下面的自定义约束。

**用原生（系统组件或 react-native-screens）**

- 页面层级：push/pop 转场、iOS 边缘返回、Android 系统返回和预测式返回，全部交给 native-stack。不再用 `<Modal>` 承载整页，也不再用 PanResponder 模拟返回。
- 标准面板：现在已经是 `pageSheet` 的设置、注销、小站位置、资料编辑，改为 native-stack 的 `presentation: 'pageSheet'`，保留 `allowSwipeDismissal={false}` 对应的 `gestureEnabled: false`。
- 系统能力：相机权限、系统相册与文件选择、分享、地图跳转、触感、文字输入和键盘本身。
- 权限说明和系统级错误：沿用 `Alert`。但调用点只经过新的 `confirm()` / `notify()` 接口（P6），等设计给出自定义确认框时只换一处实现。

**用自定义（Reanimated + Gesture Handler）**

- 设计里专属的动效与手势：二楼下拉进入和上滑退出、妙页卡片手势、妙页语音按钮长按滑选菜单、讯页会话行左滑操作、小站头部折叠、消息气泡旁的横向工具栏、启动文字动画、通话浮钮拖动、图片查看器的翻页缩放和下滑关闭。
- 形状特殊的面板：消息操作、会话操作、删除确认、群置顶、转发等。统一使用 P6 的 `Sheet`，挂在根部遮罩层宿主。

**自定义实现必须满足**

1. 跟手的值是 shared value，手势回调是 worklet，跑在 UI 线程。只有手势结束后的业务动作（发送、返回、打开二楼）通过 `runOnJS` / `scheduleOnRN` 回到 JS。
2. 动画可以中途打断，从当前帧接着走，不跳回起点。
3. 阈值和时长沿用现有常量（例如二楼 168pt / 128pt / 160pt、会话行 48pt 与快甩 30pt、长按 400ms），常量集中在一个文件里，并保留现有单元测试。
4. 系统减弱动态效果开启时走现有降级路径（`useReduceMotion`）。
5. 每个手势都有等价的无障碍动作，读屏时可以完成同样的操作。
6. 尽量用 `transform` 和 `opacity` 做动画。确实要按帧改布局属性时（小站头部），在 Reanimated 里做，并在真机上量过掉帧再合入。
7. 遮罩类界面挂在一个根宿主里（iOS 用 `FullWindowOverlay`），不在页面内部嵌套 `<Modal>`。

**禁止在新代码里使用**：PanResponder、手势驱动的核心 `Animated`、整页 `<Modal>`、核心 `KeyboardAvoidingView`、手动订阅 `Keyboard` 事件做布局、`isV6Palette` / `isXunPalette` 这类颜色比对。每个阶段合入时，用 ESLint `no-restricted-imports` / `no-restricted-syntax` 把已迁完的目录锁住，防止回退。

## 5. 每个阶段共用的验证与回滚

- **基线对照**：P0 采集的掉帧数据和 33 个设计状态截图（`docs/design-state-checklist.md`）是每个阶段的对照基线。阶段合入时，相关状态截图逐张比对，任何像素级的设计差异都要先解释原因再合入。
- **自动检查**：`./scripts/check-repository.sh` 全绿，RN Jest 不减少用例。新增的库在 `jest.setup.js` 里配置官方 mock（Reanimated、Gesture Handler、keyboard-controller、screens 都提供 mock 或 jest 配置）。
- **设备**：每阶段至少跑 iPhone 17 iOS 26.5 模拟器、iOS 27 模拟器、Pixel 7 API 36 模拟器和 iPhone 14 Pro（iOS 17.6.1）真机。手势、键盘和掉帧相关的阶段必须有真机结论，模拟器通过不等于真机通过。
- **掉帧测量**：iOS 用 Instruments 的 Animation Hitches，Android 用 `adb shell dumpsys gfxinfo <包名> framestats`。固定场景是：讯页进出聊天、聊天边缘返回、会话列表快速滑动、二楼下拉进入和退出、小站头部折叠、聊天里打开和收起键盘、妙页语音长按滑选。
- **回滚**：客户端阶段不改后端合同、不做数据迁移。旧实现与新实现在同一组提交里替换。回滚方式是 `git revert` 这组提交，然后重新出包；已分发的旧 TestFlight 构建继续可用。唯一的跨层改动在 P9（后端新增实时事件），按“新增、可忽略”设计，旧客户端不受影响。
- **文档**：每阶段结束更新 `docs/handoffs/CURRENT.md` 的状态、证据和下一步，相关专文（`MiaoxunRN/README.md`、`docs/ios.md`）同步更新。

## 6. 分阶段计划

依赖顺序：P0 → P1 → P2 → P3，之后 P4–P8 可以按人力并行，但同一文件同一时间只有一个阶段在改。P9 依赖 P3 提供的页面上下文。P10、P11 放在最后。P1a 不依赖其他阶段，可以随时单独做。

### P0 基线与守护（不改运行代码）

- 目标：先量清楚现在有多卡，后面每一步才有对照。
- 内容：按第 5 节的固定场景录 iOS / Android 掉帧数据；补齐 33 个设计状态的截图基线；把散在各文件里的手势阈值常量列成清单；在 CI 里加一条“禁止新增 PanResponder / `<Modal>` / 核心 `KeyboardAvoidingView`”的 ESLint 规则（对现有文件先豁免，迁一个解禁一个）。
- 改动文件：`eslint.config.js`，新增 `docs/reviews/<日期>-mobile-baseline.md` 记录数据。
- 回滚：删除 lint 规则即可。

### P1 UIScene 生命周期与 RN 0.88（发布阻断项）

P1 拆成两步。P1a 是可以单独随 TestFlight 补丁出的小修复，P1b 才是迁移的一部分。

**P1a 最小 UIScene 修复（停在 RN 0.87.1）**

- 目标：不升级 RN，只改原生壳，让 iOS 27 SDK 构建的包在 iOS 27 上能启动。
- 内容：新增 `ios/MiaoxunRN/SceneDelegate.swift`，在 `scene(_:willConnectTo:options:)` 里用 `UIWindow(windowScene:)` 建窗口，从 `AppDelegate` 取已建好的 `RCTReactNativeFactory`，调用 0.87 现有的 `startReactNative(withModuleName:in:launchOptions:)`。`AppDelegate.swift` 删掉建窗口和 `UIScreen.main`，只保留工厂初始化。`Info.plist` 加 `UIApplicationSceneManifest`（单场景）。App 没有 URL scheme、没有 `Linking` 事件监听、没有后台模式，所以不需要转发 URL 和 user activity。
- 范围：3 个原生文件，不改 JS、不动依赖和锁文件，可以直接叠在当前发布线上。
- 测试：iOS 27 模拟器冷启动、前后台切换（核对 `AppState` 仍然触发，录音和通话的“退到后台即释放”行为不变）、相机、相册、文件、扫码、语音识别、视频全屏播放、3D 头像；iOS 26.5 模拟器和 iOS 17.6.1 真机回归；用 Release 归档核对 `Info.plist` 和 `DTSDKName`。
- 回滚：revert 3 个文件。回滚后用 iOS 27 SDK 出的包在 iOS 27 上仍会启动失败。

**P1b 升级到 RN 0.88**

- 目标：拿到 0.88 正式的 SceneDelegate 入口，为 P2（Expo SDK 58 基于 0.88）做准备。
- 内容：`package.json` 里 `react-native` 和 `@react-native/*` 升到 0.88.x，对照 [Upgrade Helper](https://react-native-community.github.io/upgrade-helper/?from=0.87.1&to=0.88.0) 修改原生工程。SceneDelegate 改为调用 0.88 的 `startReactNative(withModuleName:in:connectionOptions:)`。
- 同步检查：`patches/react-native-svg+15.15.5.patch`、`patches/react-native-webrtc+155.0.1.patch` 能否在新版本上打上；react-native-webrtc 155.0.1 对 RN 0.88 的支持情况（见第 7.2 节）；第三方库里使用 `keyWindow`、`UIScreen.main` 的地方。已在正式工作树的 `node_modules` 里查过：react-native-webrtc 的 iOS 代码不取窗口；react-native-image-picker 用 `RCTPresentedViewController()`；react-native-video 的全屏播放器按 `UIScreen.main.bounds` 设尺寸，并在 `RCTVideoUtils.swift` 里以 `keyWindow` 兜底，需要在场景模式和可调整窗口下复验。自有模块里 `MiaoxunDocumentPickerModule` 和 `QRCodeScannerModule` 已经从 `connectedScenes` 取窗口，`MiaoxunChatPhotoLibrary` 和 `MiaoxunChatCameraModule` 用 `RCTPresentedViewController()`，也要复验。
- iOS 27 下 iPhone App 可调整窗口大小：核对所有使用 `useWindowDimensions` 的布局在窗口变化时会重算，`UIRequiresFullScreen` 不再阻止调整。
- 测试：P1a 的清单全部重跑，另加一对一语音通话的呼叫、接听、静音、扬声器和耳机切换、收起浮钮、切后台释放音频；Android 构建、冷启动和通话。
- 回滚：revert 这组提交回到 0.87.1 加 P1a。

### P2 运行时库接入（只装不用）

- 目标：一次把原生依赖装好、构建验证好，后面的阶段只改 JS。
- 内容：
  - `npx install-expo-modules@latest` 引入 `expo`（SDK 58）。它会把 `AppDelegate` 改为 `ExpoAppDelegate`、`SceneDelegate` 改为继承 `ExpoAppSceneDelegate`，P1 的场景代码按 [Expo 的 scene 迁移说明](https://github.com/expo/fyi/blob/main/ios-scene-lifecycle.md)调整。如果手动转发过 `RCTLinkingManager`，删掉避免重复事件。
  - 安装 `react-native-screens`、`react-native-gesture-handler` 3.x、`react-native-reanimated` 4.x、`react-native-worklets`、`react-native-keyboard-controller`。`babel.config.js` 末尾加 `react-native-worklets/plugin`。根组件包上 `GestureHandlerRootView` 和 `KeyboardProvider`。
  - 不改任何页面。Android 不打开 R8（SDK 58 模板默认开，bare 工程不受影响，保持现状）。
- 测试：双端 Debug / Release 构建、冷启动、Jest 全量；记录包体积和构建时长变化；P1 的设备清单再跑一遍。
- 回滚：revert；原生依赖变化需要重新 `pod install` 和清理 Gradle 缓存。

### P3 导航外壳（最直接的顺滑提升）

先把 `useMiaoxunSession()` 的返回值放进 `SessionContext`，内部实现不改。这样页面挂到导航器下以后仍然能读到会话，不需要靠 `App.tsx` 一层层传 props。下面每一步单独提交、单独验收。

- **P3a 外壳**：`NavigationContainer` + 根 native-stack，只有一个 `Root` 屏，里面放现有的页签内容和 `BottomBar`，行为不变。根部加遮罩层宿主（iOS `FullWindowOverlay`，Android 根视图），通话浮条、通话面板、toast 只在这里渲染一次，删除 `App.tsx` 里的 `callHost` 分支和 `AppModals.tsx` 里每个 Modal 的 `callOverlay`。
- **P3b 聊天**：`chat` / `butler` 路由改为 native-stack 屏，`ChatScreen` 作为屏组件，`activeThread` 改为路由参数加会话缓存读取。删除 `ChatPageModal.tsx` 和 `useIOSBackGesture.ts` 在聊天里的用法。从聊天进入的公开主页 push 在聊天之上，返回回到原聊天，替代现在的 `profileReturn` ref。底栏在聊天下面保持原位，侧滑时随聊天移出的是聊天自己的底部安全区，和现有表现一致。返回前要确认的场景（待发录音丢弃）用 `usePreventRemove`。
- **P3c 其他整页**：`search`、`create-group`、`group-join`、`public-profile` 逐个改为 stack 屏，原来是 `fade` 动画的保留 `animation: 'fade'`，减弱动态效果时用 `animation: 'none'`。`App.tsx` 里那个从底部滑入的全屏任务 Modal（承载 `AIRequestComposer`、`AgentWorkspaceScreen`、`MiaoTaskWorkspace`）拆成三个 `presentation: 'fullScreenModal'` 屏，Android 返回时先收键盘的逻辑（`dismissAndroidKeyboard`）改用 `usePreventRemove`；妙页键盘入口那种原位展示的 `AIRequestComposer` 不进导航，保持原位。`StationPostComposerScreen` 自带的 Modal 同样改为 stack 屏。`group-join` 的确认页返回逻辑（`groupJoinConfirmationBack`）改用 `usePreventRemove`。
- **P3d 面板**：`settings`、`delete-account`、`station-location`、`station-profile-edit` 改为 `presentation: 'pageSheet'`。`delete-account` 提交中禁止关闭，用 `gestureEnabled: false` 加 `usePreventRemove`。`qr-code`、`message-actions` 先改为 `presentation: 'transparentModal'`，P6 再迁到 `Sheet`。
- **P3e 收尾**：删除 `ModalRoute`、`AppModals.tsx`。账号切换时 `navigation.reset` 回到讯页并清空二楼状态，保留“切换账号重置导航与二楼页面状态”的现有行为。`StatusBar` 改为在每个屏的 `options` 里声明。`AIAssistProvider` 的 `routeKey` 改为从当前路由派生。
- **不变**：二楼不是导航页，它是讯页里的跟手转场，继续由讯页自己渲染（P5 再改手势）。小站页签“访问过就保持挂载、暂停交互”的行为不变：页签容器不卸载已访问的页签，并对小站关闭 `freezeOnBlur`，避免 3D WebView 重载。
- **测试**：现有 6 个渲染 `App` 的测试套件改为在测试用 `NavigationContainer` 里渲染；新增路由层单测（进入聊天、返回、账号切换重置、阻止返回）。XCUITest 覆盖讯 → 聊天 → 边缘返回、聊天 → 设置 → 主页 → 返回聊天、搜索 → 打开会话、扫码入群确认页 → 返回。Android 覆盖系统返回和预测式返回。通话进行中依次打开每种页面，浮条和面板始终可见可点。
- **风险点**：原生边缘返回的触发距离和速度由系统决定，和现在 `useIOSBackGesture` 的 32% 宽度 / 48pt + 0.65 速度不同。按“交给系统”的规则接受系统值；如果设计要求全屏可滑返回，用 `fullScreenGestureEnabled`。
- **回滚**：P3a–P3e 每步可单独 revert。P3b 之后不能只回滚 P3a。

### P4 键盘

- 目标：键盘和输入区逐帧同步，聊天里可以下拉收起键盘。
- 内容：10 个使用 `KeyboardAvoidingView` 的文件（`AuthScreen`、`DeleteAccountSheet`、`ChatForwardSheet`、`ChatAttachmentReview`、`SecondFloorScreen`、`AIRequestComposer`、`StationProfileEditScreen`、`StationPostComposerScreen`、`StationContentManageViews`、`StationCreateSheet`）换成 keyboard-controller 的 `KeyboardAvoidingView` 或 `KeyboardAwareScrollView`。聊天页把 `MessagesScreen.tsx` 的 21 处 `Keyboard` 订阅收敛成一个 `useChatKeyboard` hook，键盘高度来自 `useReanimatedKeyboardAnimation` / `useKeyboardHandler`，输入栏用 `KeyboardStickyView`，时间线开启交互式收起。
- 保持：表情、收藏、更多面板 196–280pt 的固定高度和“分类切换不改变面板高度”；面板与系统键盘互换时输入栏不跳；输入框 44–132pt 自然增高；系统键盘 Send 发送。
- 测试：已有的聊天输入与面板测试全部保留；真机中文输入法候选栏、外接键盘、旋转（iPad 不在范围）、读屏下的输入；XCUITest 复跑 11 月 13 日、17 日记录里的键盘遮挡和末行裁切用例。
- 回滚：revert；聊天和其他页面可以分两组提交，分别回滚。

### P5 手势与动画迁移

按风险从低到高，一个组件一组提交。每个组件迁完就删掉它的 PanResponder 和 `Animated.Value`，ESLint 豁免同步移除。

1. `VoiceCallBar`（拖动浮钮）、`VoiceSeekTrack`（语音进度拖动）：手势简单，用来验证工具链。
2. `StationHeader` 折叠：`collapseProgress` 改为 shared value，由小站滚动的 `useAnimatedScrollHandler` 驱动。头像框的 `height`/`width` 尽量换成 `transform: scale` 加固定布局；`minHeight`、`padding`、`fontSize` 这些无法用变换等价表达的，在 Reanimated 里按帧插值。逐帧截图对照原版，确认 3D 舞台只改尺寸、WebView 不重载。
3. `ThreadListScreen` 会话行左滑：改用 Gesture Handler 的 Pan，加 `activeOffsetX` 和 `failOffsetY`，与列表纵向滚动互斥。48pt / 快甩 30pt 阈值不变。
4. `StationContentListScreen`、`StationScreen` 的拖动与长按菜单，`ChatPhotoAlbum`、`ChatAttachmentViewer`、`ChatConversationImageViewer` 的翻页、捏合、双击和下滑关闭，`ChatLocationMapPicker` 的地图拖动。
5. `useMiaoCardGesture` / `MiaoTaskCard` 妙页卡片手势。
6. `VoiceShortcutDock`（1,931 行）长按 400ms 展开、滑选高亮、滑出取消。长按与滑动做成同一个手势组合，高亮判定在 UI 线程完成，触感回调经 `scheduleOnRN` 回到 JS。
7. 二楼：`SecondFloorEntranceLayer`、`SecondFloorScreen` 的下拉进入和上滑退出。讯页列表与二楼共享一个进度 shared value；列表的原生滚动手势和下拉 Pan 用 `simultaneousWithExternalGesture` 协同，“从顶部起手、松手时仍在顶部”的条件在 worklet 里判断。迁完后删除 Android 的 `SecondFloorTouchSurface.kt`、`SecondFloorTouchPackage.kt` 和 JS 侧对应的 `onFloorTouch` 分支。
8. `LaunchAnimation`：改用 Reanimated 的 `entering` 动画或 `withTiming`，保持“相邻两行淡入短暂重叠”和减动时直接显示。

- 测试：现有手势单测里的纯计算部分保留。Gesture Handler 在 Jest 里用官方 `jestUtils` 的 `fireGestureHandler` 驱动。每个组件都要在真机上验证跟手、打断、阈值边界、多指取消和读屏动作。二楼和语音菜单另外按 `docs/reviews/2026-11-05-second-floor-gesture-continuity.md`、`2026-11-11-gesture-flow-audit.md` 里的用例逐条复跑。
- 回滚：按组件 revert。

### P6 遮罩层、面板与确认框

- 内容：
  - 新增 `shared/overlay/OverlayHost`（P3a 已建）的公开接口：`Sheet`、`Popover`（消息气泡旁工具栏用）、`Toast`。
  - 页面内部剩下的 `<Modal>`（`MessagesScreen` 内的 2 个、`ConversationActionsSheet`、`ChatDeleteSheet`、`ChatGroupMessagePin`、`AlbumAssistantResults`、`ComicFrameGrid`、`AgentWorkspaceScreen`、`AgentWorkspaceCard`、`StationOutcomesPanel`、`StationOutfitResult`、`SiteDocumentPreview`、`SiteDocumentRenderer`、`VoiceCallSheet`，以及 `StationScreen` 内的 4 个）逐个迁到 `Sheet` 或 stack 屏。P3d 里临时用 `transparentModal` 的 `qr-code` 和 `message-actions` 也在这里迁完。
  - 新增 `shared/dialog.ts`，提供 `confirm({ title, message, destructive })` 和 `notify()`，返回 Promise。45 处 `Alert.alert` 改为调用它，内部仍然用 `Alert`，外观不变。
  - 可选：用 `react-native-true-sheet` 和自研 `Sheet` 各做一个原型，比较手感后再定标准面板的实现。
- 测试：每个面板的打开、关闭、下滑关闭、Android 返回、读屏焦点和 `accessibilityViewIsModal`；通话中打开每个面板，确认浮条仍在最上层。
- 回滚：按面板 revert。

### P7 列表与图片

- 列表：`ThreadListScreen`、`MiaoTaskFeed`、`AITaskInbox`、`GroupChatInvitePicker`、`ChatHistorySearch`、`ChatHistorySenderFilter`、`ChatForwardSheet` 和小站内容列表改用 FlashList v2。`renderItem` 和 `keyExtractor` 保持稳定引用，行组件 `memo`。只把条目数量没有上限的 `ScrollView` 换成列表，内容固定的页面不动。
- 聊天时间线专项：保留现有 `FlatList`。单独做一个分支，用 FlashList v2 的 `maintainVisibleContentPosition.startRenderingFromBottom` 实现，在同一隔离群上复跑 11 月记录过的“连续快速上滑 18 次跨四个分页边界不回跳”和“回到最新”用例。只有真机数据不差于现状才合入，否则继续用 `FlatList`，只调 `windowSize`、`maxToRenderPerBatch` 和行组件的 memo。
- 图片：新增 `shared/media/RemoteImage.tsx`，内部用 `expo-image`，44 处 `<Image>` 中加载远程图的改为它。私有图带 `headers`，`cachePolicy: 'memory'`；公开头像和小站公开图 `cachePolicy: 'memory-disk'`。退出登录和切换账号时调用 `Image.clearMemoryCache()` / `clearDiskCache()`。尺寸、圆角、填充方式不变；占位和淡入只在设计已有加载态的地方启用，没有的保持现状。
- 测试：列表的分页、置顶、左滑、未读定位、读屏顺序；图片的鉴权失败重试、401 不缓存、退出登录后不可再读、全屏查看器翻页。
- 回滚：按列表、按图片组件 revert。

### P8 主题 token

- 内容：
  - 新增 `shared/theme/tokens.ts`，从现有 `palettes`、`v6Colors`、`xunColors`、`xunV3Palette`、`workspaceColors` 原样导出颜色角色，加 `scheme: 'miao' | 'xun' | 'xunV3' | 'floor' | 'station' | 'auth'`。字号、间距、圆角、阴影按现有取值命名，28 个字号全部保留为具名 token，不合并。
  - `ThemeProvider` 按当前路由给出 `scheme`。每个 stack 屏或页签在 options 里声明自己用哪个 scheme，取代 `App.tsx` 里按 `selectedTab` / `secondFloorOpen` 选调色板的逻辑。
  - 104 处 `isV6Palette` / `isXunPalette` 改为读 `theme.scheme`。`Palette` 类型保留到所有调用点迁完再删。
  - ESLint 规则：`src/features/**` 里禁止新增十六进制和 rgba 字面量，已有文件逐个解禁。
- 测试：新增单测断言每个 scheme 的 token 值与迁移前调色板逐项相等；33 个设计状态截图逐张对比。
- 回滚：revert；token 值和原调色板相同，revert 不会改变外观。

### P9 数据层

- **P9a 基础**：`QueryClientProvider`；`focusManager` 接 `AppState`；`onlineManager` 接实时通道的连接状态（不额外引入网络库，除非实测需要）。错误仍然显式展示，不用缓存掩盖失败：请求失败时页面显示现有的错误文案和重试入口。
- **P9b 轮询迁移**：`useAITasks`、`useAgentWorkspaces`、`AgentWorkspaceScreen`、`MiaoTaskWorkspace`、`useChatContentPreviews`、`useComicRenderTasks`、`MessagesScreen` 里的 3 秒轮询，以及 `useAvatar3d`、`useAvatar3dWorkflow` 按任务状态变化延迟的轮询，改成 `useQuery` + `refetchInterval`（3D 任务用函数形式按状态返回延迟），`enabled` 对应现有的 `active && foreground`。行为与现在相同，只是去重和取消交给 Query。现有的“按修订号丢弃旧响应”逻辑放进 `select` 或 `setQueryData` 的合并函数里，保留单测。
- **P9c 后端事件（跨层）**：后端在任务和工作区状态变化时向本人连接发送 `tasks.changed`、`workspaces.changed`，带 id 和 revision。同步更新 `docs/api/` 合同、后端测试和隔离 PostgreSQL 集成测试，客户端合同版本加一。客户端收到事件后 `invalidateQueries`；连接正常时 `refetchInterval` 关闭或放宽到 30 秒，断线或未声明该能力的服务端继续 3 秒轮询。旧客户端忽略新事件，不受影响。
- **P9d 拆分会话 hook**：`useMiaoxunSession.ts` 拆成 `sessionStore`（Zustand：token、用户、语言、外观、能力开关）和若干 query（bootstrap、会话列表、关系、通知、搜索历史）。`useRealtimeChannel` 的事件处理改为 `queryClient.setQueryData`，保留现有修订号比较。按领域分步迁，每步对外接口不变，最后删掉 `SessionContext` 的过渡层。
- **P9e 页面状态**：`App.tsx` 剩下的状态按归属迁走：路由相关的进路由参数；草稿类（管家草稿、请求草稿、聊天草稿）进 `draftStore`，保持“退出登录或切换账号清空”；通话浮条位置、二楼工具等 UI 状态进各自的小 store。目标是 `App.tsx` 只剩 Provider 和导航器。
- **测试**：每一步都在隔离 API 与 PostgreSQL 上验证真实数据流，重点是账号切换不串数据、断线重连后补齐、旧响应不覆盖新数据；后端改动跑 PostgreSQL 集成测试。
- **回滚**：P9a、P9b、P9d、P9e 是纯客户端改动，可以 revert。P9c 后端事件是新增的，回滚客户端不需要回滚后端；需要回滚后端时，客户端会自动退回轮询。

### P10 自有原生模块整理

规则：Expo 模块能覆盖现有完整合同（包括错误码、权限拒绝、取消和临时文件释放）时才替换；覆盖不全的，原地改写成本地 Expo 模块（`MiaoxunRN/modules/<名称>/`，Swift / Kotlin，用 Expo Modules API），得到类型化接口，也为 P11 做准备。一个模块一组提交，替换前后跑同一组原生测试。

| 模块 | 现在做什么 | 处理 | 原因 |
| --- | --- | --- | --- |
| `MiaoxunHapticsModule` | 触感反馈 | 换 `expo-haptics` | 能力等价 |
| `MiaoxunDocumentPickerModule` | 选文件 | 换 `expo-document-picker` | 能力等价；临时副本释放逻辑留在 JS |
| `MiaoxunLocationModule` | 当前定位 | 换 `expo-location` | 能力等价；权限文案不变 |
| `MiaoxunConfigModule` | 从 build setting 读 API origin | 改写为本地 Expo 模块，从 `QRCodeScannerModule.swift` 拆出 | 必须保持“缺失或非法直接失败”，不引入默认值 |
| `QRCodeScannerModule` | 原生全屏扫码页 | 先拆文件，改写为本地 Expo 模块；是否换 `expo-camera` 的扫码由设计决定 | 换成 `expo-camera` 意味着扫码界面改由 RN 绘制，属于设计变化 |
| `MiaoxunSpeechModule` | 系统语音识别和事件 | 改写为本地 Expo 模块 | Expo 没有官方语音识别模块；当前实现已经过 Build 73 归档校验 |
| `MiaoxunChatVoiceModule` | AAC 录音、播放、鉴权下载、32 段波形 | 改写为本地 Expo 模块 | `expo-audio` 不提供波形提取和带鉴权的下载播放 |
| `MiaoxunChatCameraModule` | 全屏相机、预览、重拍 | 保留，改写为本地 Expo 模块 | 换 `expo-camera` 会改变相机界面 |
| `MiaoxunChatPhotoLibrary` | PhotoKit 分组、分页、编辑、原图导出 | 保留，改写为本地 Expo 模块 | `expo-media-library` 加 `expo-image-manipulator` 覆盖不了原图字节和元数据导出、有限权限管理 |
| `MiaoxunMediaLibraryModule` | 鉴权下载后存入相册，带重定向防护 | 保留，改写为本地 Expo 模块 | 重定向防护是安全要求，替换后容易丢 |
| `MiaoxunCallAudioRoute` | 通话音频路由 | 保留 | 与 react-native-webrtc 绑定 |
| Android `SecondFloorTouchSurface` | 补 ScrollView 抢走的触摸流 | P5 第 7 步之后删除 | Gesture Handler 可以和原生滚动协同识别 |

`react-native-webrtc`、`react-native-keychain`、`react-native-video`、`react-native-image-picker`、`@react-native-clipboard/clipboard` 这一轮不换：webrtc 是通话媒体层，keychain 涉及已存令牌的迁移，后几个没有卡顿问题。

### P11 CNG（可选）

P10 完成后，原生目录里剩下的只有本地 Expo 模块、权限文案和 build setting。到那时可以评估改为 `expo prebuild` 生成 `ios/`、`android/`，把签名、API origin、权限文案写成 config plugin。收益是以后升级 RN / Expo 不再手改原生工程。前提是生成结果和现有工程在 Bundle、权限字段、ATS、最低系统、签名设置上逐项一致，归档比对通过。没有这个比对，不做。

## 7. 风险

### 7.1 iOS 27 与 UIScene（最高优先级，与迁移无关也要处理）

- Apple 要求用 iOS 27 SDK 构建的 App 采用 UIScene 生命周期，否则在 iOS 27 上启动失败（常见报错是 “UIScene life cycle is required for apps built with this SDK”，Expo 文档描述为黑屏）。判断依据是构建所用的 SDK，不是设备系统版本；iOS 26 及更早系统上不触发。
- 现状：`main` 没有 SceneDelegate；Build 73 用 Xcode 27.2、iPhoneOS 27.2 SDK 归档。CURRENT 里的模拟器验收都在 iOS 26.5，真机是 iOS 17.6.1，所以现有证据覆盖不到这个问题。
- 建议：先用 Xcode 27.2 自带的 iOS 27 模拟器冷启动一次 Build 73 的同源构建。如果确认启动失败，P1a 只改 3 个原生文件、不碰 JS 和依赖，可以叠加到下一个 TestFlight 补丁里，不需要等 RN 升级或迁移的其他阶段；是否这样做由用户决定。App Store Connect 从 2027 年 4 月起要求 iOS 27 SDK，退回 iOS 26 SDK 出包只是临时办法。
- 第三方库：任何从 `keyWindow` 或 `UIScreen.main` 取窗口和尺寸的库，在场景模式和可调整窗口下都可能出错。已核对的结果见 P1b，react-native-video 的全屏播放器是目前唯一需要重点复验的。

### 7.2 自有原生模块

- 11 个 iOS 模块和对应 Android 模块都走 legacy bridge，在 New Architecture 下依赖 interop 层。RN 后续版本如果收紧 interop，这些模块会先出问题。P10 改写成 Expo Modules API 后不再依赖 interop。
- `QRCodeScannerModule.swift` 一个文件放了四个类，P1 和 P10 都会改到它。先拆文件，再改逻辑，避免一次提交里既移动又修改。
- 相机、相册、扫码会从 `RCTPresentedViewController()` 弹出原生界面。导航改为 native-stack 以后，最上层控制器可能变成 `pageSheet` 或 stack 里的控制器，P3 要在每种页面上复验这几项弹出。
- **react-native-webrtc 155.0.1**：一对一语音通话的媒体层（`src/services/voiceCall/voiceCallMedia.ts`），版本锁死且带本地补丁（改写 `RCTConvert+WebRTC.m` 的错误日志）。风险有四项：
  1. 它也是 legacy bridge 模块，RN 升级（P1b）时要确认该版本支持 RN 0.88 和 New Architecture interop，补丁能重新打上；不支持就要先升 webrtc，并单独验证通话。
  2. 它和 `MiaoxunCallAudioRoute`（扬声器、听筒、耳机、蓝牙切换）、`MiaoxunChatVoiceModule`（录音和播放）、`MiaoxunSpeechModule`（语音识别）、react-native-video 共用 `AVAudioSession`。现在的“拍摄、扫码、录音、识别、播放时提示冲突”和“退到后台释放本地音频”依赖 `AppState` 事件，P1 改为场景生命周期后要逐项复验。
  3. 通话浮条和通话面板目前在每个原生 Modal 里各渲染一份。P3a 改为根部单一遮罩层宿主以后，要验证通话进行中打开每种 stack 屏和 sheet，浮条都在最上层且可拖动、可点回。
  4. Android 上它带原生 `.so`，P2 引入 Expo 模块和 Reanimated 后核对 ABI 打包和包体积；不打开 R8，避免反射被裁掉。
- P10 不替换 react-native-webrtc。每个改到原生层的阶段（P1、P2、P10）都要跑一遍通话回归：呼叫、接听、拒接、挂断、静音、扬声器、耳机切换、收起与恢复、切后台。

### 7.3 WebView 3D 头像

- 小站头部折叠会改变舞台尺寸，WebView 内是 WebGL 画布。P5 把尺寸动画移到 UI 线程以后，每帧改尺寸会让画布频繁重设大小，需要真机测帧率；必要时改为外层 `scale` 加松手后一次性改尺寸。
- react-native-screens 的 `freezeOnBlur` 和页签卸载都可能让 WebView 重载或丢状态，小站页签必须保持挂载，冻结要关掉。
- 3D 舞台的按住拖动、长按菜单会和 Gesture Handler 的手势、iOS 边缘返回竞争。小站是根页签，不在 stack 上，边缘返回不影响它；但 P5 迁小站长按菜单时要验证 WebView 内拖动不被外层 Pan 抢走（外层手势对 WebView 区域设 `enabled: false` 或用 `requireExternalGestureToFail`）。
- `docs/ios.md` 第 454 行列出的 3D 舞台真机验收项（四向拖动、松手取消、不弹系统文本菜单等）在 P3、P5 各跑一遍。

### 7.4 其他风险

- **手势手感变化**：原生边缘返回的触发距离与现有自定义值不同（见 P3）。其余自定义手势沿用现有常量，但识别机制从 JS 换到原生，起手判定可能有几点差异，只能靠真机逐项确认。
- **并行分支冲突**：原型重设计的改动在另一个检出里（落后 45 个提交，376 项未提交），和 P3、P5、P8 改的是同一批文件。两边同时推进会反复冲突。
- **库成熟度**：React Navigation 8 仍是预发布，先用 7；FlashList v2 的聊天场景有未关闭问题，聊天时间线单独实测；`@gorhom/bottom-sheet` 对 Reanimated 4 的支持不确定，不采用。
- **体积与构建**：引入 Expo 模块、Reanimated、Gesture Handler、screens 会增加包体积和构建时长，P2 记录实测值。SDK 58 的 Android `expo-modules-core` 提供预编译 `.so`，可以抵消一部分构建时长。
- **测试工具**：`react-test-renderer` 在 React 19 中已标记弃用。本计划不强制迁到 `@testing-library/react-native`，但新增测试建议直接用它。
- **iOS 27 可调整窗口**：采用 UIScene 后 iPhone App 窗口可以被调整，`UIRequiresFullScreen` 不再阻止。所有按屏幕尺寸计算的布局（例如小站头部按 `35dvh` 换算）都要从 `useWindowDimensions` 实时读取。

## 8. 工作量估算

按一名熟悉 RN 原生层的工程师（配合代码 Agent）计算，包含模拟器和真机验证，不含设计工作和 TestFlight 等待时间。

| 阶段 | 估算 | 说明 |
| --- | --- | --- |
| P0 基线与守护 | 3–4 天 | |
| P1a 最小 UIScene 修复 | 2–3 天 | 可单独随 TestFlight 补丁出 |
| P1b RN 0.88 | 1–1.5 周 | 第三方库核对、补丁重打和通话回归是主要不确定项 |
| P2 运行时库接入 | 3–5 天 | |
| P3 导航外壳 | 3–4 周 | `App.tsx` 的路由状态最多，通话遮罩和阻止返回要逐页验 |
| P4 键盘 | 1.5–2 周 | 聊天输入区占大头 |
| P5 手势与动画 | 3–5 周 | 二楼和语音菜单各约 1 周 |
| P6 遮罩、面板、确认框 | 1.5–2 周 | |
| P7 列表与图片 | 1.5–2 周，聊天时间线专项另加约 1 周 | |
| P8 主题 token | 1.5–2 周 | |
| P9 数据层 | 3–4 周，后端事件另加约 1 周 | |
| P10 原生模块 | 2–3 周 | |
| P11 CNG | 1 周（可选） | |
| **合计** | **约 22–31 人周** | 单人约 5–7 个月。P3 之后两人并行（例如一人做 P4/P5，一人做 P8/P9），约 3.5–4.5 个月 |

最先见效的是 P1（解除 iOS 27 启动风险）、P3（原生转场与返回）和 P4（键盘）。连同前置的 P0、P2，约 8–10 周。P1a 只需 2–3 天，可以最先做。

## 9. 需要用户决定的事项

1. **合入顺序**：原型重设计先合入 `main`，再在其上做迁移；还是先做 P0–P3，再把重设计改动移植到新的导航结构上。前者冲突少，后者能更早拿到顺滑度提升。
2. **P1a 的时机**：确认 iOS 27 启动问题之后，是否把 P1a（3 个原生文件）放进下一个 TestFlight 补丁。迁移的其他阶段都不进入发布补丁。
3. **iOS 边缘返回**：接受系统默认的返回手势参数，还是要求全屏任意位置右滑返回（`fullScreenGestureEnabled`）。
4. **扫码与相机**：是否允许 P10 把扫码页、相机页换成 RN 绘制的界面（属于设计变化，需要设计稿）。
5. **后端事件**：是否同意 P9c 新增 `tasks.changed`、`workspaces.changed` 实时事件及对应的合同版本。

## 10. 参考来源

- [React Native 0.87 发布说明](https://reactnative.dev/blog/2026/08/11/react-native-0.87)、[React Native 0.88 发布说明](https://reactnative.dev/blog/2026/10/19/react-native-0.88)、[0.88 模板的 SceneDelegate.swift](https://github.com/react-native-community/template/blob/0.88-stable/template/ios/HelloWorld/SceneDelegate.swift)
- [Expo SDK 58 更新日志](https://expo.dev/changelog/sdk-58)、[Expo：iOS scene 生命周期迁移](https://github.com/expo/fyi/blob/main/ios-scene-lifecycle.md)、[在现有 RN 工程中安装 Expo 模块](https://docs.expo.dev/bare/installing-expo-modules/)
- [React Navigation 8 升级说明（预发布）](https://reactnavigation.org/docs/8.x/upgrading-from-7.x/)、[Native Stack Navigator](https://reactnavigation.org/docs/native-stack-navigator/)、[react-native-screens README](https://github.com/software-mansion/react-native-screens/blob/main/README.md)
- [Reanimated 兼容表](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/)、[Worklets 兼容表](https://docs.swmansion.com/react-native-worklets/docs/guides/compatibility/)、[Gesture Handler v2.33.0 说明（2.x 止于 RN 0.87）](https://github.com/software-mansion/react-native-gesture-handler/releases/tag/v2.33.0)、[Gesture Handler 安装与兼容](https://docs.swmansion.com/react-native-gesture-handler/docs/fundamentals/installation/)
- [keyboard-controller 兼容表](https://kirillzyusko.github.io/react-native-keyboard-controller/docs/guides/compatibility)、[keyboard-controller 1.24](https://kirillzyusko.github.io/react-native-keyboard-controller/blog/release-1-24)
- [FlashList v2 变化](https://shopify.github.io/flash-list/docs/v2-changes/)、[FlashList issue #1844](https://github.com/Shopify/flash-list/issues/1844)、[FlashList issue #1872](https://github.com/Shopify/flash-list/issues/1872)
- [@gorhom/bottom-sheet Reanimated v4 issue #2600](https://github.com/gorhom/react-native-bottom-sheet/issues/2600)、[issue #2721](https://github.com/gorhom/react-native-bottom-sheet/issues/2721)、[react-native-true-sheet UIScene 适配 PR #843](https://github.com/lodev09/react-native-true-sheet/pull/843/changes)
- [TanStack Query React Native 指南](https://tanstack.com/query/latest/docs/framework/react/react-native)
- UIScene 要求的二手说明（Apple TN3187 原文未直接检索到）：[Xcode 27 与 React Native 的 UIScene 变化](https://dev.to/keel_alican_akyol/xcode-27-wont-launch-93-of-react-native-apps-the-uiscene-change-and-the-libraries-that-crash-2gb5)、[.NET MAUI 迁移说明](https://learn.microsoft.com/en-us/dotnet/maui/ios/uikit-scene-lifecycle?view=net-maui-10.0)
