import React from 'react';
import {
  Image,
  Keyboard,
  Modal,
  Platform,
  StyleSheet,
  View,
  type KeyboardEvent,
  type KeyboardEventName,
} from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import type { ChatAttachmentDTO } from '../src/models/api';
import { ChatComposer } from '../src/features/messages/ChatComposer';
import {
  ChatAttachmentReview,
  ChatAttachmentReviewScreen,
} from '../src/features/messages/ChatAttachmentReview';
import { ChatPhotoAlbum } from '../src/features/messages/ChatPhotoAlbum';
import { releaseChatAlbumPhoto } from '../src/services/chatPhotoLibrary';
import { palettes } from '../src/shared/theme';
import { useChatAttachments } from '../src/features/messages/useChatAttachments';
import type { ChatScreen } from '../src/features/messages/MessagesScreen';
import type { ChatThread } from '../src/features/session/sessionTypes';
import { ThreadSettingsSheet } from '../src/features/messages/ThreadSettingsSheet';
import { ChatScreenWithSettings } from '../__fixtures__/chatScreenWithSettings';
import {
  ChatAttachmentReviewTestStack,
  ChatScreenWithAttachmentReview,
  chatAttachmentReviewTestOptions,
  type ChatAttachmentReviewTestRoutes,
} from '../__fixtures__/chatAttachmentReviewHarness';
import * as stationMediaPicker from '../src/services/stationMediaPicker';
import { getCurrentLocation } from '../src/services/location';
import { chatLocationApi } from '../src/services/api/chatLocationApi';
import { profileApi } from '../src/services/api/profileApi';
import type { ChatAttachmentDraft } from '../src/features/messages/useChatAttachments';
import {
  releaseVoiceCallResources,
  reserveVoiceCallResources,
} from '../src/services/voiceCall/voiceCallResources';

jest.mock('../src/features/messages/ChatPhotoAlbum', () => {
  const { createElement } = jest.requireActual('react');
  const ChatPhotoAlbumMock = jest.fn(() => null);
  return {
    ChatPhotoAlbum: ChatPhotoAlbumMock,
    ChatPhotoAlbumScreen: (props: object) =>
      createElement(ChatPhotoAlbumMock, props),
  };
});
jest.mock('../src/services/chatPhotoLibrary', () => ({
  releaseChatAlbumPhoto: jest.fn(async () => undefined),
}));

jest.mock('../src/services/api/chatAttachmentApi', () => ({
  createChatLocationAttachment: jest.fn(),
  uploadChatImage: jest.fn(),
  uploadChatFile: jest.fn(),
  uploadChatVideo: jest.fn(),
}));
jest.mock('../src/services/location', () => ({
  getCurrentLocation: jest.fn(),
}));
jest.mock('../src/services/stationFilePicker', () => ({
  pickStationFile: jest.fn(),
  pickChatVideo: jest.fn(),
  releaseStationFile: jest.fn(async () => undefined),
}));
jest.mock('../src/services/api/customStickerApi', () => ({
  customStickerApi: { list: jest.fn(async () => []) },
}));
jest.mock('../src/features/assist/AIAssistProvider', () => {
  const dismiss = jest.fn();
  return { useAIAssist: () => ({ isActive: false, dismiss }) };
});
jest.mock('../src/shared/useReduceMotion', () => ({
  useReduceMotion: jest.fn(() => true),
}));
jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return {
    SafeAreaProvider: NativeView,
    SafeAreaView: NativeView,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

import {
  createChatLocationAttachment,
  uploadChatFile,
  uploadChatImage,
  uploadChatVideo,
} from '../src/services/api/chatAttachmentApi';
import {
  pickChatVideo,
  pickStationFile,
  releaseStationFile,
} from '../src/services/stationFilePicker';

const dto = (
  id: string,
  kind: 'image' | 'file' = 'image',
): Exclude<ChatAttachmentDTO, { kind: 'location' }> => ({
  id,
  kind,
  filename: `${id}.${kind === 'image' ? 'jpg' : 'txt'}`,
  title: id,
  mimeType: kind === 'image' ? 'image/jpeg' : 'text/plain',
  byteSize: 10,
  durationMs: null,
  downloadPath: `/api/chat-attachments/${id}/content`,
  data: {},
});

let latest: ReturnType<typeof useChatAttachments>;
function Harness({
  userId = 'user-1',
  threadId = 'thread-1',
  token = 'token-1',
}: {
  userId?: string;
  threadId?: string;
  token?: string;
}) {
  latest = useChatAttachments({ userId, threadId, token, enabled: true });
  return null;
}

async function mount(props = {}) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<Harness {...props} />);
  });
  return renderer;
}

function attachmentReviewRoute() {
  const navigation =
    createNavigationContainerRef<ChatAttachmentReviewTestRoutes>();
  function view(props: React.ComponentProps<typeof ChatAttachmentReview>) {
    return (
      <NavigationContainer
        ref={navigation}
        initialState={{
          index: 1,
          routes: [{ name: 'Chat' }, { name: 'ChatAttachmentReview' }],
        }}
      >
        <ChatAttachmentReviewTestStack.Navigator>
          <ChatAttachmentReviewTestStack.Screen name="Chat">
            {() => null}
          </ChatAttachmentReviewTestStack.Screen>
          <ChatAttachmentReviewTestStack.Screen
            name="ChatAttachmentReview"
            options={chatAttachmentReviewTestOptions(props.reduceMotion)}
          >
            {() => (
              <ChatAttachmentReviewScreen
                {...props}
                callOwnsBack={false}
                allowRemoval={() => false}
              />
            )}
          </ChatAttachmentReviewTestStack.Screen>
        </ChatAttachmentReviewTestStack.Navigator>
      </NavigationContainer>
    );
  }
  return { navigation, view };
}

test('a staged video uploads only after confirmation and keeps its local preview until removed', async () => {
  const renderer = await mount();
  const video = {
    uri: 'file:///synthetic-video',
    originalFilename: 'tiny.mp4',
    mimeType: 'video/mp4',
    byteSize: 10,
    idempotencyKey: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  };
  jest.mocked(uploadChatVideo).mockResolvedValueOnce({
    ...dto('video-1'),
    kind: 'video',
    filename: video.originalFilename,
    mimeType: video.mimeType,
    durationMs: 2000,
  });
  await act(async () => {
    await latest.stageVideo(video);
  });
  expect(uploadChatVideo).not.toHaveBeenCalled();
  await act(async () => {
    await latest.uploadSelectedAttachments(
      latest.items.map(item => item.clientKey),
    );
  });
  expect(uploadChatVideo).toHaveBeenCalledWith(
    expect.objectContaining({
      uri: video.uri,
      idempotencyKey: video.idempotencyKey,
    }),
  );
  expect(releaseStationFile).not.toHaveBeenCalled();
  expect(latest.items[0]).toMatchObject({
    status: 'ready',
    id: 'video-1',
    localUri: video.uri,
  });
  await act(async () => latest.remove(latest.items[0].clientKey));
  expect(releaseStationFile).toHaveBeenCalledWith(video);
  act(() => renderer.unmount());
});

