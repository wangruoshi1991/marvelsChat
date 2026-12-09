import React from 'react';
import { Image, StyleSheet } from 'react-native';
import {
  GestureStateManager,
  PointerType,
  State,
  type GestureTouchEvent,
  type PanGesture,
  type TouchData,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ChatLocationMapPicker } from '../src/features/messages/ChatLocationMapPicker';
import {
  chatMapTileSize,
  moveChatMap,
} from '../src/features/messages/chatMapGeometry';
import { chatLocationApi } from '../src/services/api/chatLocationApi';
import { palettes } from '../src/shared/theme';

const gestureId = 'chat-location-map-pan';
const location = { latitude: 31.2304, longitude: 121.4737 };
const size = { width: 340, height: 244 };
const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;

const point = (dx = 0, dy = 0, id = 1): TouchData => ({
  id,
  x: 120 + dx,
  y: 70 + dy,
  absoluteX: 170 + dx,
  absoluteY: 230 + dy,
});
const panGesture = () => getByGestureTestId(gestureId) as PanGesture;

function mapDrag() {
  const gesture = panGesture();
  const { jsEventHandler } = gesture.detectorCallbacks;
  if (!jsEventHandler) throw new Error('Map pan gesture is unavailable');
  const controller = createGestureController(gesture);
  const position = (touches: TouchData[]) => ({
    ...touches[0],
    numberOfPointers: touches.length,
  });
  let current = position([point()]);
  let active = false;
  const activation = jest
    .spyOn(GestureStateManager, 'activate')
    .mockClear()
    .mockImplementation(() => {
      active = true;
      controller.activate(current);
    });
  const touch = (
    eventType: GestureTouchEvent['eventType'],
    touches: TouchData[],
    changedTouches = touches,
  ) => {
    current = position(touches);
    jsEventHandler({
      handlerTag: gesture.handlerTag,
      numberOfTouches: touches.length,
      state: active ? State.ACTIVE : State.BEGAN,
      eventType,
      pointerType: PointerType.TOUCH,
      allTouches: touches,
      changedTouches,
    });
  };
  return {
    activation,
    begin() {
      controller.begin(current);
      touch(1, [point()]);
    },
    move(...touches: TouchData[]) {
      touch(2, touches);
      if (active) controller.update(current);
    },
    add(first: TouchData, second: TouchData) {
      touch(1, [first, second], [second]);
    },
    lift(first: TouchData, second: TouchData) {
      touch(3, [first], [second]);
    },
    release(releasePoint?: TouchData) {
      controller.end(releasePoint ? position([releasePoint]) : current);
    },
    cancel: () => controller.cancel(current),
  };
}

let tree: ReactTestRenderer | undefined;
const canvas = () =>
  tree!.root
    .findAllByProps({ testID: 'chat-location-map' })
    .find(node => typeof node.props.onLayout === 'function')!;
const tiles = () =>
  tree!.root
    .findAllByType(Image)
    .filter(node =>
      node.props.source?.uri?.includes('/api/location/chat-map/tiles/'),
    );
const translation = () =>
  readAnimatedStyle(
    tree!.root
      .findAllByProps({ testID: 'chat-location-map-tiles' })
      .find(node => node.props.jestAnimatedStyle)!,
  ).transform;
const finishFrame = () => act(async () => jest.advanceTimersByTime(17));
const loadTiles = () =>
  act(async () => tiles().forEach(tile => tile.props.onLoad()));

async function mount() {
  const select = jest.fn();
  const moving = jest.fn();
  const screen = (locked: boolean) => (
    <ChatLocationMapPicker
      token="fixture"
      location={location}
      palette={palettes.light}
      language="en"
      locked={locked}
      onSelect={select}
      onMoving={moving}
    />
  );
  await act(async () => {
    tree = create(screen(false));
  });
  await act(async () =>
    canvas().props.onLayout({ nativeEvent: { layout: size } }),
  );
  return {
    select,
    moving,
    lock: () => act(async () => tree!.update(screen(true))),
  };
}

