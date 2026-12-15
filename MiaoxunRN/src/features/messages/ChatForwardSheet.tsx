import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ArrowLeft, Check, Search, X } from 'lucide-react-native';

import { createIdempotencyKey } from '../../shared/createIdempotencyKey';
import { appErrorText, displayText, textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { ChatPageSurface } from './ChatPageSurface';
import { groupMuteNotice, useActiveGroupMute } from './groupMemberMute';
import { groupMuteStateFromError } from '../../services/api/groupChatApi';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import { UserAvatar } from '../avatar';
import type { ChatMessage, ChatThread } from '../session';
import type { Language } from '../../models/language';
import {
  canSelectForwardMessage,
  forwardMessageLabel,
  maxForwardSelection,
} from './chatMessageSelection';

type Mode = 'individual' | 'merged';

type Result = {
  messages: ChatMessage[];
  keyScope: string;
  requestKey: string;
  status: 'pending' | 'sending' | 'sent' | 'failed';
  error?: string;
};

export type ChatForwardSheetProps = {
  scope: string;
  messages: ChatMessage[];
  sourcesAvailable?: boolean;
  threads: ChatThread[];
  requestKeys: Map<string, string>;
  palette: ThemeColors;
  language: Language;
  onClose: (didForward: boolean, remainingMessageIds?: string[]) => void;
  onSuccess?: () => void;
  onGroupMuteRejection?: (threadId: string, issue: unknown) => void;
  onForward: (
    message: ChatMessage,
    destination: ChatThread,
    clientMessageId: string,
  ) => Promise<void>;
  onForwardMerged?: (
    messages: ChatMessage[],
    destination: ChatThread,
    clientMessageId: string,
  ) => Promise<void>;
};

const normalized = (value: string) =>
  value.normalize('NFKC').trim().toLocaleLowerCase();
const destinationKey = (thread: ChatThread) => thread.id;
const destinationContentPosition = { disabled: true };
const destinationGap = 8;

function DestinationSeparator() {
  return <View style={s.destinationSeparator} />;
}

const DestinationRow = React.memo(function ForwardDestinationRow({
  thread,
  checked,
  palette,
  language,
  onChoose,
}: {
  thread: ChatThread;
  checked: boolean;
  palette: ThemeColors;
  language: Language;
  onChoose: (id: string) => void;
}) {
  const name = displayText(language, thread.title);
  const kind =
    thread.kind === 'group'
      ? textFor(language, '群聊', 'Group chat')
      : textFor(language, '单聊', 'Direct chat');
  return (
    <Pressable
      // Cancel a pending press if this cell is recycled to another destination.
      key={thread.id}
      accessibilityRole="radio"
      accessibilityLabel={`${name}, ${kind}`}
      accessibilityState={{ checked }}
      onPress={() => onChoose(thread.id)}
      style={[
        s.choice,
        {
          backgroundColor: palette.surface,
          borderColor: checked ? palette.mint : palette.border,
        },
      ]}
      testID={`chat-forward-choice-${thread.id}`}
    >
      <UserAvatar text={thread.avatarText} palette={palette} size={40} />
      <View style={s.choiceCopy}>
        <Text
          numberOfLines={2}
          style={[s.choiceTitle, { color: palette.text }]}
        >
          {name}
        </Text>
        <Text style={{ color: palette.secondaryText }}>{kind}</Text>
      </View>
      {checked ? <Check size={20} color={palette.text} /> : null}
    </Pressable>
  );
});

export function ChatForwardSheet({
  scope,
  messages,
  sourcesAvailable = true,
  threads,
  requestKeys,
  palette,
  language,
  onClose,
  onSuccess,
  onGroupMuteRejection,
  onForward,
  onForwardMerged,
  reduceMotion,
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
}: ChatForwardSheetProps & {
  reduceMotion: boolean;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
}) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const isCurrent = useCurrentScope(scope);
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const [mode, setMode] = useState<Mode>('individual');
  const [query, setQuery] = useState('');
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const submission = useRef<{
    mode: Mode;
    destination: ChatThread;
    rows: Result[];
  } | null>(null);
  const locked = useRef(false);
  const dismissed = useRef(false);
  const destination = threads.find(thread => thread.id === destinationId);
  const mutedUntil = useActiveGroupMute(destination?.groupMutedUntil);
  const canMerge = messages.length > 1 && Boolean(onForwardMerged);
  const eligible =
    sourcesAvailable &&
    messages.length > 0 &&
    messages.length <= maxForwardSelection &&
    new Set(messages.map(message => message.id)).size === messages.length &&
    messages.every(
      message =>
        message.threadId === messages[0].threadId &&
        canSelectForwardMessage(message),
    );
  const search = normalized(query);
  const choices = useMemo(
    () =>
      search
        ? threads.filter(thread =>
            normalized(displayText(language, thread.title)).includes(search),
          )
        : threads,
    [language, search, threads],
  );
  const chooseDestination = useCallback((id: string) => {
    Keyboard.dismiss();
    setDestinationId(id);
  }, []);
  const renderDestination = useCallback<ListRenderItem<ChatThread>>(
    ({ item }) => (
      <DestinationRow
        thread={item}
        checked={item.id === destinationId}
        palette={palette}
        language={language}
        onChoose={chooseDestination}
      />
    ),
    [chooseDestination, destinationId, language, palette],
  );
  const close = (afterSend = false) => {
    if (
      locked.current ||
      dismissed.current ||
      !isCurrent() ||
      !navigation.isFocused() ||
      (!afterSend && callOwnsBack)
    )
      return;
    dismissed.current = true;
    Keyboard.dismiss();
    const rows = submission.current?.rows ?? [];
    const didForward = rows.some(row => row.status === 'sent');
    const remainingMessageIds = rows
      .filter(row => row.status !== 'sent')
      .flatMap(row => row.messages.map(message => message.id));
    if (didForward && remainingMessageIds.length) {
      onClose(true, remainingMessageIds);
    } else onClose(didForward);
    navigation.goBack();
  };
  const dismiss = () => close();
  usePreventRemove(true, ({ data }) => {
    if (dismissed.current || allowRemoval() || data.action.type === 'RESET') {
      dismissed.current = true;
      navigation.dispatch(data.action);
    } else dismiss();
  });
  useAndroidEscape(focused && !callOwnsBack, () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else dismiss();
  });
  const setRow = (
    current: NonNullable<typeof submission.current>,
    row: Result,
    next: Partial<Result>,
  ) => {
    current.rows = current.rows.map(item =>
      item.requestKey === row.requestKey ? { ...item, ...next } : item,
    );
    setResults(current.rows);
  };
  const run = async (keys: string[]) => {
    const current = submission.current;
    if (!current || locked.current || dismissed.current || !isCurrent()) return;
    locked.current = true;
    setBusy(true);
    try {
      for (const row of current.rows) {
        if (
          !keys.includes(row.requestKey) ||
          (row.status !== 'pending' && row.status !== 'failed')
        ) {
          continue;
        }
        if (!isCurrent()) return;
        setRow(current, row, { status: 'sending', error: undefined });
        try {
          if (current.mode === 'merged') {
            if (!onForwardMerged)
              throw new Error('Merged forwarding is unavailable.');
            await onForwardMerged(
              row.messages,
              current.destination,
              row.requestKey,
            );
          } else {
            await onForward(
              row.messages[0],
              current.destination,
              row.requestKey,
            );
          }
          if (!isCurrent()) return;
          requestKeys.delete(row.keyScope);
          setRow(current, row, { status: 'sent' });
        } catch (error) {
          if (!isCurrent()) return;
          const mute = groupMuteStateFromError(error);
          if (mute) onGroupMuteRejection?.(current.destination.id, error);
          setRow(current, row, {
            status: 'failed',
            error: mute
              ? groupMuteNotice(language, mute.groupMutedUntil)
              : appErrorText(
                  language,
                  error,
                  '未确认转发成功，可重试。',
                  'Could not forward the message. Try again.',
                ),
          });
        }
      }
    } finally {
      locked.current = false;
      if (isCurrent()) setBusy(false);
    }
    if (current.rows.every(row => row.status === 'sent')) {
      onSuccess?.();
      close(true);
    }
  };
  const confirm = () => {
    if (
      !destination ||
      mutedUntil ||
      !eligible ||
      locked.current ||
      submission.current ||
      dismissed.current ||
      !isCurrent()
    )
      return;
    Keyboard.dismiss();
    const selectedMode = canMerge ? mode : 'individual';
    const groups =
      selectedMode === 'merged'
        ? [[...messages]]
        : messages.map(message => [message]);
    const rows = groups.map<Result>(items => {
      const keyScope =
        selectedMode === 'merged'
          ? JSON.stringify([
              scope,
              'merged',
              destination.id,
              ...items.map(message => message.id),
            ])
          : `${scope}:${items[0].id}:${destination.id}`;
      const requestKey = requestKeys.get(keyScope) ?? createIdempotencyKey();
      requestKeys.set(keyScope, requestKey);
      return { messages: items, keyScope, requestKey, status: 'pending' };
    });
    submission.current = { mode: selectedMode, destination, rows };
    setResults(rows);
    return run(rows.map(row => row.requestKey));
  };
  const pendingResults = results.length > 0;
  const failed = results.filter(row => row.status === 'failed');
  const sent = results.filter(row => row.status === 'sent').length;
  const targetTitle = displayText(
    language,
    (submission.current?.destination ?? destination)?.title,
  );
  const label = pendingResults
    ? busy
      ? t('正在转发', 'Forwarding')
      : failed.length
      ? t('重试失败项', 'Retry failed')
      : t('完成', 'Done')
    : mode === 'merged' && canMerge
    ? t('确认合并转发', 'Forward as a chat record')
    : t('确认转发', 'Confirm forwarding');
  const disabled =
    busy ||
    (!pendingResults && (!destination || !eligible || Boolean(mutedUntil)));
  const foreground = { color: palette.text };
  const secondary = { color: palette.secondaryText };

  const content = (
    <ChatPageSurface
      backgroundColor={palette.background}
      onBack={dismiss}
      backGestureEnabled={focused && !busy && !callOwnsBack}
      reduceMotion={reduceMotion}
      testID="chat-forward-sheet"
    >
      <KeyboardAvoidingView
        style={s.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[s.header, { borderBottomColor: palette.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              pendingResults
                ? t('关闭转发结果', 'Close forwarding results')
                : t('取消转发', 'Cancel forwarding')
            }
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={dismiss}
            style={s.close}
            testID="chat-forward-cancel"
          >
            <ArrowLeft size={22} color={palette.text} />
          </Pressable>
          <Text accessibilityRole="header" style={[s.title, foreground]}>
            {pendingResults
              ? t('转发结果', 'Forwarding results')
              : t('转发消息', 'Forward messages')}
          </Text>
          <View style={s.close} />
        </View>
        {pendingResults ? (
          <ScrollView contentContainerStyle={s.list}>
            <Text
              accessibilityLiveRegion="polite"
              style={foreground}
              testID="chat-forward-summary"
            >
              {busy
                ? t(
                    `已转发 ${sent} 项，共 ${results.length} 项`,
                    `${sent} of ${results.length} sent.`,
                  )
                : t(
                    `已转发 ${sent} 项，${failed.length} 项未确认。`,
                    `${sent} sent, ${failed.length} unconfirmed.`,
                  )}
            </Text>
            {failed.map(row => (
              <View
                key={row.requestKey}
                style={[
                  s.choice,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <View style={s.choiceCopy}>
                  <Text numberOfLines={2} style={[s.choiceTitle, foreground]}>
                    {!sourcesAvailable
                      ? t('所选消息', 'Selected message')
                      : row.messages.length > 1
                      ? t(
                          `聊天记录（${row.messages.length} 条）`,
                          `Chat record (${row.messages.length} messages)`,
                        )
                      : forwardMessageLabel(row.messages[0], language)}
                  </Text>
                  <Text
                    accessibilityRole="alert"
                    style={secondary}
                    testID="chat-forward-error"
                  >
                    {row.error}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('重试此项', 'Retry this item')}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => run([row.requestKey])}
                  style={s.retry}
                  testID={`chat-forward-retry-${row.messages[0].id}`}
                >
                  <Text style={foreground}>{t('重试', 'Retry')}</Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : (
          <>
            <View style={s.controls}>
              <View
                style={[
                  s.search,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Search size={18} color={palette.secondaryText} />
                <TextInput
                  accessibilityLabel={t('搜索会话', 'Search conversations')}
                  placeholder={t('搜索会话', 'Search conversations')}
                  placeholderTextColor={palette.secondaryText}
                  value={query}
                  onChangeText={setQuery}
                  autoCorrect={false}
                  returnKeyType="search"
                  style={[s.input, foreground]}
                  testID="chat-forward-search"
                />
                {query ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('清除搜索', 'Clear search')}
                    style={s.clear}
                    onPress={() => setQuery('')}
                    testID="chat-forward-clear-search"
                  >
                    <X size={16} color={palette.secondaryText} />
                  </Pressable>
                ) : null}
              </View>
            </View>
            <FlashList
              data={choices}
              keyExtractor={destinationKey}
              keyboardShouldPersistTaps="handled"
              maintainVisibleContentPosition={destinationContentPosition}
              contentContainerStyle={s.destinationContent}
              style={s.destinationList}
              ItemSeparatorComponent={DestinationSeparator}
              ListHeaderComponentStyle={s.destinationHeader}
              ListHeaderComponent={
                <View style={s.options}>
                  {messages.length ? (
                    <View style={[s.source, { backgroundColor: palette.soft }]}>
                      {messages.length > 1 ? (
                        <Text style={[s.choiceTitle, foreground]}>
                          {t(
                            `已选 ${messages.length} 条消息`,
                            `${messages.length} messages selected`,
                          )}
                        </Text>
                      ) : null}
                      {sourcesAvailable
                        ? messages.slice(0, 2).map(message => (
                            <Text
                              key={message.id}
                              numberOfLines={1}
                              style={secondary}
                            >
                              {forwardMessageLabel(message, language)}
                            </Text>
                          ))
                        : null}
                    </View>
                  ) : null}
                  {!sourcesAvailable ? (
                    <Text accessibilityRole="alert" style={secondary}>
                      {t(
                        '所选消息已删除或撤回，请返回聊天重新选择。',
                        'A selected message was deleted or recalled. Return to the chat to choose again.',
                      )}
                    </Text>
                  ) : null}
                  {canMerge ? (
                    <View style={s.modes}>
                      {(['individual', 'merged'] as const).map(value => {
                        const checked = mode === value;
                        return (
                          <Pressable
                            key={value}
                            accessibilityRole="radio"
                            accessibilityState={{ checked }}
                            style={[
                              s.mode,
                              {
                                backgroundColor: checked
                                  ? palette.soft
                                  : palette.surface,
                                borderColor: checked
                                  ? palette.mint
                                  : palette.border,
                              },
                            ]}
                            testID={`chat-forward-mode-${value}`}
                            onPress={() => setMode(value)}
                          >
                            {checked ? (
                              <Check color={palette.text} size={16} />
                            ) : null}
                            <Text style={[s.modeLabel, foreground]}>
                              {value === 'individual'
                                ? t('逐条转发', 'Send individually')
                                : t('合并转发', 'Send as a record')}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                  {!search && choices.length ? (
                    <Text accessibilityRole="header" style={secondary}>
                      {t('最近会话', 'Recent chats')}
                    </Text>
                  ) : null}
                </View>
              }
              ListEmptyComponent={
                <Text style={secondary}>
                  {search
                    ? t('没有找到匹配的会话', 'No matching conversations')
                    : t('暂无可转发的会话', 'No conversations available')}
                </Text>
              }
              renderItem={renderDestination}
            />
          </>
        )}
        <View style={[s.footer, { borderTopColor: palette.border }]}>
          {targetTitle ? (
            <Text
              numberOfLines={2}
              style={secondary}
              testID="chat-forward-destination"
            >
              {t(`转发给 ${targetTitle}`, `Forward to ${targetTitle}`)}
            </Text>
          ) : null}
          {!pendingResults && mutedUntil ? (
            <Text accessibilityRole="alert" style={secondary}>
              {groupMuteNotice(language, mutedUntil)}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={targetTitle}
            accessibilityState={{ disabled, busy }}
            disabled={disabled}
            onPress={
              pendingResults
                ? failed.length
                  ? () => run(failed.map(row => row.requestKey))
                  : dismiss
                : confirm
            }
            style={[
              s.confirm,
              { backgroundColor: palette.text },
              disabled && s.disabled,
            ]}
            testID="chat-forward-confirm"
          >
            <Text style={[s.confirmText, { color: palette.background }]}>
              {label}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </ChatPageSurface>
  );
  return (
    <SafeAreaProvider>
      {content}
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
  },
  close: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    width: 48,
  },
  title: { flex: 1, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  controls: { paddingHorizontal: 16, paddingTop: 12 },
  destinationList: { flex: 1, minHeight: 0 },
  destinationContent: { padding: 16 },
  destinationHeader: { marginBottom: destinationGap },
  destinationSeparator: { height: destinationGap },
  options: { gap: 10 },
  list: { gap: 8, padding: 16 },
  source: { borderRadius: 12, padding: 12, gap: 4 },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mode: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    flexGrow: 1,
    flexBasis: 130,
    gap: 6,
    justifyContent: 'center',
    minHeight: 44,
    padding: 8,
  },
  modeLabel: { flexShrink: 1, fontWeight: '600', textAlign: 'center' },
  search: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
  },
  input: { flex: 1, minWidth: 0, paddingVertical: 8, fontSize: 16 },
  clear: {
    minWidth: 34,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choice: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  choiceCopy: { flex: 1, minWidth: 0, gap: 3 },
  choiceTitle: { fontSize: 16, fontWeight: '600' },
  retry: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, gap: 8, padding: 16 },
  confirm: {
    alignItems: 'center',
    borderRadius: 12,
    justifyContent: 'center',
    minHeight: 48,
    padding: 10,
  },
  confirmText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  disabled: { opacity: 0.48 },
});
