import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isWorkspaceDiscussionContext } from '../../../models/workspaceContext';
import { textFor } from '../../../shared/i18n';
import { styles } from '../../../shared/styles';
import type { ChatMessageItemProps } from './chatMessageItemTypes';
import type { MessagePresentation } from './useChatMessagePresentation';

export function renderRecalledMessage(
  { item, language, palette }: ChatMessageItemProps,
  isMine: boolean,
) {
  return (
    <View style={styles.messageBlock}>
      <View style={styles.recalledMessageWrap}>
        <Text
          style={[styles.recalledMessageText, { color: palette.secondaryText }]}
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

export function ChatMessageStatus({
  message,
  presentation,
}: {
  message: ChatMessageItemProps;
  presentation: MessagePresentation;
}) {
  const {
    item,
    thread,
    palette,
    language,
    deliveryStatus,
    groupReceipt,
    onEditWorkspaceDiscussion,
    onEditAgentMessage,
    onOpenAgentAccess,
  } = message;
  const {
    isMine,
    ordinaryConversation,
    agentVersionChanged,
    contextLimitReached,
    reviewFailedAccess,
    editFailedMention,
    retrySend,
  } = presentation;
  return (
    <>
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
    </>
  );
}

const statusStyles = StyleSheet.create({
  row: { alignItems: 'flex-start', maxWidth: '92%', gap: 2 },
  mine: { alignItems: 'flex-end', alignSelf: 'flex-end' },
  textMine: { textAlign: 'right' },
  retry: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.65 },
});

const failureStyles = StyleSheet.create({
  editMention: { minHeight: 44, justifyContent: 'center' },
  content: { flexShrink: 1, gap: 4 },
  action: { minHeight: 44, justifyContent: 'center' },
});
