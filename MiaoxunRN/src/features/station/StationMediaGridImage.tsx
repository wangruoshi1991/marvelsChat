import React, { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  type ImageProps,
} from 'react-native';
import { buildStationMediaFileUrl } from '../../services/stationMediaUrl';
import { textFor } from '../../shared/i18n';
import type { Language } from '../session/sessionTypes';

export function StationMediaGridImage({
  assetId,
  token,
  language,
  color,
  style,
  retryInteractive = true,
  onRetryLongPress,
}: {
  assetId: string;
  token: string;
  language: Language;
  color: string;
  style: ImageProps['style'];
  retryInteractive?: boolean;
  onRetryLongPress?: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failedAttempt, setFailedAttempt] = useState(-1);
  const source = useMemo(
    () => ({
      uri: buildStationMediaFileUrl(assetId),
      headers: { Authorization: `Bearer ${token}` },
      ...(attempt > 0 ? { cache: 'reload' as const } : {}),
    }),
    [assetId, token, attempt],
  );

  if (failedAttempt === attempt) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={textFor(
          language,
          '照片加载失败，点按重试',
          'Photo failed to load. Tap to retry.',
        )}
        disabled={!retryInteractive}
        onLongPress={onRetryLongPress}
        onPress={() => setAttempt(next => next + 1)}
        style={styles.retry}
      >
        <Text style={{ color }}>{textFor(language, '重试', 'Retry')}</Text>
      </Pressable>
    );
  }
  return (
    <Image
      source={source}
      resizeMode="cover"
      resizeMethod="resize"
      onError={() => setFailedAttempt(current => Math.max(current, attempt))}
      style={style}
    />
  );
}

const styles = StyleSheet.create({
  retry: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    width: '100%',
  },
});
