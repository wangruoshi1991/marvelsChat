import { isXunScheme } from '../../shared/theme/schemes';
import { chatVoiceMessageContent } from '../../services/chatVoiceAudio';
import {
  ChatMergedForward,
  type MergedForwardEntry,
} from './ChatMergedForward';
import {
  ContextReference,
  type OpenContextReference,
} from '../ai/AIInteraction';
import type { AIContextReference } from '../../models/aiTask';
import React, { useRef } from 'react';
import {
  GestureResponderEvent,
  Image,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  Bot,
  ChevronRight,
  Copy,
  ExternalLink,
  LayoutGrid,
} from 'lucide-react-native';

import { AgentDTO, AvatarConfigDTO } from '../../models/api';
import { AgentWorkspace } from '../../models/agentWorkspace';
import {
  WorkspaceContinuationDraft,
  WorkspaceDiscussionContext,
  isWorkspaceDiscussionContext,
} from '../../models/workspaceContext';
import { WorkspaceContextCard } from './WorkspaceContextCard';
import {
  messageWorkspaceId,
  WorkspaceMessageAction,
} from './WorkspaceMessageAction';
import { displayText, textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { ThemeColors, productColors } from '../../shared/theme';
import {
  AIAssistGestureSurface,
  AIAssistGestureHandle,
  AIAssistGestureTarget,
} from '../assist/AIAssistGestureSurface';
import { useAIAssist } from '../assist/AIAssistProvider';
import {
  AIAssistAction,
  AIAssistObjectReference,
  AIAssistPoint,
} from '../assist/aiAssistTypes';
import {
  ChatMessage,
  ChatThread,
  Language,
} from '../session/useMiaoxunSession';
import { UserAvatarRenderer } from './messageTypes';
import { AgentIconAvatar } from './AgentIconAvatar';
import { chatLayoutStyles } from './chatLayoutStyles';
import {
  chatMessageToolsLabel,
  chatMessageToolsPressProps,
} from './chatMessageTools';
import { AlbumAssistantResults } from './AlbumAssistantResults';
import { agentReplyPresentation } from './agentReplyPresentation';
import { ChatMessageText } from './ChatMessageText';
import { buildApiUrl } from '../../services/api/http';
import { isChatLocationAttachment } from '../../services/chatLocation';
import {
  ChatMessageAttachments,
  ChatMessageAttachmentsHandle,
  ChatMessageAttachmentAction,
  isCanonicalAttachment,
  isChatVoiceAttachment,
} from './ChatMessageAttachments';
import { ContributionDiscussionReply } from './ContributionDiscussionReply';
import { UIPreferenceChatCard } from './UIPreferenceChatCard';
import {
  messageTimeText,
  shouldShowMessageTimeSeparator,
} from './messageUtils';
import type { MeasureMessageMenuSource } from './messageMenuGeometry';
import type { GroupMessageReceipt } from '../../services/api/groupMessageReceiptApi';

export function ChatMessageItem({
  token,
  item,
  previousMessage,
  palette,
  reduceMotion,
  language,
  currentUserId,
  currentUserName,
  currentUserAvatarConfig,
  thread,
  agents,
  isDarkPalette,
  renderUserAvatar,
  onOpenMessageMenu,
  onOpenReplyMessage,
  onOpenMergedForward,
  isReplySourceDeleted,
  onRetrySend,
  onEditFailedMention,
  onOpenAgentAccess,
  onOpenContextReference,
  onSelectAlbumResultPhoto,
  albumResultPreviewActive,
  onOpenWorkspace,
  onRestoreWorkspaceContext,
  onEditWorkspaceDiscussion,
  onEditAgentMessage,
  onActionMessage,
  attachmentAction,
  onOpenConversationImage,
  onAttachmentActionConsumed,
  attachmentRef,
  onConfirmUIPreferences,
  contentPreviewCard,
  messageEnhancement,
  deliveryStatus,
  groupReceipt,
  chatImageAIEnabled = false,
  focused = false,
}: {
  token?: string;
  deliveryStatus?: 'accepted' | 'delivered';
  groupReceipt?: GroupMessageReceipt;
  item: ChatMessage;
  previousMessage: ChatMessage | null;
  palette: ThemeColors;
  reduceMotion?: boolean;
  language: Language;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatarConfig?: AvatarConfigDTO;
  thread: ChatThread;
  agents: AgentDTO[];
  isDarkPalette: boolean;
  renderUserAvatar: UserAvatarRenderer;
  onOpenMessageMenu: (
    item: ChatMessage,
    isMine: boolean,
    point: AIAssistPoint,
    messageFrame: { x: number; y: number; width: number; height: number },
    attachmentId?: string,
    measureSource?: MeasureMessageMenuSource,
  ) => void;
  onOpenReplyMessage?: (messageId: string) => void;
  onOpenMergedForward?: (entry: MergedForwardEntry) => void;
  isReplySourceDeleted?: (messageId: string) => boolean;
  onRetrySend: (message: ChatMessage) => void;
  onEditFailedMention?: (message: ChatMessage) => void;
  onOpenAgentAccess?: () => void;
  onOpenContextReference?: OpenContextReference;
  onSelectAlbumResultPhoto?: (reference: AIContextReference) => void;
  albumResultPreviewActive?: boolean;
  onOpenWorkspace?: (
    workspace: AgentWorkspace,
    draft?: WorkspaceContinuationDraft,
  ) => void;
  onRestoreWorkspaceContext?: (context: WorkspaceDiscussionContext) => void;
  onEditWorkspaceDiscussion?: (message: ChatMessage) => void;
  onEditAgentMessage?: (message: ChatMessage) => void;
  onActionMessage: (message: string) => void;
  attachmentAction?: ChatMessageAttachmentAction;
  onOpenConversationImage?: React.ComponentProps<
    typeof ChatMessageAttachments
  >['onOpenConversationImage'];
  onAttachmentActionConsumed?: (action: ChatMessageAttachmentAction) => void;
  attachmentRef?: React.Ref<ChatMessageAttachmentsHandle>;
  onConfirmUIPreferences?: (
    id: string,
    baseRevision: number,
  ) => Promise<unknown>;
  contentPreviewCard?: React.ReactNode;
  messageEnhancement?: React.ReactNode;
  chatImageAIEnabled?: boolean;
  focused?: boolean;
}) {
  const assist = useAIAssist();
  const agentVersionChanged = [
    'AI_AGENT_VERSION_CHANGED',
    'CHAT_CONTENT_AUTHORITY_CHANGED',
  ].includes(item.localFailure?.code || '');
  const contextLimitReached =
    item.localFailure?.code === 'SPECIALIST_CONTEXT_LIMIT';
  const editFailedMention =
    onEditFailedMention &&
    ['GROUP_MENTION_INVALID', 'GROUP_MENTION_ALL_PERMISSION_REQUIRED'].includes(
      item.localFailure?.code || '',
    )
      ? () => onEditFailedMention(item)
      : undefined;
  const retrySend = () => onRetrySend(item);
  const reviewFailedAccess =
    onOpenAgentAccess &&
    ['AI_CONTEXT_SCOPE_REQUIRED', 'AI_ACCESS_REVOKED'].includes(
      item.localFailure?.code || '',
    );
  const workspaceId = messageWorkspaceId(item, thread.agentId, thread.id);
  const albumOutcome =
    thread.agentId === 'album-manager' &&
    item.senderType === 'agent' &&
    !item.deletedAt &&
    !item.recalledAt
      ? item.metadata?.albumAssistant?.outcome
      : undefined;
  const discussionContext =
    (thread.agentId === 'miaoxun-butler' ||
      Boolean(item.metadata?.workspaceContext?.nodeId)) &&
    !item.deletedAt &&
    !item.recalledAt &&
    !item.localStatus &&
    ['user', 'agent'].includes(item.senderType) &&
    isWorkspaceDiscussionContext(item.metadata?.workspaceContext)
      ? item.metadata.workspaceContext
      : null;
  const uiPreviewReference = item.metadata?.uiPreferencePreview;
  const protectedDiscussion =
    item.senderType === 'agent' &&
    !item.deletedAt &&
    !item.recalledAt &&
    !item.localStatus &&
    Boolean(discussionContext?.nodeId) &&
    item.metadata?.contributionDiscussion?.state === 'available';
  const uiPreviewId =
    (thread.agentId === 'miaoxun-butler' || thread.agentId === 'ui-agent') &&
    item.senderType === 'agent' &&
    !item.deletedAt &&
    !item.recalledAt &&
    !item.localStatus &&
    uiPreviewReference &&
    typeof uiPreviewReference === 'object' &&
    !Array.isArray(uiPreviewReference) &&
    'id' in uiPreviewReference &&
    typeof uiPreviewReference.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      uiPreviewReference.id,
    )
      ? uiPreviewReference.id
      : null;
  const presentedMessageContent = displayText(
    language,
    agentReplyPresentation(item, thread.agentId, language),
  );
  const assistSurface = useRef<AIAssistGestureHandle>(null);
  const senderUserId =
    typeof item.metadata?.senderUserId === 'string'
      ? item.metadata.senderUserId
      : item.senderType === 'user'
      ? currentUserId
      : '';
  const hasDirectPeer = Boolean(thread.peerUserId);
  const ordinaryConversation =
    !thread.agentId && (thread.kind === 'direct' || thread.kind === 'group');
  const isCorruptedPeerMirror =
    hasDirectPeer &&
    item.senderType === 'user' &&
    senderUserId === currentUserId &&
    item.senderName !== currentUserName;
  const isMine =
    item.senderType === 'user' &&
    senderUserId === currentUserId &&
    !isCorruptedPeerMirror;
  const groupMentions =
    thread.kind === 'group' && !item.recalledAt && !item.deletedAt
      ? item.metadata?.groupMentions
      : undefined;
  const mentionedMe =
    !isMine &&
    groupMentions?.length &&
    item.metadata?.mentionedCurrentUser === true;
  const replyTo =
    item.metadata &&
    typeof item.metadata.replyTo === 'object' &&
    item.metadata.replyTo !== null
      ? (item.metadata.replyTo as {
          messageId?: unknown;
          senderName?: unknown;
          content?: unknown;
          recalledAt?: unknown;
          unavailable?: unknown;
        })
      : null;
  const quotedMessageId =
    typeof replyTo?.messageId === 'string' && replyTo.messageId
      ? replyTo.messageId
      : undefined;
  const quotedMessage = quotedMessageId
    ? thread.historyCorrections?.get(quotedMessageId) ??
      thread.messages.find(message => message.id === quotedMessageId)
    : undefined;
  const quoteRecalled = Boolean(
    replyTo?.recalledAt || quotedMessage?.recalledAt,
  );
  const quoteUnavailable = Boolean(
    replyTo?.unavailable === true ||
      quotedMessage?.deletedAt ||
      (quotedMessageId && isReplySourceDeleted?.(quotedMessageId)),
  );
  const openReplyMessage =
    onOpenReplyMessage &&
    quotedMessageId &&
    !quoteRecalled &&
    !quoteUnavailable &&
    !item.deletedAt
      ? () => onOpenReplyMessage(quotedMessageId)
      : undefined;
  const openReplyLabel = textFor(
    language,
    '定位原消息',
    'Jump to original message',
  );
  const presentedReplyContent =
    quotedMessage && quotedMessage.content === replyTo?.content
      ? agentReplyPresentation(quotedMessage, thread.agentId, language)
      : String(replyTo?.content || '');
  const assistObject: AIAssistObjectReference = {
    kind: 'chat-message',
    id: item.id,
    title: textFor(language, '聊天消息', 'Chat message'),
    metadata: { content: presentedMessageContent, threadId: thread.id },
  };
  const measureMessage: MeasureMessageMenuSource = report => {
    if (assistSurface.current) assistSurface.current.measureInWindow(report);
    else report(null);
  };
  const openMessageActions = (
    point?: AIAssistPoint,
    attachmentId?: string,
    measureSource = measureMessage,
  ) => {
    measureSource(frame => {
      if (!frame) return;
      const { x, y, width, height } = frame;
      const anchor =
        point && Number.isFinite(point.x) && Number.isFinite(point.y)
          ? point
          : { x: x + width / 2, y: y + height / 2 };
      onOpenMessageMenu(
        { ...item, content: presentedMessageContent },
        isMine,
        anchor,
        frame,
        attachmentId,
        measureSource,
      );
    });
  };
  const assistActions: AIAssistAction[] = [
    {
      direction: 'up',
      label: textFor(language, '分享', 'Share'),
      Icon: ExternalLink,
      accent: palette.mint,
      onSelect: () => {
        assist.dismiss();
        Share.share({ message: presentedMessageContent }).catch(error => {
          onActionMessage(
            error instanceof Error
              ? error.message
              : textFor(language, '分享失败', 'Sharing failed'),
          );
        });
      },
    },
    {
      direction: 'right',
      label: textFor(language, '妙管家', 'Butler'),
      Icon: Bot,
      accent: palette.mint,
      onSelect: object => assist.askButler(object),
    },
    {
      direction: 'down',
      label: textFor(language, '复制', 'Copy'),
      Icon: Copy,
      accent: palette.mint,
      onSelect: () => {
        assist.dismiss();
        Clipboard.setString(presentedMessageContent);
        onActionMessage(textFor(language, '消息已复制', 'Message copied'));
      },
    },
    {
      direction: 'left',
      label: textFor(language, '更多', 'More'),
      Icon: LayoutGrid,
      accent: palette.mint,
      onSelect: (_object, point) => {
        assist.dismiss();
        openMessageActions(point);
      },
    },
  ];

  if (item.recalledAt) {
    return (
      <View style={styles.messageBlock}>
        <View style={styles.recalledMessageWrap}>
          <Text
            style={[
              styles.recalledMessageText,
              { color: palette.secondaryText },
            ]}
          >
            {item.metadata?.groupModeratedRecall === true
              ? textFor(
                  language,
                  '管理员撤回了一条消息',
                  'A moderator recalled a message',
                )
              : isMine
              ? textFor(language, '你撤回了一条消息', 'You recalled a message')
              : textFor(language, '对方撤回了一条消息', 'Message recalled')}
          </Text>
        </View>
      </View>
    );
  }

  const messageAttachments =
    !item.deletedAt && Array.isArray(item.metadata?.attachments)
      ? item.metadata.attachments
      : [];
  const visibleAttachments = token
    ? messageAttachments
        .filter(
          attachment =>
            isCanonicalAttachment(attachment) ||
            isChatLocationAttachment(attachment),
        )
        .slice(0, 6)
    : [];
  const hasVisibleAttachment = visibleAttachments.some(
    attachment =>
      ['image', 'file', 'video', 'location'].includes(attachment.kind) ||
      isChatVoiceAttachment(attachment),
  );
  const isVoiceBubble =
    item.content === chatVoiceMessageContent &&
    visibleAttachments.some(isChatVoiceAttachment);
  const hasAttachmentOnlyBody =
    hasVisibleAttachment &&
    (isVoiceBubble ||
      !item.content.trim() ||
      (visibleAttachments.some(isChatLocationAttachment) &&
        ['[位置]', '[Location]'].includes(item.content.trim())));
  const pendingAttachmentOnly =
    Boolean(item.localStatus && item.metadata?.attachmentIds?.length) &&
    !item.content.trim() &&
    !hasVisibleAttachment;
  const standaloneAttachment =
    hasAttachmentOnlyBody &&
    !item.localStatus &&
    !replyTo &&
    !item.metadata?.contextRefs?.length &&
    !protectedDiscussion;
  const imageOnlyAttachments =
    visibleAttachments.length > 0 &&
    visibleAttachments.every(attachment => attachment.kind === 'image');
  const photoMessage =
    imageOnlyAttachments &&
    !item.localStatus &&
    !item.metadata?.contextRefs?.length &&
    !protectedDiscussion;
  const standaloneVoice =
    standaloneAttachment &&
    isVoiceBubble &&
    visibleAttachments.every(isChatVoiceAttachment);
  const sticker =
    token &&
    !item.deletedAt &&
    !item.recalledAt &&
    !item.localStatus &&
    item.metadata?.sticker &&
    typeof item.metadata.sticker.id === 'string' &&
    item.metadata.sticker.downloadPath ===
      `/api/custom-stickers/${item.metadata.sticker.id}/content`
      ? item.metadata.sticker
      : null;
  const mergedForward =
    token && !item.deletedAt && item.metadata?.mergedForward;
  const messageActions = assistActions.filter(action => {
    if (action.direction === 'left') return true;
    if (item.deletedAt || item.localStatus) return false;
    return (
      (action.direction === 'right' &&
        !(photoMessage && standaloneAttachment)) ||
      (!sticker &&
        !hasAttachmentOnlyBody &&
        Boolean(presentedMessageContent.trim()))
    );
  });
  const openTools = (
    event?: GestureResponderEvent,
    target?: AIAssistGestureTarget,
  ) => {
    if (event) {
      assistSurface.current?.openAt(
        { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY },
        target,
      );
    } else {
      assistSurface.current?.activateAt(undefined, target);
    }
  };
  const openAttachmentTools = (
    event?: GestureResponderEvent,
    attachmentId?: string,
    measureSource?: MeasureMessageMenuSource,
    pressPoint?: AIAssistPoint,
  ) => {
    const selected = visibleAttachments.find(
      attachment => attachment.id === attachmentId,
    );
    const image = selected?.kind === 'image' ? selected : undefined;
    const imageObject: AIAssistObjectReference | undefined =
      image &&
      chatImageAIEnabled &&
      ordinaryConversation &&
      !item.deletedAt &&
      !item.localStatus
        ? {
            kind: 'chat-image',
            id: image.id,
            title:
              image.filename || textFor(language, '聊天图片', 'Chat image'),
            metadata: { threadId: thread.id, messageId: item.id },
          }
        : undefined;
    const actions = assistActions
      .filter(
        action =>
          action.direction === 'left' ||
          (action.direction === 'right' &&
            (image
              ? Boolean(imageObject)
              : selected?.kind !== 'location' &&
                !item.deletedAt &&
                !item.localStatus)),
      )
      .map(action =>
        action.direction === 'left'
          ? {
              ...action,
              onSelect: (
                _object: AIAssistObjectReference,
                point?: AIAssistPoint,
              ) => {
                assist.dismiss();
                openMessageActions(point, attachmentId, measureSource);
              },
            }
          : action,
      );
    const target = {
      actions,
      object: imageObject,
      measureInWindow: measureSource,
    };
    if (pressPoint) assistSurface.current?.openAt(pressPoint, target);
    else openTools(event, target);
  };

  const xunTheme = isXunScheme(palette.scheme);
  const cardBackground = isDarkPalette
    ? isMine
      ? palette.soft
      : palette.surface
    : xunTheme
    ? isMine
      ? palette.soft
      : palette.surface
    : isMine
    ? productColors.border
    : '#FFFFFF';
  const cardBorder =
    isDarkPalette || xunTheme ? palette.border : productColors.border;
  const replyAccent =
    isDarkPalette || xunTheme ? palette.border : productColors.border;
  const renderFlatSurface =
    photoMessage ||
    (!replyTo &&
      !item.metadata?.contextRefs?.length &&
      Boolean(standaloneAttachment || sticker));
  const ordinaryTextBubble =
    ordinaryConversation &&
    Boolean(presentedMessageContent.trim()) &&
    !hasVisibleAttachment &&
    !sticker &&
    !mergedForward &&
    !pendingAttachmentOnly &&
    !item.metadata?.contextRefs?.length;
  const compactBubble =
    ordinaryTextBubble || (ordinaryConversation && isVoiceBubble);
  const messageToolsLabel = chatMessageToolsLabel(language);
  const captionTools = chatMessageToolsPressProps(language, openTools);
  const messageText = (
    <ChatMessageText
      testID={`chat-message-content-${item.id}`}
      style={[
        chatLayoutStyles.body,
        xunTheme && xunStyles.body,
        { color: palette.text },
      ]}
      mentions={groupMentions}
      formatted={item.senderType === 'agent'}
      palette={palette}
    >
      {pendingAttachmentOnly
        ? textFor(language, '附件消息', 'Attachment message')
        : presentedMessageContent}
    </ChatMessageText>
  );
  const quoteContent = replyTo ? (
    <>
      {!quoteUnavailable || quoteRecalled ? (
        <Text
          numberOfLines={1}
          style={[styles.replyPreviewName, { color: palette.secondaryText }]}
        >
          {displayText(language, String(replyTo.senderName || ''))}
        </Text>
      ) : null}
      <Text
        numberOfLines={2}
        style={[styles.replyPreviewContent, { color: palette.secondaryText }]}
      >
        {quoteRecalled
          ? textFor(language, '原消息已撤回', 'Original message recalled')
          : quoteUnavailable
          ? textFor(language, '原消息不可用', 'Original message unavailable')
          : displayText(language, presentedReplyContent)}
      </Text>
    </>
  ) : null;
  const bubble = (
    <View
      style={[
        chatLayoutStyles.content,
        (ordinaryConversation || xunTheme) &&
          (isMine ? xunStyles.contentMine : xunStyles.contentOther),
      ]}
    >
      {item.metadata?.forwarded ? (
        <Text
          style={[xunStyles.forwardedLabel, { color: palette.secondaryText }]}
        >
          {textFor(language, '已转发', 'Forwarded')}
        </Text>
      ) : null}
      <AIAssistGestureSurface
        ref={assistSurface}
        passive={photoMessage || standaloneVoice}
        accessible={
          !protectedDiscussion && !standaloneAttachment && !photoMessage
        }
        actions={messageActions}
        object={assistObject}
        palette={palette}
        keepOpenOnStationaryRelease
        contextMenuLabel={messageToolsLabel}
        accessibilityLabel={
          pendingAttachmentOnly
            ? textFor(language, '附件消息', 'Attachment message')
            : undefined
        }
        accessibilityHint={textFor(
          language,
          '长按打开妙讯工具',
          'Touch and hold for Miaoxun tools',
        )}
        extraAccessibilityActions={
          openReplyMessage
            ? [{ name: 'jump-to-original', label: openReplyLabel }]
            : undefined
        }
        onExtraAccessibilityAction={action => {
          if (action === 'jump-to-original') openReplyMessage?.();
        }}
        style={[
          chatLayoutStyles.card,
          xunTheme && (isMine ? xunStyles.cardMine : xunStyles.cardOther),
          compactBubble && [
            chatLayoutStyles.messageBubble,
            xunStyles.compactBubble,
          ],
          {
            backgroundColor: cardBackground,
            borderColor: focused ? palette.mint : cardBorder,
          },
          item.localStatus === 'failed' && styles.bubbleFailed,
          renderFlatSurface && attachmentStyles.surface,
          photoMessage && !standaloneAttachment && attachmentStyles.caption,
          renderFlatSurface &&
            !xunTheme &&
            (isMine ? attachmentStyles.mine : attachmentStyles.other),
        ]}
        testID={`chat-message-assist-${item.id}`}
        onPress={
          item.localStatus === 'failed' && !agentVersionChanged
            ? retrySend
            : undefined
        }
      >
        {quoteContent &&
          (openReplyMessage ? (
            <Pressable
              accessibilityRole="button"
              accessibilityHint={openReplyLabel}
              testID={`chat-message-open-quote-${item.id}`}
              onPress={openReplyMessage}
              {...captionTools}
              style={({ pressed }) => [
                quoteStyles.content,
                quoteStyles.action,
                { borderLeftColor: pressed ? palette.mint : replyAccent },
              ]}
            >
              <View style={quoteStyles.copy}>{quoteContent}</View>
              <ChevronRight color={palette.secondaryText} size={14} />
            </Pressable>
          ) : (
            <View
              style={[quoteStyles.content, { borderLeftColor: replyAccent }]}
            >
              {quoteContent}
            </View>
          ))}
        <ContextReference
          references={item.metadata?.contextRefs || []}
          palette={palette}
          language={language}
          token={token}
          onPressReference={onOpenContextReference}
        />
        {protectedDiscussion && token ? (
          <ContributionDiscussionReply
            key={`${token}:${currentUserId}:${thread.id}:${item.id}`}
            token={token}
            threadId={thread.id}
            messageId={item.id}
            palette={palette}
            language={language}
          />
        ) : mergedForward && token && onOpenMergedForward ? (
          <ChatMergedForward
            message={item}
            token={token}
            palette={palette}
            language={language}
            onOpen={onOpenMergedForward}
            onOpenMessageActions={openAttachmentTools}
          />
        ) : sticker ? (
          <Image
            testID="chat-message-sticker"
            accessibilityLabel={textFor(
              language,
              '自定义表情',
              'Custom sticker',
            )}
            accessibilityIgnoresInvertColors
            source={{
              uri: buildApiUrl(sticker.downloadPath!),
              headers: { Authorization: `Bearer ${token}` },
            }}
            resizeMode="contain"
            style={[
              stickerStyles.image,
              renderFlatSurface &&
                focused && [
                  stickerStyles.focused,
                  { borderColor: palette.mint },
                ],
            ]}
          />
        ) : hasAttachmentOnlyBody ? null : photoMessage ? (
          <Pressable
            {...captionTools}
            accessibilityLabel={presentedMessageContent}
            accessibilityRole="text"
            testID={`chat-photo-caption-${item.id}`}
          >
            {messageText}
          </Pressable>
        ) : (
          messageText
        )}
        {token && !mergedForward && messageAttachments.length ? (
          <ChatMessageAttachments
            ref={attachmentRef}
            attachments={messageAttachments}
            token={token}
            palette={palette}
            language={language}
            reduceMotion={reduceMotion}
            action={attachmentAction}
            onOpenConversationImage={
              !item.deletedAt &&
              !item.recalledAt &&
              !item.localStatus &&
              !protectedDiscussion &&
              !item.metadata?.workspaceContext?.nodeId &&
              !item.metadata?.agentWorkspace?.id
                ? onOpenConversationImage
                : undefined
            }
            onActionConsumed={onAttachmentActionConsumed}
            onActionMessage={onActionMessage}
            standalone={standaloneAttachment || photoMessage}
            focused={focused && (standaloneAttachment || photoMessage)}
            voiceBubbleBackground={
              ordinaryConversation ? cardBackground : undefined
            }
            onOpenMessageActions={openAttachmentTools}
          />
        ) : null}
      </AIAssistGestureSurface>
      {messageEnhancement}
      {token && uiPreviewId && onConfirmUIPreferences ? (
        <UIPreferenceChatCard
          key={`${token}:${currentUserId}:${thread.id}:${item.id}:${uiPreviewId}`}
          token={token}
          previewId={uiPreviewId}
          palette={palette}
          language={language}
          onConfirm={onConfirmUIPreferences}
        />
      ) : null}
      {contentPreviewCard}
      {token &&
      discussionContext &&
      onOpenWorkspace &&
      onRestoreWorkspaceContext ? (
        <WorkspaceContextCard
          key={`${token}:${currentUserId}:${thread.id}:${item.id}:${discussionContext.id}:${discussionContext.revision}`}
          token={token}
          context={discussionContext}
          agentId={thread.agentId}
          palette={palette}
          language={language}
          historical
          onChangeContext={onRestoreWorkspaceContext}
          onOpenWorkspace={onOpenWorkspace}
        />
      ) : null}
      {token && workspaceId && !discussionContext && onOpenWorkspace ? (
        <WorkspaceMessageAction
          origin={
            thread.agentId && thread.agentId !== 'miaoxun-butler'
              ? { threadId: thread.id, agentId: thread.agentId }
              : undefined
          }
          key={`${token}:${currentUserId}:${thread.id}:${item.id}:${workspaceId}`}
          token={token}
          workspaceId={workspaceId}
          palette={palette}
          language={language}
          onOpen={onOpenWorkspace}
        />
      ) : null}
      {token && albumOutcome === 'found' ? (
        <AlbumAssistantResults
          token={token}
          threadId={thread.id}
          messageId={item.id}
          palette={palette}
          language={language}
          previewActive={albumResultPreviewActive}
          onSelectPhoto={onSelectAlbumResultPhoto}
        />
      ) : null}
      {item.senderType === 'agent' &&
      item.metadata?.agentDispatch?.contextResetReason === 'agent_updated' ? (
        <Text style={{ color: palette.secondaryText }}>
          {textFor(
            language,
            'Agent 已更新，本条按新需求处理。',
            'The Agent was updated. This message starts a new request.',
          )}
        </Text>
      ) : null}
      {!item.localStatus &&
      !item.recalledAt &&
      !item.deletedAt &&
      isMine &&
      thread.kind === 'direct' &&
      deliveryStatus ? (
        <View style={[statusStyles.row, statusStyles.mine]}>
          <Text
            testID="chat-message-delivery-status"
            accessibilityLabel={
              deliveryStatus === 'delivered'
                ? textFor(
                    language,
                    '对方客户端已收到，不代表已读',
                    'Received by recipient client; read status is not shared',
                  )
                : textFor(
                    language,
                    '服务器已接受消息，尚未确认送达',
                    'Accepted by the server; delivery not confirmed',
                  )
            }
            style={[styles.messageStatus, { color: palette.secondaryText }]}
          >
            {deliveryStatus === 'delivered'
              ? textFor(language, '已送达', 'Delivered')
              : textFor(language, '已发送', 'Sent')}
          </Text>
        </View>
      ) : null}
      {!item.localStatus &&
      !item.recalledAt &&
      !item.deletedAt &&
      isMine &&
      thread.kind === 'group' &&
      groupReceipt?.messageId === item.id ? (
        <View style={[statusStyles.row, statusStyles.mine]}>
          <Text
            testID="chat-group-message-receipt"
            accessibilityLabel={textFor(
              language,
              `送达 ${groupReceipt.deliveredCount}/${groupReceipt.recipientCount} 人；共享已读 ${groupReceipt.readCount} 人`,
              `Delivered to ${groupReceipt.deliveredCount} of ${groupReceipt.recipientCount}; ${groupReceipt.readCount} shared a read receipt`,
            )}
            style={[styles.messageStatus, { color: palette.secondaryText }]}
          >
            {textFor(
              language,
              `送达 ${groupReceipt.deliveredCount}/${groupReceipt.recipientCount} · 已读 ${groupReceipt.readCount}`,
              `Delivered ${groupReceipt.deliveredCount}/${groupReceipt.recipientCount} · Read ${groupReceipt.readCount}`,
            )}
          </Text>
        </View>
      ) : null}
      {item.localStatus === 'failed' &&
      ordinaryConversation &&
      !agentVersionChanged &&
      !contextLimitReached &&
      !reviewFailedAccess &&
      item.localFailure?.code !== 'WORKSPACE_DISCUSSION_STALE' ? (
        <View style={[statusStyles.row, isMine && statusStyles.mine]}>
          {item.localFailure?.message ? (
            <Text
              style={[
                styles.messageStatusFailed,
                isMine && statusStyles.textMine,
              ]}
            >
              {item.localFailure.message}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            testID={
              editFailedMention ? undefined : `chat-message-retry-${item.id}`
            }
            onPress={editFailedMention || retrySend}
            style={({ pressed }) => [
              statusStyles.retry,
              pressed && statusStyles.pressed,
            ]}
          >
            <Text
              style={[
                editFailedMention
                  ? { color: palette.text }
                  : styles.messageStatusFailed,
                isMine && statusStyles.textMine,
              ]}
            >
              {editFailedMention
                ? textFor(
                    language,
                    '编辑文字并重新选择成员',
                    'Edit text and select members again',
                  )
                : item.localFailure?.message
                ? textFor(language, '重试发送', 'Retry sending')
                : textFor(
                    language,
                    '发送失败，点击重试',
                    'Failed, tap to retry',
                  )}
            </Text>
          </Pressable>
        </View>
      ) : item.localStatus ? (
        <View
          style={[
            ordinaryConversation && item.localStatus === 'sending'
              ? [statusStyles.row, isMine && statusStyles.mine]
              : [styles.messageMetaRow, isMine && styles.messageMetaRowMine],
          ]}
        >
          {item.localStatus === 'sending' ? (
            <Text
              style={[styles.messageStatus, { color: palette.secondaryText }]}
            >
              {textFor(language, '发送中', 'Sending')}
            </Text>
          ) : null}
          {item.localStatus === 'failed' ? (
            <View style={failureStyles.content}>
              <Text style={styles.messageStatusFailed}>
                {item.localFailure?.message ||
                  textFor(
                    language,
                    '发送失败，点击重试',
                    'Failed, tap to retry',
                  )}
              </Text>
              {editFailedMention ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={editFailedMention}
                  style={failureStyles.editMention}
                >
                  <Text style={{ color: palette.text }}>
                    {textFor(
                      language,
                      '编辑文字并重新选择成员',
                      'Edit text and select members again',
                    )}
                  </Text>
                </Pressable>
              ) : null}
              {item.localFailure?.code === 'WORKSPACE_DISCUSSION_STALE' &&
              isWorkspaceDiscussionContext(item.metadata?.workspaceContext) &&
              onEditWorkspaceDiscussion ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    '编辑为新的讨论',
                    'Edit as a new discussion',
                  )}
                  onPress={() => onEditWorkspaceDiscussion(item)}
                >
                  <Text style={{ color: palette.text }}>
                    {textFor(
                      language,
                      '编辑为新的讨论，刷新任务关联后发送',
                      'Edit as a new discussion and refresh its task context before sending',
                    )}
                  </Text>
                </Pressable>
              ) : null}
              {agentVersionChanged ? (
                <View style={failureStyles.content}>
                  <Text style={{ color: palette.secondaryText }}>
                    {textFor(
                      language,
                      '原请求保留，不能在新版本下重试。可编辑文字，重新选择素材后另行发送。',
                      'The original request is retained and cannot be retried with the updated Agent. Edit the text, reselect sources, then send a new message.',
                    )}
                  </Text>
                  {onEditAgentMessage ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={textFor(
                        language,
                        '编辑为新消息',
                        'Edit as a new message',
                      )}
                      onPress={() => onEditAgentMessage(item)}
                      style={failureStyles.action}
                    >
                      <Text style={{ color: palette.text }}>
                        {textFor(
                          language,
                          '编辑为新消息',
                          'Edit as a new message',
                        )}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : contextLimitReached ? (
                <View style={failureStyles.content}>
                  <Text style={{ color: palette.secondaryText }}>
                    {textFor(
                      language,
                      '当前会话上下文已达到上限。本条消息未重试；请从成果卡引用摘要后继续，或移除引用开始新创作。',
                      'This conversation has reached its context limit. The message was not retried. Continue from a result summary or remove the reference to start a new creation.',
                    )}
                  </Text>
                  {onEditAgentMessage ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={textFor(
                        language,
                        '整理为新消息',
                        'Edit as a new message',
                      )}
                      onPress={() => onEditAgentMessage(item)}
                      style={failureStyles.action}
                    >
                      <Text style={{ color: palette.text }}>
                        {textFor(
                          language,
                          '整理为新消息',
                          'Edit as a new message',
                        )}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : reviewFailedAccess ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    '查看授权',
                    'Review access',
                  )}
                  onPress={onOpenAgentAccess}
                >
                  <Text style={{ color: palette.text }}>
                    {textFor(language, '查看授权', 'Review access')}
                  </Text>
                </Pressable>
              ) : (
                <Text style={{ color: palette.secondaryText }}>
                  {textFor(
                    language,
                    '确认后点击消息重试',
                    'Tap the message to retry when ready',
                  )}
                </Text>
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
  const showTimeSeparator = shouldShowMessageTimeSeparator(
    previousMessage,
    item,
  );
  const followsSameSender =
    (thread.kind === 'direct' || thread.kind === 'group') &&
    item.senderType === 'user' &&
    previousMessage?.senderType === 'user' &&
    Boolean(item.createdAt && previousMessage.createdAt) &&
    !showTimeSeparator &&
    !item.deletedAt &&
    !previousMessage.deletedAt &&
    !previousMessage.recalledAt &&
    typeof item.metadata?.senderUserId === 'string' &&
    item.metadata.senderUserId !== '' &&
    item.metadata.senderUserId === previousMessage.metadata?.senderUserId &&
    item.senderName === previousMessage.senderName;
  const threadAgent = thread.agentId
    ? agents.find(agent => agent.key === thread.agentId)
    : null;
  const shouldShowAgentIcon =
    Boolean(thread.agentId) && item.senderType !== 'user';
  const messageRow = (
    <View style={chatLayoutStyles.message}>
      {followsSameSender ? null : (
        <View
          style={[
            chatLayoutStyles.sender,
            isMine && chatLayoutStyles.senderMine,
          ]}
        >
          {isMine ? (
            renderUserAvatar({
              text: currentUserName.slice(0, 1),
              config: currentUserAvatarConfig,
              small: true,
              size: 36,
            })
          ) : shouldShowAgentIcon && thread.agentId ? (
            <AgentIconAvatar
              agentId={thread.agentId}
              identity={
                threadAgent?.identity || {
                  status: 'unavailable',
                  code: 'AGENT_IDENTITY_CONTRACT_ERROR',
                  message: 'Agent identity contract unavailable.',
                }
              }
              size={xunTheme ? 45 : 36}
              variant={xunTheme ? 'xun' : undefined}
              radius={xunTheme ? 13 : undefined}
            />
          ) : (
            renderUserAvatar({
              text: item.senderName.slice(0, 1),
              config: thread.avatarConfig || undefined,
              small: true,
              size: 36,
            })
          )}
          {!isMine ? (
            <Text
              numberOfLines={1}
              style={[
                chatLayoutStyles.senderName,
                { color: palette.secondaryText },
              ]}
            >
              {displayText(language, item.senderName)}
            </Text>
          ) : null}
        </View>
      )}
      {mentionedMe ? (
        <Text
          testID={`chat-mentioned-me-${item.id}`}
          style={[failureStyles.mentionedMe, { color: palette.text }]}
        >
          {textFor(language, '有人 @ 了我', 'Mentioned you')}
        </Text>
      ) : null}
      {bubble}
    </View>
  );

  return (
    <View style={styles.messageBlock}>
      {showTimeSeparator ? (
        <View style={styles.messageTimeSeparator}>
          <Text
            style={[
              styles.messageTimeSeparatorText,
              { color: palette.secondaryText },
            ]}
          >
            {messageTimeText(item.createdAt)}
          </Text>
        </View>
      ) : null}
      {messageRow}
    </View>
  );
}

const attachmentStyles = StyleSheet.create({
  mine: { alignSelf: 'flex-end' },
  other: { alignSelf: 'flex-start' },
  surface: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    maxWidth: '100%',
    paddingHorizontal: 0,
    paddingVertical: 0,
    width: 'auto',
  },
  caption: { gap: 6, maxWidth: '92%' },
});

const statusStyles = StyleSheet.create({
  row: { alignItems: 'flex-start', maxWidth: '92%', gap: 2 },
  mine: { alignItems: 'flex-end', alignSelf: 'flex-end' },
  textMine: { textAlign: 'right' },
  retry: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.65 },
});

const failureStyles = StyleSheet.create({
  editMention: { minHeight: 44, justifyContent: 'center' },
  mentionedMe: { fontWeight: '600', marginBottom: 4 },
  content: { flexShrink: 1, gap: 4 },
  action: { minHeight: 44, justifyContent: 'center' },
});

const stickerStyles = StyleSheet.create({
  image: { height: 92, width: 92 },
  focused: { borderWidth: 1 },
});

const quoteStyles = StyleSheet.create({
  content: {
    borderLeftWidth: 2,
    paddingLeft: 8,
    paddingVertical: 4,
    marginBottom: 6,
    gap: 2,
    justifyContent: 'center',
  },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  copy: { flexShrink: 1, minWidth: 0, gap: 2 },
});

const xunStyles = StyleSheet.create({
  forwardedLabel: { fontSize: 12, marginHorizontal: 8 },
  contentMine: { alignItems: 'flex-end' },
  contentOther: { alignItems: 'flex-start' },
  cardMine: {
    alignSelf: 'flex-end',
    borderRadius: 20,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 0,
    borderWidth: 1,
    maxWidth: '92%',
    width: 'auto',
  },
  cardOther: {
    alignSelf: 'flex-start',
    borderRadius: 20,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 20,
    borderWidth: 1,
    maxWidth: '92%',
    width: 'auto',
  },
  compactBubble: {
    maxWidth: '86%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    justifyContent: 'center',
    width: 'auto',
  },
  body: { fontSize: 14, lineHeight: 20 },
});
