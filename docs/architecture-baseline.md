# 移动端依赖基线与修复计划

2026-12-17，阶段 5 会话与协作依赖迁移后。[dependencies.json](../scripts/architecture/dependencies.json) 已清空，跨功能域运行时例外、仅类型例外和永久例外均为 **0 条**。基线按规则、依赖类别、来源文件和目标文件去重。[逐条处置说明](../scripts/architecture/dependencies-notes.md)

## 第二阶段变动

| 变动 | 消除条数 | 剩余条数 |
| --- | ---: | ---: |
| PR #34 合入后的 `b5294ba` | 0 | 356 |
| 媒体检索类型与校验迁到模型，共享同一 API 错误类 | 3 | 353 |
| UI 偏好类型从功能层迁到模型 | 13 | 340 |
| 通话、私聊送达与群回执能力从服务迁到模型 | 3 | 337 |
| 迁移来源排名前五的跨域导入 | 265 | 72 |

模型指向功能域、应用和服务实现的例外已清零。共享层和 API 指向功能域的例外也已清零。应用和功能域直接使用 `NativeModules` 的违规为 0，系统能力通过服务适配。

按能力类型迁移后的来源文件统计，`messages` 118 条、`station` 79 条、`second-floor` 26 条、`ai` 和 `workspaces` 各 21 条。五域的调用方按需使用 16 个目标域的 `index.ts`。旧二维头像渲染器经 `avatar/public.ts` 隔离，防止普通头像把旧小站代码带入主包。辅助请求格式化经 `assist/public.ts` 单独公开，避免把依赖 AI 和工作区的格式化路径引入所有辅助操作。语言类型从 `models/language.ts` 直接导入。

2026-12-17，会话拆分改用 Agent 访问、身份校验、相册授权和 UI 偏好的公开入口，移除 4 条运行时例外。第三轮将妙页任务卡片、任务流、会话默认值和设置页的偏好读取迁至 `features/ui` 公开入口，再移除 4 条运行时例外。检索结果卡片通过小站公开入口读取主题，移除 1 条运行时例外。

## 第三阶段变动

36 个旧路径调用文件已直接从 `models/language.ts` 导入 `Language`，包含跨功能域 31 个、应用层 3 个、会话域内部 2 个。`sessionTypes.ts` 和 `useMiaoxunSession.ts` 已移除该类型的重导出。

原有 36 条仅类型例外中，31 条涉及 `Language`，混合导入中的 `ChatThread` 与 `AccountDeletionStatus` 通过会话公开入口获取。另 5 条涉及 `UserAvatarRenderer`（2 条）、`AIAssistObjectReference`、`AssistMessageSource` 和 `SecondFloorPageScrollProps`，均改从所属域公开入口导入。跨域例外由 63 条降至 27 条。

## 第四阶段变动

妙页的 12 条展示和交互依赖改经所属域公开入口，跨域例外从 27 条降至 15 条。搜索 3 条、公开资料 1 条、设置 1 条和站点文档 1 条随后迁移，剩余 9 条。

搜索经 `agents/index.ts` 使用 `VoiceShortcutDock`。聊天草稿和协作面板经 `agents/public.ts` 读取 `agentScopeListLabel`，避免查询权限文案或会话读取访问状态时加载语音动画。

## 第五阶段变动

三批依次消除 4、3、2 条跨域深层引用，例外总数从 9 降至 5、2，最终清零。

| 来源域 | 本阶段移除 | 剩余例外 | 调用路径 |
| --- | ---: | ---: | --- |
| `agents` | 4 | 0 | 触感直接使用 `shared/haptics`，快捷卡片、身份校验和相册授权分别走 `miao`、`messages`、`station` 的 `public.ts` |
| `assist` | 3 | 0 | `ai/public.ts` 提供持久引用及任务文案，`workspaces/public.ts` 提供协作状态文案 |
| `session` | 2 | 0 | 消息来源从 `assist/public.ts` 解析，实时入群通知经 `messages/public.ts` 使相关查询失效 |
| **合计** | **9** | **0** | |

Metro iOS 生产依赖仅新增 `miao/public.ts`、`ai/public.ts` 和 `workspaces/public.ts`。在本次使用的六个功能域公开入口中，仅妙页入口加载了 `MiaoShortcutCard.tsx` 这一展示组件。运行时环和含类型依赖的环均为 0，`AIAssistObjectReference` 继续由辅助域定义。

## 新增例外预警与验收

**任何新增基线条目都必须在 PR 描述中说明原因**，包括同一 PR 删除了更多旧条目的情况。评审时逐项查看新增四元组，写清来源、目标、为何暂时需要、责任模块和预计修复阶段。同步维护逐条说明和本页统计。对历史例外反复增长的模块，先查新增依赖的实际调用，再决定是否需要新的公开接口。

1. 从仓库根目录运行 `./scripts/check-architecture.sh`。新增越界、过期基线、运行时环和直接原生调用会报错。含类型的环与行数变化供人工审查。
2. 用 `node --test __tests__/architecture/*.test.mjs` 验证架构规则。每次提交前后复核整仓与架构检查。删除基线后若对应依赖仍存在，恢复该条、标记修复中并查明真实引用。
3. CI 的 `Architecture check` 在整仓检查通过后只运行 `MIAOXUN_ARCHITECTURE_MODE=runtime-cycles ./scripts/check-architecture.sh`。临时草稿 PR #35 在运行器生成两个互相导入的模型文件，整仓通过后此步骤报告 `no-runtime-cycle` 并以 1 退出，验证后已关闭。[故障验收记录](https://github.com/wangruoshi1991/marvelsChat/actions/runs/49440781937/job/152189373183)
