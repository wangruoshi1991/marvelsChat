import { isXunScheme } from '../../shared/theme/schemes';
import { ContextReference } from '../ai';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { displayText, textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { isLightPalette, productColors } from '../../shared/theme';
import { chatLayoutStyles } from './chatLayoutStyles';
import { ChatComposerPanels } from './ChatComposerPanels';
import { GroupMentionSuggestions } from './GroupMentionSuggestions';
import { maxGroupMentions } from './groupMentions';
import type { ChatComposerProps } from './chat/chatComposerTypes';
import { composerStyles as accessStyles } from './chat/chatComposerStyles';
import { ChatQuickCommandRow } from './chat/ChatQuickCommandRow';
import { useChatComposerInput } from './chat/useChatComposerInput';
import { ChatComposerToolbar } from './chat/ChatComposerToolbar';

export type { ComposerTool } from './ChatComposerPanels';

export type { ChatComposerHandle } from './chat/chatComposerTypes';

export function ChatComposer(props: ChatComposerProps) {
  const {
    palette,
    language,
    draft,
    isSending,
    chatVideoEnabled,
    agentLocationEnabled,
    chatLocationEnabled,
    replyTarget,
    contextRefs = [],
    contextHint,
    onReviewAttachments,
    workspaceActions,
    quickCommands,
    contextAccessWarning,
    onOpenAgentAccess,
    onRemoveContextReference,
    onOpenContextReference,
    mentionContext,
    onClearReplyTarget,
    onOpenAssistant,
    onComposerTool,
    onOpenCallOptions,
    onSelectStationSources,
    onSelectStationAlbum,
    onSelectStationPhoto,
    onSend,
    onQuickCommand,
    customStickers = [],
    token = '',
    customStickerState = 'idle',
    onRetryCustomStickers,
    onUploadCustomSticker,
    onDeleteCustomSticker,
    customStickerDeletingIds = [],
  } = props;
  const input = useChatComposerInput(props);
  const {
    attachments,
    groupMentions,
    canSend,
    submitDraft,
    query,
    voiceInputMode,
    composerPanel,
    selectMention,
    setMentionQuery,
    hasDraft,
    setComposerPanel,
    insertEmoji,
  } = input;
  const xunTheme = isXunScheme(palette.scheme);
  const isLight = isLightPalette(palette);
  const accent = xunTheme || !isLight ? palette.mint : productColors.accent;
  const inputBorder = xunTheme
    ? palette.border
    : isLight
    ? productColors.chipBorder
    : palette.border;
  const toolCommands: React.ComponentProps<typeof ChatComposerPanels>['tools'] =
    [
      ...(onOpenAssistant ? ['妙猜猜' as const] : []),
      ...(onComposerTool ? (['相册', '拍摄', '文件'] as const) : []),
      ...(onComposerTool && chatVideoEnabled ? ['视频' as const] : []),
      ...(onOpenCallOptions ? ['视频通话' as const] : []),
      ...(onComposerTool && (agentLocationEnabled || chatLocationEnabled)
        ? ['位置' as const]
        : []),
      ...(onSelectStationSources ? ['小站素材' as const] : []),
      ...(onSelectStationAlbum ? ['选择小站相册' as const] : []),
      ...(onSelectStationPhoto ? ['选择小站照片' as const] : []),
    ];
  const sendButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={textFor(language, '发送消息', 'Send message')}
      accessibilityState={{ disabled: !canSend, busy: isSending }}
      disabled={!canSend}
      onPress={() => submitDraft(draft)}
      style={[
        chatLayoutStyles.send,
        { backgroundColor: accent },
        !canSend && styles.disabledButton,
      ]}
    >
      <Text
        style={[chatLayoutStyles.sendText, xunTheme && { color: palette.text }]}
      >
        {textFor(
          language,
          isSending ? '发送中' : '发送',
          isSending ? 'Sending' : 'Send',
        )}
      </Text>
    </Pressable>
  );

  return (
    <View
      style={[
        chatLayoutStyles.composer,
        xunTheme && accessStyles.xunComposer,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
        },
      ]}
    >
      {workspaceActions}
      {contextAccessWarning ? (
        <Pressable
          testID="chat-context-access"
          accessibilityRole="button"
          accessibilityLabel={contextAccessWarning}
          onPress={onOpenAgentAccess}
          style={accessStyles.warning}
        >
          <Text style={{ color: palette.text }}>{contextAccessWarning}</Text>
          <Text style={{ color: palette.secondaryText }}>
            {textFor(
              language,
              '查看并确认授权，或移除引用',
              'Review access, or remove the reference',
            )}
          </Text>
        </Pressable>
      ) : null}
      <ContextReference
        references={contextRefs}
        onRemove={onRemoveContextReference}
        palette={palette}
        language={language}
        token={token}
        onPressReference={onOpenContextReference}
      />
      {onReviewAttachments && attachments.length ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onReviewAttachments()}
          style={accessStyles.reviewAttachments}
        >
          <Text style={{ color: palette.mint }}>
            {textFor(
              language,
              `查看待发附件（${attachments.length}）`,
              `Review pending attachments (${attachments.length})`,
            )}
          </Text>
        </Pressable>
      ) : null}
      {replyTarget ? (
        <View
          style={[
            styles.replyComposer,
            {
              backgroundColor: palette.soft,
              borderLeftColor: palette.mint,
            },
          ]}
        >
          <View style={styles.replyComposerText}>
            <Text
              style={[
                styles.replyPreviewName,
                { color: palette.secondaryText },
              ]}
            >
              {textFor(language, '回复', 'Reply')}{' '}
              {displayText(language, replyTarget.senderName)}
            </Text>
            <Text
              style={[
                styles.replyPreviewContent,
                { color: palette.secondaryText },
              ]}
              numberOfLines={1}
            >
              {displayText(language, replyTarget.content)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={textFor(language, '取消回复', 'Cancel reply')}
            onPress={onClearReplyTarget}
            style={chatLayoutStyles.composerButton}
          >
            <Text
              style={[
                styles.messageActionText,
                { color: palette.secondaryText },
              ]}
            >
              ×
            </Text>
          </Pressable>
        </View>
      ) : null}
      {contextHint ? (
        <Text
          style={[accessStyles.contextHint, { color: palette.secondaryText }]}
        >
          {contextHint}
        </Text>
      ) : null}
      {quickCommands?.length ? (
        <ChatQuickCommandRow
          quickCommands={quickCommands}
          language={language}
          palette={palette}
          inputBorder={inputBorder}
          xunScrollStyle={xunTheme && themeStyles.xunQuickCommandScroll}
          onQuickCommand={onQuickCommand}
        />
      ) : null}
      {query &&
      mentionContext &&
      !voiceInputMode &&
      !composerPanel &&
      !isSending ? (
        <GroupMentionSuggestions
          key={mentionContext.groupId}
          token={token}
          groupId={mentionContext.groupId}
          revision={mentionContext.revision}
          self={mentionContext.currentUserId}
          allowAll={mentionContext.allEnabled}
          allAlreadySelected={groupMentions.some(
            mention => mention.userId === 'all',
          )}
          query={draft.slice(query.start + 1, query.end)}
          language={language}
          palette={palette}
          onSelect={selectMention}
          onClose={() => setMentionQuery(undefined)}
          limitReached={groupMentions.length >= maxGroupMentions}
        />
      ) : null}

      <ChatComposerToolbar
        composer={props}
        input={input}
        sendButton={sendButton}
        inputBorder={inputBorder}
        xunTheme={xunTheme}
      />
      {composerPanel ? (
        <ChatComposerPanels
          panel={composerPanel}
          palette={palette}
          language={language}
          isSending={isSending}
          token={token}
          tools={toolCommands}
          customStickers={customStickers}
          customStickerState={customStickerState}
          customStickerDeletingIds={customStickerDeletingIds}
          footer={
            hasDraft || attachments.length > 0 || isSending ? sendButton : null
          }
          onClose={() => setComposerPanel(null)}
          onSelectEmoji={insertEmoji}
          onSelectTool={command => {
            if (isSending) return;
            setComposerPanel(null);
            if (command === '妙猜猜') onOpenAssistant?.();
            else if (command === '视频通话') onOpenCallOptions?.();
            else if (command === '小站素材') onSelectStationSources?.();
            else if (command === '选择小站相册') onSelectStationAlbum?.();
            else if (command === '选择小站照片') onSelectStationPhoto?.();
            else onComposerTool?.(command);
          }}
          onSendSticker={id => onSend(id)}
          onRetryCustomStickers={onRetryCustomStickers}
          onUploadCustomSticker={onUploadCustomSticker}
          onDeleteCustomSticker={onDeleteCustomSticker}
        />
      ) : null}
    </View>
  );
}

const themeStyles = StyleSheet.create({
  xunQuickCommandScroll: {
    borderBottomWidth: 1,
    borderBottomColor: '#CAD5E0',
    paddingHorizontal: 15,
    paddingVertical: 6,
  },
});
