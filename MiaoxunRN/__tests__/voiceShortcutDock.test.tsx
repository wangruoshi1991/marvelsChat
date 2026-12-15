import React from 'react';
import {
  AccessibilityInfo,
  AppState,
  AppStateStatus,
  BackHandler,
  Linking,
  NativeModules,
  StyleSheet,
  Text,
} from 'react-native';
import {
  GestureStateManager,
  PointerType,
  State,
  type GestureTouchEvent,
  type ManualGesture,
  type TouchData,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { withTiming } from 'react-native-reanimated';
import TestRenderer, { act } from 'react-test-renderer';
import {
  VoiceShortcutDock,
  voiceShortcutActionAt,
} from '../src/features/agents/VoiceShortcutDock';
import {
  startSpeechRecognition,
  prepareSpeechRecognition,
  SpeechRecognitionUpdate,
} from '../src/services/speechToText';
import { palettes } from '../src/shared/theme';

jest.mock('react-native-reanimated', () => {
  const reanimated = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...reanimated,
    withTiming: jest.fn(reanimated.withTiming),
  };
});

jest.mock('../src/services/speechToText', () => ({
  startSpeechRecognition: jest.fn(),
  prepareSpeechRecognition: jest.fn(),
}));
const startSpeech = jest.mocked(startSpeechRecognition);
const prepareSpeech = jest.mocked(prepareSpeechRecognition);
let renderer: TestRenderer.ReactTestRenderer;
let stateChange: (state: AppStateStatus) => void;
const compose = jest.fn();
const butler = jest.fn();
const submitButlerVoice = jest.fn();
const cancelButlerVoiceRequest = jest.fn();
const feed = jest.fn();
const expanded = jest.fn();
let update: (value: SpeechRecognitionUpdate) => void;
let resolve: (text: string) => void;
let reject: (reason: Error) => void;
let finish: jest.Mock;
let cancel: jest.Mock;
const props = {
  palette: palettes.light,
  language: 'zh' as const,
  onCompose: compose,
  onOpenButler: butler,
  onSubmitButlerVoice: submitButlerVoice,
  onCancelButlerVoiceRequest: cancelButlerVoiceRequest,
  onToggleFeed: feed,
  onExpandedChange: expanded,
};
const trigger = () =>
  renderer.root.findByProps({ testID: 'voice-shortcut-trigger' });
const triggerContainer = () =>
  renderer.root.findByProps({ testID: 'voice-shortcut-trigger-frame' });
const action = (label: string) =>
  renderer.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
const voiceCard = () =>
  renderer.root.findAllByProps({ testID: 'butler-voice-identity' })[0];
const haptic = () => NativeModules.MiaoxunHapticsModule.trigger as jest.Mock;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
const triggerFrame = () => StyleSheet.flatten(trigger().props.style);
const gestureId = 'voice-shortcut-hold';
const point = (x: number, y: number, dx = 0, dy = 0, id = 0): TouchData => ({
  id,
  x: x + dx,
  y: y + dy,
  absoluteX: 37 + x + dx,
  absoluteY: 48 + y + dy,
});

function physicalHold(locationX: number, locationY: number) {
  const gesture = getByGestureTestId(gestureId) as ManualGesture;
  const controller = createGestureController(gestureId);
  let state: GestureTouchEvent['state'] = State.BEGAN;
  const touchPoint = (dx?: number, dy?: number) =>
    point(locationX, locationY, dx, dy);
  let first = touchPoint();
  const activation = jest
    .spyOn(GestureStateManager, 'activate')
    .mockClear()
    .mockImplementation(() => {
      if (state !== State.BEGAN) return;
      state = State.ACTIVE;
      controller.activate();
    });
  const end = (next: typeof State.FAILED | typeof State.END) => {
    if (state !== State.BEGAN && state !== State.ACTIVE) return;
    state = next;
    if (next === State.FAILED) controller.fail();
    else controller.end();
  };
  jest
    .spyOn(GestureStateManager, 'fail')
    .mockImplementation(() => end(State.FAILED));
  jest
    .spyOn(GestureStateManager, 'deactivate')
    .mockImplementation(() => end(State.END));
  const send = (
    eventType: GestureTouchEvent['eventType'],
    allTouches: TouchData[],
    changedTouches = allTouches,
  ) => {
    const { jsEventHandler } = gesture.detectorCallbacks;
    if (!jsEventHandler)
      throw new Error('Voice shortcut gesture is unavailable');
    jsEventHandler({
      eventType,
      handlerTag: gesture.handlerTag,
      state,
      numberOfTouches: allTouches.length,
      pointerType: PointerType.TOUCH,
      allTouches,
      changedTouches,
    });
  };
  return {
    activation,
    begin() {
      controller.begin();
      send(1, [first]);
    },
    move(dx: number, dy: number) {
      first = touchPoint(dx, dy);
      send(2, [first]);
    },
    stalePanUpdate(translationX: number, translationY: number) {
      controller.update({ translationX, translationY });
    },
    addSecondFinger(dx = 5, dy = 0) {
      const second = point(locationX, locationY, dx, dy, 1);
      send(1, [first, second], [second]);
    },
    release(dx?: number, dy?: number) {
      send(3, [], [touchPoint(dx, dy)]);
      end(State.END);
    },
    interrupt() {
      send(4, [], [first]);
      if (state === State.BEGAN || state === State.ACTIVE) {
        state = State.CANCELLED;
        controller.cancel();
      }
    },
  };
}

let finger: ReturnType<typeof physicalHold>;
const touchAct = (callback: () => void) =>
  act(() => {
    callback();
    jest.runAllTicks();
  });