beforeEach(() => {
  jest.useFakeTimers({
    doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  jest.spyOn(chatLocationApi, 'availability').mockResolvedValue({
    map: true,
    search: false,
    attribution: 'Map fixture',
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('requires the authenticated center tile before moving and selects only after release', async () => {
  const { select, moving, lock } = await mount();
  expect(panGesture().config.enabled).toBe(false);
  const displayedTiles = tiles();
  expect(displayedTiles.length).toBeGreaterThan(1);
  const centerTile = displayedTiles.find(tile => {
    const { left, top } = StyleSheet.flatten(tile.props.style);
    return (
      left <= size.width / 2 &&
      left + chatMapTileSize > size.width / 2 &&
      top <= size.height / 2 &&
      top + chatMapTileSize > size.height / 2
    );
  });
  expect(centerTile?.props.source.headers.Authorization).toBe('Bearer fixture');
  await act(async () =>
    displayedTiles
      .filter(tile => tile !== centerTile)
      .forEach(tile => tile.props.onLoad()),
  );
  expect(panGesture().config.enabled).toBe(false);
  await act(async () => centerTile!.props.onLoad());
  expect(panGesture().config.enabled).toBe(true);

  const drag = mapDrag();
  await act(async () => {
    drag.begin();
    drag.move(point(9));
    drag.move(point(89));
  });
  await finishFrame();
  expect(moving.mock.calls).toEqual([[true]]);
  expect(translation()).toEqual([{ translateX: 80 }, { translateY: 0 }]);
  expect(select).not.toHaveBeenCalled();
  await act(async () => drag.release());
  await finishFrame();
  expect(moving.mock.calls).toEqual([[true], [false]]);
  expect(select).toHaveBeenCalledTimes(1);
  expect(select.mock.calls[0][0].longitude).toBeLessThan(location.longitude);
  expect(select.mock.calls[0][0].latitude).toBeCloseTo(location.latitude, 10);
  expect(translation()).toEqual([{ translateX: 0 }, { translateY: 0 }]);

  await lock();
  expect(panGesture().config.enabled).toBe(false);
});

it('requires more than 8 points both to acquire the pan and to move the pin', async () => {
  const { select, moving } = await mount();
  await loadTiles();

  const atStartThreshold = mapDrag();
  await act(async () => {
    atStartThreshold.begin();
    atStartThreshold.move(point(8));
    atStartThreshold.release(point(100));
  });
  await finishFrame();
  expect(atStartThreshold.activation).not.toHaveBeenCalled();
  expect(moving).not.toHaveBeenCalled();

  const atCommitThreshold = mapDrag();
  await act(async () => {
    atCommitThreshold.begin();
    atCommitThreshold.move(point(9));
    atCommitThreshold.move(point(17));
    atCommitThreshold.release(point(100));
  });
  await finishFrame();
  expect(atCommitThreshold.activation).toHaveBeenCalledTimes(1);
  expect(moving.mock.calls).toEqual([[true], [false]]);
  expect(select).not.toHaveBeenCalled();

  const accepted = mapDrag();
  await act(async () => {
    accepted.begin();
    accepted.move(point(9));
    accepted.move(point(18));
    accepted.release(point(-100));
  });
  await finishFrame();
  expect(select).toHaveBeenCalledTimes(1);
  expect(select).toHaveBeenCalledWith(
    moveChatMap(location, 16, { x: 9, y: 0 }),
  );
});

it('keeps the pin after cancellation or a second finger and accepts the next single-finger drag', async () => {
  const { select, moving } = await mount();
  await loadTiles();
  const cancelled = mapDrag();
  await act(async () => {
    cancelled.begin();
    cancelled.move(point(0, 9));
    cancelled.move(point(0, 39));
  });
  await finishFrame();
  expect(translation()).toEqual([{ translateX: 0 }, { translateY: 30 }]);
  await act(async () => cancelled.cancel());
  await finishFrame();
  expect(translation()).toEqual([{ translateX: 0 }, { translateY: 0 }]);
  expect(moving.mock.calls).toEqual([[true], [false]]);
  expect(select).not.toHaveBeenCalled();
  moving.mockClear();

  const interrupted = mapDrag();
  const second = point(130, 70, 2);
  await act(async () => {
    interrupted.begin();
    interrupted.move(point(9));
    interrupted.move(point(39));
    interrupted.add(point(39), second);
    interrupted.move(point(60), second);
    interrupted.lift(point(60), second);
    interrupted.move(point(80));
  });
  await finishFrame();
  expect(translation()).toEqual([{ translateX: 30 }, { translateY: 0 }]);
  expect(moving.mock.calls).toEqual([[true]]);
  await act(async () => interrupted.release());
  await finishFrame();
  expect(translation()).toEqual([{ translateX: 0 }, { translateY: 0 }]);
  expect(moving.mock.calls).toEqual([[true], [false]]);
  expect(select).not.toHaveBeenCalled();

  const fresh = mapDrag();
  await act(async () => {
    fresh.begin();
    fresh.move(point(0, -9));
    fresh.move(point(0, -39));
    fresh.release();
  });
  await finishFrame();
  expect(select).toHaveBeenCalledTimes(1);
  expect(select).toHaveBeenCalledWith(
    moveChatMap(location, 16, { x: 0, y: -30 }),
  );
});

it('provides directional accessibility actions when the map can be moved', async () => {
  const { select, lock } = await mount();
  const move = (actionName: string) =>
    act(async () =>
      canvas().props.onAccessibilityAction({ nativeEvent: { actionName } }),
    );
  await move('north');
  expect(select).not.toHaveBeenCalled();
  await loadTiles();
  expect(
    canvas().props.accessibilityActions.map(
      ({ name }: { name: string }) => name,
    ),
  ).toEqual(['north', 'south', 'east', 'west']);
  await move('north');
  await move('west');
  expect(select.mock.calls[0][0].latitude).toBeGreaterThan(location.latitude);
  expect(select.mock.calls[1][0].longitude).toBeLessThan(location.longitude);
  await lock();
  await move('east');
  expect(select).toHaveBeenCalledTimes(2);
});
