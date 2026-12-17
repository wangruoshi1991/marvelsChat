# 旧小站文件与现行入口核对

## 2026-12-16 我页迁移

已移除 `StationHome.tsx`、`StationHomeModules.tsx`、`StationPageHeading.tsx`、`StationFileAgentPanel.tsx`。个人操作与工具入口见 [PersonalManagement](../MiaoxunRN/src/features/station/PersonalManagement.tsx)。成果与建站面板仍需使用的标题、模块框和按钮由 [StationPanelFrame](../MiaoxunRN/src/features/station/StationPanelFrame.tsx) 承接。

日记与相册操作、菜单失效、工具返回、文件登记和建站恢复的断言迁到现行组件及共享面板。旧文本面板按扩展名登记的逻辑随旧入口退役，现行文件工具沿用原有文本和设备文件流程。剩余六个候选、已注册的 StationContent 路由以及建站幂等记录仍需按下方条件逐项核对。

## 2026-12-15 盘点记录

2026-12-15 复核。**本阶段保留 10 个旧小站候选文件，另列 1 个已随包收录的列表。** “迁移后删除”表示后续建议，须先完成对应入口、历史数据和测试的迁移并验收。

## 依赖与测试

第二阶段迁移公开入口后，iOS Metro 依赖从 3,974 条增至 3,992 条。新增 17 个公开入口和 2 个模型文件，移出原检索校验文件。旧穿搭渲染器仅经 [avatar/public.ts](../MiaoxunRN/src/features/avatar/public.ts#L1) 供旧页面使用，主入口依然未加载前 10 个候选文件。以下代码链接已按本次调整更新。

首轮清理后的 iOS、Android Metro 依赖清单各 3,974 条。`852a9c7` 下沉语言类型后重跑 iOS，清单与首轮逐字节一致。下表前 10 个文件在两份清单中均未出现，8 个有 Jest 直接导入。第 11 个文件两端均出现。Metro 表示从正式入口能解析到文件，用户进入页面还需要调用路径和路由参数。清单与生成条件见[首轮复核记录](plans/2026-12-14-mobile-architecture-and-redesign.md#5-首轮清理与回归证据)。

实现路径相对 `MiaoxunRN/src/`，测试相对 `MiaoxunRN/__tests__/`。测试列标明直接导入、模拟或间接覆盖的入口行号。多用途套件还覆盖现行功能，迁移时逐条处理断言。

| 文件与职责 | Metro | 测试依赖 | 有效替代路径 | 建议处置 |
| --- | --- | --- | --- | --- |
| `features/station/StationHome.tsx` 组合头像、日记、相册和 Agent，提供两个“更多”入口 | 未收录 | [stationHomeContentActions.test.tsx:15](../MiaoxunRN/__tests__/stationHomeContentActions.test.tsx#L15) | **已存在**。“我”页的 [StationScreen](../MiaoxunRN/src/features/station/StationScreen.tsx#L414) 和二楼的 [SecondFloorAlbums](../MiaoxunRN/src/features/second-floor/SecondFloorScreen.tsx#L672) 已覆盖部分操作，原“更多”列表去向待定。 | **已删除**。[PersonalManagement](../MiaoxunRN/src/features/station/PersonalManagement.tsx) 承接个人操作和工具入口。 |
| `features/station/StationHomeModules.tsx` 提供通用模块框、日记和相册网格、AI 伙伴与空态 | 未收录 | [stationHomeContentActions.test.tsx:14](../MiaoxunRN/__tests__/stationHomeContentActions.test.tsx#L14)、[stationModuleManagement.test.tsx:28](../MiaoxunRN/__tests__/stationModuleManagement.test.tsx#L28)、[siteTasks.test.tsx:6](../MiaoxunRN/__tests__/siteTasks.test.tsx#L6) | **已存在**。[StationPanels](../MiaoxunRN/src/features/station/StationPanels.tsx#L84) 展示动态和 [Agent](../MiaoxunRN/src/features/station/StationPanels.tsx#L104)，[SecondFloorAlbums](../MiaoxunRN/src/features/second-floor/SecondFloorAlbums.tsx#L376) 承接相册管理。 | **已删除**。[PersonalManagement](../MiaoxunRN/src/features/station/PersonalManagement.tsx) 承接分组入口，[StationPanelFrame](../MiaoxunRN/src/features/station/StationPanelFrame.tsx) 承接模块框和按钮。 |
| `features/station/StationPageHeading.tsx` 展示标题和说明 | 未收录 | [stationTabLifecycle.test.tsx:84](../MiaoxunRN/__tests__/stationTabLifecycle.test.tsx#L84) 显式模拟 | **已存在**。“我”页使用 [StationProfileHeader](../MiaoxunRN/src/features/station/StationHeader.tsx#L60) 和 [StationTabs](../MiaoxunRN/src/features/station/StationScreen.tsx#L455)。旧成果页标题随其入口处理。 | **已删除**。[StationPanelFrame](../MiaoxunRN/src/features/station/StationPanelFrame.tsx) 承接成果页标题。 |
| [features/station/StationOutcomesPanel.tsx](../MiaoxunRN/src/features/station/StationOutcomesPanel.tsx#L36) 刷新小站及工作区，展示成果、预览和任务入口 | 未收录 | [stationOutcomes.test.tsx:5](../MiaoxunRN/__tests__/stationOutcomes.test.tsx#L5)、[stationOutcomesRefresh.test.tsx:4](../MiaoxunRN/__tests__/stationOutcomesRefresh.test.tsx#L4)、[stationPostExperience.test.tsx:13](../MiaoxunRN/__tests__/stationPostExperience.test.tsx#L13)、[stationFileFlow.test.tsx:15](../MiaoxunRN/__tests__/stationFileFlow.test.tsx#L15) 模拟 | **不明确**。[妙页任务](../MiaoxunRN/src/features/miao/MiaoTaskWorkspace.tsx#L485)和[协作工作区](../MiaoxunRN/src/features/workspaces/AgentWorkspaceScreen.tsx#L1609)可预览站点，尚缺完整历史成果入口的证据。 | **需确认**。逐类核对成果去向，保留刷新、失败重试、取消、切账号及并发写入测试。 |
| [features/station/StationOutfitResult.tsx](../MiaoxunRN/src/features/station/StationOutfitResult.tsx#L15) 显示已存穿搭和关联媒体，按 ID 鉴权读取与重试 | 未收录 | [StationOutcomesPanel:294](../MiaoxunRN/src/features/station/StationOutcomesPanel.tsx#L294) 间接挂载，[stationOutcomes.test.tsx:298](../MiaoxunRN/__tests__/stationOutcomes.test.tsx#L298) 起覆盖头像、媒体、错误与迟到响应 | **待建立**。[StationOutfitScreen](../MiaoxunRN/src/features/station/StationOutfitScreen.tsx#L41) 处理保存，历史穿搭查看和关联媒体重试仍需入口。 | **保留**。先验证历史穿搭可查看，以及无媒体、失权、错 ID 和切账号场景。 |
| [features/station/stationOutcomes.ts](../MiaoxunRN/src/features/station/stationOutcomes.ts#L29) 合并小站和工作区成果，按 ID 去重、区分待确认与已保存、排序 | 未收录 | [stationOutcomes.test.tsx:6](../MiaoxunRN/__tests__/stationOutcomes.test.tsx#L6) | **不明确**。[MiaoTaskFeed](../MiaoxunRN/src/features/miao/MiaoTaskFeed.tsx#L47) 展示任务，[AgentWorkspaceScreen](../MiaoxunRN/src/features/workspaces/AgentWorkspaceScreen.tsx#L615) 处理工作区产物。两者能否覆盖全部历史成果与跨来源去重仍待核对。 | **需确认**。核对站点、选材、文本、漫画、视频草稿及穿搭的任务关联。保留待确认修订和失败任务过滤断言。 |
| [features/avatar/AvatarViews.tsx](../MiaoxunRN/src/features/avatar/AvatarViews.tsx#L35) 根据已保存的头像配置绘制二维形象 | 未收录 | [stationOutcomes.test.tsx:12](../MiaoxunRN/__tests__/stationOutcomes.test.tsx#L12) | **待建立**。[StationAvatarSpace](../MiaoxunRN/src/features/station/StationAvatarSpace.tsx#L294) 使用 3D 查看器，历史二维配置现由 [StationOutfitResult:41](../MiaoxunRN/src/features/station/StationOutfitResult.tsx#L41) 交给本渲染器。 | **保留**。验证旧配置展示后再评估，同步核对[颜色基线](../MiaoxunRN/lint/feature-color-baseline.json#L59)。 |
| `features/station/StationFileAgentPanel.tsx` 登记文字预览，展示已有文件 | 未收录 | [stationFileRegistration.test.tsx:4](../MiaoxunRN/__tests__/stationFileRegistration.test.tsx#L4) | **已存在**。二楼 [SecondFloorFiles](../MiaoxunRN/src/features/second-floor/SecondFloorFiles.tsx#L850) 提供添加文字素材和[保存](../MiaoxunRN/src/features/second-floor/SecondFloorFiles.tsx#L274)。文件名和 MIME 类型的差异见下文。 | **已删除**。[PersonalManagement](../MiaoxunRN/src/features/station/PersonalManagement.tsx) 提供文件入口，[SecondFloorFiles](../MiaoxunRN/src/features/second-floor/SecondFloorFiles.tsx) 承接文字登记和设备文件。 |
| [features/station/StationSiteBuilderPanel.tsx](../MiaoxunRN/src/features/station/StationSiteBuilderPanel.tsx#L23) 恢复建站提交、发起任务、预览并确认当前版本 | 未收录 | [siteTasks.test.tsx:5](../MiaoxunRN/__tests__/siteTasks.test.tsx#L5) | **待建立**。[useStationActions](../MiaoxunRN/src/features/session/useStationActions.ts#L472) 提供提交，[MiaoTaskWorkspace](../MiaoxunRN/src/features/miao/MiaoTaskWorkspace.tsx#L485) 提供预览。缺少承接旧提交恢复的正式入口。 | **保留**。先验证旧请求恢复和原任务查找，覆盖丢失响应、重开、切账号、版本确认与未提交草稿。 |
| [services/siteTaskAttemptStore.ts](../MiaoxunRN/src/services/siteTaskAttemptStore.ts#L4) 保存按账号隔离的建站提交记录和幂等键 | 未收录 | [keychainIsolation.test.ts:4](../MiaoxunRN/__tests__/keychainIsolation.test.ts#L4) 直接导入，[siteTasks.test.tsx:141](../MiaoxunRN/__tests__/siteTasks.test.tsx#L141) 通过建站面板覆盖重开 | **待建立**。仅找到旧 [StationSiteBuilderPanel](../MiaoxunRN/src/features/station/StationSiteBuilderPanel.tsx#L89) 读取。后续在正式建站流程中复用本服务并沿用 [keychainService](../MiaoxunRN/src/services/keychainService.ts#L5)。 | **保留**。须先验证正式包旧记录的继承、确认与按键清除，具体条件见下文。 |
| [features/station/StationContentListScreen.tsx](../MiaoxunRN/src/features/station/StationContentListScreen.tsx#L65) 按月分组、筛选日记和相册，支持新建、详情、左滑与读屏编辑 | **已收录** | [stationModuleManagement.test.tsx:18](../MiaoxunRN/__tests__/stationModuleManagement.test.tsx#L18) 直接导入，[第 455 行起](../MiaoxunRN/__tests__/stationModuleManagement.test.tsx#L455) 覆盖打开、编辑、中断和卸载 | **待建立**。[StationContent 路由已注册](../MiaoxunRN/src/app/navigation/stationRoutes.tsx#L159)，[列表分支](../MiaoxunRN/src/features/station/StationContentScreen.tsx#L337)随包收录，现行“我”页缺少传入 `list` 的入口。 | **保留**。单列核对。确认日记和相册列表的正式去向后，实测进入、编辑及返回。 |

## 正式入口与替代范围

- **“我”和相册。** 根导航挂载 [StationScreen](../MiaoxunRN/src/app/navigation/renderStationTab.tsx#L46)。现有[个人头部](../MiaoxunRN/src/features/station/StationScreen.tsx#L414)和[动态、Agent 页签](../MiaoxunRN/src/features/station/StationPanels.tsx#L84)承担部分首页职责。二楼[相册](../MiaoxunRN/src/features/second-floor/SecondFloorScreen.tsx#L672)复用[新建与管理表单](../MiaoxunRN/src/features/second-floor/SecondFloorAlbums.tsx#L357)。仍需逐项复核旧菜单的分享内容、权限和返回位置。
- **列表已注册，缺少正式入口。** 导航器注册的是 [StationContent](../MiaoxunRN/src/app/navigation/stationRoutes.tsx#L159)，列表属于该路由内的[一种参数分支](../MiaoxunRN/src/features/station/stationTypes.ts#L14)。旧首页的`日记“更多”`和`相册“更多”`调用 `onOpenContentList`。现行 [StationScreen:432](../MiaoxunRN/src/features/station/StationScreen.tsx#L432) 和 [524](../MiaoxunRN/src/features/station/StationScreen.tsx#L524) 分别传入日记 `create` 和 `detail`。根导航[转发 entry](../MiaoxunRN/src/app/navigation/renderStationTab.tsx#L88)，[StationContentScreen 初始化](../MiaoxunRN/src/features/station/StationContentScreen.tsx#L74)仅在 `entry.type === 'list'` 时直接显示[列表分支](../MiaoxunRN/src/features/station/StationContentScreen.tsx#L337)。从首页新建或详情关闭时[返回原页](../MiaoxunRN/src/features/station/StationContentScreen.tsx#L129)。尚未找到正式入口传入 `list`。
- **文件。** [SecondFloorFiles](../MiaoxunRN/src/features/second-floor/SecondFloorFiles.tsx#L274)已有文字登记、[设备文件上传](../MiaoxunRN/src/features/second-floor/SecondFloorFiles.tsx#L409)和[发送文件引用给 Agent](../MiaoxunRN/src/features/second-floor/SecondFloorFiles.tsx#L546)路径。`旧面板按扩展名识别` JSON、CSV、TSV、Markdown 等格式。二楼[文字保存](../MiaoxunRN/src/features/second-floor/SecondFloorFiles.tsx#L259)会补齐 `.txt` 后缀并使用 `text/plain`。先确认是否仍需按原格式登记，再把旧断言迁入[现行文件流程测试](../MiaoxunRN/__tests__/stationFileFlow.test.tsx#L70)。
- **成果和穿搭。** [建站任务](../MiaoxunRN/src/app/navigation/useWorkspaceActions.ts#L488)可进入[妙页任务预览](../MiaoxunRN/src/features/miao/MiaoTaskWorkspace.tsx#L485)，[协作工作区](../MiaoxunRN/src/features/workspaces/AgentWorkspaceScreen.tsx#L1609)也能预览站点。仍需证明历史成果可从原任务打开。[穿搭保存](../MiaoxunRN/src/features/station/StationOutfitScreen.tsx#L41)和[当前 3D 形象](../MiaoxunRN/src/features/station/StationAvatarSpace.tsx#L294)各有入口，旧穿搭记录中的二维配置与关联媒体仍待逐项复验。

**请产品确认日记和相册列表的去向。** 两个列表是否计划恢复入口，或随旧首页一起退役？确认前保留 `StationContentListScreen` 和相应测试。

## 建站 Keychain 记录的继承条件

在正式入口承接并验证历史幂等记录之前，必须保留 `siteTaskAttemptStore.ts`。

旧面板[打开时读取](../MiaoxunRN/src/features/station/StationSiteBuilderPanel.tsx#L89)当前账号的提交记录，发起请求前[先保存、再提交、成功后按键清除](../MiaoxunRN/src/features/station/StationSiteBuilderPanel.tsx#L133)。[现有提交接口](../MiaoxunRN/src/features/session/useStationActions.ts#L472)接收提示词和幂等键。当前正式入口对这批旧记录的读取与恢复尚待确认，本次仅核查代码。

1. 承接方沿用 [keychainService](../MiaoxunRN/src/services/keychainService.ts#L5) 生成的服务名。正式包沿用[旧服务名](../MiaoxunRN/src/services/siteTaskAttemptStore.ts#L6) `com.gary.miaoxun.rn.site-task.${userId}`，其他构建[追加 Bundle ID](../MiaoxunRN/src/services/keychainService.ts#L13) 隔离。校验记录归属、`prompt` 和 `idempotencyKey`，账号不符或格式错误时明确提示。
2. 用隔离数据模拟旧版已提交但响应丢失、重开、切换账号及切换构建。恢复后由用户确认重试，原请求复用原键，变更内容使用新键。校验迟到响应无法覆盖新账号或清除新请求。
3. 收到成功回执后[按账号和幂等键核对再清除](../MiaoxunRN/src/services/siteTaskAttemptStore.ts#L38)。响应丢失或状态未明时保留原记录。迁移前验证读取、重试、失败保留和清除的完整流程。历史数据处置单独记录，保留[构建隔离](../MiaoxunRN/__tests__/keychainIsolation.test.ts#L50)和[任务恢复](../MiaoxunRN/__tests__/siteTasks.test.tsx#L141)回归。

后续每批处置前，从 `MiaoxunRN/` 运行 `./node_modules/.bin/metro get-dependencies --entry-file "$PWD/index.js" --platform ios --dev false`，复核正式路由、相关 Jest、iOS 实际入口与返回路径。提交前从仓库根目录运行 `./scripts/check-repository.sh`，把证据和剩余待验项写入[当前交接](handoffs/CURRENT.md)。
