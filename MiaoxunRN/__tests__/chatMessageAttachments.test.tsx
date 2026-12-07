import React from 'react';
import {
  AccessibilityInfo,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  StyleSheet,
} from 'react-native';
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
import TestRenderer, { act } from 'react-test-renderer';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import {
  ChatMessageAttachments,
  ChatMessageAttachmentsHandle,
} from '../src/features/messages/ChatMessageAttachments';
import { ChatFilePreviewScreen } from '../src/features/messages/ChatFilePreview';
import { ChatAttachmentPreviewContext } from '../src/features/messages/chatAttachmentPreviewContext';
import { ChatMessageMenu } from '../src/features/messages/ChatMessageMenu';
import type { ChatAttachmentDTO } from '../src/models/api';
import type { Palette } from '../src/shared/theme';
import * as chatMedia from '../src/services/chatMediaLibrary';
import * as chatAttachmentApi from '../src/services/api/chatAttachmentApi';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});

const palette = {
  background: '#fff',
  surface: '#fff',
  soft: '#f4f4f4',
  border: '#ddd',
  text: '#111',
  secondaryText: '#666',
  mint: '#0a8',
  rose: '#c33',
  shadow: '#000',
} as unknown as Palette;

const image = (id: string): ChatAttachmentDTO => ({
  id,
  kind: 'image',
  filename: `${id}.jpg`,
  title: id,
  mimeType: 'image/jpeg',
  byteSize: 12,
  durationMs: null,
  downloadPath: `/api/chat-attachments/${id}/content`,
  data: {},
});

const file: ChatAttachmentDTO = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  kind: 'file',
  filename: 'notes.txt',
  title: 'notes.txt',
  mimeType: 'text/plain',
  byteSize: 42,
  durationMs: null,
  downloadPath:
    '/api/chat-attachments/123e4567-e89b-12d3-a456-426614174000/content',
  data: {},
};

const FileTestStack = createNativeStackNavigator<{
  Source: undefined;
  ChatFilePreview: undefined;
}>();

function FilePreviewHarness({ children }: React.PropsWithChildren) {
  const [navigation] = React.useState(() =>
    createNavigationContainerRef<{
      Source: undefined;
      ChatFilePreview: undefined;
    }>(),
  );
  const [preview, setPreview] =
    React.useState<
      Parameters<
        NonNullable<React.ContextType<typeof ChatAttachmentPreviewContext>>
      >[0]
    >();
  const currentPreview = React.useRef<typeof preview>(undefined);
  const openPreview = React.useCallback(
    (request: NonNullable<typeof preview>) => {
      currentPreview.current = request;
      setPreview(request);
      navigation.navigate('ChatFilePreview');
      return () => {
        if (currentPreview.current !== request) return;
        currentPreview.current = undefined;
        setPreview(undefined);
        if (
          navigation.isReady() &&
          navigation.getCurrentRoute()?.name === 'ChatFilePreview'
        )
          navigation.goBack();
      };
    },
    [navigation],
  );
  return (
    <NavigationContainer ref={navigation}>
      <ChatAttachmentPreviewContext.Provider value={openPreview}>
        <FileTestStack.Navigator>
          <FileTestStack.Screen name="Source">
            {() => children}
          </FileTestStack.Screen>
          <FileTestStack.Screen
            name="ChatFilePreview"
            options={{
              presentation: 'fullScreenModal',
              animation: preview?.reduceMotion ? 'none' : 'fade',
            }}
          >
            {() =>
              preview ? (
                <ChatFilePreviewScreen
                  {...preview}
                  callOwnsBack={false}
                  allowRemoval={() => currentPreview.current !== preview}
                />
              ) : null
            }
          </FileTestStack.Screen>
        </FileTestStack.Navigator>
      </ChatAttachmentPreviewContext.Provider>
    </NavigationContainer>
  );
}

const photoTouch = (dx = 0, dy = 0, id = 1): TouchData => ({
  id,
  x: 100 + dx,
  y: 200 + dy,
  absoluteX: 140 + dx,
  absoluteY: 240 + dy,
});

