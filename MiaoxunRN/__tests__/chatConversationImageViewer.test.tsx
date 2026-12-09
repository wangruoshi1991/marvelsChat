import React from 'react';
import { Alert, Platform, ScrollView } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ChatAttachmentPreviewHarness } from '../__fixtures__/chatAttachmentPreviewHarness';
import type { ChatAttachmentDTO } from '../src/models/api';
import { ChatAttachmentViewer } from '../src/features/messages/ChatAttachmentViewer';
import { ChatConversationImageViewer } from '../src/features/messages/ChatConversationImageViewer';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import {
  messageApi,
  type ChatImageHistoryGroup,
} from '../src/services/api/messageApi';
import { MiaoxunApiError } from '../src/services/api/http';
import * as chatMediaLibrary from '../src/services/chatMediaLibrary';
import { palettes } from '../src/shared/theme';
import type { ChatThread } from '../src/features/session/sessionTypes';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaProvider: View,
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});
jest.mock('../src/features/assist/AIAssistProvider', () => {
  const dismiss = jest.fn();
  return { useAIAssist: () => ({ isActive: false, dismiss }) };
});

function image(value: number): ChatAttachmentDTO {
  const id = `f26fd82c-a353-4871-a652-${String(value).padStart(12, '0')}`;
  return {
    id,
    kind: 'image',
    mimeType: 'image/jpeg',
    filename: `photo-${value}.jpg`,
    title: 'Photo',
    byteSize: 10,
    durationMs: null,
    downloadPath: `/api/chat-attachments/${id}/content`,
    data: {},
  };
}

const group = (
  messageId: string,
  ...images: ChatAttachmentDTO[]
): ChatImageHistoryGroup => ({ messageId, images });

const origin = {
  ...group('origin', image(2), image(3)),
  attachmentId: image(3).id,
};
const before = group('before', image(1));
const after = group('after', image(4));
const oldest = group('oldest', image(0));
const archived = {
  historyRevision: 1,
  items: [before, origin, after],
  olderCursor: null,
  newerCursor: null,
};

const props = {
  threadId: 'thread',
  historyRevision: 1,
  token: 'token',
  origin,
  language: 'en' as const,
  reduceMotion: true,
  isUnavailable: () => false,
  onClose: jest.fn(),
};

let tree: ReactTestRenderer | undefined;
const pager = () => tree!.root.findByType(ChatAttachmentViewer);
const nativePager = () =>
  tree!.root
    .findAllByType(ScrollView)
    .find(node => node.props.testID === 'chat-attachment-viewer-pager')!;
const viewerPhoto = () =>
  tree!.root.findByProps({ testID: 'chat-attachment-viewer-photo' });
const names = () =>
  pager().props.images.map((photo: { filename: string }) => photo.filename);

function delayOlderPhotos() {
  jest.spyOn(messageApi, 'imageHistoryAround').mockResolvedValue({
    ...archived,
    olderCursor: 'older-1',
  });
  let finish!: (
    page: Awaited<ReturnType<typeof messageApi.imageHistoryPage>>,
  ) => void;
  jest.spyOn(messageApi, 'imageHistoryPage').mockReturnValue(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  return () =>
    finish({ items: [oldest, before], nextCursor: null, historyRevision: 1 });
}

afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  jest.restoreAllMocks();
});

it('opens the tapped attachment, flips across messages and saves only the current photo', async () => {
  jest.spyOn(messageApi, 'imageHistoryAround').mockResolvedValue(archived);
  const save = jest
    .spyOn(chatMediaLibrary, 'saveChatImageToLibrary')
    .mockResolvedValue({ status: 'saved', attachmentId: image(4).id });
  const actions = jest
    .spyOn(Alert, 'alert')
    .mockImplementation(() => undefined);
  await act(async () => {
    tree = create(<ChatConversationImageViewer {...props} />);
  });
  expect(names()).toEqual([
    'photo-1.jpg',
    'photo-2.jpg',
    'photo-3.jpg',
    'photo-4.jpg',
  ]);
  expect(pager().props.index).toBe(2);
  await act(async () => pager().props.onSelect(3));
  expect(pager().props.index).toBe(3);
  const photo = pager().props.images[3];
  expect(pager().props.sourceFor(photo)).toEqual({
    uri: expect.stringContaining(photo.attachment.downloadPath),
    headers: { Authorization: 'Bearer token' },
    cache: 'reload',
  });
  await act(async () => pager().props.onActions());
  await act(async () => actions.mock.lastCall?.[2]?.[0].onPress?.());
  expect(save).toHaveBeenCalledWith({
    attachmentId: image(4).id,
    token: 'token',
  });
  expect(pager().props.notice).toBe('Image saved to your photo library.');
});