describe('ordinary chat picker ownership', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['相册', 'thread'],
    ['拍摄', 'thread'],
    ['文件', 'thread'],
    ['视频', 'thread'],
    ['相册', 'account'],
    ['拍摄', 'account'],
    ['文件', 'account'],
    ['视频', 'account'],
  ] as const)(
    'drops a late %s picker result after a %s change',
    async (tool, change) => {
      const image = {
        kind: 'image' as const,
        uri: 'file://old-scope.jpg',
        originalFilename: 'old-scope.jpg',
        mimeType: 'image/jpeg',
        byteSize: 10,
        width: 1,
        height: 1,
        chatCameraKey: tool === '拍摄' ? 'expired-capture' : undefined,
        chatAlbumKey: 'expired-album-photo',
      };
      const file = {
        uri: 'file://old-scope.txt',
        originalFilename: 'old-scope.txt',
        mimeType: 'text/plain',
        byteSize: 10,
        idempotencyKey: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      };
      const releaseCapture = jest
        .spyOn(stationMediaPicker, 'releaseChatCameraPhoto')
        .mockResolvedValue(undefined);
      let finishPicker!: () => void;
      if (tool === '拍摄') {
        jest.spyOn(stationMediaPicker, 'takeChatPhoto').mockReturnValue(
          new Promise(resolve => {
            finishPicker = () => resolve(image);
          }),
        );
      } else if (tool !== '相册') {
        const pick = tool === '视频' ? pickChatVideo : pickStationFile;
        jest.mocked(pick).mockReturnValueOnce(
          new Promise(resolve => {
            finishPicker = () => resolve(file);
          }),
        );
      }
      const props = {
        token: 'account-a-token',
        currentUserId: 'account-a',
        currentUserName: 'A',
        palette: palettes.light,
        language: 'zh' as const,
        thread: {
          id: 'thread-a',
          title: 'A',
          kind: 'direct',
          avatarText: 'A',
          pinned: false,
          lastContent: '',
          unreadCount: 0,
          messages: [],
        } satisfies ChatThread,
        agents: [],
        renderUserAvatar: () => <View />,
        onBack: jest.fn(),
        onSend: jest.fn(),
        onDeleteMessage: jest.fn(),
        onRecallMessage: jest.fn(),
        onSetMuted: jest.fn(async () => undefined),
        onActionError: jest.fn(),
      };
      let renderer!: ReactTestRenderer;
      try {
        await act(async () => {
          renderer = create(<ChatScreenWithAttachmentReview {...props} />);
        });
        act(() =>
          renderer.root.findByType(ChatComposer).props.onComposerTool(tool),
        );
        if (tool === '相册') {
          const send = renderer.root.findByType(ChatPhotoAlbum).props.onSend;
          finishPicker = () => expect(send([image])).toBe(false);
        }
        await act(async () => {
          renderer.update(
            <ChatScreenWithAttachmentReview
              {...props}
              token={change === 'account' ? 'account-b-token' : props.token}
              currentUserId={
                change === 'account' ? 'account-b' : props.currentUserId
              }
              thread={{ ...props.thread, id: 'thread-b' }}
            />,
          );
        });
        await act(async () => finishPicker());
        expect(uploadChatImage).not.toHaveBeenCalled();
        expect(releaseCapture.mock.calls).toEqual(
          tool === '拍摄' ? [['expired-capture']] : [],
        );
        expect(uploadChatFile).not.toHaveBeenCalled();
        expect(uploadChatVideo).not.toHaveBeenCalled();
        expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(
          0,
        );
        if (tool === '文件' || tool === '视频')
          expect(releaseStationFile).toHaveBeenCalled();
      } finally {
        await act(async () => renderer?.unmount());
      }
    },
  );

  it('discards and releases a pending file when the group becomes read only', async () => {
    const file = {
      uri: 'file://group-file.txt',
      originalFilename: 'group-file.txt',
      mimeType: 'text/plain',
      byteSize: 10,
      idempotencyKey: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    };
    let finishPicker!: () => void;
    jest.mocked(pickStationFile).mockReturnValueOnce(
      new Promise(resolve => {
        finishPicker = () => resolve(file);
      }),
    );
    const props = {
      token: 'group-token',
      currentUserId: 'group-user',
      currentUserName: 'Group user',
      palette: palettes.light,
      language: 'zh' as const,
      thread: {
        id: 'group-thread',
        groupId: 'group-1',
        title: 'Group',
        kind: 'group',
        avatarText: 'G',
        pinned: false,
        lastContent: '',
        unreadCount: 0,
        messages: [],
      } satisfies ChatThread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onGroupLeft: jest.fn(),
      onActionError: jest.fn(),
    };
    let renderer!: ReactTestRenderer;
    try {
      await act(async () => {
        renderer = create(<ChatScreenWithSettings {...props} />);
      });
      act(() =>
        renderer.root.findByType(ChatComposer).props.onComposerTool('文件'),
      );
      await act(async () =>
        renderer.root.findByType(ThreadSettingsSheet).props.onGroupLeft(),
      );
      await act(async () => finishPicker());
      expect(uploadChatFile).not.toHaveBeenCalled();
      expect(releaseStationFile).toHaveBeenCalledWith(file);
      expect(renderer.root.findAllByType(ChatComposer)).toHaveLength(0);
    } finally {
      await act(async () => renderer?.unmount());
    }
  });
});

