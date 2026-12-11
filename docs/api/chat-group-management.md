# 群聊资料与管理权限

普通群聊从「聊天设置 → 群聊资料」进入。当前群成员可以查看群名称、公告、名单和角色。群主、管理员可以编辑资料和从当前好友中邀请成员。普通成员可以退出。群主须先转让给其他成员才能退出多人群，可退出只有自己的群。群主和管理员也可使用[群二维码与入群审批](chat-group-join.md)。群成员可设置自己的[群内昵称](chat-group-mentions.md)。

| 动作 | 群主 | 管理员 | 普通成员 |
| --- | --- | --- | --- |
| 读取群资料与名单 | 可以 | 可以 | 可以 |
| 改群名称、公告，邀请当前好友 | 可以 | 可以 | 无权限 |
| 移出普通成员 | 可以 | 可以 | 无权限 |
| 移出管理员 | 可以 | 无权限 | 无权限 |
| 设置或取消管理员、转让群主 | 可以 | 无权限 | 无权限 |
| 临时禁言和解除禁言 | 可管理管理员、普通成员 | 可管理普通成员 | 无权限 |
| 撤回其他成员的群消息 | 可以 | 可撤回普通或已离群成员的消息 | 无权限 |
| 主动退出 | 多人群须先转让 | 可以 | 可以 |
| 解散群聊 | 可以 | 无权限 | 无权限 |

移出、调整角色、转让和退出均须明确确认。取消没有写入。权限或版本变化会显示错误，刷新后由用户重新确认。失去群成员资格后仍可从原会话查看创建的个人副本、已有附件和聊天搜索。群资料与名单、发送新消息、上传新附件、群输入提示和转入该群不可用。重新受邀后恢复同一个会话副本，离开期间的消息不补发。

群主可以在群聊资料选择「解散群聊」并确认。解散撤销群二维码，关闭待审批申请，并向当时的每位成员发送站内通知。同步完成后，「讯 → 对话」移除已解散群的会话行及其未读数。用户仍可在「讯」页搜索群名并打开只读聊天记录。解散和主动退出是独立操作。

## API

接口使用当前 App 会话的 Bearer token。bootstrap 和 sync 返回 `chatGroupManagementEnabled` 后展示新入口。群会话 DTO 增加 `groupManagementRevision` 和 `groupMembershipStatus`，状态值为 `active`、`left`、`removed`。

| 请求 | 正文或响应 |
| --- | --- |
| `GET /api/chat-groups/:groupId` | 返回 `{id,title,announcement,revision,role,members,maxMembers}` |
| `PATCH /api/chat-groups/:groupId` | `{baseRevision,title?,announcement?}`。至少一项，名称最多 80 字符、公告最多 500 字符，可清空公告 |
| `POST /api/chat-groups/:groupId/members` | `{baseRevision,memberUserIds}`。每次 1 至 49 位不同的当前双向好友，每群最多 50 人 |
| `DELETE /api/chat-groups/:groupId/members/:userId` | `{baseRevision}`，移出指定成员 |
| `PATCH /api/chat-groups/:groupId/members/:userId` | `{baseRevision,role}`，角色为 `admin` 或 `member` |
| `PATCH /api/chat-groups/:groupId/members/:userId/mute` | `{baseRevision,duration}`。可选 `10m`、`1h`、`24h`、`7d` 或 `clear` |
| `POST /api/chat-groups/:groupId/ownership` | `{baseRevision,userId}`。目标为仍在群且账号启用的成员，原群主成为普通成员 |
| `DELETE /api/chat-groups/:groupId/membership` | 退出当前账号，回执包含 `ok` 及 `groupManagementRevision` |
| `DELETE /api/chat-groups/:groupId/disband` | 群主提交 `{baseRevision}`；回执包含 `ok` 及 `groupManagementRevision` |

群资料包含 `canDisband`，只有群主为 `true`。一般写入成功返回跟群资料读取相同的完整状态，退出和解散返回各自回执。角色为 `owner`、`admin` 或 `member`，名单项包含 `id`、`name`、`avatarText`、`role`。当前成员列表旧接口继续返回原精简格式。前端从已认证的好友关系分页选择邀请对象，后端独立检查双向好友和当前群角色。失败包含无访问权限的 404、角色权限不足的 403、群版本变化的 409 `GROUP_STATE_CHANGED`、超出人数的 409 `GROUP_MEMBER_LIMIT` 和多人群群主不能直接退出的 409 `GROUP_OWNER_TRANSFER_REQUIRED`。

## 群成员禁言

群主和管理员从「聊天设置 → 群聊资料 → 成员」进入，选择禁言时长后确认，也可单独确认解除。取消无请求。群主可以管理管理员和普通成员，管理员可以管理普通成员，所有人均不能禁言自己或群主。操作基于当前 `baseRevision`。版本变化返回 409 `GROUP_STATE_CHANGED`，客户端刷新后由操作者重新确认。旧版本客户端可继续查看原群列表和历史。

bootstrap 和 sync 以 `chatGroupMemberMuteEnabled` 开放入口。本人群会话的 `groupMutedUntil` 返回 ISO 截止时间或 `null`。名单中只有本人和具备操作权限的管理者可见目标的 `mutedUntil`，其他群成员无法查询。到期由 PostgreSQL 时钟判定。离群、重新入群或接任群主清除禁言，晋升管理员保留尚未到期的禁言，群主可以解除。

