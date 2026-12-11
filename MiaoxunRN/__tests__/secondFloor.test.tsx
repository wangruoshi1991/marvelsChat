import { secondFloorTheme } from '../src/features/second-floor/secondFloorTheme';
// These interaction-contract tests use the system's immediate motion mode.
jest.mock('../src/shared/useReduceMotion', () => ({
  ...jest.requireActual('../src/shared/useReduceMotion'),
  useReduceMotion: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 62, bottom: 34, left: 0, right: 0 }),
}));
import React from 'react';
import { FlashList } from '@shopify/flash-list';
import {
  Alert,
  AppState,
  BackHandler,
  Dimensions,
  Image,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import {
  floorGestureIds,
  floorLandingScroller,
  secondFloorGestureHarness,
} from '../__fixtures__/secondFloorDrag';
import { ThemedSecondFloor } from '../__fixtures__/themedSecondFloor';
import { SecondFloorAlbums } from '../src/features/second-floor/SecondFloorAlbums';
import { SecondFloorAlbumList } from '../src/features/second-floor/SecondFloorAlbumList';
import { SecondFloorFiles } from '../src/features/second-floor/SecondFloorFiles';
import { SecondFloorAssets } from '../src/features/second-floor/SecondFloorAssets';
import { SecondFloorRelationships } from '../src/features/second-floor/SecondFloorRelationships';
import { SecondFloorInformation } from '../src/features/second-floor/SecondFloorInformation';
import { SecondFloorPermissions } from '../src/features/second-floor/SecondFloorPermissions';
import { SecondFloorPublish } from '../src/features/second-floor/SecondFloorPublish';
import { SecondFloorSettings } from '../src/features/second-floor/SecondFloorSettings';
import { StationCreateSheet } from '../src/features/station/StationCreateSheet';
import { StationContentManageSheet } from '../src/features/station/StationContentManageSheet';
import {
  emptyProfile,
  emptyRelationships,
  emptyStationContent,
} from '../src/features/session/sessionDefaults';
import { useMiaoxunSession } from '../src/features/session/useMiaoxunSession';
import { AIAssistGestureSurface } from '../src/features/assist/AIAssistGestureSurface';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { defaultUIPreferences } from '../src/features/ui/uiPreferences';
import { stationContentApi } from '../src/services/api/stationContentApi';
import type { StationMediaAssetDTO } from '../src/models/api';

// The files panel lists app-generated outcomes; keep these tests off the network.
jest.mock('../src/services/api/agentWorkspaceApi', () => ({
  agentWorkspaceApi: { list: jest.fn(() => new Promise(() => undefined)) },
}));
jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => mockAssist,
}));
const mockAssist = {
  open: jest.fn(),
  dismiss: jest.fn(),
  move: jest.fn(),
  release: jest.fn(),
  askButler: jest.fn(),
  routeKey: 'second-floor',
  getGeneration: () => 0,
};

// Isolated test inputs; product data comes only from the session and APIs.
const album = {
  id: 'album-1',
  userId: 'owner',
  title: '用户相册',
  description: '用户说明',
  visibility: 'private' as const,
  mediaCount: 1,
};
const file = {
  id: 'file-1',
  originalFilename: '用户素材.txt',
  mimeType: 'text/plain',
  byteSize: 12,
  status: 'processed',
  storageProvider: 'inline',
  sourceKind: 'inline_text',
  preprocessingResult: { textPreview: '用户保存的真实预览' },
};
const sessionForFloor = (overrides = {}) =>
  ({
    token: 'unit-test',
    appearance: 'light',
    // The settings panel reads visibility and the language setter, so the
    // session stub carries them rather than leaving them undefined.
    language: 'zh',
    profileVisibility: {
      showBio: true,
      showAiId: true,
      showCounts: true,
      showCommunity: true,
      showActivityArea: true,
      showCollections: true,
      showPosts: true,
      showAlbum: true,
      showDiary: true,
      showMusic: true,
      showFiles: true,
      showFollowingList: true,
      showFollowersList: true,
    },
    setAppearance: jest.fn(),
    setLanguage: jest.fn(),
    updateProfileVisibility: jest.fn(async () => undefined),
    signOut: jest.fn(async () => undefined),
    profile: emptyProfile,
    stationContent: emptyStationContent,
    agents: [],
    ownedAgents: [],
    agentReadiness: {},
    relationships: emptyRelationships,
    notices: [],
    unreadNoticeCount: 0,
    refreshRelationships: jest.fn(async () => undefined),
    listMiaoPointLedger: jest.fn(async () => []),
    ...overrides,
  } as unknown as ReturnType<typeof useMiaoxunSession>);
const floorProps = (session = sessionForFloor()) => ({
  scheme: 'auth' as const,
  language: 'zh' as const,
  session,
  onClose: jest.fn(),
  onOpenFriendThread: jest.fn(),
  onOpenProfile: jest.fn(),
  onOpenSettings: jest.fn(),
  onOpenDeleteAccount: jest.fn(),
  onOpenNotices: jest.fn(),
  onOpenPostComposer: jest.fn(),
});
let renderer: TestRenderer.ReactTestRenderer;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat()
    .join(' ');
const button = (label: string) =>
  renderer.root
    .findAll(node => typeof node.props.onPress === 'function')
    .find(
      node =>
        node.props.accessibilityLabel === label ||
        node.findAllByType(Text).some(child => child.props.children === label),
    )!;
const tool = (key: string) =>
  renderer.root.findByProps({ testID: `floor-tool-${key}` });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (cause: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const floorScrollEvent = (
  y = 0,
  contentHeight = 1000,
  viewportHeight = 500,
) => ({
  nativeEvent: {
    contentOffset: { x: 0, y },
    contentSize: { width: 390, height: contentHeight },
    layoutMeasurement: { width: 390, height: viewportHeight },
  },
});
const floorTouchEvent = (pageY: number, pageX = 120, count = 1) => ({
  nativeEvent: {
    pageX,
    pageY,
    touches: Array.from({ length: count }, () => ({ pageX, pageY })),
    changedTouches: count === 0 ? [{ pageX, pageY }] : [],
  },
});
afterEach(() => {
  if (renderer) act(() => renderer.unmount());
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

test.each([320, 402, 768])(
  'tool strip fits five complete cards in a %ipx viewport and snaps to the sixth',
  async width => {
    await act(async () => {
      renderer = TestRenderer.create(<ThemedSecondFloor {...floorProps()} />);
    });
    act(() =>
      renderer.root
        .findByProps({ testID: 'floor-tools-viewport' })
        .props.onLayout({ nativeEvent: { layout: { width } } }),
    );
    const strip = renderer.root.findByProps({ testID: 'floor-tools' });
    const spacing = StyleSheet.flatten(strip.props.contentContainerStyle);
    const cardWidth = StyleSheet.flatten(
      tool('albums').parent!.props.style,
    ).width;
    const fifthRight =
      spacing.paddingHorizontal + 5 * cardWidth + 4 * spacing.gap;
    const sixthRight =
      spacing.paddingHorizontal + 6 * cardWidth + 5 * spacing.gap;
    expect(fifthRight).toBeCloseTo(width - spacing.paddingHorizontal);
    expect(cardWidth).toBeGreaterThanOrEqual(44);
    expect(sixthRight - width + spacing.paddingHorizontal).toBeCloseTo(
      strip.props.snapToInterval,
    );
    expect(strip.props.decelerationRate).toBe('fast');
    act(() => tool('permissions').props.onPress());
    expect(tool('permissions').props.accessibilityState.selected).toBe(true);
  },
);

test('floor opens on albums; tools toggle independently and keep file drafts on panel switch', async () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss');
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...floorProps()} />);
  });
  // The floor opens on 相册, so its panel is already mounted and bordered.
  expect(tool('albums').props.accessibilityState.selected).toBe(true);
  expect(renderer.root.findByType(SecondFloorAlbums)).toBeTruthy();
  expect(renderer.root.findByType(SecondFloorAlbumList).props.albums).toEqual(
    [],
  );
  expect(text()).toContain('新建相册');
  expect(
    renderer.root.findAllByProps({ accessibilityLabel: '收起相册面板' }),
  ).toHaveLength(0);
  act(() => button('新建相册').props.onPress());
  expect(renderer.root.findByType(StationCreateSheet).props.kind).toBe('album');
  act(() => renderer.root.findByType(StationCreateSheet).props.onBack());
  expect(renderer.root.findByType(SecondFloorAlbumList)).toBeTruthy();
  expect(tool('albums').props.accessibilityState.selected).toBe(true);
  expect(
    StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'floor-content' }).props.style,
    ).borderWidth,
  ).toBe(1);
  // Toggling the same tool closes the panel, which is what leaves the floor
  // blank — the state the rest of this test relies on.
  act(() => tool('albums').props.onPress());
  expect(
    StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'floor-content' }).props.style,
    ).borderWidth,
  ).toBeUndefined();
  expect(
    renderer.root.findByProps({ testID: 'floor-tools' }).props
      .keyboardShouldPersistTaps,
  ).toBe('handled');
  act(() => tool('files').props.onPress());
  expect(
    StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'floor-content' }).props.style,
    ).backgroundColor,
  ).toBe('#FFFFFF');
  act(() => button('添加文字素材').props.onPress());
  act(() =>
    renderer.root
      .findAllByType(TextInput)[1]
      .props.onChangeText('未发送的草稿'),
  );
  act(() => tool('information').props.onPress());
  act(() => tool('files').props.onPress());
  expect(renderer.root.findAllByType(TextInput)[1].props.value).toBe(
    '未发送的草稿',
  );
  act(() => tool('files').props.onPress());
  expect(tool('files').props.accessibilityState.selected).toBe(false);
  expect(dismiss).toHaveBeenCalled();
});

