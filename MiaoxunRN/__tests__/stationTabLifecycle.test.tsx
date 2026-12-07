import React from 'react';
import { Dimensions, Modal, ScrollView, View, StyleSheet } from 'react-native';
import {
  GestureStateManager,
  PointerType,
  State,
  type GestureTouchEvent,
  type PanGesture,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import {
  getAnimatedStyle,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import ReactTestRenderer from 'react-test-renderer';

import * as AIAssist from '../src/features/assist/AIAssistProvider';
import {
  emptyProfile,
  emptyStationContent,
} from '../src/features/session/sessionDefaults';
import { useMiaoxunSession } from '../src/features/session/useMiaoxunSession';
import { StationScreen } from '../src/features/station/StationScreen';
import type { StationTab } from '../src/features/station/stationTypes';
import { palettes } from '../src/shared/theme';

const mockPanelMounted = jest.fn();
const mockPanelUnmounted = jest.fn();

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-reanimated'),
  // Native scrollTo is unavailable in Jest. Forward its call to the mounted
  // ScrollView so we can assert the worklet targets the panel's own ref.
  scrollTo: (
    ref: AnimatedRef<ScrollView>,
    x: number,
    y: number,
    animated: boolean,
  ) => ref.current?.scrollTo({ x, y, animated }),
}));

jest.mock('../src/features/station/useAvatar3d', () => ({
  useAvatar3d: () => ({
    bootstrap: null,
    errorMessage: '',
    refresh: jest.fn(async () => undefined),
    status: 'ready',
  }),
}));

jest.mock('../src/features/station/StationHeader', () => {
  const ReactModule = require('react');
  const { View: NativeView } = require('react-native');
  return {
    STATION_COLLAPSE_SCROLL_DISTANCE: 72,
    STATION_EXPAND_SCROLL_DISTANCE: 16,
    // The real card renders the 3D stage inside its avatar cell; keep that
    // relationship so these lifecycle assertions stay meaningful.
    StationProfileHeader: ({
      collapsed,
      collapseProgress,
      stage,
    }: {
      collapsed?: boolean;
      collapseProgress?: SharedValue<number>;
      stage?: unknown;
    }) =>
      ReactModule.createElement(
        NativeView,
        { collapsed, collapseProgress, testID: 'station-profile' },
        stage as never,
      ),
    StationTabs: () =>
      ReactModule.createElement(NativeView, { testID: 'station-tabs' }),
  };
});

jest.mock('../src/features/station/StationPageHeading', () => {
  const ReactModule = require('react');
  const { View: NativeView } = require('react-native');
  return {
    StationPageHeading: () =>
      ReactModule.createElement(NativeView, { testID: 'station-heading' }),
  };
});

jest.mock('../src/features/station/StationAvatarSpace', () => {
  const ReactModule = require('react');
  const {
    Pressable: NativePressable,
    View: NativeView,
  } = require('react-native');
  return {
    StationAvatarSpace: ({
      active,
      onOpenCoreAgent,
    }: {
      active: boolean;
      onOpenCoreAgent?: () => void;
    }) => {
      ReactModule.useEffect(() => {
        mockPanelMounted('avatar');
        return () => mockPanelUnmounted('avatar');
      }, []);
      return ReactModule.createElement(
        NativeView,
        { testID: 'station-avatar', active },
        ReactModule.createElement(NativePressable, {
          onPress: onOpenCoreAgent,
          testID: 'station-avatar-agent',
        }),
      );
    },
  };
});

jest.mock('../src/features/station/StationAgentsPanel', () => {
  const ReactModule = require('react');
  const { View: NativeView } = require('react-native');
  return {
    StationAgentsPanel: () => {
      ReactModule.useEffect(() => {
        mockPanelMounted('agents');
        return () => mockPanelUnmounted('agents');
      }, []);
      return ReactModule.createElement(NativeView, {
        testID: 'station-panel-agents',
      });
    },
  };
});

