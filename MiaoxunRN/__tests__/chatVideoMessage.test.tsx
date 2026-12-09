import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, type AppStateStatus } from 'react-native';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Renderer, { act } from 'react-test-renderer';
import Video from 'react-native-video';
import { ChatAttachmentPreviewContext } from '../src/features/messages/chatAttachmentPreviewContext';
import {
  ChatVideoMessage,
  ChatVideoPreviewScreen,
} from '../src/features/messages/ChatVideoMessage';
import type { ChatAttachmentDTO } from '../src/models/api';
import * as api from '../src/services/api/chatAttachmentApi';
import {
  releaseVoiceCallResources,
  reserveVoiceCallResources,
} from '../src/services/voiceCall/voiceCallResources';
import { palettes } from '../src/shared/theme';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});

const attachment: ChatAttachmentDTO = {
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'video',
  filename: 'video.mp4',
  title: 'Video',
  mimeType: 'video/mp4',
  byteSize: 1000,
  durationMs: 4500,
  downloadPath:
    '/api/chat-attachments/00000000-0000-4000-8000-000000000001/content',
  data: {},
};
let tree: Renderer.ReactTestRenderer;
type VideoRoutes = { Source: undefined; ChatVideoPreview: undefined };
type Request = Parameters<
  NonNullable<React.ContextType<typeof ChatAttachmentPreviewContext>>
>[0];
const Stack = createNativeStackNavigator<VideoRoutes>();

function VideoPreviewHarness({
  source,
  token,
}: {
  source: ChatAttachmentDTO;
  token: string;
}) {
  const [navigation] = useState(() =>
    createNavigationContainerRef<VideoRoutes>(),
  );
  const [preview, setPreview] = useState<Request>();
  const owner = useRef<Request | undefined>(undefined);
  const currentPreview = preview?.token === token ? preview : undefined;
  const dismiss = useCallback(
    (request: Request) => {
      if (owner.current !== request) return;
      owner.current = undefined;
      setPreview(undefined);
      if (
        navigation.isReady() &&
        navigation.getCurrentRoute()?.name === 'ChatVideoPreview'
      )
        navigation.goBack();
    },
    [navigation],
  );
  useEffect(() => {
    if (preview && preview.token !== token) dismiss(preview);
  }, [dismiss, preview, token]);
  const open = useCallback(
    (request: Request) => {
      owner.current = request;
      setPreview(request);
      navigation.navigate('ChatVideoPreview');
      return () => dismiss(request);
    },
    [dismiss, navigation],
  );
  return (
    <NavigationContainer ref={navigation}>
      <ChatAttachmentPreviewContext.Provider value={open}>
        <Stack.Navigator>
          <Stack.Screen name="Source">
            {() => (
              <ChatVideoMessage
                attachment={source}
                token={token}
                palette={palettes.light}
                language="zh"
              />
            )}
          </Stack.Screen>
          <Stack.Screen name="ChatVideoPreview">
            {() =>
              currentPreview ? (
                <ChatVideoPreviewScreen
                  {...currentPreview}
                  callOwnsBack={false}
                  allowRemoval={() => owner.current !== currentPreview}
                />
              ) : null
            }
          </Stack.Screen>
        </Stack.Navigator>
      </ChatAttachmentPreviewContext.Provider>
    </NavigationContainer>
  );
}

const render = (source = attachment, token = 'synthetic-owner') => (
  <VideoPreviewHarness source={source} token={token} />
);
const button = (testID: string) =>
  tree.root
    .findAllByProps({ testID })
    .find(node => typeof node.props.onPress === 'function')!;
const player = () => tree.root.findByType(Video);

beforeEach(() => {
  jest
    .spyOn(api, 'downloadChatVideo')
    .mockResolvedValue('file:///synthetic/video.mp4');
  jest.spyOn(api, 'releaseChatVideo').mockImplementation(() => undefined);
  act(() => {
    tree = Renderer.create(render());
  });
});
afterEach(() => {
  act(() => tree.unmount());
  jest.restoreAllMocks();
});

