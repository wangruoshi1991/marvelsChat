import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  GestureDetector,
  GestureStateManager,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  Check,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  Search,
} from 'lucide-react-native';
import type { ChatLocation } from '../../models/api';
import {
  chatLocationApi,
  type ChatMapAvailability,
  type ChatPlace,
} from '../../services/api/chatLocationApi';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import {
  chatMapLatitudeLimit,
  chatMapMaxZoom,
  chatMapMinZoom,
  chatMapTileSize,
  chatMapTiles,
  moveChatMap,
} from './chatMapGeometry';

type LocationPickerProps = {
  token: string;
  location: ChatLocation;
  palette: ThemeColors;
  language: Language;
  locked: boolean;
  onSelect: (location: ChatLocation) => void;
  onMoving: (moving: boolean) => void;
};

type SearchState =
  | { location: ChatLocation; status: 'searching' | 'failed' }
  | { location: ChatLocation; status: 'ready'; places: ChatPlace[] };

export function ChatLocationMapPicker({
  token,
  location,
  palette,
  language,
  locked,
  onSelect,
  onMoving,
}: LocationPickerProps) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const original = useRef({
    latitude: location.latitude,
    longitude: location.longitude,
  }).current;
  const [availability, setAvailability] = useState<
    ChatMapAvailability | 'failed'
  >();
  const [configAttempt, setConfigAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>();
  const searchEpoch = useRef(0);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    chatLocationApi
      .availability(token)
      .then(result => {
        if (current) setAvailability(result);
      })
      .catch(() => {
        if (current) setAvailability('failed');
      });
    return () => {
      current = false;
    };
  }, [configAttempt, token]);

  const select = (point: ChatLocation) => {
    searchEpoch.current++;
    setSearch(undefined);
    onSelect(point);
  };
  const searchPlaces = async () => {
    const text = query.trim();
    if (
      !text ||
      !availability ||
      availability === 'failed' ||
      !availability.search ||
      locked
    )
      return;
    Keyboard.dismiss();
    const request = ++searchEpoch.current;
    setSearch({ location, status: 'searching' });
    try {
      const places = await chatLocationApi.search(token, location, text);
      if (active.current && searchEpoch.current === request) {
        setSearch({ location, status: 'ready', places });
      }
    } catch {
      if (active.current && searchEpoch.current === request) {
        setSearch({ location, status: 'failed' });
      }
    }
  };
  const hasMercatorCoverage =
    Math.abs(location.latitude) <= chatMapLatitudeLimit;
  const canShowMap =
    availability &&
    availability !== 'failed' &&
    availability.map &&
    hasMercatorCoverage;
  const visibleSearch =
    search?.location.latitude === location.latitude &&
    search.location.longitude === location.longitude
      ? search
      : undefined;
  const configMessage =
    availability === 'failed'
      ? t(
          '地图和附近地点暂时无法加载。',
          'Could not load the map and nearby place settings.',
        )
      : availability && !availability.map
      ? t('地图服务暂未配置。', 'The map provider is not configured.')
      : !hasMercatorCoverage
      ? t(
          '地图服务不覆盖此纬度。',
          'The map provider does not cover this latitude.',
        )
      : '';

  return (
    <View style={s.picker} testID="chat-location-picker">
      {canShowMap ? (
        <ChatRasterMap
          {...{ token, location, palette, language, locked, onMoving }}
          attribution={availability.attribution}
          onSelect={select}
        />
      ) : !availability ? (
        <ActivityIndicator
          accessibilityLabel={t('正在载入地图', 'Loading map')}
          color={palette.mint}
        />
      ) : (
        <Text
          accessibilityLiveRegion="polite"
          style={[s.notice, { color: palette.secondaryText }]}
        >
          {configMessage}
        </Text>
      )}
      {availability === 'failed' ? (
        <Pressable
          accessibilityRole="button"
          disabled={locked}
          style={s.inlineButton}
          onPress={() => {
            setAvailability(undefined);
            setConfigAttempt(attempt => attempt + 1);
          }}
        >
          <Text style={{ color: palette.mint }}>
            {t('重试加载地图', 'Reload map')}
          </Text>
        </Pressable>
      ) : null}
      {location.latitude !== original.latitude ||
      location.longitude !== original.longitude ? (
        <Pressable
          accessibilityRole="button"
          testID="chat-location-recenter"
          disabled={locked}
          onPress={() => select(original)}
          style={s.inlineButton}
        >
          <LocateFixed size={17} color={palette.mint} />
          <Text style={{ color: palette.mint }}>
            {t('回到当前位置', 'Return to current location')}
          </Text>
        </Pressable>
      ) : null}
      {availability && availability !== 'failed' && availability.search ? (
        <View style={s.searchArea}>
          <View
            style={[
              s.searchBar,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <TextInput
              testID="chat-location-search-input"
              accessibilityLabel={t('搜索附近地点', 'Search nearby places')}
              placeholder={t('搜索附近地点', 'Search nearby places')}
              placeholderTextColor={palette.secondaryText}
              autoCorrect={false}
              returnKeyType="search"
              maxLength={100}
              editable={!locked}
              onSubmitEditing={searchPlaces}
              style={[s.searchInput, { color: palette.text }]}
              value={query}
              onChangeText={text => {
                searchEpoch.current++;
                setSearch(undefined);
                setQuery(text);
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('搜索', 'Search')}
              testID="chat-location-search-submit"
              accessibilityState={{
                disabled: locked || !query.trim(),
                busy: visibleSearch?.status === 'searching',
              }}
              disabled={locked || !query.trim()}
              onPress={searchPlaces}
              style={s.searchButton}
            >
              <Search
                size={20}
                color={query.trim() ? palette.text : palette.secondaryText}
              />
            </Pressable>
          </View>
          {visibleSearch?.status === 'searching' ? (
            <ActivityIndicator
              accessibilityLabel={t(
                '正在查询附近地点',
                'Searching nearby places',
              )}
              color={palette.mint}
            />
          ) : visibleSearch?.status === 'failed' ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[s.notice, { color: palette.rose }]}
            >
              {t(
                '附近地点查询失败，请重试。',
                'Place search failed. Try again.',
              )}
            </Text>
          ) : visibleSearch?.status === 'ready' &&
            !visibleSearch.places.length ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[s.notice, { color: palette.secondaryText }]}
            >
              {t(
                '附近没有匹配地点。可以移动地图后重试。',
                'No nearby places matched. Move the map and try again.',
              )}
            </Text>
          ) : null}
          {visibleSearch?.status === 'ready'
            ? visibleSearch.places.map(place => (
                <Pressable
                  accessibilityRole="button"
                  testID="chat-location-search-result"
                  key={place.id}
                  disabled={locked}
                  onPress={() => {
                    const { latitude, longitude, label, address } = place;
                    select({ latitude, longitude, label, address });
                    setQuery('');
                  }}
                  style={[
                    s.place,
                    {
                      backgroundColor: palette.surface,
                      borderBottomColor: palette.border,
                    },
                  ]}
                >
                  <MapPin color={palette.mint} size={18} />
                  <View style={s.placeText}>
                    <Text style={{ color: palette.text }}>{place.label}</Text>
                    {place.address ? (
                      <Text style={{ color: palette.secondaryText }}>
                        {place.address}
                      </Text>
                    ) : null}
                  </View>
                  {place.latitude === location.latitude &&
                  place.longitude === location.longitude ? (
                    <Check color={palette.mint} size={18} />
                  ) : null}
                </Pressable>
              ))
            : null}
        </View>
      ) : availability && availability !== 'failed' ? (
        <Text style={[s.notice, { color: palette.secondaryText }]}>
          {t(
            '附近地点搜索暂未配置。',
            'Nearby place search is not configured.',
          )}
        </Text>
      ) : null}
    </View>
  );
}