test('V15 Xun floor opens on the personal-space landing with six visible tools', async () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({
    width: 402,
    height: 874,
    scale: 3,
    fontScale: 1,
  });
  const scrollTo = jest
    .spyOn(ScrollView.prototype, 'scrollTo')
    .mockImplementation(() => undefined);
  const props = {
    ...floorProps(),
    scheme: 'floor' as const,
  };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });

  expect(text()).toContain('二楼 · 个人空间');
  expect(text()).toContain('你的生活，有序安放。');
  expect(tool('albums').props.accessibilityState.selected).toBe(false);
  expect(renderer.root.findAllByType(SecondFloorAlbums)).toHaveLength(1);

  act(() =>
    renderer.root
      .findByProps({ testID: 'floor-tools-viewport' })
      .props.onLayout({ nativeEvent: { layout: { width: 402 } } }),
  );
  const strip = renderer.root.findByProps({ testID: 'floor-tools' });
  const spacing = StyleSheet.flatten(strip.props.contentContainerStyle);
  const cardWidth = StyleSheet.flatten(
    tool('albums').parent!.props.style,
  ).width;
  const sixthRight =
    spacing.paddingHorizontal + 6 * cardWidth + 5 * spacing.gap;
  expect(cardWidth).toBeGreaterThanOrEqual(44);
  expect(sixthRight).toBeCloseTo(402 - spacing.paddingHorizontal);
  expect(strip.props.snapToOffsets).toHaveLength(2);
  expect(strip.props.snapToOffsets[0]).toBe(0);
  expect(strip.props.snapToOffsets[1]).toBeCloseTo(
    2 * (cardWidth + spacing.gap),
  );

  act(() => tool('publish').props.onPress());
  expect(scrollTo).toHaveBeenLastCalledWith({
    x: strip.props.snapToOffsets[1],
    animated: false,
  });
  act(() => tool('permissions').props.onPress());
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 0, animated: false });

  act(() => tool('albums').props.onPress());
  expect(tool('albums').props.accessibilityState.selected).toBe(true);
  expect(text()).toContain('上传');
  // Re-tapping the active V15 entrance keeps the current panel open.
  act(() => tool('albums').props.onPress());
  expect(tool('albums').props.accessibilityState.selected).toBe(true);
  expect(text()).toContain('上传');
});

test('V15 floor tools expand for large text and keep offscreen tools reachable', async () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({
    width: 375,
    height: 667,
    scale: 2,
    fontScale: 2.2,
  });
  const scrollTo = jest
    .spyOn(ScrollView.prototype, 'scrollTo')
    .mockImplementation(() => undefined);
  await act(async () => {
    renderer = TestRenderer.create(
      <ThemedSecondFloor {...floorProps()} scheme="floor" />,
    );
  });
  act(() =>
    renderer.root
      .findByProps({ testID: 'floor-tools-viewport' })
      .props.onLayout({ nativeEvent: { layout: { width: 349 } } }),
  );
  const strip = renderer.root.findByProps({ testID: 'floor-tools' });
  const albums = tool('albums');
  const information = tool('information');
  const spacing = StyleSheet.flatten(strip.props.contentContainerStyle);
  const cardWidth = StyleSheet.flatten(albums.parent!.props.style).width;
  expect(strip.props.horizontal).toBe(true);
  expect(strip.props.showsHorizontalScrollIndicator).toBe(true);
  expect(strip.props.snapToInterval).toBeCloseTo(cardWidth + spacing.gap);
  expect(strip.props.snapToOffsets).toBeUndefined();
  expect(cardWidth).toBeGreaterThanOrEqual(349 / 4);
  expect(StyleSheet.flatten(albums.props.style).height).toBe('auto');
  expect(information.props.accessibilityLabel).toBe('信息海');
  const informationLabel = information
    .findAllByType(Text)
    .find(node => node.props.children === '信息海');
  expect(informationLabel).toBeDefined();
  expect(informationLabel?.props.numberOfLines).toBeUndefined();
  act(() => information.props.onPress());
  expect(tool('information').props.accessibilityState.selected).toBe(true);
  expect(scrollTo).not.toHaveBeenCalled();
});

test('V15 floor pages scroll their header while the tool tray stays outside', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });

  const pages = [
    ['albums', SecondFloorAlbums],
    ['files', SecondFloorFiles],
    ['relationships', SecondFloorRelationships],
    ['assets', SecondFloorAssets],
    ['information', SecondFloorInformation],
    ['permissions', SecondFloorPermissions],
    ['publish', SecondFloorPublish],
    ['settings', SecondFloorSettings],
  ] as const;
  for (const [key, component] of pages) {
    await act(async () => tool(key).props.onPress());
    const pageScroller = renderer.root
      .findByType(component)
      .findByType(ScrollView);
    expect(
      pageScroller.findByProps({ testID: 'floor-header-back' }).props.onPress,
    ).toBeDefined();
    expect(pageScroller.findAllByProps({ testID: 'floor-tools' })).toHaveLength(
      0,
    );
    expect(
      pageScroller.findAllByProps({ testID: 'floor-return-gesture' }),
    ).toHaveLength(0);
  }
  const settingsScroller = renderer.root
    .findByType(SecondFloorSettings)
    .findByType(ScrollView);
  expect(
    settingsScroller
      .findAllByType(Text)
      .some(node =>
        node.props.children?.includes?.('展示社区与展示活动区域在这里调整。'),
      ),
  ).toBe(true);
  expect(StyleSheet.flatten(settingsScroller.props.style).flex).toBe(1);
  expect(settingsScroller.props.alwaysBounceVertical).toBe(true);
  const publishScroller = renderer.root
    .findByType(SecondFloorPublish)
    .findByType(ScrollView);
  expect(publishScroller.props.alwaysBounceVertical).toBe(true);
});

