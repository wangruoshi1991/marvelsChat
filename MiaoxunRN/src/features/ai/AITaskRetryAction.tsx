import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { workspaceStyles } from '../../shared/workspaceUi';
import type { Language } from '../session/sessionTypes';

export function AITaskRetryAction({
  taskId,
  language,
  palette,
  busy,
  disabled,
  error,
  onRetry,
}: {
  taskId: string;
  language: Language;
  palette: ThemeColors;
  busy: boolean;
  disabled: boolean;
  error?: string;
  onRetry: () => void;
}) {
  const label = busy
    ? textFor(language, '正在重试…', 'Retrying…')
    : textFor(language, '重试', 'Retry');
  return (
    <View>
      <Pressable
        testID={`ai-task-retry-${taskId}`}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={event => {
          event?.stopPropagation();
          if (!disabled) onRetry();
        }}
        style={({ pressed }) => [
          workspaceStyles.button,
          { backgroundColor: palette.soft },
          disabled && workspaceStyles.disabled,
          pressed && workspaceStyles.pressed,
        ]}
      >
        <Text style={[workspaceStyles.buttonLabel, { color: palette.text }]}>
          {label}
        </Text>
      </Pressable>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: palette.rose }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
