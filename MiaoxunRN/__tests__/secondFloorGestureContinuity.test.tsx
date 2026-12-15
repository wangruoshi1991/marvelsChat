jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/features/ai/useAITasks', () => ({
  useAITasks: () => ({
    tasks: [],
    loading: false,
    hasLoaded: true,
    error: '',
    refresh: jest.fn(),
  }),
}));

import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import {
  AccessibilityInfo,
  NativeModules,
  Platform,
  ScrollView,
  View,
} from 'react-native';
import { makeMutable, withSpring, withTiming } from 'react-native-reanimated';
import {
  floorAnimatedStyle,
  floorGestureIds,
  secondFloorGestureHarness,
} from '../__fixtures__/secondFloorDrag';
import { mockThreadList } from '../__fixtures__/threadList';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import { ThemedSecondFloor } from '../__fixtures__/themedSecondFloor';
import { AIAssistProvider } from '../src/features/assist/AIAssistProvider';
import { palettes } from '../src/shared/theme';
import { defaultUIPreferences } from '../src/features/ui/uiPreferences';
import {
  emptyProfile,
  emptyRelationships,
  emptyStationContent,
} from '../src/features/session/sessionDefaults';
import type { useMiaoxunSession } from '../src/features/session/useMiaoxunSession';

jest.mock('react-native-reanimated', () => {
  const reanimated = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...reanimated,
    withSpring: jest.fn(reanimated.withSpring),
    withTiming: jest.fn(reanimated.withTiming),
  };
});

const actualMotion = jest.requireActual<
  typeof import('react-native-reanimated')
>('react-native-reanimated');
const viewport = { width: 390, height: 800 };
const provider = (children: React.ReactNode) => (
  <AIAssistProvider routeKey="second-floor-continuity" onAskButler={jest.fn()}>
    {children}
  </AIAssistProvider>
);
const session = (distance?: number) => {
  const uiPreferences = defaultUIPreferences();
  if (distance !== undefined)
    uiPreferences.gestures['secondFloor.swipeToExit']!.distance = distance;
  return {
    token: 'isolated-fixture',
    appearance: 'light',
    language: 'zh',
    profile: emptyProfile,
    stationContent: emptyStationContent,
    agents: [],
    ownedAgents: [],
    agentReadiness: {},
    relationships: emptyRelationships,
    notices: [],
    unreadNoticeCount: 0,
    uiPreferences,
  } as unknown as ReturnType<typeof useMiaoxunSession>;
};
const floor = (
  props: Partial<React.ComponentProps<typeof ThemedSecondFloor>>,
) =>
  provider(
    <ThemedSecondFloor
      scheme="auth"
      language="zh"
      session={session()}
      onClose={jest.fn()}
      onOpenFriendThread={jest.fn()}
      onOpenProfile={jest.fn()}
      onOpenSettings={jest.fn()}
      onOpenDeleteAccount={jest.fn()}
      onOpenNotices={jest.fn()}
      onOpenPostComposer={jest.fn()}
      {...props}
    />,
  );
let tree: Renderer.ReactTestRenderer | undefined;
const input = (events: () => void) =>
  act(async () => {
    events();
    jest.runAllTicks();
  });
const advance = (ms = 17) => input(() => jest.advanceTimersByTime(ms));
const motionSetting = (reduceMotion: boolean) =>
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(reduceMotion);
const translateY = (testID: string) => {
  const transform = floorAnimatedStyle(tree!.root, testID).transform;
  if (!Array.isArray(transform))
    throw new Error(`Missing transform for ${testID}`);
  return (
    transform.find(value => 'translateY' in value) as { translateY: number }
  ).translateY;
};

