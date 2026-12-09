import React from 'react';
import { Image, Modal, StyleSheet } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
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
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ChatPhotoAlbumScreen } from '../src/features/messages/ChatPhotoAlbum';
import { ChatPhotoEditor } from '../src/features/messages/ChatPhotoEditor';
import { palettes } from '../src/shared/theme';
import {
  chatPhotoAccess,
  exportChatPhoto,
  exportEditedChatPhoto,
  listChatPhotoAlbums,
  listChatPhotos,
  manageChatPhotoAccess,
  readChatPhoto,
  releaseChatAlbumPhoto,
  requestChatPhotoOriginalAccess,
  supportsChatPhotoEditing,
  supportsChatPhotoOriginals,
  type ChatPhotoExport,
} from '../src/services/chatPhotoLibrary';

jest.mock('../src/services/chatPhotoLibrary', () => ({
  chatPhotoAccess: jest.fn(),
  exportChatPhoto: jest.fn(),
  exportEditedChatPhoto: jest.fn(),
  listChatPhotoAlbums: jest.fn(),
  listChatPhotos: jest.fn(),
  manageChatPhotoAccess: jest.fn(),
  readChatPhoto: jest.fn(async () => 'data:image/jpeg;base64,AAA'),
  releaseChatAlbumPhoto: jest.fn(async () => undefined),
  requestChatPhotoOriginalAccess: jest.fn(),
  supportsChatPhotoEditing: jest.fn(),
  supportsChatPhotoOriginals: jest.fn(),
}));

jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return { SafeAreaProvider: NativeView, SafeAreaView: NativeView };
});

const previewPoint = (dx: number, dy: number, id = 1): TouchData => ({
  id,
  x: 160 + dx,
  y: 100 + dy,
  absoluteX: 200 + dx,
  absoluteY: 240 + dy,
});

const readPreviewIds = () =>
  jest
    .mocked(readChatPhoto)
    .mock.calls.filter(([, preview]) => preview)
    .map(([id]) => id);

type AlbumRoutes = { Chat: undefined; ChatPhotoAlbum: undefined };
const Stack = createNativeStackNavigator<AlbumRoutes>();

function previewDrag() {
  const gesture = getByGestureTestId('chat-album-preview-swipe') as PanGesture;
  const { jsEventHandler } = gesture.detectorCallbacks;
  if (!jsEventHandler) throw new Error('Album preview gesture is unavailable');
  const controller = createGestureController(gesture);
  let active = false;
  let current = { ...previewPoint(0, 0), numberOfPointers: 1 };
  const activation = jest
    .spyOn(GestureStateManager, 'activate')
    .mockClear()
    .mockImplementation(() => {
      active = true;
      controller.activate(current);
    });
  const touch = (
    eventType: GestureTouchEvent['eventType'],
    allTouches: TouchData[],
    changedTouches: TouchData[],
  ) => {
    jsEventHandler({
      handlerTag: gesture.handlerTag,
      numberOfTouches: allTouches.length,
      state: active ? State.ACTIVE : State.BEGAN,
      eventType,
      pointerType: PointerType.TOUCH,
      allTouches,
      changedTouches,
    });
  };
  return {
    activation,
    begin() {
      const point = previewPoint(0, 0);
      controller.begin(current);
      touch(1, [point], [point]);
    },
    add(first: TouchData, second: TouchData) {
      touch(1, [first, second], [second]);
    },
    move(point: TouchData, stationary?: TouchData) {
      const allTouches = stationary ? [point, stationary] : [point];
      current = { ...point, numberOfPointers: allTouches.length };
      touch(2, allTouches, [point]);
      if (active) controller.update(current);
    },
    end: (releaseX?: number) =>
      controller.end(
        releaseX === undefined
          ? current
          : { ...previewPoint(releaseX, 0), numberOfPointers: 1 },
      ),
    cancel: () => controller.cancel(current),
  };
}

