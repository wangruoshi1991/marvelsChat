import { isXunScheme } from '../../shared/theme/schemes';
import React, {
  useCallback,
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
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardMetrics,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Camera,
  Check,
  CircleAlert,
  FileText,
  Film,
  MapPin,
  Play,
  X,
} from 'lucide-react-native';
import Video, { type VideoRef } from 'react-native-video';
import {
  isVoiceCallActive,
  voiceCallConflictCopy,
} from '../../services/voiceCall/voiceCallResources';
import { textFor } from '../../shared/i18n';
import type { ChatLocation } from '../../models/api';
import { profileApi } from '../../services/api/profileApi';
import { chatLocationDetails } from '../../services/chatLocation';
import type { ThemeColors } from '../../shared/theme';
import { ChatPageStatusBar, ChatPageSurface } from './ChatPageSurface';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import { ChatLocationMapPicker } from './ChatLocationMapPicker';
import { androidKeyboardOverlap } from './keyboardGeometry';
import type { Language } from '../session/sessionTypes';
import { useVoiceCallActivity } from '../voiceCalls/useVoiceCallActivity';
import type { ChatAttachmentDraft } from './useChatAttachments';

export type ChatAttachmentReviewProps = {
  items: ChatAttachmentDraft[];
  locationToken?: string;
  onLocationChange?: (
    key: string,
    location: ChatLocation,
    expected?: ChatLocation,
  ) => void;
  draft: string;
  replyName?: string;
  palette: ThemeColors;
  language: Language;
  busy: boolean;
  sendBlockReason: string;
  sendError?: string;
  photoSelection?: boolean;
  photoCaption?: string;
  onChangePhotoCaption?: (text: string) => void;
  photoReplySelected?: boolean;
  onTogglePhotoReply?: () => void;
  choosing?: boolean;
  chooseMoreLabel?: string;
  onChooseMore?: () => void;
  onRetakePhoto?: (key: string) => void;
  onClose: () => boolean | void;
  onRemove: (key: string) => void;
  onSend: () => void;
  children?: React.ReactNode;
  onOverlayBack?: () => void;
};

