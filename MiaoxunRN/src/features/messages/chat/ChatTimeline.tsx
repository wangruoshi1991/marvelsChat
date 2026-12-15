import { SelectableChatMessage } from '../ChatSelectionControls';
import { forwardMessageLabel } from '../chatMessageSelection';
import type { useChatReceipts } from './useChatReceipts';
import { type AIContextReference } from '../../../models/aiTask';
import {
  renderTimelineSections,
  ButlerTimelineLoading,
} from './ChatTimelineSections';
import type { useAITasks } from '../../ai';
import React, { useMemo } from 'react';
import { FlatList, Keyboard, StyleSheet, View } from 'react-native';

import {
  ContentPreview,
  contentPreviewReference,
} from '../../../models/chatContentPreview';
import type { useChatContentPreviews } from '../useChatContentPreviews';
import { AlbumChangeMessageCard } from '../AlbumChangeMessageCard';
import { albumChangePreviewReference } from '../../../models/albumChangePreview';
import { ContentPreviewMessageCard } from '../ContentPreviewMessageCard';
import { textFor } from '../../../shared/i18n';
import { styles } from '../../../shared/styles';
import { ChatMessageItem } from '../ChatMessageItem';
import type { useChatMessageText } from '../useChatMessageText';
import { ChatMessageTextResult } from '../ChatMessageTextResult';
import type { ChatMessageAttachmentAction } from '../ChatMessageAttachments';
import { saveComicImageToLibrary } from '../../../services/comicMediaLibrary';
import { WorkspaceContributionCard } from '../WorkspaceContributionCard';
import { useWorkspaceContributions } from '../useWorkspaceContributions';
import { buildChatTimeline, ChatTimelineItem } from '../chatTimeline';
import type { useChatScroll } from './useChatScroll';
import type {
  useTimelineHistory,
  useHistoryNavigation,
} from './useChatHistory';
import { ChatHistoryReturn } from '../ChatHistoryControls';
import { ChatHistoryCell, ChatHistoryLayout } from '../useChatHistoryAnchor';

import type { ChatScreenProps } from './chatScreenTypes';
import type { useTimelineMenu } from './ChatTimelineMenu';
import type { useTimelineSelection } from './ChatTimelineSelection';

const chatVisiblePosition = { minIndexForVisible: 1 };

type TimelineDataOptions = Pick<
  ChatScreenProps,
  'token' | 'thread' | 'workspaceContribution'
> & {
  professional: boolean;
  history: ReturnType<typeof useTimelineHistory>;
};

// Keep a single ordered snapshot for rendering, scroll targets and history.
export function useChatTimeline({
  token,
  thread,
  professional,
  workspaceContribution,
  history,
}: TimelineDataOptions) {
  const { searchWindow, historyTarget } = history;
  const contributionAgentId =
    thread.kind !== 'group' &&
    (professional || thread.agentId === 'miaoxun-butler')
      ? thread.agentId || undefined
      : undefined;
  const contributions = useWorkspaceContributions(
    token,
    contributionAgentId,
    contributionAgentId && workspaceContribution
      ? {
          id: workspaceContribution.workspace.id,
          nodeId: workspaceContribution.step.id,
        }
      : undefined,
  );
  const butlerTimelineLoading =
    contributionAgentId === 'miaoxun-butler' &&
    !workspaceContribution &&
    contributions.initialLoading;
  const timeline = useMemo(
    () =>
      butlerTimelineLoading
        ? []
        : buildChatTimeline(
            history.visibleMessages,
            contributions.contributions,
          ),
    [
      butlerTimelineLoading,
      history.visibleMessages,
      contributions.contributions,
    ],
  );
  const historyIndex = historyTarget
    ? timeline.findIndex(
        item =>
          item.kind === 'message' &&
          item.message.id === historyTarget.messageId &&
          !item.message.deletedAt &&
          !item.message.recalledAt,
      )
    : -1;
  const visibleMentionWindow = searchWindow?.origin === 'mention';
  const mentionMessageKey = visibleMentionWindow
    ? `message:${searchWindow.messageId}`
    : undefined;

  return {
    timeline,
    historyIndex,
    contributionAgentId,
    butlerTimelineLoading,
    contributions,
    visibleMentionWindow,
    mentionMessageKey,
  };
}

type MessageProps = React.ComponentProps<typeof ChatMessageItem>;
type TimelineProps = Pick<
  ChatScreenProps,
  'palette' | 'onLoadHistory' | 'onRefreshThread' | 'onAlbumChangeApplied'
