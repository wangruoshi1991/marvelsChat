import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { MapPin } from 'lucide-react-native';
import { textFor } from '../../../shared/i18n';
import type { ChatLocation } from '../../../models/api';
import { profileApi } from '../../../services/api/profileApi';
import { chatLocationDetails } from '../../../services/chatLocation';
import { ChatLocationMapPicker } from '../ChatLocationMapPicker';
import { reviewStyles as s } from './chatAttachmentReviewStyles';
import type { ChatAttachmentReviewProps } from './chatAttachmentReviewTypes';

function LocationReviewScroll(props: React.ComponentProps<typeof ScrollView>) {
  const scroll = <ScrollView {...props} />;
  // The Android modal needs a gesture root above the map and its parent scroll.
  return Platform.OS === 'android' ? (
    <GestureHandlerRootView style={s.screen}>{scroll}</GestureHandlerRootView>
  ) : (
    scroll
  );
}

export function useChatLocationReview(
  {
    items,
    locationToken,
    onLocationChange,
    sendBlockReason,
  }: ChatAttachmentReviewProps,
  locked: boolean,
) {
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

  return {
    location,
    locationDraft,
    locationKey,
    locationMoving,
    setLocationMoving,
    setLookup,
    setLookupAttempt,
    isCurrentLocation,
    lookupStatus,
    blocked,
  };
}

export function LocationReview({
  review,
  lookup,
  location,
  locked,
}: {
  review: ChatAttachmentReviewProps;
  lookup: ReturnType<typeof useChatLocationReview>;
  location: ChatLocation;
  locked: boolean;
}) {
  const { locationToken, onLocationChange, palette, language } = review;
  const {
    locationMoving,
    locationKey,
    locationDraft,
    setLocationMoving,
    setLookup,
    isCurrentLocation,
    lookupStatus,
    setLookupAttempt,
  } = lookup;
  const t = (zh: string, en: string) => textFor(language, zh, en);
  return (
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
        style={[s.locationPreview, { backgroundColor: palette.surface }]}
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
  );
}
