import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ReactNative from 'react-native';
import {
  GestureStateManager,
  type GestureTouchEvent,
  type ManualGesture,
  type PanGesture,
  PointerType,
  State,
  type TouchData,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle, withTiming } from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import Renderer, { act } from 'react-test-renderer';
import {
  floorGestureIds,
  secondFloorGestureHarness,
} from '../__fixtures__/secondFloorDrag';
import { mockThreadList } from '../__fixtures__/threadList';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import type { ChatThread } from '../src/features/session/sessionTypes';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
} from '../src/shared/overlay/OverlayHost';
import { palettes } from '../src/shared/theme';
import { xunV3Palette } from '../src/shared/xunPalette';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: require('react-native').View,
  SafeAreaView: require('react-native').View,
}));
jest.mock('react-native-reanimated', () => {
  const reanimated = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...reanimated,
    withTiming: jest.fn(reanimated.withTiming),
  };
});
let mockReduceMotion = true;
jest.mock('../src/shared/useReduceMotion', () => ({
  useReduceMotion: () => mockReduceMotion,
}));
jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => ({ isActive: false }),
}));
const first: ChatThread = {
  id: 'first',
  title: '小鱼',
  kind: 'direct',
  peerUserId: 'friend',
  avatarText: '鱼',
  pinned: false,
  unreadCount: 0,
  lastContent: '记录',
  messages: [],
};
const second: ChatThread = {
  ...first,
  id: 'second',
  title: '群聊',
  kind: 'group',
  peerUserId: undefined,
  groupId: 'group',
};
let renderer: Renderer.ReactTestRenderer;
const open = jest.fn();
const openFloor = jest.fn();
const openUnreadMention = jest.fn();
const openGroupAnnouncement = jest.fn();
const manage = jest.fn(async () => undefined);
const renderAvatar = jest.fn(() => <View />);
function screen(
  threads = [first, second],
  active = true,
  mentionEnabled = false,
  announcementEnabled = false,
  palette = palettes.light,
) {
  return (
    <OverlayProvider>
      <OverlayContent>
        <ThreadListScreen
          active={active}
          token="test-session"
          palette={palette}
          language="zh"
          threadList={mockThreadList(threads)}
          agents={[]}
          notices={[]}
          unreadNoticeCount={0}
          selectedMessageTab="chat"
          renderUserAvatar={renderAvatar}
          onOpenThread={open}
          onOpenUnreadMention={mentionEnabled ? openUnreadMention : undefined}
          onOpenGroupAnnouncement={
            announcementEnabled ? openGroupAnnouncement : undefined
          }
          onManageConversation={manage}
          onOpenMessageActions={jest.fn()}
          onOpenSearch={jest.fn()}
          onSelectMessageTab={jest.fn()}
          onMarkNotificationRead={jest.fn()}
          onAcceptFriendRequest={jest.fn()}
          onRejectFriendRequest={jest.fn()}
          onOpenSecondFloor={openFloor}
        />
      </OverlayContent>
      <OverlayHost />
    </OverlayProvider>
  );
}
const button = (id: string) =>
  renderer.root
    .findAllByProps({ testID: id })
    .find(node => typeof node.props.onPress === 'function');
const hasId = (testID: string) =>
  renderer.root.findAllByProps({ testID }).length > 0;
const container = (testID: string) =>
  renderer.root
    .findAllByProps({ testID })
    .find(node => node.props.pointerEvents);
