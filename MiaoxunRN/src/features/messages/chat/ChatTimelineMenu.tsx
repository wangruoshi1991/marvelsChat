import { canSelectDeleteMessage } from '../chatMessageSelection';
import { type AIAssistPoint } from '../../assist';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Keyboard, Share, View } from 'react-native';

import { textFor } from '../../../shared/i18n';
import type { ThemeColors } from '../../../shared/theme';
import { type ChatMessage } from '../../session';
import { ChatMessageMenu } from '../ChatMessageMenu';
import type { useGroupMessagePin } from '../useGroupMessagePin';
import type { useGroupModeratedRecall } from '../useGroupModeratedRecall';
import type { useChatMessageText } from '../useChatMessageText';
import type { ChatMessageAttachmentAction } from '../ChatMessageAttachments';
import {
  messageMenuGeometry,
  type MeasureMessageMenuSource,
  type MessageMenuFrame,
} from '../messageMenuGeometry';
import { useCurrentScope } from '../../../shared/useCurrentScope';

import type { ChatScreenProps } from './chatScreenTypes';
import type { useTimelineSelection } from './ChatTimelineSelection';

const recallWindowMs = 60 * 1000;

type TimelineMenuOptions = {
  chatScope: string;
  chatScopeActive: React.RefObject<boolean>;
  chatScopeRef: React.RefObject<string>;
  menuScope?: string;
  selectedMessage: ChatMessage | null;
  setSelectedMessage: (message: ChatMessage | null) => void;
  isReplyDeleted: (id: string, revision?: number) => boolean;
  recalledHistoryMessageIds: ReadonlySet<string>;
  fontScale: number;
};

