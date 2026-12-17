import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  type ViewStyle,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Camera, CircleAlert, X } from 'lucide-react-native';
import type { ThemeColors } from '../../../shared/theme';
import type { ChatAttachmentDraft } from '../useChatAttachments';
import { reviewStyles as s } from './chatAttachmentReviewStyles';

export function PhotoReviewSequence({
  items,
  palette,
  t,
  locked,
  onRemove,
  onRetakePhoto,
  removeStyle,
  removeIconColor,
}: {
  items: ChatAttachmentDraft[];
  palette: ThemeColors;
  t: (zh: string, en: string) => string;
  locked: boolean;
  onRemove: (key: string) => void;
  removeStyle: ViewStyle;
  removeIconColor: string;
  onRetakePhoto?: (key: string) => void;
}) {
  const [active, setActive] = useState({ index: 0, key: items[0]?.clientKey });
  const [width, setWidth] = useState(0);
  const [scrollingPosition, setScrollingPosition] = useState(0);
  const pager = useRef<ScrollView>(null);
  const thumbnails = useRef<ScrollView>(null);
  const activeKeyIndex = items.findIndex(item => item.clientKey === active.key);
  const position =
    activeKeyIndex >= 0
      ? activeKeyIndex
      : Math.min(active.index, items.length - 1);
  const current = items[position];
  const currentKey = current?.clientKey;
  useLayoutEffect(() => {
    if (!currentKey || !width) return;
    setActive(previous =>
      previous.index === position && previous.key === currentKey
        ? previous
        : { index: position, key: currentKey },
    );
    setScrollingPosition(position);
    pager.current?.scrollTo({ x: position * width, animated: false });
    thumbnails.current?.scrollTo({
      x: Math.max(0, position - 2) * 54,
      animated: false,
    });
  }, [currentKey, position, width]);
  if (!current) return null;
  const pageAtOffset = (offset: number) =>
    Math.max(0, Math.min(items.length - 1, Math.round(offset / width)));
  const onSwipeEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const index = pageAtOffset(event.nativeEvent.contentOffset.x);
    setActive({ index, key: items[index].clientKey });
  };
  const photoLabel = (item: ChatAttachmentDraft, index: number) =>
    t(
      `照片 ${index + 1}，${item.filename}`,
      `Photo ${index + 1}, ${item.filename}`,
    ) + (item.status === 'failed' ? t('，上传失败', ', upload failed') : '');
  return (
    <View style={s.photoSequence}>
      <View
        testID="chat-photo-viewport"
        style={s.photoViewport}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0 ? (
          <ScrollView
            ref={pager}
            testID="chat-photo-carousel"
            horizontal
            pagingEnabled
            scrollEnabled={!locked && items.length > 1}
            showsHorizontalScrollIndicator={false}
            onScroll={event => {
              setScrollingPosition(
                pageAtOffset(event.nativeEvent.contentOffset.x),
              );
            }}
            scrollEventThrottle={32}
            onMomentumScrollEnd={onSwipeEnd}
            style={{ backgroundColor: palette.soft }}
          >
            {items.map((item, index) => (
              <View
                key={item.clientKey}
                style={[s.photoPage, { width }]}
                accessibilityElementsHidden={index !== position}
                importantForAccessibility={
                  index === position ? 'auto' : 'no-hide-descendants'
                }
              >
                {Math.abs(index - scrollingPosition) <= 1 && (
                  <Image
                    testID="chat-photo-preview"
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={photoLabel(item, index)}
                    source={{ uri: item.localUri }}
                    resizeMode="contain"
                    resizeMethod="resize"
                    style={s.photoImage}
                  />
                )}
              </View>
            ))}
          </ScrollView>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(
            `移除${current.filename}`,
            `Remove ${current.filename}`,
          )}
          disabled={locked}
          onPress={() => onRemove(current.clientKey)}
          style={removeStyle}
        >
          <X color={removeIconColor} size={20} />
        </Pressable>
      </View>
      {items.length > 1 ? (
        <ScrollView
          ref={thumbnails}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={s.thumbnails}
          contentContainerStyle={s.thumbnailContent}
        >
          {items.map((item, index) => (
            <Pressable
              key={item.clientKey}
              testID="chat-photo-thumbnail"
              accessibilityRole="button"
              accessibilityLabel={photoLabel(item, index)}
              accessibilityState={{
                selected: index === position,
                disabled: locked,
              }}
              disabled={locked}
              onPress={() => setActive({ index, key: item.clientKey })}
              style={[
                s.thumbnail,
                {
                  borderColor:
                    index === position ? palette.mint : palette.border,
                },
              ]}
            >
              <Image
                source={{ uri: item.localUri }}
                resizeMode="cover"
                resizeMethod="resize"
                style={s.photoImage}
              />
              {item.status === 'failed' ? (
                <View
                  style={[s.thumbnailError, { backgroundColor: palette.rose }]}
                >
                  <CircleAlert size={12} color={palette.surface} />
                </View>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View style={s.photoStatusRow}>
        {current.status === 'failed' ? (
          <Text
            accessibilityRole="alert"
            style={[s.photoStatus, { color: palette.rose }]}
          >
            {current.error || t('上传失败', 'Upload failed')}
          </Text>
        ) : items.length > 1 ? (
          <Text style={[s.photoStatus, { color: palette.secondaryText }]}>
            {position + 1} / {items.length}
          </Text>
        ) : (
          <View style={s.photoStatus} />
        )}
        {current.photoSource === '拍摄' && onRetakePhoto ? (
          <Pressable
            testID="chat-photo-retake"
            accessibilityRole="button"
            accessibilityLabel={t('重拍当前照片', 'Retake current photo')}
            disabled={locked}
            onPress={() => onRetakePhoto(current.clientKey)}
            style={s.retake}
          >
            <Camera size={17} color={palette.text} />
            <Text style={{ color: palette.text }}>{t('重拍', 'Retake')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
