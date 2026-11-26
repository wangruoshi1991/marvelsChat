# 妙讯对标微信聊天的范围与现状

范围覆盖个人微信 iOS 和 Android 中，从会话列表进入单聊、群聊、通话与聊天设置，再到通知、跨设备和记录管理的完整路径。位置、名片、小程序、转账和红包按聊天内的发送、展示与领取入口核对，相关平台能力单独确认。首轮表格记录 11 月 25 日实现前的源码基线。后续完成情况和剩余项见 [Build 70 反馈与全项目复核](2026-11-25-build70-project-review.md) 和 [当前交接](../handoffs/CURRENT.md)。微信公开帮助可验证部分入口，版本、平台差异和完整手势仍待设备对照。

## 可以查到的参考

- **微信官方帮助。** 公开帮助确认聊天右下角「+」有照片和拍摄入口，长按后可在原聊天选择多条消息并从底部执行收藏。群聊记录查找支持按群成员或类别筛选。帮助中心另有群主权限、群通话、手机间迁移和电脑备份恢复等路径。照片逐步确认、逐条与合并转发的当前界面及删除文案需按实际版本核对。 [照片与拍摄](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=1208117b2mai141125i7rrur&opcode=2&plat=android&t=help_center/w_topic_detail) · [多选收藏](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=160317zv3yub160317uavuea&opcode=2&plat=android&lang=en&t=help_center/w_topic_detail) · [查找聊天记录](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=120813euejvf1410233ieyvr&opcode=2&plat=android&lang=en&t=help_center/w_topic_detail) · [群主权限](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=1208117b2mai141125j63i6j&opcode=2&plat=android&lang=zh_TW&t=help_center/w_topic_detail) · [群通话](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=1510193uvfam151019zajaqb&opcode=2&plat=android&lang=en&t=help_center/w_topic_detail) · [聊天记录迁移](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=120813euejvf150213fn3uyz&opcode=2&plat=android&lang=en&t=help_center/w_topic_detail) · [电脑备份恢复](https://help.wechat.com/cgi-bin/micromsg-bin/oshelpcenter?Channel=WeChatOfficialWebsite&id=120813euejvf141023ej3e2i&opcode=2&plat=android&lang=en&t=help_center/w_topic_detail)
- **唐僧叨叨 iOS。** 中文开源客户端。在原聊天进入多选时收起输入区，底部改为操作栏。选择转发后区分逐条和合并，再进入接收方选择。妙讯转发结果继续以服务端实际回执为准，附件及合并卡片按接收方权限验证。 [原位多选](https://github.com/TangSengDaoDao/TangSengDaoDaoiOS/blob/6913a3b320f6b278676ac22e4a45e416b64cb56f/Modules/WuKongBase/WuKongBase/Classes/Sections/Conversation/WKConversationView.m#L496) · [多选操作栏和转发类型](https://github.com/TangSengDaoDao/TangSengDaoDaoiOS/blob/6913a3b320f6b278676ac22e4a45e416b64cb56f/Modules/WuKongBase/WuKongBase/Classes/Sections/Conversation/Multiple/WKMultiplePanel.m#L55) · [转发选择与提交](https://github.com/TangSengDaoDao/TangSengDaoDaoiOS/blob/6913a3b320f6b278676ac22e4a45e416b64cb56f/Modules/WuKongBase/WuKongBase/Classes/Sections/Conversation/WKConversationView.m#L770)
- **Signal iOS。** 原对话内维护多选状态，底部工具区同步控制删除、转发和可用性。删除按所选数量与作用范围确认。单条和多条共用可搜索的目标选择。相册和相机共享媒体审阅、增减照片、文案及发送确认。 [聊天原位多选](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/ConversationView/ConversationViewController%2BSelection.swift#L248-L313) · [转发接收方选择](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/src/ViewControllers/ForwardMessageViewController.swift#L193-L228) · [相册与相机流程](https://github.com/signalapp/Signal-iOS/blob/45372289a9387cd4271a2f7a47dba8ba92951e41/Signal/src/ViewControllers/Photos/SendMediaNavigationController.swift#L205-L244)
- **Telegram Android。** 在原列表保留消息位置，通过顶部操作模式执行多选。单条和多条都能进入目标选择。相机、相册和预览发送可查到连续流程。 [进入选择模式](https://github.com/DrKLO/Telegram/blob/21f7d109da6ab3506c9e9577f98c6a38771ab335/TMessagesProj/src/main/java/org/telegram/ui/ChatActivity.java#L33444) · [多条转发](https://github.com/DrKLO/Telegram/blob/21f7d109da6ab3506c9e9577f98c6a38771ab335/TMessagesProj/src/main/java/org/telegram/ui/ChatActivity.java#L12753) · [拍照进入预览](https://github.com/DrKLO/Telegram/blob/21f7d109da6ab3506c9e9577f98c6a38771ab335/TMessagesProj/src/main/java/org/telegram/ui/Components/ChatAttachAlertPhotoLayout.java#L2132)
- **Element X Android。** 菜单动作由消息类型、发送者、发送状态和权限决定，适合用来核对妙讯同一套菜单在文字、图片、语音、文件、撤回和失败气泡上的可用性。Signal 和 Telegram 补充动作发生后各页面怎样回到原聊天。 [动作构建源码](https://github.com/element-hq/element-x-android/blob/bad5a42d71b8557936b1861e59b07ad9a6d12c96/features/messages/impl/src/main/kotlin/io/element/android/features/messages/impl/actionlist/ActionListPresenter.kt#L180)

## 首轮基线的功能和体验盘点

| 场景 | 妙讯源码现状 | 对标核验与调整 |
| --- | --- | --- |
| 会话列表与开聊 | 有真实未读、摘要、好友入口和建群。会话行左滑直接进聊天，置顶字段有展示，公开偏好路由只处理免打扰。 | 检查点按、左滑、长按各自职责。梳理置顶、标未读、删除会话、清空记录、草稿、免打扰群折叠以及未读定位。区分操作会话和删除本人消息。 [列表](../../MiaoxunRN/src/features/messages/ThreadListScreen.tsx) · [偏好接口](../../backend/src/routes/message-routes.js) |
| 聊天时间线 | 有文本和媒体气泡、发送人、时间、引用和近端定位。普通历史接口提供增量参数，未提供从某条向前加载的有界游标。 | 长聊天向前分页时保持滚动锚点，定义新消息到达、回到最新、首条未读、引用或搜索跳转、不可定位和加载重试。 [时间线](../../MiaoxunRN/src/features/messages/ChatMessageItem.tsx) · [历史查询](../../backend/src/message-repository.js) |
| 输入与草稿 | 支持键盘、表情、自定义贴图、引用、语音模式及登录期间按会话恢复草稿。 | 核对键盘打开和关闭、换行与发送、切换表情或附件、引用编辑、群成员 `@`、关 App 后的草稿与附件恢复。 [输入器](../../MiaoxunRN/src/features/messages/ChatComposer.tsx) · [草稿范围](../../MiaoxunRN/src/App.tsx) |
| 相册、拍摄与发图 | 有原生选图、独立预览、图片放大、保存和失败重试。拍照在系统确认后直接提交，相册在妙讯预览后提交。 | 对照选中顺序、计数、返回继续选、重拍、预览、编辑、清晰度、图组发送及多图查看。确定拍摄和选图共同的确认语义与按钮，发送前可退回，取消不生成消息。 [媒体入口](../../MiaoxunRN/src/features/messages/MessagesScreen.tsx) · [发送预览](../../MiaoxunRN/src/features/messages/ChatAttachmentReview.tsx) |
| 视频、文件与语音 | 有视频文件预览、私有读取、语音录播与倍速。视频和文件选完即开始上传并打开预览，随后单独确认发送消息。 | 核对短视频拍摄、封面、上传进度和取消、文件大小限制、下载与另存、语音试听/锁定/中断。统一临时副本清理、失败重试与同一素材确认前后的状态。 [媒体入口](../../MiaoxunRN/src/features/messages/MessagesScreen.tsx) · [附件状态](../../MiaoxunRN/src/features/messages/useChatAttachments.ts) |
| 其他消息类型 | 文字、链接渲染、图片、语音、视频、文件和表情有实际路径。「更多」显示位置和联系人等，在普通聊天中未接到对应发送合同。 | 逐项核对位置和实时位置、联系人名片、链接卡片、收藏、聊天内平台卡片、红包与转账。发送权限、接收端展示、点击失效和错误各自验收。菜单按实际能力展示。 [更多入口](../../MiaoxunRN/src/features/messages/ChatComposer.tsx) · [发送分派](../../MiaoxunRN/src/features/messages/MessagesScreen.tsx) |
| 长按与单条操作 | 先开妙讯工具再选「更多」，得到锚定气泡的横向可滚动栏。回复、复制、转发、翻译、转写、查看/保存、删除、撤回在当前栏按条件显示。 | 保留用户已确认的妙讯工具层。检查常用动作首屏位置、按消息类型显隐、长按命中、键盘避让、横向滚动、撤回后重新编辑和排除误触。明确删除本人记录和撤回的各自权限及文案。 [动作栏](../../MiaoxunRN/src/features/messages/ChatMessageMenu.tsx) |
| 多选与删除 | 多选打开全屏摘要列表，最多选 20 条已加载消息。确认和逐项结果分别占一页。删除支持同账号同步、失败重试和迟到历史过滤。 | 把勾选放回原聊天气泡旁，保留时间、上下文、滚动进度和勾选计数。单条/多条共用确认样式，结果成功回原位，部分失败可查看并只重试失败项。 [现行原位多选](../../MiaoxunRN/src/features/messages/ChatSelectionControls.tsx) · [删除合同](../api/chat-message-forward.md#多选删除) |
| 单条和多条转发 | 分别使用两套全屏控件，当前只选一个目标，多条按顺序逐条写入消息。不具备合并记录卡片。 | 共用最近会话、搜索和目标确认。对照逐条转发和合并转发的选择、摘要、接收方查看和附件权限。合并卡片须有实际服务端合同。 [单条](../../MiaoxunRN/src/features/messages/ChatForwardSheet.tsx) · [多条](../api/chat-message-forward.md#多选转发) |
| 查找、共享内容与收藏 | 会话内有正文关键词查询、游标和跳转。联系人搜索与会话内消息搜索分开。 | 核对全局消息搜索、按日期/发送者/媒体类别查找、共享图片视频/文件/链接入口、从结果跳回原消息，以及聊天消息收藏和找回。 [搜索接口](../api/chat-message-search.md) |
| 群管理 | 有建群、成员列表和本人退出。退群保留历史，服务端拒绝继续发送。 | 核对邀请、群二维码和加入审批、移人、群名、公告、群内昵称、群主转让、成员权限、群 `@`、群重要消息及退群历史。区分群主、管理者、成员和被移除者的页面与接口权限。 [现有群接口](../../backend/src/routes/group-chat-routes.js) |
| 群二维码与审批 | 本地候选已接入短期二维码、申请、审批、撤回与会话同步。 | 真机复验扫码和跨设备状态。群内昵称、群 `@` 与重要群消息继续按后续阶段处理。 [接口合同](../api/chat-group-join.md) |
| 群内昵称与提及 | 本地候选接入本人群昵称、成员选择、消息提及和会话未读提醒。 | 群重要消息后续实现。本轮全体提及和管理撤回见下方角色复核。 [接口合同](../api/chat-group-mentions.md) |
| 聊天资料与个性化 | 聊天设置包含免打扰、查找记录及对方主页或群成员入口。 | 核对资料、群资料与聊天的返回层级，以及聊天背景、按会话设置和共享媒体入口的组织。配套检查深色模式、字号、安全区和读屏。 [聊天设置](../../MiaoxunRN/src/features/messages/ThreadSettingsSheet.tsx) |
| 通知、未读与同步 | 有站内通知、免打扰、同账号未读位置、私聊前台送达和输入提示。实时断线会重连补同步。 | 核对系统推送、前后台、通知打开会话、锁屏内容保护、角标、群 `@`、弱网发送、切账号和跨设备一致性。公开已读及群送达是妙讯待确定的产品能力，应按真实收件与披露权限定义。 [送达合同](../api/chat-message-receipts.md) · [输入状态](../api/chat-typing.md) |
| 音视频通话 | 普通好友支持隔离的一对一前台语音。后台、锁屏、跨网认证 TURN、视频与群通话待接入。 | 核对呼叫、取消、拒接、忙线、音视频切换、耳机、系统中断、后台和锁屏、异网连通与断线，另验群参与者权限和通话记录。 [语音通话边界](../../backend/VOICE_CALLS.md) |
| 隐私、安全与设备管理 | 有会话归属、好友及群成员权限、登录会话撤销和本人删除边界。当前核对未发现完整的聊天拉黑/举报入口、聊天记录迁移恢复、客户端存储管理或持久化离线发件箱。 | 核对联系人限制、群骚扰举报、加群权限、锁屏隐藏、缓存清理、换机迁移与恢复、受信任设备和离线草稿。用户记录恢复与运维数据库备份分别验收。 [会话与增量同步](../../MiaoxunRN/src/features/session/useMiaoxunSession.ts) |

## 首轮规划的实施顺序

1. **先统一经常使用的整条操作。** 消息长按进入原位多选、单条与批量删除共用确认、单条与批量转发共用选目标组件。相册和拍摄从入口、预览、实际提交到失败恢复使用一致的交互规则。复用已验证的删除、逐条转发和附件合同。合并转发独立定义数据和读取权限后接入。
2. **补齐日常管理和找回。** 收敛会话列表滑动与长按，增加会话设置、长历史分页、分类查找、聊天收藏和群管理。群 `@`、拉黑、举报等先确定 API、权限与通知可见范围。
3. **补齐跨设备和平台链路。** 覆盖消息与未读跨端同步、失败发件恢复、系统通知、后台和异网通话、缓存管理与记录迁移。涉及地图、交易、小程序或外部平台的聊天入口依其服务合同和授权拆分。

每条场景记录微信版本与平台、入口和返回层级、屏幕及手势、消息所处状态、API 与权限、数据库或 Worker、成功/失败/取消及复验设备。优先比较完成一个操作要离开聊天几次、返回是否丢选中或滚动位置、弱网时是否误发或丢草稿。公开文档和源码用于定位行为，最终验收按同一私聊和群聊脚本在 iOS 与 Android 对照，覆盖窄屏、键盘、系统返回、读屏和网络切换。

## 群聊角色与常用操作复核

以下按当前工作树核对。该表用于跟踪群聊入口、权限和结果。微信的具体版本、撤回时限、角色兼容和界面细节仍需双端对照。

| 路径 | 已有能力和剩余缺口 | 验收时核对的边界 |
| --- | --- | --- |
| 群主、管理员和普通成员 → 输入框与讯页 | 已有按人提及和独立未读标记，群主和管理员可选择全体成员并确认发送。讯页点「有人 @ 我」可定位最早未读提及并逐条查看。后台系统通知待接入。 [提及接口](../api/chat-group-mentions.md#定位未读提及) | 普通成员、被移出、角色变化、离线重发、禁用账号、转发及撤回；返回保留后续提醒、同账号跨端读游标、端内提醒与系统推送分别验证。 |
| 群主、管理员和普通成员 → 长按消息 | 已有回复、转发、本人删除、本人限时撤回、管理撤回和一条群消息置顶。置顶可设 24 小时、7 天或长期，横幅可跳到 40 条之前的原消息。 [群消息置顶接口](../api/chat-group-message-pin.md) | 核对在群权限、按类型显隐、操作确认、超时、回执丢失、历史副本与引用、附件及搜索失效。并发撤回可阻止正在确认的转发提交，已打开的转发预览尚需实时清除旧摘要。 |
| 群成员 → 群资料、公告与邀请 | 有资料、公告、管理角色、转让、邀请、扫码审批和本群昵称。群公告发布有预览，讯页和群聊显示提醒，成员明确确认，管理者查看总数。普通成员邀请权限、保存群聊到通讯录和群聊链接失效需逐项核对。 [群公告合同](../api/chat-group-announcements.md) | 群设置对不同角色显隐，既有邀请和审批冲突，取消与重复执行的结果，退出后历史与当前群资料的访问区别。 |
| 群主与管理员 → 群治理 | 有移出和成员角色变更。群消息举报、群禁言、群解散及相应的后台处理入口待实现。禁言、举报和解散分别需要产品及权限合同。 | 审核人员权限、证据范围、成员与第三方隐私、恢复或申诉、被移出与已解散群的历史读取。 |
| 群成员 → 提醒、已读与设备 | 有会话免打扰、输入状态、本人未读游标及提及提示。还需验证置顶与免打扰折叠、首条未读定位，定义群消息送达和已读的披露范围。 | 双设备同账号、弱网和重登、锁屏隐私、关通知或免打扰后的 App 角标；群送达与公开已读按真实收件及隐私设置单独实现。 |
| 群成员 → 群内协作与媒体 | 有图片、视频、文件、语音和分类查找。共享媒体浏览入口、群语音/视频通话、群待办等需逐项确认产品范围。 | 媒体可见性、下载失败、退出和重新入群；群通话还需异网、后台和实体设备。 |

接下来按群治理和系统通知的范围推进。新增能力用角色和消息状态表检查入口、权限、数据库和实时结果，同步检查取消、失败和跨端行为。
