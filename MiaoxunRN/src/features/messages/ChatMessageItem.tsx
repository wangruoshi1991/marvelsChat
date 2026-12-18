import { isXunScheme } from '../../shared/theme/schemes';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { displayText, textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { productColors } from '../../shared/theme';
import { AgentIconAvatar } from './AgentIconAvatar';
import { chatLayoutStyles } from './chatLayoutStyles';
import {
  messageTimeText,
  shouldShowMessageTimeSeparator,
} from './messageUtils';
import type { ChatMessageItemProps } from './chat/chatMessageItemTypes';
import { useChatMessagePresentation } from './chat/useChatMessagePresentation';
import { ChatMessageBubble } from './chat/ChatMessageBubble';
import { renderRecalledMessage } from './chat/ChatMessageSystem';

export function ChatMessageItem(props: ChatMessageItemProps) {
  const {
    item,
    palette,
    language,
    isDarkPalette,
    previousMessage,
    thread,
    agents,
    renderUserAvatar,
    currentUserName,
    currentUserAvatarConfig,
  } = props;
  const presentation = useChatMessagePresentation(props);
  const { isMine, mentionedMe } = presentation;
  if (item.recalledAt) {
    return renderRecalledMessage(props, isMine);
  }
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

  const bubble = (
    <ChatMessageBubble
      message={props}
      presentation={presentation}
      xunTheme={xunTheme}
      cardBackground={cardBackground}
      cardBorder={cardBorder}
      replyAccent={replyAccent}
    />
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
          style={[rowStyles.mentionedMe, { color: palette.text }]}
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

const rowStyles = StyleSheet.create({
  mentionedMe: { fontWeight: '600', marginBottom: 4 },
});
