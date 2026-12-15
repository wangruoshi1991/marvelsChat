import React, { useRef } from 'react';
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
import { displayText, textFor } from '../../shared/i18n';
import { Sheet } from '../../shared/overlay/OverlayHost';
import type { ThemeColors } from '../../shared/theme';
import type { ChatThread } from '../session';
import type { Language } from '../../models/language';

export type ConversationAction = 'pin' | 'unread' | 'mute' | 'hide' | 'clear';
export type ConversationManagement = (
  thread: ChatThread,
  action: ConversationAction,
) => Promise<void>;

export function conversationActionLabel(
  thread: Pick<ChatThread, 'pinned' | 'muted' | 'unreadCount' | 'manualUnread'>,
  action: ConversationAction,
  language: Language,
) {
  switch (action) {
    case 'pin':
      return thread.pinned
        ? textFor(language, '取消置顶', 'Unpin')
        : textFor(language, '置顶', 'Pin');
    case 'unread':
      return thread.unreadCount || thread.manualUnread
        ? textFor(language, '标为已读', 'Mark read')
        : textFor(language, '标为未读', 'Mark unread');
    case 'mute':
      return thread.muted
        ? textFor(language, '取消免打扰', 'Unmute')
        : textFor(language, '消息免打扰', 'Mute notifications');
    case 'hide':
      return textFor(language, '删除会话', 'Remove conversation');
    case 'clear':
      return textFor(language, '清空聊天记录', 'Clear chat history');
  }
}

export function ConversationActionsSheet({
  thread,
  confirmation,
  busy,
  error,
  language,
  palette,
  reduceMotion,
  onClose,
  onAction,
  onConfirm,
  onDismiss,
}: {
  thread: ChatThread;
  confirmation?: 'hide' | 'clear';
  busy: boolean;
  error: string;
  language: Language;
  palette: ThemeColors;
  reduceMotion: boolean;
  onClose: () => void;
  onAction: (action: ConversationAction) => void;
  onConfirm: () => void;
  onDismiss?: () => void;
}) {
  const titleRef = useRef<Text>(null);
  const title = confirmation
    ? conversationActionLabel(thread, confirmation, language)
    : displayText(language, thread.title);
  return (
    <Sheet
      id="conversation-actions"
      enterDuration={!reduceMotion && Platform.OS === 'android' ? 200 : 0}
      // Match Android's short window fade and the measured UIKit cross dissolve.
      exitDuration={reduceMotion ? 0 : Platform.OS === 'android' ? 200 : 400}
      onRequestClose={onClose}
      onShow={() => {
        if (titleRef.current)
          AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
      }}
      onDismiss={onDismiss}
    >
      <SafeAreaView
        style={sheet.overlay}
        // UIKit's overFullScreen Modal laid this panel out to the window edge.
        edges={Platform.OS === 'ios' ? [] : ['bottom']}
      >
        <Pressable
          accessible={false}
          testID="conversation-actions-backdrop"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          testID="conversation-actions-panel"
          onAccessibilityEscape={onClose}
          style={[sheet.panel, { backgroundColor: palette.surface }]}
        >
          <Text
            ref={titleRef}
            testID="conversation-actions-title"
            accessibilityRole="header"
            style={[sheet.title, { color: palette.text }]}
          >
            {title}
          </Text>
          {confirmation ? (
            <ConversationConfirmation
              action={confirmation}
              busy={busy}
              error={error}
              language={language}
              palette={palette}
              onClose={onClose}
              onConfirm={onConfirm}
            />
          ) : (
            <>
              <ScrollView style={sheet.menu}>
                {(['pin', 'unread', 'mute', 'hide', 'clear'] as const).map(
                  action => (
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      accessibilityState={{ disabled: busy }}
                      key={action}
                      testID={`conversation-menu-${action}`}
                      style={[sheet.menuRow, { borderColor: palette.border }]}
                      onPress={() => onAction(action)}
                    >
                      <Text
                        style={{
                          color:
                            action === 'hide' || action === 'clear'
                              ? palette.rose
                              : palette.text,
                        }}
                      >
                        {conversationActionLabel(thread, action, language)}
                      </Text>
                    </Pressable>
                  ),
                )}
              </ScrollView>
              <ConfirmationActions
                busy={busy}
                error={error}
                language={language}
                palette={palette}
                onClose={onClose}
              />
            </>
          )}
        </View>
      </SafeAreaView>
    </Sheet>
  );
}

type ConfirmationActionsProps = {
  busy: boolean;
  error: string;
  language: Language;
  palette: ThemeColors;
  onClose: () => void;
  onConfirm?: () => void;
  confirmLabel?: string;
};

function ConfirmationActions({
  busy,
  error,
  language,
  palette,
  onClose,
  onConfirm,
  confirmLabel,
}: ConfirmationActionsProps) {
  return (
    <>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: palette.rose }}>
          {error}
        </Text>
      ) : null}
      <View style={sheet.buttons}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          accessibilityState={{ disabled: busy }}
          testID="conversation-confirm-cancel"
          onPress={onClose}
          style={[sheet.button, { borderColor: palette.border }]}
        >
          <Text style={[sheet.buttonLabel, { color: palette.text }]}>
            {textFor(language, '取消', 'Cancel')}
          </Text>
        </Pressable>
        {onConfirm ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            accessibilityState={{ busy, disabled: busy }}
            testID="conversation-confirm-submit"
            disabled={busy}
            onPress={onConfirm}
            style={[sheet.button, { borderColor: palette.rose }]}
          >
            {busy ? (
              <ActivityIndicator color={palette.rose} />
            ) : (
              <Text style={[sheet.buttonLabel, { color: palette.rose }]}>
                {confirmLabel}
              </Text>
            )}
          </Pressable>
        ) : busy ? (
          <ActivityIndicator color={palette.text} />
        ) : null}
      </View>
    </>
  );
}

export function ConversationConfirmation({
  action,
  ...props
}: Omit<ConfirmationActionsProps, 'onConfirm' | 'confirmLabel'> & {
  action: 'hide' | 'clear';
  onConfirm: () => void;
}) {
  const { language, palette } = props;
  const removing = action === 'hide';
  return (
    <>
      <Text style={[sheet.detail, { color: palette.secondaryText }]}>
        {removing
          ? textFor(
              language,
              '从你的会话列表移除，聊天记录仍保留。有新消息时会重新出现。',
              'Remove this conversation from your list and keep its history. A new message brings it back.',
            )
          : textFor(
              language,
              '清空你在此会话中的聊天记录，保留会话。其他成员的记录不受影响。',
              'Clear your chat history and keep the conversation. Other members keep their history.',
            )}
      </Text>
      <ConfirmationActions
        {...props}
        confirmLabel={
          removing
            ? textFor(language, '删除会话', 'Remove')
            : textFor(language, '清空记录', 'Clear history')
        }
      />
    </>
  );
}

const sheet = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  panel: { maxHeight: '88%', borderRadius: 20, padding: 16, gap: 8 },
  menu: { flexGrow: 0 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  detail: { fontSize: 14, lineHeight: 21, marginBottom: 8 },
  menuRow: {
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    paddingVertical: 7,
  },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 8 },
  button: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
  },
  buttonLabel: { fontWeight: '700', textAlign: 'center' },
});
