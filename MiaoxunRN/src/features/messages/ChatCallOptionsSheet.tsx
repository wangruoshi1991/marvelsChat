import React, { useRef } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Phone, Video } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { textFor } from '../../shared/i18n';
import { Sheet } from '../../shared/overlay/OverlayHost';
import type { ThemeColors } from '../../shared/theme';
import { fontSizes, sheetBackdropColor } from '../../shared/theme/tokens';
import type { Language } from '../session/sessionTypes';

export function ChatCallOptionsSheet({
  palette,
  language,
  reduceMotion,
  voiceUnavailableReason,
  onClose,
  onDismiss,
  onStartVoiceCall,
}: {
  palette: ThemeColors;
  language: Language;
  reduceMotion: boolean;
  voiceUnavailableReason?: string;
  onClose: () => void;
  onDismiss: () => void;
  onStartVoiceCall?: () => void;
}) {
  const titleRef = useRef<Text>(null);
  const started = useRef(false);
  const title = textFor(language, '选择通话方式', 'Choose call type');
  const cancel = textFor(language, '取消', 'Cancel');
  const options = [
    {
      id: onStartVoiceCall
        ? 'chat-start-voice-call'
        : 'chat-voice-call-unavailable',
      label: textFor(language, '语音通话', 'Voice call'),
      detail: onStartVoiceCall ? undefined : voiceUnavailableReason,
      Icon: Phone,
      onPress: onStartVoiceCall
        ? () => {
            if (started.current) return;
            started.current = true;
            onStartVoiceCall();
          }
        : undefined,
    },
    {
      id: 'chat-video-call-unavailable',
      label: textFor(language, '视频通话', 'Video call'),
      detail: textFor(language, '暂未开放', 'Not yet available'),
      Icon: Video,
    },
  ];

  return (
    <Sheet
      id="chat-call-options"
      enterDuration={reduceMotion ? 0 : 180}
      exitDuration={0}
      onRequestClose={onClose}
      onDismiss={() => {
        if (!started.current) onDismiss();
      }}
      onShow={() => {
        if (titleRef.current)
          AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
      }}
    >
      <SafeAreaView edges={['bottom']} style={styles.overlay}>
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          style={[StyleSheet.absoluteFill, styles.backdrop]}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          testID="chat-call-options"
          onAccessibilityEscape={onClose}
          style={[styles.panel, { backgroundColor: palette.surface }]}
        >
          <Text
            ref={titleRef}
            accessibilityRole="header"
            style={[styles.title, { color: palette.text }]}
          >
            {title}
          </Text>
          {options.map(({ id, label, detail, Icon, onPress }) => (
            <Pressable
              key={id}
              testID={id}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint={detail}
              accessibilityState={{ disabled: !onPress }}
              disabled={!onPress}
              onPress={onPress}
              style={({ pressed }) => [
                styles.row,
                { borderTopColor: palette.border },
                pressed && { backgroundColor: palette.soft },
              ]}
            >
              <Icon
                accessible={false}
                color={onPress ? palette.text : palette.secondaryText}
                size={22}
                strokeWidth={1.7}
              />
              <View style={styles.copy}>
                <Text style={[styles.label, { color: palette.text }]}>
                  {label}
                </Text>
                {detail ? (
                  <Text
                    style={[styles.detail, { color: palette.secondaryText }]}
                  >
                    {detail}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))}
          <Pressable
            testID="chat-call-options-cancel"
            accessibilityRole="button"
            onPress={onClose}
            style={[styles.cancel, { borderTopColor: palette.border }]}
          >
            <Text style={[styles.label, { color: palette.text }]}>
              {cancel}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', padding: 12 },
  backdrop: { backgroundColor: sheetBackdropColor },
  panel: { borderRadius: 18, overflow: 'hidden' },
  title: {
    fontSize: fontSizes.size18,
    fontWeight: '700',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  copy: { flex: 1, gap: 3 },
  label: { fontSize: fontSizes.size16 },
  detail: { fontSize: fontSizes.size13 },
  cancel: {
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
    paddingVertical: 10,
  },
});