export function useTimelineMenu({
  chatScope,
  chatScopeActive,
  chatScopeRef,
  menuScope,
  selectedMessage,
  setSelectedMessage,
  isReplyDeleted,
  recalledHistoryMessageIds,
  fontScale,
}: TimelineMenuOptions) {
  const [menuAttachmentId, setMenuAttachmentId] = useState<string>();
  const [messageMenuPosition, setMessageMenuPosition] = useState<ReturnType<
    typeof messageMenuGeometry
  > | null>(null);
  const menuAnchor = useRef<{
    scope: string;
    point: AIAssistPoint;
    frame: MessageMenuFrame;
    measureSource?: MeasureMessageMenuSource;
    isMine: boolean;
    item: ChatMessage;
    attachmentId?: string;
  } | null>(null);
  const menuMeasurement = useRef(0);
  const menuFrameTask = useRef<number | null>(null);
  const isCurrentMenuScope = useCurrentScope(menuScope);
  const messageAreaRef = useRef<View>(null);
  const closeMessageMenu = useCallback(() => {
    menuAnchor.current = null;
    menuMeasurement.current += 1;
    if (menuFrameTask.current !== null) {
      cancelAnimationFrame(menuFrameTask.current);
      menuFrameTask.current = null;
    }
    setMenuAttachmentId(undefined);
    setSelectedMessage(null);
    setMessageMenuPosition(null);
  }, [setSelectedMessage]);
  useLayoutEffect(() => {
    closeMessageMenu();
    return () => {
      menuAnchor.current = null;
      menuMeasurement.current += 1;
      if (menuFrameTask.current !== null)
        cancelAnimationFrame(menuFrameTask.current);
      menuFrameTask.current = null;
    };
  }, [closeMessageMenu, menuScope]);
  useEffect(() => {
    if (
      selectedMessage &&
      (isReplyDeleted(selectedMessage.id, selectedMessage.historyRevision) ||
        recalledHistoryMessageIds.has(selectedMessage.id))
    ) {
      closeMessageMenu();
    }
  }, [
    closeMessageMenu,
    isReplyDeleted,
    recalledHistoryMessageIds,
    selectedMessage,
  ]);
  const positionMessageMenu = () => {
    const anchor = menuAnchor.current;
    const area = messageAreaRef.current;
    if (!anchor || !area || anchor.scope !== menuScope) return;
    const revision = ++menuMeasurement.current;
    const current = () =>
      menuAnchor.current === anchor &&
      menuMeasurement.current === revision &&
      messageAreaRef.current === area &&
      isCurrentMenuScope() &&
      chatScopeActive.current &&
      chatScopeRef.current === chatScope;
    const position = (message: MessageMenuFrame | null) => {
      if (!current()) return;
      if (!message) {
        closeMessageMenu();
        return;
      }
      area.measureInWindow((x, y, width, height) => {
        if (!current() || width <= 0 || height <= 0) return;
        if (message.y + message.height <= y || message.y >= y + height) {
          closeMessageMenu();
          return;
        }
        const point = {
          x: message.x + anchor.point.x * message.width,
          y: message.y + anchor.point.y * message.height,
        };
        setMessageMenuPosition(
          messageMenuGeometry(
            point,
            anchor.isMine,
            message,
            { x, y, width, height },
            fontScale,
          ),
        );
        setMenuAttachmentId(anchor.attachmentId);
        setSelectedMessage(anchor.item);
      });
    };
    if (anchor.measureSource) anchor.measureSource(position);
    else position(anchor.frame);
  };
  const positionMenuRef = useRef(positionMessageMenu);
  positionMenuRef.current = positionMessageMenu;
  const repositionMessageMenu = useCallback(() => {
    if (!menuAnchor.current || menuFrameTask.current !== null) return;
    menuFrameTask.current = requestAnimationFrame(() => {
      menuFrameTask.current = null;
      positionMenuRef.current();
    });
  }, []);
  useEffect(repositionMessageMenu, [repositionMessageMenu, fontScale]);
  const openMessageMenu = (
    item: ChatMessage,
    isMine: boolean,
    point: AIAssistPoint,
    messageFrame: MessageMenuFrame,
    attachmentId?: string,
    measureSource?: MeasureMessageMenuSource,
  ) => {
    if (
      !menuScope ||
      !isCurrentMenuScope() ||
      messageFrame.width <= 0 ||
      messageFrame.height <= 0
    )
      return;
    const fraction = (value: number) => Math.max(0, Math.min(1, value));
    menuAnchor.current = {
      scope: menuScope,
      point: {
        x: fraction((point.x - messageFrame.x) / messageFrame.width),
        y: fraction((point.y - messageFrame.y) / messageFrame.height),
      },
      frame: messageFrame,
      item,
      attachmentId,
      measureSource,
      isMine,
    };
    positionMessageMenu();
  };
  const visibleMessageMenu =
    menuScope &&
    selectedMessage &&
    !isReplyDeleted(selectedMessage.id, selectedMessage.historyRevision) &&
    !recalledHistoryMessageIds.has(selectedMessage.id)
      ? messageMenuPosition
      : null;

  return {
    selectedMessage,
    visibleMessageMenu,
    menuAttachmentId,
    messageAreaRef,
    openMessageMenu,
    closeMessageMenu,
    repositionMessageMenu,
  };
}

type TimelineMenuProps = Pick<
  ChatScreenProps,
  'token' | 'language' | 'currentUserId' | 'onActionError' | 'onRecallMessage'
> & {
  messagePalette: ThemeColors;
  menu: ReturnType<typeof useTimelineMenu>;
  actions: ReturnType<typeof useTimelineSelection>;
  groupPin: ReturnType<typeof useGroupMessagePin>;
  moderatedRecall: ReturnType<typeof useGroupModeratedRecall>;
  messageText: ReturnType<typeof useChatMessageText>;
  ordinaryAttachmentTarget: boolean;
  startSelection: (message: ChatMessage) => void;
  onReply: (message: ChatMessage) => void;
  stopTyping: () => void;
  setAttachmentAction: (request: {
    messageId: string;
    action: ChatMessageAttachmentAction;
  }) => void;
};

