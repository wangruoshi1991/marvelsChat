import React from 'react';
import { Keyboard, View } from 'react-native';
import { displayText, publicPresenceText, textFor } from '../../../shared/i18n';
import { styles } from '../../../shared/styles';
import { ChatHeader } from '../../../shared/ui';
import { isThreadOnline } from '../messageUtils';
import type { ChatScreenProps } from './chatScreenTypes';
import { ChatTimeline } from './ChatTimeline';
import { ChatTimelineHeader } from './ChatTimelineSections';
import { ChatTimelineMenu } from './ChatTimelineMenu';
import type { ChatSession } from './useChatSession';
import type { ChatDismiss } from './useChatDismiss';
import type { ChatViewport } from './useChatViewport';
import type { ChatControls } from './useChatControls';
import type { ChatSendActions } from './useChatSend';

export function ChatTimelineView({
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
    chatImageAIEnabled = false,
    onOpenGroupAnnouncement,
    openUnreadMention = false,
    receiptActive = true,
    typingActive = true,
    typingParticipants = [],
    onAuthorizeAlbumAI,
    palette,
    language,
    currentUserId,
    currentUserName,
    currentUserAvatarConfig,
    thread,
    agents,
    renderUserAvatar,
    routeFocused = true,
    onOpenMergedForward,
    onRecallMessage,
    onActionError,
    onOpenThreadSettings,
    onOpenWorkspace,
    onRefreshThread,
    onAlbumChangeApplied,
    onLoadHistory,
    onConfirmUIPreferences,
  } = screen;
  const { attachmentActions } = sending;
  const { backFromChat, moderatedRecall } = controls;
  const {
    scroll,
    sources,
    receipts,
    unreadMention,
    messagePalette,
    isDarkPalette,
    canConfigureThread,
    startSelection,
    navigation,
    menu,
  } = viewport;
  const {
    openAgentAccess,
    setComposerFocusRequest,
    chatBackButton,
    isChatInteractionBlocked,
  } = dismiss;
  const {
    assist,
    isComic,
    canReadAlbumChanges,
    canRequestAlbumChanges,
    visibleMessages,
    chatScope,
    history,
    timelineData,
    ordinaryAttachmentTarget,
    groupMuteBlockReason,
    announcementGroupId,
    mentionContext,
    canUseOrdinaryAttachments,
    stopTyping,
    selectionActions,
    attachments,
    submitting,
    draftContext,
    tasks,
    isSending,
    chatVoice,
    cancelChatSpeech,
    reduceMotion,
    messageText,
    groupPin,
    pinClearButton,
  } = session;
  const { searchWindow } = history;
  const { selection, selectedMessages } = selectionActions;
  const {
    setReplyTarget,
    isReplyDeleted,
    isReplyRecalled,
    isPinTargetUnavailable,
  } = attachments.reply;
  const { openContextReference } = attachments.preview;
  const { attachmentAction, setAttachmentAction, consumeAttachmentAction } =
    attachments;
  const {
    workspaceContext,
    preserveDraftForAccess,
    restoreWorkspaceContext,
    selectPreviewContext,
    editWorkspaceDiscussion,
    editAgentMessage,
    editFailedMention,
  } = draftContext;
  const {
    openComicPanel,
    albumPickerOpen,
    previews,
    selectAlbumOperationSource,
  } = sources;
  const { openHistoryMessage, returnToLatest } = navigation;
  const { retrySend } = attachmentActions;

  const threadAgent = thread.agentId
    ? agents.find(agent => agent.key === thread.agentId) || null
    : null;
  const threadOnline = isThreadOnline(thread, threadAgent);
  const presenceSubtitle = thread.agentId
    ? textFor(
        language,
        threadOnline ? '在线' : '离线',
        threadOnline ? 'Online' : 'Offline',
      )
    : thread.peerUserId
    ? publicPresenceText(language, thread.peerPresenceStatus)
    : '';
  let typingSubtitle: string | undefined;
  if (
    typingActive &&
    canUseOrdinaryAttachments &&
    !thread.agentId &&
    typingParticipants.length
  ) {
    const [first] = typingParticipants;
    if (thread.kind === 'direct')
      typingSubtitle = textFor(language, '对方正在输入…', 'Typing…');
    else if (typingParticipants.length === 1 && first.displayName)
      typingSubtitle = textFor(
        language,
        `${first.displayName} 正在输入…`,
        `${first.displayName} is typing…`,
      );
    else
      typingSubtitle = textFor(
        language,
        `${typingParticipants.length} 位成员正在输入…`,
        `${typingParticipants.length} group members typing…`,
      );
  }
  return (
    <View style={styles.chatSwipeSurface}>
      <ChatHeader
        palette={messagePalette}
        language={language}
        title={
          selection
            ? textFor(
                language,
                `已选择 ${selectedMessages.length} 条`,
                `${selectedMessages.length} selected`,
              )
            : displayText(language, thread.title)
        }
        subtitle={selection ? undefined : presenceSubtitle}
        typingSubtitle={selection ? undefined : typingSubtitle}
        subtitleStatus={
          presenceSubtitle ? (threadOnline ? 'online' : 'offline') : undefined
        }
        onBack={backFromChat}
        backRef={chatBackButton}
        onOpenSettings={
          !selection &&
          !openUnreadMention &&
          canConfigureThread &&
          onOpenThreadSettings
            ? () => {
                stopTyping();
                Keyboard.dismiss();
                cancelChatSpeech();
                if (['preparing', 'recording'].includes(chatVoice.status))
                  chatVoice.finish(true);
                onOpenThreadSettings();
              }
            : undefined
        }
      />

      <ChatTimelineHeader
        thread={thread}
        language={language}
        token={token}
        onOpenGroupAnnouncement={onOpenGroupAnnouncement}
        onAuthorizeAlbumAI={onAuthorizeAlbumAI}
        onActionError={onActionError}
        messagePalette={messagePalette}
        announcementGroupId={announcementGroupId}
        selection={Boolean(selection)}
        groupPin={groupPin}
        pinClearButton={pinClearButton}
        history={history}
        openHistoryMessage={openHistoryMessage}
        preserveDraftForAccess={preserveDraftForAccess}
        openUnreadMention={openUnreadMention}
        unreadMention={unreadMention}
        onOpenComics={
          isComic
            ? restoreFocus =>
                openComicPanel({
                  scope: chatScope,
                  kind: 'history',
                  restoreFocus,
                })
            : undefined
        }
      />

      <ChatTimeline
        palette={palette}
        onLoadHistory={onLoadHistory}
        onRefreshThread={onRefreshThread}
        onAlbumChangeApplied={onAlbumChangeApplied}
        data={timelineData}
        history={history}
        navigation={navigation}
        scroll={scroll}
        receipts={receipts}
        menu={menu}
        actions={selectionActions}
        tasks={tasks}
        previews={previews}
        messageText={messageText}
        chatScope={chatScope}
        isComic={isComic}
        isSending={isSending}
        submitting={submitting}
        receiptActive={receiptActive}
        canReadAlbumChanges={canReadAlbumChanges}
        albumPickerOpen={albumPickerOpen}
        visibleMessages={visibleMessages}
        isChatInteractionBlocked={isChatInteractionBlocked}
        assistActive={assist.isActive}
        openUnreadMention={openUnreadMention}
        onOpenComic={sources.openComicPreview}
        onSelectContext={selectPreviewContext}
        openContextReference={openContextReference}
        attachmentAction={attachmentAction}
        onOpenImage={attachments.images.openImage}
        messageProps={{
          palette: messagePalette,
          language,
          thread,
          agents,
          token,
          currentUserId,
          currentUserName,
          currentUserAvatarConfig,
          isDarkPalette,
          reduceMotion,
          renderUserAvatar,
          chatImageAIEnabled,
          onOpenMergedForward,
          isReplySourceDeleted: isPinTargetUnavailable,
          onAttachmentActionConsumed: consumeAttachmentAction,
          onActionMessage: onActionError,
          albumResultPreviewActive: routeFocused,
          onConfirmUIPreferences,
          onSelectAlbumResultPhoto:
            canRequestAlbumChanges && receiptActive && !isChatInteractionBlocked
              ? selectAlbumOperationSource
              : undefined,
          onOpenAgentAccess: openAgentAccess,
          onOpenWorkspace,
          onRestoreWorkspaceContext: restoreWorkspaceContext,
          onEditWorkspaceDiscussion: editWorkspaceDiscussion,
          onEditAgentMessage: editAgentMessage,
          onEditFailedMention: mentionContext ? editFailedMention : undefined,
          onRetrySend: retrySend,
        }}
      >
        <ChatTimelineMenu
          token={token}
          language={language}
          currentUserId={currentUserId}
          onActionError={onActionError}
          onRecallMessage={onRecallMessage}
          messagePalette={messagePalette}
          menu={menu}
          actions={selectionActions}
          groupPin={groupPin}
          moderatedRecall={moderatedRecall}
          messageText={messageText}
          ordinaryAttachmentTarget={ordinaryAttachmentTarget}
          startSelection={startSelection}
          stopTyping={stopTyping}
          setAttachmentAction={setAttachmentAction}
          onReply={message => {
            if (groupMuteBlockReason) {
              onActionError(groupMuteBlockReason);
              return;
            }
            if (workspaceContext) {
              onActionError(
                textFor(
                  language,
                  '请先移除任务关联，再回复其他消息。',
                  'Remove the task context before replying to another message.',
                ),
              );
              return;
            }
            if (
              !isReplyDeleted(message.id, message.historyRevision) &&
              !isReplyRecalled(message.id)
            ) {
              setReplyTarget(message);
              if (searchWindow) returnToLatest();
              setComposerFocusRequest(request => request + 1);
            }
          }}
        />
      </ChatTimeline>
    </View>
  );
}
