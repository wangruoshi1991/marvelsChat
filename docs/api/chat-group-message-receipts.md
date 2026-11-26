# 群聊消息送达与已读

群聊中，只有原发送者能查看自己消息下方的送达数和已读数。服务端只返回人数，不提供成员名单、时间、设备或登录会话。小群里可能通过人数推断某位成员是否已读。「聊天设置 → 本群共享已读状态」默认关闭，每位成员自行设置，群主和管理员不代为开启。个人会话未读游标和群公告确认独立运行。

## 状态

| 状态 | 条件 |
| --- | --- |
| 已发送 | 服务器已持久化发件副本 |
| 送达 | 至少一个已认证的收件客户端在前台打开群聊并实际加载该副本，服务端验证并写入 ACK |
| 已读 | 服务端确认当前共享版本后，消息须在前台聊天连续可见至少 350 毫秒。短消息须完整出现，长消息可占据至少 50% 的消息视口。移出视口、进入后台、打开覆盖页或共享版本变化会取消等待。成功确认已读也确认送达 |

以账号合并多台设备的回执，同一成员只贡献一份计数。设备回到前台后，从当前聊天中实际加载的最近 200 条收件分批补送达。已读以独立的可见事件为准，应用进入后台或打开遮挡聊天的页面时暂停。客户端在会话前台每 5 秒查询当前加载的最近 50 条本人发件，查询失败显示回执未更新。服务端广播、用户在线以及个人 `/read` 都不产生公开已读。085 以前的消息不显示数字。已读为 0 表示无人完成可披露的确认，关闭共享的成员可能已经看过。

## 接口

bootstrap 和 sync 返回 `chatGroupMessageReceipts: {version:1}` 后，客户端启用以下接口。所有接口均要求有效登录、自己的普通群会话以及当前有效群成员身份，响应禁止缓存。每个 ID 列表去重且限制 50 项，账号限流为每 API 进程 120 次/分钟。

| 方法与路径 | 请求与响应 |
| --- | --- |
| `GET /api/threads/:threadId/group-message-receipts/preference` | 返回 `{shareReadReceipts,preferenceRevision}` |
| `PATCH /api/threads/:threadId/group-message-receipts/preference` | 提交 `{shareReadReceipts,baseRevision}`，返回当前设置。版本冲突返回 409 `GROUP_RECEIPT_PREFERENCE_CHANGED` |
| `POST /api/threads/:threadId/group-message-receipts/ack` | 提交 `{deliveredMessageIds,readMessageIds,readPreferenceRevision?}`，使用本账号收到的消息副本 ID。返回 `{acknowledgedDeliveredMessageIds,acknowledgedReadMessageIds,shareReadReceipts,preferenceRevision}` |
| `POST /api/threads/:threadId/group-message-receipts/status` | 提交 `{messageIds}`，使用本人发件 ID。返回 `{receipts:[{messageId,recipientCount,deliveredCount,readCount}]}` |

认证失败 401，群会话不可用 404，参数错误 400，频率超限 429。查询仅返回本人仍可查看、未撤回且具备回执合同的发件。ACK 跳过无关消息、自发消息、已删除或已撤回的收件副本以及读取版本过期的项。网络失败保留发送、失败或未确认的真实状态，重试使用原消息 ID。设置失败保留当前服务端分支的已确认状态并允许重试。

## 数据与发布

迁移 085 给新群消息记录发送时的真实收件人数，包含单条和合并转入。后来加群的账号不会进入此前消息的分母。群内消息副本存储按账号合并的送达和已读，历史记录无回填。个人删消息后不能为该副本提交新 ACK，已记录的确认仍依原规则计数。离群、账号停用或关闭共享，该成员不再贡献已读。退出后重入从关闭状态开始。新一轮共享须以新版本重新确认。已记录送达可在离群或停用后计数，账号删除清理其个人副本和确认，原始分母保持。撤销在 API 查询即时生效，客户端在下一次成功刷新时更新。

使用同版客户端隔离验证后，在维护窗口备份、停止旧 API 写入、应用 085，启动同迁移账本的 API 并检查 readiness，再开放新客户端。无新增 Worker、实时通知或外部服务。旧 App 沿用既有会话接口。若需回退，使用匹配迁移账本的制品或依据恢复流程处理。 [数据库恢复手册](../database-recovery-owner-guide.md)