test('V15 bottom-edge return coordinates with native scrolling without taking its responder', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  await act(async () => tool('relationships').props.onPress());
  const scroll = renderer.root
    .findByType(SecondFloorRelationships)
    .findByType(ScrollView).props;
  const harness = secondFloorGestureHarness();
  const reading = harness.prepare(floorGestureIds.content);
  // Scrolling from mid-page to its end is ordinary reading, not a floor exit.
  await act(async () => {
    reading.begin();
    scroll.onScrollBeginDrag(floorScrollEvent(300));
    scroll.onScroll(floorScrollEvent(530));
    reading.release(120, 330);
  });
  expect(props.onClose).not.toHaveBeenCalled();
  // Metrics at dragBegin cannot reclassify a contact that started up-page.
  const beganUpPage = harness.prepare(floorGestureIds.content);
  await act(async () => {
    scroll.onScroll(floorScrollEvent(450));
    beganUpPage.begin();
    scroll.onScrollBeginDrag(floorScrollEvent(499));
    beganUpPage.release(120, 330);
  });
  expect(props.onClose).not.toHaveBeenCalled();
  // Native dragEnd can run before touchEnd; the latter still owns its origin.
  const bottom = harness.prepare(floorGestureIds.content);
  await act(async () => {
    bottom.begin();
    scroll.onScrollBeginDrag(floorScrollEvent(499));
    scroll.onScroll(floorScrollEvent(540));
    scroll.onScrollEndDrag?.(floorScrollEvent(540));
    bottom.release(120, 339);
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);
  await act(async () => {
    scroll.onMomentumScrollEnd?.(floorScrollEvent(500));
    bottom.release(120, 339);
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test.each([
  ['albums', SecondFloorAlbums],
  ['files', SecondFloorFiles],
  ['relationships', SecondFloorRelationships],
  ['assets', SecondFloorAssets],
  ['information', SecondFloorInformation],
  ['permissions', SecondFloorPermissions],
  ['publish', SecondFloorPublish],
  ['settings', SecondFloorSettings],
] as const)(
  'V15 %s short page and landing can swipe up alongside native scrolling',
  async (key, component) => {
    const props = { ...floorProps(), scheme: 'floor' as const };
    await act(async () => {
      renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
    });
    const landing = floorLandingScroller(renderer.root).props;
    expect(landing.alwaysBounceVertical).toBe(true);
    const harness = secondFloorGestureHarness();
    const landingSwipe = harness.prepare(floorGestureIds.content);
    await act(async () => {
      landingSwipe.begin();
      landing.onScrollBeginDrag(floorScrollEvent(0, 300, 500));
      landingSwipe.release(120, 339);
    });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    await act(async () => tool(key).props.onPress());
    const scroll = renderer.root
      .findByType(component)
      .findByType(ScrollView).props;
    expect(scroll.alwaysBounceVertical).toBe(true);
    // Native rubber-band displacement need not reach the finger's 160pt.
    const toolSwipe = harness.prepare(floorGestureIds.content);
    await act(async () => {
      toolSwipe.begin();
      scroll.onScrollBeginDrag(floorScrollEvent(0, 300, 500));
      scroll.onScroll(floorScrollEvent(35, 300, 500));
      toolSwipe.release(120, 339);
    });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  },
);

test('short landing and panel pages arm return from measured dimensions before any scroll event', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const harness = secondFloorGestureHarness();
  const fromMeasuredShortPage = async (
    scroll: React.ComponentProps<typeof ScrollView>,
  ) => {
    await act(async () => {
      scroll.onContentSizeChange?.(390, 300);
      scroll.onLayout?.({
        nativeEvent: { layout: { width: 390, height: 500, x: 0, y: 0 } },
      } as never);
      const swipe = harness.prepare(floorGestureIds.content);
      swipe.begin();
      swipe.release(120, 330);
    });
  };
  await fromMeasuredShortPage(floorLandingScroller(renderer.root).props);
  expect(props.onClose).toHaveBeenCalledTimes(1);
  await act(async () => tool('relationships').props.onPress());
  await fromMeasuredShortPage(
    renderer.root.findByType(SecondFloorRelationships).findByType(ScrollView)
      .props,
  );
  expect(props.onClose).toHaveBeenCalledTimes(2);
});

test('V15 settings keeps a real scrolling viewport before bottom-edge return is armed', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  await act(async () => tool('settings').props.onPress());
  const scroll = renderer.root
    .findByType(SecondFloorSettings)
    .findByType(ScrollView).props;
  expect(StyleSheet.flatten(scroll.style)).toEqual(
    expect.objectContaining({ flex: 1 }),
  );
  expect(StyleSheet.flatten(scroll.contentContainerStyle)).toEqual(
    expect.objectContaining({ flexGrow: 1 }),
  );
  const harness = secondFloorGestureHarness();

  // A normal upward read from the top must stay inside the settings viewport.
  const reading = harness.prepare(floorGestureIds.content, 120, 520);
  await act(async () => {
    reading.begin();
    scroll.onScrollBeginDrag(floorScrollEvent(0, 1400, 500));
    scroll.onScroll(floorScrollEvent(240, 1400, 500));
    reading.release(120, 330);
  });
  expect(props.onClose).not.toHaveBeenCalled();

  // Only a release that starts at the content end returns to the conversation.
  const bottom = harness.prepare(floorGestureIds.content, 120, 520);
  await act(async () => {
    scroll.onScroll(floorScrollEvent(900, 1400, 500));
    bottom.begin();
    scroll.onScrollBeginDrag(floorScrollEvent(900, 1400, 500));
    scroll.onScroll(floorScrollEvent(900, 1400, 500));
    bottom.release(120, 330);
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test('Android content uses native touch endpoints and preserves the bottom gate', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  const props = { ...floorProps(), scheme: 'floor' as const };
  try {
    await act(async () => {
      renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
    });
    await act(async () => tool('settings').props.onPress());
    const scroll = renderer.root
      .findByType(SecondFloorSettings)
      .findByType(ScrollView).props;
    const harness = secondFloorGestureHarness();
    const atBottom = () => scroll.onScroll(floorScrollEvent(500));
    const midPage = () => scroll.onScroll(floorScrollEvent(400));

    const beganMidPage = harness.prepare(floorGestureIds.content);
    await act(async () => {
      midPage();
      beganMidPage.begin();
      atBottom();
      beganMidPage.release(120, 250);
    });
    const endedShort = harness.prepare(floorGestureIds.content);
    await act(async () => {
      endedShort.begin();
      endedShort.move(120, 320);
      endedShort.release(120, 341);
    });
    const cancelled = harness.prepare(floorGestureIds.content);
    await act(async () => {
      cancelled.begin();
      cancelled.move(120, 400);
      cancelled.cancel();
      cancelled.release(120, 330);
    });
    const endedMidPage = harness.prepare(floorGestureIds.content);
    await act(async () => {
      endedMidPage.begin();
      midPage();
      endedMidPage.release(120, 300);
    });
    expect(props.onClose).not.toHaveBeenCalled();

    const completed = harness.prepare(floorGestureIds.content);
    await act(async () => {
      atBottom();
      completed.begin();
      completed.release(120, 340);
    });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  } finally {
    platform.restore();
  }
});

test('bottom-edge return protects existing low distance preferences', async () => {
  const preferences = defaultUIPreferences();
  preferences.gestures['secondFloor.swipeToExit'] = {
    ...preferences.gestures['secondFloor.swipeToExit']!,
    distance: 88,
  };
  const props = {
    ...floorProps(sessionForFloor({ uiPreferences: preferences })),
    scheme: 'floor' as const,
  };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  await act(async () => tool('relationships').props.onPress());
  const scroll = renderer.root
    .findByType(SecondFloorRelationships)
    .findByType(ScrollView).props;
  const harness = secondFloorGestureHarness();
  await act(async () => scroll.onScroll(floorScrollEvent(499)));
  for (const [moveY, releaseY] of [
    [411, 411],
    [300, 341],
  ]) {
    const swipe = harness.prepare(floorGestureIds.content);
    await act(async () => {
      swipe.begin();
      swipe.move(120, moveY);
      swipe.release(120, releaseY);
    });
    expect(props.onClose).not.toHaveBeenCalled();
  }
  const swipe = harness.prepare(floorGestureIds.content);
  await act(async () => {
    swipe.begin();
    swipe.release(120, 340);
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test('return release reads changedTouches coordinates and rejects missing release points', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const landing = floorLandingScroller(renderer.root).props;
  act(() => landing.onContentSizeChange(390, 300));
  act(() => landing.onLayout({ nativeEvent: { layout: { height: 500 } } }));
  const harness = secondFloorGestureHarness();
  const withRelease = harness.prepare(floorGestureIds.content);
  await act(async () => {
    withRelease.begin();
    withRelease.release(120, 330);
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);

  await act(async () => tool('relationships').props.onPress());
  const page = renderer.root
    .findByType(SecondFloorRelationships)
    .findByType(ScrollView).props;
  act(() => page.onContentSizeChange(390, 300));
  act(() => page.onLayout({ nativeEvent: { layout: { height: 500 } } }));
  const missingRelease = harness.prepare(floorGestureIds.content);
  await act(async () => {
    missingRelease.begin();
    missingRelease.move(120, 300);
    missingRelease.releaseWithoutPoint();
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test('bottom-edge release ignores short, sideways, downward, multitouch and cancelled gestures', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  await act(async () => tool('relationships').props.onPress());
  const scroll = renderer.root
    .findByType(SecondFloorRelationships)
    .findByType(ScrollView).props;
  await act(async () => scroll.onScroll(floorScrollEvent(499)));
  const harness = secondFloorGestureHarness();
  for (const [endY, endX] of [
    [446, 120],
    [399, 320],
    [650, 120],
  ]) {
    const swipe = harness.prepare(floorGestureIds.content);
    await act(async () => {
      swipe.begin();
      swipe.move(endX, endY);
      swipe.release(endX, endY);
    });
  }
  const multitouch = harness.prepare(floorGestureIds.content);
  const cancelled = harness.prepare(floorGestureIds.content);
  await act(async () => {
    multitouch.begin();
    multitouch.move(120, 450);
    multitouch.addSecondFinger(140, 450);
    multitouch.release(120, 330);
    cancelled.begin();
    cancelled.move(120, 410);
    cancelled.cancel();
    cancelled.release(120, 330);
    scroll.onScrollBeginDrag(floorScrollEvent(499));
    scroll.onScrollEndDrag?.(floorScrollEvent(550));
  });
  expect(props.onClose).not.toHaveBeenCalled();
});

test('hidden file and previous-activation touch events cannot arm or clear the current floor swipe', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const harness = secondFloorGestureHarness();
  await act(async () => tool('files').props.onPress());
  const oldFiles = renderer.root
    .findByType(SecondFloorFiles)
    .findByType(ScrollView).props;
  const oldFilesTouch = harness.prepare(floorGestureIds.content);
  await act(async () => tool('relationships').props.onPress());
  const oldRelationships = renderer.root
    .findByType(SecondFloorRelationships)
    .findByType(ScrollView).props;
  const previousActivation = harness.prepare(floorGestureIds.content);
  await act(async () => {
    oldRelationships.onScroll(floorScrollEvent(499));
    previousActivation.begin();
    previousActivation.move(120, 480);
  });
  expect(previousActivation.wasActivated()).toBe(true);
  await act(async () =>
    renderer.update(<ThemedSecondFloor {...props} active={false} />),
  );
  const inactive = renderer.root
    .findByType(SecondFloorRelationships)
    .findByType(ScrollView).props;
  await act(async () =>
    renderer.update(<ThemedSecondFloor {...props} active />),
  );
  const current = renderer.root
    .findByType(SecondFloorRelationships)
    .findByType(ScrollView).props;
  const currentTouch = harness.prepare(floorGestureIds.content);
  await act(async () => {
    oldFilesTouch.begin();
    oldFilesTouch.release(120, 330);
    previousActivation.release(120, 330);
    for (const old of [oldFiles, oldRelationships, inactive])
      old.onScrollBeginDrag(floorScrollEvent(499));
    currentTouch.release(120, 330);
  });
  expect(props.onClose).not.toHaveBeenCalled();
  const validTouch = harness.prepare(floorGestureIds.content);
  await act(async () => {
    current.onScroll(floorScrollEvent(499));
    validTouch.begin();
    validTouch.move(120, 480);
  });
  expect(validTouch.wasActivated()).toBe(true);
  await act(async () => {
    for (const old of [oldFiles, oldRelationships, inactive]) {
      old.onScroll?.(floorScrollEvent(300));
    }
    oldFilesTouch.cancel();
    previousActivation.release(120, 330);
    validTouch.release(120, 330);
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test('a switched-away landing gesture cannot exit a selected page', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const landing = floorLandingScroller(renderer.root).props;
  const swipe = secondFloorGestureHarness().prepare(floorGestureIds.content);
  await act(async () => {
    landing.onScrollBeginDrag(floorScrollEvent(0, 300, 500));
    swipe.begin();
  });
  await act(async () => tool('relationships').props.onPress());
  await act(async () => swipe.release(120, 330));
  expect(props.onClose).not.toHaveBeenCalled();
});

test('publish opens its panel and settings acts instead of selecting a panel', async () => {
  const props = floorProps();
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });

  // The design's floor has six tools; 发布 and 设置 are the user's additions.
  act(() => tool('publish').props.onPress());
  expect(tool('publish').props.accessibilityState.selected).toBe(true);
  expect(text()).toContain('发布动态');
  expect(text()).toContain('写日记');
  // 写日记 moved here with the composer; it must open the diary sheet.
  act(() => button('写日记').props.onPress());
  expect(text()).toContain('今天想记录什么');

  // Switching tools leaves the diary sheet; settings is reached the same way.
  // Settings is now a floor panel too, not a punt to the full-screen modal.
  act(() => tool('albums').props.onPress());
  act(() => tool('settings').props.onPress());
  expect(tool('settings').props.accessibilityState.selected).toBe(true);
  expect(props.onOpenSettings).not.toHaveBeenCalled();
  expect(text()).toContain('隐私设置');
  expect(text()).toContain('展示社区');
  expect(text()).toContain('展示活动区域');
});

test('file save gates every floor exit and tool switch until failure, preserving the draft', async () => {
  AppState.currentState = 'active';
  const work = deferred<typeof file>();
  const save = jest.fn(() => work.promise);
  let hardwareBack!: Parameters<typeof BackHandler.addEventListener>[1];
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_name, callback) => {
      hardwareBack = callback;
      return { remove: jest.fn() };
    });
  const props = {
    ...floorProps(sessionForFloor({ createStationFileAsset: save })),
    scheme: 'floor' as const,
  };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  act(() => tool('files').props.onPress());
  act(() => button('添加文字素材').props.onPress());
  act(() => {
    const inputs = renderer.root.findAllByType(TextInput);
    inputs[0].props.onChangeText('资料.TXT');
    expect(inputs[1].props.maxLength).toBe(1000);
    inputs[1].props.onChangeText('  <p>保留的草稿</p>\n');
  });
  const submit = button('保存素材').props.onPress;
  act(() => {
    submit();
    submit();
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({
      originalFilename: '资料.TXT',
      content: '  <p>保留的草稿</p>\n',
    }),
  );
  expect(tool('albums').props.disabled).toBe(true);
  act(() => tool('albums').props.onPress());
  expect(tool('files').props.accessibilityState.selected).toBe(true);
  const handle = renderer.root.findByProps({ testID: 'floor-return-gesture' });
  expect(handle.props.accessibilityState.busy).toBe(true);
  act(() => {
    handle.props.onAccessibilityTap();
    hardwareBack({} as Parameters<typeof hardwareBack>[0]);
  });
  const gestures = secondFloorGestureHarness();
  const fixed = gestures.prepare(floorGestureIds.handle);
  await act(async () => {
    fixed.begin();
    fixed.move(120, 330);
    fixed.release(120, 330);
  });
  expect(fixed.wasActivated()).toBe(false);
  const fileScroll = renderer.root
    .findByType(SecondFloorFiles)
    .findByType(ScrollView).props;
  const content = gestures.prepare(floorGestureIds.content);
  await act(async () => {
    content.begin();
    fileScroll.onScrollBeginDrag(floorScrollEvent(0, 300, 500));
    content.release(120, 330);
  });
  expect(props.onClose).not.toHaveBeenCalled();
  await act(async () => {
    work.reject(new Error('连接已断开'));
  });
  expect(text()).toContain('连接已断开');
  expect(renderer.root.findAllByType(TextInput)[1].props.value).toBe(
    '  <p>保留的草稿</p>\n',
  );
  expect(tool('albums').props.disabled).toBe(false);
  act(() =>
    renderer.root
      .findByProps({ testID: 'floor-return-gesture' })
      .props.onAccessibilityTap(),
  );
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test.each([
  ['upward', 493, 120],
  ['downward', 507, 120],
  ['sideways', 500, 127],
] as const)(
  'a short %s move in the return button cannot fall through to a tap',
  async (_direction, pageY, pageX) => {
    const props = { ...floorProps(), scheme: 'floor' as const };
    await act(async () => {
      renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
    });
    const handle = renderer.root.findByProps({
      testID: 'floor-return-gesture',
    });
    act(() => handle.props.onTouchStart?.(floorTouchEvent(500)));
    act(() => handle.props.onTouchMove?.(floorTouchEvent(pageY, pageX)));
    // RN Pressability can still emit onPress for movement below its own
    // retention boundary. A failed swipe must not become a tap-to-return.
    act(() => handle.props.onPress(floorTouchEvent(pageY, pageX, 0)));
    expect(props.onClose).not.toHaveBeenCalled();
    act(() => handle.props.onTouchStart?.(floorTouchEvent(500)));
    act(() => handle.props.onPress(floorTouchEvent(502, 121, 0)));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  },
);

test('return button keeps a movement cancellation even when the finger returns to its origin', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const handle = renderer.root.findByProps({ testID: 'floor-return-gesture' });
  act(() => handle.props.onTouchStart?.(floorTouchEvent(500)));
  act(() => handle.props.onTouchMove?.(floorTouchEvent(492)));
  act(() => handle.props.onTouchMove?.(floorTouchEvent(500)));
  act(() => handle.props.onPress(floorTouchEvent(500, 120, 0)));
  expect(props.onClose).not.toHaveBeenCalled();
  act(() => handle.props.onAccessibilityTap());
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test('return button checks the release point when no intermediate move was delivered', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const handle = renderer.root.findByProps({ testID: 'floor-return-gesture' });
  act(() => handle.props.onTouchStart?.(floorTouchEvent(500)));
  act(() => handle.props.onPress(floorTouchEvent(492, 120, 0)));
  expect(props.onClose).not.toHaveBeenCalled();
});

test('cancelled or multiple touches in the return button cannot become a tap', async () => {
  const props = { ...floorProps(), scheme: 'floor' as const };
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const handle = renderer.root.findByProps({ testID: 'floor-return-gesture' });
  act(() => handle.props.onTouchStart?.(floorTouchEvent(500)));
  act(() => handle.props.onTouchCancel?.(floorTouchEvent(500, 120, 0)));
  act(() => handle.props.onPress(floorTouchEvent(500, 120, 0)));
  act(() => handle.props.onTouchStart?.(floorTouchEvent(500)));
  act(() => handle.props.onTouchMove?.(floorTouchEvent(500, 120, 2)));
  act(() => handle.props.onPress(floorTouchEvent(500, 120, 0)));
  expect(props.onClose).not.toHaveBeenCalled();
});

test('return gesture only handles upward vertical motion and ignores inactive floors', async () => {
  const props = floorProps();
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const swipeArea = renderer.root
    .findAllByType(View)
    .find(node => node.props.testID === 'floor-return-swipe-area')!;
  expect(swipeArea.props.onResponderRelease).toBeUndefined();
  const gestures = secondFloorGestureHarness();
  for (const [x, y] of [
    [40, 480],
    [120, 590],
  ]) {
    const swipe = gestures.prepare(floorGestureIds.handle);
    await act(async () => {
      swipe.begin();
      swipe.move(x, y);
      swipe.release(x, y);
    });
    expect(swipe.wasActivated()).toBe(false);
  }
  const short = gestures.prepare(floorGestureIds.handle);
  await act(async () => {
    short.begin();
    short.move(120, 480);
    short.move(120, 350);
    short.release(120, 373);
  });
  expect(short.wasActivated()).toBe(true);
  expect(props.onClose).not.toHaveBeenCalled();
  const completed = gestures.prepare(floorGestureIds.handle);
  await act(async () => {
    completed.begin();
    completed.move(120, 480);
    completed.release(120, 372);
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);
  await act(async () =>
    renderer.update(<ThemedSecondFloor {...props} active={false} />),
  );
  await act(async () =>
    renderer.root
      .findByProps({ testID: 'floor-return-gesture' })
      .props.onAccessibilityTap(),
  );
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test('return gesture consumes configured direction and distance', async () => {
  const preferences = defaultUIPreferences();
  preferences.gestures['secondFloor.swipeToExit'] = {
    ...preferences.gestures['secondFloor.swipeToExit']!,
    direction: 'left',
    distance: 140,
  };
  const props = floorProps(sessionForFloor({ uiPreferences: preferences }));
  await act(async () => {
    renderer = TestRenderer.create(<ThemedSecondFloor {...props} />);
  });
  const gestures = secondFloorGestureHarness();
  const right = gestures.prepare(floorGestureIds.handle, 150);
  await act(async () => {
    right.begin();
    right.move(170, 500);
    right.release(170, 500);
  });
  expect(right.wasActivated()).toBe(false);
  const short = gestures.prepare(floorGestureIds.handle, 150);
  await act(async () => {
    short.begin();
    short.move(130, 500);
    short.release(11, 500);
  });
  expect(short.wasActivated()).toBe(true);
  expect(props.onClose).not.toHaveBeenCalled();
  const valid = gestures.prepare(floorGestureIds.handle, 150);
  await act(async () => {
    valid.begin();
    valid.move(130, 500);
    valid.release(10, 500);
  });
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test('album creation blocks internal back until finished; details and editing return to their real parent', async () => {
  jest.spyOn(stationContentApi, 'listOwnedAlbumPhotos').mockResolvedValue([]);
  const work = deferred<{ id: string }>();
  const busy = jest.fn();
  const session = sessionForFloor({
    stationContent: { ...emptyStationContent, albums: [album] },
    createStationAlbum: jest.fn(() => work.promise),
    createStationMediaAsset: jest.fn(async () => ({ id: 'photo' })),
  });
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorAlbums
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        session={session}
        onBusyChange={busy}
      />,
    );
  });
  act(() => renderer.root.findByType(SecondFloorAlbumList).props.onCreate());
  let submit!: Promise<void>;
  act(() => {
    submit = renderer.root.findByType(StationCreateSheet).props.onSubmit({
      kind: 'album',
      title: album.title,
      description: '',
      visibility: 'private',
      media: [{ originalFilename: 'one.jpg' }],
    });
  });
  act(() => renderer.root.findByType(StationCreateSheet).props.onBack());
  expect(renderer.root.findByType(StationCreateSheet).props.isSaving).toBe(
    true,
  );
  expect(busy).toHaveBeenLastCalledWith(true);
  await act(async () => {
    work.resolve({ id: album.id });
    await submit;
  });
  expect(busy).toHaveBeenLastCalledWith(false);
  expect(
    renderer.root.findByType(StationContentManageSheet).props.target.id,
  ).toBe(album.id);
  await act(async () => button('编辑').props.onPress());
  expect(renderer.root.findByType(StationContentManageSheet).props.mode).toBe(
    'edit',
  );
  await act(async () => button('返回').props.onPress());
  expect(renderer.root.findByType(StationContentManageSheet).props.mode).toBe(
    'detail',
  );
  await act(async () => button('返回').props.onPress());
  expect(renderer.root.findByType(SecondFloorAlbumList)).toBeTruthy();
});

function albumPhoto(id: string): StationMediaAssetDTO {
  return {
    id,
    albumId: album.id,
    userId: album.userId,
    kind: 'image',
    storageProvider: 'local',
    storageKey: `photos/${id}`,
    originalFilename: `${id}.jpg`,
    mimeType: 'image/jpeg',
    caption: '',
    status: 'uploaded',
  };
}

async function openAlbum(
  session: ReturnType<typeof useMiaoxunSession> = sessionForFloor({
    stationContent: { ...emptyStationContent, albums: [album] },
  }),
) {
  await act(async () => {
    renderer = TestRenderer.create(
      <SecondFloorAlbums
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        session={session}
      />,
    );
  });
  await act(async () => {
    renderer.root.findByType(SecondFloorAlbumList).props.onOpen(album.id);
  });
}

const albumTile = (id: string) =>
  renderer.root
    .findAllByProps({ accessibilityLabel: `${id}.jpg` })
    .find(node => typeof node.props.onLongPress === 'function')!;

test('album details show an empty message only after authenticated loading succeeds', async () => {
  const pending = deferred<StationMediaAssetDTO[]>();
  const read = jest
    .spyOn(stationContentApi, 'listOwnedAlbumPhotos')
    .mockReturnValue(pending.promise);
  await openAlbum();
  expect(read).toHaveBeenCalledWith(
    'unit-test',
    album.userId,
    album.id,
    expect.anything(),
  );
  expect(text()).not.toContain('暂无照片');
  await act(async () => pending.resolve([]));
  expect(text()).toContain('暂无照片');
});

test('long pressing photos selects them and a blank tap or scroll cancels selection', async () => {
  jest
    .spyOn(stationContentApi, 'listOwnedAlbumPhotos')
    .mockResolvedValue([albumPhoto('first'), albumPhoto('second')]);
  await openAlbum();
  act(() => albumTile('first').props.onLongPress());
  expect(albumTile('first').props.accessibilityState.selected).toBe(true);
  expect(button('删除（1）')).toBeTruthy();
  act(() => albumTile('second').props.onPress());
  expect(albumTile('second').props.accessibilityState.selected).toBe(true);
  expect(button('删除（2）')).toBeTruthy();
  act(() =>
    renderer.root
      .findByProps({ testID: 'album-photo-grid-blank' })
      .props.onPress(),
  );
  expect(button('删除（2）')).toBeUndefined();
  act(() => albumTile('first').props.onLongPress());
  act(() => renderer.root.findByType(FlashList).props.onScrollBeginDrag());
  expect(albumTile('first').props.accessibilityState.selected).toBe(false);
  expect(button('删除（1）')).toBeUndefined();
});

test('thumbnail errors retain authenticated retry and give selection priority during multi-select', async () => {
  jest
    .spyOn(stationContentApi, 'listOwnedAlbumPhotos')
    .mockResolvedValue([albumPhoto('first')]);
  await openAlbum();
  const photoImage = () => albumTile('first').findByType(Image);
  expect(photoImage().props.source.headers.Authorization).toBe(
    'Bearer unit-test',
  );
  act(() => photoImage().props.onError());
  const retry = () => button('照片加载失败，点按重试');
  expect(retry().props.disabled).toBe(false);
  act(() => retry().props.onLongPress());
  expect(albumTile('first').props.accessibilityState.selected).toBe(true);
  expect(retry().props.disabled).toBe(true);
  act(() => renderer.root.findByType(FlashList).props.onScrollBeginDrag());
  act(() => retry().props.onPress());
  expect(photoImage().props.source.cache).toBe('reload');
});

test('album deletion waits for destructive confirmation and refreshes the photos', async () => {
  const photos = [albumPhoto('first'), albumPhoto('second')];
  const load = jest
    .spyOn(stationContentApi, 'listOwnedAlbumPhotos')
    .mockResolvedValueOnce(photos)
    .mockResolvedValue([]);
  const alert = jest.spyOn(Alert, 'alert');
  const remove = jest.fn(async () => undefined);
  await openAlbum(
    sessionForFloor({
      stationContent: { ...emptyStationContent, albums: [album] },
      deleteStationMediaAsset: remove,
      refreshStationContent: jest.fn(async () => emptyStationContent),
    }),
  );
  act(() => albumTile('first').props.onLongPress());
  act(() => albumTile('second').props.onPress());
  act(() => {
    button('删除（2）').props.onPress();
  });
  expect(alert.mock.lastCall?.[1]).toBe('删除 2 张照片？此操作不可撤销');
  const cancel = alert.mock.lastCall?.[2]?.find(
    option => option.style === 'cancel',
  );
  await act(async () => cancel?.onPress?.());
  expect(remove).not.toHaveBeenCalled();
  act(() => {
    button('删除（2）').props.onPress();
  });
  const accept = alert.mock.lastCall?.[2]?.find(
    option => option.style === 'destructive',
  );
  await act(async () => accept?.onPress?.());
  expect(remove.mock.calls).toEqual([['first'], ['second']]);
  expect(load).toHaveBeenCalledTimes(2);
  expect(text()).toContain('暂无照片');
});

test('inline album rename saves once on submit or blur and restores the original for blank or cancelled edits', async () => {
  jest.spyOn(stationContentApi, 'listOwnedAlbumPhotos').mockResolvedValue([]);
  const rename = jest.fn(async () => album);
  await openAlbum(
    sessionForFloor({
      stationContent: { ...emptyStationContent, albums: [album] },
      updateStationAlbum: rename,
    }),
  );
  const editName = () => {
    act(() => button('编辑相册名称').props.onPress());
    return renderer.root.findByType(TextInput).props;
  };
  let input = editName();
  act(() => input.onChangeText(' 更名 '));
  expect(text()).toContain('4 / 120');
  await act(async () => {
    input.onSubmitEditing();
    input.onBlur();
  });
  expect(rename.mock.calls).toEqual([[album.id, { title: '更名' }]]);
  input = editName();
  act(() => input.onChangeText('  '));
  await act(async () => input.onBlur());
  expect(text()).toContain(album.title);
  input = editName();
  act(() => input.onChangeText('舍弃'));
  await act(async () => {
    button('取消改名').props.onPress();
    input.onBlur();
  });
  expect(text()).toContain(album.title);
  expect(rename).toHaveBeenCalledTimes(1);
  input = editName();
  act(() => input.onChangeText('失焦保存'));
  await act(async () => input.onBlur());
  expect(rename).toHaveBeenLastCalledWith(album.id, { title: '失焦保存' });
});

test('refreshing album media counts preserves unsaved edits to album metadata', async () => {
  jest.spyOn(stationContentApi, 'listOwnedAlbumPhotos').mockResolvedValue([]);
  const withAlbum = (mediaCount: number) => (
    <SecondFloorAlbums
      theme={secondFloorTheme('auth', 'light')}
      language="zh"
      session={sessionForFloor({
        stationContent: {
          ...emptyStationContent,
          albums: [{ ...album, mediaCount }],
        },
      })}
    />
  );
  await act(async () => {
    renderer = TestRenderer.create(withAlbum(2));
  });
  await act(async () => {
    renderer.root.findByType(SecondFloorAlbumList).props.onEdit(album.id);
  });
  const title = () => renderer.root.findAllByType(TextInput)[0];
  act(() => title().props.onChangeText('未保存的名称'));
  await act(async () => renderer.update(withAlbum(1)));
  expect(title().props.value).toBe('未保存的名称');
});

test('album landing keeps one upload entry and opens the real creation flow', () => {
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorAlbums
        theme={secondFloorTheme('floor', 'light')}
        language="zh"
        session={sessionForFloor()}
      />,
    );
  });

  expect(text()).not.toContain('连接你的手机相册');
  expect(text()).not.toContain('仅在你授权后读取所选照片');
  expect(text()).not.toContain('演示图');
  expect(text()).not.toContain('选择照片并新建相册');
  const upload = button('上传照片并新建相册');
  expect(upload).toBeTruthy();
  act(() => upload.props.onPress());
  expect(renderer.root.findByType(StationCreateSheet).props.kind).toBe('album');
});

test('late album creation response after unmount cannot upload selected photos', async () => {
  const work = deferred<{ id: string }>();
  const upload = jest.fn();
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorAlbums
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        session={sessionForFloor({
          createStationAlbum: () => work.promise,
          createStationMediaAsset: upload,
        })}
      />,
    );
  });
  act(() => renderer.root.findByType(SecondFloorAlbumList).props.onCreate());
  let submit!: Promise<void>;
  act(() => {
    submit = renderer.root.findByType(StationCreateSheet).props.onSubmit({
      kind: 'album',
      title: '测试',
      description: '',
      visibility: 'private',
      media: [{ originalFilename: 'one.jpg' }],
    });
    renderer.unmount();
  });
  await act(async () => {
    work.resolve({ id: album.id });
    await submit;
  });
  expect(upload).not.toHaveBeenCalled();
});

async function placeAlbumCovers(
  albums: ReadonlyArray<{ id: string; y: number }>,
) {
  await act(async () => {
    renderer.root
      .findByType(ScrollView)
      .props.onLayout({ nativeEvent: { layout: { height: 300 } } });
    renderer.root
      .find(
        node =>
          node.type === View && node.props.testID === 'second-floor-album-grid',
      )
      .props.onLayout({ nativeEvent: { layout: { y: 150 } } });
    for (const item of albums) {
      renderer.root
        .find(
          node =>
            node.type === View &&
            node.props.testID === `second-floor-album-${item.id}`,
        )
        .props.onLayout({
          nativeEvent: { layout: { y: item.y, height: 140 } },
        });
    }
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  });
}

test('album covers use authenticated uploaded image references and defer offscreen requests', async () => {
  const open = jest.fn();
  const later = { ...album, id: 'later-album', title: '另一相册' };
  const media = [
    {
      id: 'not-ready',
      albumId: album.id,
      kind: 'image',
      status: 'pending_upload',
    },
    { id: 'real-cover', albumId: album.id, kind: 'image', status: 'uploaded' },
    { id: 'later-cover', albumId: later.id, kind: 'image', status: 'uploaded' },
  ] as unknown as Parameters<typeof SecondFloorAlbumList>[0]['mediaAssets'];
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorAlbumList
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        token="unit-token"
        albums={[album, later]}
        mediaAssets={media}
        onCreate={jest.fn()}
        onOpen={open}
        onEdit={jest.fn()}
      />,
    );
  });
  expect(renderer.root.findAllByType(Image)).toHaveLength(0);
  await placeAlbumCovers([
    { id: album.id, y: 0 },
    { id: later.id, y: 950 },
  ]);
  expect(renderer.root.findByType(Image).props.source).toEqual({
    uri: 'http://127.0.0.1:4390/api/station/media-assets/real-cover/file',
    headers: { Authorization: 'Bearer unit-token' },
  });
  act(() => button(`查看相册${album.title}`).props.onPress());
  expect(open).toHaveBeenCalledWith(album.id);
  await act(async () => {
    const scroll = renderer.root.findByType(ScrollView);
    scroll.props.onLayout({ nativeEvent: { layout: { height: 0 } } });
    scroll.props.onScroll({
      nativeEvent: {
        contentOffset: { y: 1000 },
        layoutMeasurement: { height: 300 },
      },
    });
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  });
  expect(
    renderer.root.findAllByType(Image).map(image => image.props.source.uri),
  ).toEqual([
    'http://127.0.0.1:4390/api/station/media-assets/real-cover/file',
    'http://127.0.0.1:4390/api/station/media-assets/later-cover/file',
  ]);
});

test('album cover and title share their real object and floor location without nested touch targets', () => {
  const open = jest.fn();
  const edit = jest.fn();
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorAlbumList
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        token="unit-token"
        albums={[album]}
        mediaAssets={[]}
        onCreate={jest.fn()}
        onOpen={open}
        onEdit={edit}
      />,
    );
  });
  const surfaces = renderer.root.findAllByType(AIAssistGestureSurface);
  expect(surfaces).toHaveLength(2);
  surfaces.forEach(surface => {
    expect(surface.props.object).toEqual({
      kind: 'station-album',
      id: album.id,
      title: album.title,
      scene: {
        page: 'second-floor.albums',
        label: '讯 · 二楼 · 相册',
        module: { key: 'album-grid', label: '相册列表' },
      },
    });
    expect(surface.findAllByType(AIAssistGestureSurface)).toHaveLength(1);
  });
  expect(mockAssist.askButler).not.toHaveBeenCalled();
  act(() =>
    surfaces[1].props.actions
      .find((action: { label: string }) => action.label === '妙管家')
      .onSelect(surfaces[1].props.object),
  );
  expect(mockAssist.askButler).toHaveBeenCalledWith({
    ...surfaces[1].props.object,
  });
  act(() => button(`编辑相册${album.title}`).props.onPress());
  expect(edit).toHaveBeenCalledWith(album.id);
  expect(open).not.toHaveBeenCalled();
});

test('failed album covers show a retry action and ignore old image callbacks after retry', async () => {
  const open = jest.fn();
  const media = [
    { id: 'real-cover', albumId: album.id, kind: 'image', status: 'uploaded' },
  ] as unknown as Parameters<typeof SecondFloorAlbumList>[0]['mediaAssets'];
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorAlbumList
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        token="unit-token"
        albums={[album]}
        mediaAssets={media}
        onCreate={jest.fn()}
        onOpen={open}
        onEdit={jest.fn()}
      />,
    );
  });
  await placeAlbumCovers([{ id: album.id, y: 0 }]);
  expect(text()).toContain('加载封面');
  const firstImageCallbacks = renderer.root.findByType(Image).props;
  act(() => firstImageCallbacks.onError());
  expect(text()).toContain('封面加载失败');
  expect(text()).toContain('点击重试');
  const coverSurface = renderer.root.findAllByType(AIAssistGestureSurface)[0];
  const openFromMenu = coverSurface.props.actions.find(
    (action: { label: string }) => action.label === '查看相册',
  );
  act(() => openFromMenu.onSelect(coverSurface.props.object));
  expect(open).toHaveBeenCalledWith(album.id);
  open.mockClear();
  act(() => button(`重新加载${album.title}封面`).props.onPress());
  expect(open).not.toHaveBeenCalled();
  expect(text()).toContain('加载封面');
  expect(text()).not.toContain('封面加载失败');
  expect(renderer.root.findByType(Image).props.source).toEqual({
    uri: 'http://127.0.0.1:4390/api/station/media-assets/real-cover/file',
    headers: { Authorization: 'Bearer unit-token' },
    cache: 'reload',
  });
  act(() => {
    firstImageCallbacks.onLoad();
    firstImageCallbacks.onError();
  });
  expect(text()).toContain('加载封面');
  expect(text()).not.toContain('封面加载失败');
  act(() => renderer.root.findByType(Image).props.onLoad());
  expect(text()).not.toContain('加载封面');
  expect(text()).not.toContain('点击重试');
  act(() => button(`查看相册${album.title}`).props.onPress());
  expect(open).toHaveBeenCalledWith(album.id);
});

