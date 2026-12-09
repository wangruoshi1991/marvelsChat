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
import { act } from 'react-test-renderer';

export const miaoCardPan = () =>
  getByGestureTestId('miao-card-pan') as PanGesture;

const finger = (x = 0, y = 0, id = 1): TouchData => ({
  id,
  x: 100 + x,
  y: 100 + y,
  absoluteX: 140 + x,
  absoluteY: 200 + y,
});

export function createMiaoCardDrag(grantOnRequest = true) {
  const gesture = miaoCardPan();
  const { jsEventHandler } = gesture.detectorCallbacks;
  if (!jsEventHandler) throw new Error('Miao card pan gesture is unavailable');
  const controller = createGestureController(gesture);
  let primary = finger();
  let secondary: TouchData | undefined;
  let velocityX = 0;
  let activated = false;
  let finished = false;
  const pointers = () => (secondary ? [primary, secondary] : [primary]);
  const position = () => ({
    ...primary,
    numberOfPointers: pointers().length,
    translationX: primary.x - 100,
    translationY: primary.y - 100,
    velocityX,
  });
  const activation = jest
    .spyOn(GestureStateManager, 'activate')
    .mockImplementation(() => {
      if (!grantOnRequest) return;
      activated = true;
      controller.activate(position());
    });
  const failure = jest
    .spyOn(GestureStateManager, 'fail')
    .mockImplementation(() => {
      finished = true;
      controller.fail(position());
    });
  const touch = (
    eventType: GestureTouchEvent['eventType'],
    allTouches: TouchData[],
    changedTouches: TouchData[],
  ) => {
    if (finished || gesture.config.enabled === false) return;
    jsEventHandler({
      handlerTag: gesture.handlerTag,
      numberOfTouches: allTouches.length,
      state: activated ? State.ACTIVE : State.BEGAN,
      eventType,
      pointerType: PointerType.TOUCH,
      allTouches,
      changedTouches,
    });
  };

  return {
    get activated() {
      return activated;
    },
    begin() {
      controller.begin(position());
      touch(1, [primary], [primary]);
    },
    move(x: number, y = 0, speed = 0) {
      primary = finger(x, y);
      velocityX = speed;
      touch(2, pointers(), [primary]);
      if (activated && !finished) controller.update(position());
    },
    addPointer(x: number, y = 0) {
      secondary = finger(x, y, 2);
      touch(1, pointers(), [secondary]);
    },
    removePointer() {
      if (!secondary) throw new Error('There is no second pointer to remove');
      const previous = secondary;
      secondary = undefined;
      touch(3, [primary], [previous]);
    },
    release() {
      touch(3, [], pointers());
      if (finished) return;
      finished = true;
      if (activated) controller.end(position());
      else controller.fail(position());
    },
    cancel() {
      if (finished) return;
      finished = true;
      controller.cancel(position());
    },
    restore() {
      activation.mockRestore();
      failure.mockRestore();
    },
  };
}

/** The requested displacement starts at the point where the card acquires the pan. */
export async function swipeMiaoCard(dx: number, dy = 0, velocityX = 0) {
  const drag = createMiaoCardDrag();
  const activationX = Math.sign(dx) * 9;
  try {
    await act(async () => {
      drag.begin();
      drag.move(activationX);
      drag.move(activationX + dx, dy, velocityX);
      drag.release();
    });
    return drag.activated;
  } finally {
    drag.restore();
  }
}
