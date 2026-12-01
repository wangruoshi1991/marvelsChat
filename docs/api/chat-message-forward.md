# 普通聊天消息转发

`POST /api/threads/:threadId/messages/:messageId/forward` 使用 Bearer 会话鉴权。路径中的会话和消息 ID 来自当前账号可读取的本地副本。请求正文只接受两个 UUID 字段。

```json
{
  "targetThreadId": "11111111-1111-4111-8111-111111111111",
  "clientMessageId": "22222222-2222-4222-8222-222222222222"
}
```

首次发送返回 HTTP 201，重复提交相同来源、目标和请求键返回 HTTP 200。两者均返回 `{ "data": { "messages": [MessageDTO] } }`，其中包含发送者在目标会话中的消息副本。消息的 `metadata.forwarded` 为 `true`，发送者身份为实际转发人。服务端只从源消息复制原始正文、图片、录音、视频、文件和位置。原引用快照、原会话或源作者标识不在回执中。

来源与目标仅限单聊和群聊。已退出群聊的成员仍可转发自己可读取的历史。目标群聊要求当前成员资格，目标单聊要求双向好友关系及可用的对方账号。已隐藏或撤回的来源、Agent 和系统消息、贴图、名片、任务卡和创作预览均不接受新转发。

附件转发把已存储的媒体字节或位置数据复制到新附件记录，计入转发人的附件额度。新附件与目标消息及各接收者副本在同一数据库事务内提交，媒体下载沿用消息引用鉴权，目标接收者只获得新媒体副本的下载权限。同键重放会恢复当前的目标消息回执，无需再次读取原消息。转发已提交后，来源的删除和撤回只影响来源，目标转发可由转发人在既有撤回窗口内单独撤回。

同一账号用同一请求键更改来源或目标会收到 HTTP 409。客户端收到可重试的连接错误时可用原键再次提交。每个账号每小时可请求此端点 60 次，超过限制时返回 HTTP 429 和 `Retry-After`。

## 位置消息

支持端在认证 bootstrap、sync 返回 `chatLocationEnabled: true`。普通私聊及当前群成员从「+ → 位置」请求系统定位权限并以设备当前坐标打开选点页。移动地图把中心图钉对准要发送的位置，可放大、缩小、回到本次获取的定位，或搜索图钉附近并点选结果。确认页通过认证 `POST /api/location/resolve` 查询选定坐标对应名称和地址。搜索结果已含自己对应的 WGS84 坐标及地址，选中后直接展示。地址查不到时可重查或明确选择仅发送地图位置。关闭选点页丢弃迟到的查询结果，回到原聊天时不产生附件或消息。

用户确认后调用认证 `POST /api/threads/:threadId/attachments`，提交 `kind: "location"`、`latitude`、`longitude`，以及可选的 `label`（最多 160 个字符）和 `address`（最多 512 个字符）。请求头含 `Idempotency-Key`。无效坐标或文本返回 400，同键改变位置内容返回 409，其他账号的会话不可写。客户端验证返回的位置与提交一致，再调用原消息接口提交附件 ID。上传和消息发送失败各自沿用原请求键重试。名称和地址是发送方提供的展示文本，地图位置以坐标为准。

消息在 `metadata.attachments` 中保存坐标、标签、可选的地址和空下载地址。发送正文有简短的位置占位，供旧客户端显示及用于会话摘要。收件卡优先显示名称和地址，历史的坐标消息显示通用位置和地图入口。点卡片后才将坐标交给系统地图，收件人浏览位置无需定位权限。位置转发为目标会话写独立结构化副本，原消息撤回不影响已经发送的转发副本。沿用 PostgreSQL 附件及消息表、现有容量限制、撤回与增量同步，无新增迁移或 Worker。