beforeEach(() => {
  jest.useFakeTimers();
  jest
    .mocked(withSpring)
    .mockReset()
    .mockImplementation(actualMotion.withSpring);
  jest
    .mocked(withTiming)
    .mockReset()
    .mockImplementation(actualMotion.withTiming);
  (NativeModules.MiaoxunHapticsModule.trigger as jest.Mock).mockClear();
  jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({
    ...viewport,
    scale: 3,
    fontScale: 1,
  });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test.each([false, true])(
  'conversation snapshot refresh cannot jump a held second-floor pull back to its last delta (Reduce Motion %s)',
  async reduceMotion => {
    motionSetting(reduceMotion);
    const progress = makeMutable(0);
    const open = jest.fn(() => {
      progress.value = 1;
    });
    const onPreview = jest.fn();
    const screen = () =>
      provider(
        <ThreadListScreen
          palette={palettes.light}
          language="zh"
          threadList={mockThreadList([])}
          agents={[]}
          notices={[]}
          unreadNoticeCount={0}
          selectedMessageTab="chat"
          renderUserAvatar={() => <View />}
          onOpenThread={jest.fn()}
          onOpenMessageActions={jest.fn()}
          onOpenSearch={jest.fn()}
          onSelectMessageTab={jest.fn()}
          onMarkNotificationRead={jest.fn()}
          onAcceptFriendRequest={jest.fn()}
          onRejectFriendRequest={jest.fn()}
          onOpenSecondFloor={open}
          secondFloorViewport={viewport}
          secondFloorProgress={progress}
          onSecondFloorPreviewChange={onPreview}
          uiPreferences={defaultUIPreferences()}
        />,
      );
    await act(async () => {
      tree = Renderer.create(screen());
    });
    const pixels = () => progress.value * viewport.height;
    const shifted = () => translateY('messages-pull-translation');
    const gestures = secondFloorGestureHarness();
    const pull = gestures.prepare(floorGestureIds.entry, 100, 300);
    await input(() => {
      pull.begin();
      pull.move(100, 320);
      pull.move(100, 450);
    });
    await advance();
    expect(pull.wasActivated()).toBe(true);
    expect(pixels()).toBeCloseTo(75);
    expect(onPreview).toHaveBeenLastCalledWith({
      direction: 'down',
      reduceMotion,
      distance: 168,
    });
    expect(shifted()).toBeCloseTo(reduceMotion ? 0 : 75);

    await act(async () => tree!.update(screen()));
    await input(() => pull.move(100, 475));
    await advance();
    expect(pixels()).toBeCloseTo(87.5);
    if (reduceMotion) {
      jest.mocked(withTiming).mockClear();
      await input(() => pull.release(100, 475));
      expect(open).toHaveBeenCalledTimes(1);
      expect(withTiming).not.toHaveBeenCalled();
      expect(shifted()).toBe(0);
    } else {
      await input(() => pull.cancel());
      await advance(64);
      const returning = pixels();
      expect(returning).toBeGreaterThan(0);
      expect(returning).toBeLessThan(87.5);
      const regrab = gestures.prepare(floorGestureIds.entry, 100, 300);
      await input(() => {
        regrab.begin();
        regrab.move(100, 320);
        regrab.move(100, 340);
      });
      expect(pixels()).toBeCloseTo(returning + 20);
      await input(() => regrab.release(100, 340));
      await advance(1400);
      expect(open).not.toHaveBeenCalled();
      expect(pixels()).toBe(0);
    }
  },
);

test('second-floor return keeps the original distance when a preference refresh arrives during the swipe', async () => {
  motionSetting(true);
  const close = jest.fn();
  await act(async () => {
    tree = Renderer.create(floor({ onClose: close, session: session(128) }));
  });
  const swipe = secondFloorGestureHarness().prepare(
    floorGestureIds.handle,
    100,
    300,
  );
  await input(() => {
    swipe.begin();
    swipe.move(100, 280);
    swipe.move(100, 180);
  });
  expect(swipe.wasActivated()).toBe(true);
  await act(async () =>
    tree!.update(floor({ onClose: close, session: session(180) })),
  );
  await input(() => {
    swipe.move(100, 165);
    swipe.release(100, 165);
  });
  expect(close).toHaveBeenCalledTimes(1);
});

test('a short fast upward flick from the return affordance does not dismiss the floor', async () => {
  motionSetting(true);
  const close = jest.fn();
  await act(async () => {
    tree = Renderer.create(floor({ onClose: close }));
  });
  const swipe = secondFloorGestureHarness().prepare(
    floorGestureIds.handle,
    100,
    300,
  );
  await input(() => {
    swipe.begin();
    swipe.move(100, 280, -500);
    swipe.move(100, 250, -1500);
    swipe.release(100, 250);
  });
  expect(swipe.wasActivated()).toBe(true);
  expect(close).not.toHaveBeenCalled();
});

test('fixed second-floor return area follows the finger while content scrollers remain independent', async () => {
  motionSetting(false);
  const close = jest.fn();
  await act(async () => {
    tree = Renderer.create(floor({ onClose: close }));
  });
  const harness = secondFloorGestureHarness();
  const swipe = harness.prepare(floorGestureIds.handle, 100, 300);
  await input(() => {
    swipe.begin();
    swipe.move(100, 280);
    swipe.move(100, 180);
  });
  await advance();
  expect(translateY('second-floor')).toBeCloseTo(-108);
  expect(close).not.toHaveBeenCalled();
  await input(() => swipe.cancel());
  await advance(64);
  const returning = translateY('second-floor');
  expect(returning).toBeGreaterThan(-108);
  expect(returning).toBeLessThan(0);
  const regrab = harness.prepare(floorGestureIds.handle, 100, 300);
  await input(() => {
    regrab.begin();
    regrab.move(100, 280);
    regrab.move(100, 260);
  });
  await advance();
  expect(translateY('second-floor')).toBeCloseTo(returning - 36);
  await input(() => regrab.release(100, 260));
  await advance(1400);
  expect(translateY('second-floor')).toBeCloseTo(0);
  expect(close).not.toHaveBeenCalled();
});

test.each(['ios', 'android'] as const)(
  '%s content-edge exit follows the finger, restores on cancellation and completes from the dragged frame',
  async platform => {
    jest.replaceProperty(Platform, 'OS', platform);
    motionSetting(false);
    const close = jest.fn();
    const haptic = NativeModules.MiaoxunHapticsModule.trigger as jest.Mock;
    const progress = makeMutable(1);
    await act(async () => {
      tree = Renderer.create(
        floor({
          onClose: close,
          progress,
          scheme: 'floor',
        }),
      );
    });
    const scroll = tree!.root
      .findAllByType(ScrollView)
      .find(node => node.props.testID === 'floor-landing-scroll')!.props;
    const restore = jest
      .mocked(withSpring)
      .mockImplementation(target => target);
    const motionFrames: number[] = [];
    const motionDurations: number[] = [];
    const completions: Array<(finished: boolean) => void> = [];
    jest.mocked(withTiming).mockImplementation((target, config, callback) => {
      if (target === 0 && callback) {
        motionFrames.push(progress.value);
        motionDurations.push(config!.duration!);
        completions.push(callback);
        return target;
      }
      return actualMotion.withTiming(target, config, callback);
    });
    const gestures = secondFloorGestureHarness();
    const begin = async (offset = 500) => {
      const swipe = gestures.prepare(floorGestureIds.content, 100, 500);
      await input(() => {
        scroll.onScroll({
          nativeEvent: {
            contentOffset: { y: offset },
            contentSize: { height: 1000 },
            layoutMeasurement: { height: 500 },
          },
        });
        swipe.begin();
      });
      return swipe;
    };

    const reading = await begin(450);
    await input(() => {
      reading.move(100, 320);
      reading.release(100, 320);
    });
    expect(progress.value).toBe(1);
    expect(close).not.toHaveBeenCalled();

    const short = await begin();
    await input(() => short.move(100, 400));
    await advance();
    expect(progress.value).toBeLessThan(1);
    expect(floorAnimatedStyle(tree!.root, 'second-floor')).not.toHaveProperty(
      'opacity',
    );
    await input(() => short.release(100, 400));
    expect(restore).toHaveBeenCalledTimes(1);
    expect(progress.value).toBe(1);

    const cancelled = await begin();
    await input(() => {
      cancelled.move(100, 320);
      cancelled.cancel();
      cancelled.release(100, 320);
    });
    expect(progress.value).toBe(1);
    expect(haptic).not.toHaveBeenCalled();

    const complete = await begin();
    await input(() => complete.move(100, 320));
    const dragFrame = progress.value;
    expect(dragFrame).toBeLessThan(1);
    await input(() => {
      complete.release(100, 320);
      complete.release(100, 320);
    });
    await advance();
    expect(completions).toHaveLength(1);
    expect(motionFrames).toEqual([dragFrame]);
    expect(motionDurations[0]).toBeGreaterThan(
      session().uiPreferences!.gestures['secondFloor.swipeToExit']!.animationMs,
    );
    await input(() => completions[0](true));
    expect(close).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledTimes(1);
  },
);

describe('second-floor exit completion', () => {
  const requestClose = () =>
    tree!.root
      .findByProps({ testID: 'floor-return-gesture' })
      .props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
  const prepare = async () => {
    motionSetting(false);
    const close = jest.fn();
    const progress = makeMutable(1);
    await act(async () => {
      tree = Renderer.create(floor({ onClose: close, progress }));
    });
    const callbacks: Array<(finished: boolean) => void> = [];
    jest.mocked(withTiming).mockImplementation((target, config, callback) => {
      if (target === 0 && callback) {
        callbacks.push(callback);
        return target;
      }
      return actualMotion.withTiming(target, config, callback);
    });
    const begin = async () => {
      await input(requestClose);
      await advance();
    };
    return { close, progress, callbacks, begin };
  };

  test('successful close stays at the exit endpoint until removal and ignores duplicate completion', async () => {
    const { close, progress, callbacks, begin } = await prepare();
    await begin();
    expect(close).not.toHaveBeenCalled();
    expect(progress.value).toBe(0);
    await begin();
    expect(callbacks).toHaveLength(1);
    await input(() => callbacks[0](true));
    expect(close).toHaveBeenCalledTimes(1);
    expect(progress.value).toBe(0);
    await input(() => callbacks[0](true));
    expect(close).toHaveBeenCalledTimes(1);
  });

  test.each(['inactive', 'unmounted'] as const)(
    'late native completion after the floor is %s cannot close a later route',
    async state => {
      const { close, progress, callbacks, begin } = await prepare();
      await begin();
      if (state === 'inactive') {
        await act(async () =>
          tree!.update(floor({ onClose: close, progress, active: false })),
        );
      } else {
        await act(async () => tree!.unmount());
        tree = undefined;
      }
      await advance();
      const stopped = progress.value;
      await input(() => callbacks[0](true));
      expect(close).not.toHaveBeenCalled();
      expect(progress.value).toBe(stopped);
    },
  );

  test('cancelled completion restores the floor and permits another close', async () => {
    const { close, progress, callbacks, begin } = await prepare();
    await begin();
    await input(() => callbacks[0](false));
    await advance();
    expect(close).not.toHaveBeenCalled();
    expect(progress.value).toBe(1);
    await begin();
    expect(callbacks).toHaveLength(2);
    await input(() => callbacks[0](true));
    expect(close).not.toHaveBeenCalled();
    expect(progress.value).toBe(0);
    await input(() => callbacks[1](true));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