describe('ordinary chat camera send', () => {
  const photo = {
    kind: 'image' as const,
    uri: 'file:///camera.jpg',
    originalFilename: 'camera.jpg',
    mimeType: 'image/jpeg',
    byteSize: 10,
    width: 40,
    height: 60,
  };
  const props = {
    token: 'camera-token',
    currentUserId: 'camera-account',
    currentUserName: 'A',
    palette: palettes.light,
    language: 'zh' as const,
    thread: {
      id: 'camera-thread',
      title: 'A',
      kind: 'direct',
      avatarText: 'A',
      pinned: false,
      lastContent: '',
      unreadCount: 0,
      messages: [],
    } satisfies ChatThread,
    agents: [],
    renderUserAvatar: () => <View />,
    onBack: jest.fn(),
    onSend: jest.fn(),
    onDeleteMessage: jest.fn(),
    onRecallMessage: jest.fn(),
    onSetMuted: jest.fn(async () => undefined),
    onActionError: jest.fn(),
  };
  let renderer: ReactTestRenderer;
  const composer = () => renderer.root.findByType(ChatComposer);
  const review = () => renderer.root.findByType(ChatAttachmentReview);
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(chatLocationApi, 'availability').mockResolvedValue({
      map: false,
      search: false,
      attribution: '',
    });
    await act(async () => {
      renderer = create(<ChatScreenWithAttachmentReview {...props} />);
    });
  });
  afterEach(async () => {
    if (renderer) await act(async () => renderer.unmount());
    jest.restoreAllMocks();
  });

  it('retains the same group draft while the composer is hidden by mute', async () => {
    const groupThread = {
      ...props.thread,
      kind: 'group' as const,
      groupId: 'my-group',
      groupMembershipStatus: 'active' as const,
      groupRole: 'member' as const,
    };
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview {...props} thread={groupThread} />,
      ),
    );
    await act(async () => composer().props.onChangeDraft('保留禁言前草稿'));
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview
          {...props}
          thread={{
            ...groupThread,
            groupMutedUntil: new Date(Date.now() + 60_000).toISOString(),
          }}
        />,
      ),
    );
    expect(renderer.root.findAllByType(ChatComposer)).toHaveLength(0);
    expect(
      renderer.root.findByProps({ testID: 'group-muted-notice' }),
    ).toBeDefined();
    expect(props.onSend).not.toHaveBeenCalled();
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview
          {...props}
          thread={{ ...groupThread, groupMutedUntil: null }}
        />,
      ),
    );
    expect(composer().props.draft).toBe('保留禁言前草稿');
  });

  it('confirms location before sending, reuses the upload key on retry, and preserves the text draft', async () => {
    const location = {
      latitude: 31.2304,
      longitude: 121.4737,
      horizontalAccuracy: 15,
    };
    jest.mocked(getCurrentLocation).mockResolvedValue(location);
    const resolvedLocation = {
      latitude: location.latitude,
      longitude: location.longitude,
      community: '示例地点',
      activityArea: '',
      communityCandidates: [],
      activityAreaCandidates: [],
      displayName: '示例城市示例路 100 号',
      country: '',
      provider: 'test',
    };
    const lookup = jest.spyOn(profileApi, 'resolveLocation');
    let finishLookup!: (result: typeof resolvedLocation) => void;
    lookup
      .mockReturnValueOnce(new Promise(resolve => (finishLookup = resolve)))
      .mockResolvedValueOnce(resolvedLocation);
    jest
      .mocked(createChatLocationAttachment)
      .mockRejectedValueOnce(new Error('Upload response lost'))
      .mockResolvedValueOnce({
        id: 'location-id',
        kind: 'location',
        filename: '位置',
        title: '位置',
        mimeType: null,
        byteSize: 0,
        durationMs: null,
        downloadPath: null,
        data: {
          latitude: location.latitude,
          longitude: location.longitude,
          label: resolvedLocation.community,
          address: resolvedLocation.displayName,
        },
      });
    props.onSend.mockResolvedValue(true);
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview {...props} chatLocationEnabled />,
      ),
    );
    await act(async () => composer().props.onChangeDraft('保留这段草稿'));
    await act(async () => composer().props.onComposerTool('位置'));
    expect(
      renderer.root.findByProps({ testID: 'chat-location-preview' }),
    ).toBeDefined();
    const locationSendButton = () =>
      renderer.root
        .findAllByProps({ testID: 'chat-attachment-review-send' })
        .find(node => typeof node.props.onPress === 'function')!;
    expect(locationSendButton().props.disabled).toBe(true);
    await act(async () => review().props.onClose());
    await act(async () => finishLookup(resolvedLocation));
    expect(createChatLocationAttachment).not.toHaveBeenCalled();
    expect(props.onSend).not.toHaveBeenCalled();
    await act(async () => composer().props.onComposerTool('位置'));
    expect(locationSendButton().props.disabled).toBe(false);
    expect(review().props.items[0].location).toEqual({
      latitude: location.latitude,
      longitude: location.longitude,
      label: resolvedLocation.community,
      address: resolvedLocation.displayName,
    });
    await act(async () => locationSendButton().props.onPress());
    expect(props.onSend).not.toHaveBeenCalled();
    expect(review().props.sendError).toMatch(/未能上传/);
    await act(async () => locationSendButton().props.onPress());
    expect(jest.mocked(createChatLocationAttachment).mock.calls[1]).toEqual(
      jest.mocked(createChatLocationAttachment).mock.calls[0],
    );
    expect(props.onSend.mock.calls[0].slice(0, 3)).toEqual([
      '[位置]',
      undefined,
      null,
    ]);
    expect(props.onSend.mock.calls[0][9]).toEqual(['location-id']);
    expect(composer().props.draft).toBe('保留这段草稿');
  });

  it('keeps a coordinate-only location explicit when address lookup fails', async () => {
    jest.mocked(getCurrentLocation).mockResolvedValue({
      latitude: 30,
      longitude: 120,
      horizontalAccuracy: 15,
    });
    jest
      .spyOn(profileApi, 'resolveLocation')
      .mockRejectedValueOnce(new Error('Geocoding unavailable'));
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview {...props} chatLocationEnabled />,
      ),
    );
    await act(async () => composer().props.onComposerTool('位置'));
    expect(
      renderer.root.findAllByProps({ children: '仅发送地图位置' }),
    ).not.toHaveLength(0);
    expect(review().props.items[0].location).toEqual({
      latitude: 30,
      longitude: 120,
    });
    expect(createChatLocationAttachment).not.toHaveBeenCalled();
    await act(async () => review().props.onClose());
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('attaches the exact nearby place chosen while ignoring an older address response', async () => {
    const coordinates = { latitude: 31.23, longitude: 121.47 };
    const place = {
      id: 'nearby-place',
      latitude: 31.232,
      longitude: 121.489,
      label: '示例公园',
      address: '示例路 17 号',
    };
    const earlierAddress = {
      ...coordinates,
      community: '旧定位',
      activityArea: '',
      communityCandidates: [],
      activityAreaCandidates: [],
      displayName: '旧地址',
      country: '',
      provider: 'fixture',
    };
    jest.mocked(getCurrentLocation).mockResolvedValue({
      ...coordinates,
      horizontalAccuracy: 20,
    });
    jest.mocked(chatLocationApi.availability).mockResolvedValueOnce({
      map: false,
      search: true,
      attribution: '',
    });
    const search = jest
      .spyOn(chatLocationApi, 'search')
      .mockResolvedValueOnce([place]);
    let finishAddress!: (value: typeof earlierAddress) => void;
    jest
      .spyOn(profileApi, 'resolveLocation')
      .mockReturnValueOnce(new Promise(resolve => (finishAddress = resolve)));
    const location = {
      latitude: place.latitude,
      longitude: place.longitude,
      label: place.label,
      address: place.address,
    };
    jest.mocked(createChatLocationAttachment).mockResolvedValueOnce({
      kind: 'location',
      id: 'location-id',
      filename: place.label,
      title: place.label,
      mimeType: null,
      durationMs: null,
      downloadPath: null,
      byteSize: 0,
      data: location,
    });
    props.onSend.mockResolvedValueOnce(true);
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview {...props} chatLocationEnabled />,
      ),
    );
    await act(async () => composer().props.onComposerTool('位置'));
    const control = (testID: string, handler: string) =>
      renderer.root
        .findAllByProps({ testID })
        .find(node => typeof node.props[handler] === 'function')!;
    await act(async () =>
      control('chat-location-search-input', 'onChangeText').props.onChangeText(
        '公园',
      ),
    );
    await act(async () =>
      control('chat-location-search-submit', 'onPress').props.onPress(),
    );
    expect(search).toHaveBeenCalledWith(props.token, coordinates, '公园');
    await act(async () =>
      control('chat-location-search-result', 'onPress').props.onPress(),
    );
    await act(async () => finishAddress(earlierAddress));
    expect(review().props.items[0].location).toEqual(location);
    expect(createChatLocationAttachment).not.toHaveBeenCalled();
    await act(async () =>
      control('chat-attachment-review-send', 'onPress').props.onPress(),
    );
    expect(createChatLocationAttachment).toHaveBeenCalledWith(
      expect.objectContaining({ location }),
    );
    expect(props.onSend.mock.calls[0][9]).toEqual(['location-id']);
  });

  it('sends once after native camera acceptance without a second confirmation and keeps draft text', async () => {
    let acceptPhoto!: (
      result: typeof photo & { chatCameraKey: string },
    ) => void;
    const camera = jest
      .spyOn(stationMediaPicker, 'takeChatPhoto')
      .mockReturnValue(new Promise(resolve => (acceptPhoto = resolve)));
    const releaseCapture = jest
      .spyOn(stationMediaPicker, 'releaseChatCameraPhoto')
      .mockResolvedValue(undefined);
    let finishUpload!: (result: ChatAttachmentDTO) => void;
    jest
      .mocked(uploadChatImage)
      .mockReturnValueOnce(new Promise(resolve => (finishUpload = resolve)));
    props.onSend.mockResolvedValueOnce(true);
    act(() => {
      composer().props.onChangeDraft('另一条草稿');
      composer().props.onComposerTool('拍摄');
      composer().props.onComposerTool('拍摄');
    });
    expect(camera).toHaveBeenCalledTimes(1);
    expect(camera).toHaveBeenCalledWith('zh', true);
    expect(uploadChatImage).not.toHaveBeenCalled();
    expect(props.onSend).not.toHaveBeenCalled();

    await act(async () =>
      acceptPhoto({ ...photo, chatCameraKey: 'new-capture' }),
    );

    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    expect(
      renderer.root.findByProps({ testID: 'chat-photo-send-progress' }),
    ).toBeDefined();
    expect(uploadChatImage).toHaveBeenCalledTimes(1);
    expect(props.onSend).not.toHaveBeenCalled();

    expect(releaseCapture).not.toHaveBeenCalled();
    await act(async () => finishUpload(dto('captured')));
    expect(releaseCapture).toHaveBeenCalledWith('new-capture');
    expect(props.onSend.mock.calls).toEqual([
      [
        '',
        undefined,
        null,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        ['captured'],
      ],
    ]);
    expect(composer().props.draft).toBe('另一条草稿');
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
  });

  it.each([false, true])(
    'does not upload or send on camera interruption (permission denied: %s)',
    async denied => {
      const camera = jest.spyOn(stationMediaPicker, 'takeChatPhoto');
      if (denied) camera.mockRejectedValueOnce(new Error('未获得相机权限'));
      else camera.mockResolvedValueOnce(null);

      await act(async () => composer().props.onComposerTool('拍摄'));

      expect(uploadChatImage).not.toHaveBeenCalled();
      expect(props.onSend).not.toHaveBeenCalled();
      expect(composer().props.isSending).toBe(false);
      expect(props.onActionError).toHaveBeenCalledTimes(denied ? 1 : 0);
      expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    },
  );

  it('keeps only a camera failure for upload retry and reuses the same upload key', async () => {
    jest
      .spyOn(stationMediaPicker, 'takeChatPhoto')
      .mockResolvedValueOnce(photo);
    jest
      .mocked(uploadChatImage)
      .mockRejectedValueOnce(new Error('照片上传失败'))
      .mockResolvedValueOnce(dto('recovered'));
    props.onSend.mockResolvedValueOnce(true);
    await act(async () => composer().props.onComposerTool('拍摄'));

    expect(review().props.items[0].status).toBe('failed');
    expect(review().props.sendError).toContain('未能上传');
    expect(uploadChatImage).toHaveBeenCalledTimes(1);
    expect(props.onSend).not.toHaveBeenCalled();
    await act(async () => review().props.onSend());

    expect(uploadChatImage).toHaveBeenCalledTimes(2);
    expect(jest.mocked(uploadChatImage).mock.calls[0][0].idempotencyKey).toBe(
      jest.mocked(uploadChatImage).mock.calls[1][0].idempotencyKey,
    );
    expect(props.onSend).toHaveBeenCalledTimes(1);
    expect(props.onSend.mock.calls[0][9]).toEqual(['recovered']);
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
  });

  it('keeps a captured photo and upload error on retake cancel, then replaces it with a new upload key', async () => {
    const replacement = {
      ...photo,
      uri: 'file:///replacement.jpg',
      originalFilename: 'replacement.jpg',
      chatCameraKey: 'replacement-capture',
    };
    const releaseCapture = jest
      .spyOn(stationMediaPicker, 'releaseChatCameraPhoto')
      .mockResolvedValue(undefined);
    const camera = jest
      .spyOn(stationMediaPicker, 'takeChatPhoto')
      .mockResolvedValueOnce({ ...photo, chatCameraKey: 'initial-capture' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(replacement);
    jest
      .mocked(uploadChatImage)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(dto('replacement'));
    props.onSend.mockResolvedValueOnce(true);
    await act(async () => composer().props.onComposerTool('拍摄'));
    act(() => review().props.onChangePhotoCaption('保留照片说明'));
    const pendingPhoto = review().props.items[0] as ChatAttachmentDraft;
    const uploadError = review().props.sendError;
    await act(async () => review().props.onRetakePhoto(pendingPhoto.clientKey));
    expect(review().props.items).toEqual([pendingPhoto]);
    expect(review().props.sendError).toBe(uploadError);
    expect(releaseCapture).not.toHaveBeenCalled();
    await act(async () => review().props.onRetakePhoto(pendingPhoto.clientKey));
    expect(review().props.items).toEqual([
      expect.objectContaining({ localUri: replacement.uri, status: 'local' }),
    ]);
    expect(camera.mock.calls).toEqual([
      ['zh', true],
      ['zh', false],
      ['zh', false],
    ]);
    expect(releaseCapture.mock.calls).toEqual([['initial-capture']]);
    expect(review().props.photoCaption).toBe('保留照片说明');
    expect(props.onSend).not.toHaveBeenCalled();
    await act(async () => review().props.onSend());
    const [firstUpload, secondUpload] = jest.mocked(uploadChatImage).mock.calls;
    expect(firstUpload[0].idempotencyKey).not.toBe(
      secondUpload[0].idempotencyKey,
    );
    expect(props.onSend.mock.calls[0][0]).toBe('保留照片说明');
    expect(props.onSend.mock.calls[0][9]).toEqual(['replacement']);
    expect(releaseCapture.mock.calls).toEqual([
      ['initial-capture'],
      ['replacement-capture'],
    ]);
  });

  it('does not send a photo whose upload resolves after changing account or chat', async () => {
    let uploaded!: (value: ChatAttachmentDTO) => void;
    jest
      .spyOn(stationMediaPicker, 'takeChatPhoto')
      .mockResolvedValueOnce(photo);
    jest
      .mocked(uploadChatImage)
      .mockReturnValueOnce(new Promise(resolve => (uploaded = resolve)));
    await act(async () => composer().props.onComposerTool('拍摄'));
    expect(uploadChatImage).toHaveBeenCalledTimes(1);

    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview
          {...props}
          token="other-token"
          currentUserId="other-user"
          thread={{ ...props.thread, id: 'other-chat' }}
        />,
      ),
    );
    await act(async () => uploaded(dto('old-chat')));

    expect(props.onSend).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
  });

  it('leaves a failed submitted photo to the original optimistic message retry', async () => {
    jest
      .spyOn(stationMediaPicker, 'takeChatPhoto')
      .mockResolvedValueOnce(photo);
    jest.mocked(uploadChatImage).mockResolvedValueOnce(dto('in-message'));
    props.onSend.mockResolvedValueOnce(false);
    await act(async () => composer().props.onComposerTool('拍摄'));
    expect(review().props.sendError).toContain('未确认发送');

    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview
          {...props}
          thread={{
            ...props.thread,
            messages: [
              {
                id: 'local-failed',
                threadId: props.thread.id,
                senderName: props.currentUserName,
                senderType: 'user',
                content: '',
                localStatus: 'failed',
                metadata: { attachmentIds: ['in-message'] },
              },
            ],
          }}
        />,
      ),
    );

    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    expect(props.onSend).toHaveBeenCalledTimes(1);
    expect(uploadChatImage).toHaveBeenCalledTimes(1);
  });
});