it('retries an older page with the same cursor and anchors the selected photo after prepending', async () => {
  jest.spyOn(messageApi, 'imageHistoryAround').mockResolvedValue({
    ...archived,
    olderCursor: 'older-1',
    newerCursor: 'newer-1',
  });
  const page = jest
    .spyOn(messageApi, 'imageHistoryPage')
    .mockImplementation(async (_thread, _token, direction) => {
      if (direction === 'newer')
        return { historyRevision: 1, items: [], nextCursor: null };
      throw new Error('offline');
    });
  await act(async () => {
    tree = create(<ChatConversationImageViewer {...props} />);
  });
  expect(page.mock.calls).toEqual([
    ['thread', 'token', 'older', 'older-1'],
    ['thread', 'token', 'newer', 'newer-1'],
  ]);
  expect(pager().props.index).toBe(2);
  expect(pager().props.hasMorePhotos).toBe(true);
  const retry = tree!.root
    .findAllByProps({ accessibilityRole: 'button' })
    .find(
      node =>
        node.props.children?.props?.children ===
        'Could not load older photos. Retry.',
    );
  expect(retry).toBeDefined();
  page.mockResolvedValueOnce({
    historyRevision: 1,
    items: [oldest],
    nextCursor: null,
  });
  await act(async () => retry?.props.onPress());
  expect(page.mock.lastCall).toEqual(['thread', 'token', 'older', 'older-1']);
  expect(names()[pager().props.index]).toBe('photo-3.jpg');
  expect(names()[0]).toBe('photo-0.jpg');
  expect(pager().props.index).toBe(3);
  expect(pager().props.hasMorePhotos).toBe(false);
});

it('hides a recalled off-window photo and a server-rejected opening photo', async () => {
  const around = jest
    .spyOn(messageApi, 'imageHistoryAround')
    .mockResolvedValueOnce(archived)
    .mockRejectedValueOnce(new MiaoxunApiError('gone', { status: 404 }));
  await act(async () => {
    tree = create(<ChatConversationImageViewer {...props} />);
  });
  await act(async () => pager().props.onSelect(3));
  await act(async () =>
    tree?.update(
      <ChatConversationImageViewer
        {...props}
        isUnavailable={id => id === 'after'}
      />,
    ),
  );
  expect(tree!.root.findAllByType(ChatAttachmentViewer)).toHaveLength(0);
  expect(
    tree!.root.findAllByProps({ testID: 'chat-image-history-unavailable' })
      .length,
  ).toBeGreaterThan(0);
  await act(async () =>
    tree?.update(<ChatConversationImageViewer key="reopened" {...props} />),
  );
  expect(around).toHaveBeenCalledTimes(2);
  expect(tree!.root.findAllByType(ChatAttachmentViewer)).toHaveLength(0);
});

it.each(['with momentum', 'without momentum'] as const)(
  'prepends older photos after the native pager settles %s and preserves the swipe target',
  async mode => {
    const width = 390;
    jest
      .spyOn(require('react-native'), 'useWindowDimensions')
      .mockReturnValue({ width, height: 844, scale: 3, fontScale: 1 });
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    const finish = delayOlderPhotos();
    const selectedPhoto = () => viewerPhoto().props.accessibilityLabel;
    const originalPhotos = [
      'photo-1.jpg',
      'photo-2.jpg',
      'photo-3.jpg',
      'photo-4.jpg',
    ];
    const target = { nativeEvent: { contentOffset: { x: width, y: 0 } } };
    try {
      await act(async () => {
        tree = create(<ChatConversationImageViewer {...props} />);
      });
      const scrollTo = (nativePager().instance as ScrollView).scrollTo;
      await act(async () => {
        nativePager().props.onContentSizeChange(originalPhotos.length * width);
        nativePager().props.onScrollBeginDrag();
      });
      expect(scrollTo).toHaveBeenLastCalledWith({
        x: width * 2,
        animated: false,
      });
      jest.mocked(scrollTo).mockClear();
      expect(selectedPhoto()).toBe('photo-3.jpg');

      await act(async () => finish());
      expect(names()).toEqual(originalPhotos);
      expect(selectedPhoto()).toBe('photo-3.jpg');
      expect(scrollTo).not.toHaveBeenCalled();

      await act(async () => {
        nativePager().props.onScrollEndDrag({
          nativeEvent: {
            contentOffset: { x: width * 1.75, y: 0 },
            targetContentOffset: target.nativeEvent.contentOffset,
            velocity: { x: -0.4, y: 0 },
          },
        });
      });
      if (mode === 'with momentum') {
        await act(async () => nativePager().props.onMomentumScrollBegin());
        await act(async () => jest.advanceTimersByTime(180));
        expect(names()).toEqual(originalPhotos);
        expect(selectedPhoto()).toBe('photo-3.jpg');
        await act(async () => nativePager().props.onMomentumScrollEnd(target));
      } else {
        await act(async () => nativePager().props.onScroll(target));
        await act(async () => jest.advanceTimersByTime(179));
        expect(names()).toEqual(originalPhotos);
        expect(selectedPhoto()).toBe('photo-3.jpg');
        await act(async () => jest.advanceTimersByTime(1));
      }

      expect(names()).toEqual(['photo-0.jpg', ...originalPhotos]);
      expect(selectedPhoto()).toBe('photo-2.jpg');
      expect(pager().props.index).toBe(2);
      expect(pager().props.hasMorePhotos).toBe(false);
      expect(scrollTo).toHaveBeenLastCalledWith({
        x: width * 2,
        animated: false,
      });
    } finally {
      jest.useRealTimers();
    }
  },
);

