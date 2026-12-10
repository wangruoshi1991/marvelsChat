import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PublicProfileDTO } from '../../models/api';
import { apiClient, MiaoxunApiError } from '../../services/apiClient';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { fontSizes } from '../../shared/theme/tokens';
import { ChatHeader } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { WorkspaceButton } from '../../shared/workspaceUi';
import type { Language } from '../session/sessionTypes';

export function AddFriendScreen({
  active,
  language,
  palette,
  token,
  onBack,
  onOpenProfile,
  voiceCallOverlay,
}: {
  active: boolean;
  language: Language;
  palette: ThemeColors;
  token: string;
  onBack: () => void;
  onOpenProfile: (profile: PublicProfileDTO) => void;
  voiceCallOverlay?: React.ReactNode;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const isCurrent = useCurrentScope(active && token);
  const label = textFor(language, '好友号', 'Friend code');
  const searchLabel = textFor(language, '查找朋友', 'Find friend');

  useEffect(() => {
    setBusy(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [active, token]);

  const updateCode = (value: string) => {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setError('');
    setCode(value);
  };

  const search = async () => {
    if (!active || request.current || !isCurrent()) return;
    const friendCode = code.replace(/\s/g, '');
    if (!/^[0-9]{16}$/.test(friendCode)) {
      setError(
        textFor(
          language,
          '请输入完整的 16 位数字好友号。',
          'Enter all 16 digits of the friend code.',
        ),
      );
      return;
    }
    const pending = new AbortController();
    request.current = pending;
    setError('');
    setBusy(true);
    Keyboard.dismiss();
    try {
      const profile = await apiClient.profileByFriendCode(
        friendCode,
        token,
        pending.signal,
      );
      if (!isCurrent() || request.current !== pending) return;
      if (!profile) {
        setError(
          textFor(
            language,
            '未找到可添加的用户，请核对好友号。',
            'No available user found. Check the friend code.',
          ),
        );
        return;
      }
      onOpenProfile(profile);
    } catch (issue) {
      if (!isCurrent() || request.current !== pending) return;
      setError(
        issue instanceof MiaoxunApiError && issue.status === 429
          ? textFor(
              language,
              '查找过于频繁，请稍后再试。',
              'Too many searches. Try again later.',
            )
          : textFor(
              language,
              '暂时无法查找，请稍后再试。',
              'Search is unavailable. Try again later.',
            ),
      );
    } finally {
      if (isCurrent() && request.current === pending) {
        request.current = null;
        setBusy(false);
      }
    }
  };

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: palette.background }]}>
      <ChatHeader
        palette={palette}
        language={language}
        title={textFor(language, '添加朋友', 'Add friends')}
        onBack={onBack}
      />
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[s.label, { color: palette.text }]}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          value={code}
          onChangeText={updateCode}
          onSubmitEditing={search}
          inputMode="numeric"
          keyboardType="number-pad"
          autoCorrect={false}
          returnKeyType="search"
          placeholder={textFor(
            language,
            '输入 16 位数字好友号',
            'Enter a 16-digit friend code',
          )}
          placeholderTextColor={palette.secondaryText}
          style={[
            s.input,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              color: palette.text,
            },
          ]}
        />
        <WorkspaceButton
          palette={palette}
          label={
            busy ? textFor(language, '正在查找…', 'Searching…') : searchLabel
          }
          onPress={search}
          busy={busy}
          disabled={!code.trim()}
        />
        {error ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[s.error, { color: palette.text }]}
          >
            {error}
          </Text>
        ) : null}
      </ScrollView>
      {voiceCallOverlay}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 12 },
  label: { fontSize: fontSizes.size15, fontWeight: '600' },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: fontSizes.size16,
  },
  error: { fontSize: fontSizes.size14 },
});
