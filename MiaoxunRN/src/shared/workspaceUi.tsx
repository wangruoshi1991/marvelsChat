import React from 'react';
import {
  AccessibilityState,
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { Palette } from './theme';
import {
  isV6Scheme,
  isXunScheme,
  workspaceTokens,
  type ThemeScheme,
} from './theme/tokens';
import { isV6Palette, v6Colors } from './v6Palette';
import { isXunPalette } from './xunPalette';

export { workspaceTokens } from './theme/tokens';

export type WorkspaceButtonProps = {
  palette: Palette;
  scheme?: ThemeScheme;
  label: string;
  onPress?: () => void;
  buttonRef?: React.Ref<View>;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: Pick<AccessibilityState, 'expanded' | 'selected'>;
  testID?: string;
  icon?: React.ReactNode;
  iconOnly?: boolean;
  labelStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
};

export function WorkspaceButton({
  palette,
  scheme,
  label,
  onPress,
  buttonRef,
  variant = 'primary',
  disabled = false,
  busy = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  testID,
  icon,
  iconOnly = false,
  labelStyle,
  style,
}: WorkspaceButtonProps) {
  const unavailable = disabled || busy || !onPress;
  const xun = scheme ? isXunScheme(scheme) : isXunPalette(palette);
  const v6 = scheme ? isV6Scheme(scheme) : isV6Palette(palette);
  const primaryBackground = v6 || xun ? palette.mint : palette.text;
  const foreground =
    variant === 'primary'
      ? v6 || xun
        ? v6Colors.onAccent
        : palette.surface
      : palette.text;
  return (
    <Pressable
      ref={buttonRef}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        ...accessibilityState,
        disabled: unavailable,
        busy,
      }}
      disabled={unavailable}
      onPress={
        onPress
          ? () => {
              if (!unavailable) onPress();
            }
          : undefined
      }
      style={({ pressed }) => [
        workspaceStyles.button,
        xun && {
          borderRadius: 12,
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: palette.border,
        },
        {
          backgroundColor:
            variant === 'primary'
              ? primaryBackground
              : variant === 'secondary'
              ? xun
                ? palette.surface
                : palette.soft
              : 'transparent',
        },
        style,
        unavailable && workspaceStyles.disabled,
        pressed && !unavailable && workspaceStyles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator accessible={false} size="small" color={foreground} />
      ) : icon ? (
        <View accessible={false}>{icon}</View>
      ) : null}
      {!iconOnly ? (
        <Text
          style={[
            workspaceStyles.buttonLabel,
            { color: foreground },
            labelStyle,
          ]}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function WorkspaceState({
  palette,
  title,
  description,
  tone = 'neutral',
  busy = false,
  onRetry,
  retryLabel = '重试',
}: {
  palette: Palette;
  title: string;
  description?: string;
  tone?: 'neutral' | 'error';
  busy?: boolean;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <View style={workspaceStyles.state}>
      <View style={workspaceStyles.stateHeading}>
        {busy ? (
          <ActivityIndicator accessible={false} color={palette.text} />
        ) : null}
        <Text
          accessibilityRole={tone === 'error' ? 'alert' : undefined}
          accessibilityLiveRegion="polite"
          accessibilityState={{ busy }}
          style={[
            workspaceStyles.stateTitle,
            { color: tone === 'error' ? palette.rose : palette.secondaryText },
          ]}
        >
          {title}
        </Text>
      </View>
      {description ? (
        <Text
          style={[
            workspaceTokens.typography.caption,
            { color: palette.secondaryText },
          ]}
        >
          {description}
        </Text>
      ) : null}
      {onRetry ? (
        <WorkspaceButton
          palette={palette}
          label={retryLabel}
          onPress={onRetry}
          variant="secondary"
          busy={busy}
          style={workspaceStyles.stateAction}
        />
      ) : null}
    </View>
  );
}

export function WorkspacePanel({
  palette,
  scheme,
  children,
  style,
  testID,
}: {
  palette: Palette;
  scheme?: ThemeScheme;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const xun = scheme ? isXunScheme(scheme) : isXunPalette(palette);
  return (
    <View
      testID={testID}
      style={[
        workspaceStyles.panel,
        xun && workspaceStyles.panelXun,
        { backgroundColor: palette.surface, borderColor: palette.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export const workspaceStyles = StyleSheet.create({
  content: {
    paddingHorizontal: workspaceTokens.space.md,
    paddingVertical: workspaceTokens.space.lg,
    gap: workspaceTokens.space.sm,
  },
  button: {
    minHeight: workspaceTokens.minTouch,
    minWidth: workspaceTokens.minTouch,
    paddingHorizontal: workspaceTokens.space.md,
    paddingVertical: workspaceTokens.space.sm,
    borderRadius: workspaceTokens.radius.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: workspaceTokens.space.sm,
  },
  buttonLabel: { ...workspaceTokens.typography.title, flexShrink: 1 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.7 },
  panel: {
    padding: workspaceTokens.space.md,
    borderWidth: 1,
    borderRadius: workspaceTokens.radius.panel,
    gap: workspaceTokens.space.sm,
  },
  panelXun: { borderRadius: 23, paddingHorizontal: 17, paddingVertical: 20 },
  input: {
    ...workspaceTokens.typography.body,
    minHeight: workspaceTokens.minTouch,
    padding: workspaceTokens.space.md,
    borderWidth: 1,
    borderRadius: workspaceTokens.radius.control,
  },
  state: {
    paddingVertical: workspaceTokens.space.sm,
    gap: workspaceTokens.space.sm,
  },
  stateHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: workspaceTokens.space.sm,
  },
  stateTitle: { ...workspaceTokens.typography.body, flexShrink: 1 },
  stateAction: { alignSelf: 'flex-start' },
});