function photoDrag() {
  const gesture = getByGestureTestId(
    'chat-attachment-viewer-gesture',
  ) as PanGesture;
  const { jsEventHandler } = gesture.detectorCallbacks;
  if (!jsEventHandler)
    throw new Error('Attachment viewer gesture is unavailable');
  const controller = createGestureController(gesture);
  const position = (points: TouchData[], velocityY = 0) => ({
    ...points[0],
    numberOfPointers: points.length,
    velocityY,
  });
  let active = false;
  let failed = false;
  let current = position([photoTouch()]);
  const activation = jest
    .spyOn(GestureStateManager, 'activate')
    .mockClear()
    .mockImplementation(() => {
      active = true;
      controller.activate(current);
    });
  const failure = jest
    .spyOn(GestureStateManager, 'fail')
    .mockClear()
    .mockImplementation(() => {
      failed = true;
      controller.fail(current);
    });
  const touch = (
    eventType: GestureTouchEvent['eventType'],
    points: TouchData[],
  ) => {
    jsEventHandler({
      handlerTag: gesture.handlerTag,
      numberOfTouches: points.length,
      state: active ? State.ACTIVE : State.BEGAN,
      eventType,
      pointerType: PointerType.TOUCH,
      allTouches: points,
      changedTouches: points,
    });
  };
  return {
    activation,
    failure,
    begin(points = [photoTouch()]) {
      current = position(points);
      controller.begin(current);
      touch(1, points);
    },
    move(points: TouchData[], velocityY?: number) {
      if (failed) return;
      current = position(points, velocityY);
      touch(2, points);
      if (active && !failed) controller.update(current);
    },
    release(releasePoint?: TouchData) {
      if (!failed)
        controller.end(releasePoint ? position([releasePoint]) : current);
    },
    cancel() {
      if (!failed) controller.cancel(current);
    },
  };
}

async function openReadyViewer(
  reduceMotion = false,
  attachments = [
    image('123e4567-e89b-12d3-a456-426614174001'),
    image('123e4567-e89b-12d3-a456-426614174002'),
  ],
) {
  const ref = React.createRef<ChatMessageAttachmentsHandle>();
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(
      <ChatMessageAttachments
        ref={ref}
        attachments={attachments}
        token="token"
        palette={palette}
        language="en"
        reduceMotion={reduceMotion}
        onActionMessage={jest.fn()}
      />,
    );
  });
  await act(async () => ref.current?.openImageViewer());
  act(() =>
    tree.root
      .findByProps({ testID: 'chat-attachment-viewer-image' })
      .props.onLoad({
        nativeEvent: { source: { width: 1200, height: 900 } },
      }),
  );
  return tree;
}

const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;
const photoTransform = (tree: TestRenderer.ReactTestRenderer, testID: string) =>
  readAnimatedStyle(
    tree.root
      .findAllByProps({ testID })
      .find(node => node.props.jestAnimatedStyle)!,
  ).transform;

const finishFrame = (ms = 17) => act(async () => jest.advanceTimersByTime(ms));

