import React from 'react';
import {
  GestureResponderEvent,
  type ViewStyle,
  Pressable,
  Text,
  View,
} from 'react-native';
import { textFor } from '../../../shared/i18n';
import { ThemeColors } from '../../../shared/theme';
import type { Language } from '../../../models/language';
import { composerStyles as accessStyles } from './chatComposerStyles';

const quickCommandLongPressMs = 450;

export function ChatQuickCommandRow({
  quickCommands,
  language,
  palette,
  inputBorder,
  xunScrollStyle,
  onQuickCommand,
}: {
  quickCommands: string[];
  language: Language;
  palette: ThemeColors;
  inputBorder: string;
  xunScrollStyle: ViewStyle | false;
  onQuickCommand?: (command: string) => void;
}) {
  const [offset, setOffset] = React.useState(0);
  const [viewportWidth, setViewportWidth] = React.useState(0);
  const [contentWidth, setContentWidth] = React.useState(0);
  const dragged = React.useRef(false);
  const touchStart = React.useRef({ x: 0, y: 0 });
  const dragStartOffset = React.useRef(0);
  const responderActive = React.useRef(false);
  const pressStart = React.useRef({ x: 0, y: 0 });
  const pressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (pressTimer.current) clearTimeout(pressTimer.current);
    },
    [],
  );

  return (
    <View
      testID="chat-quick-commands"
      onStartShouldSetResponderCapture={(event: GestureResponderEvent) => {
        dragged.current = false;
        responderActive.current = false;
        touchStart.current = {
          x: event.nativeEvent.pageX,
          y: event.nativeEvent.pageY,
        };
        return false;
      }}
      onMoveShouldSetResponderCapture={(event: GestureResponderEvent) => {
        const dx = event.nativeEvent.pageX - touchStart.current.x;
        const dy = event.nativeEvent.pageY - touchStart.current.y;
        const horizontal =
          Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy) * 1.25;
        if (horizontal) {
          dragged.current = true;
          responderActive.current = true;
        }
        return horizontal;
      }}
      onResponderGrant={() => {
        responderActive.current = true;
        dragStartOffset.current = offset;
      }}
      onResponderMove={(event: GestureResponderEvent) => {
        if (!responderActive.current) return;
        const dx = event.nativeEvent.pageX - touchStart.current.x;
        const maxOffset = Math.max(0, contentWidth - viewportWidth);
        setOffset(
          Math.min(maxOffset, Math.max(0, dragStartOffset.current - dx)),
        );
      }}
      onResponderRelease={() => {
        responderActive.current = false;
      }}
      onResponderTerminate={() => {
        responderActive.current = false;
      }}
      onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
      style={[accessStyles.quickCommandScroll, xunScrollStyle]}
    >
      <View
        onLayout={event => setContentWidth(event.nativeEvent.layout.width)}
        style={[
          accessStyles.quickCommands,
          { transform: [{ translateX: -offset }] },
        ]}
      >
        {[...new Set(quickCommands)].map(command => (
          <Pressable
            key={command}
            accessibilityRole="button"
            accessibilityLabel={textFor(
              language,
              `使用快捷指令：${command}`,
              `Use quick command: ${command}`,
            )}
            onPress={() => {
              if (!dragged.current) onQuickCommand?.(command);
            }}
            onPressIn={event => {
              dragged.current = false;
              pressStart.current = {
                x: event.nativeEvent.pageX,
                y: event.nativeEvent.pageY,
              };
              if (pressTimer.current) clearTimeout(pressTimer.current);
              pressTimer.current = setTimeout(() => {
                dragged.current = true;
              }, quickCommandLongPressMs);
            }}
            onPressMove={event => {
              const dx = event.nativeEvent.pageX - pressStart.current.x;
              const dy = event.nativeEvent.pageY - pressStart.current.y;
              if (Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                dragged.current = true;
                if (pressTimer.current) {
                  clearTimeout(pressTimer.current);
                  pressTimer.current = null;
                }
              }
            }}
            onPressOut={() => {
              if (pressTimer.current) {
                clearTimeout(pressTimer.current);
                pressTimer.current = null;
              }
            }}
            style={({ pressed }) => [
              accessStyles.quickCommand,
              {
                backgroundColor: palette.surface,
                borderColor: inputBorder,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Text style={{ color: palette.text }}>{command}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