describe('Agent composer attachment preparation', () => {
  const draft = '保留文字草稿，使用已选照片';
  const photo = {
    kind: 'station-photo' as const,
    id: 'photo-1',
    title: '选中的照片',
  };
  const quote = {
    id: 'previous-reply',
    threadId: 'agent-chat',
    senderType: 'agent' as const,
    senderName: 'Agent',
    content: '上一条消息',
  };
  let renderer: ReactTestRenderer;
  const composer = () => renderer.root.findByType(ChatComposer);

  async function mountAgentChat(
    onPrepareComposerTool: NonNullable<
      React.ComponentProps<typeof ChatScreen>['onPrepareComposerTool']
    >,
  ) {
    const props = {
      token: 'agent-token',
      currentUserId: 'agent-account',
      currentUserName: 'A',
      palette: palettes.light,
      language: 'zh' as const,
      thread: {
        id: quote.threadId,
        title: '妙讯管家',
        kind: 'agent',
        agentId: 'miaoxun-butler',
        avatarText: '管',
        pinned: false,
        lastContent: '',
        unreadCount: 0,
        messages: [quote],
      } satisfies ChatThread,
      initialReplyToMessageId: quote.id,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(async () => true),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
      onPreserveDraftForAccess: jest.fn(),
      onPrepareComposerTool,
    };
    await act(async () => {
      renderer = create(<ChatScreenWithAttachmentReview {...props} />);
    });
    await act(async () => composer().props.onChangeDraft(draft));
    return props;
  }

  afterEach(async () => {
    if (renderer) await act(async () => renderer.unmount());
  });

  it('waits for the selected photo before letting the draft and quote send', async () => {
    let resolve!: (reference: typeof photo) => void;
    const prepare = jest.fn(
      () =>
        new Promise<typeof photo>(done => {
          resolve = done;
        }),
    );
    const props = await mountAgentChat(prepare);
    await act(async () => {
      composer().props.onComposerTool('相册');
      composer().props.onComposerTool('拍摄');
      composer().props.onSend();
    });
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(props.onSend).not.toHaveBeenCalled();
    expect(composer().props.isSending).toBe(true);
    expect(
      renderer.root.findByProps({ testID: 'chat-agent-source-progress' }),
    ).toBeDefined();

    await act(async () => resolve(photo));
    expect(composer().props.isSending).toBe(false);
    expect(composer().props.contextRefs).toEqual([photo]);
    await act(async () => composer().props.onSend());
    expect(props.onSend).toHaveBeenCalledWith(
      draft,
      undefined,
      quote.id,
      [photo],
      ...Array(7).fill(undefined),
    );
  });

  it('keeps the draft after cancellation and accepts a location-only result on retry', async () => {
    const prepare = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('暂时无法定位'))
      .mockResolvedValueOnce({ draftText: '位置：测试地区' });
    const props = await mountAgentChat(prepare);
    await act(async () => composer().props.onComposerTool('位置'));
    expect(composer().props.draft).toBe(draft);
    expect(props.onActionError).not.toHaveBeenCalled();
    expect(composer().props.isSending).toBe(false);
    await act(async () => composer().props.onComposerTool('位置'));
    expect(props.onActionError).toHaveBeenCalledWith('暂时无法定位');
    expect(composer().props.draft).toBe(draft);
    await act(async () => composer().props.onComposerTool('位置'));
    expect(composer().props.draft).toBe(`${draft}\n位置：测试地区`);
    expect(composer().props.contextRefs).toEqual([]);
    expect(composer().props.replyTarget?.id).toBe(quote.id);
    expect(props.onActionError).toHaveBeenCalledTimes(1);
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('preserves the ready draft and ignores a pending source after leaving the chat', async () => {
    let resolve!: (reference: typeof photo) => void;
    const prepare = jest
      .fn()
      .mockResolvedValueOnce(photo)
      .mockImplementationOnce(
        () =>
          new Promise<typeof photo>(done => {
            resolve = done;
          }),
      );
    const props = await mountAgentChat(prepare);
    await act(async () => composer().props.onComposerTool('相册'));
    await act(async () => composer().props.onComposerTool('拍摄'));
    const back = renderer.root
      .findAllByProps({ accessibilityLabel: '返回' })
      .find(node => typeof node.props.onPress === 'function')!;
    await act(async () => back.props.onPress());
    expect(props.onBack).toHaveBeenCalledTimes(1);
    expect(props.onPreserveDraftForAccess).toHaveBeenCalledWith({
      text: draft,
      references: [photo],
      replyTarget: expect.objectContaining({ id: quote.id }),
    });
    await act(async () => resolve({ ...photo, id: 'late' }));
    expect(composer().props.contextRefs).toEqual([photo]);
    expect(props.onActionError).not.toHaveBeenCalled();
  });
});

describe('ordinary chat photo selection', () => {
  const photos = [1, 2].map(index => ({
    uri: `file:///photo-${index}.jpg`,
    originalFilename: `photo-${index}.jpg`,
    kind: 'image' as const,
    mimeType: 'image/jpeg',
    byteSize: 10,
    chatAlbumKey: `album-${index}`,
    width: 100,
    height: 200,
  }));
  const onSend = jest.fn(async (..._args: unknown[]) => true);
  const chatProps = {
    token: 'photo-token',
    currentUserId: 'photo-user',
    currentUserName: 'A',
    palette: palettes.light,
    language: 'zh' as const,
    thread: {
      id: 'photo-thread',
      title: 'A',
      kind: 'direct',
      avatarText: 'A',
      pinned: false,
      lastContent: '',
      unreadCount: 0,
      messages: [],
    } satisfies ChatThread,
    agents: [],
    renderUserAvatar: () => <View />,
    onBack: jest.fn(),
    onSend,
    onDeleteMessage: jest.fn(),
    onRecallMessage: jest.fn(),
    onSetMuted: jest.fn(async () => undefined),
    onActionError: jest.fn(),
  };
  let renderer: ReactTestRenderer;
  const review = () => renderer.root.findByType(ChatAttachmentReview);
  const composer = () => renderer.root.findByType(ChatComposer);

  beforeEach(async () => {
    jest.clearAllMocks();
    jest
      .mocked(uploadChatImage)
      .mockImplementation(async args => dto(args.idempotencyKey));
    await act(async () => {
      renderer = create(<ChatScreenWithAttachmentReview {...chatProps} />);
    });
  });

  afterEach(async () => {
    await act(async () => renderer.unmount());
    jest.restoreAllMocks();
  });

  const album = () => renderer.root.findByType(ChatPhotoAlbum);
  const sendPhotos = (
    selection: Parameters<
      React.ComponentProps<typeof ChatPhotoAlbum>['onSend']
    >[0] = photos,
  ) =>
    act(async () => {
      expect(album().props.onSend(selection)).toBe(true);
    });

  it('does not write or clear the draft on album cancellation', async () => {
    act(() => composer().props.onChangeDraft('保留文字'));
    await act(async () => composer().props.onComposerTool('相册'));
    await act(async () => album().props.onClose());
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    expect(composer().props.draft).toBe('保留文字');
    expect(uploadChatImage).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('uploads only the confirmed selection and sends once without opening another preview', async () => {
    let firstUploaded!: (value: ChatAttachmentDTO) => void;
    jest
      .mocked(uploadChatImage)
      .mockReturnValueOnce(new Promise(resolve => (firstUploaded = resolve)))
      .mockResolvedValueOnce(dto('second'));
    act(() => composer().props.onChangeDraft('保留聊天草稿'));
    await act(async () => {
      composer().props.onComposerTool('相册');
      composer().props.onComposerTool('相册');
    });
    expect(renderer.root.findAllByType(ChatPhotoAlbum)).toHaveLength(1);
    expect(
      renderer.root.findByProps({ testID: 'stack-screen-ChatPhotoAlbum' }),
    ).toBeDefined();
    expect(album().props.limit).toBe(6);
    expect(uploadChatImage).not.toHaveBeenCalled();
    await sendPhotos();
    expect(
      renderer.root.findAllByProps({ testID: 'stack-screen-ChatPhotoAlbum' }),
    ).toHaveLength(0);
    expect(uploadChatImage).toHaveBeenCalledTimes(2);
    expect(onSend).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: 'chat-photo-send-progress' }),
    ).not.toHaveLength(0);
    await act(async () => firstUploaded(dto('first')));
    expect(releaseChatAlbumPhoto).toHaveBeenCalledTimes(2);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0].slice(0, 3)).toEqual(['', undefined, null]);
    expect(onSend.mock.calls[0][9]).toEqual(['first', 'second']);
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    expect(composer().props.draft).toBe('保留聊天草稿');
  });

  it('retries only a failed upload and submits the confirmed group of photos once', async () => {
    const upload = jest.mocked(uploadChatImage);
    upload.mockRejectedValueOnce(new Error('图片上传失败'));
    act(() => composer().props.onChangeDraft('保留聊天草稿'));
    await act(async () => composer().props.onComposerTool('相册'));
    await sendPhotos();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(
      review().props.items.map((item: { status: string }) => item.status),
    ).toEqual(['failed', 'ready']);
    expect(onSend).not.toHaveBeenCalled();
    await act(async () => review().props.onSend());
    expect(upload).toHaveBeenCalledTimes(3);
    expect(upload.mock.calls[2][0].idempotencyKey).toBe(
      upload.mock.calls[0][0].idempotencyKey,
    );
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0].slice(0, 3)).toEqual(['', undefined, null]);
    expect(composer().props.draft).toBe('保留聊天草稿');
    expect(onSend.mock.calls[0][9]).toEqual(
      upload.mock.calls.slice(0, 2).map(([args]) => args.idempotencyKey),
    );
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
  });

  it('preserves original mode, bytes and the upload key when a photo is retried', async () => {
    await act(async () => {
      renderer.update(
        <ChatScreenWithAttachmentReview
          {...chatProps}
          chatOriginalImageEnabled
        />,
      );
    });
    const upload = jest.mocked(uploadChatImage);
    upload.mockRejectedValueOnce(new Error('offline'));
    await act(async () => composer().props.onComposerTool('相册'));
    expect(album().props.originalEnabled).toBe(true);
    await sendPhotos([{ ...photos[0], imageMode: 'original' }]);
    expect(onSend).not.toHaveBeenCalled();
    await act(async () => review().props.onSend());
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[0][0]).toMatchObject({
      originalByteSize: photos[0].byteSize,
    });
    expect(upload.mock.calls[1][0]).toEqual(upload.mock.calls[0][0]);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('keeps a later gallery selection in an existing failure review', async () => {
    jest.mocked(uploadChatImage).mockRejectedValueOnce(new Error('offline'));
    await act(async () => composer().props.onComposerTool('相册'));
    await sendPhotos([photos[0]]);
    expect(review().props.items).toHaveLength(1);
    await act(async () => review().props.onChooseMore());
    expect(album().props.limit).toBe(5);
    expect(album().props.embeddedBack).toBeDefined();
    expect(
      renderer.root.findAllByProps({ testID: 'stack-screen-ChatPhotoAlbum' }),
    ).toHaveLength(0);
    await sendPhotos([photos[1]]);
    expect(
      review().props.items.map((item: { localUri: string }) => item.localUri),
    ).toEqual(photos.map(item => item.uri));
    expect(uploadChatImage).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not send a late upload after the source group becomes read only', async () => {
    const groupThread = {
      ...chatProps.thread,
      kind: 'group',
      groupId: 'allowed-group',
      groupMembershipStatus: 'active' as const,
    };
    let finishUpload!: (value: ChatAttachmentDTO) => void;
    jest
      .mocked(uploadChatImage)
      .mockReturnValueOnce(new Promise(resolve => (finishUpload = resolve)));
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview {...chatProps} thread={groupThread} />,
      ),
    );
    await act(async () => composer().props.onComposerTool('相册'));
    await sendPhotos();
    expect(uploadChatImage).toHaveBeenCalledTimes(2);
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview
          {...chatProps}
          thread={{ ...groupThread, groupMembershipStatus: 'left' }}
        />,
      ),
    );
    await act(async () => finishUpload(dto('no-longer-member')));
    expect(onSend).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: 'chat-photo-send-progress' }),
    ).toHaveLength(0);
  });

  it('hands a failed submitted gallery message to its existing optimistic retry', async () => {
    onSend.mockResolvedValueOnce(false);
    await act(async () => composer().props.onComposerTool('相册'));
    await sendPhotos();
    const ids = onSend.mock.calls[0][9] as string[];
    await act(async () =>
      renderer.update(
        <ChatScreenWithAttachmentReview
          {...chatProps}
          thread={{
            ...chatProps.thread,
            messages: [
              {
                id: 'local-failed-gallery',
                threadId: chatProps.thread.id,
                senderName: 'A',
                senderType: 'user',
                content: '',
                localStatus: 'failed',
                metadata: { attachmentIds: ids },
              },
            ],
          }}
        />,
      ),
    );
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(uploadChatImage).toHaveBeenCalledTimes(2);
  });
});

