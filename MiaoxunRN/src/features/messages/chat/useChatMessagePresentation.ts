import { useRef } from 'react';
import { Share } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { Bot, Copy, ExternalLink, LayoutGrid } from 'lucide-react-native';
import { isWorkspaceDiscussionContext } from '../../../models/workspaceContext';
import { messageWorkspaceId } from '../WorkspaceMessageAction';
import { displayText, textFor } from '../../../shared/i18n';
import {
  type AIAssistGestureHandle,
  useAIAssist,
  type AIAssistAction,
  type AIAssistObjectReference,
  type AIAssistPoint,
} from '../../assist';
import { agentReplyPresentation } from '../agentReplyPresentation';
import type { MeasureMessageMenuSource } from '../messageMenuGeometry';
import type { ChatMessageItemProps } from './chatMessageItemTypes';

export function useChatMessagePresentation(props: ChatMessageItemProps) {
  const {
    item,
    thread,
    language,
    palette,
    currentUserId,
    currentUserName,
    onEditFailedMention,
    onRetrySend,
    onOpenAgentAccess,
    isReplySourceDeleted,
    onOpenReplyMessage,
    onOpenMessageMenu,
    onActionMessage,
  } = props;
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

  return {
    agentVersionChanged,
    contextLimitReached,
    editFailedMention,
    retrySend,
    reviewFailedAccess,
    workspaceId,
    albumOutcome,
    discussionContext,
    protectedDiscussion,
    uiPreviewId,
    presentedMessageContent,
    isMine,
    ordinaryConversation,
    groupMentions,
    mentionedMe,
    replyTo,
    quoteRecalled,
    quoteUnavailable,
    openReplyMessage,
    openReplyLabel,
    presentedReplyContent,
    assist,
    assistSurface,
    assistObject,
    assistActions,
    openMessageActions,
  };
}

export type MessagePresentation = ReturnType<typeof useChatMessagePresentation>;