it('repositions the Android pager on the next frame after its content expands', async () => {
  const width = 390;
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(require('react-native'), 'useWindowDimensions')
    .mockReturnValue({ width, height: 844, scale: 3, fontScale: 1 });
  jest.useFakeTimers({
    doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  jest.spyOn(messageApi, 'imageHistoryAround').mockResolvedValue(archived);
  try {
    await act(async () => {
      tree = create(<ChatConversationImageViewer {...props} />);
    });
    const scrollTo = jest.mocked(
      (nativePager().instance as ScrollView).scrollTo,
    );
    expect(nativePager().props.contentOffset).toBeUndefined();
    scrollTo.mockClear();

    await act(async () => nativePager().props.onContentSizeChange(width * 4));
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(17));
    expect(scrollTo).toHaveBeenCalledWith({ x: width * 2, animated: false });
    expect(viewerPhoto().props.accessibilityLabel).toBe('photo-3.jpg');
  } finally {
    jest.useRealTimers();
  }
});

it('keeps native paging locked when older history moves a zoomed photo to a new index', async () => {
  jest.useFakeTimers({
    doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  const finish = delayOlderPhotos();
  const visiblePhotoId = () => pager().props.images[pager().props.index].id;
  const toggleZoom = async () => {
    await act(async () =>
      viewerPhoto().props.onAccessibilityAction({
        nativeEvent: { actionName: 'zoom' },
      }),
    );
    await act(async () => jest.advanceTimersByTime(17));
  };
  try {
    await act(async () => {
      tree = create(<ChatConversationImageViewer {...props} />);
    });
    const originalId = visiblePhotoId();
    expect(pager().props.index).toBe(2);
    await act(async () =>
      tree!.root
        .findByProps({ testID: 'chat-attachment-viewer-image' })
        .props.onLoad({
          nativeEvent: { source: { width: 1200, height: 900 } },
        }),
    );
    expect(nativePager().props.scrollEnabled).toBe(true);
    await toggleZoom();
    expect(nativePager().props.scrollEnabled).toBe(false);

    await act(async () => finish());
    expect(pager().props.index).toBe(3);
    expect(visiblePhotoId()).toBe(originalId);
    expect(viewerPhoto().props.accessibilityLabel).toBe('photo-3.jpg');
    expect(nativePager().props.scrollEnabled).toBe(false);

    await toggleZoom();
    expect(nativePager().props.scrollEnabled).toBe(true);
    expect(visiblePhotoId()).toBe(originalId);
  } finally {
    jest.useRealTimers();
  }
});

it('opens the conversation viewer by tapping a photo in the chat screen and closes in place', async () => {
  jest.spyOn(messageApi, 'imageHistoryAround').mockResolvedValue(archived);
  jest
    .spyOn(messageApi, 'searchHistory')
    .mockResolvedValue({ items: [], nextCursor: null });
  const thread = {
    id: 'thread',
    title: 'Chat',
    kind: 'direct',
    peerUserId: 'peer',
    historyRevision: 1,
    messages: [
      {
        id: origin.messageId,
        threadId: 'thread',
        senderType: 'user',
        senderName: 'Peer',
        content: '',
        historyRevision: 1,
        metadata: { attachments: origin.images },
      },
    ],
  } as ChatThread;
  const onBack = jest.fn();
  await act(async () => {
    tree = create(
      <ChatAttachmentPreviewHarness>
        <ChatScreen
          token="token"
          chatImageHistoryEnabled
          palette={palettes.light}
          language="en"
          currentUserId="me"
          currentUserName="Me"
          thread={thread}
          agents={[]}
          renderUserAvatar={() => null}
          onBack={onBack}
          onSend={jest.fn()}
          onDeleteMessage={jest.fn()}
          onRecallMessage={jest.fn()}
          onSetMuted={jest.fn()}
          onActionError={jest.fn()}
        />
      </ChatAttachmentPreviewHarness>,
    );
  });
  const thumbnails = () =>
    tree!.root
      .findAllByProps({ testID: 'chat-attachment-image' })
      .filter(
        node =>
          typeof node.type !== 'string' &&
          typeof node.props.onPress === 'function',
      );
  const last = thumbnails().at(-1)!;
  expect(last).toBeDefined();
  await act(async () => last.props.onPress());
  expect(
    tree!.root.findByProps({ testID: 'stack-screen-ChatImagePreview' }),
  ).toBeDefined();
  expect(pager().props.index).toBe(2);
  await act(async () => pager().props.onClose());
  expect(tree!.root.findAllByType(ChatAttachmentViewer)).toHaveLength(0);
  expect(thumbnails()).toContain(last);
  expect(onBack).not.toHaveBeenCalled();
});
