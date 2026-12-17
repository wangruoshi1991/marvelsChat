import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
  type TextStyle,
} from 'react-native';
import { Check, ChevronDown } from 'lucide-react-native';
import type { ChatPhotoAlbumGroup } from '../../../services/chatPhotoLibrary';
import type { ThemeColors } from '../../../shared/theme';
import { albumStyles as styles, columns } from './chatAlbumStyles';
import { AlbumTextButton } from './ChatAlbumTextButton';
import type { AlbumState } from './useChatAlbumState';
import { AlbumPhoto } from './ChatAlbumPhoto';

export function ChatAlbumGrid({
  album,
  palette,
  displayed,
  badges,
}: {
  album: AlbumState;
  palette: ThemeColors;
  displayed?: string;
  badges: { badge: ViewStyle; badgeSelected: ViewStyle; badgeText: TextStyle };
}) {
  const {
    setFrameWidth,
    permission,
    status,
    t,
    group,
    choosingGroup,
    busy,
    setChoosingGroup,
    managePermission,
    groups,
    chooseGroup,
    refresh,
    items,
    selected,
    error,
    loadMore,
    paging,
    hasMore,
    tileWidth,
    exportBusy,
    setPreview,
    toggle,
  } = album;
  const permissionAction =
    permission === 'limited'
      ? t('管理可访问的照片', 'Manage allowed photos')
      : t('打开系统设置', 'Open Settings');
  const initialError = status === 'failed';
  return (
    <View
      style={styles.fill}
      accessibilityElementsHidden={!!displayed}
      importantForAccessibility={displayed ? 'no-hide-descendants' : 'auto'}
      pointerEvents={displayed ? 'none' : 'auto'}
      onLayout={event => setFrameWidth(event.nativeEvent.layout.width)}
    >
      {permission && permission !== 'denied' && status !== 'loading' ? (
        <Pressable
          testID="chat-photo-album-groups"
          accessibilityRole="button"
          accessibilityLabel={t('切换相册', 'Switch album')}
          accessibilityValue={{
            text: group?.title ?? t('全部照片', 'All photos'),
          }}
          accessibilityState={{ expanded: choosingGroup, disabled: busy }}
          disabled={busy}
          onPress={() => setChoosingGroup(current => !current)}
          style={[styles.groupControl, { borderColor: palette.border }]}
        >
          <Text
            numberOfLines={1}
            style={[styles.groupTitle, { color: palette.text }]}
          >
            {group?.title ?? t('全部照片', 'All photos')}
          </Text>
          <ChevronDown
            color={palette.secondaryText}
            size={17}
            style={choosingGroup ? styles.expandedChevron : undefined}
          />
        </Pressable>
      ) : null}
      {permission === 'limited' ? (
        <View style={[styles.permission, { backgroundColor: palette.soft }]}>
          <Text style={[styles.permissionCopy, { color: palette.text }]}>
            {t(
              '只显示你允许访问的照片。',
              'Showing only the photos you allowed.',
            )}
          </Text>
          <AlbumTextButton
            color={palette.text}
            label={permissionAction}
            onPress={managePermission}
          />
        </View>
      ) : null}
      {choosingGroup ? (
        <FlatList<ChatPhotoAlbumGroup | null>
          data={[null, ...groups]}
          keyboardShouldPersistTaps="handled"
          keyExtractor={item => (item ? `album:${item.id}` : 'all')}
          renderItem={({ item }) => {
            const active = item?.id === group?.id;
            const label = item?.title ?? t('全部照片', 'All photos');
            return (
              <Pressable
                testID={
                  item ? `chat-photo-group-${item.id}` : 'chat-photo-group-all'
                }
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: active }}
                onPress={() => chooseGroup(item)}
                style={[
                  styles.groupRow,
                  {
                    backgroundColor: active ? palette.soft : palette.background,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={[styles.groupTitle, { color: palette.text }]}>
                  {label}
                </Text>
                {active ? <Check color={palette.mint} size={18} /> : null}
              </Pressable>
            );
          }}
        />
      ) : status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator
            color={palette.mint}
            accessibilityLabel={t('正在读取相册', 'Loading photos')}
          />
        </View>
      ) : initialError || permission === 'denied' ? (
        <View style={styles.center}>
          <Text style={[styles.centerText, { color: palette.text }]}>
            {initialError
              ? t('相册加载失败。', 'Could not load photos.')
              : t(
                  '请允许妙讯读取你要发送的照片。',
                  'Allow Miaoxun to read photos you want to send.',
                )}
          </Text>
          <AlbumTextButton
            color={palette.text}
            label={initialError ? t('重试', 'Retry') : permissionAction}
            onPress={initialError ? () => refresh(true) : managePermission}
          />
        </View>
      ) : (
        <FlatList
          key={group ? `album:${group.id}` : 'all'}
          data={items}
          extraData={selected}
          keyExtractor={item => item.id}
          numColumns={columns}
          initialNumToRender={18}
          maxToRenderPerBatch={12}
          windowSize={5}
          onEndReached={() => {
            if (!error && !displayed) loadMore().catch(() => undefined);
          }}
          onEndReachedThreshold={0.35}
          columnWrapperStyle={styles.row}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: palette.text }]}>
              {group
                ? t(
                    '这个相册没有可访问的照片。',
                    'No accessible photos in this album.',
                  )
                : t('没有可访问的照片。', 'No accessible photos.')}
            </Text>
          }
          ListFooterComponent={
            paging ? (
              <ActivityIndicator style={styles.paging} color={palette.mint} />
            ) : hasMore ? (
              <AlbumTextButton
                color={palette.text}
                label={error ? t('重试', 'Retry') : t('加载更多', 'Load more')}
                onPress={loadMore}
              />
            ) : null
          }
          renderItem={({ item, index }) => {
            const order = selected.indexOf(item.id) + 1;
            return (
              <View
                style={[
                  styles.tile,
                  {
                    width: tileWidth,
                    height: tileWidth,
                    backgroundColor: palette.soft,
                  },
                ]}
              >
                <Pressable
                  style={StyleSheet.absoluteFill}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={t(
                    `预览照片 ${index + 1}`,
                    `Preview photo ${index + 1}`,
                  )}
                  onPress={() => {
                    if (!exportBusy.current) setPreview({ id: item.id });
                  }}
                >
                  <AlbumPhoto id={item.id} color={palette.secondaryText} />
                </Pressable>
                <Pressable
                  testID={`chat-album-select-${index}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: !!order, disabled: busy }}
                  accessibilityLabel={t(
                    `选择照片 ${index + 1}`,
                    `Select photo ${index + 1}`,
                  )}
                  disabled={busy}
                  onPress={() => toggle(item.id)}
                  style={styles.checkbox}
                >
                  <View
                    style={[
                      badges.badge,
                      order ? badges.badgeSelected : undefined,
                    ]}
                  >
                    {order ? (
                      <Text style={badges.badgeText}>{order}</Text>
                    ) : null}
                  </View>
                </Pressable>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}
