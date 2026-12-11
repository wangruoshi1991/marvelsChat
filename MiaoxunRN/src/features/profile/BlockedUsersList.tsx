import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { socialApi } from '../../services/api/socialApi';
import { confirm } from '../../shared/dialog';
import { appErrorText, textFor } from '../../shared/i18n';
import { SettingsLinkRow, SettingsSection } from '../../shared/settingsUi';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

type BlockedUser = { id: string; nickname: string };

export function BlockedUsersList({
  language,
  palette,
  token,
}: {
  language: Language;
  palette: ThemeColors;
  token: string;
}) {
  const [users, setUsers] = useState<BlockedUser[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const generation = useRef(0);
  const load = useCallback(
    async (before?: string) => {
      if (pending.current) return;
      pending.current = true;
      const requestGeneration = generation.current;
      setBusy(true);
      setError(null);
      try {
        const page = await socialApi.blockedUsers(token, before);
        if (generation.current !== requestGeneration) return;
        setUsers(current =>
          before ? [...current, ...page.items] : page.items,
        );
        setNextCursor(page.nextCursor);
      } catch (requestError) {
        if (generation.current === requestGeneration) setError(requestError);
      } finally {
        if (generation.current === requestGeneration) {
          pending.current = false;
          setBusy(false);
        }
      }
    },
    [token],
  );
  useEffect(() => {
    setUsers([]);
    setNextCursor(null);
    load();
    return () => {
      generation.current += 1;
      pending.current = false;
    };
  }, [load]);

  const release = async ({ id, nickname }: BlockedUser) => {
    if (pending.current) return;
    pending.current = true;
    const requestGeneration = generation.current;
    setBusy(true);
    setError(null);
    try {
      const approved = await confirm({
        title: textFor(language, '解除屏蔽', 'Unblock'),
        message: textFor(
          language,
          `解除对 ${nickname} 的屏蔽？`,
          `Unblock ${nickname}?`,
        ),
        cancel: { text: textFor(language, '取消', 'Cancel') },
        accept: { text: textFor(language, '解除', 'Unblock') },
      });
      if (!approved || generation.current !== requestGeneration) return;
      await socialApi.setBlockedUser(id, false, token);
      if (generation.current === requestGeneration)
        setUsers(current => current.filter(user => user.id !== id));
    } catch (requestError) {
      if (generation.current === requestGeneration) setError(requestError);
    } finally {
      if (generation.current === requestGeneration) {
        pending.current = false;
        setBusy(false);
      }
    }
  };

  return (
    <SettingsSection palette={palette}>
      {users.map(user => (
        <SettingsLinkRow
          key={user.id}
          palette={palette}
          title={user.nickname}
          value={textFor(language, '解除屏蔽', 'Unblock')}
          disabled={busy}
          onPress={() => release(user)}
        />
      ))}
      {nextCursor ? (
        <SettingsLinkRow
          palette={palette}
          title={textFor(language, '加载更多', 'Load more')}
          disabled={busy}
          onPress={() => load(nextCursor)}
        />
      ) : null}
      {busy ? <ActivityIndicator color={palette.text} /> : null}
      {error ? (
        <SettingsLinkRow
          palette={palette}
          title={textFor(language, '重试', 'Retry')}
          description={appErrorText(
            language,
            error,
            '屏蔽名单操作失败',
            'Could not update blocked users',
          )}
          onPress={() => load()}
        />
      ) : null}
      {!busy && !error && !users.length ? (
        <Text style={{ color: palette.secondaryText }}>
          {textFor(language, '暂无已屏蔽用户', 'No blocked users')}
        </Text>
      ) : null}
    </SettingsSection>
  );
}
