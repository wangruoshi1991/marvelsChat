import { ScrollView } from 'react-native';
import {
  GestureStateManager,
  PointerType,
  State,
  type GestureTouchEvent,
  type ManualGesture,
  type PanGesture,
  type TouchData,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import type { ReactTestInstance } from 'react-test-renderer';
import {
  type SecondFloorExitDirection,
  type SecondFloorExitOptions,
  useSecondFloorExitTouchObserver,
} from '../src/features/second-floor/useSecondFloorExitGesture';

// Jest loads the native helper while TypeScript sees the web stub.
const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;

export const floorAnimatedStyle = (root: ReactTestInstance, testID: string) =>
  readAnimatedStyle(
    root.findAllByProps({ testID }).find(node => node.props.jestAnimatedStyle)!,
  );
export const floorLandingScroller = (root: ReactTestInstance) =>
  root
    .findAllByType(ScrollView)
    .find(node => node.props.testID === 'floor-landing-scroll')!;

export const floorGestureIds = {
  entry: 'second-floor-entry-pan',
  handle: 'second-floor-return-pan',
  content: 'second-floor-content-return-pan',
} as const;

export function useFileListExitFixture(): SecondFloorExitOptions {
  return {
    ...useSecondFloorExitTouchObserver(true),
    enabled: true,
    motion: { direction: 'up', extent: 800, duration: 240, reduceMotion: true },
    distance: 160,
    progress: useSharedValue(1),
    motionDirection: useSharedValue<SecondFloorExitDirection>('up'),
    closing: useSharedValue(false),
    onReady: jest.fn(),
    onCommit: jest.fn(() => true),
  };
}

type Finish = typeof State.END | typeof State.FAILED | typeof State.CANCELLED;

const touchPoint = (x: number, y: number, id = 1): TouchData => ({
  id,
  x,
  y,
  absoluteX: x,
  absoluteY: y,
});

export function secondFloorGestureHarness() {
  const handlers = new Map<
    number,
    { activate: () => void; finish: (state: Finish) => void }
  >();
  jest
    .spyOn(GestureStateManager, 'activate')
    .mockImplementation(tag => handlers.get(tag)?.activate());
  jest
    .spyOn(GestureStateManager, 'fail')
    .mockImplementation(tag => handlers.get(tag)?.finish(State.FAILED));
  jest
    .spyOn(GestureStateManager, 'deactivate')
    .mockImplementation(tag => handlers.get(tag)?.finish(State.END));

  return {
    prepare(
      id: (typeof floorGestureIds)[keyof typeof floorGestureIds],
      atX = 120,
      atY = 500,
    ) {
      const gesture = getByGestureTestId(id) as ManualGesture | PanGesture;
      const { jsEventHandler } = gesture.detectorCallbacks;
      if (!jsEventHandler) throw new Error(`Missing floor gesture ${id}`);
      const controller = createGestureController(gesture);
      const tag = gesture.handlerTag;
      let state: GestureTouchEvent['state'] = State.UNDETERMINED;
      let activated = false;
      let first = touchPoint(atX, atY);
      const finish = (next: Finish) => {
        if (state !== State.BEGAN && state !== State.ACTIVE) return;
        state = next;
        if (next === State.FAILED) controller.fail();
        else if (next === State.CANCELLED) controller.cancel();
        else controller.end();
      };
      const send = (
        eventType: GestureTouchEvent['eventType'],
        allTouches: TouchData[],
        changedTouches = allTouches,
      ) => {
        jsEventHandler({
          handlerTag: tag,
          numberOfTouches: allTouches.length,
          state,
          eventType,
          pointerType: PointerType.TOUCH,
          allTouches,
          changedTouches,
        });
      };
      const terminate = (point?: TouchData) => {
        send(3, [], point ? [point] : []);
        finish(State.END);
      };
      return {
        wasActivated: () => activated,
        begin() {
          handlers.set(tag, {
            activate: () => {
              if (state !== State.BEGAN) return;
              state = State.ACTIVE;
              activated = true;
              controller.activate();
            },
            finish,
          });
          state = State.BEGAN;
          controller.begin();
          send(1, [first]);
        },
        move(x: number, y: number, velocityY = 0) {
          first = touchPoint(x, y);
          send(2, [first]);
          if (state === State.ACTIVE)
            controller.update({ absoluteX: x, absoluteY: y, velocityY });
        },
        addSecondFinger(x: number, y: number) {
          const second = touchPoint(x, y, 2);
          send(1, [first, second], [second]);
        },
        release(x = first.absoluteX, y = first.absoluteY) {
          terminate(touchPoint(x, y));
        },
        releaseWithoutPoint() {
          terminate();
        },
        cancel() {
          send(4, [], [first]);
          finish(State.CANCELLED);
        },
      };
    },
  };
}