export function ChatAttachmentReviewScreen({
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
  reduceMotion,
  onClose,
  ...props
}: ChatAttachmentReviewProps & {
  reduceMotion: boolean;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
}) {
  const navigation =
    useNavigation<
      NativeStackNavigationProp<Record<string, object | undefined>>
    >();
  const focused = useIsFocused();
  const closing = useRef(false);
  const panelBack = useRef<(() => void) | undefined>(undefined);
  const registerBack = useCallback((back?: () => void) => {
    panelBack.current = back;
  }, []);
  const baseStatusBar = isXunScheme(props.palette.scheme) ? 'dark' : 'light';
  const setStatusBar = useCallback(
    (style?: 'dark' | 'light') => {
      if (Platform.OS === 'ios')
        navigation.setOptions({ statusBarStyle: style ?? baseStatusBar });
    },
    [baseStatusBar, navigation],
  );
  const close = () => {
    if (closing.current || !navigation.isFocused() || onClose() === false)
      return;
    closing.current = true;
    if (navigation.isFocused()) navigation.goBack();
  };
  usePreventRemove(true, ({ data }) => {
    if (closing.current || allowRemoval() || data.action.type === 'RESET') {
      closing.current = true;
      navigation.dispatch(data.action);
    } else if (navigation.isFocused() && !callOwnsBack) panelBack.current?.();
  });
  useAndroidEscape(focused && !callOwnsBack, () => panelBack.current?.());
  return (
    <SafeAreaProvider>
      <ChatPageStatusBar.Provider value={setStatusBar}>
        <ChatAttachmentReview
          {...props}
          onClose={close}
          reduceMotion={reduceMotion}
          callOwnsBack={callOwnsBack}
          onBackActionChange={registerBack}
        />
      </ChatPageStatusBar.Provider>
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

export function ChatAttachmentReview({
  items,
  locationToken,
  onLocationChange,
  draft,
  replyName,
  palette,
  language,
  busy,
  sendBlockReason,
  sendError,
  photoSelection = false,
  photoCaption = '',
  onChangePhotoCaption,
  photoReplySelected = false,
  onTogglePhotoReply,
  choosing = false,
  chooseMoreLabel,
  onChooseMore,
  onRetakePhoto,
  onClose,
  onRemove,
  onSend,
  children,
  onOverlayBack,
  reduceMotion,
  callOwnsBack = false,
  onBackActionChange,
}: ChatAttachmentReviewProps & {
  reduceMotion: boolean;
  callOwnsBack?: boolean;
  onBackActionChange?: (onBack?: () => void) => void;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const locked = busy || choosing;
  const locationDraft = items[0]?.kind === 'location' ? items[0] : undefined;
  const location = locationDraft?.location;
  const { latitude, longitude } = location ?? {};
  const originalLocation = useRef<{ key: string; point: ChatLocation }>(null);
  const locationKey = locationDraft?.clientKey;
  if (
    location &&
    locationKey &&
    originalLocation.current?.key !== locationKey
  ) {
    originalLocation.current = { key: locationKey, point: location };
  }
  const isCurrentLocation =
    latitude === originalLocation.current?.point.latitude &&
    longitude === originalLocation.current?.point.longitude;
  const hasPlaceDetails = Boolean(location?.label || location?.address);
  const locationPointKey =
    locationKey && `${locationKey}:${latitude}:${longitude}`;
  const [locationMoving, setLocationMoving] = useState(false);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [lookup, setLookup] = useState<{
    key: string;
    status: 'unavailable';
  }>();
  const lookupStatus = hasPlaceDetails
    ? 'resolved'
    : lookup && lookup.key === locationPointKey
    ? lookup.status
    : 'pending';
  const blocked =
    locked ||
    locationMoving ||
    !!sendBlockReason ||
    !items.length ||
    (!!location && lookupStatus === 'pending');
  useEffect(() => {
    if (
      !locationKey ||
      !locationPointKey ||
      latitude === undefined ||
      longitude === undefined ||
      hasPlaceDetails ||
      locationDraft?.status !== 'local'
    )
      return;
    if (!locationToken || !onLocationChange) {
      setLookup({ key: locationPointKey, status: 'unavailable' });
      return;
    }
    let active = true;
    const point = { latitude, longitude };
    profileApi
      .resolveLocation(locationToken, point)
      .then(result => {
        if (!active) return;
        onLocationChange(
          locationKey,
          { ...point, ...chatLocationDetails(point, result) },
          point,
        );
      })
      .catch(() => {
        if (active) setLookup({ key: locationPointKey, status: 'unavailable' });
      });
    return () => {
      active = false;
    };
  }, [
    latitude,
    longitude,
    hasPlaceDetails,
    locationDraft?.status,
    locationKey,
    locationPointKey,
    locationToken,
    lookupAttempt,
    onLocationChange,
  ]);
  const reviewFrame = useRef<View>(null);
  const androidKeyboardFrame = useRef<KeyboardMetrics | undefined>(undefined);
  const [androidInset, setAndroidInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android' || (!photoSelection && !locationKey)) return;
    let measurement = 0;
    const measure = (metrics: KeyboardMetrics | undefined) => {
      androidKeyboardFrame.current = metrics;
      const frame = reviewFrame.current;
      const request = ++measurement;
      if (!metrics || !frame) {
        setAndroidInset(0);
        return;
      }
      frame.measureInWindow((_x, y, _width, height) => {
        if (request === measurement)
          setAndroidInset(androidKeyboardOverlap(metrics, y + height));
      });
    };
    const show = Keyboard.addListener('keyboardDidShow', event =>
      measure(event.endCoordinates),
    );
    const hide = Keyboard.addListener('keyboardDidHide', () =>
      measure(undefined),
    );
    measure(Keyboard.metrics());
    return () => {
      measurement++;
      androidKeyboardFrame.current = undefined;
      show.remove();
      hide.remove();
    };
  }, [locationKey, photoSelection]);
  const close = useCallback(() => {
    if (locked || callOwnsBack) return;
    if (Platform.OS === 'android' && androidKeyboardFrame.current) {
      Keyboard.dismiss();
      return;
    }
    onClose();
  }, [callOwnsBack, locked, onClose]);
  const back = callOwnsBack ? undefined : onOverlayBack ?? close;
  useLayoutEffect(() => {
    onBackActionChange?.(back);
    return () => onBackActionChange?.(undefined);
  }, [back, onBackActionChange]);
  return (
    <ChatPageSurface
      backgroundColor={palette.background}
      onBack={back ?? close}
      backGestureEnabled={!callOwnsBack && (!!onOverlayBack || !locked)}
      reduceMotion={reduceMotion}
      testID="chat-attachment-review"
    >
      <KeyboardAvoidingView
        style={s.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        accessibilityElementsHidden={!!children}
        importantForAccessibility={children ? 'no-hide-descendants' : 'auto'}
      >
        <View
          ref={reviewFrame}
          testID="chat-attachment-keyboard-frame"
          style={[
            s.screen,
            androidInset ? { paddingBottom: androidInset } : undefined,
          ]}
        >
          <View style={[s.header, { borderBottomColor: palette.border }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('返回聊天', 'Return to chat')}
              disabled={locked}
              onPress={close}
              style={s.hit}
            >
              <ArrowLeft color={palette.text} size={22} />
            </Pressable>
            <Text
              accessibilityRole="header"
              style={[s.title, { color: palette.text }]}
            >
              {location
                ? t('确认发送位置', 'Confirm location')
                : photoSelection
                ? t('照片预览', 'Review photos')
                : t('发送预览', 'Review attachments')}
            </Text>
            <View style={s.hit} />
          </View>
          {photoSelection ? (
            <PhotoReviewSequence
              {...{ items, palette, t, locked, onRemove, onRetakePhoto }}
            />
          ) : location ? (
            <LocationReviewScroll
              contentContainerStyle={s.list}
              keyboardShouldPersistTaps="handled"
              scrollEnabled={!locationMoving}
            >
              {locationToken && locationKey && onLocationChange ? (
                <ChatLocationMapPicker
                  key={locationKey}
                  token={locationToken}
                  location={location}
                  palette={palette}
                  language={language}
                  locked={locked || locationDraft?.status !== 'local'}
                  onMoving={setLocationMoving}
                  onSelect={point => {
                    if (locked || locationDraft?.status !== 'local') return;
                    if (
                      point.latitude === location.latitude &&
                      point.longitude === location.longitude &&
                      point.label === location.label &&
                      point.address === location.address
                    )
                      return;
                    setLookup(undefined);
                    onLocationChange(locationKey, point);
                  }}
                />
              ) : null}
              <View
                testID="chat-location-preview"
                style={[
                  s.locationPreview,
                  { backgroundColor: palette.surface },
                ]}
              >
                <MapPin color={palette.mint} size={28} />
                <Text style={[s.title, { color: palette.text }]}>
                  {location.label ||
                    location.address ||
                    (isCurrentLocation
                      ? t('当前位置', 'Current location')
                      : t('地图选点', 'Selected map point'))}
                </Text>
                {location.label && location.address ? (
                  <Text style={{ color: palette.secondaryText }}>
                    {location.address}
                  </Text>
                ) : null}
                {lookupStatus === 'pending' ? (
                  <View style={s.locationStatus}>
                    <ActivityIndicator color={palette.mint} />
                    <Text
                      accessibilityLiveRegion="polite"
                      style={{ color: palette.secondaryText }}
                    >
                      {t('正在查询地址…', 'Looking up the address…')}
                    </Text>
                  </View>
                ) : null}
                {lookupStatus === 'unavailable' ? (
                  <>
                    <Text
                      accessibilityLiveRegion="polite"
                      style={{ color: palette.secondaryText }}
                    >
                      {t(
                        '暂时查不到地址。收件人仍可在地图上查看此位置。',
                        'The address is unavailable. Recipients can still view this location in Maps.',
                      )}
                    </Text>
                    {locationDraft?.status === 'local' && locationToken ? (
                      <Pressable
                        testID="chat-location-retry-lookup"
                        accessibilityRole="button"
                        disabled={locked}
                        style={s.locationRetry}
                        onPress={() => {
                          setLookup(undefined);
                          setLookupAttempt(attempt => attempt + 1);
                        }}
                      >
                        <Text style={{ color: palette.mint }}>
                          {t('重查地址', 'Try address lookup again')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </>
                ) : null}
                <Text style={{ color: palette.secondaryText }}>
                  {t(
                    '发送后，会话成员可查看此位置。',
                    'Conversation members can view this location after you send it.',
                  )}
                </Text>
              </View>
            </LocationReviewScroll>
          ) : (
            <ScrollView contentContainerStyle={s.list}>
              {items.map(item => (
                <View
                  key={item.clientKey}
                  style={[s.card, { backgroundColor: palette.surface }]}
                >
                  {item.kind === 'image' && item.localUri ? (
                    <Image
                      source={{ uri: item.localUri }}
                      resizeMode="contain"
                      accessibilityLabel={item.filename}
                      style={[s.image, { backgroundColor: palette.soft }]}
                    />
                  ) : null}
                  {item.kind === 'video' && item.localUri ? (
                    <LocalVideoPreview
                      uri={item.localUri}
                      locked={locked}
                      palette={palette}
                      language={language}
                    />
                  ) : null}
                  <View style={s.row}>
                    {item.kind === 'video' ? (
                      <Film color={palette.secondaryText} size={20} />
                    ) : null}
                    {item.kind === 'file' ? (
                      <FileText color={palette.secondaryText} size={20} />
                    ) : null}
                    <View style={s.filename}>
                      <Text numberOfLines={1} style={{ color: palette.text }}>
                        {item.filename}
                      </Text>
                      {item.byteSize > 0 ? (
                        <Text style={{ color: palette.secondaryText }}>
                          {item.byteSize >= 1024 * 1024
                            ? `${(item.byteSize / (1024 * 1024)).toFixed(1)} MB`
                            : `${Math.max(
                                1,
                                Math.round(item.byteSize / 1024),
                              )} KB`}
                        </Text>
                      ) : null}
                    </View>
                    {item.status === 'uploading' ? (
                      <ActivityIndicator
                        color={palette.mint}
                        accessibilityLabel={t('上传中', 'Uploading')}
                      />
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t(
                        `移除${item.filename}`,
                        `Remove ${item.filename}`,
                      )}
                      disabled={locked}
                      onPress={() => onRemove(item.clientKey)}
                      style={s.hit}
                    >
                      <X color={palette.secondaryText} size={18} />
                    </Pressable>
                  </View>
                  {item.status === 'failed' ? (
                    <View style={s.row}>
                      <Text style={[s.filename, { color: palette.rose }]}>
                        {item.error || t('上传失败', 'Upload failed')}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ))}
              {draft.trim() || replyName ? (
                <View style={[s.draft, { backgroundColor: palette.surface }]}>
                  {replyName ? (
                    <Text style={{ color: palette.secondaryText }}>
                      {t(`回复 ${replyName}`, `Reply to ${replyName}`)}
                    </Text>
                  ) : null}
                  {draft.trim() ? (
                    <Text style={{ color: palette.text }}>{draft.trim()}</Text>
                  ) : null}
                </View>
              ) : null}
              {!items.length ? (
                <Text style={{ color: palette.secondaryText }}>
                  {t('未选择附件', 'No attachments selected')}
                </Text>
              ) : null}
            </ScrollView>
          )}
          <View style={[s.footer, { borderTopColor: palette.border }]}>
            {photoSelection && onChangePhotoCaption ? (
              <TextInput
                testID="chat-photo-caption"
                value={photoCaption}
                onChangeText={onChangePhotoCaption}
                editable={!locked}
                multiline
                maxLength={1000}
                accessibilityLabel={t('添加照片说明', 'Add a photo caption')}
                placeholder={t('添加照片说明', 'Add a photo caption')}
                placeholderTextColor={palette.secondaryText}
                style={[
                  s.caption,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                    color: palette.text,
                  },
                ]}
              />
            ) : null}
            {photoSelection && replyName && onTogglePhotoReply ? (
              <Pressable
                testID="chat-photo-include-reply"
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: photoReplySelected,
                  disabled: locked,
                }}
                disabled={locked}
                onPress={onTogglePhotoReply}
                style={s.replyOption}
              >
                <View
                  style={[
                    s.checkbox,
                    {
                      borderColor: photoReplySelected
                        ? palette.mint
                        : palette.secondaryText,
                      backgroundColor: photoReplySelected
                        ? palette.mint
                        : palette.surface,
                    },
                  ]}
                >
                  {photoReplySelected ? (
                    <Check size={14} color="#092522" />
                  ) : null}
                </View>
                <Text style={[s.replyLabel, { color: palette.text }]}>
                  {t(`回复 ${replyName}`, `Reply to ${replyName}`)}
                </Text>
              </Pressable>
            ) : null}
            {sendError || sendBlockReason ? (
              <Text
                accessibilityRole={sendError ? 'alert' : undefined}
                accessibilityLiveRegion="polite"
                style={{
                  color: sendError ? palette.rose : palette.secondaryText,
                }}
              >
                {sendError || sendBlockReason}
              </Text>
            ) : null}
            <View style={s.footerActions}>
              {!!onChooseMore && !!chooseMoreLabel ? (
                <Pressable
                  testID="chat-attachment-review-choose"
                  accessibilityRole="button"
                  disabled={locked}
                  onPress={() => {
                    Keyboard.dismiss();
                    onChooseMore();
                  }}
                  style={[
                    s.choose,
                    { borderColor: palette.border },
                    locked && s.disabled,
                  ]}
                >
                  <Text style={{ color: palette.text }}>{chooseMoreLabel}</Text>
                </Pressable>
              ) : null}
              <Pressable
                testID="chat-attachment-review-send"
                accessibilityRole="button"
                accessibilityState={{ disabled: blocked, busy }}
                disabled={blocked}
                onPress={() => {
                  if (blocked) return;
                  Keyboard.dismiss();
                  onSend();
                }}
                style={[
                  s.send,
                  { backgroundColor: palette.mint },
                  blocked && s.disabled,
                ]}
              >
                <Text style={s.sendText}>
                  {busy
                    ? t('发送中…', 'Sending…')
                    : sendError || items.some(item => item.status === 'failed')
                    ? t(
                        `重试发送（${items.length}）`,
                        `Retry send (${items.length})`,
                      )
                    : location
                    ? lookupStatus === 'unavailable'
                      ? t('仅发送地图位置', 'Send map location only')
                      : t('发送位置', 'Send location')
                    : t(`发送（${items.length}）`, `Send (${items.length})`)}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
      {children}
    </ChatPageSurface>
  );
}

function LocationReviewScroll(props: React.ComponentProps<typeof ScrollView>) {
  const scroll = <ScrollView {...props} />;
  // The Android modal needs a gesture root above the map and its parent scroll.
  return Platform.OS === 'android' ? (
    <GestureHandlerRootView style={s.screen}>{scroll}</GestureHandlerRootView>
  ) : (
    scroll
  );
}

function PhotoReviewSequence({
  items,
  palette,
  t,
  locked,
  onRemove,
  onRetakePhoto,
}: {
  items: ChatAttachmentDraft[];
  palette: ThemeColors;
  t: (zh: string, en: string) => string;
  locked: boolean;
  onRemove: (key: string) => void;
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
          style={s.removePhoto}
        >
          <X color="#FFFFFF" size={20} />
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

function LocalVideoPreview({
  uri,
  locked,
  palette,
  language,
}: {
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
        style={s.video}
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

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  title: { fontSize: 17, fontWeight: '700' },
  hit: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  list: { gap: 12, padding: 16 },
  locationPreview: { borderRadius: 14, gap: 10, padding: 16 },
  locationStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  locationRetry: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  photoSequence: { flex: 1, gap: 6, paddingHorizontal: 16, paddingTop: 12 },
  photoViewport: { flex: 1, borderRadius: 16, overflow: 'hidden' },
  photoPage: { height: '100%' },
  photoImage: { width: '100%', height: '100%' },
  thumbnails: { flexGrow: 0 },
  thumbnailContent: { gap: 6 },
  thumbnail: {
    width: 48,
    height: 48,
    borderWidth: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  thumbnailError: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    borderRadius: 8,
    padding: 2,
  },
  photoStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  photoStatus: { flex: 1 },
  retake: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  removePhoto: {
    position: 'absolute',
    right: 3,
    top: 3,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#13171BC2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderRadius: 14, overflow: 'hidden' },
  image: { width: '100%', aspectRatio: 1.6 },
  video: { width: '100%', aspectRatio: 1.6, backgroundColor: '#101416' },
  videoButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 72,
    paddingHorizontal: 12,
  },
  row: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingLeft: 12 },
  filename: { flex: 1 },
  draft: { borderRadius: 14, gap: 6, padding: 12 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, gap: 8, padding: 16 },
  caption: {
    minHeight: 44,
    maxHeight: 104,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  replyOption: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 1,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyLabel: { flex: 1 },
  footerActions: { flexDirection: 'row', gap: 10 },
  choose: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  send: {
    alignItems: 'center',
    borderRadius: 12,
    flex: 1,
    justifyContent: 'center',
    minHeight: 48,
  },
  sendText: { color: '#092522', fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
