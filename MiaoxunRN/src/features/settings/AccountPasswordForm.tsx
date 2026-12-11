import React, { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { appErrorText, textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import { MiaoxunApiError } from '../../services/api/http';

export function AccountPasswordForm({
  language,
  palette,
  onSubmit,
}: {
  language: Language;
  palette: ThemeColors;
  onSubmit: (currentPassword: string, newPassword: string) => Promise<void>;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const nextField = useRef<TextInput>(null);
  const repeatField = useRef<TextInput>(null);
  const submit = async () => {
    if (inFlight.current || !current || !next || !repeat) return;
    if (next !== repeat) {
      setError(
        t('两次输入的新密码不一致。', 'The new passwords do not match.'),
      );
      return;
    }
    if (
      next === current ||
      next.length < 8 ||
      !/[A-Z]/.test(next) ||
      !/[a-z]/.test(next)
    ) {
      setError(
        t(
          '请输入至少 8 位且包含大小写字母的不同密码。',
          'Choose a different password with at least 8 characters and both uppercase and lowercase letters.',
        ),
      );
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await onSubmit(current, next);
    } catch (cause) {
      setError(
        cause instanceof MiaoxunApiError &&
          cause.code === 'INVALID_ACCOUNT_PASSWORD'
          ? t('当前密码错误。', 'The current password is incorrect.')
          : appErrorText(
              language,
              cause,
              '修改密码失败，请重试。',
              'Could not change your password. Try again.',
            ),
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const fields = [
    {
      key: 'current',
      value: current,
      update: setCurrent,
      label: t('当前密码', 'Current password'),
      inputRef: undefined,
      returnKeyType: 'next' as const,
      onReturn: () => nextField.current?.focus(),
    },
    {
      key: 'next',
      value: next,
      update: setNext,
      label: t('新密码', 'New password'),
      inputRef: nextField,
      returnKeyType: 'next' as const,
      onReturn: () => repeatField.current?.focus(),
    },
    {
      key: 'repeat',
      value: repeat,
      update: setRepeat,
      label: t('再次输入新密码', 'Repeat new password'),
      inputRef: repeatField,
      returnKeyType: 'done' as const,
      onReturn: submit,
    },
  ];
  const disabled = busy || !current || !next || !repeat;
  return (
    <View style={styles.settingsInputWrap}>
      <Text style={[styles.settingHint, { color: palette.secondaryText }]}>
        {t(
          '修改后，其他设备需要重新登录。',
          'Your other devices will need to sign in again.',
        )}
      </Text>
      {fields.map(
        ({ key, value, update, label, inputRef, returnKeyType, onReturn }) => (
          <TextInput
            key={key}
            ref={inputRef}
            accessibilityLabel={label}
            placeholder={label}
            placeholderTextColor={palette.secondaryText}
            style={[
              styles.settingsInput,
              { borderColor: palette.border, color: palette.text },
            ]}
            textContentType={key === 'current' ? 'password' : 'newPassword'}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            editable={!busy}
            maxLength={128}
            value={value}
            onChangeText={update}
            returnKeyType={returnKeyType}
            submitBehavior="submit"
            onSubmitEditing={onReturn}
          />
        ),
      )}
      {error ? (
        <Text
          accessibilityRole="alert"
          style={[styles.settingHint, { color: palette.rose }]}
        >
          {error}
        </Text>
      ) : null}
      <View style={styles.settingsActionRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy, disabled }}
          disabled={disabled}
          onPress={submit}
          style={[
            styles.settingsActionButton,
            { backgroundColor: palette.mint, borderColor: palette.mint },
          ]}
        >
          <Text
            style={[
              styles.settingsActionButtonText,
              { color: palette.background },
            ]}
          >
            {busy
              ? t('保存中…', 'Saving…')
              : t('保存新密码', 'Save new password')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
