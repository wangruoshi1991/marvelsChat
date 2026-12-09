import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { notify } from '../../shared/dialog';
import { Film } from 'lucide-react-native';
import Video, { type VideoRef } from 'react-native-video';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { ChatAttachmentDTO } from '../../models/api';
import {
  downloadChatVideo,
  releaseChatVideo,
} from '../../services/api/chatAttachmentApi';
import { voiceDurationLabel } from '../../services/chatVoiceAudio';
import { createIdempotencyKey } from '../../shared/createIdempotencyKey';
import { textFor } from '../../shared/i18n';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import { ChatHeader } from '../../shared/ui';
import { ChatPageSurface } from './ChatPageSurface';
import {
  ChatAttachmentPreviewContext,
  type ChatAttachmentPreviewProps,
} from './chatAttachmentPreviewContext';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import type { GestureResponderEvent } from 'react-native';

import { useVoiceCallActivity } from '../voiceCalls/useVoiceCallActivity';
import {
  isVoiceCallActive,
  voiceCallConflictCopy,
} from '../../services/voiceCall/voiceCallResources';

export function ChatVideoMessage({
  attachment,
  token,
  palette,
  language,
  reduceMotion = true,
  standalone = true,
  focused = false,
  onLongPress,
}: {
  attachment: ChatAttachmentDTO;
  token: string;
  palette: ThemeColors;
  language: Language;
  reduceMotion?: boolean;
  standalone?: boolean;
  focused?: boolean;
  onLongPress?: (event: GestureResponderEvent) => void;
}) {
  const openPreview = useContext(ChatAttachmentPreviewContext);
  const invalidate = useRef<(() => void) | undefined>(undefined);
  useEffect(
    () => () => {
      invalidate.current?.();
      invalidate.current = undefined;
    },
    [attachment.id, token],
  );
  const t = (zh: string, en: string) => textFor(language, zh, en);
  return (
    <Pressable
      testID="chat-video-attachment"
      accessibilityRole="button"
      accessibilityLabel={t('打开视频', 'Open video')}
      onPress={() => {
        if (isVoiceCallActive()) {
          notify(
            t('正在语音通话', 'Voice call in progress'),
            t(...voiceCallConflictCopy.playback),
          );
          return;
        }
        const close = openPreview?.({
          attachment,
          token,
          palette,
          language,
          reduceMotion,
        });
        if (close) invalidate.current = close;
      }}
      onLongPress={onLongPress}
      style={[
        styles.tile,
        standalone && [
          styles.standalone,
          {
            backgroundColor: palette.soft,
            borderColor: focused ? palette.mint : palette.border,
          },
        ],
      ]}
    >
      <Film size={21} color={palette.mint} />
      <Text numberOfLines={1} style={[styles.name, { color: palette.text }]}>
        {attachment.filename}
      </Text>
      <Text style={{ color: palette.secondaryText }}>
        {voiceDurationLabel(attachment.durationMs ?? 0)}
      </Text>
    </Pressable>
  );
}

