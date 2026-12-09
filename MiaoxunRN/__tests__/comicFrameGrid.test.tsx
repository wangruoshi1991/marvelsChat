import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import {
  AccessibilityInfo,
  BackHandler,
  DeviceEventEmitter,
  FlatList,
  Image,
  Modal,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
} from 'react-native';
import { comicRenderTask } from '../__fixtures__/comicRender';
import {
  ComicFrameGrid,
  ComicImageViewer,
} from '../src/features/messages/ComicFrameGrid';
import { palettes } from '../src/shared/theme';
import {
  OverlayHost,
  OverlayProvider,
  Sheet,
} from '../src/shared/overlay/OverlayHost';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});

jest.mock('../src/shared/useReduceMotion', () => ({
  useReduceMotion: () => true,
}));

const base = {
  token: 'owner',
  palette: palettes.light,
  language: 'zh' as const,
};
function withOverlay(children: React.ReactNode) {
  return (
    <OverlayProvider>
      {children}
      <OverlayHost />
    </OverlayProvider>
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(global, 'requestAnimationFrame').mockImplementation(callback => {
    callback(0);
    return 0;
  });
});

afterEach(() => {
  jest.clearAllTimers();
  jest.clearAllMocks();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('keeps storyboard grids stable for three frames and opens the selected frame', async () => {
  const onOpen = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <ComicFrameGrid {...base} count={3} onOpen={onOpen} large />,
    );
  });
  const frames = tree.root.findAll(node =>
    /^comic-frame-\d+$/.test(node.props.testID || ''),
  );
  expect(new Set(frames.map(node => node.props.testID))).toEqual(
    new Set(['comic-frame-1', 'comic-frame-2', 'comic-frame-3']),
  );
  const first = frames.find(node => node.props.testID === 'comic-frame-1')!;
  const second = frames.find(node => node.props.testID === 'comic-frame-2')!;
  expect(first.props.style).toEqual(
    expect.arrayContaining([expect.objectContaining({ width: '100%' })]),
  );
  expect(second.props.style).toEqual(
    expect.arrayContaining([expect.objectContaining({ width: '48%' })]),
  );
  act(() => second.props.onPress());
  expect(onOpen).toHaveBeenCalledWith(2, expect.any(Function));
});

test('viewer starts on the requested frame and only exposes save for a real image', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const announce = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => {});
  const task = comicRenderTask({
    status: 'partially_succeeded',
    phase: 'completed',
    allowedActions: [],
    progress: { total: 2, succeeded: 1, failed: 1, unknown: 0 },
    frames: [
      {
        frameIndex: 1,
        status: 'succeeded',
        mediaAssetId: 'asset-1',
        errorCode: null,
      },
      {
        frameIndex: 2,
        status: 'failed',
        mediaAssetId: null,
        errorCode: 'FAILED',
      },
    ],
  });
  let complete!: () => void;
  const onSave = jest.fn(
    () =>
      new Promise<void>(resolve => {
        complete = resolve;
      }),
  );
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      withOverlay(
        <ComicImageViewer
          {...base}
          visible
          count={2}
          task={task}
          initialIndex={1}
          onClose={jest.fn()}
          onSave={onSave}
        />,
      ),
    );
  });
  expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  expect(tree.root.findByProps({ testID: 'overlay-top-sheet' })).toBeDefined();
  expect(
    tree.root.findByProps({ testID: 'comic-image-viewer' }).props.edges,
  ).toEqual(['top', 'bottom']);
  const close = tree.root.findByProps({ testID: 'comic-image-viewer-close' });
  expect(StyleSheet.flatten(close.props.style)).toMatchObject({
    width: 44,
    height: 44,
  });
  const viewport = tree.root.findByProps({
    testID: 'comic-image-viewer-viewport',
  });
  await act(async () => {
    viewport.props.onLayout({
      nativeEvent: { layout: { width: 320, height: 410 } },
    });
  });
  expect(
    tree.root.findByProps({ testID: 'comic-image-viewer-save' }),
  ).toBeTruthy();
  const list = tree.root.findByType(FlatList);
  const save = tree.root.findByProps({ testID: 'comic-image-viewer-save' });
  expect(StyleSheet.flatten(save.props.style)).toMatchObject({
    width: 44,
    height: 44,
  });
  expect(list.props.getItemLayout(null, 1)).toEqual({
    length: 320,
    offset: 320,
    index: 1,
  });
  const image = tree.root.findAllByType(Image).find(node => node.props.source);
  expect(image?.props.resizeMode).toBe('contain');
  expect(StyleSheet.flatten(image?.props.style)).toMatchObject({
    height: '100%',
    width: '100%',
  });
  act(() => {
    save.props.onPress();
    save.props.onPress();
  });
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(
    list.props.data.map((frame: { frameIndex: number }) => frame.frameIndex),
  ).toEqual([1, 2]);
  await act(async () => {
    list.props.onMomentumScrollEnd({
      nativeEvent: { contentOffset: { x: 320 } },
    });
  });
  expect(
    tree.root.findAllByProps({ testID: 'comic-image-viewer-save' }),
  ).toHaveLength(0);
  await act(async () => {
    complete();
  });
  expect(JSON.stringify(tree.toJSON())).not.toContain('已保存到相册');
  expect(announce).not.toHaveBeenCalled();
  await act(async () => tree.unmount());
});

