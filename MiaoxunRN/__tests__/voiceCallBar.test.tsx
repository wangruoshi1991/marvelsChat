import React from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import {
  createGestureController,
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Renderer, { act } from 'react-test-renderer';
import {
  VoiceCallBar,
  VoiceCallPosition,
  voiceCallDragCrossedThreshold,
} from '../src/features/voiceCalls/VoiceCallBar';
import type { VoiceCallDisplay } from '../src/features/voiceCalls/voiceCallPresentation';
import { palettes } from '../src/shared/theme';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: jest.fn(() => ({
    top: 44,
    bottom: 34,
    left: 0,
    right: 0,
  })),
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 390, height: 844, scale: 3, fontScale: 1 })),
}));
const connected: VoiceCallDisplay = {
  peerName: 'Synthetic peer',
  phase: 'connected',
  muted: false,
  connectedAt: 1000,
};
let tree: Renderer.ReactTestRenderer;
let props: React.ComponentProps<typeof VoiceCallBar>;
const app = () => (
  <GestureHandlerRootView>
    <VoiceCallBar {...props} />
  </GestureHandlerRootView>
);
const render = async (next: Partial<typeof props> = {}) => {
  props = { ...props, ...next };
  await act(async () => tree.update(app()));
};
const button = () =>
  tree.root
    .findAllByProps({ testID: 'voice-call-bar' })
    .find(node => typeof node.props.onPress === 'function')!;
const animatedPosition = () =>
  tree.root
    .findAllByProps({ testID: 'voice-call-handle-position' })
    .find(node => node.props.jestAnimatedStyle)!;
// Jest loads Reanimated's native helper while tsc sees the web stub.
const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;
const position = () => {
  const style = readAnimatedStyle(animatedPosition());
  const [x, y] = style.transform as [
    { translateX: number },
    { translateY: number },
  ];
  return { ...style, left: x.translateX, top: y.translateY };
};
const panEvent = (
  state: State,
  translationX = 0,
  translationY = 0,
  numberOfPointers = 1,
) => ({ state, translationX, translationY, numberOfPointers });
const drag = (...events: ReturnType<typeof panEvent>[]) =>
  fireGestureHandler(getByGestureTestId('voice-call-drag'), events);