> & {
  data: ReturnType<typeof useChatTimeline>;
  history: ReturnType<typeof useTimelineHistory>;
  navigation: ReturnType<typeof useHistoryNavigation>;
  scroll: ReturnType<typeof useChatScroll>;
  receipts: ReturnType<typeof useChatReceipts>;
  menu: ReturnType<typeof useTimelineMenu>;
  actions: ReturnType<typeof useTimelineSelection>;
  tasks: ReturnType<typeof useAITasks>;
  previews: ReturnType<typeof useChatContentPreviews>;
  messageText: ReturnType<typeof useChatMessageText>;
  chatScope: string;
  isComic: boolean;
  isSending: boolean;
  submitting: React.RefObject<boolean>;
  receiptActive: boolean;
  canReadAlbumChanges: boolean;
  albumPickerOpen: boolean;
  visibleMessages: string[];
  isChatInteractionBlocked: boolean;
  assistActive: boolean;
  openUnreadMention: boolean;
  onOpenComic: (preview: ContentPreview, restoreFocus?: () => void) => void;
  onSelectContext: (preview: ContentPreview) => void;
  openContextReference: (
    reference: AIContextReference,
    restoreFocus?: () => void,
  ) => Promise<void>;
  attachmentAction: {
    messageId: string;
    action: ChatMessageAttachmentAction;
  } | null;
  onOpenImage?: (
    messageId: string,
    ...args: Parameters<NonNullable<MessageProps['onOpenConversationImage']>>
  ) => void;
  messageProps: Pick<
    MessageProps,
    | 'palette'
    | 'language'
    | 'thread'
    | 'agents'
    | 'token'
    | 'currentUserId'
    | 'currentUserName'
    | 'currentUserAvatarConfig'
    | 'isDarkPalette'
    | 'reduceMotion'
    | 'renderUserAvatar'
    | 'chatImageAIEnabled'
    | 'onOpenMergedForward'
    | 'isReplySourceDeleted'
    | 'onAttachmentActionConsumed'
    | 'onActionMessage'
    | 'albumResultPreviewActive'
    | 'onConfirmUIPreferences'
    | 'onSelectAlbumResultPhoto'
    | 'onOpenAgentAccess'
    | 'onOpenWorkspace'
    | 'onRestoreWorkspaceContext'
    | 'onEditWorkspaceDiscussion'
    | 'onEditAgentMessage'
    | 'onEditFailedMention'
    | 'onRetrySend'
  >;
  children: React.ReactNode;
};

