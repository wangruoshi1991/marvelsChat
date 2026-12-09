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
  View,
} from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { Check } from 'lucide-react-native';
import type { RelationshipProfileDTO } from '../../models/api';
import { socialApi } from '../../services/api/socialApi';
import { displayText, textFor } from '../../shared/i18n';
import { SettingsActionButton } from '../../shared/settingsUi';
import type { ThemeColors } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import type { Language } from '../session/sessionTypes';

const pageSize = 40;
const paginationRow = { kind: 'pagination' } as const;
type InviteListItem = RelationshipProfileDTO | typeof paginationRow;
const isPaginationRow = (item: InviteListItem): item is typeof paginationRow =>
  item === paginationRow;
const inviteRowKey = (item: InviteListItem) =>
  isPaginationRow(item) ? 'invite-pagination' : item.user.id;
const inviteRowType = (item: InviteListItem) =>
  isPaginationRow(item) ? 'pagination' : 'friend';
const inviteListContentPosition = { disabled: true };

export function GroupChatInvitePicker({
  token,
  memberIds,
  availableSlots,
  palette,
  language,
  busy,
  error,
  onBack,
  onSubmit,
}: {
  token: string;
  memberIds: ReadonlySet<string>;
  availableSlots: number;
  palette: ThemeColors;
  language: Language;
  busy: boolean;
  error: string;
  onBack: () => void;
  onSubmit: (ids: string[]) => void;
}) {
  const t = useCallback(
    (zh: string, en: string) => textFor(language, zh, en),
    [language],
  );
  const [friends, setFriends] = useState<RelationshipProfileDTO[]>([]);
  const [before, setBefore] = useState<RelationshipProfileDTO['cursor']>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [selected, setSelected] = useState<string[]>([]);
  const running = useRef<object | null>(null);

  const load = useCallback(
    async (cursor?: RelationshipProfileDTO['cursor']) => {
      if (running.current) return;
      const request = {};
      running.current = request;
      setStatus('loading');
      try {
        const page = await socialApi.relationships('friends', token, {
          limit: pageSize,
          before: cursor,
        });
        if (running.current !== request) return;
        const next = page.length === pageSize ? page.at(-1)?.cursor : undefined;
        if (
          page.length === pageSize &&
          (!next || next.relationId === cursor?.relationId)
        )
          throw new Error('Invalid friendship page');
        setFriends(current => {
          const items = new Map(
            (cursor ? current : []).map(item => [item.user.id, item]),
          );
          for (const entry of page) items.set(entry.user.id, entry);
          return [...items.values()];
        });
        setBefore(next);
        setStatus('ready');
      } catch {
        if (running.current === request) setStatus('error');
      } finally {
        if (running.current === request) running.current = null;
      }
    },
    [token],
  );

  useEffect(() => {
    setFriends([]);
    setBefore(undefined);
    setSelected([]);
    load();
    return () => {
      running.current = null;
    };
  }, [load]);

  const available = useMemo(
    () => friends.filter(entry => !memberIds.has(entry.user.id)),
    [friends, memberIds],
  );
  const confirmed = useMemo(
    () => selected.filter(userId => !memberIds.has(userId)),
    [memberIds, selected],
  );
  const checkedIds = useMemo(() => new Set(confirmed), [confirmed]);
  const atCapacity = confirmed.length >= availableSlots;
  const toggleFriend = useCallback((id: string) => {
    setSelected(current =>
      current.includes(id)
        ? current.filter(itemId => itemId !== id)
        : [...current, id],
    );
  }, []);
  const pageEnd = useMemo(() => {
    if (status === 'loading')
      return (
        <ActivityIndicator
          style={s.loading}
          color={palette.text}
          accessibilityLabel={t('正在读取好友', 'Loading friends')}
        />
      );
    if (status === 'error' || before)
      return (
        <SettingsActionButton
          title={
            status === 'error'
              ? t('重试读取好友', 'Retry loading friends')
              : t('加载更多好友', 'Load more friends')
          }
          palette={palette}
          onPress={() => load(before)}
        />
      );
    if (!available.length)
      return (
        <Text style={[s.hint, { color: palette.secondaryText }]}>
          {t('没有可邀请的好友', 'No friends available to invite')}
        </Text>
      );
    return null;
  }, [available.length, before, load, palette, status, t]);
  const hasPageEnd = pageEnd !== null;
  // Measure and hit-test paging controls as part of the list's content cells.
  const items = useMemo<InviteListItem[]>(
    () => (hasPageEnd ? [...available, paginationRow] : available),
    [available, hasPageEnd],
  );
  const renderItem = useCallback<ListRenderItem<InviteListItem>>(
    ({ item }) => {
      if (isPaginationRow(item)) return pageEnd;
      const checked = checkedIds.has(item.user.id);
      return (
        <InviteFriendRow
          friend={item}
          language={language}
          palette={palette}
          checked={checked}
          disabled={busy || (!checked && atCapacity)}
          onToggle={toggleFriend}
        />
      );
    },
    [atCapacity, busy, checkedIds, language, pageEnd, palette, toggleFriend],
  );
  const canSubmit =
    !busy && confirmed.length > 0 && confirmed.length <= availableSlots;
  return (
    <View style={s.screen}>
      <ChatHeader
        language={language}
        title={t('邀请好友', 'Invite friends')}
        palette={palette}
        onBack={onBack}
      />
      <Text style={[s.hint, { color: palette.secondaryText }]}>
        {t(
          `已选 ${confirmed.length} 人，可邀请 ${availableSlots} 人`,
          `${confirmed.length} selected · ${availableSlots} spots available`,
        )}
      </Text>
      <FlashList
        data={items}
        keyExtractor={inviteRowKey}
        getItemType={inviteRowType}
        renderItem={renderItem}
        maintainVisibleContentPosition={inviteListContentPosition}
      />
      {error ? (
        <Text
          accessibilityRole="alert"
          style={[s.hint, { color: palette.rose }]}
        >
          {error}
        </Text>
      ) : null}
      <Pressable
        testID="group-invite-submit"
        accessibilityRole="button"
        accessibilityState={{ busy, disabled: !canSubmit }}
        disabled={!canSubmit}
        onPress={() => onSubmit(confirmed)}
        style={[
          s.submit,
          { backgroundColor: palette.soft, borderColor: palette.border },
          !canSubmit && s.disabled,
        ]}
      >
        {busy ? (
          <ActivityIndicator color={palette.text} />
        ) : (
          <Text style={[s.strong, { color: palette.text }]}>
            {t('确认邀请', 'Invite selected friends')}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

const InviteFriendRow = React.memo(function FriendRow({
  friend,
  language,
  palette,
  checked,
  disabled,
  onToggle,
}: {
  friend: RelationshipProfileDTO;
  language: Language;
  palette: ThemeColors;
  checked: boolean;
  disabled: boolean;
  onToggle: (id: string) => void;
}) {
  const id = friend.user.id;
  const name = displayText(
    language,
    friend.profile.nickname || friend.user.displayName,
  );
  return (
    <Pressable
      // Reset an in-progress press when this cell is recycled to another friend.
      key={id}
      testID={`group-invite-friend-${id}`}
      accessibilityRole="checkbox"
      accessibilityLabel={name}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      style={[s.row, { borderColor: palette.border }]}
      onPress={() => onToggle(id)}
    >
      <View style={[s.avatar, { backgroundColor: palette.soft }]}>
        <Text style={{ color: palette.text }}>
          {friend.profile.avatarText || name.slice(0, 1)}
        </Text>
      </View>
      <Text numberOfLines={2} style={[s.name, { color: palette.text }]}>
        {name}
      </Text>
      {checked ? <Check size={18} color={palette.text} /> : null}
    </Pressable>
  );
});

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  hint: { paddingVertical: 12 },
  row: {
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { flex: 1 },
  strong: { fontWeight: '700' },
  loading: { paddingVertical: 16 },
  submit: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  disabled: { opacity: 0.54 },
});
