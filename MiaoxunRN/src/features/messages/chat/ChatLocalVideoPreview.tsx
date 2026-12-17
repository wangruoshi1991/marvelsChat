import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, Pressable, Text, type ViewStyle } from 'react-native';
import { Play } from 'lucide-react-native';
import Video, { type VideoRef } from 'react-native-video';
import {
  isVoiceCallActive,
  voiceCallConflictCopy,
} from '../../../services/voiceCall/voiceCallResources';
import { textFor } from '../../../shared/i18n';
import type { ThemeColors } from '../../../shared/theme';
import type { Language } from '../../../models/language';
import { useVoiceCallActivity } from '../../voiceCalls';
import { reviewStyles as s } from './chatAttachmentReviewStyles';

export function LocalVideoPreview({
  videoStyle,
  uri,
  locked,
  palette,
  language,
}: {
  videoStyle: ViewStyle;
  uri: string;
  locked: boolean;
  palette: ThemeColors;
  language: Language;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const source = useMemo(() => ({ uri }), [uri]);
  const callActive = useVoiceCallActivity();
  const isAndroid = Platform.OS === 'android';
  const player = useRef<VideoRef>(null);
  const fullscreen = useRef<'inline' | 'shown' | 'dismissing'>('inline');
  const closeAfterFullscreen = useRef(false);
  const stop = useCallback(() => {
    const video = player.current;
    if (!isAndroid || fullscreen.current === 'inline' || !video) {
      setOpen(false);
      return;
    }
    if (closeAfterFullscreen.current) return;
    closeAfterFullscreen.current = true;
    video.pause();
    if (fullscreen.current === 'shown') {
      fullscreen.current = 'dismissing';
      // ExoPlayer keeps fullscreen in a separate Dialog until it dismisses.
      video.dismissFullscreenPlayer();
    }
  }, [isAndroid]);
  useLayoutEffect(() => {
    const video = player.current;
    return () => {
      if (isAndroid && fullscreen.current === 'shown')
        video?.dismissFullscreenPlayer();
    };
  }, [isAndroid, open]);
  const t = (zh: string, en: string) => textFor(language, zh, en);
  useEffect(() => {
    if (open && (locked || callActive)) stop();
  }, [callActive, locked, open, stop]);
  if (open && (isAndroid || (!locked && !callActive))) {
    return (
      <Video
        ref={player}
        testID="chat-attachment-local-video"
        source={source}
        controls
        paused
        resizeMode="contain"
        playInBackground={false}
        playWhenInactive={false}
        style={videoStyle}
        onFullscreenPlayerWillPresent={() => {
          fullscreen.current = 'shown';
        }}
        onFullscreenPlayerWillDismiss={() => {
          fullscreen.current = 'dismissing';
        }}
        onFullscreenPlayerDidDismiss={() => {
          fullscreen.current = 'inline';
          if (closeAfterFullscreen.current) {
            closeAfterFullscreen.current = false;
            setOpen(false);
          }
        }}
        onError={() => {
          setError(true);
          stop();
        }}
      />
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      disabled={locked || callActive}
      onPress={() => {
        if (isVoiceCallActive()) return;
        setError(false);
        setOpen(true);
      }}
      style={[s.videoButton, { backgroundColor: palette.soft }]}
    >
      <Play color={palette.text} size={20} />
      <Text style={{ color: error ? palette.rose : palette.text }}>
        {callActive
          ? t(...voiceCallConflictCopy.playback)
          : error
          ? t(
              '视频预览失败，点按重试',
              'Could not preview video. Tap to retry.',
            )
          : t('预览视频', 'Preview video')}
      </Text>
    </Pressable>
  );
}