选点能力有独立服务配置。认证 `GET /api/location/chat-map` 返回 `{map, search, attribution}`，配置缺失时界面说明地图或搜索不可用，仍可发送系统定位。认证 `GET /api/location/chat-map/tiles/:z/:x/:y` 代理配置的 256 像素标准 XYZ Web Mercator 图块，支持 2–18 级、PNG、JPEG、WebP。认证 `POST /api/location/chat-map/places` 接受图钉 `{latitude,longitude,query}`，查询配置的 Nominatim 兼容搜索端点，校验并返回附近最多 12 条 `{id,latitude,longitude,label,address?}`。通过提交搜索按钮或键盘请求，不做逐字联想。既有 AMap 地址反查仍用于 `/resolve`，与图块、地点搜索配置独立。

部署者在后端环境中显式配置 `CHAT_LOCATION_TILE_URL_TEMPLATE`、`CHAT_LOCATION_TILE_ATTRIBUTION`、`CHAT_LOCATION_SEARCH_URL` 和 `CHAT_LOCATION_PROVIDER_USER_AGENT`。图块模板的 `{z}`、`{x}`、`{y}` 放在路径或查询参数中。两项上游地址只接收管理员配置的 HTTPS 地址，客户端只提交有范围校验的网格索引、坐标与查询文字。使用允许服务端代理、显示署名和必要缓存的自有或授权提供商，并按供应商额度设置 `CHAT_LOCATION_TILES_PER_MINUTE`、`CHAT_LOCATION_SEARCHES_PER_MINUTE`。默认每进程总量分别为 240、30 次，每账号至多使用一半。供应商允许缓存的图块最多保存 120 秒，客户端响应仍标为私有且禁缓存。第三方仅收到显示图块所需的索引或显式提交的地点搜索内容，不接收妙讯 token。地图加载、限流和查询失败均显示重试入口或失败提示，无新表或 Worker。

## 多选转发

客户端在原聊天的消息气泡旁勾选，最多 20 条已加载消息。单条与多条转发共用搜索接收方、确认内容及取消流程。逐条转发按原消息顺序向选中的一个会话调用现有端点。确认后每条请求有独立请求键和结果，部分失败时只重试未确认项。此时返回原聊天会保留未确认项的勾选，对同一目标重试沿用原键。全部成功后回原聊天。确认前发现来源被删除或撤回时，客户端收起原内容并提示返回重新选择。

## 合并转发

支持端在认证后的 bootstrap 和 sync 返回 `chatMergedForwardEnabled: true`。普通私聊和群聊勾选至少两条可转发消息后，可选择合并转发。认证 `POST /api/threads/:threadId/messages/forward-merged` 接收 `{messageIds, targetThreadId, clientMessageId}`，依请求中的消息顺序打包 2–20 条不重复消息。首次成功返回 201，同键同顺序重放返回 200，响应沿用单条转发的消息数组。无权限、已撤回、已删除或不支持的来源使整次提交失败。合并后的卡片不能再次转发。

目标会话收到一条「聊天记录」，元数据 `mergedForward.itemCount` 提供真实条数。打开卡片调用认证 `GET /api/threads/:threadId/messages/:messageId/merged-forward`，使用当前账号在目标会话中的消息 ID。响应 `{data:{items:[{senderName,content,createdAt,attachments}]}}` 不暴露来源会话及来源消息 ID。原消息后来删除或撤回时，已提交的目标快照仍可按目标权限查看。删除本人的卡片副本后本人不可再读，撤回卡片后目标成员也不可再读卡片与对应附件。

合并快照与用于下载鉴权的附件引用复用 PostgreSQL 消息字段，在同一事务里写全部接收方。沿用附件额度及普通转发的每账号限流，无新迁移或 Worker。请求错误可使用原请求键重试，取消确认不提交。

## 多选删除

支持此功能的后端在认证后的 bootstrap 和 sync 中声明 `chatBatchDeleteEnabled: true`。普通私聊和群聊经「妙讯工具 → 更多 → 多选」进入原位勾选，底栏的删除和单条动作共用确认面板。取消保留勾选且不提交请求，全部成功后回原聊天。