describe('ordinary chat video and file preview', () => {
  const peerMessage = {
    id: 'message-1',
    threadId: 'media-thread',
    senderName: 'Friend',
    senderType: 'user' as const,
    content: 'reply source',
  };
  const thread = {
    id: peerMessage.threadId,
    title: 'Friend',
    kind: 'direct',
    avatarText: 'F',
    pinned: false,
    lastContent: '',
    unreadCount: 0,
    messages: [peerMessage],
  } satisfies ChatThread;
  const file = {
    uri: 'file:///chat-document',
    originalFilename: 'notes.txt',
    mimeType: 'text/plain',
    byteSize: 42,
    idempotencyKey: 'stable-file',
  };
  const video = {
    ...file,
    uri: 'file:///chat-video',
    originalFilename: 'clip.mp4',
    mimeType: 'video/mp4',
    idempotencyKey: 'stable-video',
  };
  const props = {
    token: 'media-token',
    currentUserId: 'media-account',
    currentUserName: 'Me',
    palette: palettes.light,
    language: 'zh' as const,
    thread,
    agents: [],
    renderUserAvatar: () => <View />,
    onBack: jest.fn(),
    onSend: jest.fn(),
    onDeleteMessage: jest.fn(),
    onRecallMessage: jest.fn(),
    onSetMuted: jest.fn(async () => undefined),
    onActionError: jest.fn(),
    chatVideoEnabled: true,
    initialReplyToMessageId: peerMessage.id,
  };
  let renderer: ReactTestRenderer;
  const composer = () => renderer.root.findByType(ChatComposer);
  const review = () => renderer.root.findByType(ChatAttachmentReview);
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.mocked(pickStationFile).mockResolvedValueOnce(file);
    jest.mocked(pickChatVideo).mockResolvedValueOnce(video);
    await act(async () => {
      renderer = create(<ChatScreenWithAttachmentReview {...props} />);
    });
    await act(async () => composer().props.onChangeDraft('file caption'));
  });
  afterEach(async () => {
    await act(async () => renderer.unmount());
    jest.mocked(pickStationFile).mockReset();
    jest.mocked(pickChatVideo).mockReset();
  });

  it.each([
    ['文件', file],
    ['视频', video],
  ] as const)(
    'opens %s preview locally and releases the native copy on cancel',
    async (tool, nativeCopy) => {
      await act(async () => composer().props.onComposerTool(tool));
      expect(review().props).toMatchObject({
        draft: 'file caption',
        replyName: 'Friend',
        items: [
          expect.objectContaining({
            filename: nativeCopy.originalFilename,
            status: 'local',
          }),
        ],
      });
      await act(async () => review().props.onClose());
      expect(releaseStationFile).toHaveBeenCalledWith(nativeCopy);
      expect(uploadChatFile).not.toHaveBeenCalled();
      expect(uploadChatVideo).not.toHaveBeenCalled();
      expect(props.onSend).not.toHaveBeenCalled();
      expect(composer().props.draft).toBe('file caption');
      expect(composer().props.replyTarget?.id).toBe(peerMessage.id);
    },
  );

  it('blocks a stale keyboard submission and retains caption and reply through upload failure', async () => {
    const oldSend = composer().props.onSend;
    jest
      .mocked(uploadChatFile)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(dto('attachment-1', 'file'));
    props.onSend.mockResolvedValueOnce(true);
    await act(async () => composer().props.onComposerTool('文件'));
    const visibleSend = composer().props.onSend;
    await act(async () => oldSend(undefined, 'queued input'));
    await act(async () => visibleSend(undefined, 'underlying input'));
    expect(props.onSend).not.toHaveBeenCalled();

    await act(async () => review().props.onSend());
    expect(review().props.items[0].status).toBe('failed');
    expect(review().props.draft).toBe('file caption');
    expect(composer().props.replyTarget?.id).toBe(peerMessage.id);
    expect(props.onSend).not.toHaveBeenCalled();

    await act(async () => review().props.onSend());
    expect(uploadChatFile).toHaveBeenCalledTimes(2);
    expect(uploadChatFile).toHaveBeenLastCalledWith(
      expect.objectContaining({ idempotencyKey: 'stable-file' }),
    );
    expect(props.onSend.mock.calls[0].slice(0, 3)).toEqual([
      'file caption',
      undefined,
      peerMessage.id,
    ]);
    expect(props.onSend.mock.calls[0][9]).toEqual(['attachment-1']);
    expect(composer().props.draft).toBe('');
    expect(composer().props.replyTarget).toBeNull();
  });

  it('retries only failed photos and preserves selected order, photo caption, and reply', async () => {
    const photos = ['first', 'second', 'third'].map(name => ({
      kind: 'image' as const,
      uri: `file:///${name}.jpg`,
      originalFilename: `${name}.jpg`,
      mimeType: 'image/jpeg',
      byteSize: 60,
      width: 100,
      height: 100,
    }));
    jest
      .spyOn(stationMediaPicker, 'takeChatPhoto')
      .mockResolvedValueOnce(photos[0])
      .mockResolvedValueOnce(photos[1])
      .mockResolvedValueOnce(photos[2]);
    const upload = jest.mocked(uploadChatImage);
    upload
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(dto('first'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(dto('third'))
      .mockResolvedValueOnce(dto('second'));
    props.onSend.mockResolvedValueOnce(true);
    await act(async () => composer().props.onComposerTool('拍摄'));
    await act(async () => review().props.onChooseMore());
    await act(async () => review().props.onChooseMore());
    act(() => {
      review().props.onChangePhotoCaption('照片说明');
      review().props.onTogglePhotoReply();
    });
    await act(async () => review().props.onSend());
    expect(
      review().props.items.map((item: ChatAttachmentDraft) => item.status),
    ).toEqual(['ready', 'failed', 'ready']);
    expect(review().props.photoCaption).toBe('照片说明');
    expect(review().props.photoReplySelected).toBe(true);
    expect(props.onSend).not.toHaveBeenCalled();
    await act(async () => review().props.onSend());
    expect(upload).toHaveBeenCalledTimes(5);
    expect(upload.mock.calls[1]).toEqual(upload.mock.calls[0]);
    expect(upload.mock.calls[4]).toEqual(upload.mock.calls[2]);
    expect(props.onSend).toHaveBeenCalledTimes(1);
    expect(props.onSend.mock.calls[0].slice(0, 3)).toEqual([
      '照片说明',
      undefined,
      peerMessage.id,
    ]);
    expect(props.onSend.mock.calls[0][9]).toEqual(['first', 'second', 'third']);
    expect(composer().props.draft).toBe('file caption');
    expect(composer().props.replyTarget?.id).toBe(peerMessage.id);
  });

  it.each(['相册', '拍摄'] as const)(
    'keeps an existing text reply draft separate when sending from %s',
    async tool => {
      const photo = {
        kind: 'image' as const,
        uri: 'file:///selected-photo.jpg',
        originalFilename: 'selected-photo.jpg',
        mimeType: 'image/jpeg',
        byteSize: 60,
        width: 100,
        height: 100,
      };
      if (tool === '拍摄') {
        jest
          .spyOn(stationMediaPicker, 'takeChatPhoto')
          .mockResolvedValueOnce(photo);
      }
      jest
        .mocked(uploadChatImage)
        .mockResolvedValueOnce(dto('photo-attachment'));
      props.onSend.mockResolvedValueOnce(true);
      await act(async () => composer().props.onComposerTool(tool));
      if (tool === '相册') {
        await act(async () => {
          expect(
            renderer.root
              .findByType(ChatPhotoAlbum)
              .props.onSend([{ ...photo, chatAlbumKey: 'album-photo' }]),
          ).toBe(true);
        });
      }
      expect(props.onSend.mock.calls[0].slice(0, 3)).toEqual([
        '',
        undefined,
        null,
      ]);
      expect(props.onSend.mock.calls[0][9]).toEqual(['photo-attachment']);
      expect(composer().props.draft).toBe('file caption');
      expect(composer().props.replyTarget?.id).toBe(peerMessage.id);
      expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    },
  );
});

