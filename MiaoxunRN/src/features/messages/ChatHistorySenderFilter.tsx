import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import {
  messageApi,
  type ChatHistorySearchSender,
} from '../../services/api/messageApi';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';

const statusRow = { kind: 'status' } as const;
type SenderListItem = ChatHistorySearchSender | typeof statusRow;
const isStatusRow = (item: SenderListItem): item is typeof statusRow =>
  item === statusRow;
const senderItemKey = (item: SenderListItem) =>
  isStatusRow(item) ? 'chat-search-sender-status' : item.userId;
const senderItemType = (item: SenderListItem) =>
  isStatusRow(item) ? 'status' : 'sender';
const contentPosition = { disabled: true };
const emptySenders: ChatHistorySearchSender[] = [];

export function ChatHistorySenderFilter({
  threadId,
  token,
  palette,
  language,
  selected,
  onChoose,
  onClose,
}: {
  threadId: string;
  token: string;
  palette: ThemeColors;
  language: Language;
  selected?: ChatHistorySearchSender;
  onChoose: (value?: ChatHistorySearchSender) => void;
  onClose: () => void;
}) {
  const t = useCallback(
    (zh: string, en: string) => textFor(language, zh, en),
    [language],
  );
  const [input, setInput] = useState('');
  const q = input.trim();
  const scope = useMemo(() => ({ token, threadId, q }), [token, threadId, q]);
  const isCurrent = useCurrentScope(scope);
  const [result, setResult] = useState<{
    q: string;
    items: ChatHistorySearchSender[];
    nextCursor: string | null;
    failedCursor?: string;
    phase: 'loading' | 'ready' | 'error';
  }>();
  const displayed = result?.q === q ? result : undefined;
  const operation = useRef<{ scope: typeof scope } | null>(null);
  const load = useCallback(
    async (cursor?: string) => {
      if (!isCurrent() || operation.current?.scope === scope) return;
      const request = { scope };
      operation.current = request;
      const active = () => isCurrent() && operation.current === request;
      setResult(current => ({
        q,
        items: cursor && current?.q === q ? current.items : [],
        nextCursor: cursor ?? null,
        phase: 'loading',
      }));
      try {
        const page = await messageApi.searchHistorySenders(threadId, token, {
          q: q || undefined,
          cursor,
        });
        if (!active()) return;
        setResult(current => {
          const items = new Map(
            (current?.items ?? []).map(item => [item.userId, item]),
          );
          for (const item of page.items) items.set(item.userId, item);
          return {
            q,
            items: [...items.values()],
            nextCursor: page.nextCursor,
            phase: 'ready',
          };
        });
      } catch {
        if (active())
          setResult(current => ({
            q,
            items: current?.items ?? [],
            nextCursor: cursor ?? null,
            failedCursor: cursor,
            phase: 'error',
          }));
      } finally {
        if (operation.current === request) operation.current = null;
      }
    },
    [q, scope, threadId, token, isCurrent],
  );
  useEffect(() => {
    const timer = setTimeout(() => load(), q ? 220 : 0);
    return () => clearTimeout(timer);
  }, [load, q]);
  const chooseSender = useCallback(
    (sender: ChatHistorySearchSender) => {
      if (isCurrent()) onChoose(sender);
    },
    [isCurrent, onChoose],
  );
  const senders = displayed?.items ?? emptySenders;
  const phase = displayed?.phase;
  const nextCursor = displayed?.nextCursor;
  const failedCursor = displayed?.failedCursor;
  const statusContent = useMemo(() => {
    if (!phase || phase === 'loading')
      return (
        <ActivityIndicator
          accessibilityLabel={t('正在读取发送者', 'Loading senders')}
          color={palette.mint}
        />
      );
    if (phase === 'error')
      return (
        <Pressable
          testID="chat-search-sender-retry"
          accessibilityRole="button"
          style={styles.row}
          onPress={() => load(failedCursor)}
        >
          <Text accessibilityRole="alert" style={{ color: palette.rose }}>
            {t('发送者加载失败，点此重试', 'Could not load senders. Retry')}
          </Text>
        </Pressable>
      );
    if (nextCursor)
      return (
        <Pressable
          testID="chat-search-sender-more"
          accessibilityRole="button"
          style={styles.row}
          onPress={() => load(nextCursor)}
        >
          <Text style={{ color: palette.text }}>
            {t('加载更多', 'Load more')}
          </Text>
        </Pressable>
      );
    if (!senders.length)
      return (
        <Text style={[styles.row, { color: palette.secondaryText }]}>
          {t('没有符合条件的发送者', 'No matching senders')}
        </Text>
      );
    return null;
  }, [failedCursor, load, nextCursor, palette, phase, senders.length, t]);
  // Include paging actions in the recycler's measured content and hit testing.
  const hasStatus = statusContent !== null;
  const items = useMemo<SenderListItem[]>(
    () => (hasStatus ? [...senders, statusRow] : senders),
    [hasStatus, senders],
  );
  const selectedId = selected?.userId;
  const renderItem = useCallback<ListRenderItem<SenderListItem>>(
    ({ item }) =>
      isStatusRow(item) ? (
        statusContent
      ) : (
        <SenderRow
          sender={item}
          selected={selectedId === item.userId}
          palette={palette}
          onChoose={chooseSender}
        />
      ),
    [chooseSender, palette, selectedId, statusContent],
  );

  return (
    <View style={styles.screen}>
      <ChatHeader
        language={language}
        title={t('按发送者查找', 'Search by sender')}
        palette={palette}
        onBack={onClose}
      />
      <TextInput
        testID="chat-search-sender-query"
        accessibilityLabel={t('搜索发送者', 'Search senders')}
        placeholder={t('搜索发送者姓名', 'Search sender names')}
        placeholderTextColor={palette.secondaryText}
        style={[
          styles.input,
          { color: palette.text, borderColor: palette.border },
        ]}
        value={input}
        maxLength={200}
        onChangeText={setInput}
      />
      {selected ? (
        <Pressable
          testID="chat-search-sender-clear"
          accessibilityRole="button"
          style={styles.row}
          onPress={() => onChoose()}
        >
          <Text style={{ color: palette.secondaryText }}>
            {t('清除发送者筛选', 'Clear sender filter')}
          </Text>
        </Pressable>
      ) : null}
      <FlashList
        keyboardShouldPersistTaps="handled"
        data={items}
        keyExtractor={senderItemKey}
        getItemType={senderItemType}
        maintainVisibleContentPosition={contentPosition}
        renderItem={renderItem}
      />
    </View>
  );
}

const SenderRow = React.memo(function SenderOption({
  sender,
  selected,
  palette,
  onChoose,
}: {
  sender: ChatHistorySearchSender;
  selected: boolean;
  palette: ThemeColors;
  onChoose: (sender: ChatHistorySearchSender) => void;
}) {
  return (
    <Pressable
      // Cancel Pressability's pending responder when a different sender takes this cell.
      key={sender.userId}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={`chat-search-sender-${sender.userId}`}
      onPress={() => onChoose(sender)}
      style={[styles.row, { borderBottomColor: palette.border }]}
    >
      <Text style={{ color: palette.text }} numberOfLines={2}>
        {sender.displayName}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  input: {
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginVertical: 12,
  },
  row: {
    minHeight: 48,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
  },
});