`POST /api/threads/:threadId/messages/batch-delete` 要求 Bearer 会话鉴权，接受 `{ "messageIds": ["消息 UUID"] }`，每次 1–20 个不重复的 UUID，大小写变体视为重复。未登录返回 401，无权访问、会话不存在或不支持批量删除返回 404，参数无效返回 400。

`data.results` 按原请求顺序返回 `{messageId, status}`。`deleted` 表示本次删除，`already_deleted` 表示同一副本此前已删除，`unavailable` 表示请求中的消息在该会话不可用。部分失败时显示已确认数量和未确认的条目，重试只提交未确认项。安全重复提交返回已删除状态。数据库仅更新当前账号会话内消息副本的 `deleted_at`，其他成员的消息及附件访问沿用原权限。成功删除会向同一账号的在线会话推送消息 ID，并可由增量同步补齐。

单条删除在确认面板展示待删消息摘要。认证 `DELETE /api/threads/:threadId/messages/:messageId` 首次删除或重试同一已删除的本人消息副本均返回 `{data:{ok:true}}`。不存在或不属于当前账号会话的副本返回 404。普通聊天首次删除向本账号设备发布 `thread.messages.deleted`，重试保留原删除时间且无重复事件。App 记住已确认删除的消息 ID，迟到的历史响应无法恢复这些消息。正在编辑的回复若引用该消息，清除引用并保留文字草稿。删除确认与键盘发送交错时，保留当时的输入并提示重新发送。尚未确认的删除结果保留原引用和失败反馈。

## 图片原图

认证 `/api/app/bootstrap` 和 `/api/app/sync` 的 `chatOriginalImageEnabled: true` 声明服务端支持原图。支持原图导出的客户端在普通私聊和群聊相册里提供「原图」勾选，一次选择共用同一模式。系统原图可能带拍摄位置、方向等元数据，客户端在发送前显示提示。Android 10 及以上另需照片位置元数据权限才能读取未脱敏的文件。准备任一张失败时保留勾选，释放该次已导出的文件。

沿用认证 `POST /api/threads/:threadId/attachments/upload` 及 `application/octet-stream` 正文。原图附加 `X-Miaoxun-Attachment-Image-Mode: original`，种类为 `image`，MIME 为 `image/jpeg`。单个静态 JPEG 必须可解码，原文件上限为 8 MiB、2500 万像素。普通上传省略此请求头，服务端按现有流程旋转、缩放和编码。其他模式值及非图片上传使用该头均返回 400。不支持或无法解码的文件返回 415，超过字节限制返回 413。

原图上传成功及同键重试返回 HTTP 201、`{data: ChatAttachmentDTO, imageMode: "original"}`，附件字节数须与本地文件相符才可提交消息。原图模式纳入幂等校验，同键更改模式或文件返回 409。成功后仍以原附件 ID 提交消息，接收端沿用 JPEG 附件结构及私有内容地址。鉴权下载与转发保留存储字节。新客户端把聊天 JPEG 原文件交给系统相册保存。发送、读取、撤回及容量校验沿用现有规则，无新增数据库迁移或 Worker。

## 视频附件

支持视频的后端在鉴权后的 `/api/app/bootstrap` 和 `/api/app/sync` 返回 `chatVideoEnabled: true`。普通私聊和群聊沿用消息附件接口。上传使用 `POST /api/threads/:threadId/attachments/upload`、`X-Miaoxun-Attachment-Kind: video` 和 `X-Miaoxun-Attachment-Mime: video/mp4`。接受扩展名 `.mp4`、单条 H.264 视频轨及可选的单条 AAC 音轨，上限 8 MiB 与 60 秒。服务校验容器、轨道声明和时长，播放由系统解码器完成。其他编码和容器暂不可用。

迁移 `073_chat_video_attachments.sql` 扩展附件类型并保留已有字节和类型约束。服务从引用及会话权限授权每次下载。双端播放器只读取短期的 App 私有副本。关闭预览或退出会话时取消下载并清理副本，播放 URL 无账号令牌。转发后的新附件遵循本文的独立副本和撤回规则。