export function ChatVideoPreviewScreen({
  attachment,
  token,
  palette,
  language,
  reduceMotion,
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
}: ChatAttachmentPreviewProps) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const callActive = useVoiceCallActivity();
  const player = useRef<VideoRef>(null);
  const fullscreen = useRef(false);
  const closeAfterFullscreen = useRef(false);
  const exiting = useRef(false);
  const pop = useCallback(() => {
    if (!navigation.isFocused() || exiting.current) return;
    exiting.current = true;
    navigation.goBack();
  }, [navigation]);
  const close = useCallback(
    (force = false) => {
      if (exiting.current || closeAfterFullscreen.current) return;
      if (force) player.current?.pause();
      else if (callOwnsBack || !navigation.isFocused()) return;
      if (fullscreen.current && player.current) {
        if (!force || Platform.OS === 'android') {
          // ExoPlayer's separate Dialog must return its view before pop.
          closeAfterFullscreen.current = force;
          player.current.dismissFullscreenPlayer();
          return;
        }
        // The native stack dismisses the iOS route and its presented player together.
      }
      pop();
    },
    [callOwnsBack, navigation, pop],
  );
  usePreventRemove(true, ({ data }) => {
    if (exiting.current || allowRemoval() || data.action.type === 'RESET') {
      if (!exiting.current) {
        player.current?.pause();
        if (Platform.OS === 'android' && fullscreen.current)
          player.current?.dismissFullscreenPlayer();
        exiting.current = true;
      }
      navigation.dispatch(data.action);
    } else {
      close();
    }
  });
  useAndroidEscape(focused && !callOwnsBack, () => close());
  useEffect(() => {
    if (callActive) close(true);
  }, [callActive, close]);
  const { id: attachmentId } = attachment;
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<{ uri?: string; error?: boolean }>({});
  const source = useMemo(
    () => (status.uri ? { uri: status.uri } : undefined),
    [status.uri],
  );
  useLayoutEffect(() => {
    const video = player.current;
    return () => {
      if (Platform.OS === 'android' && fullscreen.current)
        video?.dismissFullscreenPlayer();
    };
  }, [source]);
  const t = (zh: string, en: string) => textFor(language, zh, en);
  useEffect(() => {
    if (isVoiceCallActive() || exiting.current) return;
    let current = true;
    const key = createIdempotencyKey();
    setStatus({});
    downloadChatVideo(attachmentId, token, key)
      .then(uri => {
        if (current && !exiting.current && !closeAfterFullscreen.current)
          setStatus({ uri });
      })
      .catch(() => {
        if (current && !exiting.current && !closeAfterFullscreen.current)
          setStatus({ error: true });
      });
    return () => {
      current = false;
      releaseChatVideo(key);
    };
  }, [attachmentId, retry, token]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'background') close(true);
    });
    return () => listener.remove();
  }, [close]);
  return (
    <SafeAreaProvider>
      <ChatPageSurface
        backgroundColor={palette.background}
        onBack={() => close()}
        backGestureEnabled={focused && !callOwnsBack}
        reduceMotion={reduceMotion}
      >
        <ChatHeader
          title={attachment.filename}
          language={language}
          palette={palette}
          onBack={() => close()}
          backTestID="close-chat-video"
        />
        <View style={styles.stage}>
          {status.error ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (!exiting.current && !isVoiceCallActive())
                  setRetry(value => value + 1);
              }}
              style={styles.retry}
            >
              <Text style={{ color: palette.rose }}>
                {t(
                  '视频读取失败，点按重试',
                  'Could not open video. Tap to retry.',
                )}
              </Text>
            </Pressable>
          ) : source ? (
            <Video
              ref={player}
              testID="chat-video-player"
              style={styles.player}
              source={source}
              controls
              resizeMode="contain"
              paused
              playInBackground={false}
              playWhenInactive={false}
              onFullscreenPlayerWillPresent={() => {
                fullscreen.current = true;
              }}
              onFullscreenPlayerDidDismiss={() => {
                fullscreen.current = false;
                if (closeAfterFullscreen.current) pop();
              }}
              onError={() => {
                if (!exiting.current && !closeAfterFullscreen.current)
                  setStatus({ error: true });
              }}
            />
          ) : (
            <ActivityIndicator
              color={palette.mint}
              accessibilityLabel={t('正在加载视频', 'Loading video')}
            />
          )}
        </View>
      </ChatPageSurface>
      {focused && !callActive ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  tile: {
    minHeight: 48,
    maxWidth: '100%',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  standalone: { borderRadius: 14, paddingHorizontal: 12, borderWidth: 1 },
  name: { flexShrink: 1, fontSize: 14 },
  stage: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  player: { width: '100%', height: '80%' },
  retry: { minHeight: 44, justifyContent: 'center' },
});
