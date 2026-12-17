import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { ChatCallOptionsSheet } from '../ChatCallOptionsSheet';
import { ChatGroupPinSheet } from '../ChatGroupMessagePin';
import { ChatSourceSheets } from './ChatSourcePicker';
import {
  ChatAttachmentReviewSheet,
  ChatImagePreview,
} from './ChatAttachmentSheets';
import type { ChatScreenProps } from './chatScreenTypes';
import { TimelineSelectionSheets } from './ChatTimelineSelection';
import type { ChatSession } from './useChatSession';
import type { ChatDismiss } from './useChatDismiss';
import type { ChatViewport } from './useChatViewport';
import type { ChatControls } from './useChatControls';
import type { ChatSendActions } from './useChatSend';

export function ChatSheets({
  screen,
  session,
  dismiss,
  viewport,
  controls,
  sending,
}: {
  screen: ChatScreenProps;
  session: ChatSession;
  dismiss: ChatDismiss;
  viewport: ChatViewport;
  controls: ChatControls;
  sending: ChatSendActions;
}) {
  const {
    token,
    onStartVoiceCall,
    voiceCallUnavailableReason,
    chatHistoryFiltersEnabled = false,
    chatGroupManagementEnabled = false,
    groupJoinApprovalEnabled = false,
    groupMentionsEnabled = false,
    groupMemberMuteEnabled = false,
    onGroupMuteRejection,
    groupAnnouncementReadEnabled = false,
    groupAnnouncementSyncVersion,
    onGroupAnnouncementChanged,
    language,
    currentUserId,
    thread,
    routeFocused = true,
    onDeleteMessage,
    getDeletedMessageIds,
    onSetMuted,
    onClearHistory,
    onGroupLeft,
    onGroupChanged,
    onActionError,
    onOpenPeerProfile,
    threadSettingsOpen: isThreadSettingsOpen = false,
    onCloseThreadSettings = () => {},
    renderThreadSettings,
    forwardTargets = [],
    chatMergedForwardEnabled = false,
    onForwardComplete,
    onForwardSuccess,
  } = screen;
  const { attachmentActions } = sending;
  const { composerHandle, canOpenCallOptions } = controls;
  const {
    sources,
    callOptionsScope,
    setCallOptionsScope,
    receipts,
    messagePalette,
    navigation,
  } = viewport;
  const { chatBackButton } = dismiss;
  const {
    setLocallyLeftGroupScope,
    chatScope,
    history,
    composerDraft,
    groupMembership,
    hasLeftGroup,
    groupDisbanded,
    groupMuteBlockReason,
    canUseOrdinaryAttachments,
    ordinaryAttachmentsEnabled,
    selectionActions,
    attachments,
    submitting,
    draftContext,
    isSending,
    reduceMotion,
    groupPin,
    pinClearButton,
  } = session;
  const { historyRevision, historyScope } = history;
  const { text: draft } = composerDraft;
  const { canSearchHistory } = selectionActions;
  const { chatScopeRef } = attachments.scope;
  const { isReplyDeleted, isReplyRecalled, recalledHistoryMessageIds } =
    attachments.reply;
  const { contextAccessWarning } = draftContext;
  const { groupReceipts } = receipts;
  const { openHistoryMessage } = navigation;

  return (
    <>
      <ChatAttachmentReviewSheet
        screen={screen}
        attachments={attachments}
        actions={attachmentActions}
        routeFocused={routeFocused}
        draft={draft}
        contextAccessWarning={contextAccessWarning}
        groupMuteBlockReason={groupMuteBlockReason}
        canUseOrdinaryAttachments={canUseOrdinaryAttachments}
        ordinaryAttachmentsEnabled={ordinaryAttachmentsEnabled}
        submitting={submitting}
        isSending={isSending}
        messagePalette={messagePalette}
      />

      <ChatSourceSheets
        screen={screen}
        attachments={attachments}
        draftContext={draftContext}
        sources={sources}
        composerHandle={composerHandle}
        messagePalette={messagePalette}
      />
      {canOpenCallOptions && callOptionsScope === chatScope ? (
        <ChatCallOptionsSheet
          key={chatScope}
          palette={messagePalette}
          language={language}
          reduceMotion={reduceMotion}
          voiceUnavailableReason={voiceCallUnavailableReason}
          onClose={() => setCallOptionsScope(undefined)}
          onDismiss={() => {
            if (chatScopeRef.current === chatScope)
              composerHandle.current?.focusToolsTrigger();
          }}
          onStartVoiceCall={
            onStartVoiceCall
              ? () => {
                  if (chatScopeRef.current !== chatScope) return;
                  setCallOptionsScope(undefined);
                  onStartVoiceCall();
                }
              : undefined
          }
        />
      ) : null}
      {renderThreadSettings?.({
        visible: isThreadSettingsOpen,
        threadId: thread.id,
        muted: Boolean(thread.pendingMuted ?? thread.muted),
        palette: messagePalette,
        language,
        onClose: onCloseThreadSettings,
        onSetMuted,
        onClearHistory,
        token,
        groupId: thread.kind === 'group' ? thread.groupId : undefined,
        currentUserId,
        groupManagementEnabled: chatGroupManagementEnabled,
        groupJoinApprovalEnabled,
        groupMentionsEnabled,
        groupMemberMuteEnabled,
        groupReadReceipts: groupReceipts.supported
          ? {
              value: groupReceipts.preference?.shareReadReceipts,
              saving: groupReceipts.preferenceSaving,
              loading: groupReceipts.preferenceLoading,
              error: groupReceipts.preferenceError,
              onChange: groupReceipts.setSharing,
              onRetry: groupReceipts.retryPreference,
            }
          : undefined,
        groupAnnouncementReadEnabled,
        groupAnnouncementVersion: thread.groupAnnouncementVersion,
        groupAnnouncementSyncVersion,
        onGroupAnnouncementChanged,
        groupManagementRevision: thread.groupManagementRevision,
        groupMembershipStatus: groupMembership,
        groupDisbanded,
        searchFiltersEnabled: chatHistoryFiltersEnabled,
        historyRevision,
        deletedMessageIds: getDeletedMessageIds?.(thread.id),
        recalledMessageIds: recalledHistoryMessageIds,
        hasLeftGroup,
        onGroupLeft: revision => {
          if (revision === undefined) setLocallyLeftGroupScope(chatScope);
          return onGroupLeft?.(revision);
        },
        onGroupChanged,
        onOpenProfile: thread.peerAiId ? onOpenPeerProfile : undefined,
        onOpenMessage: canSearchHistory ? openHistoryMessage : undefined,
        onActionError,
      })}
      {groupPin.intent ? (
        <ChatGroupPinSheet
          palette={messagePalette}
          language={language}
          kind={groupPin.intent.kind}
          reduceMotion={reduceMotion}
          replacing={
            groupPin.intent.kind === 'set' && groupPin.intent.replacing
          }
          onCancel={groupPin.cancel}
          onConfirm={groupPin.confirm}
          onDismiss={confirmed => {
            if (!groupPin.isCurrent()) return;
            const target =
              (!confirmed &&
                groupPin.intent?.kind === 'clear' &&
                groupPin.intent.source === 'banner' &&
                pinClearButton.current) ||
              chatBackButton.current;
            if (target)
              AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
          }}
        />
      ) : null}

      <TimelineSelectionSheets
        actions={selectionActions}
        language={language}
        messagePalette={messagePalette}
        token={token}
        thread={thread}
        onForwardSuccess={onForwardSuccess}
        onForwardComplete={onForwardComplete}
        onDeleteMessage={onDeleteMessage}
        onActionError={onActionError}
        onGroupMuteRejection={onGroupMuteRejection}
        chatMergedForwardEnabled={chatMergedForwardEnabled}
        forwardTargets={forwardTargets}
        reduceMotion={reduceMotion}
        chatBackButton={chatBackButton}
        isReplyDeleted={isReplyDeleted}
        isReplyRecalled={isReplyRecalled}
      />
      <ChatImagePreview
        screen={screen}
        attachments={attachments}
        historyScope={historyScope}
        historyRevision={historyRevision}
        reduceMotion={reduceMotion}
        messagePalette={messagePalette}
      />
    </>
  );
}
