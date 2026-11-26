# 会话内查找聊天记录

在普通私聊或群聊打开「聊天设置 → 查找聊天记录」。可以输入关键词，也可以选日期、图片、视频、文件或语音。群聊还可选发过消息的成员。可以把几项条件一起用，点「搜索」才提交。按下重置清除条件与结果。日期支持单日和连续日期，客户端以设备本地自然日计算边界。

「聊天图片」和「聊天文件」分别打开同一全屏搜索页，立即读取 `image` 或 `file` 类别。可继续组合条件或翻页。返回先回到聊天设置，关闭设置后回到原聊天阅读位置。

结果显示消息摘要、附件名称、发送者和时间。点结果跳回原消息。超出已加载范围时打开消息附近的独立历史窗口，可以点「回到最新」。改筛选条件或离开搜索页后，旧请求结果失效。搜索失败可按当前条件重试。聊天记录清空会重置搜索，已同步删除或撤回的结果会从列表移除。 [历史定位](chat-message-history.md)

## 搜索消息

`POST /api/threads/:threadId/messages/search` 使用当前 App 会话的 Bearer token。请求至少含一项查询条件，多个条件同时匹配。

| 字段 | 含义 |
| --- | --- |
| `q` | 可选。去除首尾空白后 1 至 200 字符，按正文匹配 |
| `startAt`、`endBefore` | 可选。带时区的 RFC 3339 时间，分别含起点和排除终点 |
| `senderUserId` | 可选。仅群聊可用，匹配历史消息中的实际发送者 UUID |
| `attachmentKind` | 可选。选择 `image`、`video`、`audio`、`file` 之一 |
| `limit`、`cursor` | 页大小默认 30、范围 1 至 50，可传同一筛选条件的下一页游标 |

```json
{
  "q": "报告",
  "startAt": "2026-11-24T00:00:00+08:00",
  "endBefore": "2026-11-25T00:00:00+08:00",
  "attachmentKind": "file"
}
```

响应为 `{"data":{"items":[…],"nextCursor":null}}`，按发送时间和消息 ID 倒序。每条为调用者自己会话副本里的可见消息。附件分类依据关联的附件记录，聊天记录合并转发卡片不按内嵌附件分类。正文匹配沿用 PostgreSQL locale，百分号、下划线和反斜线按字面值处理。排除已撤回、已删除、Agent 消息和工作区贡献。原关键词请求与分页调用继续可用。

## 群聊历史发送者

`GET /api/threads/:threadId/messages/search/senders` 使用相同认证，仅用于普通群聊。支持可选的 `q`、`limit` 和 `cursor`。返回 `{"data":{"items":[{"userId":"…","displayName":"…"}],"nextCursor":null}}`。候选按发送者 UUID 排序，姓名取该发送者最近一条可见消息的记录。退出群聊后仍可查询本人留存的消息及其中的发送者。

两条接口均验证账号和普通会话归属，按当前历史版本读取，响应带 `Cache-Control: private, no-store`。游标绑定账号、会话、条件和历史版本。无效请求或游标返回 400，未登录返回 401，无权限读取或会话类型不支持时返回 404，历史清空后的游标返回 409 `CHAT_HISTORY_CHANGED`，查询超过 1.5 秒返回 503 `CHAT_SEARCH_TIMEOUT`。App 在 bootstrap 或 sync 返回 `chatHistoryFiltersEnabled: true` 时展示筛选入口。

迁移 `077_chat_history_sender_search.sql` 为当前历史版本的可见群消息增加发送者索引。迁移不改消息数据，发布时先应用迁移再更新 API。功能不调用 Worker 或外部供应商。

## 隔离回归

使用已经迁移的 loopback `*_migration_test` 数据库设置 `DATABASE_URL`。

```bash
MIAOXUN_DOTENV_ENABLED=false RUN_CHAT_MESSAGE_SEARCH_POSTGRES=1 \
  NODE_ENV=test DEFAULT_ADMIN_ENABLED=false \
  node --test backend/test/chat-message-search-postgres.test.js
```
