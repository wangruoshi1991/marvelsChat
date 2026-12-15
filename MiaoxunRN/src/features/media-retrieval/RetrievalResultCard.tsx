import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Image, Pressable, Text, View } from 'react-native';
import { Play, ImageOff } from 'lucide-react-native';
import { ThemeColors } from '../../shared/theme';
import { Language } from '../session/useMiaoxunSession';
import { textFor } from '../../shared/i18n';
import { buildStationMediaFileUrl } from '../../services/stationMediaUrl';
import { resolveStationColors } from '../station/stationTheme';
import { matchReasonLabels } from './matchReasonLabels';
import type { MediaRetrievalSearchResult } from '../../models/mediaRetrieval';
import { retrievalStyles as styles } from './mediaRetrievalStyles';

export function RetrievalResultCard({
  result,
  token,
  palette,
  language,
  disabled,
  inline = false,
  onPress,
}: {
  result: MediaRetrievalSearchResult;
  token: string;
  palette: ThemeColors;
  language: Language;
  disabled: boolean;
  inline?: boolean;
  onPress: (restoreFocus?: () => void) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [photoRatio, setPhotoRatio] = useState(4 / 3);
  const button = useRef<View>(null);
  const openWithFocusReturn = () =>
    onPress(() => {
      if (button.current)
        AccessibilityInfo.sendAccessibilityEvent(button.current, 'focus');
    });
  const c = resolveStationColors(palette);
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const seconds =
    result.matchedFrameTimestampMs === null
      ? null
      : Math.floor(result.matchedFrameTimestampMs / 1000);
  const time =
    seconds === null
      ? null
      : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const inlinePhoto = inline && result.kind === 'image';
  const source = {
    uri: buildStationMediaFileUrl(result.mediaAssetId),
    headers: { Authorization: `Bearer ${token}` },
  };
  const openLabel = t(
    `打开${result.kind === 'video' ? '视频' : '图片'}${
      result.summary ? `：${result.summary}` : ''
    }`,
    `Open ${result.kind}${result.summary ? `: ${result.summary}` : ''}`,
  );
  if (inlinePhoto) {
    return (
      <Pressable
        ref={button}
        testID="album-chat-photo"
        accessibilityRole="button"
        accessibilityLabel={openLabel}
        disabled={disabled}
        onPress={openWithFocusReturn}
        style={[
          styles.inlinePhoto,
          { backgroundColor: c.soft, aspectRatio: photoRatio },
        ]}
      >
        {imageFailed ? (
          <>
            <ImageOff size={24} color={c.secondaryText} />
            <Text style={[styles.caption, { color: c.secondaryText }]}>
              {t('预览未加载', 'Preview unavailable')}
            </Text>
          </>
        ) : (
          <Image
            accessibilityIgnoresInvertColors
            source={source}
            resizeMode="cover"
            style={styles.inlinePhotoImage}
            onError={() => setImageFailed(true)}
            onLoad={({ nativeEvent }) => {
              const size = nativeEvent.source;
              if (size?.width > 0 && size.height > 0)
                setPhotoRatio(
                  Math.min(2, Math.max(2 / 3, size.width / size.height)),
                );
            }}
          />
        )}
      </Pressable>
    );
  }
  const labels = [
    ...new Set(
      result.matchReasons
        .map(reason => matchReasonLabels[reason])
        .filter(Boolean),
    ),
  ];
  return (
    <Pressable
      ref={button}
      accessibilityRole="button"
      accessibilityLabel={openLabel}
      disabled={disabled}
      onPress={result.kind === 'video' ? openWithFocusReturn : () => onPress()}
      style={[
        styles.result,
        { borderColor: c.border, backgroundColor: c.surface },
        disabled && styles.disabled,
      ]}
    >
      {result.kind === 'image' && !imageFailed ? (
        <Image
          accessibilityIgnoresInvertColors
          source={source}
          onError={() => setImageFailed(true)}
          style={[styles.thumbnail, { backgroundColor: c.soft }]}
        />
      ) : (
        <View style={[styles.video, { backgroundColor: c.soft }]}>
          {result.kind === 'video' ? (
            <Play size={24} color={c.accent} />
          ) : (
            <ImageOff size={24} color={c.secondaryText} />
          )}
          <Text style={[styles.caption, { color: c.secondaryText }]}>
            {result.kind === 'video'
              ? time ?? t('视频', 'Video')
              : t('预览未加载', 'Preview unavailable')}
          </Text>
        </View>
      )}
      <View style={[styles.flex, styles.column]}>
        <Text numberOfLines={3} style={[styles.resultText, { color: c.text }]}>
          {result.summary || t('查看素材', 'View media')}
        </Text>
        <View style={styles.wrap}>
          {language === 'zh'
            ? labels.map(label => (
                <Text
                  key={label}
                  style={[
                    styles.caption,
                    styles.tag,
                    { color: c.accent, backgroundColor: c.soft },
                  ]}
                >
                  {label}
                </Text>
              ))
            : null}
        </View>
        {result.kind === 'video' && time !== null ? (
          <Text style={[styles.caption, { color: c.secondaryText }]}>
            {t(`从 ${time} 查看匹配画面`, `View match at ${time}`)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