test('file detail shows actual preview and explicit unsupported/unknown states, then returns to list', async () => {
  const props = {
    theme: secondFloorTheme('floor', 'light'),
    language: 'zh' as const,
    session: sessionForFloor({
      stationFileAsset: jest.fn(async () => ({
        ...file,
        status: 'unsupported',
        content: null,
        reference: null,
      })),
      stationContent: {
        ...emptyStationContent,
        fileAssets: [{ ...file, status: 'unsupported' }],
      },
    }),
  };
  act(() => {
    renderer = TestRenderer.create(<SecondFloorFiles {...props} />);
  });
  expect(text()).not.toContain('UTF-8');
  expect(text()).not.toContain('256KiB');
  expect(text()).not.toContain('50000字符');
  expect(text()).toContain('暂不支持处理');
  await act(async () => {
    button(`查看${file.originalFilename}`).props.onPress();
  });
  expect(text()).toContain(file.preprocessingResult.textPreview);
  const returnToFiles = button('返回文件列表');
  expect(StyleSheet.flatten(returnToFiles.props.style)).toMatchObject({
    borderColor: '#cedae5',
    borderRadius: 12,
  });
  expect(
    StyleSheet.flatten(returnToFiles.findByType(Text).props.style),
  ).toMatchObject({ color: '#425b71', fontSize: 13, fontWeight: '400' });
  act(() => button('返回文件列表').props.onPress());
  expect(button(`查看${file.originalFilename}`)).toBeTruthy();
  act(() =>
    renderer.update(
      <SecondFloorFiles
        {...props}
        session={sessionForFloor({
          stationContent: {
            ...emptyStationContent,
            fileAssets: [{ ...file, status: 'future-state' }],
          },
        })}
      />,
    ),
  );
  expect(text()).toContain('未知状态：future-state');
});