describe('chat photo album', () => {
  const access = jest.mocked(chatPhotoAccess);
  const directory = jest.mocked(listChatPhotoAlbums);
  const list = jest.mocked(listChatPhotos);
  const exported = jest.mocked(exportChatPhoto);
  const edited = jest.mocked(exportEditedChatPhoto);
  const release = jest.mocked(releaseChatAlbumPhoto);
  let tree: ReactTestRenderer | undefined;
  let navigation = createNavigationContainerRef<AlbumRoutes>();
  const props = {
    language: 'en' as const,
    palette: palettes.light,
    limit: 2,
    onClose: jest.fn(),
    onSend: jest.fn(() => true),
  };
  const photo = (id: string): ChatPhotoExport => ({
    kind: 'image',
    uri: `file:///${id}.jpg`,
    originalFilename: `${id}.jpg`,
    mimeType: 'image/jpeg',
    byteSize: 1,
    height: 200,
    width: 100,
    chatAlbumKey: id,
  });
  const mount = async (originalEnabled?: boolean) => {
    navigation = createNavigationContainerRef<AlbumRoutes>();
    await act(async () => {
      tree = create(
        <NavigationContainer
          ref={navigation}
          initialState={{
            index: 1,
            routes: [{ name: 'Chat' }, { name: 'ChatPhotoAlbum' }],
          }}
        >
          <Stack.Navigator>
            <Stack.Screen name="Chat">{() => null}</Stack.Screen>
            <Stack.Screen
              name="ChatPhotoAlbum"
              options={{
                presentation: 'fullScreenModal',
                animation: 'none',
                gestureEnabled: false,
              }}
            >
              {() => (
                <ChatPhotoAlbumScreen
                  {...props}
                  originalEnabled={originalEnabled}
                  reduceMotion
                  callOwnsBack={false}
                  allowRemoval={() => false}
                />
              )}
            </Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>,
      );
    });
  };
  const button = (propsToFind: Record<string, string>) =>
    tree!.root
      .findAllByProps(propsToFind)
      .find(node => typeof node.props.onPress === 'function')!;
  const press = (propsToFind: Record<string, string>) =>
    act(async () => button(propsToFind).props.onPress());
  const select = (index: number) =>
    press({ testID: `chat-album-select-${index}` });
  const openEditor = async (index: number) => {
    await press({ accessibilityLabel: `Preview photo ${index + 1}` });
    await press({ testID: 'chat-album-edit' });
    const editor = tree!.root.findByType(ChatPhotoEditor);
    act(() => {
      editor
        .findAll(node => typeof node.props.onLayout === 'function')
        .at(-1)!
        .props.onLayout({
          nativeEvent: { layout: { width: 300, height: 480 } },
        });
      editor.findByType(Image).props.onLoad({
        nativeEvent: { source: { width: 400, height: 300 } },
      });
    });
    return editor;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    access.mockReset().mockResolvedValue('granted');
    directory.mockReset().mockResolvedValue({ access: 'granted', albums: [] });
    list.mockReset().mockResolvedValue({
      items: ['a', 'b', 'c'].map(id => ({ id, width: 100, height: 200 })),
      hasMore: false,
    });
    exported
      .mockReset()
      .mockImplementation(async (id, imageMode) =>
        imageMode ? { ...photo(id), imageMode } : photo(id),
      );
    edited.mockReset().mockImplementation(async id => photo(`edited-${id}`));
    jest.mocked(supportsChatPhotoEditing).mockReturnValue(true);
    jest.mocked(supportsChatPhotoOriginals).mockReturnValue(true);
    jest.mocked(requestChatPhotoOriginalAccess).mockResolvedValue(true);
  });

  afterEach(() => {
    if (tree) act(() => tree?.unmount());
    tree = undefined;
  });

  it('sends the checked photos in selection order and honors the limit', async () => {
    await mount();
    expect(tree!.root.findAllByType(Modal)).toHaveLength(0);
    expect(navigation.getCurrentRoute()?.name).toBe('ChatPhotoAlbum');
    expect(button({ testID: 'chat-album-send' }).props.disabled).toBe(true);
    await select(2);
    await select(0);
    await select(1);
    expect(
      button({ testID: 'chat-album-select-1' }).props.accessibilityState
        .checked,
    ).toBe(false);
    expect(exported).not.toHaveBeenCalled();
    await press({ testID: 'chat-album-send' });
    expect(exported.mock.calls).toEqual([['c'], ['a']]);
    expect(props.onSend).toHaveBeenCalledWith([photo('c'), photo('a')]);
    expect(release).not.toHaveBeenCalled();
  });

  it('defaults to normal photos and keeps one Original selection mode across preview and grid', async () => {
    const toggle = { testID: 'chat-album-original' };
    await mount(true);
    expect(button(toggle).props.accessibilityState.checked).toBe(false);
    await select(1);
    await select(0);
    await press({ accessibilityLabel: 'Preview photo 2' });
    await press(toggle);
    expect(button(toggle).props.accessibilityState.checked).toBe(true);
    expect(
      tree!.root.findAllByProps({ testID: 'chat-album-original-disclosure' }),
    ).not.toHaveLength(0);
    await press({ testID: 'chat-photo-album-back' });
    expect(button(toggle).props.accessibilityState.checked).toBe(true);
    expect(requestChatPhotoOriginalAccess).not.toHaveBeenCalled();
    expect(exported).not.toHaveBeenCalled();
    await press({ testID: 'chat-album-send' });
    expect(requestChatPhotoOriginalAccess).toHaveBeenCalledTimes(1);
    expect(exported.mock.calls).toEqual([
      ['b', 'original'],
      ['a', 'original'],
    ]);
    expect(props.onSend).toHaveBeenCalledWith([
      { ...photo('b'), imageMode: 'original' },
      { ...photo('a'), imageMode: 'original' },
    ]);
  });

  it('keeps the normal send path when the installed native bridge has no Original support', async () => {
    jest.mocked(supportsChatPhotoOriginals).mockReturnValue(false);
    await mount(true);
    expect(
      tree!.root.findAllByProps({ testID: 'chat-album-original' }),
    ).toHaveLength(0);
    await select(0);
    await press({ testID: 'chat-album-send' });
    expect(exported.mock.calls).toEqual([['a']]);
  });

  it('stops on missing original permission or unsupported format and lets the user opt back into normal send', async () => {
    jest.mocked(requestChatPhotoOriginalAccess).mockResolvedValueOnce(false);
    exported
      .mockResolvedValueOnce({ ...photo('a'), imageMode: 'original' })
      .mockRejectedValueOnce({ code: 'chat_photo_original_unsupported' });
    await mount(true);
    await select(0);
    await select(1);
    const toggle = { testID: 'chat-album-original' };
    const send = { testID: 'chat-album-send' };
    await press(toggle);
    await press(send);
    expect(exported).not.toHaveBeenCalled();
    expect(
      tree!.root.findAllByProps({
        children:
          'Allow access to original photos in Settings, or turn off Original.',
      }),
    ).not.toHaveLength(0);
    await press(send);
    expect(
      tree!.root.findAllByProps({
        children:
          'An original is not JPEG. Choose a JPEG photo or turn off Original.',
      }),
    ).not.toHaveLength(0);
    expect(props.onSend).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith('a');
    expect(button(toggle).props.accessibilityState.checked).toBe(true);
    await press(toggle);
    await press(send);
    expect(exported.mock.calls).toEqual([
      ['a', 'original'],
      ['b', 'original'],
      ['a'],
      ['b'],
    ]);
    expect(props.onSend).toHaveBeenCalledWith([photo('a'), photo('b')]);
  });

  it('applies a cropped rotation, lets the user preview it and sends the edited file in selection order', async () => {
    const originalOption = { testID: 'chat-album-original' };
    await mount(true);
    await select(1);
    await openEditor(0);
    await press({ testID: 'chat-photo-editor-square' });
    await press({ testID: 'chat-photo-editor-rotate' });
    expect(edited).not.toHaveBeenCalled();
    await press({ testID: 'chat-photo-editor-apply' });
    expect(edited).toHaveBeenCalledWith('a', {
      turns: 1,
      x: 0,
      y: 0.125,
      width: 1,
      height: 0.75,
    });
    expect(props.onSend).not.toHaveBeenCalled();
    expect(
      tree!.root
        .findAllByType(Image)
        .filter(node => node.props.source?.uri === 'file:///edited-a.jpg'),
    ).not.toHaveLength(0);
    await press(originalOption);
    expect(button(originalOption).props.accessibilityState.checked).toBe(false);
    await press({ testID: 'chat-album-send' });
    expect(exported.mock.calls).toEqual([['b']]);
    expect(props.onSend).toHaveBeenCalledWith([photo('b'), photo('edited-a')]);
    expect(release).not.toHaveBeenCalled();
  });

  it('applies a free crop and retains the edited draft after the send fails to stage', async () => {
    await mount();
    const editor = await openEditor(0);
    const crop = editor
      .findAllByProps({ testID: 'chat-photo-editor-crop' })
      .find(node => typeof node.props.onResponderGrant === 'function')!;
    act(() => {
      const event = (locationX: number, locationY: number) => ({
        nativeEvent: {
          locationX,
          locationY,
          pageX: locationX,
          pageY: locationY,
          touches: [{}],
        },
      });
      crop.props.onResponderGrant(event(50, 30));
      crop.props.onResponderMove(event(125, 105));
    });
    act(() => {
      const event = { nativeEvent: { pageX: 200, pageY: 180, touches: [{}] } };
      crop.props.onResponderMove(event);
      crop.props.onResponderRelease(event);
    });
    await press({ testID: 'chat-photo-editor-apply' });
    const edit = edited.mock.calls[0][1];
    expect(edit.x).toBeCloseTo(1 / 6);
    expect(edit.y).toBeCloseTo(30 / 225);
    expect(edit.width).toBeCloseTo(0.5);
    expect(edit.height).toBeCloseTo(2 / 3);
    props.onSend.mockReturnValueOnce(false);
    await press({ testID: 'chat-album-send' });
    expect(release).not.toHaveBeenCalled();
    expect(props.onSend).toHaveBeenCalledWith([photo('edited-a')]);
    await press({ testID: 'chat-album-send' });
    expect(props.onSend).toHaveBeenCalledTimes(2);
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('retains an applied edit until reset and cleans up an export that finishes after cancel', async () => {
    await mount();
    await openEditor(0);
    await press({ testID: 'chat-photo-editor-rotate' });
    await press({ testID: 'chat-photo-editor-apply' });
    expect(edited).toHaveBeenCalledTimes(1);
    await press({ testID: 'chat-album-edit' });
    const editor = tree!.root.findByType(ChatPhotoEditor);
    expect(editor.props.initialEdit.turns).toBe(1);
    act(() => {
      editor
        .findAll(node => typeof node.props.onLayout === 'function')
        .at(-1)!
        .props.onLayout({
          nativeEvent: { layout: { width: 300, height: 480 } },
        });
    });
    await act(async () =>
      editor.findByType(Image).props.onLoad({
        nativeEvent: { source: { width: 400, height: 300 } },
      }),
    );
    let finish!: (value: ChatPhotoExport) => void;
    edited.mockReturnValueOnce(new Promise(resolve => (finish = resolve)));
    await press({ testID: 'chat-photo-editor-rotate' });
    act(() => {
      button({ testID: 'chat-photo-editor-apply' }).props.onPress();
    });
    await press({ testID: 'chat-photo-editor-cancel' });
    await act(async () => finish(photo('canceled-a')));
    expect(release.mock.calls).toEqual([['canceled-a']]);

    await press({ testID: 'chat-photo-album-back' });
    await openEditor(0);
    await press({ testID: 'chat-photo-editor-reset' });
    await press({ testID: 'chat-photo-editor-apply' });
    expect(release.mock.calls).toEqual([['canceled-a'], ['edited-a']]);
    await press({ testID: 'chat-album-send' });
    expect(props.onSend).toHaveBeenCalledWith([photo('a')]);
  });

  it('uses the same selection in preview and returns to the grid on Back', async () => {
    await mount();
    await select(1);
    await press({ accessibilityLabel: 'Preview photo 2' });
    await press({ testID: 'chat-album-preview-toggle' });
    expect(button({ testID: 'chat-album-send' }).props.disabled).toBe(true);
    await press({ testID: 'chat-photo-album-back' });
    expect(props.onClose).not.toHaveBeenCalled();
    expect(
      button({ testID: 'chat-album-select-1' }).props.accessibilityState
        .checked,
    ).toBe(false);
    expect(exported).not.toHaveBeenCalled();
  });

  it('turns one photo per completed horizontal swipe and retains the preview buttons', async () => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    const swipe = async (
      points: readonly (readonly [number, number])[],
      {
        cancel = false,
        releaseX,
      }: { cancel?: boolean; releaseX?: number } = {},
    ) => {
      const drag = previewDrag();
      await act(async () => {
        drag.begin();
        for (const [dx, dy] of points) drag.move(previewPoint(dx, dy));
        if (cancel) drag.cancel();
        else drag.end(releaseX);
      });
      await act(async () => jest.advanceTimersByTime(17));
      return drag.activation;
    };

    try {
      await mount();
      await press({ accessibilityLabel: 'Preview photo 2' });
      expect(readPreviewIds()).toEqual(['b']);

      expect(await swipe([[-12, 0]], { releaseX: -80 })).not.toHaveBeenCalled();
      expect(await swipe([[-28, 20]])).not.toHaveBeenCalled();
      expect(
        await swipe(
          [
            [-13, 0],
            [-55, 0],
          ],
          { releaseX: -80 },
        ),
      ).toHaveBeenCalledTimes(1);
      expect(
        await swipe(
          [
            [-13, 0],
            [-80, 0],
          ],
          { cancel: true },
        ),
      ).toHaveBeenCalledTimes(1);
      expect(readPreviewIds()).toEqual(['b']);

      await swipe(
        [
          [-13, 0],
          [-56, 0],
        ],
        { releaseX: -13 },
      );
      expect(readPreviewIds()).toEqual(['b', 'c']);
      await swipe([
        [-13, 0],
        [-80, 0],
      ]);
      expect(button({ label: 'Next' }).props.disabled).toBe(true);
      expect(readPreviewIds()).toEqual(['b', 'c']);

      await press({ label: 'Previous' });
      await swipe([
        [13, 0],
        [56, 0],
      ]);
      expect(readPreviewIds()).toEqual(['b', 'c', 'b', 'a']);
      await swipe([
        [13, 0],
        [80, 0],
      ]);
      expect(button({ label: 'Previous' }).props.disabled).toBe(true);
      expect(readPreviewIds()).toEqual(['b', 'c', 'b', 'a']);
      await press({ label: 'Next' });
      expect(readPreviewIds()).toEqual(['b', 'c', 'b', 'a', 'b']);
      expect(props.onClose).not.toHaveBeenCalled();
    } finally {
      jest.restoreAllMocks();
      jest.useRealTimers();
    }
  });

  it('ignores a stationary second finger without adding or diluting swipe travel', async () => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    try {
      await mount();
      await press({ accessibilityLabel: 'Preview photo 2' });
      const activationPoint = previewPoint(-13, 0);
      const stationary = previewPoint(-120, 0, 2);

      const shortDrag = previewDrag();
      await act(async () => {
        shortDrag.begin();
        shortDrag.move(activationPoint);
        shortDrag.add(activationPoint, stationary);
        shortDrag.move(previewPoint(-14, 0), stationary);
        shortDrag.end();
      });
      await act(async () => jest.advanceTimersByTime(17));
      expect(shortDrag.activation).toHaveBeenCalledTimes(1);
      expect(readPreviewIds()).toEqual(['b']);

      const longDrag = previewDrag();
      await act(async () => {
        longDrag.begin();
        longDrag.add(previewPoint(0, 0), stationary);
        longDrag.move(activationPoint, stationary);
        longDrag.move(previewPoint(-56, 0), stationary);
        longDrag.end();
      });
      await act(async () => jest.advanceTimersByTime(17));
      expect(longDrag.activation).toHaveBeenCalledTimes(1);
      expect(readPreviewIds()).toEqual(['b', 'c']);
    } finally {
      jest.restoreAllMocks();
      jest.useRealTimers();
    }
  });

  it('renders a fixed-height rail of selected thumbnails and jumps to the chosen photo', async () => {
    await mount();
    await select(1);
    await select(0);
    await press({ accessibilityLabel: 'Preview photo 2' });
    expect(
      tree!.root.findAllByProps({ label: 'Preview selection' }),
    ).toHaveLength(0);
    const strip = tree!.root.findAllByProps({
      testID: 'chat-album-preview-selection',
    })[0];
    expect(StyleSheet.flatten(strip.props.style)).toMatchObject({
      height: 62,
      flexGrow: 0,
    });
    const first = { accessibilityLabel: 'Preview selected photo 1' };
    const second = { accessibilityLabel: 'Preview selected photo 2' };
    expect(button(first).props.accessibilityState.selected).toBe(true);
    expect(readChatPhoto).toHaveBeenCalledWith('b', false);
    await press(second);
    expect(button(second).props.accessibilityState.selected).toBe(true);
    expect(readChatPhoto).toHaveBeenLastCalledWith('a', true);
  });

  it('retries a failed next page while previewing the last loaded photo', async () => {
    list
      .mockResolvedValueOnce({
        items: ['a', 'b', 'c'].map(id => ({ id })),
        hasMore: true,
      })
      .mockRejectedValueOnce(new Error('photos unavailable'))
      .mockResolvedValueOnce({
        items: [{ id: 'd' }],
        hasMore: false,
      });
    await mount();
    await press({ accessibilityLabel: 'Preview photo 3' });
    const next = { label: 'Next' };
    expect(button(next).props.disabled).toBe(false);
    await press(next);
    expect(readChatPhoto).toHaveBeenLastCalledWith('c', true);
    expect(
      tree!.root.findAllByProps({ accessibilityRole: 'alert' }).length,
    ).toBeGreaterThan(0);
    await press(next);
    expect(list.mock.calls).toEqual([
      [0, null],
      [3, null],
      [3, null],
    ]);
    expect(readChatPhoto).toHaveBeenCalledWith('d', true);
    expect(button(next).props.disabled).toBe(true);
  });

  it('filters each album, keeps selections across albums and previews them in send order', async () => {
    directory.mockResolvedValue({
      access: 'granted',
      albums: [
        { id: 'hikes', title: 'Hikes' },
        { id: 'family', title: 'Family' },
      ],
    });
    list.mockImplementation(async (_offset, albumId) => ({
      items: [
        {
          id:
            albumId === 'hikes'
              ? 'hike-photo'
              : albumId === 'family'
              ? 'family-photo'
              : 'all-photo',
        },
      ],
      hasMore: false,
    }));
    const switchAlbum = { testID: 'chat-photo-album-groups' };
    await mount();
    await press(switchAlbum);
    expect(
      button({ testID: 'chat-photo-group-all' }).props.accessibilityState
        .checked,
    ).toBe(true);
    await press({ testID: 'chat-photo-group-hikes' });
    await select(0);
    await press(switchAlbum);
    await press({ testID: 'chat-photo-group-family' });
    await select(0);
    await press({ label: 'Preview selection' });
    expect(readChatPhoto).toHaveBeenCalledWith('hike-photo', true);
    await press({ label: 'Next' });
    expect(readChatPhoto).toHaveBeenCalledWith('family-photo', true);
    expect(list.mock.calls).toEqual([
      [0, null],
      [0, 'hikes'],
      [0, 'family'],
    ]);
    expect(exported).not.toHaveBeenCalled();
    await press({ testID: 'chat-album-send' });
    expect(props.onSend).toHaveBeenCalledWith([
      photo('hike-photo'),
      photo('family-photo'),
    ]);
  });

  it('ignores a prior album page that finishes after switching groups', async () => {
    directory.mockResolvedValue({
      access: 'granted',
      albums: [{ id: 'other', title: 'Other' }],
    });
    let finish!: (page: { items: { id: string }[]; hasMore: boolean }) => void;
    list
      .mockResolvedValueOnce({ items: [{ id: 'all-photo' }], hasMore: true })
      .mockReturnValueOnce(
        new Promise(resolve => {
          finish = resolve;
        }),
      )
      .mockResolvedValueOnce({
        items: [{ id: 'other-photo' }],
        hasMore: false,
      });
    await mount();
    act(() => {
      button({ label: 'Load more' }).props.onPress();
    });
    await press({ testID: 'chat-photo-album-groups' });
    await press({ testID: 'chat-photo-group-other' });
    await act(async () =>
      finish({ items: [{ id: 'stale-photo' }], hasMore: true }),
    );
    await select(0);
    await press({ testID: 'chat-album-send' });
    expect(list.mock.calls).toEqual([
      [0, null],
      [1, null],
      [0, 'other'],
    ]);
    expect(readChatPhoto).not.toHaveBeenCalledWith('stale-photo', false);
    expect(props.onSend).toHaveBeenCalledWith([photo('other-photo')]);
  });

  it('keeps a failed album scoped on retry until the user selects all photos', async () => {
    directory.mockResolvedValue({
      access: 'granted',
      albums: [{ id: 'gone', title: 'Removed album' }],
    });
    list.mockImplementation(async (_offset, albumId) => {
      if (albumId === 'gone') throw new Error('removed');
      return { items: [{ id: 'all-photo' }], hasMore: false };
    });
    await mount();
    await press({ testID: 'chat-photo-album-groups' });
    await press({ testID: 'chat-photo-group-gone' });
    await press({ label: 'Retry' });
    expect(list.mock.calls).toEqual([
      [0, null],
      [0, 'gone'],
      [0, 'gone'],
    ]);
    expect(
      tree!.root.findAllByProps({ accessibilityLabel: 'Preview photo 1' }),
    ).toHaveLength(0);
    await press({ testID: 'chat-photo-album-groups' });
    await press({ testID: 'chat-photo-group-all' });
    expect(list).toHaveBeenLastCalledWith(0, null);
    expect(readChatPhoto).toHaveBeenLastCalledWith('all-photo', false);
  });

  it('lets the user revise limited authorization or open settings if denied', async () => {
    access.mockResolvedValueOnce('limited').mockResolvedValueOnce('denied');
    directory.mockResolvedValueOnce({ access: 'limited', albums: [] });
    await mount();
    await press({ label: 'Manage allowed photos' });
    expect(manageChatPhotoAccess).toHaveBeenCalledWith('limited');
    expect(list).toHaveBeenCalledTimes(1);
    expect(
      tree!.root.findAllByProps({ children: 'Open Settings' }).length,
    ).toBeGreaterThan(0);
    expect(exported).not.toHaveBeenCalled();
  });

  it('keeps the checked photos after a mid-batch failure, releases the partial export and permits retry', async () => {
    exported
      .mockResolvedValueOnce(photo('a'))
      .mockRejectedValueOnce(new Error('cloud timeout'));
    await mount();
    await select(0);
    await select(1);
    await press({ testID: 'chat-album-send' });
    expect(props.onSend).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith('a');
    expect(
      tree!.root.findAllByProps({ accessibilityRole: 'alert' }).length,
    ).toBeGreaterThan(0);
    await press({ testID: 'chat-album-send' });
    expect(props.onSend).toHaveBeenCalledWith([photo('a'), photo('b')]);
  });

  it('discards a late export result after cancelling instead of sending', async () => {
    let finish!: (photo: ChatPhotoExport) => void;
    exported.mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    await mount();
    await select(0);
    await select(1);
    // The press starts exporting but the native request is still pending.
    act(() => {
      button({ testID: 'chat-album-send' }).props.onPress();
    });
    await press({ testID: 'chat-photo-album-back' });
    await act(async () => finish(photo('a')));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(navigation.getCurrentRoute()?.name).toBe('Chat');
    expect(props.onSend).not.toHaveBeenCalled();
    expect(exported).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith('a');
  });
});
