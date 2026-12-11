# 群公告变更提醒与确认

## 使用方式

群主或管理员从群聊「聊天设置 → 群聊资料 → 编辑群资料」编辑公告。输入框下方实时显示已输入长度和 500 个 UTF-16 单元上限。点保存后可预览正文并再次确认发布或清除。返回编辑保留内容，离开确认不提交。仅改群名沿用普通保存。重复提交相同公告不产生新版本。

讯页群会话及群聊内容上方会提示「群公告更新」。点讯页提示直接打开详情，保留普通消息的未读状态。从群聊资料也可查看当前公告。打开、阅读、关闭没有已读写入。成员点「确认已读」才清除本人的站内提醒。发布者提交时确认本次公告。群主和管理员在详情看当前启用成员的确认人数及人数总计。普通成员只知道自己的状态。每次发布新内容都会重新要求确认，清空公告会清除提醒。新加入的成员可以查看并确认最新公告，重新加入同一群的成员保留对同一版本的确认。原本的免打扰继续控制原有消息提醒，站内仍可查阅待确认公告。

## API

bootstrap 和 sync 的 `chatGroupAnnouncementReadEnabled:true` 开启 App 的入口。普通群聊会话返回 `groupAnnouncementVersion` 和 `groupAnnouncementUnread`，两者按成员本人投影。回执事件不带公告正文，App 重新读取当前已授权数据。

| 请求 | 权限与含义 |
| --- | --- |
| `PATCH /api/chat-groups/:groupId` | 当前启用的群主、管理员提交 `{baseRevision,title?,announcement?}`。公告最多 500 个 UTF-16 单元，空串清除，沿用群资料版本冲突规则。群资料 GET 与更新回执含 `announcementVersion` 和本人的 `announcementUnread` |
| `GET /api/chat-groups/:groupId/announcement` | 当前启用成员只读当前公告及本人确认状态 |
| `POST /api/chat-groups/:groupId/announcement/read` | 当前启用成员提交 `{version}`，仅可确认当前版本 |

公告 GET 与 POST 都使用 `Cache-Control: private, no-store`，成功响应为 `{data:{version,content,updatedAt,needsConfirmation,confirmed,confirmation?}}`。`updatedAt` 是 UTC ISO 8601 时间，旧版默认 `null`。当前公告为空或迁移前遗留时，`needsConfirmation` 和 `confirmed` 均为 false，POST 对当前版本无写入。已明确确认当前公告时 `confirmed:true`，当前仍待确认时 `needsConfirmation:true`。管理者对可确认的公告额外收到 `confirmation:{confirmedCount,memberCount}`，只含总数。

未认证为 401，非成员、已离群、停用或群不存在由现有身份和访问规则返回 401 或 404。普通成员修改公告返回 403。正文与版本格式错误返回 400。公告已更新时旧确认返回 409 `GROUP_ANNOUNCEMENT_CHANGED`，客户端刷新并等待用户重新确认。重复确认当前版本幂等。写入失败或未收到回执时，客户端核对当前版本及本人状态，仍未确认则显示可重试错误。编辑失败保留草稿，群资料版本冲突可刷新后重新审阅并保存。

## 数据与发布

迁移 `082_chat_group_announcement_receipts.sql` 在群记录增加公告版号和更新时间，在成员记录增加最后确认版号。保持旧公告内容，版本从 0 开始，存量公告无新增提醒。公告修改、发布者确认及群投影在行锁和同一事务内完成。成员确认也用群行锁与版本检查。确认只更新当前账号的回执，提交后同步该账号其他设备与有权读取人数的管理者。角色判断以当前数据为准，阅读确认独立于普通消息读游标、已读提及、消息置顶和历史清空。功能无需 Worker、推送服务或外部供应商。

发布时先应用 082，再停止旧 API 写入并切换到支持版号的 API，再分发 App。若回滚到版本化公告之前的 API，先暂停公告编辑，避免旧 API 修改正文却沿用原确认状态。保留新增字段及已有公告数据。
