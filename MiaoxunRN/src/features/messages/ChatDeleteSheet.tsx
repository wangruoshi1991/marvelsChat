import React, { useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ChatBatchDeleteResult } from '../../services/api/messageApi';
import { appErrorText, textFor } from '../../shared/i18n';
import { Sheet } from '../../shared/overlay/OverlayHost';
import type { ThemeColors } from '../../shared/theme';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { ChatMessage } from '../session';
import type { Language } from '../../models/language';
import { forwardMessageLabel } from './chatMessageSelection';

export function ChatDeleteSheet({
  scope,
  messages,
  palette,
  language,
  reduceMotion,
  onClose,
  onDismiss,
  onComplete,
  onDelete,
}: {
  scope: string;
  messages: ChatMessage[];
  palette: ThemeColors;
  language: Language;
  reduceMotion: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  onComplete: (messageIds: string[]) => void;
  onDelete: (messageIds: string[]) => Promise<ChatBatchDeleteResult[]>;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const isCurrent = useCurrentScope(scope);
  const titleRef = useRef<Text>(null);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<ChatMessage[]>();
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState(0);
  const pending = failed ?? messages;
  const close = () => {
    if (!locked.current && isCurrent()) onClose();
  };
  const submit = async () => {
    if (locked.current || !pending.length || !isCurrent()) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const results = await onDelete(pending.map(message => message.id));
      if (!isCurrent()) return;
      const confirmed = new Set(
        results
          .filter(
            result =>
              result.status === 'deleted' ||
              result.status === 'already_deleted',
          )
          .map(result => result.messageId),
      );
      const nextFailed = pending.filter(message => !confirmed.has(message.id));
      const completed = pending
        .filter(message => confirmed.has(message.id))
        .map(message => message.id);
      setRemoved(current => current + completed.length);
      setFailed(nextFailed);
      if (completed.length) onComplete(completed);
      if (!nextFailed.length) onClose();
    } catch (failure) {
      if (!isCurrent()) return;
      setFailed(pending);
      setError(
        appErrorText(
          language,
          failure,
          '暂时无法删除，请重试。',
          'Could not delete the messages. Try again.',
        ),
      );
    } finally {
      locked.current = false;
      if (isCurrent()) setBusy(false);
    }
  };
  const title = failed
    ? t('删除结果', 'Deletion results')
    : messages.length === 1
    ? t('删除消息', 'Delete message')
    : t(`删除 ${messages.length} 条消息`, `Delete ${messages.length} messages`);
  const submitLabel = failed
    ? t('重试未删除项', 'Retry failed deletions')
    : t('删除', 'Delete');
  const localOnly = messages.every(message => message.id.startsWith('local-'));
  return (
    <Sheet
      id="chat-delete"
      enterDuration={!reduceMotion && Platform.OS === 'android' ? 200 : 0}
      exitDuration={reduceMotion ? 0 : Platform.OS === 'android' ? 200 : 400}
      onRequestClose={close}
      onDismiss={onDismiss}
      onShow={() => {
        if (titleRef.current)
          AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
      }}
    >
      <SafeAreaView style={s.overlay} edges={['bottom']}>
        <Pressable
          accessible={false}
          testID="chat-delete-backdrop"
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={close}
          testID="chat-delete-sheet"
          style={[s.panel, { backgroundColor: palette.surface }]}
        >
          <Text
            ref={titleRef}
            accessibilityRole="header"
            style={[s.title, { color: palette.text }]}
          >
            {title}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[s.detail, { color: palette.secondaryText }]}
          >
            {failed
              ? t(
                  `已删除 ${removed} 条，${failed.length} 条未确认删除。`,
                  `${removed} deleted, ${failed.length} not confirmed.`,
                )
              : localOnly
              ? t(
                  '移除此设备上未发送的消息。',
                  'Remove the unsent message from this device.',
                )
              : t(
                  '仅删除你自己的聊天记录。',
                  'Only your chat history is affected.',
                )}
          </Text>
          {error ? (
            <Text accessibilityRole="alert" style={{ color: palette.rose }}>
              {error}
            </Text>
          ) : null}
          {!failed && messages.length === 1 ? (
            <Text
              numberOfLines={3}
              style={[
                s.preview,
                { color: palette.text, backgroundColor: palette.soft },
              ]}
              testID="chat-delete-preview"
            >
              {forwardMessageLabel(messages[0], language)}
            </Text>
          ) : failed?.length ? (
            <ScrollView style={s.failed} contentContainerStyle={s.failedList}>
              {failed.map(message => (
                <Text
                  key={message.id}
                  numberOfLines={2}
                  style={{ color: palette.text }}
                >
                  {forwardMessageLabel(message, language)}
                </Text>
              ))}
            </ScrollView>
          ) : null}
          <View style={s.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              testID="chat-delete-cancel"
              disabled={busy}
              onPress={close}
              style={[s.action, { borderColor: palette.border }]}
            >
              <Text style={[s.buttonText, { color: palette.text }]}>
                {failed ? t('返回聊天', 'Back to chat') : t('取消', 'Cancel')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={submitLabel}
              accessibilityState={{ disabled: busy, busy }}
              testID="chat-delete-confirm"
              disabled={busy}
              onPress={submit}
              style={[s.action, { borderColor: palette.rose }]}
            >
              {busy ? (
                <ActivityIndicator color={palette.rose} />
              ) : (
                <Text style={[s.buttonText, { color: palette.rose }]}>
                  {submitLabel}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </Sheet>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  panel: { borderRadius: 20, padding: 16, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  detail: { fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  buttonText: { fontWeight: '700', textAlign: 'center' },
  failed: { maxHeight: 140 },
  failedList: { gap: 8 },
  preview: { borderRadius: 8, padding: 10 },
});