jest.mock('../src/features/station/StationPostsPanel', () => {
  const ReactModule = require('react');
  const { View: NativeView } = require('react-native');
  return {
    StationPostsPanel: () => {
      ReactModule.useEffect(() => {
        mockPanelMounted('posts');
        return () => mockPanelUnmounted('posts');
      }, []);
      return ReactModule.createElement(NativeView, {
        testID: 'station-panel-posts',
      });
    },
  };
});

const action = jest.fn();
const asyncAction = jest.fn(async () => undefined);
const session = {
  appearance: 'light',
  token: 'token',
  user: {
    aiId: '900000000000001',
    presenceMode: 'online',
  },
  profile: emptyProfile,
  relationships: { following: [], followers: [], friends: [] },
  stationContent: emptyStationContent,
  agents: [],
  agentReadiness: {},
  ownedAgents: [],
  modules: {},
  setAgentEnabled: asyncAction,
  deleteStationPost: asyncAction,
  createStationSiteDraft: asyncAction,
  createStationFileAsset: asyncAction,
  listMiaoPointLedger: asyncAction,
} as unknown as ReturnType<typeof useMiaoxunSession>;

function stationScreen(tab: StationTab, active = true) {
  return (
    <AIAssist.AIAssistProvider onAskButler={action} routeKey="station">
      <StationScreen
        active={active}
        language="zh"
        onActionError={action}
        onActionMessage={action}
        onCopyAIID={action}
        onOpenAgentThread={action}
        onOpenAvatar3d={action}
        onOpenLocation={action}
        onOpenQRCode={action}
        onSelectStationTab={action}
        palette={palettes.light}
        renderUserAvatar={() => <View />}
        selectedStationTab={tab}
        session={session}
      />
    </AIAssist.AIAssistProvider>
  );
}

const headerGestureId = 'station-header-vertical-drag';
const fixedHeaderGesture = () =>
  getByGestureTestId(headerGestureId) as PanGesture;

function headerDrag() {
  const gesture = fixedHeaderGesture();
  const { jsEventHandler } = gesture.detectorCallbacks;
  if (!jsEventHandler) throw new Error('Station header gesture is unavailable');
  const controller = createGestureController(gesture);
  const position = (dx: number, dy: number) => ({
    // The header itself moves during the drag. Keep the local coordinates
    // fixed to exercise the absolute touch coordinates used for tracking.
    x: 20,
    y: 20,
    absoluteX: 100 + dx,
    absoluteY: 250 + dy,
    numberOfPointers: 1,
  });
  let current = position(0, 0);
  let active = false;
  const activation = jest
    .spyOn(GestureStateManager, 'activate')
    .mockImplementation(() => {
      active = true;
      controller.activate(current);
    });
  const touch = (eventType: GestureTouchEvent['eventType']) => {
    const point = { ...current, id: 1 };
    jsEventHandler({
      handlerTag: gesture.handlerTag,
      numberOfTouches: 1,
      state: active ? State.ACTIVE : State.BEGAN,
      eventType,
      allTouches: [point],
      changedTouches: [point],
      pointerType: PointerType.TOUCH,
    });
  };
  return {
    activation,
    begin() {
      active = false;
      current = position(0, 0);
      activation.mockClear();
      controller.begin(current);
      touch(1);
    },
    move(dx: number, dy: number) {
      current = position(dx, dy);
      touch(2);
      if (active) controller.update(current);
    },
    releaseAt: (dx: number, dy: number) => controller.end(position(dx, dy)),
    cancel: () => controller.cancel(current),
  };
}