type MapOffset = { x: number; y: number };
type MapDrag = { origin: MapOffset; active: boolean; interrupted: boolean };

const mapDragThreshold = 8;
const noTranslation: MapOffset = { x: 0, y: 0 };

function ChatRasterMap({
  token,
  location,
  palette,
  language,
  locked,
  attribution,
  onSelect,
  onMoving,
}: LocationPickerProps & { attribution: string }) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(16);
  const translation = useSharedValue(noTranslation);
  const drag = useSharedValue<MapDrag | null>(null);
  const movesMap = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const current = useRef({
    location,
    zoom,
    locked,
    onSelect,
    onMoving,
    canMove: false,
  });
  const tiles = chatMapTiles(location, zoom, size, { x: 0, y: 0 });
  const centerKey = tiles.find(
    tile =>
      tile.left <= size.width / 2 &&
      tile.left + chatMapTileSize > size.width / 2 &&
      tile.top <= size.height / 2 &&
      tile.top + chatMapTileSize > size.height / 2,
  )?.key;
  const canMove = Boolean(centerKey && loaded[centerKey] === true);
  current.current = { location, zoom, locked, onSelect, onMoving, canMove };
  const isCurrent = useCurrentScope(token);
  useLayoutEffect(
    () => () => {
      if (movesMap.current) {
        movesMap.current = false;
        current.current.onMoving(false);
      }
    },
    [token],
  );
  const startMoving = () => {
    const state = current.current;
    if (!isCurrent() || state.locked || !state.canMove) return;
    movesMap.current = true;
    state.onMoving(true);
  };
  const finishMoving = (delta: MapOffset | null) => {
    if (!isCurrent() || !movesMap.current) return;
    movesMap.current = false;
    const state = current.current;
    if (delta && !state.locked && state.canMove)
      state.onSelect(moveChatMap(state.location, state.zoom, delta));
    state.onMoving(false);
  };
  const pan = usePanGesture({
    testID: 'chat-location-map-pan',
    enabled: !locked && canMove,
    manualActivation: true,
    onTouchesDown: event => {
      'worklet';
      const previous = drag.value;
      if (previous) {
        drag.value = { ...previous, interrupted: true };
        if (!previous.active) GestureStateManager.fail(event.handlerTag);
        return;
      }
      const touch = event.allTouches[0];
      if (event.numberOfTouches === 1 && touch)
        drag.value = {
          origin: { x: touch.absoluteX, y: touch.absoluteY },
          active: false,
          interrupted: false,
        };
    },
    onTouchesMove: event => {
      'worklet';
      const previous = drag.value;
      if (!previous || previous.interrupted) return;
      if (event.numberOfTouches > 1) {
        drag.value = { ...previous, interrupted: true };
        if (!previous.active) GestureStateManager.fail(event.handlerTag);
        return;
      }
      const touch = event.allTouches[0];
      if (!touch) return;
      const point = { x: touch.absoluteX, y: touch.absoluteY };
      const delta = {
        x: point.x - previous.origin.x,
        y: point.y - previous.origin.y,
      };
      if (previous.active) translation.value = delta;
      else if (Math.hypot(delta.x, delta.y) > mapDragThreshold) {
        // PanResponder measured the settled displacement from acquisition.
        drag.value = { ...previous, origin: point, active: true };
        GestureStateManager.activate(event.handlerTag);
      }
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(startMoving);
    },
    onDeactivate: event => {
      'worklet';
      const delta = translation.value;
      const commit =
        !event.canceled &&
        !drag.value?.interrupted &&
        Math.hypot(delta.x, delta.y) > mapDragThreshold;
      translation.value = noTranslation;
      scheduleOnRN(finishMoving, commit ? delta : null);
    },
    onFinalize: () => {
      'worklet';
      drag.value = null;
    },
  });
  const tileTranslation = useAnimatedStyle(() => ({
    transform: [
      { translateX: translation.value.x },
      { translateY: translation.value.y },
    ],
  }));
  const hasFailedTile = tiles.some(tile => loaded[tile.key] === false);
  const canZoom = !locked && Boolean(centerKey);
  const noteTileStatus = (key: string, status: boolean) => {
    setLoaded(previous => {
      if (previous[key] === status) return previous;
      const entries = Object.entries(previous);
      return { ...Object.fromEntries(entries.slice(-63)), [key]: status };
    });
  };
  const offsets: Record<string, { x: number; y: number }> = {
    north: { x: 0, y: 96 },
    south: { x: 0, y: -96 },
    west: { x: 96, y: 0 },
    east: { x: -96, y: 0 },
  };
  return (
    <View>
      <GestureDetector gesture={pan}>
        <View
          testID="chat-location-map"
          onLayout={event => {
            const { width, height } = event.nativeEvent.layout;
            setSize({ width, height });
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('地图选点', 'Choose a point on the map')}
          accessibilityHint={t(
            '移动地图改变发送位置',
            'Move the map to change the shared location',
          )}
          accessibilityActions={[
            { name: 'north', label: t('向北移动', 'Move north') },
            { name: 'south', label: t('向南移动', 'Move south') },
            { name: 'east', label: t('向东移动', 'Move east') },
            { name: 'west', label: t('向西移动', 'Move west') },
          ]}
          onAccessibilityAction={event => {
            const next = offsets[event.nativeEvent.actionName];
            if (!locked && canMove && next)
              onSelect(moveChatMap(location, zoom, next));
          }}
          style={[s.map, { backgroundColor: palette.soft }]}
        >
          <Animated.View
            testID="chat-location-map-tiles"
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, tileTranslation]}
          >
            {tiles.map(tile => (
              <Image
                accessible={false}
                key={`${tile.key}:${attempt}`}
                source={chatLocationApi.tile(token, zoom, tile.x, tile.y)}
                fadeDuration={0}
                onLoad={() => noteTileStatus(tile.key, true)}
                onError={() => noteTileStatus(tile.key, false)}
                style={[s.tile, { left: tile.left, top: tile.top }]}
              />
            ))}
          </Animated.View>
          {canMove ? (
            <View pointerEvents="none" style={s.pin}>
              <MapPin
                size={34}
                fill={palette.mint}
                color={palette.background}
              />
            </View>
          ) : null}
        </View>
      </GestureDetector>
      <View style={s.mapControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('缩小地图', 'Zoom out')}
          disabled={!canZoom || zoom <= chatMapMinZoom}
          onPress={() => setZoom(value => Math.max(chatMapMinZoom, value - 1))}
          style={[s.mapButton, { backgroundColor: palette.surface }]}
        >
          <Minus
            size={21}
            color={
              zoom <= chatMapMinZoom ? palette.secondaryText : palette.text
            }
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('放大地图', 'Zoom in')}
          disabled={!canZoom || zoom >= chatMapMaxZoom}
          onPress={() => setZoom(value => Math.min(chatMapMaxZoom, value + 1))}
          style={[s.mapButton, { backgroundColor: palette.surface }]}
        >
          <Plus
            size={21}
            color={
              zoom >= chatMapMaxZoom ? palette.secondaryText : palette.text
            }
          />
        </Pressable>
      </View>
      <Text style={[s.attribution, { color: palette.secondaryText }]}>
        {attribution}
      </Text>
      {hasFailedTile ? (
        <Pressable
          accessibilityRole="button"
          disabled={locked}
          style={s.inlineButton}
          onPress={() => {
            setLoaded({});
            setAttempt(value => value + 1);
          }}
        >
          <Text style={{ color: palette.mint }}>
            {t('地图加载失败，重试', 'Map failed to load. Retry')}
          </Text>
        </Pressable>
      ) : !canMove ? (
        <ActivityIndicator
          accessibilityLabel={t('正在载入地图', 'Loading map')}
          color={palette.mint}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  picker: { gap: 8 },
  notice: { fontSize: 13, paddingHorizontal: 4, paddingVertical: 4 },
  inlineButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
  },
  searchArea: { gap: 3 },
  searchBar: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
    alignItems: 'center',
    flexDirection: 'row',
  },
  searchInput: { flex: 1, minHeight: 44, paddingHorizontal: 14 },
  searchButton: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  place: {
    minHeight: 52,
    padding: 11,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  placeText: { flex: 1, gap: 3 },
  map: { height: 244, borderRadius: 12, overflow: 'hidden' },
  tile: {
    position: 'absolute',
    width: chatMapTileSize,
    height: chatMapTileSize,
  },
  pin: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 34,
  },
  mapControls: { position: 'absolute', top: 8, right: 8, gap: 2 },
  mapButton: {
    width: 44,
    height: 44,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attribution: { fontSize: 11, padding: 4 },
});