// Reanimated's Jest mapper updates the translated style on the next frame.
const frame = () => act(async () => jest.advanceTimersByTime(17));
const layout = async (width: number, height: number) => {
  await act(async () =>
    tree.root
      .findAllByProps({ testID: 'voice-call-floating-overlay' })[0]
      .props.onLayout({ nativeEvent: { layout: { width, height } } }),
  );
  await frame();
};
beforeEach(async () => {
  jest.useFakeTimers();
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
  jest
    .mocked(useSafeAreaInsets)
    .mockReturnValue({ top: 44, bottom: 34, left: 0, right: 0 });
  props = {
    display: connected,
    palette: palettes.light,
    language: 'zh',
    onRestore: jest.fn(),
    onPositionChange: jest.fn(),
  };
  await act(async () => {
    tree = Renderer.create(app());
  });
  await frame();
});
afterEach(() => {
  act(() => tree.unmount());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('floating handle only represents real connected or reconnecting calls', async () => {
  await render({ display: null });
  const renderedHandle = () =>
    tree.root.findAllByProps({ testID: 'voice-call-bar' });
  expect(renderedHandle()).toHaveLength(0);
  for (const phase of [
    'dialing',
    'outgoing',
    'incoming',
    'ended',
    'failed',
  ] as const) {
    await render({ display: { ...connected, phase } });
    expect(renderedHandle()).toHaveLength(0);
  }
  await render({ display: { ...connected, connectedAt: undefined } });
  expect(renderedHandle()).toHaveLength(0);
  await render({ display: connected });
  expect(button().props.accessibilityLabel).toContain('通话中');
  await render({ display: { ...connected, phase: 'connecting' } });
  expect(button().props.accessibilityLabel).toContain('正在恢复连接');
});

test('defaults to a small handle at the right and upper third without intercepting the page', () => {
  expect(position()).toMatchObject({
    position: 'absolute',
    left: 322,
    top: 56 + (742 - 56) / 3,
    width: 56,
    height: 56,
  });
  const outer = tree.root.findAllByProps({
    testID: 'voice-call-floating-overlay',
  })[0];
  expect(outer.props.pointerEvents).toBe('box-none');
  expect(StyleSheet.flatten(button().props.style)).toMatchObject({
    width: 56,
    height: 56,
    borderRadius: 18,
  });
  expect(props.onRestore).not.toHaveBeenCalled();
  expect(props.onPositionChange).not.toHaveBeenCalled();
});

test('small tap movement restores and only movement past threshold acquires drag', async () => {
  expect(voiceCallDragCrossedThreshold(0, 0, 1)).toBe(false);
  expect(voiceCallDragCrossedThreshold(3, 3, 1)).toBe(false);
  expect(voiceCallDragCrossedThreshold(6, 0, 1)).toBe(false);
  expect(voiceCallDragCrossedThreshold(7, 0, 1)).toBe(true);
  expect(voiceCallDragCrossedThreshold(5, 4, 1)).toBe(true);
  expect(voiceCallDragCrossedThreshold(10, 0, 2)).toBe(false);
  await act(async () => {
    const gesture = createGestureController('voice-call-drag');
    gesture.begin();
    gesture.fail({ translationX: 6 });
    button().props.onPress();
  });
  expect(props.onRestore).toHaveBeenCalledTimes(1);
  expect(props.onPositionChange).not.toHaveBeenCalled();
});

test('dragging clamps to safe boundaries and persists normalized position without restoring', async () => {
  const gesture = createGestureController('voice-call-drag');
  await act(async () => {
    gesture.begin();
    gesture.activate({ translationX: -7, translationY: 0 });
    gesture.update({
      translationX: -999,
      translationY: 999,
      numberOfPointers: 1,
    });
  });
  await frame();
  expect(position()).toMatchObject({ left: 12, top: 742 });
  expect(props.onPositionChange).not.toHaveBeenCalled();
  await act(async () => {
    gesture.end({ translationX: -999, translationY: 999 });
    button().props.onPress();
  });
  await frame();
  expect(position()).toMatchObject({ left: 12, top: 742 });
  expect(props.onPositionChange).toHaveBeenCalledTimes(1);
  expect(props.onPositionChange).toHaveBeenCalledWith({ x: 0, y: 1 });
  expect(props.onRestore).not.toHaveBeenCalled();
  await act(async () => {
    gesture.begin();
    gesture.fail();
    button().props.onPress();
  });
  expect(props.onRestore).toHaveBeenCalledTimes(1);
});

test('saved normalized position survives rerenders and resize while malformed input is clamped', async () => {
  const saved: VoiceCallPosition = { x: 0.25, y: 0.75 };
  await render({ position: saved });
  expect(position()).toMatchObject({
    left: 12 + 310 * 0.25,
    top: 56 + 686 * 0.75,
  });
  await render({
    display: { ...connected, muted: true },
    position: { ...saved },
  });
  expect(position()).toMatchObject({ left: 89.5, top: 570.5 });
  await layout(844, 390);
  expect(position()).toMatchObject({
    left: 12 + 764 * 0.25,
    top: 56 + 232 * 0.75,
  });
  await render({ position: { x: -10, y: 10 } });
  expect(position()).toMatchObject({ left: 12, top: 288 });
  await render({ position: { x: Number.NaN, y: Number.NaN } });
  expect(position()).toMatchObject({ left: 776, top: 56 + 232 / 3 });
});

test('modal topInset false and side safe insets constrain the handle in its actual host frame', async () => {
  jest
    .mocked(useSafeAreaInsets)
    .mockReturnValue({ top: 44, bottom: 20, left: 30, right: 30 });
  await render({ topInset: false, position: { x: 1, y: 0 } });
  await layout(320, 420);
  expect(position()).toMatchObject({ left: 222, top: 12 });
  await render({ position: { x: 0, y: 1 } });
  expect(position()).toMatchObject({ left: 42, top: 332 });
});

test('terminated drag persists clamped location and does not restore', async () => {
  const gesture = createGestureController('voice-call-drag');
  await act(async () => {
    gesture.begin();
    gesture.activate({ translationX: 0, translationY: 0 });
    gesture.update({
      translationX: -100,
      translationY: -100,
      numberOfPointers: 1,
    });
    gesture.update({
      translationX: -300,
      translationY: 100,
      numberOfPointers: 2,
    });
    gesture.cancel({ translationX: -500, translationY: -500 });
  });
  await frame();
  expect(position().left).toBeCloseTo(222);
  expect(position().top).toBeCloseTo(56 + 686 / 3 - 100);
  expect(props.onPositionChange).toHaveBeenCalledTimes(1);
  expect(props.onRestore).not.toHaveBeenCalled();
});

test('VoiceOver activation restores even after dragging and reads full peer and mute state', async () => {
  const peerName = 'A long peer name '.repeat(12);
  await render({
    display: { ...connected, peerName, muted: true },
    language: 'en',
  });
  expect(button().props.accessibilityLabel).toContain(peerName);
  expect(button().props.accessibilityLabel).toContain('Microphone muted');
  await act(async () => {
    drag(panEvent(State.BEGAN), panEvent(State.ACTIVE), panEvent(State.END));
  });
  await act(async () =>
    button().props.onAccessibilityAction({
      nativeEvent: { actionName: 'activate' },
    }),
  );
  expect(props.onRestore).toHaveBeenCalledTimes(1);
  expect(tree.root.findAllByProps({ testID: 'voice-call-end' })).toHaveLength(
    0,
  );
  expect(tree.root.findAllByProps({ testID: 'voice-call-mute' })).toHaveLength(
    0,
  );
});

test('screen reader movement repositions the handle by one handle width and persists at the boundary', async () => {
  const actions = button().props.accessibilityActions.map(
    ({ name }: { name: string }) => name,
  );
  expect(actions).toEqual(
    expect.arrayContaining(['move-left', 'move-right', 'move-up', 'move-down']),
  );
  const move = (actionName: string) =>
    act(async () =>
      button().props.onAccessibilityAction({ nativeEvent: { actionName } }),
    );
  const originalY = 56 + 686 / 3;
  await move('move-left');
  await frame();
  expect(position()).toMatchObject({ left: 322 - 56, top: originalY });
  expect(props.onPositionChange).toHaveBeenLastCalledWith({
    x: expect.closeTo((310 - 56) / 310),
    y: expect.closeTo(1 / 3),
  });
  await move('move-right');
  await move('move-right');
  await frame();
  expect(position()).toMatchObject({ left: 322, top: originalY });
  expect(props.onPositionChange).toHaveBeenLastCalledWith({
    x: 1,
    y: expect.closeTo(1 / 3),
  });
  expect(props.onRestore).not.toHaveBeenCalled();
});