test('a refreshed attachment object with the same ID keeps the pending download and its eventual result', async () => {
  let resolve!: (uri: string) => void;
  jest.mocked(api.downloadChatVideo).mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  act(() => button('chat-video-attachment').props.onPress());
  const key = jest.mocked(api.downloadChatVideo).mock.calls[0][2];
  act(() =>
    tree.update(
      render({ ...attachment, filename: 'refreshed-name.mp4', data: {} }),
    ),
  );
  expect(api.downloadChatVideo).toHaveBeenCalledTimes(1);
  expect(api.releaseChatVideo).not.toHaveBeenCalled();
  await act(async () => resolve('file:///synthetic/original-download.mp4'));
  expect(player().props.source.uri).toBe(
    'file:///synthetic/original-download.mp4',
  );
  act(() => button('close-chat-video').props.onPress());
  expect(api.releaseChatVideo).toHaveBeenCalledTimes(1);
  expect(api.releaseChatVideo).toHaveBeenCalledWith(key);
});

test('a same-ID refresh preserves the player and a new token drops the old file until explicitly opened', async () => {
  await act(async () => button('chat-video-attachment').props.onPress());
  const firstPlayer = player();
  const firstKey = jest.mocked(api.downloadChatVideo).mock.calls[0][2];
  await act(async () => tree.update(render({ ...attachment, data: {} })));
  expect(player()).toBe(firstPlayer);
  expect(player().props.source.uri).toBe('file:///synthetic/video.mp4');
  expect(api.downloadChatVideo).toHaveBeenCalledTimes(1);
  expect(api.releaseChatVideo).not.toHaveBeenCalled();

  await act(async () =>
    tree.update(render({ ...attachment, data: {} }, 'next-synthetic-owner')),
  );
  expect(api.releaseChatVideo).toHaveBeenCalledWith(firstKey);
  expect(tree.root.findAllByType(Video)).toHaveLength(0);
  expect(api.downloadChatVideo).toHaveBeenCalledTimes(1);

  await act(async () => button('chat-video-attachment').props.onPress());
  expect(api.downloadChatVideo).toHaveBeenCalledTimes(2);
  const nextCall = jest.mocked(api.downloadChatVideo).mock.calls[1];
  expect(nextCall[0]).toBe(attachment.id);
  expect(nextCall[1]).toBe('next-synthetic-owner');
  expect(nextCall[2]).not.toBe(firstKey);
});

test('backgrounding closes a pending video and releases its download before the response arrives', async () => {
  let onStateChange: ((state: AppStateStatus) => void) | undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((type, fn) => {
    if (type === 'change') onStateChange = fn;
    return { remove: jest.fn() };
  });
  let resolve!: (uri: string) => void;
  jest.mocked(api.downloadChatVideo).mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  await act(async () => button('chat-video-attachment').props.onPress());
  const key = jest.mocked(api.downloadChatVideo).mock.calls[0][2];
  expect(onStateChange).toBeDefined();
  await act(async () => onStateChange?.('background'));
  expect(tree.root.findAllByType(Video)).toHaveLength(0);
  expect(api.releaseChatVideo).toHaveBeenCalledTimes(1);
  expect(api.releaseChatVideo).toHaveBeenCalledWith(key);
  await act(async () => resolve('file:///synthetic/expired-video.mp4'));
  expect(tree.root.findAllByType(Video)).toHaveLength(0);
});

test('reserving the audio path closes existing video and prevents opening during a call', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const call = {};
  try {
    await act(async () => button('chat-video-attachment').props.onPress());
    expect(player().props.paused).toBe(true);
    expect(player().props.playInBackground).toBe(false);
    const key = jest.mocked(api.downloadChatVideo).mock.calls[0][2];
    await act(async () => reserveVoiceCallResources(call));
    expect(tree.root.findAllByType(Video)).toHaveLength(0);
    expect(api.releaseChatVideo).toHaveBeenCalledTimes(1);
    expect(api.releaseChatVideo).toHaveBeenCalledWith(key);

    await act(async () => button('chat-video-attachment').props.onPress());
    expect(alert).toHaveBeenCalledWith(
      '正在语音通话',
      '通话中暂不能播放语音或视频，请先结束通话。',
      [{ onPress: expect.any(Function) }],
      { onDismiss: expect.any(Function) },
    );
    expect(api.downloadChatVideo).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => releaseVoiceCallResources(call));
  }
});