export function ChatTimelineMenu({
  token,
  language,
  currentUserId,
  onActionError,
  onRecallMessage,
  messagePalette,
  menu,
  actions,
  groupPin,
  moderatedRecall,
  messageText,
  ordinaryAttachmentTarget,
  startSelection,
  onReply,
  stopTyping,
  setAttachmentAction,
}: TimelineMenuProps) {
  const {
    selectedMessage,
    visibleMessageMenu,
    menuAttachmentId,
    closeMessageMenu,
  } = menu;
  if (!visibleMessageMenu || !selectedMessage) return null;
  const {
    historyScope,
    forwardingAvailable,
    sourceCanForward,
    setForwardSelection,
    setReportTarget,
    batchDelete,
    setDeleteSelection,
  } = actions;
  const isSelectedMessageMine = visibleMessageMenu.isMine;
  const selectedTextAction = messageText.availableAction(selectedMessage);
  const selectedPinAction = groupPin.messageAction(selectedMessage);
  const selectedTextOutput = messageText.outputFor(selectedMessage);
  const canRecallSelectedMessage = (() => {
    if (
      !isSelectedMessageMine ||
      selectedMessage.id.startsWith('local-') ||
      !selectedMessage.createdAt
    ) {
      return false;
    }
    const createdAt = Date.parse(selectedMessage.createdAt);
    return !Number.isNaN(createdAt) && Date.now() - createdAt <= recallWindowMs;
  })();

  return (
    <ChatMessageMenu
      palette={messagePalette}
      language={language}
      selectedMessage={selectedMessage}
      position={visibleMessageMenu}
      arrowLeft={visibleMessageMenu.arrowLeft}
      canRecall={canRecallSelectedMessage}
      pinAction={selectedPinAction}
      onGroupPin={message => {
        Keyboard.dismiss();
        groupPin.begin(message);
      }}
      onModerateRecall={
        moderatedRecall.canModerate(selectedMessage.id)
          ? moderatedRecall.confirm
          : undefined
      }
      onForward={
        forwardingAvailable && sourceCanForward(selectedMessage)
          ? source => {
              setForwardSelection({
                scope: historyScope,
                messages: [source],
                fromSelection: false,
              });
            }
          : undefined
      }
      onReport={
        token &&
        ordinaryAttachmentTarget &&
        selectedMessage.senderType === 'user' &&
        typeof selectedMessage.metadata?.senderUserId === 'string' &&
        selectedMessage.metadata.senderUserId !== currentUserId
          ? message =>
              setReportTarget({
                scope: historyScope,
                id: message.id,
              })
          : undefined
      }
      onSelectMessages={
        (forwardingAvailable && sourceCanForward(selectedMessage)) ||
        (batchDelete && canSelectDeleteMessage(selectedMessage))
          ? startSelection
          : undefined
      }
      translationVisible={
        selectedTextAction === 'translate' &&
        selectedTextOutput?.status === 'ready' &&
        selectedTextOutput.visible
      }
      transcriptionVisible={
        selectedTextAction === 'transcribe' &&
        selectedTextOutput?.status === 'ready' &&
        selectedTextOutput.visible
      }
      onTranslate={
        selectedTextAction === 'translate' ? messageText.toggle : undefined
      }
      onTranscribe={
        selectedTextAction === 'transcribe' ? messageText.toggle : undefined
      }
      attachmentId={menuAttachmentId}
      onShare={
        messageText.canShareText(selectedMessage)
          ? message => {
              Share.share({ message: message.content }).catch(() =>
                onActionError(
                  textFor(
                    language,
                    '分享失败，请重试。',
                    'Could not share. Try again.',
                  ),
                ),
              );
            }
          : undefined
      }
      onClose={closeMessageMenu}
      onReply={onReply}
      onDeleteMessage={() => {
        stopTyping();
        Keyboard.dismiss();
        setDeleteSelection({
          scope: historyScope,
          messages: [selectedMessage],
          batch: false,
        });
      }}
      onRecallMessage={onRecallMessage}
      onActionMessage={onActionError}
      onViewAttachments={(message, attachmentId) => {
        setAttachmentAction({
          messageId: message.id,
          action: { type: 'image', attachmentId },
        });
      }}
      onPreviewAttachment={attachment => {
        setAttachmentAction({
          messageId: selectedMessage.id,
          action: { type: 'file', attachmentId: attachment.id },
        });
      }}
      onSaveAttachment={attachment => {
        setAttachmentAction({
          messageId: selectedMessage.id,
          action: {
            type: 'image',
            attachmentId: attachment.id,
            save: true,
          },
        });
      }}
    />
  );
}
