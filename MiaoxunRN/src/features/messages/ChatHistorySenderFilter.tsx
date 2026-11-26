import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  messageApi,
  type ChatHistorySearchSender,
} from '../../services/api/messageApi';
import { textFor } from '../../shared/i18n';
import type { Palette } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';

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
  palette: Palette;
  language: Language;
  selected?: ChatHistorySearchSender;
  onChoose: (value?: ChatHistorySearchSender) => void;
  onClose: () => void;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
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
  const load = React.useCallback(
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
          accessibilityRole="button"
          style={styles.row}
          onPress={() => onChoose()}
        >
          <Text style={{ color: palette.secondaryText }}>
            {t('清除发送者筛选', 'Clear sender filter')}
          </Text>
        </Pressable>
      ) : null}
      <FlatList
        keyboardShouldPersistTaps="handled"
        data={displayed?.items ?? []}
        keyExtractor={item => item.userId}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: selected?.userId === item.userId }}
            testID={`chat-search-sender-${item.userId}`}
            onPress={() => onChoose(item)}
            style={[styles.row, { borderBottomColor: palette.border }]}
          >
            <Text style={{ color: palette.text }} numberOfLines={2}>
              {item.displayName}
            </Text>
          </Pressable>
        )}
        ListFooterComponent={
          !displayed || displayed.phase === 'loading' ? (
            <ActivityIndicator
              accessibilityLabel={t('正在读取发送者', 'Loading senders')}
              color={palette.mint}
            />
          ) : displayed.phase === 'error' ? (
            <Pressable
              accessibilityRole="button"
              style={styles.row}
              onPress={() => load(displayed.failedCursor)}
            >
              <Text accessibilityRole="alert" style={{ color: palette.rose }}>
                {t('发送者加载失败，点此重试', 'Could not load senders. Retry')}
              </Text>
            </Pressable>
          ) : displayed.nextCursor ? (
            <Pressable
              accessibilityRole="button"
              style={styles.row}
              onPress={() => load(displayed.nextCursor ?? undefined)}
            >
              <Text style={{ color: palette.text }}>
                {t('加载更多', 'Load more')}
              </Text>
            </Pressable>
          ) : !displayed.items.length ? (
            <Text style={[styles.row, { color: palette.secondaryText }]}>
              {t('没有符合条件的发送者', 'No matching senders')}
            </Text>
          ) : null
        }
      />
    </View>
  );
}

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
