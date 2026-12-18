import { ChatMergedForward } from '../ChatMergedForward';
import { ContextReference } from '../../ai';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { displayText, textFor } from '../../../shared/i18n';
import { styles } from '../../../shared/styles';
import { AIAssistGestureSurface } from '../../assist';
import { chatLayoutStyles } from '../chatLayoutStyles';
import { ChatMessageText } from '../ChatMessageText';
import { buildApiUrl } from '../../../services/api/http';
import { ContributionDiscussionReply } from '../ContributionDiscussionReply';
import type { ChatMessageItemProps } from './chatMessageItemTypes';
import type { MessagePresentation } from './useChatMessagePresentation';
import { ChatMessageMedia, messageMedia } from './ChatMessageMedia';
import { messageTools } from './chatMessageActions';
import { ChatMessageExtras } from './ChatMessageExtras';
import { ChatMessageStatus } from './ChatMessageSystem';

export function ChatMessageBubble({
  message,
  presentation,
  cardBackground,
  cardBorder,
  replyAccent,
  xunTheme,
}: {
  message: ChatMessageItemProps;
  presentation: MessagePresentation;
  cardBackground: string;
  cardBorder: string;
  replyAccent: string;
  xunTheme: boolean;
}) {
  const {
    item,
    palette,
    language,
    focused = false,
    token,
    onOpenContextReference,
    currentUserId,
    thread,
    onOpenMergedForward,
  } = message;
  const {
    isMine,
    groupMentions,
    presentedMessageContent,
    replyTo,
    quoteUnavailable,
    quoteRecalled,
    presentedReplyContent,
    ordinaryConversation,
    assistSurface,
    protectedDiscussion,
    assistObject,
    openReplyMessage,
    openReplyLabel,
    agentVersionChanged,
    retrySend,
  } = presentation;
  const media = messageMedia(message, presentation);
  const {
    pendingAttachmentOnly,
    photoMessage,
    standaloneVoice,
    standaloneAttachment,
    compactBubble,
    renderFlatSurface,
    mergedForward,
    sticker,
    hasAttachmentOnlyBody,
  } = media;
  const {
    messageToolsLabel,
    captionTools,
    messageActions,
    openAttachmentTools,
  } = messageTools(message, presentation, media);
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
  return (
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

        <ChatMessageMedia
          message={message}
          media={media}
          protectedDiscussion={protectedDiscussion}
          ordinaryConversation={ordinaryConversation}
          cardBackground={cardBackground}
          openAttachmentTools={openAttachmentTools}
        />
      </AIAssistGestureSurface>
      <ChatMessageExtras message={message} presentation={presentation} />
      <ChatMessageStatus message={message} presentation={presentation} />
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
