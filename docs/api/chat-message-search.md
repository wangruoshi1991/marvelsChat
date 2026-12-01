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

## 会话图片浏览

认证 bootstrap 和 sync 声明 `chatImageHistoryEnabled: true` 后，普通私聊和群聊点开照片，可在黑底查看器内沿时间顺序翻阅本会话图片。同条消息里的照片按发送时的附件顺序展示，打开时定位到点中的那一张。接近边缘时会加载该方向的下一批，失败可在当前图片上重试。退出返回原聊天和原阅读位置。合并转发记录内的照片沿用该记录独立预览。客户端接到未声明该能力的服务端时，保留同条消息内的独立预览入口。

`GET /api/threads/:threadId/messages/images` 要求 Bearer 会话鉴权，响应禁止共享缓存。首次传 `around=<当前图片消息 ID>`，返回 `{items, olderCursor, newerCursor, historyRevision}`。每侧默认最多 8 条图片消息，可通过 `limit` 指定 1 至 24。翻页传 `direction=older|newer` 和对应的 `cursor`，返回 `{items, nextCursor, historyRevision}`。两种请求不能混用。每批 `items` 由旧到新，每条含 `{messageId, images}`。图片只返回真实的附件公开字段，文件内容继续通过认证下载接口获取。游标为空表示该方向已到边界，游标使用微秒和消息 ID 排序，无总条数截断。

查询只读当前账号在普通会话中可见的图片消息，排除撤回、删除、失效附件和合并转发记录。退出群聊后仍可访问本人留存历史。游标绑定账号、会话、方向与历史版本。无效游标返回 400，非本人会话或已隐藏的起始消息返回 404，历史版本变化返回 409 `CHAT_HISTORY_CHANGED`。本地收到撤回、删除和清空事件后，使相应图片或查看器失效。保存照片沿用系统相册权限。新迁移 `086_chat_image_pagination.sql` 仅增加部分索引，先迁移再更新 API。无 Worker 或外部供应商调用。

## 隔离回归

使用已经迁移的 loopback `*_migration_test` 数据库设置 `DATABASE_URL`。

```bash
MIAOXUN_DOTENV_ENABLED=false RUN_CHAT_MESSAGE_SEARCH_POSTGRES=1 \
  NODE_ENV=test DEFAULT_ADMIN_ENABLED=false \
  node --test backend/test/chat-message-search-postgres.test.js
```
