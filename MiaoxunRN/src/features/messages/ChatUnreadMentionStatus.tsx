import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import type { useUnreadMentionNavigation } from './useUnreadMentionNavigation';

export function ChatUnreadMentionStatus({
  palette,
  language,
  status,
  hasMore,
  onLocate,
  onRetryRead,
}: {
  palette: ThemeColors;
  language: Language;
  status: ReturnType<typeof useUnreadMentionNavigation>['status'];
  hasMore: boolean;
  onLocate: () => void;
  onRetryRead?: () => void;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const locating = !status || status === 'locating' || status === 'positioning';
  const pending = locating || status === 'reading';
  const failed = status === 'location-error' || status === 'read-error';
  const next = status === 'ready' && hasMore;
  if (status === 'ready' && !hasMore) return null;
  const description = locating
    ? t('正在定位未读提及…', 'Finding the unread mention…')
    : status === 'reading'
    ? t('正在同步已读…', 'Syncing your read position…')
    : status === 'location-error'
    ? t('无法定位未读提及。', 'Could not find the unread mention.')
    : status === 'read-error'
    ? t('已读位置同步失败。', 'Could not sync your read position.')
    : status === 'empty'
    ? t('没有未读提及', 'No unread mentions')
    : undefined;
  return (
    <View
      style={[
        s.row,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      {pending ? (
        <ActivityIndicator size="small" color={palette.secondaryText} />
      ) : null}
      {description ? (
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole={failed ? 'alert' : undefined}
          testID="chat-unread-mention-status"
          style={[
            s.detail,
            { color: failed ? palette.rose : palette.secondaryText },
          ]}
        >
          {description}
        </Text>
      ) : null}
      {failed || next ? (
        <Pressable
          accessibilityRole="button"
          onPress={
            onRetryRead && status === 'read-error' ? onRetryRead : onLocate
          }
          testID={
            next ? 'chat-unread-mention-next' : 'chat-unread-mention-retry'
          }
          style={s.action}
        >
          <Text style={[s.actionText, { color: palette.text }]}>
            {next
              ? t('下一条未读提及', 'Next unread mention')
              : onRetryRead && status === 'read-error'
              ? t('重试同步', 'Retry sync')
              : t('重新定位', 'Find again')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: {
    minHeight: 44,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detail: { flex: 1, paddingVertical: 6, fontSize: 13 },
  action: { minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '700' },
});