test('relationship sync prevents duplicates and reports failed empty groups; real friends still navigate', async () => {
  const work = deferred<void>();
  const refresh = jest
    .fn()
    .mockImplementationOnce(() => work.promise)
    .mockResolvedValue(undefined);
  const profile = jest.fn();
  const chat = jest.fn();
  const session = sessionForFloor({
    refreshRelationships: refresh,
    relationships: {
      ...emptyRelationships,
      friends: [
        {
          user: { id: 'friend-id', aiId: 'friend-ai' },
          profile: { nickname: '好友本人' },
        },
      ],
    },
  });
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorRelationships
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        session={session}
        onOpenProfile={profile}
        onOpenFriendThread={chat}
      />,
    );
  });
  act(() => {
    button('正在同步关系').props.onPress();
    button('正在同步关系').props.onPress();
  });
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => work.reject(new Error('关系读取失败')));
  expect(text()).toContain('未能获取记录，请重试');
  expect(text()).not.toContain('暂无记录');
  act(() => {
    button('查看好友本人的主页').props.onPress();
    button('和好友本人聊天').props.onPress();
  });
  expect(profile).toHaveBeenCalledWith('friend-ai');
  expect(chat).toHaveBeenCalledWith('friend-id');
  await act(async () => button('重试同步').props.onPress());
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(text()).toContain('暂无记录');
});

