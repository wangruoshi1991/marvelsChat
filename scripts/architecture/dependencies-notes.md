# 移动端跨域依赖逐条处置计划

本表与 [dependencies.json](dependencies.json) 按相同顺序一一对应。每条均属于 `feature-public-api`，路径相对 `MiaoxunRN/src/`。来源域负责迁移调用点，目标域负责审查对外契约。移除例外时同步删除本表对应行。[阶段划分和验收](../../docs/architecture-baseline.md)

| 来源 | 目标 | 类别 | 跨域引用 | 处置 |
| --- | --- | --- | --- | --- |
| `features/agents/VoiceShortcutDock.tsx` | `features/assist/assistHaptics.ts` | 运行时 | `triggerAIAssistHaptic` | 计划修复（阶段5）由 assist 公开触感动作，复核触发次数。 |
| `features/agents/VoiceShortcutDock.tsx` | `features/miao/MiaoShortcutCard.tsx` | 运行时 | `MiaoShortcutCard`、`miaoShortcutCardColors` | 计划修复（阶段5）补齐妙页快捷卡片和配色出口，复核两套语音按钮。 |
| `features/agents/agentAccess.ts` | `features/messages/agentIdentity.ts` | 运行时 | `isCompleteAgentIdentity` | 计划修复（阶段5）提取无页面依赖的身份校验入口，保留缺失身份的错误。 |
| `features/agents/useAgentAccessConfirmation.ts` | `features/station/albumAssistantAuthorization.ts` | 运行时 | `AlbumAIConsentVersion`、`albumAssistantConsentRequirement`、`albumAssistantDisclosure` | 计划修复（阶段5）公开相册授权契约，复测版本变化和未授权状态。 |
| `features/assist/assistRequest.ts` | `features/ai/assistContext.ts` | 运行时 | `persistentAssistReference` | 计划修复（阶段5）公开持久引用转换，避免反向加载 AI 卡片。 |
| `features/assist/assistRequest.ts` | `features/ai/taskPresentation.ts` | 运行时 | `taskPhaseLabel`、`taskStatusLabel` | 计划修复（阶段5）公开状态文案函数，保持失败和重试状态。 |
| `features/assist/assistRequest.ts` | `features/workspaces/workspacePresentation.ts` | 运行时 | `workspaceStatusLabel` | 计划修复（阶段5）经工作区公开状态映射读取文案，检查协作依赖环。 |
| `features/media-retrieval/RetrievalResultCard.tsx` | `features/station/stationTheme.ts` | 运行时 | `resolveStationColors` | 计划修复（阶段4）公开小站颜色解析，核对检索结果明暗主题。 |
| `features/miao/MiaoTaskAgent.tsx` | `features/messages/AgentGlyphAvatar.tsx` | 运行时 | `AgentGlyphAvatar` | 计划修复（阶段4）经消息入口复用头像，复核缺图状态。 |
| `features/miao/MiaoTaskCard.tsx` | `features/assist/AIContextActions.tsx` | 运行时 | `AIContextActions`、`AIContextActionsHandle` | 计划修复（阶段4）经 assist 入口复用上下文菜单和操作类型。 |
| `features/miao/MiaoTaskCard.tsx` | `features/ui/uiPreferences.ts` | 运行时 | `componentUIPreference`、`gestureUIPreference`、`orderedUIComponents`、`uiButtonSlot`、`uiFontSize`、`uiRowGap` | 计划修复（阶段4）经 UI 入口读取偏好，复核默认值和已有账号偏好。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/ai/AITaskRetryAction.tsx` | 运行时 | `AITaskRetryAction` | 计划修复（阶段4）公开任务重试动作，验证一次点击只提交一次。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/ai/taskPresentation.ts` | 运行时 | `taskPhaseLabel`、`taskStatusLabel` | 计划修复（阶段4）公开状态文案函数，保持失败和重试状态。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/ai/useAITasks.ts` | 运行时 | `useAITasks` | 计划修复（阶段4）经 AI 入口复用任务状态，核对订阅生命周期。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/messages/messageUtils.ts` | 运行时 | `relativeTimeText` | 计划修复（阶段4）将相对时间文案归入共享展示层，核对双语显示。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/ui/uiPreferences.ts` | 运行时 | `isUIModuleVisible`、`uiFontSize`、`uiRowGap` | 计划修复（阶段4）经 UI 入口读取偏好，复核默认值和已有账号偏好。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/workspaces/AgentWorkspaceCard.tsx` | 运行时 | `AgentWorkspaceCard` | 计划修复（阶段4）经工作区入口展示协作卡片，核对点击去向。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/workspaces/useAgentWorkspaces.ts` | 运行时 | `useAgentWorkspaces` | 计划修复（阶段4）经工作区入口访问列表状态，复核切账号清理。 |
| `features/miao/MiaoTaskWorkspace.tsx` | `features/ai/AIInteraction.tsx` | 运行时 | `ContextReference`、`TaskStatus` | 计划修复（阶段4）经 AI 入口展示上下文和任务状态，复核卡片动作。 |
| `features/miao/MiaoTaskWorkspace.tsx` | `features/ai/AITaskRetryAction.tsx` | 运行时 | `AITaskRetryAction` | 计划修复（阶段4）公开任务重试动作，验证一次点击只提交一次。 |
| `features/miao/MiaoTaskWorkspace.tsx` | `features/messages/AgentIconAvatar.tsx` | 运行时 | `AgentIconAvatar` | 计划修复（阶段4）经消息入口复用 Agent 图标，核对默认形象。 |
| `features/miao/MiaoTaskWorkspace.tsx` | `features/site-document/SiteDocumentPreview.tsx` | 运行时 | `SiteDocumentPreview` | 计划修复（阶段4）经站点文档入口加载预览，复核鉴权和返回。 |
| `features/profile/PublicProfileScreen.tsx` | `features/station/stationProfileIdentity.ts` | 运行时 | `profileIdentityTags` | 计划修复（阶段4）公开资料标签映射，保持可见范围。 |
| `features/search/SearchScreen.tsx` | `features/agents/VoiceShortcutDock.tsx` | 运行时 | `VoiceShortcutDock` | 计划修复（阶段4）补齐语音快捷入口，复测搜索页拒权和取消。 |
| `features/search/SearchScreen.tsx` | `features/messages/AgentGlyphAvatar.tsx` | 运行时 | `AgentGlyphAvatar` | 计划修复（阶段4）经消息入口复用头像，复核缺图状态。 |
| `features/search/SearchScreen.tsx` | `features/voiceCalls/useVoiceCallActivity.ts` | 运行时 | `useVoiceCallActivity` | 计划修复（阶段4）经通话入口订阅状态，复测离页和来电。 |
| `features/session/sessionDefaults.ts` | `features/ui/uiPreferences.ts` | 运行时 | `defaultUIPreferences` | 计划修复（阶段5）经 UI 入口读取偏好，复核默认值和已有账号偏好。 |
| `features/session/useMessageActions.ts` | `features/assist/assistMessageSource.ts` | 运行时 | `AssistMessageSource`、`normalizeAssistMessageSource` | 计划修复（阶段5）经 assist 入口复用来源类型和解析，验证历史消息。 |
| `features/session/useMiaoxunSession.ts` | `features/agents/agentAccess.ts` | 运行时 | `agentAccessSnapshot`、`resolveAgentRemovalProduct`、`selectAgentProduct` | 计划修复（阶段5）经 Agent 入口复用访问判断，复核移除和权限变化。 |
| `features/session/useMiaoxunSession.ts` | `features/messages/agentIdentity.ts` | 运行时 | `assertAgentDirectoryIdentity` | 计划修复（阶段5）提取无页面依赖的身份校验入口，保留缺失身份的错误。 |
| `features/session/useMiaoxunSession.ts` | `features/station/albumAssistantAuthorization.ts` | 运行时 | `AlbumAIConsentVersion`、`albumAssistantConsent` | 计划修复（阶段5）公开相册授权契约，复测版本变化和未授权状态。 |
| `features/session/useMiaoxunSession.ts` | `features/ui/uiPreferences.ts` | 运行时 | `defaultUIPreferences` | 计划修复（阶段5）经 UI 入口读取偏好，复核默认值和已有账号偏好。 |
| `features/session/useRealtimeChannel.ts` | `features/messages/groupJoinNotice.ts` | 运行时 | `invalidateGroupJoinTasks`、`isGroupJoinResultKind` | 计划修复（阶段5）提取不加载消息 UI 的入群事件入口，复核实时失效。 |
| `features/settings/SettingsScreen.tsx` | `features/profile/BlockedUsersList.tsx` | 运行时 | `BlockedUsersList` | 计划修复（阶段4）由资料域公开黑名单组件，验证取消屏蔽。 |
| `features/settings/SettingsScreen.tsx` | `features/ui/uiPreferenceDiff.ts` | 运行时 | `describeUIPreferenceChanges`、`formatUIPreferenceValue` | 计划修复（阶段4）经 UI 入口读取偏好差异，复核预览与撤销。 |
| `features/site-document/SiteDocumentRenderer.tsx` | `features/station/StationMediaPreviewScreen.tsx` | 运行时 | `StationMediaPreviewScreen` | 计划修复（阶段4）经小站入口打开媒体，复核鉴权、关闭和返回。 |
| `features/agents/VoiceShortcutDock.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/agents/agentPresentation.ts` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/agents/useAgentAccessConfirmation.ts` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/assist/AIContextActions.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/assist/assistRequest.ts` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/assist/workspaceAssistContext.ts` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/auth/AuthScreen.tsx` | `features/session/useMiaoxunSession.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/media-retrieval/RetrievalResultCard.tsx` | `features/session/useMiaoxunSession.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/miao/MiaoTaskAgent.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/miao/MiaoTaskCard.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/assist/aiAssistTypes.ts` | 类型 | `AIAssistObjectReference` | 计划修复（阶段3）从 assist 入口只导入对象引用类型。 |
| `features/miao/MiaoTaskFeed.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/miao/MiaoTaskWorkspace.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/profile/AddFriendScreen.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/profile/BlockedUsersList.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/profile/ProfileMoreAction.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/profile/PublicProfileScreen.tsx` | `features/messages/MessagesScreen.tsx` | 类型 | `UserAvatarRenderer` | 计划修复（阶段3）从消息入口只取头像渲染契约，解除页面耦合。 |
| `features/profile/PublicProfileScreen.tsx` | `features/session/useMiaoxunSession.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/profile/ReportReasonSheet.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/profile/useProfileFlows.ts` | `features/session/useMiaoxunSession.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/qr/QRCodeSheet.tsx` | `features/session/useMiaoxunSession.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/search/SearchScreen.tsx` | `features/messages/messageTypes.ts` | 类型 | `UserAvatarRenderer` | 计划修复（阶段3）从消息入口只取头像渲染契约。 |
| `features/search/SearchScreen.tsx` | `features/session/useMiaoxunSession.ts` | 类型 | `ChatThread`、`Language` | 计划修复（阶段3）语言直引 models/language，其他类型经会话入口导入。 |
| `features/search/searchDirectory.ts` | `features/session/useMiaoxunSession.ts` | 类型 | `ChatThread`、`Language` | 计划修复（阶段3）语言直引 models/language，其他类型经会话入口导入。 |
| `features/session/sessionTypes.ts` | `features/assist/assistMessageSource.ts` | 类型 | `AssistMessageSource` | 计划修复（阶段3）经 assist 入口复用来源类型和解析，验证历史消息。 |
| `features/settings/AccountPasswordForm.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/settings/DeleteAccountSheet.tsx` | `features/session/useMiaoxunSession.ts` | 类型 | `AccountDeletionStatus`、`Language` | 计划修复（阶段3）语言直引 models/language，其他类型经会话入口导入。 |
| `features/settings/SettingsScreen.tsx` | `features/second-floor/secondFloorScroll.ts` | 类型 | `SecondFloorPageScrollProps` | 计划修复（阶段3）从二楼入口只取滚动参数类型。 |
| `features/settings/SettingsScreen.tsx` | `features/session/useMiaoxunSession.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/site-document/SiteDocumentMedia.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/site-document/SiteDocumentPreview.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/site-document/SiteDocumentRenderer.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/voiceCalls/VoiceCallAudioOutput.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/voiceCalls/VoiceCallBar.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/voiceCalls/VoiceCallSheet.tsx` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
| `features/voiceCalls/useVoiceCalls.ts` | `features/session/sessionTypes.ts` | 类型 | `Language` | 计划修复（阶段3）从 models/language 直接导入。 |
