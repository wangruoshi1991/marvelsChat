import React from 'react';
import {
  GestureStateManager,
  type GestureTouchEvent,
  type LongPressGesture,
  type PanGesture,
  PointerType,
  State,
  type TouchData,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import Renderer, { act } from 'react-test-renderer';
import { ChatVoiceMessage } from '../src/features/messages/ChatVoiceMessage';
import type { ChatAttachmentDTO } from '../src/models/api';
import * as audio from '../src/services/chatVoiceAudio';
import { palettes } from '../src/shared/theme';

const attachment: ChatAttachmentDTO = {
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'audio',
  filename: 'voice.m4a',
  title: 'Voice',
  mimeType: 'audio/mp4',
  byteSize: 1000,
  durationMs: 4500,
  downloadPath:
    '/api/chat-attachments/00000000-0000-4000-8000-000000000001/content',
  data: {},
};
let tree: Renderer.ReactTestRenderer;
let complete: () => void;
let error: jest.Mock;
let snapshot: audio.VoicePlaybackState;
const button = () =>
  tree.root.find(
    item =>
      item.props.testID === 'chat-attachment-audio' &&
      typeof item.props.onPress === 'function',
  );
const track = () => tree.root.findByProps({ testID: 'chat-voice-seek' });
const timeText = () =>
  React.Children.toArray(
    tree.root.findByProps({ testID: 'chat-voice-time' }).props.children,
  )
    .join('')
    .replace(/\s+/g, ' ');
const measureTrack = (width: number) =>
  act(async () =>
    track().props.onLayout({ nativeEvent: { layout: { width } } }),
  );
const touch = (x: number, y = 0, id = 1): TouchData => ({
  id,
  x,
  y,
  absoluteX: 100 + x,
  absoluteY: 260 + y,
});

function seekGesture() {
  const gesture = getByGestureTestId('voice-seek-drag') as PanGesture;
  const controller = createGestureController(gesture);
  const { jsEventHandler } = gesture.detectorCallbacks;
  if (!jsEventHandler) throw new Error('Voice seek handler is unavailable');
  jest
    .spyOn(GestureStateManager, 'activate')
    .mockImplementation(() => controller.activate());
  jest
    .spyOn(GestureStateManager, 'deactivate')
    .mockImplementation(() => controller.end());
  jest
    .spyOn(GestureStateManager, 'fail')
    .mockImplementation(() => controller.fail());

  const emit = (
    eventType: GestureTouchEvent['eventType'],
    allTouches: TouchData[],
    changedTouches: TouchData[],
  ) =>
    jsEventHandler({
      handlerTag: gesture.handlerTag,
      numberOfTouches: allTouches.length,
      state: State.BEGAN,
      eventType,
      allTouches,
      changedTouches,
      pointerType: PointerType.TOUCH,
    });

  return {
    down(point: TouchData) {
      controller.begin();
      emit(1, [point], [point]);
    },
    move(point: TouchData) {
      emit(2, [point], [point]);
    },
    up(point: TouchData) {
      emit(3, [], [point]);
    },
    secondPointer(first: TouchData, second: TouchData) {
      emit(1, [first, second], [second]);
    },
    cancel: controller.cancel.bind(controller),
  };
}
const render = (token = 'synthetic-owner') => (
  <ChatVoiceMessage
    attachment={attachment}
    token={token}
    palette={palettes.light}
    language="zh"
    onActionMessage={error}
  />
);
const press = async () => {
  await act(async () => button().props.onPress());
};
const tick = async (ms = 200) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

beforeEach(async () => {
  jest.useFakeTimers();
  error = jest.fn();
  snapshot = {
    phase: 'playing',
    positionMs: 1200,
    durationMs: 4500,
    waveform: Array.from({ length: 32 }, (_, i) => i / 31),
  };
  jest.spyOn(audio, 'playVoiceAttachment').mockImplementation(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  jest
    .spyOn(audio, 'readVoicePlayback')
    .mockImplementation(async () => snapshot);
  jest
    .spyOn(audio, 'setVoicePlaybackPaused')
    .mockImplementation(async (_id, paused) => {
      snapshot = { ...snapshot, phase: paused ? 'paused' : 'playing' };
      return true;
    });
  jest.spyOn(audio, 'stopVoicePlayback').mockImplementation(() => undefined);
  await act(async () => {
    tree = Renderer.create(render());
  });
});
afterEach(() => {
  act(() => tree.unmount());
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('loading is cancellable and does not invent a waveform or playback position', async () => {
  expect(
    tree.root.findAllByProps({ testID: 'chat-voice-waveform' }),
  ).toHaveLength(0);
  await press();
  expect(button().props.accessibilityLabel).toBe('取消加载语音');
  await press();
  expect(audio.stopVoicePlayback).toHaveBeenCalledTimes(1);
  await act(async () => complete());
  await tick();
  expect(audio.readVoicePlayback).not.toHaveBeenCalled();
  expect(button().props.accessibilityLabel).toBe('播放语音，5 秒');
});

test('actual progress and waveform survive pause, resume does not create a second playback, completion resets position', async () => {
  await press();
  await tick(100);
  expect(button().props.accessibilityLabel).toBe('暂停语音播放');
  expect(button().props.accessibilityValue.text).toBe('0:01 / 0:05');
  expect(
    tree.root.findAllByProps({ testID: 'chat-voice-waveform' }).length,
  ).toBeGreaterThan(0);
  await press();
  expect(button().props.accessibilityLabel).toBe('继续播放语音');
  await tick(1000);
  expect(button().props.accessibilityValue.text).toBe('0:01 / 0:05');
  await press();
  expect(button().props.accessibilityLabel).toBe('暂停语音播放');
  expect(audio.playVoiceAttachment).toHaveBeenCalledTimes(1);
  expect(
    jest.mocked(audio.setVoicePlaybackPaused).mock.calls.map(call => call[1]),
  ).toEqual([true, false]);
  await act(async () => complete());
  expect(button().props.accessibilityLabel).toBe('播放语音，5 秒');
  expect(button().props.accessibilityValue).toBeUndefined();
  expect(
    tree.root.findAllByProps({ testID: 'chat-voice-waveform' }).length,
  ).toBeGreaterThan(0);
});

test('slow native reads do not accumulate and late reads cannot cross an account boundary', async () => {
  let resolve!: (value: audio.VoicePlaybackState) => void;
  jest.mocked(audio.readVoicePlayback).mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  await press();
  await tick(100);
  await tick(3000);
  expect(audio.readVoicePlayback).toHaveBeenCalledTimes(1);
  await act(async () => tree.update(render('different-synthetic-owner')));
  await act(async () => {
    resolve(snapshot);
    complete();
  });
  expect(button().props.accessibilityLabel).toBe('播放语音，5 秒');
  expect(
    tree.root.findAllByProps({ testID: 'chat-voice-waveform' }),
  ).toHaveLength(0);
  expect(audio.stopVoicePlayback).toHaveBeenCalledTimes(1);
});

test('failure exposes retry and a new scoped playback can succeed', async () => {
  jest
    .mocked(audio.playVoiceAttachment)
    .mockRejectedValueOnce(new Error('Synthetic offline'));
  await press();
  expect(error).toHaveBeenCalledWith('Synthetic offline');
  expect(button().props.accessibilityLabel).toBe('重试播放语音');
  await press();
  await tick(100);
  expect(button().props.accessibilityLabel).toBe('暂停语音播放');
  expect(audio.playVoiceAttachment).toHaveBeenCalledTimes(2);
});

test('failed pause does not pretend the native player paused', async () => {
  await press();
  await tick(100);
  jest.mocked(audio.setVoicePlaybackPaused).mockResolvedValueOnce(false);
  await press();
  expect(button().props.accessibilityLabel).toBe('暂停语音播放');
});

test('a playing snapshot already in flight cannot undo a successful pause', async () => {
  await press();
  await tick(100);
  let resolve!: (value: audio.VoicePlaybackState) => void;
  jest.mocked(audio.readVoicePlayback).mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  await tick();
  await press();
  expect(button().props.accessibilityLabel).toBe('继续播放语音');
  await act(async () => resolve({ ...snapshot, phase: 'playing' }));
  expect(button().props.accessibilityLabel).toBe('继续播放语音');
});

test('paused timing stays unchanged during a position or speed command and trusts the native readback', async () => {
  await press();
  await tick(100);
  await press();
  const seek = jest
    .spyOn(audio, 'seekVoicePlayback')
    .mockImplementation(async (_id, target) => {
      snapshot = { ...snapshot, positionMs: target };
      return true;
    });
  const rate = jest
    .spyOn(audio, 'setVoicePlaybackRate')
    .mockResolvedValue(true);
  await act(async () =>
    track().props.onAccessibilityAction({
      nativeEvent: { actionName: 'increment' },
    }),
  );
  const [playbackId] = jest.mocked(audio.playVoiceAttachment).mock.calls[0];
  expect(seek).toHaveBeenCalledWith(playbackId, 4500);
  await tick();
  expect(button().props.accessibilityValue.text).toBe('0:04 / 0:05');
  const speed = tree.root.findByProps({ testID: 'chat-voice-rate' });
  await act(async () => speed.props.onPress());
  await act(async () => speed.props.onPress());
  expect(speed.props.accessibilityValue.text).toBe('2×');
  expect(rate.mock.calls).toEqual([
    [playbackId, 1.5],
    [playbackId, 2],
  ]);
  expect(button().props.accessibilityLabel).toBe('继续播放语音');
  expect(audio.setVoicePlaybackPaused).toHaveBeenCalledTimes(1);
  await act(async () => complete());
  expect(speed.props.accessibilityValue.text).toBe('1×');
  expect(speed.props.disabled).toBe(true);
});

test('a waveform hold uses the same menu delay without seeking', async () => {
  const openTools = jest.fn();
  await act(async () =>
    tree.update(
      React.cloneElement(render(), { onOpenMessageActions: openTools }),
    ),
  );
  await press();
  await tick(100);
  const seek = jest.spyOn(audio, 'seekVoicePlayback').mockResolvedValue(true);
  const hold = getByGestureTestId('voice-seek-hold') as LongPressGesture;
  expect(button().props.delayLongPress).toBe(420);
  expect(hold.config).toMatchObject({ minDurationMs: 420, maxDist: 8 });
  await measureTrack(80);
  const scrub = seekGesture();
  await act(async () => scrub.down(touch(40)));
  await tick(419);
  expect(openTools).not.toHaveBeenCalled();
  // RNGH recognizes the configured duration natively; Jest emits that state.
  await tick(1);
  await act(async () => {
    fireGestureHandler(hold, [
      { state: State.BEGAN, absoluteX: 140, absoluteY: 260 },
      { state: State.ACTIVE, absoluteX: 142, absoluteY: 261, duration: 420 },
      { state: State.END, absoluteX: 142, absoluteY: 261, duration: 420 },
    ]);
    scrub.up(touch(42, 1));
  });
  await tick(0);
  expect(openTools).toHaveBeenCalledWith(
    undefined,
    attachment.id,
    expect.any(Function),
    { x: 140, y: 260 },
  );
  expect(seek).not.toHaveBeenCalled();
  await act(async () =>
    track().props.onAccessibilityAction({
      nativeEvent: { actionName: 'show-menu' },
    }),
  );
  expect(openTools).toHaveBeenLastCalledWith(
    undefined,
    attachment.id,
    expect.any(Function),
  );
});

test('scrubbing previews from the measured track and seeks exactly once on release', async () => {
  await press();
  await tick(100);
  const seek = jest.spyOn(audio, 'seekVoicePlayback').mockResolvedValue(true);
  await measureTrack(80);
  const scrub = seekGesture();

  await act(async () => scrub.down(touch(40)));
  await tick(17);
  expect(timeText()).toBe('0:02 / 0:05');
  await act(async () => scrub.move(touch(65)));
  await tick(17);
  expect(timeText()).toBe('0:03 / 0:05');
  expect(track().props.accessibilityValue.text).toBe('0:01 / 0:05');
  expect(seek).not.toHaveBeenCalled();

  // A relayout during a drag shouldn't change the target under the finger.
  await measureTrack(160);
  await act(async () => scrub.up(touch(70)));
  await tick(17);
  const [playbackId] = jest.mocked(audio.playVoiceAttachment).mock.calls[0];
  expect(seek).toHaveBeenCalledTimes(1);
  expect(seek).toHaveBeenCalledWith(playbackId, 3938);
  expect(timeText()).toBe('0:01 / 0:05');
});

test.each([
  ['tap', 0, 0, 2250],
  ['exact vertical limit', 1, 12, 2306],
  ['equal diagonal', 13, 13, 2981],
  ['outside the right edge', 150, 0, 4500],
] as const)(
  'seeks after %s without changing the release geometry',
  async (_label, dx, dy, target) => {
    await press();
    await tick(100);
    const seek = jest.spyOn(audio, 'seekVoicePlayback').mockResolvedValue(true);
    await measureTrack(80);
    const scrub = seekGesture();
    await act(async () => {
      scrub.down(touch(40));
      scrub.up(touch(40 + dx, dy));
    });
    await tick(0);
    const [playbackId] = jest.mocked(audio.playVoiceAttachment).mock.calls[0];
    expect(seek).toHaveBeenCalledTimes(1);
    expect(seek).toHaveBeenCalledWith(playbackId, target);
  },
);

test('vertical scroll and multitouch cancel the preview without seeking', async () => {
  await press();
  await tick(100);
  const seek = jest.spyOn(audio, 'seekVoicePlayback').mockResolvedValue(true);
  await measureTrack(80);
  const scrub = seekGesture();
  const first = touch(40);
  await act(async () => {
    scrub.down(first);
    scrub.move(touch(41, 13));
    scrub.up(touch(70));
  });
  await tick(17);
  expect(timeText()).toBe('0:01 / 0:05');
  await act(async () => {
    scrub.down(first);
    scrub.move(touch(70));
    scrub.secondPointer(touch(70), touch(60, 0, 2));
    scrub.up(touch(70));
  });
  await tick(17);
  expect(timeText()).toBe('0:01 / 0:05');
  expect(seek).not.toHaveBeenCalled();
});

test('cancellation and playback completion clear scrub previews without sending a stale seek', async () => {
  await press();
  await tick(100);
  const seek = jest.spyOn(audio, 'seekVoicePlayback').mockResolvedValue(true);
  await measureTrack(80);
  const scrub = seekGesture();
  await act(async () => {
    scrub.down(touch(40));
    scrub.move(touch(60));
    scrub.cancel();
  });
  await tick(17);
  expect(timeText()).toBe('0:01 / 0:05');
  await act(async () => scrub.down(touch(70)));
  await act(async () => complete());
  await act(async () => scrub.up(touch(70)));
  await tick(0);
  expect(track().props.accessibilityState.disabled).toBe(true);
  expect(seek).not.toHaveBeenCalled();
});