describe('chat message attachments', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest
      .spyOn(require('react-native'), 'useWindowDimensions')
      .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
    jest
      .spyOn(chatAttachmentApi, 'readChatAttachmentText')
      .mockResolvedValue('hello attachment');
  });

  it.each([
    ['位置', undefined, 'Location'],
    ['示例地点', '示例城市示例路 100 号', '示例地点，示例城市示例路 100 号'],
  ])(
    'renders location %s without a binary URL and opens Maps only on tap',
    async (label, address, accessibilityLabel) => {
      const openURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined)
        .mockClear();
      const onOpenMessageActions = jest.fn();
      const location: ChatAttachmentDTO = {
        id: '80d29a76-c57b-4026-ba3c-3d43cb28b39b',
        kind: 'location',
        title: '位置',
        filename: '位置',
        mimeType: null,
        byteSize: 0,
        durationMs: null,
        downloadPath: null,
        data: { latitude: 31.2304, longitude: 121.4737, label, address },
      };
      let tree!: TestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = TestRenderer.create(
          <ChatMessageAttachments
            attachments={[location]}
            token="token"
            palette={palette}
            language="en"
            standalone
            onActionMessage={jest.fn()}
            onOpenMessageActions={onOpenMessageActions}
          />,
        );
      });
      const button = tree.root
        .findAllByProps({ testID: 'chat-attachment-location' })
        .find(node => typeof node.props.onPress === 'function')!;
      expect(button.props.accessibilityLabel).toBe(accessibilityLabel);
      expect(button.props.accessibilityHint).toBe('Open location in Maps');
      expect(openURL).not.toHaveBeenCalled();
      await act(async () =>
        button.props.onAccessibilityAction({
          nativeEvent: {
            actionName: button.props.accessibilityActions[0].name,
          },
        }),
      );
      expect(onOpenMessageActions).toHaveBeenCalledWith(undefined, location.id);
      await act(async () => button.props.onPress());
      expect(openURL).toHaveBeenCalledWith(
        Platform.OS === 'ios'
          ? 'maps://?ll=31.2304%2C121.4737&q=31.2304%2C121.4737'
          : 'geo:31.2304,121.4737?q=31.2304%2C121.4737',
      );
      await act(async () => tree.unmount());
    },
  );

  it.each([
    [1, 1, 1],
    [2, 2, 1],
    [3, 3, 1],
    [4, 2, 2],
    [5, 3, 2],
    [6, 3, 2],
  ])(
    'lays out %i photos with %i columns and %i rows',
    (count, columns, rows) => {
      let tree!: TestRenderer.ReactTestRenderer;
      act(() => {
        tree = TestRenderer.create(
          <ChatMessageAttachments
            attachments={Array.from({ length: count }, (_, index) =>
              image(`123e4567-e89b-12d3-a456-42661417400${index}`),
            )}
            token="token"
            palette={palette}
            language="en"
            onActionMessage={jest.fn()}
          />,
        );
      });

      expect(
        tree.root.findAllByProps({ accessibilityRole: 'button' }).length,
      ).toBeGreaterThanOrEqual(count);
      const photos = tree.root.findAll(
        node =>
          node.props.testID === 'chat-attachment-image' &&
          typeof node.props.onPress === 'function' &&
          typeof node.type !== 'string',
      );
      expect(photos).toHaveLength(count);
      const tile = StyleSheet.flatten(photos[0].props.style);
      const firstRow = photos[0].parent!;
      const grid = firstRow.parent!.parent!;
      expect(tile).toMatchObject({ flex: 1, minWidth: 0, aspectRatio: 1 });
      expect(tile.width).toBeUndefined();
      expect(StyleSheet.flatten(firstRow.props.style)).toMatchObject({
        flexDirection: 'row',
        gap: 4,
      });
      expect(grid.children).toHaveLength(rows);
      expect(StyleSheet.flatten(grid.props.style).maxWidth).toBe('100%');
      expect(firstRow.children).toHaveLength(columns);
      expect(photos.at(-1)!.parent!.children).toHaveLength(columns);
      act(() => tree.unmount());
    },
  );

  it('fits the loaded single image rather than cropping it to a landscape panel', () => {
    const portrait = image('123e4567-e89b-12d3-a456-426614174001');
    const landscape = image('123e4567-e89b-12d3-a456-426614174002');
    const actionMessage = jest.fn();
    const render = (attachment: ChatAttachmentDTO) => (
      <ChatMessageAttachments
        attachments={[attachment]}
        token="token"
        palette={palette}
        language="en"
        standalone
        onActionMessage={actionMessage}
      />
    );
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(render(portrait));
    });
    const imageNode = () =>
      tree.root.findByProps({ testID: 'chat-attachment-image-content' });
    const tile = () =>
      StyleSheet.flatten(
        tree.root.findByProps({ testID: 'chat-attachment-image' }).props.style,
      );
    expect(tile().aspectRatio).toBe(1);
    expect(imageNode().props.resizeMode).toBe('contain');
    const previousImageLoad = imageNode().props.onLoad;
    act(() =>
      previousImageLoad({
        nativeEvent: { source: { width: 900, height: 1600 } },
      }),
    );
    expect(tile().aspectRatio).toBeCloseTo(128 / 228);

    act(() => tree.update(render(landscape)));
    act(() =>
      previousImageLoad({
        nativeEvent: { source: { width: 900, height: 1600 } },
      }),
    );
    expect(tile().aspectRatio).toBe(1);
    act(() =>
      imageNode().props.onLoad({
        nativeEvent: { source: { width: 1600, height: 900 } },
      }),
    );
    expect(tile().aspectRatio).toBeCloseTo(192 / 108);
  });

  it('opens a paged fullscreen viewer and reports image loading failures', async () => {
    const onActionMessage = jest.fn();
    const ref = React.createRef<ChatMessageAttachmentsHandle>();
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <ChatMessageAttachments
          ref={ref}
          attachments={[
            image('123e4567-e89b-12d3-a456-426614174001'),
            image('123e4567-e89b-12d3-a456-426614174002'),
          ]}
          token="token"
          palette={palette}
          language="en"
          onActionMessage={onActionMessage}
        />,
      );
    });
    await act(async () => {
      ref.current?.openImageViewer(1);
    });
    expect(
      tree.root.findByProps({ testID: 'chat-attachment-viewer' }),
    ).toBeTruthy();
    expect(
      tree.root.findByProps({ testID: 'chat-attachment-viewer-page' }).props
        .accessibilityLabel,
    ).toBe('2/2');
    const viewerImage = () =>
      tree.root
        .findAllByType(Image)
        .find(node => node.props.testID === 'chat-attachment-viewer-image');
    expect(viewerImage()?.props.source).toEqual({
      uri: 'http://127.0.0.1:4390/api/chat-attachments/123e4567-e89b-12d3-a456-426614174002/content',
      headers: { Authorization: 'Bearer token' },
      cache: 'reload',
    });

    const staleFailure = viewerImage()?.props.onError;
    act(() => staleFailure());
    expect(viewerImage()).toBeUndefined();
    const retry = tree.root.findByProps({
      testID: 'chat-attachment-viewer-retry',
    });
    expect(retry.props.accessibilityLabel).toBe(
      'Image unavailable. Try again.',
    );
    act(() => retry.props.onPress());
    expect(viewerImage()?.props.source.uri).toContain('426614174002');
    act(() => staleFailure());
    expect(viewerImage()?.props.source.uri).toContain('426614174002');
    expect(onActionMessage).not.toHaveBeenCalled();

    const pager = tree.root.findByProps({
      testID: 'chat-attachment-viewer-pager',
    });
    expect(pager.props).toMatchObject({
      horizontal: true,
      pagingEnabled: true,
    });
    act(() =>
      pager.props.onMomentumScrollEnd({
        nativeEvent: { contentOffset: { x: 0, y: 0 } },
      }),
    );
    expect(viewerImage()?.props.source.uri).toContain('426614174001');
    expect(
      tree.root.findByProps({ testID: 'chat-attachment-viewer-page' }).props
        .accessibilityLabel,
    ).toBe('1/2');
    act(() => tree.unmount());
  });

  it('keeps a pinched photo open, reserves drag for zoom, and closes on a deliberate down swipe', async () => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    let tree: TestRenderer.ReactTestRenderer | undefined;
    try {
      tree = await openReadyViewer();
      const photo = () =>
        tree!.root.findByProps({ testID: 'chat-attachment-viewer-photo' });
      const scrollEnabled = () =>
        tree!.root.findByProps({ testID: 'chat-attachment-viewer-pager' }).props
          .scrollEnabled;
      const imageTransform = () =>
        photoTransform(tree!, 'chat-attachment-viewer-transform');

      expect(scrollEnabled()).toBe(true);
      const pinch = photoDrag();
      await act(async () => {
        pinch.begin([photoTouch(), photoTouch(80, 0, 2)]);
        pinch.move([photoTouch(-60), photoTouch(140, 0, 2)]);
        pinch.release(photoTouch(0, 130));
      });
      await finishFrame();
      expect(pinch.activation).toHaveBeenCalledTimes(1);
      expect(imageTransform()).toEqual([
        { translateX: 0 },
        { translateY: 0 },
        { scale: 2.5 },
      ]);
      expect(scrollEnabled()).toBe(false);
      expect(photo()).toBeTruthy();

      const pan = photoDrag();
      await act(async () => {
        pan.begin();
        pan.move([photoTouch(8, 0)]);
      });
      expect(pan.activation).not.toHaveBeenCalled();
      await act(async () => {
        pan.move([photoTouch(9, 0)]);
        pan.move([photoTouch(59, 150)]);
        pan.release();
      });
      await finishFrame();
      expect(pan.activation).toHaveBeenCalledTimes(1);
      expect(imageTransform()).toEqual([
        { translateX: 50 },
        { translateY: 0 },
        { scale: 2.5 },
      ]);
      expect(scrollEnabled()).toBe(false);
      expect(photo()).toBeTruthy();

      await act(async () =>
        photo().props.onAccessibilityAction({
          nativeEvent: { actionName: 'zoom' },
        }),
      );
      await finishFrame();
      expect(scrollEnabled()).toBe(true);
      expect(imageTransform()).toEqual([
        { translateX: 0 },
        { translateY: 0 },
        { scale: 1 },
      ]);

      const horizontal = photoDrag();
      await act(async () => {
        horizontal.begin();
        horizontal.move([photoTouch(10, 0)]);
      });
      expect(horizontal.activation).not.toHaveBeenCalled();
      expect(horizontal.failure).not.toHaveBeenCalled();
      await act(async () => {
        horizontal.move([photoTouch(25, 8)]);
        horizontal.release();
      });
      expect(horizontal.activation).not.toHaveBeenCalled();
      expect(horizontal.failure).toHaveBeenCalledTimes(1);
      expect(scrollEnabled()).toBe(true);

      const short = photoDrag();
      await act(async () => {
        short.begin();
        short.move([photoTouch(3, 10)]);
      });
      expect(short.activation).not.toHaveBeenCalled();
      await act(async () => {
        short.move([photoTouch(3, 11)]);
        short.move([photoTouch(3, 39)]);
        short.release(photoTouch(3, 200));
      });
      await finishFrame();
      expect(short.activation).toHaveBeenCalledTimes(1);
      expect(photo()).toBeTruthy();
      expect(scrollEnabled()).toBe(true);

      const deliberate = photoDrag();
      await act(async () => {
        deliberate.begin();
        deliberate.move([photoTouch(0, 11)]);
        deliberate.move([photoTouch(3, 136)]);
        deliberate.release(photoTouch(0, 11));
      });
      await finishFrame();
      expect(
        tree.root.findAllByProps({ testID: 'chat-attachment-viewer' }),
      ).toHaveLength(0);
    } finally {
      await act(async () => tree?.unmount());
      jest.useRealTimers();
    }
  });

  it('allows a single photo to close when a horizontal start turns into a downward drag', async () => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    let tree: TestRenderer.ReactTestRenderer | undefined;
    try {
      tree = await openReadyViewer(true, [
        image('123e4567-e89b-12d3-a456-426614174001'),
      ]);
      const pager = tree.root.findByProps({
        testID: 'chat-attachment-viewer-pager',
      });
      expect(pager.props.scrollEnabled).toBe(false);

      const drag = photoDrag();
      await act(async () => {
        drag.begin();
        drag.move([photoTouch(12, 0)]);
      });
      expect(drag.activation).not.toHaveBeenCalled();
      await act(async () => {
        drag.move([photoTouch(12, 22)]);
        drag.move([photoTouch(12, 132)]);
        drag.release();
      });
      await finishFrame();
      expect(drag.failure).not.toHaveBeenCalled();
      expect(drag.activation).toHaveBeenCalledTimes(1);
      expect(
        tree.root.findAllByProps({ testID: 'chat-attachment-viewer' }),
      ).toHaveLength(0);
    } finally {
      await act(async () => tree?.unmount());
      jest.useRealTimers();
    }
  });

  it('returns a cancelled downward drag to the current photo without paging or closing it', async () => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    let tree: TestRenderer.ReactTestRenderer | undefined;
    try {
      tree = await openReadyViewer();
      const drag = photoDrag();
      await act(async () => {
        drag.begin();
        drag.move([photoTouch(0, 11)]);
        drag.move([photoTouch(0, 131)], 850);
      });
      await finishFrame();
      const dismissTransform = () =>
        photoTransform(tree!, 'chat-attachment-viewer-dismiss-transform');
      expect(dismissTransform()).toEqual([{ translateY: 120 }]);

      await act(async () => drag.cancel());
      await finishFrame(65);
      const transform = dismissTransform();
      const offset = (transform?.[0] as { translateY: number }).translateY;
      expect(offset).toBeGreaterThan(0);
      expect(offset).toBeLessThan(120);
      await finishFrame(150);
      expect(dismissTransform()).toEqual([{ translateY: 0 }]);
      expect(
        tree.root.findByProps({ testID: 'chat-attachment-viewer-pager' }).props
          .scrollEnabled,
      ).toBe(true);
      expect(
        tree.root.findByProps({ testID: 'chat-attachment-viewer-page' }).props
          .accessibilityLabel,
      ).toBe('1/2');
    } finally {
      await act(async () => tree?.unmount());
      jest.useRealTimers();
    }
  });

  it('honors reduced motion while using the original distance and velocity to close', async () => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    let tree: TestRenderer.ReactTestRenderer | undefined;
    try {
      tree = await openReadyViewer(true);
      for (const [distance, velocity] of [
        [96, 0],
        [44, 651],
        [45, 650],
      ]) {
        const drag = photoDrag();
        await act(async () => {
          drag.begin();
          drag.move([photoTouch(0, 11)]);
          drag.move([photoTouch(0, 11 + distance)], velocity);
        });
        await finishFrame();
        expect(
          photoTransform(tree, 'chat-attachment-viewer-dismiss-transform'),
        ).toEqual([{ translateY: 0 }]);
        await act(async () => drag.release());
        await finishFrame();
        expect(
          tree.root.findByProps({ testID: 'chat-attachment-viewer-photo' }),
        ).toBeTruthy();
      }
      const fling = photoDrag();
      await act(async () => {
        fling.begin();
        fling.move([photoTouch(0, 11)]);
        fling.move([photoTouch(0, 56)], 651);
        fling.release();
      });
      await finishFrame();
      expect(
        tree.root.findAllByProps({ testID: 'chat-attachment-viewer' }),
      ).toHaveLength(0);
    } finally {
      await act(async () => tree?.unmount());
      jest.useRealTimers();
    }
  });

  it('distinguishes a double tap to zoom from a single tap to close', async () => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    let tree: TestRenderer.ReactTestRenderer | undefined;
    try {
      tree = await openReadyViewer();
      const tap = () =>
        tree!.root
          .findByProps({ testID: 'chat-attachment-viewer-photo' })
          .props.onPress();
      await act(async () => tap());
      await finishFrame(140);
      await act(async () => tap());
      await finishFrame(240);
      expect(photoTransform(tree, 'chat-attachment-viewer-transform')).toEqual([
        { translateX: 0 },
        { translateY: 0 },
        { scale: 2.5 },
      ]);
      expect(
        tree.root.findByProps({ testID: 'chat-attachment-viewer-pager' }).props
          .scrollEnabled,
      ).toBe(false);
      await act(async () => tap());
      await finishFrame(219);
      expect(
        tree.root.findByProps({ testID: 'chat-attachment-viewer-photo' }),
      ).toBeTruthy();
      await finishFrame(1);
      expect(
        tree.root.findAllByProps({ testID: 'chat-attachment-viewer' }),
      ).toHaveLength(0);
    } finally {
      await act(async () => tree?.unmount());
      jest.useRealTimers();
    }
  });

  it('shows the photo library result inside the open viewer', async () => {
    const attachment = image('123e4567-e89b-12d3-a456-426614174001');
    const saveImage = jest
      .spyOn(chatMedia, 'saveChatImageToLibrary')
      .mockResolvedValue({ status: 'saved', attachmentId: attachment.id });
    const onActionMessage = jest.fn();
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <ChatMessageAttachments
          attachments={[attachment]}
          token="token"
          palette={palette}
          language="en"
          onActionMessage={onActionMessage}
        />,
      );
    });
    act(() => {
      tree.root
        .findByProps({ testID: 'chat-attachment-image' })
        .props.onPress();
    });
    const actions = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    act(() => {
      tree.root
        .findByProps({ testID: 'chat-attachment-viewer-actions' })
        .props.onPress();
    });
    const saveAction = actions.mock.lastCall?.[2]?.find(
      button => button.text === 'Save to Photos',
    );
    expect(saveAction).toBeDefined();
    expect(saveImage).not.toHaveBeenCalled();
    await act(async () => saveAction?.onPress?.());
    expect(saveImage).toHaveBeenCalledWith({
      attachmentId: attachment.id,
      token: 'token',
    });
    expect(
      tree.root
        .findByProps({ testID: 'chat-attachment-viewer' })
        .findByProps({ accessibilityLiveRegion: 'polite' }).props.children,
    ).toBe('Image saved to your photo library.');
    expect(onActionMessage).not.toHaveBeenCalled();
  });

  it.each(['saved', 'failed'] as const)(
    'keeps the %s receipt and announcement for the previous image out of the current viewer',
    async outcome => {
      const first = image('123e4567-e89b-12d3-a456-426614174001');
      const second = image('123e4567-e89b-12d3-a456-426614174002');
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      announce.mockClear();
      const actionMessage = jest.fn();
      let finishFirst!: () => void;
      let finishSecond!: () => void;
      const save = jest
        .spyOn(chatMedia, 'saveChatImageToLibrary')
        .mockImplementationOnce(
          () =>
            new Promise((resolve, reject) => {
              finishFirst = () => {
                if (outcome === 'saved') {
                  resolve({ status: 'saved', attachmentId: first.id });
                } else {
                  reject(new Error('Could not save the first image.'));
                }
              };
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise(resolve => {
              finishSecond = () =>
                resolve({ status: 'saved', attachmentId: second.id });
            }),
        );
      const ref = React.createRef<ChatMessageAttachmentsHandle>();
      let tree!: TestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = TestRenderer.create(
          <ChatMessageAttachments
            ref={ref}
            attachments={[first, second]}
            token="token"
            palette={palette}
            language="en"
            onActionMessage={actionMessage}
          />,
        );
      });
      const actions = () =>
        tree.root.findByProps({ testID: 'chat-attachment-viewer-actions' });
      const notice = () =>
        tree.root.findAllByProps({ accessibilityLiveRegion: 'polite' });
      const requestSave = (id: string) =>
        ref.current?.saveImage(id).catch(() => undefined);
      act(() => {
        ref.current?.openImageViewer();
        requestSave(first.id);
        requestSave(first.id);
      });
      expect(actions().props.disabled).toBe(true);
      expect(save).toHaveBeenCalledTimes(1);
      const viewerPhoto = () =>
        tree.root.findByProps({ testID: 'chat-attachment-viewer-photo' });
      expect(viewerPhoto().props.accessibilityActions).toContainEqual({
        name: 'next',
        label: 'Next image',
      });
      act(() =>
        viewerPhoto().props.onAccessibilityAction({
          nativeEvent: { actionName: 'next' },
        }),
      );
      expect(actions().props.disabled).toBe(false);
      act(() => {
        requestSave(second.id);
      });
      expect(actions().props.disabled).toBe(true);
      await act(async () => finishFirst());
      expect(actions().props.disabled).toBe(true);
      expect(notice()).toHaveLength(0);
      expect(announce).not.toHaveBeenCalled();
      expect(actionMessage).not.toHaveBeenCalled();

      await act(async () => finishSecond());
      expect(actions().props.disabled).toBe(false);
      expect(notice()[0].props.children).toBe(
        'Image saved to your photo library.',
      );
      expect(viewerPhoto().props.accessibilityActions).toContainEqual({
        name: 'previous',
        label: 'Previous image',
      });
      act(() =>
        viewerPhoto().props.onAccessibilityAction({
          nativeEvent: { actionName: 'previous' },
        }),
      );
      expect(notice()).toHaveLength(0);
      act(() => tree.unmount());
    },
  );

  it.each([true, false])(
    'uses the shared reduction setting for image and file viewer animations (%s)',
    async reduceMotion => {
      let tree!: TestRenderer.ReactTestRenderer;
      const ref = React.createRef<ChatMessageAttachmentsHandle>();
      await act(async () => {
        tree = TestRenderer.create(
          <FilePreviewHarness>
            <ChatMessageAttachments
              ref={ref}
              attachments={[
                image('123e4567-e89b-12d3-a456-426614174001'),
                file,
              ]}
              token="token"
              palette={palette}
              language="en"
              reduceMotion={reduceMotion}
              onActionMessage={jest.fn()}
            />
          </FilePreviewHarness>,
        );
      });
      const expectVisiblePage = () => {
        const page = tree.root.findByType(Modal);
        expect(page.props.presentationStyle).toBe('fullScreen');
        expect(page.props.animationType).toBe(reduceMotion ? 'none' : 'fade');
        act(() => page.props.onRequestClose());
      };
      act(() => ref.current?.openImageViewer());
      expectVisiblePage();
      await act(async () => ref.current?.openFilePreview(file.id));
      const screen = tree.root.findByProps({
        testID: 'stack-screen-ChatFilePreview',
      });
      expect(screen.props.screenOptions.animation).toBe(
        reduceMotion ? 'none' : 'fade',
      );
      expect(screen.findAllByType(Modal)).toHaveLength(0);
      await act(async () =>
        screen
          .findByProps({ testID: 'chat-attachment-file-back' })
          .props.onPress(),
      );
      expect(
        tree.root.findAllByProps({ testID: 'stack-screen-ChatFilePreview' }),
      ).toHaveLength(0);
      act(() => tree.unmount());
    },
  );

  it('opens the photo actions on long press and keeps cancel free of side effects', () => {
    const actions = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const save = jest.spyOn(chatMedia, 'saveChatImageToLibrary');
    const first = image('123e4567-e89b-12d3-a456-426614174001');
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <ChatMessageAttachments
          attachments={[first]}
          token="token"
          palette={palette}
          language="en"
          onActionMessage={jest.fn()}
        />,
      );
    });
    act(() =>
      tree.root
        .findByProps({ testID: 'chat-attachment-image' })
        .props.onLongPress(),
    );
    const buttons = actions.mock.lastCall?.[2];
    expect(buttons?.map(button => button.text)).toEqual([
      'View full image',
      'Save to Photos',
      'Cancel',
    ]);
    expect(save).not.toHaveBeenCalled();
    act(() => buttons?.[0].onPress?.());
    expect(
      tree.root.findByProps({ testID: 'chat-attachment-viewer-page' }).props
        .accessibilityLabel,
    ).toBe('1/1');
  });

  it('loads file text only when opened and exposes explicit error state', async () => {
    const read = jest
      .mocked(chatAttachmentApi.readChatAttachmentText)
      .mockRejectedValueOnce(new Error('Temporary file error'))
      .mockResolvedValueOnce('hello attachment');
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <FilePreviewHarness>
          <ChatMessageAttachments
            attachments={[file]}
            token="token"
            palette={palette}
            language="en"
            onActionMessage={jest.fn()}
          />
        </FilePreviewHarness>,
      );
    });
    const open = tree.root.findByProps({ testID: 'chat-attachment-file' });
    expect(read).not.toHaveBeenCalled();
    await act(async () => open.props.onPress());
    expect(read).toHaveBeenCalledWith({
      attachment: file,
      token: 'token',
    });
    const screen = tree.root.findByProps({
      testID: 'stack-screen-ChatFilePreview',
    });
    expect(
      screen.findByProps({ accessibilityRole: 'alert' }).props.children,
    ).toBe('Temporary file error');
    const retry = screen
      .findAllByProps({ accessibilityRole: 'button' })
      .find(
        node =>
          typeof node.props.onPress === 'function' &&
          node.findAllByProps({ children: 'Retry' }).length > 0,
      );
    expect(retry).toBeDefined();
    await act(async () => retry?.props.onPress());
    expect(read).toHaveBeenCalledTimes(2);
    expect(
      tree.root.findByProps({ testID: 'chat-attachment-file-body' }).props
        .children,
    ).toBe('hello attachment');
  });

  it('does not expose attachment actions for recalled or deleted messages', () => {
    const onView = jest.fn();
    const base = {
      id: 'message-1',
      threadId: 'thread-1',
      senderType: 'user',
      senderName: 'Me',
      content: '',
      metadata: { attachments: [file] },
    } as any;
    for (const state of [{ recalledAt: 'now' }, { deletedAt: 'now' }]) {
      let tree!: TestRenderer.ReactTestRenderer;
      act(() => {
        tree = TestRenderer.create(
          <ChatMessageMenu
            palette={palette}
            language="en"
            selectedMessage={{ ...base, ...state }}
            position={{ x: 0, y: 0, isMine: true, arrowPlacement: 'top' }}
            arrowLeft={0}
            canRecall={false}
            onClose={jest.fn()}
            onReply={jest.fn()}
            onDeleteMessage={jest.fn()}
            onRecallMessage={jest.fn()}
            onActionMessage={jest.fn()}
            onViewAttachments={onView}
            onPreviewAttachment={jest.fn()}
            onSaveAttachment={jest.fn()}
          />,
        );
      });
      expect(
        tree.root.findAllByProps({ accessibilityLabel: 'View images' }),
      ).toHaveLength(0);
      expect(
        tree.root.findAllByProps({ accessibilityLabel: 'Preview file' }),
      ).toHaveLength(0);
      expect(
        tree.root.findAllByProps({ accessibilityLabel: 'Save image' }),
      ).toHaveLength(0);
    }
    expect(onView).not.toHaveBeenCalled();
  });

  it.each(['success', 'failure'] as const)(
    'keeps the current file preview when a closed file finishes with %s',
    async outcome => {
      let resolveFirst!: (value: string) => void;
      let rejectFirst!: (error: Error) => void;
      const firstRead = new Promise<string>((resolve, reject) => {
        resolveFirst = resolve;
        rejectFirst = reject;
      });
      jest
        .mocked(chatAttachmentApi.readChatAttachmentText)
        .mockReset()
        .mockReturnValueOnce(firstRead)
        .mockResolvedValueOnce('second file');
      const secondFile = {
        ...file,
        id: '123e4567-e89b-12d3-a456-426614174001',
        filename: 'second.txt',
        downloadPath:
          '/api/chat-attachments/123e4567-e89b-12d3-a456-426614174001/content',
      };
      let tree!: TestRenderer.ReactTestRenderer;
      act(() => {
        tree = TestRenderer.create(
          <FilePreviewHarness>
            <ChatMessageAttachments
              attachments={[file, secondFile]}
              token="token"
              palette={palette}
              language="en"
              onActionMessage={jest.fn()}
            />
          </FilePreviewHarness>,
        );
      });
      await act(async () =>
        tree.root
          .findAllByProps({ testID: 'chat-attachment-file' })[0]
          .props.onPress(),
      );
      act(() =>
        tree.root
          .findByProps({ testID: 'chat-attachment-file-back' })
          .props.onPress(),
      );
      await act(async () =>
        tree.root
          .findAllByProps({ testID: 'chat-attachment-file' })
          .filter(node => typeof node.props.onPress === 'function')[1]
          .props.onPress(),
      );
      expect(
        tree.root.findByProps({ testID: 'chat-attachment-file-body' }).props
          .children,
      ).toBe('second file');
      await act(async () => {
        if (outcome === 'success') resolveFirst('first file');
        else rejectFirst(new Error('first file failed'));
      });
      expect(
        tree.root.findByProps({ testID: 'chat-attachment-file-body' }).props
          .children,
      ).toBe('second file');
      act(() => tree.unmount());
    },
  );

  it('discards an old account file read and clears its visible preview on account change', async () => {
    let resolveRead!: (value: string) => void;
    jest
      .mocked(chatAttachmentApi.readChatAttachmentText)
      .mockReset()
      .mockImplementation(
        () =>
          new Promise<string>(resolve => {
            resolveRead = resolve;
          }),
      );
    let tree!: TestRenderer.ReactTestRenderer;
    const render = (token: string) => (
      <FilePreviewHarness>
        <ChatMessageAttachments
          attachments={[file]}
          token={token}
          palette={palette}
          language="en"
          onActionMessage={jest.fn()}
        />
      </FilePreviewHarness>
    );
    act(() => {
      tree = TestRenderer.create(render('account-a'));
    });
    await act(async () =>
      tree.root.findByProps({ testID: 'chat-attachment-file' }).props.onPress(),
    );
    act(() => tree.update(render('account-b')));
    await act(async () => resolveRead('account-a private text'));
    expect(
      tree.root.findAllByProps({ testID: 'chat-attachment-file-body' }),
    ).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('saves the selected image from the message menu once while staying in chat', async () => {
    const id = '123e4567-e89b-12d3-a456-426614174001';
    const save = jest
      .spyOn(chatMedia, 'saveChatImageToLibrary')
      .mockResolvedValue({ status: 'saved', attachmentId: id });
    const attachments = [
      image('123e4567-e89b-12d3-a456-426614174002'),
      image(id),
    ];
    const action = { type: 'image' as const, save: true, attachmentId: id };
    const onActionMessage = jest.fn();
    const render = () => (
      <ChatMessageAttachments
        attachments={attachments}
        action={action}
        token="token"
        palette={palette}
        language="en"
        onActionMessage={onActionMessage}
      />
    );
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(render());
    });
    expect(
      tree.root.findAllByProps({ testID: 'chat-attachment-viewer' }),
    ).toHaveLength(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ attachmentId: id, token: 'token' });
    expect(onActionMessage).toHaveBeenCalledWith(
      'Image saved to your photo library.',
    );
    await act(async () => tree.update(render()));
    expect(save).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});