test.each([
  { os: 'ios', error: null, expected: '已保存到相册' },
  { os: 'ios', error: new Error('相册权限不足'), expected: '相册权限不足' },
  { os: 'android', error: null, expected: '已保存到相册' },
] as const)(
  'shows the final save result on $os ($expected)',
  async ({ os, error, expected }) => {
    jest.replaceProperty(Platform, 'OS', os);
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    const task = comicRenderTask({
      frames: [
        {
          frameIndex: 1,
          status: 'succeeded',
          mediaAssetId: 'asset-1',
          errorCode: null,
        },
      ],
    });
    const onSave = jest.fn(async () => {
      if (error) throw error;
    });
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        withOverlay(
          <ComicImageViewer
            {...base}
            visible
            count={1}
            task={task}
            initialIndex={1}
            onClose={jest.fn()}
            onSave={onSave}
          />,
        ),
      );
    });
    const save = tree.root.findByProps({ testID: 'comic-image-viewer-save' });
    await act(async () => save.props.onPress());
    const notice = tree.root
      .findAllByType(Text)
      .find(node => node.props.accessibilityLiveRegion === 'polite');
    expect(notice?.props.children).toBe(expected);
    expect(announce.mock.calls).toEqual(os === 'ios' ? [[expected]] : []);
    await act(async () => tree.unmount());
  },
);

test('the nested viewer handles Escape and Back before its detail and ignores the old save after reopen', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const listeners = new Set<
    Parameters<typeof BackHandler.addEventListener>[1]
  >();
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_event, listener) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    });
  const focus = jest
    .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
    .mockImplementation(() => undefined);
  const closeDetail = jest.fn();
  const task = comicRenderTask({
    frames: [1, 2].map(frameIndex => ({
      frameIndex,
      status: 'succeeded',
      mediaAssetId: `asset-${frameIndex}`,
      errorCode: null,
    })),
  });
  let finishSave!: () => void;
  const onSave = jest.fn(
    () =>
      new Promise<void>(resolve => {
        finishSave = resolve;
      }),
  );
  function Detail() {
    const [frame, setFrame] = React.useState<{
      index: number;
      restoreFocus?: () => void;
    }>();
    return (
      <>
        <ComicFrameGrid
          {...base}
          count={2}
          task={task}
          onOpen={(index, restoreFocus) => setFrame({ index, restoreFocus })}
        />
        <ComicImageViewer
          {...base}
          visible={Boolean(frame)}
          count={2}
          task={task}
          initialIndex={frame?.index ?? 1}
          onClose={() => setFrame(undefined)}
          onDismiss={frame?.restoreFocus}
          onSave={onSave}
        />
      </>
    );
  }
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      withOverlay(
        <Sheet
          id="detail"
          enterDuration={0}
          exitDuration={0}
          onRequestClose={closeDetail}
        >
          <Detail />
        </Sheet>,
      ),
    );
  });
  const press = (testID: string) =>
    act(async () => {
      tree.root
        .findAllByProps({ testID })
        .find(node => typeof node.props.onPress === 'function')!
        .props.onPress();
    });
  const detail = tree.root.findByType(Detail);
  await press('comic-frame-1');
  await press('comic-image-viewer-next');
  await press('comic-image-viewer-save');
  expect(onSave).toHaveBeenCalledWith(2, 'asset-2');
  const setEscapeOwner = jest.mocked(
    NativeModules.MiaoxunOverlayKeys.setEscapeOwner as (
      owner: string | null,
    ) => void,
  );
  await act(async () => {
    DeviceEventEmitter.emit(
      'miaoxunOverlayEscape',
      setEscapeOwner.mock.lastCall?.[0],
    );
  });
  expect(
    tree.root.findAllByProps({ testID: 'comic-image-viewer' }),
  ).toHaveLength(0);
  expect(tree.root.findByType(Detail)).toBe(detail);
  expect(closeDetail).not.toHaveBeenCalled();
  expect(focus).toHaveBeenLastCalledWith(
    expect.objectContaining({
      props: expect.objectContaining({ testID: 'comic-frame-1' }),
    }),
    'focus',
  );
  await press('comic-frame-2');
  await act(async () => finishSave());
  expect(JSON.stringify(tree.toJSON())).not.toContain('已保存到相册');
  const back = () =>
    act(async () => {
      expect(
        [...listeners]
          .reverse()
          .some(listener =>
            listener({ type: 'hardwareBackPress', timeStamp: 0 }),
          ),
      ).toBe(true);
    });
  await back();
  expect(closeDetail).not.toHaveBeenCalled();
  await back();
  expect(closeDetail).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});
