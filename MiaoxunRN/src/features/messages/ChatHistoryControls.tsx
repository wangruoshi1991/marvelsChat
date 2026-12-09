import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

export function ChatHistoryHeader({
  palette,
  language,
  loading,
  error,
  atStart,
  locating = false,
  onLoad,
}: {
  palette: ThemeColors;
  language: Language;
  loading: boolean;
  error?: string;
  atStart: boolean;
  locating?: boolean;
  onLoad: () => void;
}) {
  const label = loading
    ? locating
      ? textFor(language, '正在定位消息…', 'Finding the message…')
      : textFor(language, '正在加载更早消息…', 'Loading earlier messages…')
    : error
    ? textFor(language, '重试加载', 'Retry')
    : atStart
    ? textFor(language, '已到聊天记录开头', 'Start of chat history')
    : textFor(language, '加载更早消息', 'Load earlier messages');
  return (
    <View style={layout.header}>
      {error ? (
        <Text
          accessibilityRole="alert"
          testID="chat-history-error"
          style={[layout.label, { color: palette.rose }]}
        >
          {error}
        </Text>
      ) : null}
      {atStart && !error && !loading ? (
        <Text
          testID="chat-history-start"
          style={[layout.label, { color: palette.secondaryText }]}
        >
          {label}
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: loading, disabled: loading }}
          disabled={loading}
          onPress={onLoad}
          testID={locating ? 'chat-history-locate' : 'chat-history-load-older'}
          style={layout.button}
        >
          <Text style={[layout.label, { color: palette.secondaryText }]}>
            {label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export function ChatHistoryReturn({
  palette,
  language,
  searchWindow,
  fromGroupPin,
  fromUnreadMention,
  fromQuote,
  onPress,
}: {
  palette: ThemeColors;
  language: Language;
  searchWindow: boolean;
  fromGroupPin?: boolean;
  fromUnreadMention?: boolean;
  fromQuote?: boolean;
  onPress: () => void;
}) {
  return (
    <View pointerEvents="box-none" style={layout.floating}>
      {searchWindow ? (
        <Text
          testID="chat-history-search-window"
          style={[
            layout.context,
            { color: palette.secondaryText, backgroundColor: palette.surface },
          ]}
        >
          {fromQuote
            ? textFor(
                language,
                '位于引用原消息附近',
                'Viewing the quoted message',
              )
            : fromUnreadMention
            ? textFor(language, '位于提及消息附近', 'Viewing a mention')
            : fromGroupPin
            ? textFor(
                language,
                '位于置顶消息附近',
                'Viewing the pinned message',
              )
            : textFor(
                language,
                '位于搜索结果附近',
                'Viewing the search result',
              )}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        testID="chat-history-return-latest"
        style={[
          layout.returnButton,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text style={[layout.label, { color: palette.text }]}>
          {textFor(language, '回到最新', 'Back to latest')}
        </Text>
      </Pressable>
    </View>
  );
}

const layout = StyleSheet.create({
  header: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  label: { fontSize: 13, textAlign: 'center' },
  floating: {
    position: 'absolute',
    right: 12,
    bottom: 8,
    alignItems: 'flex-end',
    gap: 4,
  },
  context: {
    fontSize: 12,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 10,
    maxWidth: 200,
  },
  returnButton: {
    minHeight: 44,
    paddingVertical: 6,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