export const ChatTimeline = React.memo(function ChatTimelineView({
  palette,
  onLoadHistory,
  onRefreshThread,
  onAlbumChangeApplied,
  data,
  history,
  navigation,
  scroll,
  receipts,
  menu,
  actions,
  tasks,
  previews,
  messageText,
  chatScope,
  isComic,
  isSending,
  submitting,
  receiptActive,
  canReadAlbumChanges,
  albumPickerOpen,
  visibleMessages,
  isChatInteractionBlocked,
  assistActive,
  openUnreadMention,
  onOpenComic,
  onSelectContext,
  openContextReference,
  attachmentAction,
  onOpenImage,
  messageProps,
  children,
}: TimelineProps) {
  const { timeline, contributions, visibleMentionWindow } = data;
  const {
    token,
    thread,
    agents,
    palette: messagePalette,
    language,
    albumResultPreviewActive: routeFocused,
    onActionMessage: onActionError,
    onOpenAgentAccess: openAgentAccess,
    onOpenWorkspace,
    onRestoreWorkspaceContext: restoreWorkspaceContext,
  } = messageProps;
  const {
    historyScope,
    historyRevision,
    historyTarget,
    historyFocus,
    searchWindow,
  } = history;
  const { requestOlderHistory, loadHistory, openLatest, openHistoryMessage } =
    navigation;
  const {
    listRef,
    listScope,
    latestPlacement,
    trackInitialLatest,
    hideInitialTimeline,
    showButlerTimelineLoading,
    isCurrentLatestPlacement,
    nearLatest,
    recordVisibleHistoryCell,
    onScrollToIndexFailed,
    onTimelineScroll,
    onTimelineDrag,
    onChatScrollEndDrag,
    onTimelineLayout,
    onTimelineContentSizeChange,
  } = scroll;
  const {
    setObservedPlacement,
    readForeground,
    viewability,
    visibleReadConfig,
    groupViewability,
    groupReceipts,
    deliveryReceipts,
  } = receipts;
  const {
    messageAreaRef,
    visibleMessageMenu,
    selectedMessage,
    openMessageMenu,
    repositionMessageMenu,
  } = menu;
  const {
    canSearchHistory,
    selection,
    selectedIds,
    selectableIds,
    toggleSelection,
  } = actions;
  const renderMessage = ({
    item,
    index,
  }: {
    item: ChatTimelineItem;
    index: number;
  }) => {
    if (item.kind === 'contribution')
      return (
        <WorkspaceContributionCard
          contribution={item.contribution}
          agents={agents}
          token={token}
          palette={messagePalette}
          language={language}
          agentId={thread.agentId || undefined}
          onDiscuss={restoreWorkspaceContext}
          onOpenWorkspace={onOpenWorkspace}
        />
      );
    const timelineMessage = item.message;
    const previous = timeline[index - 1];
    const albumChange = canReadAlbumChanges
      ? albumChangePreviewReference(timelineMessage, thread.id)
      : null;
    const albumChangeCard =
      albumChange && token ? (
        <AlbumChangeMessageCard
          key={`${chatScope}:${timelineMessage.id}:${albumChange.id}`}
          token={token}
          threadId={thread.id}
          messageId={timelineMessage.id}
          previewId={albumChange.id}
          active={
            receiptActive &&
            !albumPickerOpen &&
            readForeground &&
            visibleMessages.includes(timelineMessage.id)
          }
          blocked={isSending || isChatInteractionBlocked}
          palette={messagePalette}
          language={language}
          onApplied={onAlbumChangeApplied}
        />
      ) : null;
    const reference = isComic
      ? contentPreviewReference(timelineMessage, thread.id, thread.agentId)
      : null;
    const entry = reference ? previews.entries[reference.id] : undefined;
    const contentPreviewCard =
      reference && token ? (
        <ContentPreviewMessageCard
          key={`${chatScope}:${timelineMessage.id}:${reference.id}`}
          token={token}
          palette={messagePalette}
          language={language}
          viewerActive={routeFocused}
          {...entry}
          busy={Boolean(entry?.busy) || isSending}
          loading={!entry || entry.loading}
          onConfirm={() => {
            if (submitting.current) return;
            previews.confirm(reference.id).catch(onActionError);
          }}
          onReject={() => {
            if (submitting.current) return;
            previews.reject(reference.id).catch(onActionError);
          }}
          onRefresh={() => {
            previews.refresh(reference.id).catch(onActionError);
          }}
          onOpen={restoreFocus => {
            if (entry?.preview) onOpenComic(entry.preview, restoreFocus);
          }}
          onOpenSource={(mediaAssetId, restoreFocus) => {
            openContextReference(
              {
                kind: 'station-photo',
                id: mediaAssetId,
                title: textFor(language, '参考图片', 'Reference image'),
              },
              restoreFocus,
            ).catch(() => undefined);
          }}
          onSelectContext={() => {
            if (submitting.current || !entry?.preview) return;
            if (!['pending', 'confirmed'].includes(entry.preview.status))
              return;

            onSelectContext(entry.preview);
          }}
          onSaveImage={async (_frameIndex, mediaAssetId) => {
            await saveComicImageToLibrary({ token, mediaAssetId });
          }}
        />
      ) : undefined;
    const textAction = messageText.availableAction(timelineMessage);
    const textOutput = messageText.outputFor(timelineMessage);
    const bubble = (
      <ChatMessageItem
        {...messageProps}
        item={timelineMessage}
        focused={historyTarget?.messageId === timelineMessage.id}
        messageEnhancement={
          textAction && textOutput ? (
            <ChatMessageTextResult
              action={textAction}
              output={textOutput}
              translation={messageText.translationFor(timelineMessage)}
              language={language}
              palette={messagePalette}
              onRetry={() => {
                messageText.toggle(timelineMessage);
              }}
              onTranslateTranscript={
                messageText.canTranslateTranscript(timelineMessage)
                  ? () => {
                      messageText.translateTranscript(timelineMessage);
                    }
                  : undefined
              }
              onTranscribeAgain={() => {
                messageText.retranscribe(timelineMessage);
              }}
            />
          ) : undefined
        }
        deliveryStatus={deliveryReceipts.statuses[timelineMessage.id]}
        groupReceipt={groupReceipts.receipts[timelineMessage.id]}
        previousMessage={previous?.kind === 'message' ? previous.message : null}
        onOpenMessageMenu={openMessageMenu}
        onOpenReplyMessage={
          canSearchHistory && !openUnreadMention
            ? id => {
                Keyboard.dismiss();
                openHistoryMessage({ id, historyRevision }, 'quote');
              }
            : undefined
        }
        attachmentAction={
          attachmentAction?.messageId === timelineMessage.id
            ? attachmentAction.action
            : undefined
        }
        onOpenConversationImage={
          onOpenImage && !selection && timelineMessage.senderType !== 'agent'
            ? (photo, images) => onOpenImage(timelineMessage.id, photo, images)
            : undefined
        }
        onOpenContextReference={openContextReference}
        contentPreviewCard={contentPreviewCard || albumChangeCard}
      />
    );
    if (!selection) return bubble;
    return (
      <SelectableChatMessage
        checked={selectedIds.has(timelineMessage.id)}
        disabled={!selectableIds.has(timelineMessage.id)}
        id={timelineMessage.id}
        label={`${timelineMessage.senderName}：${forwardMessageLabel(
          timelineMessage,
          language,
        )}`}
        onPress={() => toggleSelection(timelineMessage.id)}
        palette={messagePalette}
      >
        {bubble}
      </SelectableChatMessage>
    );
  };

  return (
    <View
      ref={messageAreaRef}
      collapsable={false}
      onLayout={repositionMessageMenu}
      style={styles.chatMessageArea}
    >
      <ChatHistoryLayout.Provider value={recordVisibleHistoryCell}>
        <FlatList
          ref={listRef}
          key={
            groupReceipts.supported
              ? `group-receipts:${listScope}`
              : onLoadHistory
              ? listScope
              : undefined
          }
          CellRendererComponent={
            onLoadHistory || trackInitialLatest ? ChatHistoryCell : undefined
          }
          testID={onLoadHistory ? 'chat-history-list' : undefined}
          style={[
            styles.chatMessageList,
            hideInitialTimeline && taskStyles.pendingTimeline,
          ]}
          pointerEvents={hideInitialTimeline ? 'none' : 'auto'}
          data={timeline}
          extraData={groupReceipts.receipts}
          keyExtractor={item => item.key}
          contentContainerStyle={styles.messages}
          initialNumToRender={visibleMentionWindow ? 17 : 12}
          onViewableItemsChanged={
            groupReceipts.supported ? undefined : viewability
          }
          viewabilityConfig={
            groupReceipts.supported ? undefined : visibleReadConfig
          }
          viewabilityConfigCallbackPairs={
            groupReceipts.supported ? groupViewability : undefined
          }
          maintainVisibleContentPosition={
            onLoadHistory ? { minIndexForVisible: 0 } : chatVisiblePosition
          }
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          accessibilityElementsHidden={
            hideInitialTimeline || Boolean(visibleMessageMenu)
          }
          importantForAccessibility={
            hideInitialTimeline || visibleMessageMenu
              ? 'no-hide-descendants'
              : 'auto'
          }
          scrollEnabled={!assistActive && !selectedMessage}
          onScroll={event => onTimelineScroll(event, repositionMessageMenu)}
          onScrollBeginDrag={onTimelineDrag}
          onScrollEndDrag={onChatScrollEndDrag}
          onStartReached={onLoadHistory ? requestOlderHistory : undefined}
          onStartReachedThreshold={0.1}
          scrollEventThrottle={16}
          {...renderTimelineSections({
            language,
            palette,
            token,
            onRefreshThread,
            onActionError,
            onLoadHistory,
            onOpenAgentAccess: openAgentAccess,
            messagePalette,
            history,
            loadHistory,
            listRef,
            contributions,
            tasks,
            timeline,
          })}
          onScrollToIndexFailed={onScrollToIndexFailed}
          onLayout={event => {
            if (!isCurrentLatestPlacement()) return;
            if (
              !timeline.length &&
              !showButlerTimelineLoading &&
              event?.nativeEvent.layout.height > 0
            )
              setObservedPlacement(latestPlacement);
            onTimelineLayout(event?.nativeEvent.layout.height);
          }}
          onContentSizeChange={(_width, height) =>
            onTimelineContentSizeChange(height, repositionMessageMenu)
          }
          renderItem={renderMessage}
        />
      </ChatHistoryLayout.Provider>
      {showButlerTimelineLoading ? (
        <ButlerTimelineLoading
          language={language}
          messagePalette={messagePalette}
        />
      ) : null}
      {onLoadHistory &&
      !hideInitialTimeline &&
      !selection &&
      !selectedMessage &&
      (openUnreadMention ||
        searchWindow ||
        historyFocus?.scope === historyScope ||
        !nearLatest) ? (
        <ChatHistoryReturn
          palette={messagePalette}
          language={language}
          searchWindow={Boolean(historyTarget)}
          fromGroupPin={historyTarget?.origin === 'pin'}
          fromUnreadMention={visibleMentionWindow}
          fromQuote={historyTarget?.origin === 'quote'}
          onPress={openLatest}
        />
      ) : null}

      {children}
    </View>
  );
});

const taskStyles = StyleSheet.create({
  pendingTimeline: { opacity: 0 },
});