test('assets preserve real transactions on refresh failure without fabricating totals', async () => {
  const work = deferred<[]>();
  const entries = [
    {
      id: 'entry-1',
      userId: 'owner',
      amount: -3,
      title: '真实支出',
      description: '真实说明',
      eventType: 'spend',
      createdAt: '2026-10-12T04:00:00Z',
    },
  ];
  const load = jest
    .fn()
    .mockResolvedValueOnce(entries)
    .mockImplementationOnce(() => work.promise)
    .mockResolvedValue([]);
  await act(async () => {
    renderer = TestRenderer.create(
      <SecondFloorAssets
        theme={secondFloorTheme('auth', 'dark')}
        language="zh"
        miaoPoints={7}
        onLoadEntries={load}
      />,
    );
  });
  expect(text()).toContain('真实支出');
  expect(text()).toContain('-3');
  expect(text()).not.toContain('累计');
  act(() => {
    button('刷新流水').props.onPress();
    button('刷新流水').props.onPress();
  });
  expect(load).toHaveBeenCalledTimes(2);
  await act(async () => work.reject(new Error('流水读取失败')));
  expect(text()).toContain('流水读取失败');
  expect(text()).toContain('真实支出');
  await act(async () => button('重试加载流水').props.onPress());
  expect(text()).toContain('暂无妙点流水');
});