禁言只影响目标在该群的新发消息、单条及合并转入、附件上传和新的输入提示。收到消息、历史、附件读取和个人删除仍可正常使用。App 保留草稿并展示截止时间。新写入被拒绝时返回 403 `GROUP_MEMBER_MUTED`，`error.details` 带本人 `mutedUntil` 和 `groupManagementRevision`，服务端在原事务锁下校验。之前已提交的同键重放仍沿用原回执。群内正在输入的旧提示会按原规则停止或在六秒内过期。群公告确认、站内通知和免打扰继续使用各自合同。

迁移 `084_chat_group_member_mute.sql` 在成员记录增加可空的截止时间，并在群主变化时清理新群主的禁言。同一群事务锁串行化成员管理、发送和转发。群管理事务先锁定受影响的会话行，再写入同步时间戳。提交后发送 `threads.changed`，离线成员从正常增量同步读取。超时失效在读取和写入时计算，沿用现有 API 与数据库，无新增 Worker。上线先停写及备份，应用 084 后切换所有 API 进程，最后开放客户端入口。084 约束要求离群同时清除禁言，旧程序连接新库会因迁移账本不匹配而无法就绪，回退须依照匹配制品与备份的恢复流程。

## 管理撤回群消息

群主和管理员在可操作的群消息上「长按 → 妙讯工具 → 更多 → 管理撤回」。确认后调用带当前 App 会话 Bearer token 的 `POST /api/threads/:threadId/messages/:messageId/recall`，正文为 `{"mode":"moderation"}`。取消没有请求或写入。bootstrap、sync 返回 `chatGroupModeratedRecallEnabled`，当前活跃群会话同时提供本人 `groupRole`。客户端提示以实际 API 回执为准。

本版管理撤回窗口为消息副本创建后 24 小时。群主可撤回其他发送者的消息。管理员可撤回普通成员、已离群成员的消息。发送者可在发出后 60 秒内撤回自己的消息，离群后仍可撤回本人可见的原始消息。服务端在群行锁内重新检查管理撤回操作者与目标发送者的当前角色，并校验本人可访问的会话副本及消息来源。一次成功写入后，同一消息的普通撤回与管理撤回并发、重试由已提交状态决定。授权变化时重新检查权限。

| 结果 | 合同 |
| --- | --- |
| 成功、已撤回 | 200，返回本人的消息副本。管理撤回在 `metadata.groupModeratedRecall` 返回 `true`，聊天显示「管理员撤回了一条消息」。后台消息元数据保留实际操作者 ID，公开消息不返回它 |
| 无权限 | 403 `GROUP_MODERATED_RECALL_PERMISSION_REQUIRED`，适用于权限已变化、目标受保护或处理本人消息 |
| 会话、消息不可访问 | 404，包含本人已删除的目标副本 |
| 不支持 | 400 `GROUP_MODERATED_RECALL_UNSUPPORTED`，适用于普通群聊以外或不具备本群消息来源的目标 |
| 超时或缺失历史请求标识 | 409 `GROUP_MODERATED_RECALL_EXPIRED` 或 `GROUP_MODERATED_RECALL_UNTRACKED` |

撤回与所有已送达副本、引用预览、附件访问和未读提及标志在 PostgreSQL 同事务更新。已退出成员的原群历史收到对应修正。个人删除继续有效。撤回合并转发会撤下该卡片及其独立附件副本，原会话中仍有效的内容保留。本人没有原消息副本时，新引用只返回 `replyTo.unavailable`，没有作者、正文和跳转 ID。撤回也会清理旧版已保存的无跳转引用预览。已认证实时事件与增量同步更新客户端，失败不会广播变更。此操作复用现有消息元数据和附件读取权限，无需新增迁移、Worker 或供应商。

## 数据、同步和发布

迁移 `078_chat_group_management.sql` 添加群主、公告、管理版本、成员角色和离开原因。创建者保留为建群幂等主体。既有群优先选择仍在群且账号启用的创建者，否则按账号可用性、创建者和加入顺序回填。注销账号导致群主消失时，优先在现有启用成员中由管理员接任。同一优先级按较早加入和用户 ID 决定。临时停用保留成员身份和角色。

服务端对群资料、成员资格变更和消息扇出使用同一群锁。群版本、名单和本人会话投影在一个事务内变更。成功提交后向受影响账号发 `threads.changed`，App 从正常增量同步拉取权威投影。离开群的账号只收到自己离开的变化，之后群资料变更不会同步给其历史副本。

解散复用现有表。群主清空、当前成员离开、会话投影、二维码删除、未决入群申请关闭及站内通知在同一事务提交。当前成员会话的 `groupMembershipStatus` 仍为 `left`，`status` 显示「群聊已解散」。既有离群成员的会话与历史记录保留原状态。解散后原群无活跃成员，旧二维码失效，群资料、加入和发送入口不可用。客户端只有从新版后端读到 `canDisband:true` 才显示操作入口。

发布时先备份，应用 078 后切换 API，验证旧会话和建群幂等，再更新客户端。新管理写入需要所有线上 API 进程升级后再开放给候选客户端。回滚保留新增字段和已有历史，在隔离环境确认旧 API 对迁移后的只读兼容。无需 Worker 或外部供应商。
