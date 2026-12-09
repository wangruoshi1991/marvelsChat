import React, { useRef } from 'react';
import {
  GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Pause, Play, RotateCcw } from 'lucide-react-native';
import type { ChatAttachmentDTO } from '../../models/api';
import { voiceDurationLabel } from '../../services/chatVoiceAudio';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import type { AIAssistPoint } from '../assist/aiAssistTypes';
import { chatLayoutStyles } from './chatLayoutStyles';
import { chatMessageToolsPressProps } from './chatMessageTools';
import type { MeasureMessageMenuSource } from './messageMenuGeometry';
import { useVoicePlayback } from './useVoicePlayback';
import { VoiceSeekTrack } from './VoiceSeekTrack';

import {
  isVoiceCallActive,
  voiceCallConflictCopy,
} from '../../services/voiceCall/voiceCallResources';

const elapsedLabel = (milliseconds: number) => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};

export function ChatVoiceMessage({
  attachment,
  token,
  palette,
  language,
  onActionMessage,
  standalone = true,
  focused = false,
  bubbleBackground = palette.soft,
  onOpenMessageActions,
}: {
  attachment: ChatAttachmentDTO;
  token: string;
  palette: ThemeColors;
  language: Language;
  onActionMessage: (message: string) => void;
  standalone?: boolean;
  focused?: boolean;
  bubbleBackground?: string;
  onOpenMessageActions?: (
    event?: GestureResponderEvent,
    attachmentId?: string,
    measureSource?: MeasureMessageMenuSource,
    point?: AIAssistPoint,
  ) => void;
}) {
  const bubble = useRef<View>(null);
  const playback = useVoicePlayback(attachment, token, onActionMessage);
  const largeText = useWindowDimensions().fontScale >= 1.6;
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const {
    phase,
    positionMs,
    waveform,
    changing,
    toggle,
    rate,
    cycleRate,
    canSeek,
    seekToFraction,
  } = playback;
  const durationMs = attachment.durationMs ?? playback.durationMs;
  const playerDurationMs = playback.durationMs || durationMs;
  const elapsedMs =
    durationMs > 0 ? Math.min(positionMs, durationMs) : positionMs;
  const seconds = Math.max(1, Math.ceil(durationMs / 1000));
  const playing = phase === 'playing';
  const paused = phase === 'paused';
  const loading = phase === 'loading';
  const failed = phase === 'failed';
  const label = loading
    ? t('取消加载语音', 'Cancel loading voice message')
    : playing
    ? t('暂停语音播放', 'Pause voice playback')
    : paused
    ? t('继续播放语音', 'Resume voice playback')
    : failed
    ? t('重试播放语音', 'Retry voice playback')
    : t(
        '播放语音，' + seconds + ' 秒',
        'Play voice message, ' + seconds + ' seconds',
      );
  const status = loading
    ? t('加载中', 'Loading')
    : paused
    ? t('已暂停', 'Paused')
    : failed
    ? t('点按重试', 'Tap to retry')
    : playing
    ? t('播放中', 'Playing')
    : null;
  const measureBubble: MeasureMessageMenuSource = report => {
    const view = bubble.current;
    if (!view) {
      report(null);
      return;
    }
    view.measureInWindow((x, y, width, height) => {
      report(
        bubble.current === view && width > 0 && height > 0
          ? { x, y, width, height }
          : null,
      );
    });
  };
  const openTools = onOpenMessageActions
    ? (event?: GestureResponderEvent) =>
        onOpenMessageActions(event, attachment.id, measureBubble)
    : undefined;
  const toolsPressProps =
    openTools && chatMessageToolsPressProps(language, openTools);
  const playVoice = () => {
    if (changing) return;
    if (isVoiceCallActive())
      onActionMessage(t(...voiceCallConflictCopy.playback));
    else toggle();
  };
  return (
    <Pressable
      ref={bubble}
      accessible={false}
      focusable={false}
      collapsable={false}
      testID="chat-voice-bubble"
      delayLongPress={toolsPressProps?.delayLongPress}
      onLongPress={toolsPressProps?.onLongPress}
      onPress={toolsPressProps ? playVoice : undefined}
      style={[
        s.bubble,
        largeText && s.bubbleLargeText,
        standalone && [
          chatLayoutStyles.messageBubble,
          s.standalone,
          {
            backgroundColor: bubbleBackground,
            borderColor: focused ? palette.mint : palette.border,
          },
        ],
      ]}
    >
      <View style={s.controls}>
        <Pressable
          {...toolsPressProps}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={
            onOpenMessageActions
              ? t('长按打开妙讯工具', 'Touch and hold for Miaoxun tools')
              : undefined
          }
          accessibilityState={{
            selected: playing,
            busy: loading || changing,
            disabled: changing,
          }}
          accessibilityValue={
            playing || paused
              ? {
                  text:
                    elapsedLabel(elapsedMs) +
                    ' / ' +
                    voiceDurationLabel(durationMs),
                }
              : undefined
          }
          testID="chat-attachment-audio"
          disabled={changing}
          onPress={playVoice}
          style={({ pressed }) => [s.playTarget, pressed && s.pressed]}
        >
          <View
            style={[
              s.playButton,
              { backgroundColor: failed ? palette.rose : palette.mint },
            ]}
            pointerEvents="none"
          >
            {failed ? (
              <RotateCcw color={palette.surface} size={18} />
            ) : playing ? (
              <Pause color={palette.surface} fill={palette.surface} size={18} />
            ) : (
              <Play color={palette.surface} fill={palette.surface} size={18} />
            )}
          </View>
        </Pressable>
        <VoiceSeekTrack
          key={token + ':' + attachment.id}
          canSeek={canSeek}
          durationMs={playerDurationMs}
          positionMs={positionMs}
          waveform={waveform}
          palette={palette}
          language={language}
          durationLabel={voiceDurationLabel(durationMs)}
          showElapsed={playing || paused}
          largeText={largeText}
          onSeek={seekToFraction}
          onLongPress={
            onOpenMessageActions
              ? point => {
                  if (point)
                    onOpenMessageActions(
                      undefined,
                      attachment.id,
                      measureBubble,
                      point,
                    );
                  else openTools?.();
                }
              : undefined
          }
        />
        <Pressable
          {...toolsPressProps}
          testID="chat-voice-rate"
          accessibilityRole="button"
          accessibilityLabel={t('语音播放速度', 'Voice playback speed')}
          accessibilityValue={{ text: `${rate}×` }}
          accessibilityHint={
            canSeek
              ? t(
                  '切换一倍、一点五倍或两倍速度',
                  'Cycle through 1, 1.5 or 2 times speed',
                )
              : t('播放后可调整速度', 'Start playback to adjust speed')
          }
          accessibilityState={{ disabled: !canSeek, busy: changing }}
          disabled={!canSeek}
          onPress={() => {
            cycleRate();
          }}
          style={[s.rateTarget, largeText && s.rateTargetLargeText]}
        >
          <Text
            numberOfLines={1}
            style={[
              s.rate,
              { color: canSeek ? palette.text : palette.secondaryText },
            ]}
          >
            {rate}×
          </Text>
        </Pressable>
      </View>
      <View style={[s.statusTarget, largeText && s.statusTargetLargeText]}>
        <Text
          numberOfLines={1}
          style={[
            s.status,
            { color: failed ? palette.rose : palette.secondaryText },
          ]}
        >
          {status ?? ' '}
        </Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  bubble: {
    alignSelf: 'flex-start',
    minHeight: 64,
    width: 224,
    maxWidth: '100%',
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  bubbleLargeText: { width: 310 },
  standalone: { paddingHorizontal: 10 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  playTarget: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.72 },
  playButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateTarget: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateTargetLargeText: { width: 76 },
  rate: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  statusTarget: {
    alignSelf: 'stretch',
    paddingLeft: 48,
    paddingRight: 44,
    paddingTop: 2,
  },
  statusTargetLargeText: { paddingRight: 0 },
  status: { fontSize: 10 },
});
