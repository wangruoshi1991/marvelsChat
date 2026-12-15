import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Image,
  ImageStyle,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { buildStationMediaFileUrl } from '../../services/stationMediaUrl';
import { buildApiUrl } from '../../services/api/http';
import { textFor } from '../../shared/i18n';
import { ThemeColors } from '../../shared/theme';
import type { Language } from '../../models/language';

export function PrivateReferenceImage({
  token,
  mediaAssetId,
  chatImageId,
  label,
  style,
  palette,
  language,
  onPress,
}: {
  token: string;
  label: string;
  style: StyleProp<ImageStyle>;
  palette: ThemeColors;
  language: Language;
  onPress?: (restoreFocus: () => void) => void;
} & (
  | { mediaAssetId: string; chatImageId?: never }
  | { chatImageId: string; mediaAssetId?: never }
)) {
  const [failed, setFailed] = useState(false);
  const button = useRef<View>(null);
  useEffect(() => {
    setFailed(false);
  }, [token, mediaAssetId, chatImageId]);
  const source = useMemo(
    () => ({
      uri: chatImageId
        ? buildApiUrl(
            `/api/chat-attachments/${encodeURIComponent(chatImageId)}/content`,
          )
        : buildStationMediaFileUrl(mediaAssetId!),
      headers: { Authorization: `Bearer ${token}` },
    }),
    [token, mediaAssetId, chatImageId],
  );
  const content = failed ? (
    <View
      accessibilityLabel={`${label}，${textFor(
        language,
        '图片读取失败',
        'Image unavailable',
      )}`}
      style={[style, s.failure, { backgroundColor: palette.soft }]}
    >
      <Text style={{ color: palette.rose }}>
        {textFor(language, '图片读取失败', 'Image unavailable')}
      </Text>
    </View>
  ) : (
    <Image
      accessibilityLabel={label}
      accessible={!onPress}
      accessibilityIgnoresInvertColors
      source={source}
      style={style}
      onError={() => setFailed(true)}
    />
  );
  return onPress ? (
    <Pressable
      ref={button}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() =>
        onPress(() => {
          if (button.current)
            AccessibilityInfo.sendAccessibilityEvent(button.current, 'focus');
        })
      }
      style={style as StyleProp<ViewStyle>}
    >
      {content}
    </Pressable>
  ) : (
    content
  );
}
const s = StyleSheet.create({
  failure: { alignItems: 'center', justifyContent: 'center', padding: 4 },
});