test('information expands actual notice content without inventing AI decisions or marking it read', () => {
  const onOpenNotices = jest.fn();
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorInformation
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        unreadCount={1}
        notices={[
          {
            id: 'notice-1',
            kind: 'friend.accepted',
            title: '用户通知标题',
            body: '这段内容只来自通知记录',
            readAt: null,
            createdAt: '2026-10-12T04:00:00Z',
          },
        ]}
        onOpenNotices={onOpenNotices}
      />,
    );
  });
  const notice = () => button('用户通知标题，未读');
  expect(notice().props.accessibilityState.expanded).toBe(false);
  expect(renderer.root.findAllByType(ChevronDown)).toHaveLength(1);
  expect(renderer.root.findAllByType(ChevronUp)).toHaveLength(0);
  const status = renderer.root
    .findAllByType(Text)
    .find(node => ['已读', '未读'].includes(node.props.children))!;
  const statusStyle = StyleSheet.flatten(status.props.style);
  expect(status.props.numberOfLines).toBe(1);
  expect(statusStyle.flexShrink).toBe(1);
  expect(StyleSheet.flatten(status.parent?.props.style).maxWidth).toBe('28%');
  act(() => notice().props.onPress());
  expect(notice().props.accessibilityState.expanded).toBe(true);
  expect(renderer.root.findAllByType(ChevronDown)).toHaveLength(0);
  expect(renderer.root.findAllByType(ChevronUp)).toHaveLength(1);
  expect(text()).toContain('这段内容只来自通知记录');
  expect(text()).toContain('未读');
  expect(text()).toContain('AI 信息整理尚未开放');
  expect(text()).not.toContain('已提取');
  const fullContent = renderer.root
    .findAllByType(Text)
    .find(
      node =>
        node.props.selectable &&
        node.props.children === '这段内容只来自通知记录',
    )!;
  expect(fullContent).toBeTruthy();
  let ancestor = fullContent.parent;
  while (ancestor) {
    expect(ancestor.props.accessibilityRole).not.toBe('button');
    ancestor = ancestor.parent;
  }
  expect(onOpenNotices).not.toHaveBeenCalled();
  act(() => notice().props.onPress());
  expect(notice().props.accessibilityState.expanded).toBe(false);
  act(() => button('查看应用通知，1 条未读').props.onPress());
  expect(onOpenNotices).toHaveBeenCalledTimes(1);
});