function rowGesture(id: string) {
  const gesture = getByGestureTestId(`conversation-swipe-${id}`) as PanGesture;
  const { jsEventHandler } = gesture.detectorCallbacks;
  if (!jsEventHandler)
    throw new Error('Conversation gesture handler is unavailable');
  const controller = createGestureController(gesture);
  let activated = false;
  let finished = false;
  const activation = jest
    .spyOn(GestureStateManager, 'activate')
    .mockImplementation(() => {
      activated = true;
      controller.activate();
    });
  jest.spyOn(GestureStateManager, 'fail').mockImplementation(() => {
    if (finished) return;
    finished = true;
    controller.fail();
  });
  const position = (
    dx: number,
    dy: number,
    velocityX = 0,
    numberOfPointers = 1,
  ) => ({
    absoluteX: 160 + dx,
    absoluteY: 200 + dy,
    translationX: dx,
    translationY: dy,
    velocityX,
    numberOfPointers,
  });
  const touch = (dx: number, dy: number, pointerId: number): TouchData => ({
    id: pointerId,
    x: 130 + dx,
    y: 30 + dy,
    absoluteX: 160 + dx,
    absoluteY: 200 + dy,
  });
  const emit = (
    eventType: GestureTouchEvent['eventType'],
    points: TouchData[],
    changed = points,
  ) =>
    jsEventHandler({
      handlerTag: gesture.handlerTag,
      numberOfTouches: points.length,
      state: activated ? State.ACTIVE : State.BEGAN,
      eventType,
      allTouches: points,
      changedTouches: changed,
      pointerType: PointerType.TOUCH,
    });
  const moveTouches = (dx: number, dy: number, fingers = 1) => {
    const points = Array.from({ length: fingers }, (_, index) =>
      touch(dx, dy, index + 1),
    );
    emit(2, points);
  };
  const update = (dx: number, dy: number, fingers = 1, velocityX = 0) => {
    if (activated && !finished)
      controller.update(position(dx, dy, velocityX, fingers));
  };
  return {
    activation,
    begin() {
      controller.begin(position(0, 0));
      emit(1, [touch(0, 0, 1)]);
    },
    moveTouches,
    update,
    move(dx: number, dy: number, fingers = 1, velocityX = 0) {
      moveTouches(dx, dy, fingers);
      update(dx, dy, fingers, velocityX);
    },
    secondPointer(dx: number, dy: number) {
      const extra = touch(dx + 5, dy + 5, 2);
      emit(1, [touch(dx, dy, 1), extra], [extra]);
    },
    end(dx: number, dy: number, velocityX: number) {
      if (!finished) controller.end(position(dx, dy, velocityX, 0));
    },
    cancel() {
      if (!finished) controller.cancel();
    },
  };
}
const swipe = (id: string, dx = -101, dy = 2, vx = -1000) =>
  act(async () => {
    const row = rowGesture(id);
    row.begin();
    row.move(Math.sign(dx) * 8, 0);
    row.move(dx, dy, 1, vx);
    row.end(dx, dy, vx);
  });
const press = (id: string) => act(async () => button(id)!.props.onPress());
const longPressConversation = () =>
  act(async () => button('conversation-row-first')!.props.onLongPress());
const conversationPanel = () =>
  renderer.root.findByProps({ testID: 'conversation-actions-panel' });