describe('Station tab lifecycle', () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  const panelScroll = () =>
    renderer!.root
      .findAllByType(ScrollView)
      .find(node => node.props.testID === 'station-panel-scroll-posts')!;
  const card = () => renderer!.root.findByProps({ testID: 'station-profile' });
  const progress = () => card().props.collapseProgress.value as number;
  const advanceFrame = () =>
    ReactTestRenderer.act(async () => jest.advanceTimersByTime(17));
  const onScroll = (y: number) =>
    panelScroll().props.onScroll({ nativeEvent: { contentOffset: { y } } });
  const measurePanel = (contentHeight = 758) => {
    ReactTestRenderer.act(() => {
      const scroll = panelScroll();
      scroll.props.onLayout({ nativeEvent: { layout: { height: 500 } } });
      renderer!.root
        .findByProps({ testID: 'station-profile-measure' })
        .props.onLayout({
          nativeEvent: { layout: { height: 250, width: 320, x: 0, y: 0 } },
        });
      scroll.props.onContentSizeChange(320, contentHeight);
    });
  };
  const scrollTo = () =>
    (panelScroll().instance as unknown as { scrollTo: jest.Mock }).scrollTo;
  // Jest loads Reanimated's native helper while tsc sees the web stub.
  const readAnimatedStyle =
    getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;
  const spacerHeight = () =>
    readAnimatedStyle(
      renderer!.root
        .findAllByProps({ testID: 'station-collapse-spacer' })
        .find(node => node.props.jestAnimatedStyle)!,
    ).height;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(async () => {
    await ReactTestRenderer.act(async () => renderer?.unmount());
    renderer = undefined;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps the profile card and 3D avatar above both tabs', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });
    expect(
      renderer!.root.findByProps({ testID: 'station-profile' }),
    ).toBeTruthy();
    expect(mockPanelMounted.mock.calls.map(([tab]) => tab)).toEqual([
      'avatar',
      'posts',
    ]);
    expect(
      renderer!.root.findByProps({ testID: 'station-panel-scroll-posts' }),
    ).toBeTruthy();

    ReactTestRenderer.act(() => {
      renderer!.update(stationScreen('agents'));
    });
    expect(
      renderer!.root.findByProps({ testID: 'station-profile' }),
    ).toBeTruthy();
    expect(mockPanelMounted.mock.calls.map(([tab]) => tab)).toEqual([
      'avatar',
      'posts',
      'agents',
    ]);
    expect(mockPanelUnmounted).not.toHaveBeenCalled();
    const posts = renderer!.root.findByProps({
      testID: 'station-posts-retained',
    });
    expect(posts.props.accessibilityElementsHidden).toBe(true);
    expect(posts.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(posts.props.pointerEvents).toBe('none');

    ReactTestRenderer.act(() => {
      renderer!.update(stationScreen('posts'));
    });
    expect(mockPanelUnmounted.mock.calls.map(([tab]) => tab)).toEqual([
      'agents',
    ]);
    expect(
      renderer!.root.findByProps({ testID: 'station-posts-retained' }).props
        .accessibilityElementsHidden,
    ).toBe(false);
  });

  it('pauses the 3D avatar when station is inactive without remounting it', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });
    ReactTestRenderer.act(() => {
      renderer!.update(stationScreen('posts', false));
    });
    expect(
      renderer!.root.findByProps({ testID: 'station-avatar' }).props.active,
    ).toBe(false);
    ReactTestRenderer.act(() => {
      renderer!.update(stationScreen('agents', true));
    });
    expect(
      renderer!.root.findByProps({ testID: 'station-avatar' }).props.active,
    ).toBe(true);
    expect(mockPanelUnmounted).not.toHaveBeenCalledWith('avatar');
  });

  it('does not mount the agents panel before it is selected', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });
    expect(
      renderer!.root.findAllByProps({ testID: 'station-panel-agents' }),
    ).toHaveLength(0);
  });

  it('keeps the profile card scroll-collapsible when the panel is empty', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });

    const scroll = panelScroll();
    const measuredProfile = () =>
      renderer!.root.findByProps({ testID: 'station-profile-measure' });
    const header = renderer!.root.findByProps({ testID: 'station-top-header' });
    // The resizable profile and switch must stay outside the list's clipped
    // viewport; a native sticky wrapper can expose rows above the switch.
    expect(scroll.findAllByProps({ testID: 'station-profile' })).toHaveLength(
      0,
    );
    expect(scroll.findAllByProps({ testID: 'station-tabs' })).toHaveLength(0);
    expect(header.findByProps({ testID: 'station-profile' })).toBeTruthy();
    expect(header.findByProps({ testID: 'station-tabs' })).toBeTruthy();
    expect(scroll.props.stickyHeaderIndices).toBeUndefined();
    expect(StyleSheet.flatten(scroll.props.style).overflow).toBe('hidden');
    ReactTestRenderer.act(() => {
      measuredProfile().props.onLayout({
        nativeEvent: { layout: { height: 0, width: 320, x: 0, y: 0 } },
      });
      scroll.props.onLayout({ nativeEvent: { layout: { height: 500 } } });
    });
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).minHeight,
    ).toBe(Dimensions.get('window').height + 72);
    ReactTestRenderer.act(() => {
      measuredProfile().props.onLayout({
        nativeEvent: { layout: { height: 250, width: 320, x: 0, y: 0 } },
      });
    });
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).minHeight,
    ).toBe(758);
    scroll.props.onContentSizeChange(320, 758);

    await ReactTestRenderer.act(async () => onScroll(36));
    await advanceFrame();
    expect(progress()).toBeCloseTo(0.5);
    expect(card().props.collapsed).toBe(false);
    expect(spacerHeight()).toBeCloseTo(36);

    await ReactTestRenderer.act(async () => onScroll(72));
    await advanceFrame();
    expect(progress()).toBe(1);
    expect(card().props.collapsed).toBe(true);
    expect(spacerHeight()).toBe(72);

    ReactTestRenderer.act(() => {
      scroll.props.onLayout({ nativeEvent: { layout: { height: 686 } } });
    });
    // The content extent is reserved once for the collapsed viewport, so the
    // native scroll range does not move while the card resizes on scroll.
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).minHeight,
    ).toBe(758);

    await ReactTestRenderer.act(async () => onScroll(17));
    await advanceFrame();
    expect(progress()).toBeCloseTo(17 / 72);
    expect(card().props.collapsed).toBe(true);
    await ReactTestRenderer.act(async () => onScroll(16));
    await advanceFrame();
    expect(progress()).toBeCloseTo(16 / 72);
    expect(card().props.collapsed).toBe(false);
  });

  it('rebuilds the reserved scroll extent after a window size change', async () => {
    const originalWindow = Dimensions.get('window');
    const originalScreen = Dimensions.get('screen');
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });

    const scroll = panelScroll();
    const measuredProfile = () =>
      renderer!.root.findByProps({ testID: 'station-profile-measure' });
    ReactTestRenderer.act(() => {
      scroll.props.onLayout({ nativeEvent: { layout: { height: 500 } } });
      measuredProfile().props.onLayout({
        nativeEvent: { layout: { height: 250, width: 320, x: 0, y: 0 } },
      });
    });
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).minHeight,
    ).toBe(758);

    try {
      await ReactTestRenderer.act(async () => {
        Dimensions.set({
          screen: { ...originalScreen, height: originalScreen.height + 200 },
          window: { ...originalWindow, height: originalWindow.height + 200 },
        });
      });
      ReactTestRenderer.act(() => {
        scroll.props.onLayout({ nativeEvent: { layout: { height: 650 } } });
        measuredProfile().props.onLayout({
          nativeEvent: { layout: { height: 350, width: 420, x: 0, y: 0 } },
        });
      });
      expect(
        StyleSheet.flatten(scroll.props.contentContainerStyle).minHeight,
      ).toBe(1008);
    } finally {
      await ReactTestRenderer.act(async () => {
        Dimensions.set({ screen: originalScreen, window: originalWindow });
      });
    }
  });

  it('rebuilds a collapsed height-only resize without waiting for an unchanged profile layout', async () => {
    const originalWindow = Dimensions.get('window');
    const originalScreen = Dimensions.get('screen');
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });
    const scroll = panelScroll();
    const measuredProfile = () =>
      renderer!.root.findByProps({ testID: 'station-profile-measure' });
    const contentMinHeight = () =>
      StyleSheet.flatten(scroll.props.contentContainerStyle).minHeight;

    ReactTestRenderer.act(() => {
      scroll.props.onLayout({ nativeEvent: { layout: { height: 500 } } });
      measuredProfile().props.onLayout({
        nativeEvent: { layout: { height: 250, width: 320, x: 0, y: 0 } },
      });
    });
    await ReactTestRenderer.act(async () => onScroll(72));
    await advanceFrame();
    ReactTestRenderer.act(() => {
      measuredProfile().props.onLayout({
        nativeEvent: { layout: { height: 64, width: 320, x: 0, y: 0 } },
      });
      scroll.props.onLayout({ nativeEvent: { layout: { height: 686 } } });
    });
    expect(contentMinHeight()).toBe(758);

    try {
      await ReactTestRenderer.act(async () => {
        Dimensions.set({
          screen: { ...originalScreen, height: originalScreen.height + 200 },
          window: { ...originalWindow, height: originalWindow.height + 200 },
        });
      });
      // The 64pt profile frame is unchanged, so native onLayout is deduplicated.
      ReactTestRenderer.act(() => {
        scroll.props.onLayout({ nativeEvent: { layout: { height: 886 } } });
      });
      expect(contentMinHeight()).toBe(958);

      ReactTestRenderer.act(() => {
        onScroll(0);
        measuredProfile().props.onLayout({
          nativeEvent: { layout: { height: 320, width: 320, x: 0, y: 0 } },
        });
        scroll.props.onLayout({ nativeEvent: { layout: { height: 630 } } });
      });
      expect(contentMinHeight()).toBe(958);
    } finally {
      await ReactTestRenderer.act(async () => {
        Dimensions.set({ screen: originalScreen, window: originalWindow });
      });
    }
  });

  it('drives the empty-panel collapse from vertical gestures that start in the fixed header', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });
    measurePanel();

    const drag = headerDrag();
    for (const [dx, dy] of [
      [24, -4],
      [0, -8],
      [10, -14],
      [0, 20],
    ]) {
      await ReactTestRenderer.act(async () => {
        drag.begin();
        drag.move(dx, dy);
        drag.releaseAt(dx, dy);
      });
      expect(drag.activation).not.toHaveBeenCalled();
      expect(progress()).toBe(0);
    }

    await ReactTestRenderer.act(async () => {
      drag.begin();
      drag.move(0, -9);
      drag.move(0, -45);
    });
    expect(drag.activation).toHaveBeenCalledTimes(1);
    expect(progress()).toBeCloseTo(0.5);
    expect(card().props.collapsed).toBe(false);

    await ReactTestRenderer.act(async () => {
      drag.move(0, -21);
    });
    expect(progress()).toBeCloseTo(12 / 72);
    expect(card().props.collapsed).toBe(false);
    expect(scrollTo()).toHaveBeenLastCalledWith({
      x: 0,
      y: 12,
      animated: false,
    });

    await ReactTestRenderer.act(async () => drag.releaseAt(0, -100));
    expect(progress()).toBeCloseTo(12 / 72);
    expect(scrollTo()).toHaveBeenLastCalledWith({
      x: 0,
      y: 12,
      animated: true,
    });
  });

  it('keeps the reverse gesture available while viewport and content size reports are out of sync', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });

    const scroll = panelScroll();
    measurePanel();
    await ReactTestRenderer.act(async () => onScroll(72));
    await advanceFrame();

    // The collapsed viewport arrives before its matching content-size event.
    // The known 72pt gesture range must remain usable meanwhile.
    ReactTestRenderer.act(() => {
      scroll.props.onLayout({ nativeEvent: { layout: { height: 686 } } });
    });
    const drag = headerDrag();
    await ReactTestRenderer.act(async () => {
      drag.begin();
      drag.move(0, 20);
      drag.move(0, 40);
    });
    expect(drag.activation).toHaveBeenCalledTimes(1);
    expect(progress()).toBeCloseTo(52 / 72);
  });

  it('preserves a deep offset for a short reverse drag while content size catches up', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });

    const scroll = panelScroll();
    measurePanel(1000);
    await ReactTestRenderer.act(async () => onScroll(300));
    await advanceFrame();

    ReactTestRenderer.act(() => {
      scroll.props.onLayout({ nativeEvent: { layout: { height: 686 } } });
    });
    scroll.props.onContentSizeChange(320, 200);
    scrollTo().mockClear();

    const drag = headerDrag();
    await ReactTestRenderer.act(async () => {
      drag.begin();
      drag.move(0, 12);
      drag.move(0, 24);
    });
    expect(drag.activation).toHaveBeenCalledTimes(1);
    expect(scrollTo()).toHaveBeenCalledWith({
      x: 0,
      y: 288,
      animated: false,
    });
  });

  it('continues from the panel offset after direct scrolling and cancelled header drags', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });
    measurePanel();
    await ReactTestRenderer.act(async () => onScroll(32));
    await advanceFrame();

    const drag = headerDrag();
    await ReactTestRenderer.act(async () => {
      drag.begin();
      drag.move(0, -12);
      drag.move(0, -52);
    });
    scrollTo().mockClear();
    await ReactTestRenderer.act(async () => drag.cancel());
    await advanceFrame();
    expect(drag.activation).toHaveBeenCalledTimes(1);
    expect(progress()).toBe(1);
    expect(card().props.collapsed).toBe(true);
    expect(scrollTo()).toHaveBeenLastCalledWith({
      x: 0,
      y: 72,
      animated: false,
    });

    const reverse = headerDrag();
    await ReactTestRenderer.act(async () => {
      reverse.begin();
      reverse.move(0, 9);
      reverse.move(0, 70);
      reverse.releaseAt(0, 70);
    });
    await advanceFrame();
    expect(reverse.activation).toHaveBeenCalledTimes(1);
    expect(progress()).toBeCloseTo(11 / 72);
    expect(card().props.collapsed).toBe(false);
    expect(scrollTo()).toHaveBeenLastCalledWith({
      x: 0,
      y: 11,
      animated: true,
    });

    await ReactTestRenderer.act(async () => onScroll(72));
    await advanceFrame();
    expect(progress()).toBe(1);
  });

  it('does not capture an upward drag when the fixed header is already at the panel limit', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });
    measurePanel(572);
    await ReactTestRenderer.act(async () => onScroll(72));
    await advanceFrame();

    const drag = headerDrag();
    await ReactTestRenderer.act(async () => {
      drag.begin();
      drag.move(0, -20);
      drag.releaseAt(0, -20);
    });
    expect(drag.activation).not.toHaveBeenCalled();
    expect(progress()).toBe(1);
  });

  it('does not enable header capture while the retained station is inactive or assist is active', async () => {
    const useAssist = AIAssist.useAIAssist;
    let assistActive = false;
    jest.spyOn(AIAssist, 'useAIAssist').mockImplementation(() => ({
      ...useAssist(),
      isActive: assistActive,
    }));
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts', false));
    });
    measurePanel();
    expect(fixedHeaderGesture().config.enabled).toBe(false);

    assistActive = true;
    await ReactTestRenderer.act(async () => {
      renderer!.update(stationScreen('posts'));
    });
    expect(fixedHeaderGesture().config.enabled).toBe(false);
    expect(panelScroll().props.scrollEnabled).toBe(false);

    assistActive = false;
    await ReactTestRenderer.act(async () => {
      renderer!.update(stationScreen('posts'));
    });
    expect(fixedHeaderGesture().config.enabled).toBe(true);
    expect(panelScroll().props.scrollEnabled).toBe(true);
  });

  it('opens the 3D agent conversation without creating a content page', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(stationScreen('posts'));
    });

    const contentModal = () =>
      renderer!.root
        .findAllByType(Modal)
        .find(
          modal =>
            modal.props.animationType === 'fade' &&
            modal.props.presentationStyle === 'fullScreen',
        );
    expect(contentModal()?.props.visible).toBe(false);

    measurePanel();
    const drag = headerDrag();
    await ReactTestRenderer.act(async () => {
      drag.begin();
      drag.move(0, -4);
      drag.releaseAt(0, -4);
    });
    expect(drag.activation).not.toHaveBeenCalled();
    expect(progress()).toBe(0);

    ReactTestRenderer.act(() => {
      renderer!.root
        .findByProps({ testID: 'station-avatar-agent' })
        .props.onPress();
    });

    expect(contentModal()?.props.visible).toBe(false);
    expect(action).toHaveBeenCalledWith('model-3d');
  });
});