test('diary save failure is announced in the editor, keeps its draft and allows retry', async () => {
  const work = deferred<void>();
  const createDiary = jest
    .fn()
    .mockImplementationOnce(() => work.promise)
    .mockResolvedValueOnce(undefined);
  const onBusyChange = jest.fn();
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorPublish
        theme={secondFloorTheme('floor', 'light')}
        language="zh"
        session={sessionForFloor({ createStationDiary: createDiary })}
        onOpenPostComposer={jest.fn()}
        onBusyChange={onBusyChange}
      />,
    );
  });
  act(() => button('写日记').props.onPress());
  const draft = '失败后仍然保留的日记草稿';
  act(() => renderer.root.findByType(TextInput).props.onChangeText(draft));
  act(() => button('保存').props.onPress());
  expect(createDiary).toHaveBeenCalledTimes(1);
  expect(createDiary).toHaveBeenLastCalledWith(
    expect.objectContaining({ body: draft }),
  );
  expect(onBusyChange).toHaveBeenLastCalledWith(true);
  await act(async () => work.reject(new Error('日记服务暂不可用')));
  expect(renderer.root.findByType(StationCreateSheet).props.isSaving).toBe(
    false,
  );
  expect(renderer.root.findByType(TextInput).props.value).toBe(draft);
  expect(
    renderer.root.findByProps({ accessibilityRole: 'alert' }).props.children,
  ).toBe('日记服务暂不可用');
  expect(onBusyChange).toHaveBeenLastCalledWith(false);
  await act(async () => button('保存').props.onPress());
  expect(createDiary).toHaveBeenCalledTimes(2);
  expect(createDiary).toHaveBeenLastCalledWith(
    expect.objectContaining({ body: draft }),
  );
  expect(renderer.root.findAllByType(StationCreateSheet)).toHaveLength(0);
  expect(text()).toContain('发布动态');
});

test('publish actions remain scrollable with bottom breathing room', () => {
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorPublish
        theme={secondFloorTheme('floor', 'light')}
        language="zh"
        session={sessionForFloor()}
        onOpenPostComposer={jest.fn()}
      />,
    );
  });
  const scroller = renderer.root.findByType(ScrollView);
  const contentStyle = StyleSheet.flatten(scroller.props.contentContainerStyle);
  expect(StyleSheet.flatten(scroller.props.style).flex).toBe(1);
  expect(contentStyle.flexGrow).toBe(1);
  expect(contentStyle.paddingBottom).toBeGreaterThanOrEqual(24);
  expect(scroller.props.keyboardShouldPersistTaps).toBe('handled');
  expect(text()).toContain('发布动态');
  expect(text()).toContain('写日记');
});

test('second-floor privacy does not duplicate Agent authorization management', () => {
  const onOpenSettings = jest.fn();
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorPermissions
        theme={secondFloorTheme('auth', 'light')}
        language="zh"
        onOpenSettings={onOpenSettings}
      />,
    );
  });
  expect(text()).toContain('账号与隐私');
  expect(text()).toContain('打开账号设置');
  expect(text()).not.toContain('已授权 Agent');
  expect(text()).not.toContain('读取相册');
  expect(button('移除相册管理')).toBeUndefined();
  expect(button('更新相册管理授权')).toBeUndefined();
  expect(button('打开相册管理')).toBeUndefined();
  const actions = renderer.root.findAll(
    node => typeof node.props.onPress === 'function',
  );
  expect(actions).toHaveLength(1);
  expect(actions[0].props.accessibilityRole).toBe('button');
  expect(actions[0].props.onPress).toBe(onOpenSettings);
  act(() => actions[0].props.onPress());
  expect(onOpenSettings).toHaveBeenCalledTimes(1);
});

test('second-floor permissions keep disconnected services and payment settings unavailable', () => {
  act(() => {
    renderer = TestRenderer.create(
      <SecondFloorPermissions
        theme={secondFloorTheme('floor', 'light')}
        language="zh"
        onOpenSettings={jest.fn()}
      />,
    );
  });
  const serviceLabels = [
    '微信 · 消息与联系人',
    '邮箱 · 邮件读取与整理',
    '日历 · 日程读取与提醒',
  ];
  const switches = renderer.root
    .findAllByType(View)
    .filter(node => node.props.accessibilityRole === 'switch');
  expect(switches).toHaveLength(3);
  expect(switches.map(node => node.props.accessibilityLabel)).toEqual(
    serviceLabels,
  );
  expect(new Set(switches.map(node => node.parent)).size).toBe(3);
  switches.forEach(node => {
    expect(node.props.accessibilityState).toEqual({
      disabled: true,
      checked: false,
    });
    expect(node.props.onPress).toBeUndefined();
    expect(node.props.onValueChange).toBeUndefined();
    expect(
      node
        .parent!.findAllByType(Text)
        .some(child => child.props.children === '尚未接入 · 暂不可管理'),
    ).toBe(true);
  });
  expect(text()).toContain('支付能力尚未开放');
  expect(text()).toContain('单次支付限额');
  expect(text()).not.toContain('¥200');
  expect(text()).not.toContain('已授权 · 可随时撤回');
  expect(
    renderer.root.findAllByProps({ accessibilityRole: 'slider' }),
  ).toHaveLength(0);
  const saveSettings = renderer.root.findAll(
    node =>
      node.props.accessibilityRole === 'button' &&
      node.props.accessibilityLabel === '保存设置',
  );
  expect(saveSettings.length).toBeGreaterThan(0);
  saveSettings.forEach(node => {
    expect(node.props.accessibilityState).toEqual({ disabled: true });
    expect(node.props.onPress).toBeUndefined();
  });
  expect(
    renderer.root.findAll(node => typeof node.props.onPress === 'function'),
  ).toHaveLength(1);
});
