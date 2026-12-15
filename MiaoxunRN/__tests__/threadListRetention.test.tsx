import React from 'react';
import { FlashList } from '@shopify/flash-list';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import {
  GestureStateManager,
  type PanGesture,
  PointerType,
  State,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import {
  getAnimatedStyle,
  useScrollOffset,
  withTiming,
} from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import Renderer, { act } from 'react-test-renderer';
import {
  floorGestureIds,
  secondFloorGestureHarness,
} from '../__fixtures__/secondFloorDrag';
import { mockThreadList } from '../__fixtures__/threadList';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import { ChatThread } from '../src/features/session/sessionTypes';
import { palettes } from '../src/shared/theme';
import { xunV3Palette } from '../src/shared/xunPalette';

jest.mock('react-native-reanimated', () => {
  const reanimated = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...reanimated,
    useScrollOffset: jest.fn(reanimated.useScrollOffset),
    withTiming: jest.fn(reanimated.withTiming),
  };
});

jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => ({ isActive: false }),
}));

const thread: ChatThread = {
  id: 'retained-thread',
  title: '保留的会话',
  avatarText: '会',
  kind: 'group',
  groupId: 'group-id',
  pinned: false,
  unreadCount: 0,
  lastContent: '已有消息',
  messages: [],
};
const openThread = jest.fn();
const openFloor = jest.fn();
let tree: Renderer.ReactTestRenderer | undefined;
const gestureId = 'conversation-swipe-retained-thread';
const swipeActions = () =>
  tree!.root
    .findAllByProps({ testID: 'conversation-swipe-actions-retained-thread' })
    .find(node => node.props.pointerEvents)!.props.pointerEvents;
// Jest loads Reanimated's native helper while tsc sees the web stub.
const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;

function screen(
  active: boolean,
  selectedMessageTab: 'chat' | 'tasks' = 'chat',
) {
  return (
    <ThreadListScreen
      active={active}
      palette={xunV3Palette(palettes.light)}
      language="zh"
      threadList={mockThreadList([thread])}
      agents={[]}
      notices={[]}
      unreadNoticeCount={0}
      selectedMessageTab={selectedMessageTab}
      renderUserAvatar={() => <View />}
      onOpenThread={openThread}
      onManageConversation={jest.fn(async () => undefined)}
      onOpenMessageActions={jest.fn()}
      onOpenSearch={jest.fn()}
      onSelectMessageTab={jest.fn()}
      onMarkNotificationRead={jest.fn(async () => undefined)}
      onAcceptFriendRequest={jest.fn(async () => undefined)}
      onRejectFriendRequest={jest.fn(async () => undefined)}
      onOpenSecondFloor={openFloor}
    />
  );
}

afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest
    .mocked(withTiming)
    .mockImplementation(
      jest.requireActual('react-native-reanimated').withTiming,
    );
  jest.clearAllMocks();
});

test('revealing and covering the conversation retains the initially inactive native scroll view', async () => {
  await act(async () => {
    tree = Renderer.create(screen(false));
  });
  const scroll = tree!.root.findByType(ScrollView);
  await act(async () => tree!.update(screen(true)));
  expect(tree!.root.findByType(ScrollView)).toBe(scroll);
  await act(async () => tree!.update(screen(false)));
  expect(tree!.root.findByType(ScrollView)).toBe(scroll);
  await act(async () => tree!.update(screen(true)));
  expect(tree!.root.findByType(ScrollView)).toBe(scroll);
});

test('a retained nonzero native scroll position cannot become a false top-edge pull', async () => {
  await act(async () => {
    tree = Renderer.create(screen(true));
  });
  const [, offset] = jest.mocked(useScrollOffset).mock.lastCall!;
  const scroll = (y: number) => {
    offset!.value = y;
  };
  await act(async () => scroll(240));
  await act(async () => tree!.update(screen(false)));
  await act(async () => tree!.update(screen(true)));
  const harness = secondFloorGestureHarness();
  const notAtTop = harness.prepare(floorGestureIds.entry, 120, 300);
  await act(async () => {
    notAtTop.begin();
    notAtTop.move(120, 400);
    notAtTop.release(120, 400);
  });
  expect(notAtTop.wasActivated()).toBe(false);
  const fromTop = harness.prepare(floorGestureIds.entry, 120, 300);
  await act(async () => {
    scroll(0);
    fromTop.begin();
    fromTop.move(120, 400);
  });
  expect(fromTop.wasActivated()).toBe(true);
});

test('the recycler bottom and an interrupted return to the top cannot open the floor', async () => {
  await act(async () => {
    tree = Renderer.create(screen(true));
  });
  const [, nativeOffset] = jest.mocked(useScrollOffset).mock.lastCall!;
  const reportRecyclerOffset = (y: number) =>
    tree!.root.findByType(FlashList).props.onScroll({
      nativeEvent: { contentOffset: { x: 0, y } },
    });
  const harness = secondFloorGestureHarness();
  const fromBottom = harness.prepare(floorGestureIds.entry, 120, 300);
  await act(async () => {
    reportRecyclerOffset(1200);
    fromBottom.begin();
    reportRecyclerOffset(0);
    fromBottom.move(120, 510);
    fromBottom.release(120, 510);
  });
  expect(fromBottom.wasActivated()).toBe(false);
  const movedAway = harness.prepare(floorGestureIds.entry, 120, 300);
  await act(async () => {
    movedAway.begin();
    movedAway.move(120, 320);
    movedAway.move(120, 510);
    nativeOffset!.value = 10;
    movedAway.release(120, 510);
    expect(openFloor).not.toHaveBeenCalled();
  });
  expect(movedAway.wasActivated()).toBe(true);
});