describe('chat attachment drafts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(uploadChatImage)
      .mockImplementation(async args => dto(args.idempotencyKey));
    jest
      .mocked(uploadChatFile)
      .mockImplementation(async args => dto(args.idempotencyKey, 'file'));
  });

  it('opens the attachment preview as a full page and follows Reduce Motion', () => {
    const { view } = attachmentReviewRoute();
    const review = (reduceMotion: boolean) =>
      view({
        items: [],
        draft: '',
        palette: palettes.light,
        language: 'zh',
        busy: false,
        sendBlockReason: '',
        reduceMotion,
        onClose: jest.fn(),
        onRemove: jest.fn(),
        onSend: jest.fn(),
      });
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(review(true));
    });
    const screen = () =>
      renderer.root.findByProps({
        testID: 'stack-screen-ChatAttachmentReview',
      });
    expect(screen().props.screenOptions.animation).toBe('none');
    expect(screen().findAllByType(Modal)).toHaveLength(0);
    act(() => renderer.update(review(false)));
    expect(screen().props.screenOptions.presentation).toBe('fullScreenModal');
    expect(screen().props.screenOptions.animation).toBe('fade');
    act(() => renderer.unmount());
  });

  it('keeps the attachment footer above the Android keyboard and handles Back before closing', () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    const keyboardCallbacks = new Map<
      KeyboardEventName,
      (event: KeyboardEvent) => void
    >();
    const listen = jest
      .spyOn(Keyboard, 'addListener')
      .mockImplementation((event, callback) => {
        keyboardCallbacks.set(event, callback);
        return { remove: jest.fn() } as unknown as ReturnType<
          typeof Keyboard.addListener
        >;
      });
    const dismiss = jest
      .spyOn(Keyboard, 'dismiss')
      .mockImplementation(() => {});
    const onClose = jest.fn();
    const { navigation, view } = attachmentReviewRoute();
    let renderer: ReactTestRenderer | undefined;
    try {
      act(() => {
        renderer = create(
          view({
            items: [],
            draft: '',
            palette: palettes.light,
            language: 'zh',
            busy: false,
            sendBlockReason: '',
            photoSelection: true,
            reduceMotion: true,
            onClose,
            onRemove: jest.fn(),
            onSend: jest.fn(),
          }),
        );
      });
      const frame = () =>
        renderer!.root.findByProps({
          testID: 'chat-attachment-keyboard-frame',
        });
      frame().instance.measureInWindow.mockImplementation(
        (
          callback: (
            x: number,
            y: number,
            width: number,
            height: number,
          ) => void,
        ) => callback(0, 20, 360, 800),
      );
      const keyboardEvent: KeyboardEvent = {
        duration: 0,
        easing: 'keyboard',
        endCoordinates: { screenY: 560, screenX: 0, width: 360, height: 280 },
      };
      const back = () => navigation.goBack();
      const padding = () =>
        StyleSheet.flatten(frame().props.style).paddingBottom;
      act(() => keyboardCallbacks.get('keyboardDidShow')?.(keyboardEvent));
      expect(padding()).toBe(260);
      act(back);
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
      expect(navigation.getCurrentRoute()?.name).toBe('ChatAttachmentReview');
      act(() => keyboardCallbacks.get('keyboardDidHide')?.(keyboardEvent));
      expect(padding()).toBeUndefined();
      act(back);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(navigation.getCurrentRoute()?.name).toBe('Chat');
    } finally {
      act(() => renderer?.unmount());
      listen.mockRestore();
      dismiss.mockRestore();
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: originalOS,
      });
    }
  });

  it('keeps photo captions and reply opt-in in the review layer', () => {
    const onChangePhotoCaption = jest.fn();
    const onTogglePhotoReply = jest.fn();
    const onChooseMore = jest.fn();
    const dismiss = jest
      .spyOn(Keyboard, 'dismiss')
      .mockImplementation(() => {});
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <ChatAttachmentReview
          items={[]}
          draft="earlier chat draft"
          replyName="朋友"
          palette={palettes.light}
          language="zh"
          busy={false}
          sendBlockReason=""
          reduceMotion
          photoSelection
          photoCaption="照片说明"
          onChangePhotoCaption={onChangePhotoCaption}
          onTogglePhotoReply={onTogglePhotoReply}
          chooseMoreLabel="继续选择"
          onChooseMore={onChooseMore}
          onClose={jest.fn()}
          onRemove={jest.fn()}
          onSend={jest.fn()}
        />,
      );
    });
    const caption = renderer.root
      .findAllByProps({ testID: 'chat-photo-caption' })
      .find(node => typeof node.props.onChangeText === 'function')!;
    const includeReply = renderer.root
      .findAllByProps({ testID: 'chat-photo-include-reply' })
      .find(node => typeof node.props.onPress === 'function')!;
    expect(caption.props.value).toBe('照片说明');
    expect(caption.props.maxLength).toBe(1000);
    expect(includeReply.props.accessibilityState).toMatchObject({
      checked: false,
    });
    expect(
      renderer.root.findAllByProps({ children: 'earlier chat draft' }),
    ).toHaveLength(0);
    act(() => {
      caption.props.onChangeText('更新说明');
      includeReply.props.onPress();
    });
    expect(onChangePhotoCaption).toHaveBeenCalledWith('更新说明');
    expect(onTogglePhotoReply).toHaveBeenCalledTimes(1);
    act(() => {
      renderer.root
        .findAllByProps({ testID: 'chat-attachment-review-choose' })
        .find(node => typeof node.props.onPress === 'function')!
        .props.onPress();
    });
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onChooseMore).toHaveBeenCalledTimes(1);
    expect(dismiss.mock.invocationCallOrder[0]).toBeLessThan(
      onChooseMore.mock.invocationCallOrder[0],
    );
    dismiss.mockRestore();
    act(() => renderer.unmount());
  });

  it('waits for the Android local video dialog to dismiss before removing the player for a call', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    const call = {};
    let renderer: ReactTestRenderer | undefined;
    try {
      act(() => {
        renderer = create(
          <ChatAttachmentReview
            items={[
              {
                clientKey: 'video',
                idempotencyKey: 'video',
                kind: 'video',
                filename: 'review.mp4',
                mimeType: 'video/mp4',
                localUri: 'file:///review.mp4',
                status: 'local',
                byteSize: 100,
              },
            ]}
            draft=""
            palette={palettes.light}
            language="en"
            busy={false}
            sendBlockReason=""
            reduceMotion
            onClose={jest.fn()}
            onRemove={jest.fn()}
            onSend={jest.fn()}
          />,
        );
      });
      const tile = renderer!.root
        .findAllByProps({ accessibilityRole: 'button' })
        .find(
          node =>
            node.findAllByProps({ children: 'Preview video' }).length &&
            typeof node.props.onPress === 'function',
        )!;
      act(() => tile.props.onPress());
      const player = renderer!.root
        .findAllByProps({ testID: 'native-video' })
        .find(node => typeof node.props.pause === 'function')!;
      act(() => player.props.onFullscreenPlayerWillPresent());
      act(() => reserveVoiceCallResources(call));
      expect(player.props.pause).toHaveBeenCalledTimes(1);
      expect(player.props.dismissFullscreenPlayer).toHaveBeenCalledTimes(1);
      expect(
        renderer!.root.findAllByProps({ testID: 'native-video' }).length,
      ).toBeGreaterThan(0);
      act(() => player.props.onFullscreenPlayerDidDismiss());
      expect(
        renderer!.root.findAllByProps({ testID: 'native-video' }),
      ).toHaveLength(0);
    } finally {
      act(() => renderer?.unmount());
      act(() => releaseVoiceCallResources(call));
      platform.restore();
    }
  });

  it('keeps a large photo preview in the same sequence when tapping, swiping or removing a photo', () => {
    const photos = ['first', 'second', 'third', 'fourth', 'fifth'].map(
      (key): ChatAttachmentDraft => ({
        clientKey: key,
        idempotencyKey: key,
        kind: 'image',
        filename: key + '.jpg',
        mimeType: 'image/jpeg',
        localUri: 'file:///' + key + '.jpg',
        status: 'local',
        byteSize: 100,
      }),
    );
    const onRemove = jest.fn();
    const view = (items: ChatAttachmentDraft[]) => (
      <ChatAttachmentReview
        items={items}
        draft=""
        palette={palettes.light}
        language="zh"
        busy={false}
        sendBlockReason=""
        reduceMotion
        photoSelection
        onClose={jest.fn()}
        onRemove={onRemove}
        onSend={jest.fn()}
      />
    );
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(view(photos));
    });
    const control = (testID: string, event: string) =>
      renderer.root.find(
        node =>
          node.props.testID === testID &&
          typeof node.props[event] === 'function',
      );
    const remove = (file: string) =>
      renderer.root.findByProps({ accessibilityLabel: '移除' + file + '.jpg' });
    act(() =>
      control('chat-photo-viewport', 'onLayout').props.onLayout({
        nativeEvent: { layout: { width: 300 } },
      }),
    );
    expect(remove('first')).toBeDefined();
    const previews = () =>
      renderer.root
        .findAllByType(Image)
        .filter(node => node.props.testID === 'chat-photo-preview')
        .map(node => node.props.source.uri);
    expect(previews()).toEqual(['file:///first.jpg', 'file:///second.jpg']);
    act(() =>
      control('chat-photo-carousel', 'onScroll').props.onScroll({
        nativeEvent: { contentOffset: { x: 290 } },
      }),
    );
    expect(previews()).toEqual([
      'file:///first.jpg',
      'file:///second.jpg',
      'file:///third.jpg',
    ]);
    act(() =>
      control(
        'chat-photo-carousel',
        'onMomentumScrollEnd',
      ).props.onMomentumScrollEnd({
        nativeEvent: { contentOffset: { x: 300 } },
      }),
    );
    expect(remove('second')).toBeDefined();
    expect(previews()).toHaveLength(3);
    act(() => remove('second').props.onPress());
    expect(onRemove).toHaveBeenLastCalledWith('second');
    act(() => renderer.update(view([photos[0], photos[2]])));
    expect(remove('third')).toBeDefined();
    const firstThumbnail = renderer.root.find(
      node =>
        node.props.testID === 'chat-photo-thumbnail' &&
        node.props.accessibilityLabel === '照片 1，first.jpg' &&
        typeof node.props.onPress === 'function',
    );
    act(() => firstThumbnail.props.onPress());
    expect(remove('first')).toBeDefined();
    act(() => renderer.unmount());
  });

  it.each([
    ['ready', undefined, false],
    ['uploading', '附件仍在上传，请稍候。', true],
    ['failed', '附件上传失败，请重试或移除。', true],
  ] as const)(
    'shows attachment-only Send in More for %s attachments with correct disabled state',
    (status, reason, disabled) => {
      let renderer!: ReactTestRenderer;
      act(() => {
        renderer = create(
          <ChatComposer
            palette={palettes.light}
            language="zh"
            threadTitle="朋友"
            draft=""
            isSending={false}
            isRecognizingSpeech={false}
            replyTarget={null}
            attachments={[
              {
                clientKey: 'attachment-1',
                kind: 'file',
                filename: 'notes.txt',
                mimeType: 'text/plain',
                byteSize: 10,
                idempotencyKey: 'key-1',
                status,
              },
            ]}
            attachmentBlockReason={reason || ''}
            onChangeDraft={jest.fn()}
            onClearReplyTarget={jest.fn()}
            onFocusInput={jest.fn()}
            onSend={jest.fn()}
          />,
        );
      });
      expect(
        renderer.root.findAllByProps({ accessibilityLabel: '发送消息' }),
      ).toHaveLength(0);
      act(() =>
        renderer.root
          .findByProps({ accessibilityLabel: '更多功能' })
          .props.onPress(),
      );
      const send = renderer.root.findByProps({
        accessibilityLabel: '发送消息',
      });
      expect(send.props.disabled).toBe(disabled);
      act(() => renderer.unmount());
    },
  );

  it('opens attachment-only Send from More and only sends a ready attachment', () => {
    for (const status of ['ready', 'uploading', 'failed'] as const) {
      const onSend = jest.fn();
      let renderer!: ReactTestRenderer;
      act(() => {
        renderer = create(
          <ChatComposer
            palette={palettes.light}
            language="zh"
            threadTitle="朋友"
            draft=""
            isSending={false}
            isRecognizingSpeech={false}
            replyTarget={null}
            attachments={[
              {
                clientKey: 'attachment-1',
                kind: 'image',
                filename: 'photo.jpg',
                mimeType: 'image/jpeg',
                byteSize: 10,
                idempotencyKey: 'key-1',
                status,
              },
            ]}
            attachmentBlockReason={
              status === 'uploading'
                ? '附件仍在上传，请稍候。'
                : status === 'failed'
                ? '附件上传失败，请重试或移除。'
                : ''
            }
            onChangeDraft={jest.fn()}
            onClearReplyTarget={jest.fn()}
            onFocusInput={jest.fn()}
            onSend={onSend}
          />,
        );
      });
      act(() =>
        renderer.root
          .findByProps({ accessibilityLabel: '更多功能' })
          .props.onPress(),
      );
      const send = renderer.root.findByProps({
        accessibilityLabel: '发送消息',
      });
      expect(send.props.disabled).toBe(status !== 'ready');
      act(() => send.props.onPress());
      expect(onSend).toHaveBeenCalledTimes(status === 'ready' ? 1 : 0);
      act(() => renderer.unmount());
    }
  });

  it('removes only the submitted attachment snapshot after a later item is added', async () => {
    const renderer = await mount();
    const appendPhoto = (name: string) => {
      const staged = latest.stageImages([
        {
          uri: `file://${name}.jpg`,
          originalFilename: `${name}.jpg`,
          mimeType: 'image/jpeg',
          byteSize: 10,
        },
      ]);
      return latest.uploadSelectedAttachments(
        staged.map(item => item.clientKey),
      );
    };
    await act(async () => {
      await appendPhoto('first');
    });
    const submittedKeys = latest.items.map(item => item.clientKey);
    await act(async () => {
      await appendPhoto('second');
    });
    const retainedId = latest.items[1].id;

    await act(async () => latest.removeMany(submittedKeys));
    expect(latest.items.map(item => item.id)).toEqual([retainedId]);
    await act(async () => renderer.unmount());
  });

  it('keeps no more than six selected images and asks the picker for remaining slots', async () => {
    const renderer = await mount();
    const picks = Array.from({ length: 7 }, (_, index) => ({
      uri: `file://${index}`,
      originalFilename: `${index}.jpg`,
      mimeType: 'image/jpeg',
      byteSize: 10,
    }));
    await act(async () => {
      const staged = latest.stageImages(picks);
      await latest.uploadSelectedAttachments(
        staged.map(item => item.clientKey),
      );
    });
    expect(latest.items).toHaveLength(6);
    expect(latest.remainingSlots).toBe(0);
    await act(async () => {
      expect(latest.stageImages([picks[6]])).toEqual([]);
    });
    expect(uploadChatImage).toHaveBeenCalledTimes(6);
    await act(async () => renderer.unmount());
  });

  it('leaves drafts unchanged when the picker is cancelled and removes one item independently', async () => {
    const renderer = await mount();
    await act(async () => {
      expect(latest.stageImages([])).toEqual([]);
    });
    await act(async () => {
      latest.stageImages([
        {
          uri: 'file://1',
          originalFilename: '1.jpg',
          mimeType: 'image/jpeg',
          byteSize: 10,
        },
        {
          uri: 'file://2',
          originalFilename: '2.jpg',
          mimeType: 'image/jpeg',
          byteSize: 10,
        },
      ]);
    });
    const [first, second] = latest.items;
    await act(async () => {
      await latest.remove(first.clientKey);
    });
    expect(latest.items.map(item => item.clientKey)).toEqual([
      second.clientKey,
    ]);
    await act(async () => renderer.unmount());
  });

  it('retains a failed file and retries with the same idempotency key', async () => {
    jest
      .mocked(uploadChatFile)
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(async args => dto(args.idempotencyKey, 'file'));
    const renderer = await mount();
    const file = {
      uri: 'file://native',
      originalFilename: 'notes.txt',
      mimeType: 'text/plain',
      byteSize: 10,
      idempotencyKey: 'stable-key',
    };
    await act(async () => {
      const staged = await latest.stageFile(file);
      expect(uploadChatFile).not.toHaveBeenCalled();
      await latest.uploadSelectedAttachments([staged!.clientKey]);
    });
    expect(latest.items[0].status).toBe('failed');
    await act(async () => {
      await latest.uploadSelectedAttachments([latest.items[0].clientKey]);
    });
    expect(uploadChatFile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        idempotencyKey: 'stable-key',
        nativeKey: 'stable-key',
      }),
    );
    expect(latest.items[0].status).toBe('ready');
    await act(async () => renderer.unmount());
  });

  it('releases a file copy when its item is removed and surfaces cleanup errors', async () => {
    jest
      .mocked(releaseStationFile)
      .mockRejectedValueOnce(new Error('cleanup denied'));
    const renderer = await mount();
    await act(async () => {
      await latest.stageFile({
        uri: 'file://native',
        originalFilename: 'notes.txt',
        mimeType: 'text/plain',
        byteSize: 10,
        idempotencyKey: 'file-key',
      });
    });
    await act(async () => {
      await latest.remove(latest.items[0].clientKey);
    });
    expect(releaseStationFile).toHaveBeenCalled();
    expect(latest.cleanupError).toMatch(/cleanup denied/);
    await act(async () => renderer.unmount());
  });

  it('keeps the native cleanup identity when release fails after upload', async () => {
    jest
      .mocked(releaseStationFile)
      .mockRejectedValueOnce(new Error('cleanup denied'));
    const renderer = await mount();
    await act(async () => {
      const staged = await latest.stageFile({
        uri: 'file://native',
        originalFilename: 'notes.txt',
        mimeType: 'text/plain',
        byteSize: 10,
        idempotencyKey: 'cleanup-key',
      });
      await latest.uploadSelectedAttachments([staged!.clientKey]);
    });
    expect(latest.items[0].status).toBe('ready');
    expect(latest.items[0].nativeFile?.idempotencyKey).toBe('cleanup-key');
    await act(async () => {
      await latest.remove('cleanup-key');
    });
    expect(releaseStationFile).toHaveBeenCalledTimes(2);
    await act(async () => renderer.unmount());
  });

  it('drops late upload results when the thread scope changes', async () => {
    let resolveUpload!: (value: ChatAttachmentDTO) => void;
    jest.mocked(uploadChatImage).mockReturnValueOnce(
      new Promise(resolve => {
        resolveUpload = resolve;
      }),
    );
    const renderer = await mount();
    let upload!: Promise<unknown>;
    act(() => {
      const staged = latest.stageImages([
        {
          uri: 'file://1',
          originalFilename: '1.jpg',
          mimeType: 'image/jpeg',
          byteSize: 10,
        },
      ]);
      upload = latest.uploadSelectedAttachments(
        staged.map(item => item.clientKey),
      );
    });
    await act(async () => {
      renderer.update(<Harness threadId="thread-2" />);
    });
    await act(async () => {
      resolveUpload(dto('late-result'));
      await upload;
    });
    expect(latest.items).toHaveLength(0);
    await act(async () => renderer.unmount());
  });

  it('keeps drafts isolated between two mounted thread hooks', async () => {
    let first!: ReturnType<typeof useChatAttachments>;
    let second!: ReturnType<typeof useChatAttachments>;
    function Pair() {
      first = useChatAttachments({
        userId: 'user-1',
        threadId: 'thread-a',
        token: 'token-1',
        enabled: true,
      });
      second = useChatAttachments({
        userId: 'user-1',
        threadId: 'thread-b',
        token: 'token-1',
        enabled: true,
      });
      return null;
    }
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<Pair />);
    });
    await act(async () => {
      first.stageImages([
        {
          uri: 'file://a',
          originalFilename: 'a.jpg',
          mimeType: 'image/jpeg',
          byteSize: 10,
        },
      ]);
    });
    expect(first.items).toHaveLength(1);
    expect(second.items).toHaveLength(0);
    await act(async () => renderer.unmount());
  });
});