const advance = (ms: number) => touchAct(() => jest.advanceTimersByTime(ms));
const beginHold = (
  locationX = triggerFrame().width / 2,
  locationY = triggerFrame().height / 2,
) => {
  // Worklets' Jest adapter runs queued UI dispatches on a zero-delay timer.
  // Let a preceding route change or gesture finish before the next touch.
  advance(0);
  touchAct(() => {
    const frame = triggerContainer();
    const { right, bottom } = StyleSheet.flatten(frame.props.style);
    const { width, height } = triggerFrame();
    const layout = {
      x: 390 - right - width,
      y: 844 - bottom - height,
      width,
      height,
    };
    frame.props.onLayout({ nativeEvent: { layout } });
    finger = physicalHold(layout.x + locationX, layout.y + locationY);
    finger.begin();
  });
};
const hold = (locationX?: number, locationY?: number) => {
  beginHold(locationX, locationY);
  advance(480);
};
const move = (dx: number, dy: number) => touchAct(() => finger.move(dx, dy));
const release = (dx?: number, dy?: number) =>
  touchAct(() => finger.release(dx, dy));
const chooseButler = () => {
  hold();
  release(-64, 0);
};
const listening = () =>
  act(() =>
    update({ requestId: 'current', state: 'listening', text: '整理周末照片' }),
  );

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    stateChange = listener;
    return { remove: jest.fn() };
  });
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  finish = jest.fn();
  cancel = jest.fn();
  startSpeech.mockImplementation((_, callback) => {
    update = callback!;
    return {
      result: new Promise<string>((done, fail) => {
        resolve = done;
        reject = fail;
      }),
      finish,
      cancel,
    };
  });
  // The dock now reads the system "reduce motion" preference through a shared
  // hook that starts disabled and enables motion once the read resolves, so the
  // mount has to flush that promise inside `act`.
  await act(async () => {
    renderer = TestRenderer.create(<VoiceShortcutDock {...props} />);
  });
});
afterEach(() => {
  act(() => renderer.unmount());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('short tap does not expose the shortcuts or start speech', () => {
  expect(trigger().props.accessibilityHint).toContain(
    '轻点仅关闭已展开的快捷入口',
  );
  act(() => trigger().props.onAccessibilityTap());
  expect(expanded).not.toHaveBeenCalledWith(true);
  beginHold();
  release();
  expect(startSpeech).not.toHaveBeenCalled();
  expect(action('切换到键盘')).toBeUndefined();
  expect(action('妙讯管家语音输入')).toBeUndefined();
  expect(action('切换到瀑布')).toBeUndefined();
  expect(expanded).not.toHaveBeenCalledWith(true);
});

test('Miao expands the touch frame around the same button center and opens after 400ms', () => {
  const { width, height } = triggerFrame();
  const { right, bottom } = StyleSheet.flatten(triggerContainer().props.style);
  expect(width).toBe(75);
  expect(height).toBe(75);
  expect(right + width / 2).toBe(20 + 55 / 2);
  expect(bottom + height / 2).toBe(88 + 55 / 2);

  beginHold();
  advance(399);
  expect(action('切换到键盘')).toBeUndefined();
  expect(startSpeech).not.toHaveBeenCalled();
  advance(1);
  expect(action('切换到键盘')).toBeDefined();
  expect(startSpeech).toHaveBeenCalledTimes(1);
});

test('a first touch outside the measured trigger cannot open the dock after sliding into it', () => {
  beginHold(-5);
  move(30, 0);
  advance(600);
  expect(finger.activation).not.toHaveBeenCalled();
  expect(expanded).not.toHaveBeenCalledWith(true);
  expect(startSpeech).not.toHaveBeenCalled();
  expect(haptic()).not.toHaveBeenCalled();
  release(30, 0);

  hold();
  expect(action('切换到键盘')).toBeDefined();
  expect(startSpeech).toHaveBeenCalledTimes(1);
});

test.each([
  [24, true],
  [25, false],
])('a %spt drift during the Miao hold opens menu = %s', (dx, shouldOpen) => {
  beginHold();
  advance(200);
  move(dx, 0);
  advance(200);
  expect(Boolean(action('切换到键盘'))).toBe(shouldOpen);
  expect(startSpeech).toHaveBeenCalledTimes(shouldOpen ? 1 : 0);
});

test('the accessible shortcut menu opens the keyboard without requesting speech', () => {
  const menu = trigger().props.accessibilityActions.find(
    (item: { label: string }) => item.label === '打开快捷菜单',
  );
  expect(menu).toBeDefined();
  act(() =>
    trigger().props.onAccessibilityAction({
      nativeEvent: { actionName: menu.name },
    }),
  );
  expect(expanded).toHaveBeenLastCalledWith(true);
  expect(action('切换到键盘')).toBeDefined();
  expect(action('妙讯管家语音输入')).toBeDefined();
  expect(action('切换到瀑布')).toBeDefined();
  act(() => action('切换到键盘').props.onPress());
  expect(compose).toHaveBeenCalledWith(undefined);
  expect(startSpeech).not.toHaveBeenCalled();
  expect(prepareSpeech).not.toHaveBeenCalled();
});

test('the accessible task layout action toggles only the feed without speech permission', () => {
  const layout = trigger().props.accessibilityActions.find(
    (item: { label: string }) => item.label === '切换任务布局',
  );
  expect(layout).toBeDefined();
  act(() =>
    trigger().props.onAccessibilityAction({
      nativeEvent: { actionName: layout.name },
    }),
  );
  expect(feed).toHaveBeenCalledTimes(1);
  expect(compose).not.toHaveBeenCalled();
  expect(butler).not.toHaveBeenCalled();
  expect(startSpeech).not.toHaveBeenCalled();
  expect(prepareSpeech).not.toHaveBeenCalled();
});

test('accessible longpress starts speech only when Butler is selected and sends on the final result', async () => {
  act(() =>
    trigger().props.onAccessibilityAction({
      nativeEvent: { actionName: 'longpress' },
    }),
  );
  expect(startSpeech).not.toHaveBeenCalled();
  expect(expanded).toHaveBeenLastCalledWith(true);
  act(() => action('妙讯管家语音输入').props.onPress());
  expect(startSpeech).toHaveBeenCalledTimes(1);
  listening();
  expect(voiceCard()).toBeDefined();
  expect(action('说完了')).toBeUndefined();
  expect(finish).not.toHaveBeenCalled();
  await act(async () => resolve('确认语音快捷入口'));
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
  expect(feed).not.toHaveBeenCalled();
});

test('releasing a stationary hold discards speech and closes the shortcuts', async () => {
  hold();
  listening();
  const discardedResult = resolve;
  expect(voiceCard()).toBeUndefined();
  release(0, 0);
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
  expect(action('切换到键盘')).toBeUndefined();
  expect(action('妙讯管家语音输入')).toBeUndefined();
  expect(action('切换到瀑布')).toBeUndefined();
  await act(async () => discardedResult('原地松手的结果'));
  expect(voiceCard()).toBeUndefined();
  expect(submitButlerVoice).not.toHaveBeenCalled();
  expect(compose).not.toHaveBeenCalled();
  expect(expanded).toHaveBeenLastCalledWith(false);
});

test('Android Back dismisses the open shortcut menu and cancels staged speech', () => {
  let onBack!: Parameters<typeof BackHandler.addEventListener>[1];
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_, handler) => {
      onBack = handler;
      return { remove: jest.fn() };
    });
  hold();
  act(() => {
    expect(onBack({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(true);
  });
  release(0, 0);
  expect(action('切换到键盘')).toBeUndefined();
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledTimes(1);
});

test('Miao uses the same activation, hover, and confirmation feedback as Xun', () => {
  hold();
  move(-64, 0);
  move(-68, 0);
  move(0, 64);
  release(0, 64);
  const miaoHaptics = [...haptic().mock.calls];
  act(() => renderer.update(<VoiceShortcutDock {...props} tone="xun" />));
  haptic().mockClear();
  hold();
  move(-64, 0);
  move(-68, 0);
  move(0, 64);
  release(0, 64);
  expect(haptic().mock.calls).toEqual(miaoHaptics);
  expect(miaoHaptics).toEqual([
    ['activation'],
    ['hover'],
    ['hover'],
    ['confirmation'],
  ]);
});

test('reentering Butler after exiting its tolerance ticks once without restarting speech', () => {
  hold();
  move(-64, 0);
  listening();
  move(-44, 0);
  move(-41, 0);
  move(-44, 0);
  move(-64, 0);
  move(-68, 0);
  release(-68, 0);
  expect(haptic().mock.calls).toEqual([
    ['activation'],
    ['hover'],
    ['hover'],
    ['confirmation'],
  ]);
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledTimes(1);
  expect(finger.activation).toHaveBeenCalledTimes(1);
});

test('Xun voice selection emits its confirmation without a second activation', () => {
  act(() => renderer.update(<VoiceShortcutDock {...props} tone="xun" />));
  hold();
  move(0, -64);
  release(0, -64);
  expect(haptic().mock.calls).toEqual([
    ['activation'],
    ['hover'],
    ['confirmation'],
  ]);
  expect(startSpeech).toHaveBeenCalledTimes(1);
});

test('a second finger before activation cancels the hold even if neither finger moves', () => {
  beginHold();
  touchAct(() => finger.addSecondFinger());
  advance(480);
  release(-64, 0);
  expect(haptic()).not.toHaveBeenCalled();
  expect(startSpeech).not.toHaveBeenCalled();
  expect(expanded).not.toHaveBeenCalledWith(true);
});

test('a second finger during speech cancels instead of confirming Butler', () => {
  hold();
  move(-64, 0);
  touchAct(() => finger.addSecondFinger());
  release(-64, 0);
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
  expect(haptic().mock.calls).toEqual([['activation'], ['hover']]);
});

test('a second finger on the Butler option outside the trigger also cancels the active hold', () => {
  hold();
  move(-64, 0);
  expect(voiceCard()).toBeDefined();
  touchAct(() => finger.addSecondFinger(-80, 0));
  release(-64, 0);
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
  expect(haptic().mock.calls).toEqual([['activation'], ['hover']]);
});

test('native touch cancellation discards the staged voice and does not affect the next hold', () => {
  hold();
  move(-64, 0);
  touchAct(() => finger.interrupt());
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
  expect(submitButlerVoice).not.toHaveBeenCalled();

  hold();
  release(-64, 0);
  expect(startSpeech).toHaveBeenCalledTimes(2);
  expect(finish).toHaveBeenCalledTimes(1);
});

test.each([
  ['keyboard', -64, compose, feed],
  ['waterfall', 64, feed, compose],
] as const)(
  'sliding to %s suppresses the voice card and discards speech',
  async (target, y, selected, other) => {
    hold();
    expect(startSpeech).toHaveBeenCalledTimes(1);
    expect(voiceCard()).toBeUndefined();
    listening();
    move(0, y);
    expect(voiceCard()).toBeUndefined();
    release(0, y);
    expect(expanded).toHaveBeenLastCalledWith(false);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(finish).not.toHaveBeenCalled();
    expect(selected).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    if (target === 'keyboard') expect(compose).toHaveBeenCalledWith(undefined);
    else expect(feed).toHaveBeenCalledWith();
    await act(async () => resolve('不应交给键盘或瀑布'));
    expect(submitButlerVoice).not.toHaveBeenCalled();
    expect(prepareSpeech).not.toHaveBeenCalled();
    expect(voiceCard()).toBeUndefined();
  },
);

test('holding starts recognition and releasing over Butler finishes and submits once', async () => {
  hold();
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(voiceCard()).toBeUndefined();
  listening();
  expect(voiceCard()).toBeUndefined();
  move(-64, 0);
  const identity = voiceCard();
  const mark = identity.findByProps({ testID: 'butler-voice-mark' });
  const name = identity.findByType(Text);
  expect(mark.parent).toBe(name.parent);
  expect(mark.parent!.children.indexOf(mark)).toBeLessThan(
    mark.parent!.children.indexOf(name),
  );
  expect(StyleSheet.flatten(identity.props.style).flexDirection).toBe('column');
  expect(name.props.children).toBe('妙讯管家');
  expect(text()).toContain('正在听');
  expect(text()).toContain('整理周末照片');
  expect(action('说完了')).toBeUndefined();
  expect(finish).not.toHaveBeenCalled();
  release(-64, 0);
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledTimes(1);
  expect(voiceCard()).toBeDefined();
  expect(text()).toContain('正在完成识别');
  expect(submitButlerVoice).not.toHaveBeenCalled();
  await act(async () => resolve(' 整理周末照片并做一本相册 '));
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
  expect(submitButlerVoice).toHaveBeenCalledWith(
    '整理周末照片并做一本相册',
    undefined,
    expect.any(AbortSignal),
  );
  expect(compose).not.toHaveBeenCalled();
  expect(butler).not.toHaveBeenCalled();
});

test('a fast release over Butler ends a recognition session that is still preparing', async () => {
  hold();
  release(-64, 0);
  expect(finish).toHaveBeenCalledTimes(1);
  expect(submitButlerVoice).not.toHaveBeenCalled();
  expect(text()).toContain('正在完成识别');
  await act(async () => resolve('请整理本周任务'));
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
});

test('releasing over Butler does not finish an already finishing native session again', async () => {
  hold();
  act(() =>
    update({ requestId: 'current', state: 'finishing', text: '正在等待尾句' }),
  );
  release(-64, 0);
  expect(finish).not.toHaveBeenCalled();
  await act(async () => resolve('包含尾句的完整需求'));
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
});

test('a natural result received during the hold waits for Butler release', async () => {
  hold();
  await act(async () => resolve('提前完成的识别结果'));
  expect(submitButlerVoice).not.toHaveBeenCalled();
  expect(voiceCard()).toBeUndefined();
  move(-64, 0);
  expect(submitButlerVoice).not.toHaveBeenCalled();
  await act(async () => {
    finger.release(-64, 0);
    jest.runAllTicks();
  });
  expect(finish).not.toHaveBeenCalled();
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
  expect(submitButlerVoice).toHaveBeenCalledWith(
    '提前完成的识别结果',
    undefined,
    expect.any(AbortSignal),
  );
});

test.each([
  ['keyboard', -64, compose],
  ['waterfall', 64, feed],
] as const)(
  'moving from Butler to %s immediately hides the voice card and releases without sending',
  async (target, y, selected) => {
    hold();
    listening();
    move(-64, 0);
    expect(voiceCard()).toBeDefined();
    move(0, 0);
    expect(text()).toContain('松手取消');
    move(0, y);
    expect(voiceCard()).toBeUndefined();
    expect(text()).not.toContain('松手取消');
    release(0, y);
    expect(cancel).toHaveBeenCalledTimes(1);
    if (target === 'keyboard') expect(selected).toHaveBeenCalledWith(undefined);
    else expect(selected).toHaveBeenCalledWith();
    await act(async () => resolve('从妙管家移出的语音'));
    expect(submitButlerVoice).not.toHaveBeenCalled();
  },
);

test('leaving Butler in neutral previews cancellation and returning keeps the same transcript', async () => {
  hold();
  listening();
  move(-64, 0);
  expect(text()).toContain('正在听');
  const timing = jest.mocked(withTiming).mockClear();
  move(0, 0);
  expect(
    timing.mock.calls.some(
      ([target, config]) => target === 1 && config?.duration === 150,
    ),
  ).toBe(true);
  expect(voiceCard()).toBeDefined();
  expect(text()).toContain('松手取消');
  expect(text()).toContain('滑回妙管家继续');
  expect(text()).toContain('整理周末照片');
  expect(cancel).not.toHaveBeenCalled();
  expect(submitButlerVoice).not.toHaveBeenCalled();
  await act(async () => resolve('完整的周末照片需求'));
  expect(text()).toContain('松手取消');
  expect(text()).toContain('完整的周末照片需求');
  expect(submitButlerVoice).not.toHaveBeenCalled();
  move(-64, 0);
  expect(text()).not.toContain('松手取消');
  expect(text()).toContain('完整的周末照片需求');
  expect(startSpeech).toHaveBeenCalledTimes(1);
  await act(async () => {
    finger.release(-64, 0);
    jest.runAllTicks();
  });
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
  expect(submitButlerVoice).toHaveBeenCalledWith(
    '完整的周末照片需求',
    undefined,
    expect.any(AbortSignal),
  );
});

test('releasing during the cancel preview discards that recording and its late result', async () => {
  hold();
  listening();
  move(-64, 0);
  move(0, 0);
  expect(text()).toContain('松手取消');
  release(0, 0);
  expect(voiceCard()).toBeUndefined();
  expect(action('切换到键盘')).toBeUndefined();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
  await act(async () => resolve('取消后的最终识别结果'));
  expect(submitButlerVoice).not.toHaveBeenCalled();
  expect(text()).not.toContain('取消后的最终识别结果');
});

test('a rejected submission stays explicit and preserves the recognized text', async () => {
  submitButlerVoice.mockRejectedValueOnce(new Error('请先添加妙讯管家'));
  chooseButler();
  await act(async () => resolve('整理聊天记录'));
  expect(text()).toContain('请先添加妙讯管家');
  expect(text()).toContain('整理聊天记录');
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
});

test('cancel during preflight aborts before the caller can open chat', async () => {
  let rejectSubmission!: (cause: Error) => void;
  submitButlerVoice.mockReturnValueOnce(
    new Promise<void>((_, fail) => {
      rejectSubmission = fail;
    }),
  );
  chooseButler();
  await act(async () => resolve('整理聊天记录'));
  expect(text()).toContain('正在打开妙讯管家');
  const signal = submitButlerVoice.mock.calls[0][2] as AbortSignal;
  expect(signal.aborted).toBe(false);
  act(() => action('取消语音输入').props.onPress());
  expect(signal.aborted).toBe(true);
  await act(async () => rejectSubmission(new Error('迟到的提交错误')));
  expect(text()).not.toContain('迟到的提交错误');
});

test.each([
  ['keyboard', 0, -64, 'resolve'],
  ['waterfall', 0, 64, 'reject'],
] as const)(
  '%s ignores speech completion or failure received before release',
  async (_, x, y, result) => {
    hold();
    await act(async () => {
      if (result === 'resolve') resolve('本轮无关的听写');
      else reject(new Error('系统语音识别失败'));
    });
    expect(voiceCard()).toBeUndefined();
    move(x, y);
    expect(voiceCard()).toBeUndefined();
    release(x, y);
    expect(voiceCard()).toBeUndefined();
    expect(submitButlerVoice).not.toHaveBeenCalled();
    expect(prepareSpeech).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
  },
);

test('cancelling the panel ignores delayed updates and final results', async () => {
  chooseButler();
  act(() => action('取消语音输入').props.onPress());
  listening();
  await act(async () => resolve('迟到的识别结果'));
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(submitButlerVoice).not.toHaveBeenCalled();
  expect(text()).not.toContain('迟到');
});

test('native failure during a hold is shown only after selecting Butler and allows keyboard afterward', async () => {
  hold();
  await act(async () => reject(new Error('未获得麦克风权限。')));
  expect(voiceCard()).toBeUndefined();
  release(-64, 0);
  expect(text()).toContain('未获得麦克风权限。');
  expect(action('切换到键盘')).toBeUndefined();
  hold();
  release(0, -64);
  expect(compose).toHaveBeenCalledWith(undefined);
});

test('an empty result displays an error without opening Butler', async () => {
  chooseButler();
  await act(async () => resolve('  '));
  expect(text()).toContain('没有识别到有效文字');
  expect(submitButlerVoice).not.toHaveBeenCalled();
  expect(butler).not.toHaveBeenCalled();
  expect(action('重新说')).toBeUndefined();
  chooseButler();
  await act(async () => resolve('重新长按后的有效需求'));
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
});

test('an off-target drag cancels the staged speech', () => {
  hold();
  move(0, -64);
  release(0, 0);
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(voiceCard()).toBeUndefined();
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(compose).not.toHaveBeenCalled();
});

test.each([
  [37.5, 1],
  [1, 37.5],
  [37.5, 74],
  [74, 37.5],
])(
  'a stationary release at trigger edge %s,%s closes without selecting',
  (x, y) => {
    hold(x, y);
    release(0, 0);
    expect(startSpeech).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(expanded.mock.calls).toEqual([[true], [false]]);
    expect(compose).not.toHaveBeenCalled();
    expect(butler).not.toHaveBeenCalled();
    expect(feed).not.toHaveBeenCalled();
  },
);

test('selection stays aligned with the visible button when the initial touch is off centre', () => {
  hold(7.5, 7.5);
  release(30, -50);
  expect(compose).toHaveBeenCalledWith(undefined);
  expect(cancel).toHaveBeenCalledTimes(1);
});

test.each([
  [-48, false, true],
  [-47, false, false],
  [-44, true, true],
  [-42, true, true],
  [-41, true, false],
])(
  'Miao uses the release point %s with previous Butler hover = %s (selected = %s)',
  (x, hovered, selected) => {
    hold();
    if (hovered) move(-64, 0);
    release(x, 0);
    expect(finish).toHaveBeenCalledTimes(selected ? 1 : 0);
    expect(cancel).toHaveBeenCalledTimes(selected ? 0 : 1);
    expect(submitButlerVoice).not.toHaveBeenCalled();
  },
);

test('small movement beyond the Butler edge keeps it selected until leaving its exit tolerance', () => {
  hold();
  listening();
  move(-64, 0);
  move(-44, 0);
  expect(voiceCard()).toBeDefined();
  expect(text()).not.toContain('松手取消');
  move(-41, 0);
  expect(text()).toContain('松手取消');
  move(-44, 0);
  expect(text()).toContain('松手取消');
  move(-48, 0);
  expect(text()).not.toContain('松手取消');
});

test('hover and release follow the same native touch instead of stale pan geometry', () => {
  hold();
  touchAct(() => {
    finger.stalePanUpdate(0, -64);
    finger.move(-64, 0);
  });
  expect(voiceCard()).toBeDefined();
  expect(haptic().mock.calls).toEqual([['activation'], ['hover']]);

  touchAct(() => {
    finger.stalePanUpdate(-64, 0);
    finger.release(0, 0);
  });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
  expect(submitButlerVoice).not.toHaveBeenCalled();
});

test('the final recognition state ignores a late native update after failure', async () => {
  chooseButler();
  await act(async () => reject(new Error('识别失败')));
  act(() =>
    update({ requestId: 'current', state: 'listening', text: '迟到内容' }),
  );
  expect(text()).toContain('识别失败');
  expect(text()).not.toContain('迟到内容');
  expect(expanded).toHaveBeenLastCalledWith(false);
});

test('releasing twice on a shortcut cannot submit or start recognition twice', async () => {
  hold();
  release(-64, 0);
  release(-64, 0);
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledTimes(1);
  await act(async () => resolve('唯一的识别结果'));
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
});

test('short dragging without a move event does not open shortcuts on release', () => {
  beginHold();
  release(0, 30);
  expect(startSpeech).not.toHaveBeenCalled();
  expect(expanded).not.toHaveBeenCalledWith(true);
});

test('reduce motion closes the visual menu immediately while keeping a new hold usable', async () => {
  jest
    .mocked(AccessibilityInfo.isReduceMotionEnabled)
    .mockResolvedValueOnce(true);
  await act(async () =>
    renderer.update(<VoiceShortcutDock {...props} key="reduced-motion" />),
  );
  hold();
  expect(action('切换到键盘')).toBeDefined();
  release(40, 0);
  expect(
    renderer.root.findAllByProps({ accessibilityLabel: '切换到键盘' }),
  ).toHaveLength(0);
  hold();
  expect(action('切换到键盘')).toBeDefined();
});

test('with reduce motion enabled the cancel cue stays usable after sliding out and back', async () => {
  jest
    .mocked(AccessibilityInfo.isReduceMotionEnabled)
    .mockResolvedValueOnce(true);
  await act(async () =>
    renderer.update(<VoiceShortcutDock {...props} key="reduced-cancel" />),
  );
  hold();
  listening();
  move(-80, 0);
  const timing = jest.mocked(withTiming).mockClear();
  move(0, 0);
  expect(timing).not.toHaveBeenCalled();
  expect(text()).toContain('松手取消');
  expect(text()).toContain('整理周末照片');
  move(-80, 0);
  expect(text()).not.toContain('松手取消');
  move(0, 0);
  release(0, 0);
  expect(voiceCard()).toBeUndefined();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(submitButlerVoice).not.toHaveBeenCalled();
});

test('closing buttons stop accepting touches and a new hold survives the previous exit animation', () => {
  hold();
  advance(300);
  release(40, 0);
  expect(action('切换到键盘')).toBeUndefined();
  const closingButtons = renderer.root.findAllByProps({
    accessibilityLabel: '切换到键盘',
  });
  expect(
    closingButtons.every(button => button.props.accessibilityState.disabled),
  ).toBe(true);
  advance(70);
  hold();
  advance(300);
  expect(action('切换到键盘')).toBeDefined();
  expect(expanded).toHaveBeenLastCalledWith(true);
});

test('xun shares the compact target geometry and opens tasks without starting audio', () => {
  act(() => renderer.update(<VoiceShortcutDock {...props} tone="xun" />));
  expect(trigger().props.accessibilityLabel).toBe('打开语音快捷菜单');
  expect(trigger().props.accessibilityActions[0].label).toBe('打开语音菜单');
  expect(triggerFrame().width).toBe(54);
  expect(triggerFrame().height).toBe(54);
  beginHold();
  advance(479);
  expect(action('替我规划')).toBeUndefined();
  advance(1);
  // The visible V15 labels are 语音 / 未读 / 规划; the action lookup keeps
  // the longer accessibility label so VoiceOver still explains each action.
  expect(action('替我规划')).toBeDefined();
  expect(action('查看任务')).toBeUndefined();
  expect(action('切换' + '到瀑布')).toBeUndefined();
  expect(
    renderer.root.findByProps({ testID: 'voice-menu-backdrop' }),
  ).toBeDefined();
  expect(
    renderer.root.findByProps({ testID: 'voice-trigger-halo' }),
  ).toBeDefined();
  expect(voiceShortcutActionAt(0, -80)).toBe('keyboard');
  expect(voiceShortcutActionAt(-80, 0)).toBe('butler');
  release(0, 64);
  expect(feed).toHaveBeenCalledTimes(1);
  expect(startSpeech).not.toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(voiceShortcutActionAt(0, 0)).toBeNull();
  expect(voiceShortcutActionAt(0, 80)).toBe('feed');
  expect(voiceShortcutActionAt(-56, -56)).toBeNull();
});

test('switching back to miao restores the miao long-press action label', () => {
  act(() => renderer.update(<VoiceShortcutDock {...props} tone="xun" />));
  act(() => renderer.update(<VoiceShortcutDock {...props} tone="miao" />));
  expect(trigger().props.accessibilityLabel).toBe('长按打开妙页快捷菜单');
  expect(trigger().props.accessibilityActions[0].label).toBe(
    '打开妙页快捷菜单',
  );
});

test('xun voice recognition uses the V15 confirmation card structure', async () => {
  act(() => renderer.unmount());
  await act(async () => {
    renderer = TestRenderer.create(<VoiceShortcutDock {...props} tone="xun" />);
  });
  hold();
  expect(startSpeech).not.toHaveBeenCalled();
  expect(
    renderer.root.findAllByProps({ accessibilityLabel: '语音识别内容' }),
  ).toHaveLength(0);
  move(0, -80);
  release(0, -80);
  expect(startSpeech).toHaveBeenCalledTimes(1);
  listening();
  expect(renderer.root.findAllByProps({ testID: 'voice-pulse' })).toHaveLength(
    0,
  );
  expect(text()).toContain('语音');
  expect(text()).toContain('正在识别你的意图');
  expect(text()).toContain('等待语音');
  expect(text()).toContain('重新说');
  expect(text()).toContain('确认执行');
  expect(
    renderer.root.findByProps({ accessibilityLabel: '语音识别内容' }),
  ).toBeDefined();
  expect(
    renderer.root.findByProps({ accessibilityLabel: '确认执行' }).props
      .disabled,
  ).toBe(true);
});

test('xun opens system settings after speech access is denied without restarting recording', async () => {
  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  try {
    act(() => renderer.update(<VoiceShortcutDock {...props} tone="xun" />));
    hold();
    move(0, -80);
    release(0, -80);
    await act(async () =>
      reject(
        Object.assign(new Error('permission denied'), {
          code: 'speech_denied',
        }),
      ),
    );
    expect(text()).toContain('打开系统设置');
    act(() => action('打开系统设置').props.onPress());
    expect(settings).toHaveBeenCalledTimes(1);
    expect(prepareSpeech).not.toHaveBeenCalled();
    expect(startSpeech).toHaveBeenCalledTimes(1);
  } finally {
    settings.mockRestore();
  }
});

test('xun ready card can restart recognition without closing the card', async () => {
  act(() => renderer.update(<VoiceShortcutDock {...props} tone="xun" />));
  hold();
  move(0, -64);
  release(0, -64);
  listening();
  await act(async () => resolve('重新识别前的草稿'));
  expect(
    renderer.root.findByProps({ accessibilityLabel: '语音识别内容' }).props
      .value,
  ).toBe('重新识别前的草稿');
  await act(async () =>
    renderer.root.findByProps({ accessibilityLabel: '重新说' }).props.onPress(),
  );
  expect(startSpeech).toHaveBeenCalledTimes(2);
  expect(text()).toContain('正在识别你的意图');
  expect(
    renderer.root.findByProps({ accessibilityLabel: '语音识别内容' }).props
      .value,
  ).toBe('');
  expect(expanded).toHaveBeenLastCalledWith(false);
});

test('xun ready card closes when the outside backdrop is pressed', async () => {
  act(() => renderer.update(<VoiceShortcutDock {...props} tone="xun" />));
  hold();
  move(0, -64);
  release(0, -64);
  listening();
  await act(async () => resolve('待关闭的语音草稿'));
  const backdrop = renderer.root.findByProps({
    testID: 'xun-status-backdrop',
  });
  await act(async () => backdrop.props.onPress());
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(
    renderer.root.findAllByProps({ testID: 'xun-status-backdrop' }),
  ).toHaveLength(0);
});

test.each([
  [24, true],
  [25, false],
])(
  'switching to xun keeps the new trigger center and compact option boundary aligned at %spt',
  async (dx, selectsOption) => {
    act(() => renderer.update(<VoiceShortcutDock {...props} tone="xun" />));
    hold(27, 27);
    release(dx, -80);
    expect(startSpeech).toHaveBeenCalledTimes(selectsOption ? 1 : 0);
    expect(finish).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    await act(async () => resolve('讯页边缘滑选'));
    if (selectsOption) {
      expect(
        renderer.root.findByProps({ accessibilityLabel: '确认执行' }).props
          .disabled,
      ).toBe(false);
      await act(async () =>
        renderer.root
          .findByProps({ accessibilityLabel: '确认执行' })
          .props.onPress(),
      );
    }
    expect(compose).toHaveBeenCalledTimes(selectsOption ? 1 : 0);
  },
);

test.each(['resolve', 'reject'] as const)(
  'account changes ignore an old %s and keep recognition results separate',
  async outcome => {
    const nextSubmit = jest.fn();
    chooseButler();
    listening();
    const oldResolve = resolve;
    const oldReject = reject;
    act(() =>
      renderer.update(
        <VoiceShortcutDock
          {...props}
          key="new-owner"
          onSubmitButlerVoice={nextSubmit}
        />,
      ),
    );
    await act(async () => {
      if (outcome === 'resolve') oldResolve('旧账号需求');
      else oldReject(new Error('旧账号错误'));
    });
    expect(submitButlerVoice).not.toHaveBeenCalled();
    expect(nextSubmit).not.toHaveBeenCalled();
    chooseButler();
    await act(async () => resolve('新账号需求'));
    expect(nextSubmit).toHaveBeenCalledWith(
      '新账号需求',
      undefined,
      expect.any(AbortSignal),
    );
  },
);

test('background and later remount cannot route a previous session result', async () => {
  chooseButler();
  listening();
  act(() => stateChange('background'));
  expect(cancel).toHaveBeenCalledTimes(1);
  await act(async () => resolve('旧会话'));
  expect(submitButlerVoice).not.toHaveBeenCalled();
});

test('active false cancels audio even when component remains mounted', async () => {
  chooseButler();
  listening();
  act(() => renderer.update(<VoiceShortcutDock {...props} active={false} />));
  expect(cancel).toHaveBeenCalledTimes(1);
  await act(async () => resolve('离开后的结果'));
  expect(submitButlerVoice).not.toHaveBeenCalled();
});

test('a new Butler request supersedes the old recognition and submits with its identity', async () => {
  const oldRequest = {};
  const nextRequest = {};
  act(() =>
    renderer.update(
      <VoiceShortcutDock {...props} butlerVoiceRequest={oldRequest} />,
    ),
  );
  expect(startSpeech).toHaveBeenCalledTimes(1);
  const oldResolve = resolve;
  act(() =>
    renderer.update(
      <VoiceShortcutDock {...props} butlerVoiceRequest={nextRequest} />,
    ),
  );
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(startSpeech).toHaveBeenCalledTimes(2);
  await act(async () => oldResolve('旧卡片'));
  expect(submitButlerVoice).not.toHaveBeenCalled();
  await act(async () => resolve('新卡片'));
  expect(submitButlerVoice).toHaveBeenCalledWith(
    '新卡片',
    nextRequest,
    expect.any(AbortSignal),
  );
  expect(submitButlerVoice).toHaveBeenCalledTimes(1);
});

test('closing a contextual voice panel notifies its caller and does not reopen it', async () => {
  const request = {};
  act(() =>
    renderer.update(
      <VoiceShortcutDock {...props} butlerVoiceRequest={request} />,
    ),
  );
  act(() => action('取消语音输入').props.onPress());
  expect(cancelButlerVoiceRequest).toHaveBeenCalledWith(request);
  act(() =>
    renderer.update(
      <VoiceShortcutDock {...props} butlerVoiceRequest={request} />,
    ),
  );
  expect(startSpeech).toHaveBeenCalledTimes(1);
  await act(async () => resolve('已取消的卡片请求'));
  expect(submitButlerVoice).not.toHaveBeenCalled();
});

test('clearing the original context cancels without delivering delayed results', async () => {
  act(() =>
    renderer.update(<VoiceShortcutDock {...props} butlerVoiceRequest={{}} />),
  );
  act(() => renderer.update(<VoiceShortcutDock {...props} />));
  expect(cancel).toHaveBeenCalledTimes(1);
  await act(async () => resolve('过期卡片'));
  expect(submitButlerVoice).not.toHaveBeenCalled();
});

test('leaving a route while the menu is open clears it before the dock returns', () => {
  hold();
  expect(action('切换到键盘')).toBeDefined();
  act(() => renderer.update(<VoiceShortcutDock {...props} active={false} />));
  expect(
    renderer.root.findAllByProps({ accessibilityLabel: '切换到键盘' }),
  ).toHaveLength(0);

  act(() => renderer.update(<VoiceShortcutDock {...props} active />));
  expect(
    renderer.root.findAllByProps({ accessibilityLabel: '切换到键盘' }),
  ).toHaveLength(0);
  hold();
  expect(action('切换到键盘')).toBeDefined();
});

test('scroll movement before threshold never starts a microphone or opens menu', () => {
  beginHold();
  move(0, 30);
  advance(480);
  release();
  expect(startSpeech).not.toHaveBeenCalled();
  expect(expanded).not.toHaveBeenCalledWith(true);
});

test('first-use page permissions complete separately and require another hold to record', async () => {
  let authorize!: () => void;
  const cancelPreparation = jest.fn();
  prepareSpeech.mockReturnValueOnce({
    result: new Promise<void>(done => {
      authorize = done;
    }),
    cancel: cancelPreparation,
  });
  chooseButler();
  await act(async () =>
    reject(
      Object.assign(new Error('首次使用请先开启语音权限，再长按说话。'), {
        code: 'speech_permission_required',
      }),
    ),
  );
  expect(prepareSpeech).not.toHaveBeenCalled();
  act(() => action('开启语音权限').props.onPress());
  expect(text()).toContain('请完成系统语音授权');
  act(() => stateChange('inactive'));
  expect(cancelPreparation).not.toHaveBeenCalled();
  await act(async () => authorize());
  act(() => stateChange('active'));
  expect(text()).toContain('权限已开启，请重新长按说话');
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(compose).not.toHaveBeenCalled();
  expect(butler).not.toHaveBeenCalled();
  hold();
  expect(voiceCard()).toBeUndefined();
  expect(startSpeech).toHaveBeenCalledTimes(2);
  move(-64, 0);
  expect(text()).toContain('正在准备麦克风');
});

test('background cancels permission preparation and late permission completion cannot reopen the dock', async () => {
  let authorize!: () => void;
  const cancelPreparation = jest.fn();
  prepareSpeech.mockReturnValueOnce({
    result: new Promise<void>(done => {
      authorize = done;
    }),
    cancel: cancelPreparation,
  });
  chooseButler();
  await act(async () =>
    reject(
      Object.assign(new Error('permission required'), {
        code: 'speech_permission_required',
      }),
    ),
  );
  act(() => action('开启语音权限').props.onPress());
  act(() => stateChange('background'));
  expect(cancelPreparation).toHaveBeenCalledTimes(1);
  await act(async () => authorize());
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(text()).not.toContain('权限已开启');
});

test('a release arriving after an inactive cancellation cannot reopen shortcuts', () => {
  hold();
  act(() => stateChange('inactive'));
  release();
  expect(expanded).toHaveBeenLastCalledWith(false);
  expect(action('切换到键盘')).toBeUndefined();
  expect(startSpeech).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledTimes(1);
});

test('denied permission shows an explicit settings action without starting audio again', async () => {
  let failPermission!: (cause: Error) => void;
  prepareSpeech.mockReturnValueOnce({
    result: new Promise<void>((_, fail) => {
      failPermission = fail;
    }),
    cancel: jest.fn(),
  });
  chooseButler();
  await act(async () =>
    reject(
      Object.assign(new Error('permission required'), {
        code: 'speech_permission_required',
      }),
    ),
  );
  act(() => action('开启语音权限').props.onPress());
  await act(async () =>
    failPermission(
      Object.assign(new Error('未获得麦克风权限，请前往系统设置开启。'), {
        code: 'speech_denied',
      }),
    ),
  );
  expect(text()).toContain('未获得麦克风权限');
  expect(action('打开系统设置')).toBeDefined();
  expect(startSpeech).toHaveBeenCalledTimes(1);
});
