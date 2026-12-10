# 群二维码与入群审批

## App 入口

- 群主或管理员在「群聊 → 聊天设置 → 群聊资料 → 群二维码」生成 24 小时有效的二维码。生成后当页显示。退出重进可以查看状态与到期时间，需要重新显示时须生成新码。确认重生成或停用后，旧码立即失效，已提交的申请保留。
- 登录后通过「讯 → + → 扫一扫」扫描群二维码。预览仅显示群名，点「提交申请」后进入待审批。群里须仍有启用的群主或管理员才可以用码申请。取消扫码或直接关闭预览均不提交。原名片扫码继续打开公开资料。
- 群主或管理员在「群聊资料 → 入群审批」查看待处理申请，确认同意或拒绝。申请人在「讯 → 任务 → 入群申请」或「妙 → 任务实时动态 → 入群申请」查看状态。待审批时可确认撤回，批准且当前仍在群中时可同步并打开真实会话。列表进入时读取服务端状态，也可手动刷新。
- 同意或拒绝后，这两个任务入口显示同一条结果提示和已读状态。点提示将该条消息标为已读，并把对应申请排在列表顶部。历史状态仍从「入群申请」查看。
- 写入回执未确认时，按页面提示重新读取二维码状态或申请列表。扫码后过期、二维码被停用、群权限变化、并发处理、账号不可用和群人数已满分别显示错误。群满时审批保持待处理。新申请上限为每群 50 条、每账号 20 条待审批。撤回或被拒后可使用有效二维码重新申请。

## API

所有端点校验当前 App Bearer 会话。bootstrap 和 sync 的 `chatGroupJoinApprovalEnabled` 控制入口，服务端独立执行权限。以下响应为 HTTP `data` 内的结构，成功响应使用 `Cache-Control: no-store`。

| 请求 | 调用者 | 正文与结果 |
| --- | --- | --- |
| `GET /api/chat-groups/:groupId/join-code` | 当前群主或管理员 | `{active,expiresAt}` |
| `POST /api/chat-groups/:groupId/join-code` | 当前群主或管理员 | 生成或替换，201 `{code,expiresAt}` |
| `DELETE /api/chat-groups/:groupId/join-code` | 当前群主或管理员 | 停用，`{active:false,expiresAt:null}` |
| `POST /api/chat-group-join/preview` | 持有有效码的已登录用户 | `{code}` → `{groupTitle}` |
| `POST /api/chat-group-join/requests` | 申请人 | `{code}` → `{request}`。新建为 201，已有待审批申请为 200 |
| `GET /api/chat-group-join/requests` | 申请人 | `{requests}`，本人待审批优先，最近更新排序，最多 100 条 |
| `POST /api/chat-group-join/requests/:requestId/cancel` | 申请人 | `{request}`，撤回待审批申请 |
| `GET /api/chat-groups/:groupId/join-requests` | 当前群主或管理员 | `{requests}`，待审批队列按提交时间排序 |
| `POST /api/chat-groups/:groupId/join-requests/:requestId/decision` | 当前群主或管理员 | `{decision:"approve"\|"reject"}` → `{request}` |

群二维码载荷为 `miaoxun://group-join/<code>`。凭据由服务端随机生成，申请 API 只从请求正文读取。项目内每群只有一个有效码。申请项包含 `id`、提交时的 `groupTitle`、`status`、`createdAt`、`updatedAt`、`threadId`。状态为 `pending`、`approved`、`rejected`、`cancelled`。申请人仅在通过且当前仍在群中时可取得本人的 `threadId`。管理视图增加 `applicant: {id,displayName}`，其 `threadId` 为 `null`。同一待审批申请重复提交沿用原记录，同一最终动作重试返回该状态，相反动作返回冲突。

- 无效、过期或停用码为 404 `GROUP_JOIN_CODE_INVALID`。他人或他群申请 ID 为 404 `GROUP_JOIN_REQUEST_NOT_FOUND`。
- 群角色不足为 403 `GROUP_PERMISSION_REQUIRED`，群资料不可访问为 404 `GROUP_NOT_FOUND`。
- 409 分别标识申请状态已变化 `GROUP_JOIN_REQUEST_RESOLVED`、待审批队列达到上限 `GROUP_JOIN_PENDING_LIMIT`、用户已在群中 `GROUP_MEMBER_ALREADY_ACTIVE`、群人数已满 `GROUP_MEMBER_LIMIT`、申请人账号不可用 `GROUP_JOIN_APPLICANT_UNAVAILABLE`。
- 生成和扫码申请按已登录账号限制请求频率，超过返回 429。

## 数据与发布

迁移 `079_chat_group_join_approval.sql` 建立码摘要和申请两张表。生成接口一次返回原始码，数据库仅保存其摘要和到期时间。申请提交与换码、停用和成员变更在同一群锁下校验，部分唯一索引约束每账号每群仅一个待审批申请。

同意入群时，状态、成员关系、个人会话、群资料投影和申请人的结果通知同事务提交。好友邀请已使申请人入群时，只更新申请及写入结果通知。拒绝时同步写入申请人通知，结果重试不重复写入。提交后沿用 `notification.changed` 通知申请人，成员投影变化继续通过 `threads.changed` 触发会话同步。新成员从加入后获得消息，曾经退群或被移出的成员恢复原会话及入群前留存的个人记录，离开期间的消息不补发。无 Worker 或外部供应商依赖。

发布顺序为备份、应用 079、升级全部 API，再验证候选客户端入口。旧 App 继续使用原群管理与名片流程。回滚保留迁移和申请数据，与服务端版本及候选客户端一起核对入口与查询行为。双端真机摄像头、弱网及生产验收分别记录。
