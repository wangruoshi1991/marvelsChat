# 会话列表管理

普通私聊和群聊在讯页点按进入原聊天，左滑打开「置顶」「标为未读」和「更多」。已置顶或未读的会话提供反向动作。长按或读屏的「会话操作」也能进入操作菜单。「更多」包含免打扰、删除会话和清空聊天记录。删除与清空均须明确确认，取消没有写入。隐藏的会话从讯页、未读汇总和最近转发目标中移除，互为好友时仍可从联系人打开已有私聊。

聊天右上角的「聊天设置」也可修改消息免打扰。服务提供会话管理能力时，「聊天记录管理 → 清空聊天记录」打开全屏确认页。成功后回到当前聊天，失败保留确认页并展示错误，取消回到设置。

## 已认证接口

`GET /api/app/bootstrap` 和 `GET /api/app/sync` 返回 `chatThreadManagementEnabled: true` 后，App 展示这组入口。普通聊天的管理操作只接受调用者自己的账号会话副本。群成员自行退出后仍可管理自己留存的历史。

`GET /api/threads/:threadId/state` 返回当前会话状态，包括 `readSequence`、`unreadSequence`、`pinned`、`muted`、`manualUnread`、`hidden`、`preferencesRevision` 和 `historyRevision`。写入接口返回更新后的状态，App 在服务端确认后更新列表。

| 操作 | 请求 | 结果 |
| --- | --- | --- |
| 置顶、免打扰、标为未读 | `PATCH /api/threads/:threadId/preferences`，提供 `pinned`、`muted`、`manualUnread` 中的至少一项，可带 `baseRevision` | 更新对应属性。手动未读表示一个圆点，已有真实未读继续显示实际数量 |
| 标为已读 | `POST /api/threads/:threadId/read`，可提供 `readThrough` 和 `baseRevision` | 按已确认的消息位置推进本人已读，匹配偏好版本时清除手动未读 |
| 删除会话 | `POST /api/threads/:threadId/hide`，提供 `baseRevision` | 从本人列表移除并保留聊天记录、偏好和账号会话。有真实新消息时重新出现 |
| 清空聊天记录 | `POST /api/threads/:threadId/clear-history`，提供 `baseRevision` | 软删除本人会话已有消息，清除实际和手动未读，保留会话及置顶、免打扰设置 |

两种确认型操作使用当前会话偏好版本。状态冲突返回 409，找不到本人会话副本或超出接口适用范围返回 404。失败时显示错误，并尝试读回当前状态。收到冲突或丢失清空、删除的回执时，App 不自动重复写入。已有聊天设置里的免打扰沿用偏好接口。

## 数据与设备同步

迁移 `075_chat_thread_management.sql` 在 PostgreSQL 增加手动未读、隐藏状态、会话历史版本和变化时间，并以默认版本 0 保留旧会话和旧消息。清空与发送按既有会话锁序串行处理。旧记录保留删除标记与幂等键，迟到的历史、搜索、增量或实时消息按历史版本处理。新消息携带目标会话自己的历史版本及偏好版本。同账号通过认证 `/api/realtime` 的 `thread.management.changed`（`threadId` 和 `state`）及增量同步收到状态，其他成员不接收本人操作事件，保留各自副本。置顶和手动未读不改变送达回执，免打扰当前用于会话内偏好与展示。

升级时先在隔离环境验证从 074 应用 075，再发布 API 和客户端。回滚 API 可保留新增列。已经确认的清空按软删除记录保留。该功能不调用 Worker。