test('a hidden retained row cannot capture a new swipe', async () => {
  await act(async () => {
    tree = Renderer.create(screen(false));
  });
  const row = getByGestureTestId(gestureId) as PanGesture;
  expect(row.config.enabled).toBe(false);
  const controller = createGestureController(gestureId);
  await act(async () => {
    controller.begin({ absoluteX: 120, absoluteY: 300 });
    controller.activate();
    controller.update({ absoluteX: 20, absoluteY: 300, numberOfPointers: 1 });
    controller.end({ absoluteX: 20, absoluteY: 300, velocityX: -1000 });
  });
  expect(swipeActions()).toBe('none');
  expect(openThread).not.toHaveBeenCalled();
});

test('a swipe interrupted by the second floor cannot reopen a retained row', async () => {
  jest.useFakeTimers();
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  await act(async () => {
    tree = Renderer.create(screen(true));
  });
  const controller = createGestureController(gestureId);
  const position = (
    absoluteX: number,
    numberOfPointers = 1,
    velocityX = 0,
  ) => ({
    absoluteX,
    absoluteY: 300,
    numberOfPointers,
    translationX: absoluteX - 120,
    translationY: 0,
    velocityX,
  });
  const startSwipe = (endX: number) => {
    const row = getByGestureTestId(gestureId) as PanGesture;
    const { jsEventHandler } = row.detectorCallbacks;
    if (!jsEventHandler)
      throw new Error('Conversation gesture handler is unavailable');
    const activationX = 120 + Math.sign(endX - 120) * 16;
    let activated = false;
    jest.spyOn(GestureStateManager, 'activate').mockImplementation(() => {
      controller.activate(position(activationX));
      activated = true;
    });
    const raw = (eventType: 1 | 2, absoluteX: number) => {
      const point = { id: 1, x: absoluteX, y: 30, absoluteX, absoluteY: 300 };
      jsEventHandler({
        handlerTag: row.handlerTag,
        numberOfTouches: 1,
        state: activated ? State.ACTIVE : State.BEGAN,
        eventType,
        allTouches: [point],
        changedTouches: [point],
        pointerType: PointerType.TOUCH,
      });
    };
    controller.begin(position(120));
    raw(1, 120);
    raw(2, activationX);
    expect(activated).toBe(true);
    raw(2, endX);
    controller.update(position(endX));
  };
  const endSwipe = (endX: number) =>
    controller.end(position(endX, 0, endX < 120 ? -1000 : 1000));
  const finishFrame = () => act(async () => jest.advanceTimersByTime(17));
  await act(async () => {
    startSwipe(20);
    endSwipe(20);
  });
  await finishFrame();
  expect(swipeActions()).toBe('auto');
  await act(async () => startSwipe(190));

  await act(async () => tree!.update(screen(false)));
  await act(async () => tree!.update(screen(true)));
  await act(async () => endSwipe(190));
  await finishFrame();
  expect(swipeActions()).toBe('none');
  expect(openThread).not.toHaveBeenCalled();
  const rowContent = tree!.root
    .findAllByProps({ testID: 'conversation-gesture-retained-thread' })
    .find(node => node.props.jestAnimatedStyle)!;
  expect(readAnimatedStyle(rowContent).transform).toEqual([{ translateX: 0 }]);

  await act(async () => {
    startSwipe(20);
    endSwipe(20);
  });
  await finishFrame();
  expect(swipeActions()).toBe('auto');
  expect(openThread).not.toHaveBeenCalled();
});

test.each(['inactive', 'restored', 'unmounted'] as const)(
  'a late second-floor entrance completion after the list is %s cannot open a later route',
  async state => {
    jest.useFakeTimers();
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(false);
    const completions: Array<(finished: boolean) => void> = [];
    const realTiming = jest.requireActual('react-native-reanimated')
      .withTiming as typeof withTiming;
    jest.mocked(withTiming).mockImplementation((target, config, callback) => {
      if (target === 1 && callback) {
        completions.push(callback);
        return target;
      }
      return realTiming(target, config, callback);
    });
    const mount = async () => {
      await act(async () => {
        tree = Renderer.create(screen(true));
      });
    };
    await mount();
    const harness = secondFloorGestureHarness();
    const startPull = async () => {
      const pull = harness.prepare(floorGestureIds.entry, 120, 300);
      await act(async () => {
        pull.begin();
        pull.move(120, 320);
        pull.move(120, 498);
        pull.release(120, 498);
      });
      expect(pull.wasActivated()).toBe(true);
    };
    const flush = () => act(async () => jest.advanceTimersByTime(17));
    const finish = (index: number) =>
      act(async () => {
        completions[index](true);
        jest.runAllTicks();
      });
    await startPull();
    expect(completions).toHaveLength(1);
    if (state === 'unmounted') {
      await act(async () => tree!.unmount());
      tree = undefined;
    } else {
      await act(async () => tree!.update(screen(false)));
      if (state === 'restored')
        await act(async () => tree!.update(screen(true)));
    }
    await flush();
    await finish(0);
    expect(openFloor).not.toHaveBeenCalled();

    if (state === 'unmounted') await mount();
    else if (state === 'inactive')
      await act(async () => tree!.update(screen(true)));
    await flush();
    await startPull();
    expect(completions).toHaveLength(2);
    await finish(0);
    expect(openFloor).not.toHaveBeenCalled();
    await finish(1);
    expect(openFloor).toHaveBeenCalledTimes(1);
    await finish(1);
    expect(openFloor).toHaveBeenCalledTimes(1);
  },
);
