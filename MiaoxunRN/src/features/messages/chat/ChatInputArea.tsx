import React from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { textFor } from '../../../shared/i18n';
import { ChatComposer } from '../ChatComposer';
import { renderChatReferenceActions } from './ChatReferenceActions';
import type { ChatScreenProps } from './chatScreenTypes';
import { TimelineSelectionBar } from './ChatTimelineSelection';
import type { ChatSession } from './useChatSession';
import type { ChatDismiss } from './useChatDismiss';
import type { ChatViewport } from './useChatViewport';
import type { ChatControls } from './useChatControls';
import type { ChatSendActions } from './useChatSend';

export function ChatInputArea({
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
    chatVideoEnabled = false,
    chatLocationEnabled = false,
    voiceCallOpen = false,
    openUnreadMention = false,
    language,
    thread,
    onPrepareComposerTool,
  } = screen;
  const {
    stickers,
    send,
    reportCallMicrophone,
    startVoiceMessage,
    startLongSpeech,
    openConversationAssistant,
    handleComposerTool,
  } = sending;
  const { composerHandle, canOpenCallOptions } = controls;
  const { sources, setCallOptionsScope, receipts, messagePalette, menu } =
    viewport;
  const { openAgentAccess, composerFocusRequest } = dismiss;
  const {
    chatVoice,
    assist,
    professional,
    isComic,
    canRequestAlbumChanges,
    chatScope,
    history,
    composerDraft,
    setComposerDraft,
    setDraft,
    ordinaryAttachmentTarget,
    hasLeftGroup,
    groupMuteBlockReason,
    groupDepartureLabel,
    mentionContext,
    ordinaryAttachmentsEnabled,
    editTyping,
    stopTyping,
    selectionActions,
    attachments,
    draftContext,
    isSending,
    isRecognizingSpeech,
    speechCapture,
    finishLongSpeech,
    cancelChatSpeech,
  } = session;
  const { searchWindow } = history;
  const { text: draft, mentions: draftMentions } = composerDraft;
  const { selection } = selectionActions;
  const { mediaPickerScope } = attachments.picker;
  const { attachmentMessage, directPhotoSending } = attachments.review;
  const { replyTarget, setReplyTarget } = attachments.reply;
  const { openContextReference } = attachments.preview;
  const { contextRefs, assistSource, draftEdited, contextAccessWarning } =
    draftContext;
  const { openComicPanel, openAlbumOperationPicker } = sources;
  const { groupReceipts } = receipts;
  const { closeMessageMenu } = menu;

  return (
    <>
      {isSending &&
      directPhotoSending.current === chatScope &&
      !attachmentMessage ? (
        <Text
          accessibilityRole="text"
          accessibilityLiveRegion="polite"
          testID="chat-photo-send-progress"
          style={[
            taskStyles.composerStatusText,
            { color: messagePalette.secondaryText },
          ]}
        >
          {textFor(language, '正在发送照片…', 'Sending photos…')}
        </Text>
      ) : null}
      {thread.kind === 'agent' && mediaPickerScope === chatScope ? (
        <Text
          accessibilityLiveRegion="polite"
          testID="chat-agent-source-progress"
          style={[
            taskStyles.composerStatusText,
            { color: messagePalette.secondaryText },
          ]}
        >
          {textFor(language, '正在准备素材…', 'Preparing attachment…')}
        </Text>
      ) : null}
      {groupReceipts.syncError ? (
        <Text
          accessibilityLiveRegion="polite"
          testID="chat-group-receipt-sync-error"
          style={[
            taskStyles.composerStatusText,
            { color: messagePalette.secondaryText },
          ]}
        >
          {textFor(
            language,
            '回执暂未同步，正在重试。',
            'Receipts are unavailable. Retrying.',
          )}
        </Text>
      ) : null}
      {selection ? (
        <TimelineSelectionBar
          actions={selectionActions}
          language={language}
          messagePalette={messagePalette}
        />
      ) : searchWindow || openUnreadMention ? null : hasLeftGroup ? (
        <View
          testID="group-readonly-notice"
          style={taskStyles.groupReadonlyNotice}
        >
          <Text style={{ color: messagePalette.secondaryText }}>
            {textFor(
              language,
              `${groupDepartureLabel}。已有聊天记录仍保留，无法发送新消息或查看当前群资料。`,
              `${groupDepartureLabel}. Existing chat history is retained. You cannot send messages or view current group details.`,
            )}
          </Text>
        </View>
      ) : groupMuteBlockReason ? (
        <View
          testID="group-muted-notice"
          style={taskStyles.groupReadonlyNotice}
        >
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: messagePalette.secondaryText }}
          >
            {groupMuteBlockReason}
          </Text>
        </View>
      ) : (
        <ChatComposer
          ref={composerHandle}
          token={token}
          palette={messagePalette}
          language={language}
          threadTitle={thread.title}
          draft={draft}
          inputFocusRequest={composerFocusRequest}
          ordinaryChat={ordinaryAttachmentTarget}
          isSending={isSending || mediaPickerScope === chatScope}
          isRecognizingSpeech={isRecognizingSpeech}
          speechCapture={speechCapture}
          voiceControls={
            ordinaryAttachmentsEnabled
              ? { ...chatVoice, start: startVoiceMessage }
              : undefined
          }
          replyTarget={replyTarget}
          assistSource={assistSource}
          contextRefs={contextRefs}
          contextHint={
            canRequestAlbumChanges &&
            contextRefs.some(ref => ref.kind === 'station-photo') &&
            contextRefs.some(ref => ref.kind === 'station-album')
              ? textFor(
                  language,
                  '仅添加标签时，请移除相册引用。',
                  'Remove the album reference if you only want to add tags.',
                )
              : undefined
          }
          onTypingEdit={editTyping}
          onTypingStop={stopTyping}
          {...stickers}
          quickCommands={
            thread.agentId === 'miaoxun-butler'
              ? ['生成今日待办', '今晚只提醒紧急事项', '同步相关 Agent']
              : undefined
          }
          workspaceActions={renderChatReferenceActions({
            screen,
            professional,
            draft,
            messagePalette,
            isComic,
            draftContext,
            setReplyTarget,
          })}
          contextAccessWarning={contextAccessWarning}
          onOpenAgentAccess={openAgentAccess}
          onOpenContextReference={openContextReference}
          onRemoveContextReference={draftContext.removeContextReference}
          mentionContext={mentionContext}
          groupMentions={draftMentions}
          onChangeDraft={(value, mentions) => {
            draftEdited.current = true;
            if (mentions) setComposerDraft({ text: value, mentions });
            else setDraft(value);
          }}
          onQuickCommand={command => {
            draftEdited.current = true;
            const normalized = command.trim();
            if (!normalized) return;
            setDraft(current => {
              const alreadyIncluded = current
                .split(/\r?\n/)
                .some(line => line.trim() === normalized);
              if (alreadyIncluded) return current;
              return current.trim() ? `${current}\n${normalized}` : normalized;
            });
          }}
          onSelectStationSources={
            isComic && token
              ? () =>
                  openComicPanel({
                    scope: chatScope,
                    kind: 'sources',
                    restoreFocus: () =>
                      composerHandle.current?.focusToolsTrigger(),
                  })
              : undefined
          }
          onSelectStationAlbum={
            canRequestAlbumChanges
              ? () => openAlbumOperationPicker('station-album')
              : undefined
          }
          onSelectStationPhoto={
            canRequestAlbumChanges
              ? () => openAlbumOperationPicker('station-photo')
              : undefined
          }
          onComposerTool={handleComposerTool}
          onOpenCallOptions={
            canOpenCallOptions
              ? () => {
                  Keyboard.dismiss();
                  setCallOptionsScope(chatScope);
                }
              : undefined
          }
          agentLocationEnabled={
            thread.kind === 'agent' && Boolean(onPrepareComposerTool)
          }
          chatLocationEnabled={
            chatLocationEnabled && ordinaryAttachmentsEnabled
          }
          chatVideoEnabled={chatVideoEnabled && ordinaryAttachmentsEnabled}
          onClearReplyTarget={() => setReplyTarget(null)}
          onFocusInput={() => {
            assist.dismiss();
            closeMessageMenu();
          }}
          onOpenAssistant={openConversationAssistant}
          onVoiceInputUnavailable={
            voiceCallOpen ? reportCallMicrophone : undefined
          }
          onStartLongSpeech={startLongSpeech}
          onFinishLongSpeech={finishLongSpeech}
          onCancelLongSpeech={cancelChatSpeech}
          onSend={send}
        />
      )}
    </>
  );
}

const taskStyles = StyleSheet.create({
  composerStatusText: { paddingHorizontal: 16, paddingVertical: 6 },

  groupReadonlyNotice: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
