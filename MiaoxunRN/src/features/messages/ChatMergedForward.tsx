import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import { ChevronRight, MessagesSquare } from 'lucide-react-native';
import type { MergedForwardItemDTO } from '../../models/api';
import { MiaoxunApiError } from '../../services/api/http';
import {
  maxMergedForwardMessages,
  messageApi,
} from '../../services/api/messageApi';
import { displayText, textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { useReduceMotion } from '../../shared/useReduceMotion';
import type { ChatMessage } from '../session';
import type { Language } from '../../models/language';
import { ChatMessageAttachments } from './ChatMessageAttachments';
import { ChatMessageText } from './ChatMessageText';
import { ChatPageSurface } from './ChatPageSurface';
import { chatVoiceMessageContent } from '../../services/chatVoiceAudio';
import { messageTimeText } from './messageUtils';

export type MergedForwardEntry = {
  threadId: string;
  messageId: string;
  count: number;
};

type Props = {
  message: ChatMessage;
  token: string;
  palette: ThemeColors;
  language: Language;
  onOpen: (entry: MergedForwardEntry) => void;
  onOpenMessageActions?: (event?: GestureResponderEvent) => void;
};

export function mergedForwardItemCount(message: ChatMessage) {
  const count = (
    message.metadata?.mergedForward as { itemCount?: number } | null
  )?.itemCount;
  return typeof count === 'number' &&
    Number.isInteger(count) &&
    count >= 2 &&
    count <= maxMergedForwardMessages &&
    !message.deletedAt &&
    !message.recalledAt
    ? count
    : undefined;
}

export function ChatMergedForward({
  message,
  token,
  palette,
  language,
  onOpen,
  onOpenMessageActions,
}: Props) {
  const count = mergedForwardItemCount(message);
  if (!count || !token) return null;
  const title = textFor(language, '聊天记录', 'Chat record');
  const actionLabel = textFor(language, '妙讯工具', 'Miaoxun tools');
  const subtitle = textFor(language, `${count} 条消息`, `${count} messages`);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} · ${subtitle}`}
      accessibilityActions={
        onOpenMessageActions
          ? [{ name: 'message-actions', label: actionLabel }]
          : undefined
      }
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'message-actions')
          onOpenMessageActions?.();
      }}
      onPress={() =>
        onOpen({ threadId: message.threadId, messageId: message.id, count })
      }
      onLongPress={onOpenMessageActions}
      delayLongPress={420}
      style={s.card}
      testID={`chat-merged-forward-${message.id}`}
    >
      <MessagesSquare color={palette.text} size={22} />
      <View style={s.cardCopy}>
        <Text style={[s.title, { color: palette.text }]}>{title}</Text>
        <Text style={{ color: palette.secondaryText }}>{subtitle}</Text>
      </View>
      <ChevronRight color={palette.secondaryText} size={18} />
    </Pressable>
  );
}

type DetailState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'ready'; items: MergedForwardItemDTO[] };

function recordTime(value: string | null, language: Language) {
  if (!value) return '';
  const date = new Date(value);
  const time = messageTimeText(value);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return language === 'zh'
    ? `${year}年${month}月${day}日 ${time}`
    : `${month}/${day}/${year} ${time}`;
}

export function ChatMergedForwardDetail({
  scope,
  threadId,
  messageId,
  token,
  count,
  palette,
  language,
  onClose,
  backGestureEnabled,
  reduceMotion: reduceMotionOverride,
}: MergedForwardEntry & {
  scope: string;
  token: string;
  palette: ThemeColors;
  language: Language;
  onClose: () => void;
  backGestureEnabled?: boolean;
  reduceMotion?: boolean;
}) {
  const isCurrent = useCurrentScope(scope);
  const systemReduceMotion = useReduceMotion();
  const reduceMotion = reduceMotionOverride ?? systemReduceMotion;
  const [state, setState] = useState<DetailState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const t = (zh: string, en: string) => textFor(language, zh, en);

  useEffect(() => {
    let cancelled = false;
    messageApi
      .mergedForwardDetails(threadId, messageId, token)
      .then(result => {
        if (cancelled || !isCurrent()) return;
        setState(
          result.items.length === count
            ? { status: 'ready', items: result.items }
            : { status: 'error' },
        );
      })
      .catch(error => {
        if (cancelled || !isCurrent()) return;
        setState({
          status:
            error instanceof MiaoxunApiError &&
            (error.status === 403 || error.status === 404)
              ? 'unavailable'
              : 'error',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, count, isCurrent, messageId, threadId, token]);

  return (
    <ChatPageSurface
      backgroundColor={palette.background}
      onBack={onClose}
      backGestureEnabled={backGestureEnabled}
      reduceMotion={reduceMotion}
      testID="chat-merged-forward-detail"
    >
      <ChatHeader
        title={t('聊天记录', 'Chat record')}
        language={language}
        palette={palette}
        onBack={onClose}
        backTestID="chat-merged-forward-close"
      />
      {notice ? (
        <Text
          accessibilityRole="alert"
          style={[s.notice, { color: palette.text }]}
        >
          {notice}
        </Text>
      ) : null}
      {state.status === 'ready' ? (
        <ScrollView contentContainerStyle={s.records}>
          {state.items.map((item, index) => {
            const time = recordTime(item.createdAt, language);
            const isVoice =
              item.content === chatVoiceMessageContent &&
              item.attachments.some(attachment => attachment.kind === 'audio');
            return (
              <View
                key={index}
                style={[s.record, { borderColor: palette.border }]}
                testID={`chat-merged-forward-item-${index}`}
              >
                <View style={s.recordHeader}>
                  <Text style={[s.author, { color: palette.text }]}>
                    {displayText(language, item.senderName)}
                  </Text>
                  {time ? (
                    <Text style={{ color: palette.secondaryText }}>{time}</Text>
                  ) : null}
                </View>
                {item.content && !isVoice ? (
                  <ChatMessageText
                    formatted={false}
                    style={{ color: palette.text }}
                    palette={palette}
                  >
                    {item.content}
                  </ChatMessageText>
                ) : null}
                {item.attachments.length ? (
                  <ChatMessageAttachments
                    attachments={item.attachments}
                    token={token}
                    palette={palette}
                    language={language}
                    reduceMotion={reduceMotion}
                    onActionMessage={setNotice}
                  />
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <View style={s.status}>
          {state.status === 'loading' ? (
            <>
              <ActivityIndicator color={palette.text} />
              <Text
                style={{ color: palette.secondaryText }}
                accessibilityLiveRegion="polite"
              >
                {t('正在读取聊天记录…', 'Loading chat record…')}
              </Text>
            </>
          ) : (
            <Text
              accessibilityRole="alert"
              style={{ color: palette.text }}
              testID="chat-merged-forward-error"
            >
              {state.status === 'unavailable'
                ? t(
                    '这条聊天记录已不可用。',
                    'This chat record is unavailable.',
                  )
                : t(
                    '暂无读取结果，请重试。',
                    'Could not load the chat record.',
                  )}
            </Text>
          )}
          {state.status === 'error' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setState({ status: 'loading' });
                setAttempt(value => value + 1);
              }}
              style={[s.retry, { borderColor: palette.border }]}
              testID="chat-merged-forward-retry"
            >
              <Text style={{ color: palette.text }}>{t('重试', 'Retry')}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </ChatPageSurface>
  );
}

const s = StyleSheet.create({
  card: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 48 },
  cardCopy: { flexShrink: 1, minWidth: 80, gap: 4 },
  title: { fontSize: 16, fontWeight: '700' },
  records: { paddingHorizontal: 16 },
  record: {
    gap: 8,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  recordHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  author: { fontWeight: '700', fontSize: 14 },
  status: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  retry: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 10,
  },
  notice: { paddingVertical: 8, paddingHorizontal: 16 },
});
