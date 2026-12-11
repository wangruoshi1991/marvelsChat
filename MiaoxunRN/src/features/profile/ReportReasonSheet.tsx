import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReportReason } from '../../services/api/reportApi';
import { appErrorText, textFor } from '../../shared/i18n';
import { Sheet } from '../../shared/overlay/OverlayHost';
import { SettingsLinkRow, SettingsSection } from '../../shared/settingsUi';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

const reasons = [
  { value: 'spam', zh: '垃圾信息', en: 'Spam' },
  { value: 'harassment', zh: '骚扰', en: 'Harassment' },
  { value: 'other', zh: '其他', en: 'Other' },
] as const;

export function ReportReasonSheet({
  language,
  palette,
  onClose,
  onSubmit,
}: {
  language: Language;
  palette: ThemeColors;
  onClose: () => void;
  onSubmit: (reason: ReportReason) => Promise<void>;
}) {
  const submissionInFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => {
    if (!submissionInFlight.current) onClose();
  };
  const submit = async (reason: ReportReason) => {
    if (submissionInFlight.current) return;
    submissionInFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await onSubmit(reason);
      onClose();
    } catch (submissionError) {
      setError(
        appErrorText(language, submissionError, '举报失败', 'Could not report'),
      );
    } finally {
      submissionInFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet enterDuration={0} exitDuration={0} onRequestClose={close}>
      <SafeAreaView edges={['bottom']} style={sheetStyles.overlay}>
        <Pressable
          accessible={false}
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <View accessibilityViewIsModal onAccessibilityEscape={close}>
          <SettingsSection
            title={textFor(language, '选择举报原因', 'Report reason')}
            palette={palette}
          >
            {reasons.map(({ value, zh, en }) => (
              <SettingsLinkRow
                key={value}
                title={textFor(language, zh, en)}
                palette={palette}
                disabled={busy}
                onPress={() => submit(value)}
              />
            ))}
            {busy ? <ActivityIndicator color={palette.text} /> : null}
            {error ? (
              <Text accessibilityRole="alert" style={{ color: palette.rose }}>
                {error}
              </Text>
            ) : null}
            <SettingsLinkRow
              title={textFor(language, '取消', 'Cancel')}
              palette={palette}
              disabled={busy}
              onPress={close}
            />
          </SettingsSection>
        </View>
      </SafeAreaView>
    </Sheet>
  );
}

const sheetStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
});
