import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import {
  CalendarDays,
  File,
  Film,
  Image,
  Mic,
  UserRound,
} from 'lucide-react-native';
import type { MessageDTO } from '../../models/api';
import {
  messageApi,
  type ChatHistorySearchCriteria,
  type ChatHistorySearchSender,
} from '../../services/api/messageApi';
import { MiaoxunApiError } from '../../services/api/http';
import { textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { ChatHeader } from '../../shared/ui';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import {
  ChatHistoryDateFilter,
  historyDateBounds,
  historyDateLabel,
  type HistoryDateRange,
} from './ChatHistoryDateFilter';
import { ChatHistorySenderFilter } from './ChatHistorySenderFilter';

type SearchState = {
  items: MessageDTO[];
  nextCursor: string | null;
  phase: 'idle' | 'loading' | 'ready' | 'error';
  error?: unknown;
};

const empty: SearchState = { items: [], nextCursor: null, phase: 'idle' };
const searchStatusItem = { kind: 'status' } as const;
type HistoryListItem = MessageDTO | typeof searchStatusItem;
const isSearchStatus = (
  item: HistoryListItem,
): item is typeof searchStatusItem => item === searchStatusItem;
const historyItemKey = (item: HistoryListItem) =>
  isSearchStatus(item) ? 'chat-search-status' : item.id;
const historyItemType = (item: HistoryListItem) =>
  isSearchStatus(item) ? 'status' : 'message';
const historyListContentPosition = { disabled: true };
const category = {
  image: { labels: ['图片', 'Photos'], icon: Image },
  video: { labels: ['视频', 'Videos'], icon: Film },
  file: { labels: ['文件', 'Files'], icon: File },
  audio: { labels: ['语音', 'Voice'], icon: Mic },
} as const;
const attachmentCategory = {
  ...category,
  location: { labels: ['位置', 'Location'] },
} as const;
type HistorySearchKind = keyof typeof category;
export type ChatHistoryShortcutKind = 'image' | 'file';

function snippet(content: string, query: string) {
  const match = query
    ? content.toLocaleLowerCase().indexOf(query.toLocaleLowerCase())
    : 0;
  const start = Math.max(0, match - 22);
  return `${start > 0 ? '…' : ''}${content.slice(start, start + 160)}${
    content.length > start + 160 ? '…' : ''
  }`;
}

function searchResultTime(date: Date, language: Language) {
  if (!Number.isFinite(+date)) return '';
  if (language === 'zh') {
    const day = historyDateLabel({ first: date, last: date }, language);
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${day} ${hours}:${minutes}`;
  }
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function SearchChip({
  palette,
  label,
  testID,
  selected,
  onPress,
  icon: Icon,
}: {
  palette: ThemeColors;
  label: string;
  testID: string;
  selected?: boolean;
  onPress: () => void;
  icon: typeof CalendarDays;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={[
        s.chip,
        {
          borderColor: selected ? palette.mint : palette.border,
          backgroundColor: selected ? palette.soft : palette.surface,
        },
      ]}
    >
      <Icon size={16} color={selected ? palette.text : palette.secondaryText} />
      <Text
        style={[selected && s.strong, { color: palette.text }]}
        numberOfLines={2}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ChatHistorySearch({
  threadId,
  token,
  palette,
  language,
  searchFiltersEnabled = false,
  enableSenderFilter = false,
  initialAttachmentKind,
  deletedMessageIds,
  recalledMessageIds,
  onClose,
  onOpenMessage,
  onFilterPickerOpenChange,
}: {
  threadId: string;
  token: string;
  palette: ThemeColors;
  language: Language;
  searchFiltersEnabled?: boolean;
  enableSenderFilter?: boolean;
  initialAttachmentKind?: ChatHistoryShortcutKind;
  deletedMessageIds?: ReadonlySet<string>;
  recalledMessageIds?: ReadonlySet<string>;
  onClose: () => void;
  onOpenMessage: (message: MessageDTO) => void;
  onFilterPickerOpenChange?: (close?: () => void) => void;
}) {
  const t = useCallback(
    (zh: string, en: string) => textFor(language, zh, en),
    [language],
  );
  const [input, setInput] = useState('');
  const [date, setDate] = useState<HistoryDateRange>();
  const [sender, setSender] = useState<ChatHistorySearchSender>();
  const [kind, setKind] = useState<HistorySearchKind | undefined>(
    initialAttachmentKind,
  );
  const [picker, setPicker] = useState<'date' | 'sender'>();
  const [state, setState] = useState(empty);
  const request = useRef<object | null>(null);
  const scope = useMemo(() => ({ threadId, token }), [threadId, token]);
  const isCurrent = useCurrentScope(scope);
  const q = input.trim();
  const canChooseSender = searchFiltersEnabled && enableSenderFilter;
  const hasFilters =
    searchFiltersEnabled &&
    Boolean(date || kind || (canChooseSender && sender));
  const canSearch = Boolean(q || hasFilters);
  const searchCriteria = useMemo<string | ChatHistorySearchCriteria>(
    () =>
      searchFiltersEnabled
        ? {
            q: q || undefined,
            ...historyDateBounds(date),
            senderUserId: canChooseSender ? sender?.userId : undefined,
            attachmentKind: kind,
          }
        : q,
    [canChooseSender, date, kind, q, searchFiltersEnabled, sender?.userId],
  );
  const removed = useRef({ deletedMessageIds, recalledMessageIds });
  removed.current = { deletedMessageIds, recalledMessageIds };
  const results = useMemo(
    () =>
      state.items.filter(
        item =>
          !deletedMessageIds?.has(item.id) && !recalledMessageIds?.has(item.id),
      ),
    [deletedMessageIds, recalledMessageIds, state.items],
  );
  const openResult = useCallback(
    (item: MessageDTO) => {
      if (
        isCurrent() &&
        !removed.current.deletedMessageIds?.has(item.id) &&
        !removed.current.recalledMessageIds?.has(item.id)
      )
        onOpenMessage(item);
    },
    [isCurrent, onOpenMessage],
  );

  const invalidate = () => {
    request.current = null;
    setState(empty);
  };

  const load = useCallback(
    async (submitted: string | ChatHistorySearchCriteria, cursor?: string) => {
      if (request.current || !isCurrent()) return;
      const operation = {};
      request.current = operation;
      const active = () => isCurrent() && request.current === operation;
      setState(current => ({
        ...(cursor ? current : empty),
        error: undefined,
        phase: 'loading',
      }));
      try {
        const page = await messageApi.searchHistory(
          threadId,
          token,
          submitted,
          cursor,
        );
        if (!active()) return;
        setState(current => {
          const items = new Map(current.items.map(item => [item.id, item]));
          for (const item of page.items) items.set(item.id, item);
          return {
            items: [...items.values()],
            nextCursor: page.nextCursor,
            phase: 'ready',
          };
        });
      } catch (error) {
        if (!active()) return;
        const historyChanged =
          error instanceof MiaoxunApiError &&
          error.code === 'CHAT_HISTORY_CHANGED';
        setState(current => ({
          ...(historyChanged ? empty : current),
          error,
          phase: 'error',
        }));
      } finally {
        if (request.current === operation) request.current = null;
      }
    },
    [isCurrent, threadId, token],
  );
  useEffect(() => {
    if (searchFiltersEnabled && initialAttachmentKind) {
      load({ attachmentKind: initialAttachmentKind });
    }
    return () => {
      request.current = null;
    };
  }, [initialAttachmentKind, load, searchFiltersEnabled]);
  const closePicker = () => {
    Keyboard.dismiss();
    setPicker(undefined);
    onFilterPickerOpenChange?.();
  };
  const openPicker = (next: 'date' | 'sender') => {
    Keyboard.dismiss();
    setPicker(next);
    onFilterPickerOpenChange?.(closePicker);
  };
  const runSearch = () => {
    Keyboard.dismiss();
    if (canSearch) load(searchCriteria);
  };
  // Keep paging controls in a measured list cell and preserve the existing end padding.
  const items = useMemo(() => [...results, searchStatusItem], [results]);
  const loadPage = useCallback(() => {
    load(searchCriteria, state.nextCursor ?? undefined);
  }, [load, searchCriteria, state.nextCursor]);
  const resultStatus = useMemo(
    () => (
      <View style={s.footer} accessibilityLiveRegion="polite">
        {state.phase === 'loading' ? (
          <ActivityIndicator
            color={palette.text}
            accessibilityLabel={t('正在搜索', 'Searching')}
          />
        ) : state.phase === 'error' ? (
          <>
            <Text
              testID="chat-search-error"
              accessibilityRole="alert"
              style={{ color: palette.rose }}
            >
              {state.error instanceof MiaoxunApiError &&
              state.error.code === 'CHAT_HISTORY_CHANGED'
                ? t(
                    '聊天记录已更新，请重新搜索。',
                    'Chat history changed. Search again.',
                  )
                : t('搜索失败，请重试。', 'Search failed. Try again.')}
            </Text>
            <Pressable
              testID="chat-search-retry"
              accessibilityRole="button"
              style={s.action}
              onPress={loadPage}
            >
              <Text style={{ color: palette.text }}>{t('重试', 'Retry')}</Text>
            </Pressable>
          </>
        ) : state.nextCursor ? (
          <Pressable
            testID="chat-search-more"
            accessibilityRole="button"
            style={s.action}
            onPress={loadPage}
          >
            <Text style={{ color: palette.text }}>
              {t('加载更多', 'Load more')}
            </Text>
          </Pressable>
        ) : state.phase === 'ready' && !results.length ? (
          <Text
            testID="chat-search-empty"
            style={{ color: palette.secondaryText }}
          >
            {t('没有找到相关消息', 'No matching messages')}
          </Text>
        ) : null}
      </View>
    ),
    [
      loadPage,
      palette.rose,
      palette.secondaryText,
      palette.text,
      results.length,
      state.error,
      state.nextCursor,
      state.phase,
      t,
    ],
  );
  const renderItem = useCallback<ListRenderItem<HistoryListItem>>(
    ({ item }) =>
      isSearchStatus(item) ? (
        resultStatus
      ) : (
        <SearchResultRow
          message={item}
          keyword={q}
          kind={kind}
          language={language}
          palette={palette}
          onOpen={openResult}
        />
      ),
    [kind, language, openResult, palette, q, resultStatus],
  );
  if (picker === 'date' && searchFiltersEnabled) {
    return (
      <ChatHistoryDateFilter
        value={date}
        palette={palette}
        language={language}
        onClose={closePicker}
        onApply={value => {
          setDate(value);
          if (value !== date) invalidate();
          closePicker();
        }}
      />
    );
  }
  if (picker === 'sender' && canChooseSender) {
    return (
      <ChatHistorySenderFilter
        threadId={threadId}
        token={token}
        palette={palette}
        language={language}
        selected={sender}
        onClose={closePicker}
        onChoose={value => {
          setSender(value);
          if (value?.userId !== sender?.userId) invalidate();
          closePicker();
        }}
      />
    );
  }

  return (
    <View style={s.screen}>
      <ChatHeader
        language={language}
        title={t('查找聊天记录', 'Search chat history')}
        palette={palette}
        onBack={onClose}
      />
      <View style={s.searchRow}>
        <TextInput
          value={input}
          onChangeText={value => {
            if (value.trim() !== q) invalidate();
            setInput(value);
          }}
          onSubmitEditing={runSearch}
          returnKeyType="search"
          autoCorrect={false}
          maxLength={200}
          accessibilityLabel={t('搜索关键词', 'Search keyword')}
          placeholder={t('输入关键词', 'Enter a keyword')}
          placeholderTextColor={palette.secondaryText}
          style={[
            s.input,
            {
              color: palette.text,
              borderColor: palette.border,
              backgroundColor: palette.surface,
            },
          ]}
        />
        <Pressable
          testID="chat-search-submit"
          accessibilityRole="button"
          accessibilityState={{
            disabled: !canSearch || state.phase === 'loading',
          }}
          disabled={!canSearch || state.phase === 'loading'}
          onPress={runSearch}
          style={s.action}
        >
          <Text
            style={[
              s.strong,
              { color: canSearch ? palette.text : palette.secondaryText },
            ]}
          >
            {t('搜索', 'Search')}
          </Text>
        </Pressable>
      </View>
      {searchFiltersEnabled ? (
        <View style={s.filters}>
          <SearchChip
            palette={palette}
            icon={CalendarDays}
            testID="chat-search-filter-date"
            label={date ? historyDateLabel(date, language) : t('日期', 'Date')}
            selected={Boolean(date)}
            onPress={() => openPicker('date')}
          />
          {canChooseSender ? (
            <SearchChip
              palette={palette}
              icon={UserRound}
              testID="chat-search-filter-sender"
              label={sender?.displayName ?? t('群成员', 'Group sender')}
              selected={Boolean(sender)}
              onPress={() => openPicker('sender')}
            />
          ) : null}
          {(Object.keys(category) as HistorySearchKind[]).map(value => {
            const entry = category[value];
            return (
              <SearchChip
                key={value}
                palette={palette}
                icon={entry.icon}
                testID={`chat-search-kind-${value}`}
                label={t(entry.labels[0], entry.labels[1])}
                selected={kind === value}
                onPress={() => {
                  setKind(kind === value ? undefined : value);
                  invalidate();
                }}
              />
            );
          })}
          {canSearch ? (
            <Pressable
              testID="chat-search-reset"
              accessibilityRole="button"
              style={s.action}
              onPress={() => {
                setInput('');
                setDate(undefined);
                setSender(undefined);
                setKind(undefined);
                invalidate();
              }}
            >
              <Text style={{ color: palette.secondaryText }}>
                {t('重置', 'Reset')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <FlashList
        data={items}
        keyExtractor={historyItemKey}
        getItemType={historyItemType}
        keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={historyListContentPosition}
        renderItem={renderItem}
      />
    </View>
  );
}

const SearchResultRow = React.memo(function ResultRow({
  message,
  keyword,
  kind,
  language,
  palette,
  onOpen,
}: {
  message: MessageDTO;
  keyword: string;
  kind?: HistorySearchKind;
  language: Language;
  palette: ThemeColors;
  onOpen: (message: MessageDTO) => void;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const attachment = message.metadata?.attachments?.find(
    file => !kind || file.kind === kind,
  );
  const attachmentName = attachment?.title || attachment?.filename;
  const attachmentLabels =
    attachment && attachmentCategory[attachment.kind]?.labels;
  const attachmentLabel =
    attachmentLabels && t(attachmentLabels[0], attachmentLabels[1]);
  const summary = message.content
    ? snippet(message.content, keyword)
    : attachmentName || attachmentLabel || t('聊天消息', 'Chat message');
  return (
    <Pressable
      // A pressed cell can be recycled when a message disappears from the results.
      key={message.id}
      testID={`chat-history-result-${message.id}`}
      accessibilityRole="button"
      accessibilityHint={t('跳到这条原消息', 'Jump to the original message')}
      onPress={() => onOpen(message)}
      style={[s.result, { borderBottomColor: palette.border }]}
    >
      <Text style={{ color: palette.text }} numberOfLines={3}>
        {summary}
      </Text>
      {attachmentLabel && (kind || attachmentName !== summary) ? (
        <Text
          style={[s.resultMedia, { color: palette.secondaryText }]}
          numberOfLines={1}
        >
          {attachmentName && attachmentName !== summary
            ? `${attachmentLabel} · ${attachmentName}`
            : attachmentLabel}
        </Text>
      ) : null}
      <Text style={{ color: palette.secondaryText }}>
        {[
          message.senderName,
          message.createdAt
            ? searchResultTime(new Date(message.createdAt), language)
            : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </Pressable>
  );
});

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  strong: { fontWeight: '700' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 12,
  },
  input: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  action: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingBottom: 12,
  },
  chip: {
    minHeight: 44,
    maxWidth: '100%',
    paddingHorizontal: 11,
    paddingVertical: 6,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
  },
  result: {
    minHeight: 52,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 5,
  },
  resultMedia: { alignSelf: 'flex-start', maxWidth: '100%' },
  footer: { paddingVertical: 16, gap: 6, alignItems: 'center' },
});
