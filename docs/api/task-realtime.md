# 任务与协作工作区实时事件

已认证的 App 会话通过现有 `/api/realtime` 接收本人有权读取的任务和协作工作区变化。服务端在 `connection.ready` 宣告 `events: ["tasks.changed", "workspaces.changed"]` 和增量合同 `taskChangesVersion: 1`。监听状态变化时发送 `connection.events.changed`，恢复后重新宣告；不可用时 `events` 为空。客户端按 `events` 判断能力。

```json
{ "type": "tasks.changed", "taskId": "<id>", "revision": 2 }
{ "type": "workspaces.changed", "workspaceId": "<id>", "revision": 2 }
```

迁移 097 在 `ai_tasks`、`agent_workspaces` 的插入和修订号更新上生成通知。同一事务回滚或没有更改修订号时不会发出事件。事件由 API 现有实时网关投递给对应账号仍有效的会话，不携带任务正文、状态详情或成果。触发器覆盖两个仓储的创建、领取、推进、成功、失败、中断、取消、确认与继续，以及管理端取消和重试。仅续租或追加与公开修订无关的写入不触发。

事件仅触发重新读取，无持久回放。原有 REST 读取、权限检查及修订号合并仍是权威。支持该能力且实时连接就绪时，相关轮询间隔为 30 秒。旧服务端、断线、重连或监听器失效时用 3 秒轮询，恢复后立即重新读取。旧客户端可继续使用原有 API 与轮询。

发布时由后端先应用 097 并重启 API，再发布客户端。回滚 API 或停用事件后，客户端仍可从原接口读取。
