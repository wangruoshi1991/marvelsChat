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
| `features/session/useMessageActions.ts` | `features/assist/assistMessageSource.ts` | 运行时 | `AssistMessageSource`、`normalizeAssistMessageSource` | 计划修复（阶段5）经 assist 入口复用来源类型和解析，验证历史消息。 |
| `features/session/useRealtimeChannel.ts` | `features/messages/groupJoinNotice.ts` | 运行时 | `invalidateGroupJoinTasks`、`isGroupJoinResultKind` | 计划修复（阶段5）提取不加载消息 UI 的入群事件入口，复核实时失效。 |