function androidBack() {
  jest.replaceProperty(ReactNative.Platform, 'OS', 'android');
  const listen = jest.spyOn(ReactNative.BackHandler, 'addEventListener');
  return (handled = true) =>
    act(async () => {
      const callback = listen.mock.lastCall?.[1];
      expect(callback).toBeDefined();
      expect(callback!({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(
        handled,
      );
    });
}
function deferManagementFailure() {
  let reject!: (reason: Error) => void;
  manage.mockReturnValueOnce(
    new Promise<undefined>((_resolve, fail) => {
      reject = fail;
    }),
  );
  return () => act(async () => reject(new Error()));
}
const advanceFrame = () => act(async () => jest.advanceTimersByTime(17));
const actionVisibility = (id: string) =>
  container(`conversation-swipe-actions-${id}`)!.props.pointerEvents;
// Jest loads Reanimated's native helper while tsc sees the web stub.
const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;
const animatedTransform = (testID: string) =>
  readAnimatedStyle(
    renderer.root
      .findAllByProps({ testID })
      .find(node => node.props.jestAnimatedStyle)!,
  ).transform;
const rowTransform = (id: string) =>
  animatedTransform(`conversation-gesture-${id}`);

beforeEach(async () => {
  mockReduceMotion = true;
  jest.mocked(withTiming).mockClear();
  jest.useFakeTimers({
    doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  open.mockClear();
  openUnreadMention.mockClear();
  openGroupAnnouncement.mockClear();
  manage.mockClear();
  await act(async () => {
    renderer = Renderer.create(screen());
  });
});

test('unrelated revisions skip row renders and opening uses the latest conversation', async () => {
  expect(renderAvatar).toHaveBeenCalled();
  renderAvatar.mockClear();
  const updated = { ...first, historyRevision: 5 };
  await act(async () => renderer.update(screen([updated, { ...second }])));
  expect(renderAvatar).not.toHaveBeenCalled();
  await press('conversation-row-first');
  expect(open).toHaveBeenCalledWith(updated);

  await act(async () =>
    renderer.update(screen([{ ...updated, unreadCount: 1 }, second])),
  );
  expect(renderAvatar).toHaveBeenCalledTimes(1);
});

test('the announcement opens its own detail while the row and mention keep independent actions', async () => {
  const group = {
    ...second,
    groupMembershipStatus: 'active' as const,
    groupAnnouncementVersion: 1,
    groupAnnouncementUnread: true,
    unreadMentionCount: 1,
  };
  await act(async () => renderer.update(screen([group], true, true, true)));
  const previewLine = renderer.root
    .findAllByProps({ testID: 'conversation-preview-second' })
    .find(node => node.type === View)!;
  expect(StyleSheet.flatten(previewLine.props.style).flexWrap).toBe('wrap');
  const summary = previewLine
    .findAllByType(Text)
    .find(node => React.Children.toArray(node.props.children).includes('记录'));
  expect(StyleSheet.flatten(summary?.props.style).flexBasis).toBe('26%');
  for (const testID of [
    'conversation-announcement-second',
    'conversation-mention-second',
  ]) {
    const action = previewLine
      .findAllByProps({ testID })
      .find(node => typeof node.props.style === 'function')!;
    const style = StyleSheet.flatten(action.props.style({ pressed: false }));
    expect(style).toMatchObject({ minHeight: 44, minWidth: 44 });
    expect(style.maxWidth).toBe('100%');
    expect(style.backgroundColor).toBeUndefined();
  }
  const event = { stopPropagation: jest.fn() };
  await act(async () =>
    button('conversation-announcement-second')!.props.onPress(event),
  );
  expect(event.stopPropagation).toHaveBeenCalled();
  expect(openGroupAnnouncement).toHaveBeenCalledWith(group);
  expect(open).not.toHaveBeenCalled();
  expect(openUnreadMention).not.toHaveBeenCalled();
  expect(hasId('conversation-mention-second')).toBe(true);
  await press('conversation-row-second');
  expect(open).toHaveBeenCalledWith(group);

  await act(async () =>
    renderer.update(
      screen([{ ...group, groupAnnouncementUnread: false }], true, true, true),
    ),
  );
  expect(hasId('conversation-announcement-second')).toBe(false);
  expect(hasId('conversation-mention-second')).toBe(true);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('large text keeps both unread badges in flow and reports the full count', async () => {
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({
    width: 375,
    height: 667,
    scale: 2,
    fontScale: 2,
  });
  await act(async () =>
    renderer.update(
      screen(
        [{ ...first, unreadCount: 500 }],
        true,
        false,
        false,
        xunV3Palette(palettes.light),
      ),
    ),
  );
  const preview = renderer.root
    .findAllByProps({ testID: 'conversation-preview-first' })
    .find(node => node.type === View)!;
  const badge = preview
    .findAllByProps({ testID: 'conversation-unread-indicator-first' })
    .find(node => node.type === View)!;
  expect(StyleSheet.flatten(badge.props.style).position).toBeUndefined();
  expect(StyleSheet.flatten(badge.props.style).height).toBeUndefined();
  expect(
    button('conversation-row-first')?.props.accessibilityValue.text,
  ).toContain('500 条未读');
  const chatTab = renderer.root
    .findAllByProps({ accessibilityRole: 'tab' })
    .find(node => node.props.accessibilityState.selected)!;
  expect(chatTab.props.accessibilityValue.text).toBe('500 条未读');
});

test('opens on tap, reveals just one row on swipe, and dismisses the reveal on a row tap', async () => {
  await press('conversation-row-first');
  expect(open).toHaveBeenCalledWith(first);
  await swipe('first');
  expect(
    container('conversation-swipe-actions-first')!.props.pointerEvents,
  ).toBe('auto');
  await swipe('second');
  expect(
    container('conversation-swipe-actions-first')!.props.pointerEvents,
  ).toBe('none');
  expect(
    container('conversation-swipe-actions-second')!.props.pointerEvents,
  ).toBe('auto');
  await press('conversation-row-second');
  expect(open).toHaveBeenCalledTimes(1);
  expect(
    container('conversation-swipe-actions-second')!.props.pointerEvents,
  ).toBe('none');
});

test.each([100, 550])(
  'a press held for %i ms cannot act on a replacement in the same recycled cell',
  async duration => {
    await act(async () => renderer.update(screen([first])));
    const row = (id: string) =>
      renderer.root
        .findAllByProps({ testID: `conversation-gesture-${id}` })
        .find(node => node.props.jestAnimatedStyle);
    const recycled = row(first.id);
    expect(recycled).toBeDefined();
    const responder = renderer.root
      .findAllByProps({ testID: `conversation-row-${first.id}` })
      .find(node => typeof node.props.onResponderGrant === 'function')!.props;
    const touch = {
      persist: jest.fn(),
      currentTarget: { measure: jest.fn() },
      nativeEvent: { pageX: 100, pageY: 200 },
    };
    await act(async () => responder.onResponderGrant(touch));
    const replacement = { ...first, id: 'replacement', title: '新会话' };
    await act(async () => renderer.update(screen([replacement])));
    expect(row(replacement.id)).toBe(recycled);
    await act(async () => {
      jest.advanceTimersByTime(duration);
      responder.onResponderRelease(touch);
    });
    expect(open).not.toHaveBeenCalled();
    expect(hasId('conversation-menu-pin')).toBe(false);
    await press(`conversation-row-${replacement.id}`);
    expect(open).toHaveBeenCalledWith(replacement);
  },
);

test('filters short and diagonal row flicks and only closes on a real reversing swipe', async () => {
  const accepted = async (dx: number, dy: number, fingers = 1) => {
    const row = rowGesture('first');
    row.activation.mockClear();
    await act(async () => {
      row.begin();
      row.move(dx, dy, fingers);
      row.cancel();
    });
    return row.activation.mock.calls.length > 0;
  };
  const visible = () =>
    container('conversation-swipe-actions-first')!.props.pointerEvents;
  expect(await accepted(-7, 0)).toBe(false);
  expect(await accepted(-8, 0)).toBe(true);
  expect(await accepted(-20, 15)).toBe(false);
  expect(await accepted(-18, 12)).toBe(true);
  expect(await accepted(-20, 1, 2)).toBe(false);
  expect(await accepted(20, 1)).toBe(false);
  expect(await accepted(-20, 1)).toBe(true);
  await swipe('first', -36, 1, -1200);
  expect(visible()).toBe('none');
  await act(async () => {
    const row = rowGesture('first');
    row.begin();
    row.move(-16, 0);
    row.move(-40, 1);
    row.secondPointer(-42, 1);
    row.move(-70, 1, 2);
    row.end(-80, 0, -1000);
  });
  expect(visible()).toBe('none');
  await swipe('first', -50, 3, -800);
  expect(visible()).toBe('auto');
  expect(await accepted(-20, 1)).toBe(false);
  await swipe('first', 40, 3, 1100);
  expect(visible()).toBe('auto');
  await swipe('first', 70, 1, 100);
  expect(visible()).toBe('none');
});

test('a slow swipe starts from zero at activation and catches up to the finger continuously', async () => {
  await advanceFrame();
  const row = rowGesture('first');
  await act(async () => {
    row.begin();
    row.move(-8, 0);
  });
  await advanceFrame();
  expect(row.activation).toHaveBeenCalledTimes(1);
  expect(rowTransform('first')).toEqual([{ translateX: 0 }]);
  for (const [dx, expected] of [
    [-10, -3],
    [-16, -12],
    [-24, -24],
  ]) {
    await act(async () => row.move(dx, 0));
    await advanceFrame();
    expect(rowTransform('first')).toEqual([{ translateX: expected }]);
  }
  await act(async () => row.cancel());
});

test('a coalesced touch update beyond the deadzone catches up at activation', async () => {
  await advanceFrame();
  const row = rowGesture('first');
  await act(async () => {
    row.begin();
    row.moveTouches(-7, 0);
  });
  await advanceFrame();
  expect(rowTransform('first')).toEqual([{ translateX: 0 }]);

  await act(async () => {
    // Native touch delivery can cross the gate without a pan update that frame.
    row.moveTouches(-34, 1);
  });
  await advanceFrame();
  expect(row.activation).toHaveBeenCalledTimes(1);
  expect(rowTransform('first')).toEqual([{ translateX: -34 }]);
  expect(actionVisibility('first')).toBe('none');

  await act(async () => row.update(-51, 1, 1, -400));
  await advanceFrame();
  expect(rowTransform('first')).toEqual([{ translateX: -51 }]);

  await act(async () => row.end(-51, 1, -400));
  await advanceFrame();
  expect(rowTransform('first')).toEqual([{ translateX: 0 }]);
  expect(actionVisibility('first')).toBe('none');
});

test('all three action slots spread with the row and fold back as the drag reverses', async () => {
  const slots = () =>
    ['pin', 'unread', 'more'].map(action =>
      animatedTransform(`conversation-swipe-slot-${action}-first`),
    );
  await advanceFrame();
  expect(slots()).toEqual([
    [{ translateX: expect.closeTo(228) }],
    [{ translateX: expect.closeTo(152) }],
    [{ translateX: expect.closeTo(76) }],
  ]);

  const row = rowGesture('first');
  await act(async () => {
    row.begin();
    row.move(-8, 0);
    row.move(-114, 0);
  });
  await advanceFrame();
  expect(slots()).toEqual([
    [{ translateX: expect.closeTo(114) }],
    [{ translateX: expect.closeTo(76) }],
    [{ translateX: expect.closeTo(38) }],
  ]);
  expect(animatedTransform('conversation-swipe-content-pin-first')).toEqual([
    { translateX: expect.closeTo(-19) },
  ]);
  expect(actionVisibility('first')).toBe('none');
  expect(hasId('conversation-more-first')).toBe(false);

  await act(async () => row.move(-57, 0));
  await advanceFrame();
  expect(slots()).toEqual([
    [{ translateX: expect.closeTo(171) }],
    [{ translateX: expect.closeTo(114) }],
    [{ translateX: expect.closeTo(57) }],
  ]);

  await act(async () => {
    row.move(-114, 0);
    row.end(-114, 0, 0);
  });
  await advanceFrame();
  expect(slots()).toEqual([
    [{ translateX: 0 }],
    [{ translateX: 0 }],
    [{ translateX: 0 }],
  ]);
  expect(animatedTransform('conversation-swipe-content-pin-first')).toEqual([
    { translateX: 0 },
  ]);
  expect(actionVisibility('first')).toBe('auto');
});

test('uses 64pt from finger-down for a normal swipe and 46pt at 600pt/s for a same-direction fling', async () => {
  const visible = () =>
    container('conversation-swipe-actions-first')!.props.pointerEvents ===
    'auto';
  await swipe('first', -63, 0, -599);
  expect(visible()).toBe(false);
  await swipe('first', -45, 0, -1200);
  expect(visible()).toBe(false);
  await swipe('first', -46, 0, 900);
  expect(visible()).toBe(false);
  await swipe('first', -64, 0, 0);
  expect(visible()).toBe(true);
  await swipe('first', 46, 0, 599);
  expect(visible()).toBe(true);
  await swipe('first', 46, 0, 600);
  expect(visible()).toBe(false);
  await swipe('first', -46, 0, -600);
  expect(visible()).toBe(true);
  await swipe('first', 64, 0, 0);
  expect(visible()).toBe(false);
  expect(open).not.toHaveBeenCalled();
});

test('release continues with native velocity, but a held short swipe does not fling open', async () => {
  mockReduceMotion = false;
  await act(async () => renderer.update(screen()));
  await advanceFrame();
  const animation = jest.mocked(withTiming);
  const release = async (distance: number, before: number, at: number) => {
    animation.mockClear();
    const row = rowGesture('first');
    await act(async () => {
      row.begin();
      row.move(-8, 0);
      row.move(-distance, 0, 1, before);
      row.end(-distance, 0, at);
    });
    await advanceFrame();
  };
  await release(50, -1100, 0);
  expect(actionVisibility('first')).toBe('none');
  expect(animation).toHaveBeenLastCalledWith(
    0,
    expect.objectContaining({
      easing: expect.objectContaining({ bezier: [0.42, 0, 0.58, 1] }),
    }),
  );
  await act(async () => jest.advanceTimersByTime(250));
  await release(50, -300, -900);
  expect(actionVisibility('first')).toBe('auto');
  expect(animation).toHaveBeenCalledTimes(1);
  const [destination] = animation.mock.lastCall ?? [];
  expect(typeof destination).toBe('number');
  const curveStart = (900 * 0.22 * 0.42) / (Math.abs(Number(destination)) - 50);
  expect(animation).toHaveBeenLastCalledWith(
    destination,
    expect.objectContaining({
      easing: expect.objectContaining({
        bezier: [0.42, expect.closeTo(curveStart, 4), 0.58, 1],
      }),
    }),
  );
});

test('cancellation, scrolling and Android Back leave exactly the expected row exposed', async () => {
  jest.replaceProperty(ReactNative.Platform, 'OS', 'android');
  const back = jest.spyOn(ReactNative.BackHandler, 'addEventListener');
  await act(async () => {
    const row = rowGesture('first');
    row.begin();
    row.move(-16, 0);
    row.move(-80, 2);
    row.cancel();
  });
  const actions = () => container('conversation-swipe-actions-first')!.props;
  expect(actions()).toMatchObject({
    pointerEvents: 'none',
    accessibilityElementsHidden: true,
  });
  await swipe('first');
  expect(actions()).toMatchObject({
    pointerEvents: 'auto',
    accessibilityElementsHidden: false,
  });
  await act(async () =>
    renderer.root.findByType(ScrollView).props.onScrollBeginDrag(),
  );
  expect(actions().pointerEvents).toBe('none');
  await swipe('first');
  await act(async () => {
    expect(
      back.mock.lastCall?.[1]({ type: 'hardwareBackPress', timeStamp: 0 }),
    ).toBe(true);
  });
  expect(actions().pointerEvents).toBe('none');
  expect(open).not.toHaveBeenCalled();
});

test('a second finger on another row cancels the active swipe and the next gesture works', async () => {
  const observer = getByGestureTestId(
    'conversation-list-touches',
  ) as ManualGesture;
  const { jsEventHandler } = observer.detectorCallbacks;
  if (!jsEventHandler)
    throw new Error('Conversation touch observer is unavailable');
  const observerController = createGestureController(observer);
  const firstPointer = { id: 1, x: 130, y: 30, absoluteX: 160, absoluteY: 200 };
  const secondPointer = { ...firstPointer, id: 2, y: 100, absoluteY: 270 };
  const observe = (
    eventType: GestureTouchEvent['eventType'],
    points: TouchData[],
    changed: TouchData,
  ) =>
    jsEventHandler({
      handlerTag: observer.handlerTag,
      numberOfTouches: points.length,
      state: State.BEGAN,
      eventType,
      allTouches: points,
      changedTouches: [changed],
      pointerType: PointerType.TOUCH,
    });

  await advanceFrame();
  const row = rowGesture('first');
  await act(async () => {
    observerController.begin();
    observe(1, [firstPointer], firstPointer);
    row.begin();
    row.move(-16, 0);
    row.move(-76, 0, 1, -900);
  });
  await advanceFrame();
  expect(rowTransform('first')).toEqual([{ translateX: -76 }]);
  expect(actionVisibility('first')).toBe('none');

  await act(async () => {
    observe(1, [firstPointer, secondPointer], secondPointer);
    row.end(-76, 0, 0);
  });
  await advanceFrame();
  expect(rowTransform('first')).toEqual([{ translateX: 0 }]);
  expect(actionVisibility('first')).toBe('none');
  expect(actionVisibility('second')).toBe('none');

  await act(async () => {
    jest.spyOn(GestureStateManager, 'fail').mockImplementation(tag => {
      expect(tag).toBe(observer.handlerTag);
      observerController.fail();
    });
    observe(3, [firstPointer], secondPointer);
    observe(3, [], firstPointer);
  });
  await swipe('first');
  await advanceFrame();
  expect(actionVisibility('first')).toBe('auto');
  expect(actionVisibility('second')).toBe('none');
});

test('two completed swipes queued together leave only the selected row visually translated', async () => {
  const dragRow = (id: string) => {
    const row = rowGesture(id);
    row.begin();
    row.move(-16, 0);
    row.move(-76, 0, 1, -800);
    return row;
  };
  await advanceFrame();
  let left!: ReturnType<typeof rowGesture>;
  let right!: ReturnType<typeof rowGesture>;
  await act(async () => {
    left = dragRow('first');
  });
  await advanceFrame();
  expect(rowTransform('first')).toEqual([{ translateX: -76 }]);
  await act(async () => {
    right = dragRow('second');
  });
  await advanceFrame();
  expect(rowTransform('first')).toEqual([{ translateX: -76 }]);
  expect(rowTransform('second')).toEqual([{ translateX: -76 }]);

  await act(async () => {
    left.end(-76, 0, 0);
    right.end(-76, 0, 0);
  });
  await advanceFrame();
  expect(actionVisibility('first')).toBe('none');
  expect(actionVisibility('second')).toBe('auto');
  expect(rowTransform('first')).toEqual([{ translateX: 0 }]);
  expect(rowTransform('second')).toEqual([
    {
      translateX: -StyleSheet.flatten(
        container('conversation-swipe-actions-second')!.props.style,
      ).width,
    },
  ]);
  expect(open).not.toHaveBeenCalled();
});

test('unread mention control and accessibility action enter targeted navigation while the row still opens normally', async () => {
  const group = { ...second, unreadCount: 3, unreadMentionCount: 2 };
  await act(async () => renderer.update(screen([first, group], true, true)));

  const pressMention = () => {
    const event = { stopPropagation: jest.fn() };
    button('conversation-mention-second')!.props.onPress(event);
    expect(event.stopPropagation).toHaveBeenCalled();
  };
  await swipe('second');
  await act(async () => pressMention());
  expect(openUnreadMention).not.toHaveBeenCalled();
  expect(
    container('conversation-swipe-actions-second')?.props.pointerEvents,
  ).toBe('none');
  await act(async () => pressMention());
  expect(openUnreadMention).toHaveBeenCalledWith(group);
  expect(open).not.toHaveBeenCalled();

  const row = button('conversation-row-second')!;
  expect(row.props.accessibilityActions).toContainEqual({
    name: 'unread-mention',
    label: '定位最早一条未读提及',
  });
  await act(async () =>
    row.props.onAccessibilityAction({
      nativeEvent: { actionName: 'unread-mention' },
    }),
  );
  expect(openUnreadMention).toHaveBeenCalledTimes(2);
  await press('conversation-row-second');
  expect(open).toHaveBeenCalledWith(group);

  await act(async () => renderer.update(screen([first, group])));
  expect(hasId('conversation-mention-second')).toBe(true);
  expect(button('conversation-mention-second')).toBeUndefined();
});

test('shows a manual unread dot and never invokes hide or clear when confirmation is cancelled', async () => {
  await act(async () =>
    renderer.update(screen([{ ...first, manualUnread: true }, second])),
  );
  expect(hasId('conversation-unread-indicator-first')).toBe(true);
  await swipe('first');
  expect(button('conversation-unread-first')!.props.accessibilityLabel).toBe(
    '标为已读',
  );
  await press('conversation-more-first');
  await press('conversation-menu-hide');
  await press('conversation-confirm-cancel');
  expect(manage).not.toHaveBeenCalled();
  await press('conversation-menu-clear');
  await press('conversation-confirm-submit');
  expect(manage).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'first' }),
    'clear',
  );
  expect(button('conversation-row-first')).toBeDefined();
  await act(async () =>
    renderer.update(screen([{ ...first, hidden: true }, second])),
  );
  expect(button('conversation-row-first')).toBeUndefined();
});

test('removes a disbanded group from the list while keeping other departed groups', async () => {
  const left: ChatThread = {
    ...second,
    id: 'left',
    groupMembershipStatus: 'left',
    status: '已退出群聊',
  };
  const removed: ChatThread = {
    ...second,
    id: 'removed',
    groupMembershipStatus: 'removed',
    status: '已被移出群聊',
  };

  await act(async () =>
    renderer.update(
      screen([
        { ...second, groupMembershipStatus: 'active', unreadCount: 2 },
        left,
        removed,
      ]),
    ),
  );
  expect(button('conversation-row-second')).toBeDefined();

  await act(async () =>
    renderer.update(
      screen([{ ...left, id: 'second', status: '群聊已解散' }, left, removed]),
    ),
  );
  expect(button('conversation-row-second')).toBeUndefined();
  expect(button('conversation-row-left')).toBeDefined();
  expect(button('conversation-row-removed')).toBeDefined();
});

test('Android Back leaves confirmation for the menu, then closes the root sheet', async () => {
  const back = androidBack();
  await longPressConversation();
  expect(
    renderer.root
      .findByProps({ testID: 'app-overlay-host' })
      .findByProps({ testID: 'conversation-actions-panel' }),
  ).toBe(conversationPanel());
  expect(
    renderer.root.findByType(OverlayContent).findAllByType(View)[0].props,
  ).toMatchObject({
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  });

  await press('conversation-menu-hide');
  await back();
  expect(hasId('conversation-menu-hide')).toBe(true);
  expect(hasId('conversation-confirm-submit')).toBe(false);
  await back();
  expect(hasId('conversation-actions-panel')).toBe(false);
  expect(
    renderer.root.findByType(OverlayContent).findAllByType(View)[0].props,
  ).toMatchObject({
    accessibilityElementsHidden: false,
    importantForAccessibility: 'auto',
  });
  await back(false);
  expect(manage).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
});

test('a busy confirmation consumes Back and denies other closes or duplicate submits until the action can be retried', async () => {
  const back = androidBack();
  const rejectManagement = deferManagementFailure();
  await longPressConversation();
  await press('conversation-menu-clear');
  const submit = button('conversation-confirm-submit')!.props.onPress;
  await act(async () => {
    submit();
    submit();
  });
  expect(manage).toHaveBeenCalledTimes(1);
  expect(button('conversation-confirm-submit')!.props.disabled).toBe(true);
  expect(button('conversation-confirm-cancel')!.props.disabled).toBe(true);

  await back();
  await press('conversation-actions-backdrop');
  await act(async () => conversationPanel().props.onAccessibilityEscape());
  expect(hasId('conversation-confirm-submit')).toBe(true);
  expect(manage).toHaveBeenCalledTimes(1);
  await rejectManagement();
  expect(
    conversationPanel()
      .findAllByType(Text)
      .find(node => node.props.accessibilityRole === 'alert')?.props.children,
  ).toBe('会话操作失败，请重试。');
  expect(button('conversation-confirm-submit')!.props.disabled).toBe(false);

  await press('conversation-confirm-submit');
  expect(manage).toHaveBeenCalledTimes(2);
  expect(manage).toHaveBeenLastCalledWith(first, 'clear');
  expect(hasId('conversation-actions-panel')).toBe(false);
});

test('deactivating the list removes its sheet and an older request cannot reopen it', async () => {
  const back = androidBack();
  const rejectManagement = deferManagementFailure();
  await longPressConversation();
  await press('conversation-menu-hide');
  await press('conversation-confirm-submit');
  expect(hasId('conversation-confirm-submit')).toBe(true);

  await act(async () => renderer.update(screen([first, second], false)));
  expect(hasId('conversation-actions-panel')).toBe(false);
  await back(false);
  await act(async () => renderer.update(screen()));
  await rejectManagement();
  expect(hasId('conversation-actions-panel')).toBe(false);
  expect(manage).toHaveBeenCalledTimes(1);
  await longPressConversation();
  expect(hasId('conversation-menu-hide')).toBe(true);
});

test('the sheet focuses its title and restores focus to the opening row on escape', async () => {
  const focusedIds: string[] = [];
  jest
    .spyOn(ReactNative.AccessibilityInfo, 'sendAccessibilityEvent')
    .mockImplementation((target, event) => {
      expect(event).toBe('focus');
      focusedIds.push(
        (target as unknown as { props: { testID: string } }).props.testID,
      );
    });
  await act(async () =>
    button('conversation-row-first')!.props.onAccessibilityAction({
      nativeEvent: { actionName: 'manage' },
    }),
  );
  await advanceFrame();
  expect(focusedIds.at(-1)).toBe('conversation-actions-title');
  expect(conversationPanel().props.accessibilityViewIsModal).toBe(true);
  await press('conversation-menu-hide');
  await act(async () => conversationPanel().props.onAccessibilityEscape());
  expect(focusedIds).not.toContain('conversation-row-first');
  await act(async () => conversationPanel().props.onAccessibilityEscape());
  await advanceFrame();
  expect(focusedIds.at(-1)).toBe('conversation-row-first');
  expect(hasId('conversation-actions-panel')).toBe(false);
  expect(manage).not.toHaveBeenCalled();
});

test('releases the second-floor gesture when a revealed row is hidden by another device', async () => {
  const canHandlePull = () =>
    (getByGestureTestId(floorGestureIds.entry) as PanGesture).config.enabled;
  expect(canHandlePull()).toBe(true);
  await swipe('first');
  expect(canHandlePull()).toBe(false);
  expect(openFloor).not.toHaveBeenCalled();
  await act(async () =>
    renderer.update(screen([{ ...first, hidden: true }, second])),
  );
  expect(button('conversation-row-first')).toBeUndefined();
  expect(canHandlePull()).toBe(true);
  await advanceFrame();
  const pull = secondFloorGestureHarness().prepare(
    floorGestureIds.entry,
    120,
    300,
  );
  await act(async () => {
    pull.begin();
    pull.move(120, 320);
    pull.move(120, 468);
    pull.release(120, 468);
  });
  expect(pull.wasActivated()).toBe(true);
  expect(openFloor).toHaveBeenCalledTimes(1);
});
