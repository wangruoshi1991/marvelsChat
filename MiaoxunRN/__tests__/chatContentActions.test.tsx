import React from 'react';
import {
  AccessibilityInfo,
  Alert,
  Animated,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  FlatList,
  Keyboard,
  NativeModules,
  Platform,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import ReactTestRenderer from 'react-test-renderer';
import { useKeyboardHandler } from 'react-native-keyboard-controller';

import { AIAssistGestureSurface } from '../src/features/assist/AIAssistGestureSurface';
import {
  AIAssistAction,
  AIAssistObjectReference,
} from '../src/features/assist/aiAssistTypes';
import { parseContentPreview } from '../src/models/chatContentPreview';
import { chatContentApi } from '../src/services/api/chatContentApi';
import { setAIContractSession } from '../src/services/aiContract';
import { ComicDetailScreen } from '../src/features/messages/ComicDetailScreen';
import { ComicSourcePickerSheet } from '../src/features/messages/ComicSourcePickerSheet';
import { MyComicsScreen } from '../src/features/messages/MyComicsScreen';
import { StationMediaPreviewScreen } from '../src/features/station/StationMediaPreviewScreen';
import { ChatComposer } from '../src/features/messages/ChatComposer';
import { ChatAttachmentReview } from '../src/features/messages/ChatAttachmentReview';
import { ChatDeleteSheet } from '../src/features/messages/ChatDeleteSheet';
import { ChatGroupPinSheet } from '../src/features/messages/ChatGroupMessagePin';
import { ChatMessageItem } from '../src/features/messages/ChatMessageItem';
import { ChatMessageMenu } from '../src/features/messages/ChatMessageMenu';
import { chatLayoutStyles } from '../src/features/messages/chatLayoutStyles';
import { WorkspaceContextCard } from '../src/features/messages/WorkspaceContextCard';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import { ChatHistoryCell } from '../src/features/messages/useChatHistoryAnchor';
import * as groupMessageReceipts from '../src/features/messages/useGroupMessageReceipts';
import { ChatPageSurface } from '../src/features/messages/ChatPageSurface';
import { ThreadSettingsSheet } from '../src/features/messages/ThreadSettingsSheet';
import { WorkspaceContributionCard } from '../src/features/messages/WorkspaceContributionCard';
import { ChatMessage, ChatThread } from '../src/features/session/sessionTypes';
import { emptyProfile } from '../src/features/session/sessionDefaults';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
  Sheet,
} from '../src/shared/overlay/OverlayHost';
import { palettes, productColors } from '../src/shared/theme';
import { xunV3Palette } from '../src/shared/xunPalette';
import { MessageInlineAction } from '../src/shared/ui';
import { agentWorkspace, workspaceStep } from '../__fixtures__/agentWorkspace';
import { ChatScreenWithAttachmentReview } from '../__fixtures__/chatAttachmentReviewHarness';
import { ChatForwardHarness } from '../__fixtures__/chatForwardHarness';
import { ChatScreenWithSettings } from '../__fixtures__/chatScreenWithSettings';
import { useWorkspaceContributions } from '../src/features/messages/useWorkspaceContributions';
import { defaultUIPreferences } from '../src/features/ui/uiPreferences';
import { useReduceMotion } from '../src/shared/useReduceMotion';
import { uiPreferencesApi } from '../src/services/api/uiPreferencesApi';
import { customStickerApi } from '../src/services/api/customStickerApi';
import { messageApi } from '../src/services/api/messageApi';
import { groupChatApi } from '../src/services/api/groupChatApi';
import { groupMessagePinApi } from '../src/services/api/groupMessagePinApi';
import { stationContentApi } from '../src/services/api/stationContentApi';
import { MiaoxunApiError } from '../src/services/api/http';
import * as chatAttachmentApi from '../src/services/api/chatAttachmentApi';
import * as chatMedia from '../src/services/chatMediaLibrary';
import * as stationMediaPicker from '../src/services/stationMediaPicker';
import * as stationFilePicker from '../src/services/stationFilePicker';
import {
  prepareSpeechRecognition,
  startSpeechRecognition,
} from '../src/services/speechToText';

jest.mock('../src/services/speechToText', () => ({
  prepareSpeechRecognition: jest.fn(),
  startSpeechRecognition: jest.fn(),
}));
jest.mock('../src/shared/useReduceMotion', () => ({
  useReduceMotion: jest.fn(() => false),
}));
jest.mock('../src/services/api/chatContentApi', () => ({
  chatContentApi: {
    comics: jest.fn(async () => []),
    comic: jest.fn(),
    get: jest.fn(),
  },
}));
jest.mock('../src/services/api/uiPreferencesApi', () => ({
  uiPreferencesApi: { getUIPreferencePreview: jest.fn() },
}));
jest.mock('../src/features/ai/useAITasks', () => ({
  useAITasks: () => ({
    tasks: [],
    error: '',
    decisionError: '',
    pendingTaskId: null,
    refresh: jest.fn(async () => undefined),
  }),
}));

jest.mock('../src/features/messages/useWorkspaceContributions', () => ({
  useWorkspaceContributions: jest.fn(() => ({
    contributions: [],
    unavailable: 0,
    unavailableReasons: {
      authorization: 0,
      source: 0,
      version: 0,
      unavailable: 0,
    },
    hasMore: false,
    error: '',
  })),
}));

const mockAssist = {
  isActive: false,
  activeSourceId: undefined,
  open: jest.fn(),
  move: jest.fn(),
  release: jest.fn(),
  dismiss: jest.fn(),
  askButler: jest.fn(),
  getGeneration: () => 0,
};

jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => mockAssist,
}));
jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return {
    SafeAreaProvider: NativeView,
    SafeAreaView: NativeView,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

const message: ChatMessage = {
  id: 'message-1',
  threadId: 'thread-1',
  senderType: 'user',
  senderName: 'Gary',
  content: '一条真实消息',
  metadata: { senderUserId: 'user-1' },
  createdAt: '2026-09-16T08:00:00.000Z',
};
const thread = {
  id: 'thread-1',
  title: '朋友',
  kind: 'direct',
  peerUserId: 'peer-1',
  messages: [message],
} as ChatThread;
const touchEvent = { nativeEvent: { pageX: 180, pageY: 260 } };

// Drive the chat keyboard the way keyboard-controller does: the movement
// starts with its destination, moves frame by frame, then ends.
const latestKeyboardHandler = () => {
  const handler = jest.mocked(useKeyboardHandler).mock.calls.at(-1)?.[0];
  if (!handler) throw new Error('useKeyboardHandler was not registered');
  return handler;
};
const keyboardEvent = (height: number, duration = 250) => ({
  height,
  progress: height > 0 ? 1 : 0,
  duration,
  target: 1,
});
// Under Jest, Reanimated applies animated styles on requestAnimationFrame.
// These tests queue frames by hand to control list scrolling, so run the
// keyboard's own UI frames immediately and leave the chat's frames queued.
const withImmediateFrames = (run: () => void) => {
  const queued = global.requestAnimationFrame;
  global.requestAnimationFrame = callback => {
    callback(0);
    return 0;
  };
  try {
    run();
  } finally {
    global.requestAnimationFrame = queued;
  }
};
const startKeyboard = (height: number, duration?: number) =>
  ReactTestRenderer.act(async () => {
    withImmediateFrames(() =>
      latestKeyboardHandler().onStart?.(keyboardEvent(height, duration)),
    );
    // scheduleOnRN delivers the JS-thread callback on a microtask.
    await Promise.resolve();
  });
const moveKeyboard = async (height: number, duration?: number) => {
  await startKeyboard(height, duration);
  await ReactTestRenderer.act(async () =>
    withImmediateFrames(() => {
      const handler = latestKeyboardHandler();
      handler.onMove?.(keyboardEvent(height, duration));
      handler.onEnd?.(keyboardEvent(height, duration));
    }),
  );
};
const chatKeyboardMargin = (renderer: ReactTestRenderer.ReactTestRenderer) => {
  const surfaces = renderer.root.findAll(
    node =>
      node.props.testID === 'chat-keyboard-surface' &&
      node.props.jestAnimatedStyle !== undefined,
  );
  return surfaces.at(-1)?.props.jestAnimatedStyle.value.marginBottom ?? 0;
};

function chatWithOverlays(props: React.ComponentProps<typeof ChatScreen>) {
  return (
    <OverlayProvider
      scope={`${props.token}:${props.currentUserId}:${props.thread.id}`}
    >
      <OverlayContent>
        <ChatScreen {...props} />
      </OverlayContent>
      <OverlayHost />
    </OverlayProvider>
  );
}

function measureLatestCell(
  list: ReactTestRenderer.ReactTestInstance,
  y: number,
) {
  const key = list.props.data.at(-1)?.key;
  const cell = list
    .findAllByType(ChatHistoryCell)
    .find(item => item.props.cellKey === key);
  if (!cell) throw new Error('The latest timeline cell has not mounted');
  cell.findAllByType(View)[0].props.onLayout({
    nativeEvent: { layout: { x: 0, y, width: 300, height: 50 } },
  });
}

function comicChatProps() {
  return {
    token: 'owner',
    palette: palettes.light,
    language: 'zh' as const,
    currentUserId: 'user-1',
    currentUserName: 'Gary',
    thread: { ...thread, kind: 'agent' as const, agentId: 'comic-diary' },
    agents: [],
    renderUserAvatar: () => <View />,
    onBack: jest.fn(),
    onSend: jest.fn(),
    onDeleteMessage: jest.fn(),
    onRecallMessage: jest.fn(),
    onSetMuted: jest.fn(async () => undefined),
    onActionError: jest.fn(),
  };
}

describe('Chat content actions', () => {
  let renderer: ReactTestRenderer.ReactTestRenderer;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useReduceMotion).mockReturnValue(false);
    jest.mocked(useWorkspaceContributions).mockReturnValue({
      contributions: [],
      unavailable: 0,
      unavailableReasons: {
        authorization: 0,
        source: 0,
        version: 0,
        unavailable: 0,
      },
      hasMore: false,
      error: '',
      loading: false,
      historyLoaded: false,
      initialLoading: false,
      loadMore: async () => {},
      retry: async () => {},
    });
    mockAssist.isActive = false;
  });

  afterEach(async () => {
    await ReactTestRenderer.act(() => renderer?.unmount());
    jest.restoreAllMocks();
  });

  it('keeps the window sheet mounted while iOS closes a controller sheet by accessibility escape', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const mountWindowContent = jest.fn();
    const closeController = jest.fn();
    const closeWindow = jest.fn();
    function WindowContent() {
      React.useEffect(() => {
        mountWindowContent();
      }, []);
      return <Text>Window sheet</Text>;
    }
    const overlays = (controllerOpen: boolean) => (
      <OverlayProvider>
        <Sheet
          id="window"
          enterDuration={0}
          exitDuration={0}
          onRequestClose={closeWindow}
        >
          <WindowContent />
        </Sheet>
        {controllerOpen ? (
          <Sheet
            id="controller"
            needsViewController
            enterDuration={0}
            exitDuration={0}
            onRequestClose={closeController}
          >
            <Text>Controller sheet</Text>
          </Sheet>
        ) : null}
        <OverlayHost />
      </OverlayProvider>
    );
    const escapeTop = () =>
      ReactTestRenderer.act(async () => {
        renderer.root
          .findAllByProps({ testID: 'overlay-top-sheet' })
          .find(node => typeof node.props.onAccessibilityEscape === 'function')!
          .props.onAccessibilityEscape();
      });

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(overlays(false));
    });
    await ReactTestRenderer.act(async () => renderer.update(overlays(true)));
    await escapeTop();
    expect(closeController).toHaveBeenCalledTimes(1);
    expect(closeWindow).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => renderer.update(overlays(false)));
    await escapeTop();
    expect(closeWindow).toHaveBeenCalledTimes(1);
    expect(mountWindowContent).toHaveBeenCalledTimes(1);
  });

  it('uses server availability for chat AI actions while keeping text Share', async () => {
    jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(callback => callback(0, 80, 390, 600));
    const share = jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
    });
    jest
      .spyOn(messageApi, 'readMessageText')
      .mockRejectedValueOnce(new MiaoxunApiError('Not Found', { status: 404 }))
      .mockRejectedValueOnce(
        new MiaoxunApiError('Not Found', {
          status: 404,
          code: 'CHAT_MESSAGE_AI_NOT_FOUND',
        }),
      );
    const id = '123e4567-e89b-12d3-a456-426614174001';
    const voiceMessage: ChatMessage = {
      ...message,
      id: 'voice',
      content: '[语音]',
      metadata: {
        attachments: [
          {
            id,
            kind: 'audio',
            mimeType: 'audio/mp4',
            filename: 'qa.m4a',
            title: 'qa',
            byteSize: 12,
            durationMs: 3300,
            downloadPath: `/api/chat-attachments/${id}/content`,
            data: {},
          },
        ],
      },
    };
    const props: React.ComponentProps<typeof ChatScreen> = {
      token: 'owner-token',
      palette: palettes.light,
      language: 'zh',
      currentUserId: 'user-1',
      currentUserName: 'QA',
      thread: { ...thread, messages: [message, voiceMessage] },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    const openMenu = async (selected: ChatMessage) => {
      const row = renderer.root
        .findAllByType(ChatMessageItem)
        .find(item => item.props.item.id === selected.id);
      await ReactTestRenderer.act(async () =>
        row!.props.onOpenMessageMenu(
          selected,
          true,
          { x: 100, y: 100 },
          { x: 50, y: 50, width: 200, height: 120 },
        ),
      );
      return renderer.root.findByType(ChatMessageMenu).props;
    };
    let menu = await openMenu(message);
    expect(menu.onTranslate).toBeUndefined();
    await ReactTestRenderer.act(async () => menu.onShare(message));
    expect(share).toHaveBeenCalledWith({ message: message.content });
    menu = await openMenu(voiceMessage);
    expect(menu.onTranscribe).toBeUndefined();

    await ReactTestRenderer.act(async () =>
      renderer.update(
        <ChatScreen
          {...props}
          chatMessageText={{ translate: false, transcribe: true }}
        />,
      ),
    );
    menu = await openMenu(voiceMessage);
    expect(menu.onTranscribe).toEqual(expect.any(Function));
    await ReactTestRenderer.act(async () => menu.onTranscribe(voiceMessage));
    expect(
      renderer.root
        .findAllByType(Text)
        .some(item => item.props.children === '这项服务暂未开放。'),
    ).toBe(true);

    await ReactTestRenderer.act(async () =>
      renderer.update(
        <ChatScreen
          {...props}
          chatMessageText={{ translate: true, transcribe: false }}
        />,
      ),
    );
    menu = await openMenu(message);
    expect(menu.onShare).toEqual(expect.any(Function));
    await ReactTestRenderer.act(async () => menu.onTranslate(message));
    expect(
      renderer.root
        .findAllByType(Text)
        .some(item => item.props.children === '原消息已不可用。'),
    ).toBe(true);
    menu = await openMenu(voiceMessage);
    expect(menu.onTranscribe).toBeUndefined();
  });

  it('clears consumed attachment menu actions so a remounted row cannot save again', async () => {
    jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(callback => callback(0, 80, 390, 600));
    const id = '123e4567-e89b-12d3-a456-426614174001';
    const attachment = {
      id,
      kind: 'image' as const,
      filename: 'qa.jpg',
      title: 'qa',
      mimeType: 'image/jpeg',
      byteSize: 12,
      durationMs: null,
      downloadPath: `/api/chat-attachments/${id}/content`,
      data: {},
    };
    const save = jest
      .spyOn(chatMedia, 'saveChatImageToLibrary')
      .mockResolvedValue({ status: 'saved', attachmentId: id });
    const imageMessage = {
      ...message,
      content: '',
      metadata: { attachments: [attachment] },
    };
    const props = {
      token: 'owner-token',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'QA',
      thread: { ...thread, messages: [imageMessage] },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    const saveFromMenu = async () => {
      await ReactTestRenderer.act(async () =>
        renderer.root
          .findByType(ChatMessageItem)
          .props.onOpenMessageMenu(
            imageMessage,
            false,
            { x: 100, y: 100 },
            { x: 50, y: 50, width: 200, height: 120 },
          ),
      );
      await ReactTestRenderer.act(async () =>
        renderer.root
          .findByType(ChatMessageMenu)
          .props.onSaveAttachment(attachment),
      );
    };
    await saveFromMenu();
    expect(save).toHaveBeenCalledTimes(1);
    expect(
      renderer.root.findByType(ChatMessageItem).props.attachmentAction,
    ).toBeUndefined();
    await ReactTestRenderer.act(async () =>
      renderer.update(
        <ChatScreen {...props} thread={{ ...props.thread, messages: [] }} />,
      ),
    );
    await ReactTestRenderer.act(async () =>
      renderer.update(<ChatScreen {...props} />),
    );
    expect(save).toHaveBeenCalledTimes(1);
    await saveFromMenu();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('does not reload failed custom stickers when the parent replaces its error callback', async () => {
    const list = jest
      .spyOn(customStickerApi, 'list')
      .mockRejectedValue(new Error('自定义表情服务未开放。'));
    const props = {
      token: 'owner-token',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    expect(list).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => {
      renderer.update(<ChatScreen {...props} onActionError={jest.fn()} />);
    });
    expect(list).toHaveBeenCalledTimes(1);
    expect(
      renderer.root.findByType(ChatComposer).props.customStickerState,
    ).toBe('error');
  });

  it('shows a custom sticker load error with an explicit retry instead of an empty collection', async () => {
    const list = jest
      .spyOn(customStickerApi, 'list')
      .mockRejectedValueOnce(new Error('自定义表情服务未开放。'))
      .mockResolvedValue([]);
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreen
          token="owner-token"
          palette={palettes.light}
          language="zh"
          currentUserId="user-1"
          currentUserName="Gary"
          thread={thread}
          agents={[]}
          renderUserAvatar={() => <View />}
          onBack={jest.fn()}
          onSend={jest.fn()}
          onDeleteMessage={jest.fn()}
          onRecallMessage={jest.fn()}
          onSetMuted={jest.fn(async () => undefined)}
          onActionError={jest.fn()}
        />,
      );
    });
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ accessibilityLabel: '添加表情' })
        .props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ accessibilityLabel: '自定义表情' })
        .props.onPress();
    });
    const emptyCollection = () =>
      renderer.root
        .findAllByType(Text)
        .some(node => node.props.children === '还没有收藏的自定义表情。');
    expect(emptyCollection()).toBe(false);
    const retry = renderer.root.findByProps({
      accessibilityLabel: '重试读取自定义表情',
    });
    await ReactTestRenderer.act(async () => retry.props.onPress());
    expect(list).toHaveBeenCalledTimes(2);
    expect(emptyCollection()).toBe(true);
    expect(
      renderer.root.findByType(ChatComposer).props.customStickerState,
    ).toBe('idle');
  });

  describe('custom sticker operation ownership', () => {
    const sticker = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      mimeType: 'image/png' as const,
      byteSize: 20,
      width: 32,
      height: 32,
      downloadPath:
        '/api/custom-stickers/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/content',
    };
    const picked = {
      kind: 'image' as const,
      uri: 'file:///test-sticker.png',
      originalFilename: 'test-sticker.png',
      mimeType: 'image/png',
      byteSize: 20,
      width: 32,
      height: 32,
    };
    const props = {
      token: 'owner-token',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Test',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
    };
    const composer = () => renderer.root.findByType(ChatComposer);
    const changeScope = async (scope: 'thread' | 'account') => {
      await ReactTestRenderer.act(async () => {
        renderer.update(
          <ChatScreen
            {...props}
            {...(scope === 'account'
              ? { token: 'next-token', currentUserId: 'user-2' }
              : { thread: { ...thread, id: 'thread-2' } })}
            onActionError={jest.fn()}
          />,
        );
      });
    };

    it.each(['thread', 'account'] as const)(
      'does not upload a late picker selection after a %s change',
      async scope => {
        let resolvePick!: (value: typeof picked) => void;
        jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
        const upload = jest
          .spyOn(customStickerApi, 'upload')
          .mockResolvedValue(sticker);
        jest
          .spyOn(stationMediaPicker, 'pickStationPhotoFromLibrary')
          .mockReturnValue(
            new Promise(resolve => {
              resolvePick = resolve;
            }),
          );
        await ReactTestRenderer.act(async () => {
          renderer = ReactTestRenderer.create(
            <ChatScreen {...props} onActionError={jest.fn()} />,
          );
        });
        await ReactTestRenderer.act(async () =>
          composer().props.onUploadCustomSticker(),
        );
        await changeScope(scope);
        await ReactTestRenderer.act(async () => {
          resolvePick(picked);
        });
        expect(upload).not.toHaveBeenCalled();
        expect(composer().props.customStickers).toEqual([]);
      },
    );

    it.each(['thread', 'account'] as const)(
      'ignores a completed old upload after a %s change',
      async scope => {
        let resolveUpload!: (value: typeof sticker) => void;
        jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
        const upload = jest.spyOn(customStickerApi, 'upload').mockReturnValue(
          new Promise(resolve => {
            resolveUpload = resolve;
          }),
        );
        jest
          .spyOn(stationMediaPicker, 'pickStationPhotoFromLibrary')
          .mockResolvedValue(picked);
        await ReactTestRenderer.act(async () => {
          renderer = ReactTestRenderer.create(
            <ChatScreen {...props} onActionError={jest.fn()} />,
          );
        });
        await ReactTestRenderer.act(async () =>
          composer().props.onUploadCustomSticker(),
        );
        expect(upload).toHaveBeenCalledTimes(1);
        await changeScope(scope);
        await ReactTestRenderer.act(async () => {
          resolveUpload(sticker);
        });
        expect(composer().props.customStickers).toEqual([]);
        expect(composer().props.customStickerState).toBe('idle');
      },
    );

    it('does not carry an old delete error into the next account', async () => {
      let rejectDelete!: (reason: Error) => void;
      jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
      const remove = jest.spyOn(customStickerApi, 'delete').mockReturnValue(
        new Promise((_resolve, reject) => {
          rejectDelete = reject;
        }),
      );
      const oldError = jest.fn();
      const nextError = jest.fn();
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(
          <ChatScreen {...props} onActionError={oldError} />,
        );
      });
      await ReactTestRenderer.act(async () => {
        composer().props.onDeleteCustomSticker(sticker.id);
      });
      expect(remove).toHaveBeenCalledWith(sticker.id, 'owner-token');
      await ReactTestRenderer.act(async () => {
        renderer.update(
          <ChatScreen
            {...props}
            currentUserId="user-2"
            token="next-token"
            onActionError={nextError}
          />,
        );
      });
      await ReactTestRenderer.act(async () => {
        rejectDelete(new Error('Old deletion failed'));
      });
      expect(oldError).not.toHaveBeenCalled();
      expect(nextError).not.toHaveBeenCalled();
      expect(composer().props.customStickerDeletingIds).toEqual([]);
    });

    it('sends a loaded custom sticker through the chat callback', async () => {
      const onSend = jest.fn().mockResolvedValue(true);
      jest.spyOn(customStickerApi, 'list').mockResolvedValue([sticker]);
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(
          <ChatScreen {...props} onSend={onSend} onActionError={jest.fn()} />,
        );
      });
      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });
      await ReactTestRenderer.act(async () => {
        renderer.root
          .findByProps({ accessibilityLabel: '添加表情' })
          .props.onPress();
      });
      await ReactTestRenderer.act(async () => {
        renderer.root
          .findByProps({ accessibilityLabel: '自定义表情' })
          .props.onPress();
      });
      const customSticker = renderer.root.findByProps({
        accessibilityLabel: '发送自定义表情',
      });
      await ReactTestRenderer.act(async () => customSticker.props.onPress());
      expect(onSend).toHaveBeenCalledTimes(1);
      expect(onSend.mock.calls[0][0]).toBe('');
      expect(onSend.mock.calls[0][10]).toBe(sticker.id);
    });
  });

  it('keeps an exited group history open and hides the composer from persisted status', async () => {
    const props = {
      token: 'owner-token',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: {
        ...thread,
        kind: 'group',
        groupId: 'group-1',
        status: '已退出群聊',
        messages: [message],
      },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onGroupLeft: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreenWithSettings {...props} />,
      );
    });

    const history = renderer.root.findByType(FlatList);
    expect(history.props.data).toContainEqual(
      expect.objectContaining({
        kind: 'message',
        message: expect.objectContaining({ id: message.id }),
      }),
    );
    expect(renderer.root.findAllByType(ChatComposer)).toHaveLength(0);
    expect(renderer.root.findByType(ThreadSettingsSheet).props).toEqual(
      expect.objectContaining({
        groupId: 'group-1',
        token: 'owner-token',
        hasLeftGroup: true,
      }),
    );
  });

  it('switches the active group to read only after confirmed leave', async () => {
    const onGroupLeft = jest.fn(async () => undefined);
    const props = {
      token: 'owner-token',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, kind: 'group', groupId: 'group-1' },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onGroupLeft,
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreenWithSettings {...props} />,
      );
    });
    const settings = renderer.root.findByType(ThreadSettingsSheet);
    expect(settings.props.hasLeftGroup).toBe(false);

    await ReactTestRenderer.act(async () => settings.props.onGroupLeft());

    expect(onGroupLeft).toHaveBeenCalledTimes(1);
    expect(renderer.root.findAllByType(ChatComposer)).toHaveLength(0);
    expect(
      renderer.root.findByType(ThreadSettingsSheet).props.hasLeftGroup,
    ).toBe(true);
  });

  it('keeps the current timeline and draft when backing out of shared files or a clear-history confirmation', async () => {
    jest.spyOn(messageApi, 'searchHistory').mockResolvedValue({
      items: [],
      nextCursor: null,
    });
    const onClearHistory = jest.fn(async () => undefined);
    const onLoadHistory = jest.fn(async () => ({
      items: [message],
      historyRevision: 0,
      nextCursor: null,
    }));
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreenWithSettings
          token="owner"
          thread={{ ...thread, peerUserId: 'friend' }}
          palette={palettes.light}
          language="zh"
          currentUserId="user-1"
          currentUserName="Gary"
          agents={[]}
          renderUserAvatar={() => <View />}
          onBack={jest.fn()}
          onSend={jest.fn()}
          onSetMuted={jest.fn(async () => undefined)}
          onClearHistory={onClearHistory}
          onLoadHistory={onLoadHistory}
          chatHistoryFiltersEnabled
          onDeleteMessage={jest.fn()}
          onRecallMessage={jest.fn()}
          onActionError={jest.fn()}
        />,
      );
    });
    const list = renderer.root.findByType(FlatList);
    const timeline = list.instance;
    const scrollToOffset = jest.spyOn(timeline, 'scrollToOffset');
    const tap = (query: { testID: string } | { accessibilityLabel: string }) =>
      ReactTestRenderer.act(async () =>
        renderer.root
          .findAllByProps(query)
          .find(node => typeof node.props.onPress === 'function')!
          .props.onPress(),
      );
    const back = () =>
      ReactTestRenderer.act(async () =>
        renderer.root
          .findByType(ThreadSettingsSheet)
          .findByType(ChatPageSurface)
          .props.onBack(),
      );
    await ReactTestRenderer.act(async () => {
      list.props.onScroll({
        nativeEvent: {
          contentOffset: { x: 0, y: 124 },
          contentSize: { width: 390, height: 1400 },
          layoutMeasurement: { width: 390, height: 500 },
        },
      });
      renderer.root.findByType(ChatComposer).props.onChangeDraft('留在原会话');
    });
    scrollToOffset.mockClear();
    onLoadHistory.mockClear();
    await tap({ accessibilityLabel: '聊天设置' });
    await tap({ testID: 'chat-settings-shared-files' });
    await back();
    await tap({ testID: 'chat-settings-clear-history' });
    await tap({ testID: 'conversation-confirm-cancel' });
    await back();
    expect(renderer.root.findByType(FlatList).instance).toBe(timeline);
    expect(renderer.root.findByType(ChatComposer).props.draft).toBe(
      '留在原会话',
    );
    expect(scrollToOffset).not.toHaveBeenCalled();
    expect(onLoadHistory).not.toHaveBeenCalled();
    expect(onClearHistory).not.toHaveBeenCalled();
  });

  it('moves failed attachment submission to the original message instead of composing a second send', async () => {
    const attachmentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    jest.spyOn(stationFilePicker, 'pickStationFile').mockResolvedValue({
      uri: 'file:///chat.txt',
      originalFilename: 'chat.txt',
      mimeType: 'text/plain',
      byteSize: 10,
      idempotencyKey: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    });
    jest.spyOn(stationFilePicker, 'releaseStationFile').mockResolvedValue();
    jest.spyOn(chatAttachmentApi, 'uploadChatFile').mockResolvedValue({
      id: attachmentId,
      kind: 'file',
      filename: 'chat.txt',
      title: 'chat.txt',
      mimeType: 'text/plain',
      byteSize: 10,
      durationMs: null,
      downloadPath: `/api/chat-attachments/${attachmentId}/content`,
      data: {},
    });
    const onSend = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    const props = {
      token: 'owner',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, messages: [] },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend,
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreenWithAttachmentReview {...props} />,
      );
    });
    const composer = () => renderer.root.findByType(ChatComposer);
    await ReactTestRenderer.act(async () => {
      composer().props.onComposerTool('文件');
      await Promise.resolve();
      await Promise.resolve();
    });
    await ReactTestRenderer.act(async () =>
      renderer.root.findByType(ChatAttachmentReview).props.onSend(),
    );
    expect(onSend).toHaveBeenCalledTimes(1);

    const failedMessage: ChatMessage = {
      id: 'local-client-message',
      threadId: 'thread-1',
      senderType: 'user',
      senderName: 'Gary',
      content: '',
      clientMessageId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      metadata: { attachmentIds: [attachmentId] },
      localStatus: 'failed',
    };
    await ReactTestRenderer.act(async () => {
      renderer.update(
        <ChatScreenWithAttachmentReview
          {...props}
          thread={{ ...props.thread, messages: [failedMessage] }}
        />,
      );
    });
    expect(renderer.root.findAllByType(ChatAttachmentReview)).toHaveLength(0);
    expect(onSend).toHaveBeenCalledTimes(1);

    const list = renderer.root.findByType(FlatList);
    const messageEntry = list.props.data.find(
      (entry: { message?: ChatMessage }) =>
        entry.message?.id === failedMessage.id,
    );
    const renderedMessage = list.props.renderItem({
      item: messageEntry,
      index: 0,
    });
    const mountedBubble = renderedMessage.props.children || renderedMessage;
    await ReactTestRenderer.act(async () =>
      mountedBubble.props.onRetrySend(failedMessage),
    );
    expect(onSend).toHaveBeenCalledTimes(2);
    expect(onSend.mock.calls[1][1]).toBe(failedMessage.id);
    expect(onSend.mock.calls[1][9]).toEqual([attachmentId]);
  });

  const renderMessage = async (
    overrides: Partial<React.ComponentProps<typeof ChatMessageItem>> = {},
  ) => {
    const props = {
      item: message,
      previousMessage: null,
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      isDarkPalette: false,
      renderUserAvatar: () => <View />,
      onOpenMessageMenu: jest.fn(),
      onRetrySend: jest.fn(),
      onActionMessage: jest.fn(),
      ...overrides,
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatMessageItem {...props} />);
    });
    return props;
  };

  it.each([false, true])(
    'reserves more usable width for Agent cards than ordinary text bubbles (agent: %s)',
    async agent => {
      await renderMessage({
        palette: xunV3Palette(palettes.light),
        thread: agent
          ? { ...thread, kind: 'agent', agentId: 'miaoxun-butler' }
          : thread,
      });
      const bubble = renderer.root.findByType(AIAssistGestureSurface);
      expect(StyleSheet.flatten(bubble.props.style)).toMatchObject({
        maxWidth: agent ? '92%' : '86%',
        paddingVertical: agent ? 12 : 9,
        minHeight: 44,
      });
    },
  );

  it.each(['ui-agent', 'miaoxun-butler'])(
    'offers the protected preview in %s chat and applies it only on explicit confirmation',
    async agentId => {
      const previewId = '224348d9-e2a3-4b52-97e9-03d2c3016542';
      const beforePreferences = defaultUIPreferences();
      jest.mocked(uiPreferencesApi.getUIPreferencePreview).mockResolvedValue({
        id: previewId,
        status: 'pending',
        baseRevision: 3,
        expiresAt: '2099-01-01T00:00:00.000Z',
        patch: { fontScale: 1.2 },
        beforePreferences,
        preferences: { ...beforePreferences, fontScale: 1.2 },
        intent: '放大文字',
        rationale: '提高可读性',
        affectedSurfaces: ['miao'],
      });
      const confirm = jest.fn(async () => undefined);
      await renderMessage({
        token: 'owner',
        thread: { ...thread, kind: 'agent', peerUserId: null, agentId },
        item: {
          ...message,
          senderType: 'agent',
          content: '请先查看界面调整预览，确认后才会应用。',
          metadata: { uiPreferencePreview: { id: previewId } },
        },
        onConfirmUIPreferences: confirm,
      });
      expect(uiPreferencesApi.getUIPreferencePreview).toHaveBeenCalledWith(
        'owner',
        previewId,
      );
      const apply = renderer.root.findByProps({
        accessibilityLabel: '应用界面调整',
      });
      expect(confirm).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => apply.props.onPress());
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledWith(previewId, 3);
    },
  );

  it.each([
    ['ordinary Agent', 'comic-diary', {}],
    ['user message', 'ui-agent', { senderType: 'user' }],
    ['recalled message', 'ui-agent', { recalledAt: '2026-11-11T00:00:00Z' }],
    ['deleted message', 'ui-agent', { deletedAt: '2026-11-11T00:00:00Z' }],
    ['unconfirmed local message', 'ui-agent', { localStatus: 'sending' }],
  ] as const)(
    'does not load or confirm a UI preview from %s',
    async (_label, agentId, overrides) => {
      const confirm = jest.fn(async () => undefined);
      await renderMessage({
        token: 'owner',
        thread: { ...thread, kind: 'agent', peerUserId: null, agentId },
        item: {
          ...message,
          senderType: 'agent',
          metadata: {
            uiPreferencePreview: {
              id: '224348d9-e2a3-4b52-97e9-03d2c3016542',
            },
          },
          ...overrides,
        },
        onConfirmUIPreferences: confirm,
      });
      expect(uiPreferencesApi.getUIPreferencePreview).not.toHaveBeenCalled();
      expect(
        renderer.root.findAllByProps({ accessibilityLabel: '应用界面调整' }),
      ).toHaveLength(0);
      expect(confirm).not.toHaveBeenCalled();
    },
  );

  it('shares/copies the real message and passes its context to Butler', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
    });
    const props = await renderMessage();
    const surface = renderer.root.findByType(AIAssistGestureSurface);
    const object: AIAssistObjectReference = surface.props.object;
    const actions: AIAssistAction[] = surface.props.actions;
    expect(object).toMatchObject({
      kind: 'chat-message',
      id: message.id,
      metadata: { content: message.content, threadId: thread.id },
    });
    expect(actions.map(action => action.direction)).toEqual([
      'up',
      'right',
      'down',
      'left',
    ]);
    expect(actions.map(action => action.label)).toEqual([
      '分享',
      '妙管家',
      '复制',
      '更多',
    ]);

    await ReactTestRenderer.act(() => actions[0].onSelect(object));
    expect(share).toHaveBeenCalledWith({ message: message.content });
    await ReactTestRenderer.act(() => actions[1].onSelect(object));
    expect(mockAssist.askButler).toHaveBeenCalledWith(object);
    await ReactTestRenderer.act(() => actions[2].onSelect(object));
    expect(Clipboard.setString).toHaveBeenCalledWith(message.content);
    expect(props.onActionMessage).toHaveBeenCalledWith('消息已复制');
  });

  it('closes the global menu before opening local More at the message point', async () => {
    const order: string[] = [];
    mockAssist.dismiss.mockImplementation(() => order.push('dismiss'));
    const measureInWindow = jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(callback => callback(12, 100, 320, 96));
    const onOpenMessageMenu = jest.fn(() => order.push('more'));
    await renderMessage({ onOpenMessageMenu });
    const surface = renderer.root.findByType(AIAssistGestureSurface);
    const more: AIAssistAction = surface.props.actions.find(
      (action: AIAssistAction) => action.direction === 'left',
    );
    await ReactTestRenderer.act(() =>
      more.onSelect(surface.props.object, { x: 180, y: 260 }),
    );
    expect(order).toEqual(['dismiss', 'more']);
    expect(measureInWindow).toHaveBeenCalled();
    expect(onOpenMessageMenu).toHaveBeenCalledWith(
      message,
      true,
      { x: 180, y: 260 },
      { x: 12, y: 100, width: 320, height: 96 },
      undefined,
      expect.any(Function),
    );
  });

  it('opens the Miaoxun tools first and shows message actions after selecting More', async () => {
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(callback => callback(12, 100, 320, 210));
    const onOpenMessageMenu = jest.fn();
    await renderMessage({ onOpenMessageMenu });
    const surface = renderer.root
      .findAllByProps({
        testID: `chat-message-assist-${message.id}`,
      })
      .find(node => typeof node.props.onLongPress === 'function');
    await ReactTestRenderer.act(() => surface!.props.onLongPress(touchEvent));
    expect(onOpenMessageMenu).not.toHaveBeenCalled();
    expect(mockAssist.open).toHaveBeenCalledTimes(1);
    const { actions, object, point } = mockAssist.open.mock.calls[0][0];
    expect(point).toEqual({ x: 180, y: 260 });
    await ReactTestRenderer.act(() =>
      actions
        .find((action: AIAssistAction) => action.label === '更多')
        .onSelect(object, point),
    );
    expect(onOpenMessageMenu).toHaveBeenCalledWith(
      message,
      true,
      { x: 180, y: 260 },
      { x: 12, y: 100, width: 320, height: 210 },
      undefined,
      expect.any(Function),
    );
  });

  it.each([
    ['image', 'image/jpeg', '', 'chat-attachment-image', 'show-menu'],
    ['file', 'text/plain', '', 'chat-attachment-file', 'message-actions'],
    ['audio', 'audio/mp4', '[语音]', 'chat-attachment-audio', 'show-menu'],
  ] as const)(
    'renders standalone %s as one message surface and exposes its context menu',
    async (kind, mimeType, content, testID, actionName) => {
      const id = '123e4567-e89b-12d3-a456-426614174001';
      jest
        .spyOn(View.prototype, 'measureInWindow')
        .mockImplementation(callback => callback(12, 100, 320, 210));
      const onOpenMessageMenu = jest.fn();
      await renderMessage({
        token: 'synthetic',
        item: {
          ...message,
          content,
          metadata: {
            ...message.metadata,
            attachments: [
              {
                kind,
                mimeType,
                id,
                title: kind,
                filename: kind,
                byteSize: 12,
                durationMs: kind === 'audio' ? 3300 : null,
                downloadPath: `/api/chat-attachments/${id}/content`,
                data: {},
              },
            ],
          },
        },
        onOpenMessageMenu,
        messageEnhancement: (
          <Text testID="adjacent-message-enhancement">附加结果</Text>
        ),
      });
      const surface = renderer.root.findByType(AIAssistGestureSurface);
      expect(StyleSheet.flatten(surface.props.style)).toMatchObject({
        backgroundColor: 'transparent',
        borderWidth: 0,
        paddingVertical: 0,
      });
      expect(surface.props.accessible).toBe(false);
      expect(surface.props.passive).toBe(kind === 'image' || kind === 'audio');
      expect(
        (surface.props.actions as AIAssistAction[]).map(action => action.label),
      ).toEqual(kind === 'image' ? ['更多'] : ['妙管家', '更多']);
      const enhancement = (node: ReactTestRenderer.ReactTestInstance) =>
        node.type === Text &&
        node.props.testID === 'adjacent-message-enhancement';
      const column = renderer.root
        .findAllByType(View)
        .find(node => node.props.style?.[0] === chatLayoutStyles.content);
      expect(column?.findAll(enhancement)).toHaveLength(1);
      expect(surface.findAll(enhancement)).toHaveLength(0);
      expect(
        renderer.root.findAllByProps({
          testID: `chat-message-content-${message.id}`,
        }),
      ).toHaveLength(0);

      const control = renderer.root
        .findAllByProps({ testID })
        .find(node => typeof node.props.onLongPress === 'function');
      expect(control?.props.accessibilityRole).toBe('button');
      if (kind !== 'file') {
        expect(control?.props.delayLongPress).toBe(420);
        expect(control?.props.accessibilityActions).toContainEqual({
          name: 'show-menu',
          label: '妙讯工具',
        });
      }
      await ReactTestRenderer.act(() => control!.props.onLongPress(touchEvent));
      await ReactTestRenderer.act(() =>
        control!.props.onAccessibilityAction({ nativeEvent: { actionName } }),
      );
      expect(onOpenMessageMenu).not.toHaveBeenCalled();
      expect(mockAssist.open).toHaveBeenCalledTimes(2);
      for (const [opened] of mockAssist.open.mock.calls) {
        expect(
          opened.actions.map((action: AIAssistAction) => action.label),
        ).toEqual(kind === 'image' ? ['更多'] : ['妙管家', '更多']);
        await ReactTestRenderer.act(() =>
          opened.actions
            .find((action: AIAssistAction) => action.label === '更多')
            .onSelect(opened.object, opened.point),
        );
      }
      expect(onOpenMessageMenu).toHaveBeenCalledTimes(2);
      expect(onOpenMessageMenu.mock.calls[0][4]).toBe(id);
      expect(onOpenMessageMenu.mock.calls[1][4]).toBe(id);
    },
  );

  it('offers the selected photo to Butler and anchors More to the same tile', async () => {
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(function (
        this: { props: { testID?: string; accessibilityLabel?: string } },
        report,
      ) {
        if (this.props.testID === 'chat-attachment-image') {
          const secondImage = this.props.accessibilityLabel?.endsWith('2.jpg');
          report(secondImage ? 180 : 94, 230, 82, 82);
        } else report(12, 100, 320, 210);
      });
    const attachments = [1, 2].map(index => {
      const id = `123e4567-e89b-12d3-a456-42661417400${index}`;
      return {
        id,
        kind: 'image' as const,
        mimeType: 'image/jpeg',
        filename: `${index}.jpg`,
        title: 'Photo',
        byteSize: 12,
        durationMs: null,
        downloadPath: `/api/chat-attachments/${id}/content`,
        data: {},
      };
    });
    const photoMessage = {
      ...message,
      content: '照片说明',
      metadata: {
        ...message.metadata,
        attachments,
        replyTo: {
          messageId: 'original',
          senderName: '朋友',
          content: '引用源消息',
        },
      },
    };
    const { onOpenMessageMenu } = await renderMessage({
      token: 'synthetic',
      chatImageAIEnabled: true,
      item: photoMessage,
    });
    const surface = renderer.root.findByType(AIAssistGestureSurface);
    expect(surface.props.passive).toBe(true);
    expect(surface.props.accessible).toBe(false);
    expect(StyleSheet.flatten(surface.props.style)).toMatchObject({
      backgroundColor: 'transparent',
      borderWidth: 0,
      paddingVertical: 0,
    });
    const texts = renderer.root
      .findAllByType(Text)
      .map(node => node.props.children);
    expect(texts).toEqual(expect.arrayContaining(['照片说明', '引用源消息']));
    const caption = renderer.root
      .findAllByProps({ testID: `chat-photo-caption-${message.id}` })
      .find(node => typeof node.props.onLongPress === 'function')!;
    expect(caption.props.accessibilityRole).toBe('text');
    expect(caption.props.accessibilityActions).toContainEqual({
      name: 'show-menu',
      label: '妙讯工具',
    });
    await ReactTestRenderer.act(() => caption.props.onLongPress(touchEvent));
    expect(mockAssist.open.mock.calls[0][0].object.kind).toBe('chat-message');
    mockAssist.open.mockClear();
    const tile = renderer.root
      .findAllByProps({
        accessibilityLabel: '查看图片 2.jpg',
      })
      .find(node => typeof node.props.onLongPress === 'function');
    expect(tile).toBeDefined();
    await ReactTestRenderer.act(() =>
      tile!.props.onAccessibilityAction({
        nativeEvent: { actionName: 'show-menu' },
      }),
    );
    await ReactTestRenderer.act(() => tile!.props.onLongPress(touchEvent));
    expect(mockAssist.open).toHaveBeenCalledTimes(2);
    const [accessibleOpen] = mockAssist.open.mock.calls[0];
    const [touchOpen] = mockAssist.open.mock.calls[1];
    expect(accessibleOpen.point).toEqual({ x: 221, y: 271 });
    expect(touchOpen.point).toEqual({ x: 180, y: 260 });
    expect(touchOpen.object).toEqual({
      kind: 'chat-image',
      id: attachments[1].id,
      title: '2.jpg',
      metadata: { threadId: thread.id, messageId: message.id },
    });
    expect(mockAssist.askButler).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() =>
      touchOpen.actions
        .find((action: AIAssistAction) => action.direction === 'right')
        .onSelect(touchOpen.object),
    );
    expect(mockAssist.askButler).toHaveBeenCalledWith(touchOpen.object);
    await ReactTestRenderer.act(() =>
      accessibleOpen.actions
        .find((action: AIAssistAction) => action.direction === 'left')
        .onSelect(accessibleOpen.object, accessibleOpen.point),
    );
    expect(onOpenMessageMenu).toHaveBeenCalledWith(
      photoMessage,
      true,
      { x: 221, y: 271 },
      { x: 180, y: 230, width: 82, height: 82 },
      attachments[1].id,
      expect.any(Function),
    );
  });

  describe('group moderator recall', () => {
    const recent: ChatMessage = {
      ...message,
      metadata: { senderUserId: 'member-2' },
      clientMessageId: 'group-qa-client',
    };
    const groupThread = {
      ...thread,
      kind: 'group',
      groupId: 'group-qa',
      groupManagementRevision: 3,
      groupMembershipStatus: 'active',
      groupRole: 'owner',
    } as const;
    const props = {
      token: 'group-qa-token',
      groupModeratedRecallEnabled: true,
      palette: palettes.light,
      language: 'zh',
      currentUserId: 'user-1',
      currentUserName: 'QA',
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
    } satisfies Partial<React.ComponentProps<typeof ChatScreen>>;

    async function renderGroup(
      overrides: Partial<React.ComponentProps<typeof ChatScreen>> = {},
      chat: Partial<ChatThread> = {},
      item: ChatMessage = {
        ...recent,
        createdAt: new Date(Date.now() - 120_000).toISOString(),
      },
    ) {
      const nextProps = {
        ...props,
        onRecallMessage: jest.fn(
          async (_id: string, _mode?: 'moderation') => undefined,
        ),
        onActionError: jest.fn(),
        ...overrides,
        thread: { ...groupThread, messages: [item], ...chat },
      };
      await ReactTestRenderer.act(async () => {
        if (renderer) renderer.update(<ChatScreen {...nextProps} />);
        else renderer = ReactTestRenderer.create(<ChatScreen {...nextProps} />);
      });
      return nextProps;
    }

    async function openMenu(item: ChatMessage, mine = false) {
      const row = renderer.root
        .findAllByType(ChatMessageItem)
        .find(node => node.props.item.id === item.id)!;
      await ReactTestRenderer.act(async () =>
        row.props.onOpenMessageMenu(
          item,
          mine,
          { x: 100, y: 120 },
          { x: 50, y: 90, width: 200, height: 40 },
        ),
      );
      return renderer.root.findByType(ChatMessageMenu);
    }

    beforeEach(() => {
      renderer = undefined as unknown as ReactTestRenderer.ReactTestRenderer;
      jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
      jest
        .spyOn(View.prototype, 'measureInWindow')
        .mockImplementation(callback => callback(0, 80, 390, 600));
      jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      jest.spyOn(groupChatApi, 'details').mockResolvedValue({
        id: 'group-qa',
        title: 'Group QA',
        announcement: '',
        revision: 3,
        role: 'admin',
        members: [
          { id: 'member-2', name: 'Member', avatarText: 'M', role: 'owner' },
          { id: 'regular', name: 'Regular', avatarText: 'R', role: 'member' },
        ],
        maxMembers: 20,
      });
    });

    it('uses the separate action and submits only once after confirmation', async () => {
      const mounted = await renderGroup();
      const target = mounted.thread.messages[0];
      const pressRecall = async () => {
        const menu = await openMenu(target);
        expect(menu.props.canRecall).toBe(false);
        await ReactTestRenderer.act(() =>
          menu
            .findAllByType(MessageInlineAction)
            .find(node => node.props.title === '其他')!
            .props.onPress(),
        );
        const action = menu
          .findAllByType(MessageInlineAction)
          .find(node => node.props.title === '管理撤回')!;
        await ReactTestRenderer.act(() => action.props.onPress());
      };
      await pressRecall();
      expect(mounted.onRecallMessage).not.toHaveBeenCalled();
      const [, , cancelOptions] = jest.mocked(Alert.alert).mock.lastCall!;
      await ReactTestRenderer.act(() => cancelOptions![0].onPress?.());
      expect(mounted.onRecallMessage).not.toHaveBeenCalled();

      await pressRecall();
      expect(jest.mocked(Alert.alert).mock.lastCall?.[1]).toContain('群成员');
      const [, , options] = jest.mocked(Alert.alert).mock.lastCall!;
      await ReactTestRenderer.act(async () => {
        options![1].onPress?.();
        options![1].onPress?.();
      });
      expect(mounted.onRecallMessage).toHaveBeenCalledTimes(1);
      expect(mounted.onRecallMessage).toHaveBeenCalledWith(
        target.id,
        'moderation',
      );
    });

    it('hides for ordinary and departed accounts and an administrator cannot recall the owner', async () => {
      const mounted = await renderGroup({}, { groupRole: 'member' });
      expect(
        (await openMenu(mounted.thread.messages[0])).props.onModerateRecall,
      ).toBeUndefined();
      const left = await renderGroup({}, { groupMembershipStatus: 'removed' });
      expect(
        (await openMenu(left.thread.messages[0])).props.onModerateRecall,
      ).toBeUndefined();
      const admin = await renderGroup({}, { groupRole: 'admin' });
      expect(
        (await openMenu(admin.thread.messages[0])).props.onModerateRecall,
      ).toBeUndefined();
      const ordinary = await renderGroup(
        {},
        { groupRole: 'admin' },
        { ...admin.thread.messages[0], metadata: { senderUserId: 'regular' } },
      );
      expect(
        (await openMenu(ordinary.thread.messages[0])).props.onModerateRecall,
      ).toEqual(expect.any(Function));
    });

    it('keeps original sender recall and hides moderator recall beyond 24 hours', async () => {
      const own = await renderGroup(
        {},
        {},
        {
          ...recent,
          metadata: { senderUserId: 'user-1' },
          createdAt: new Date(Date.now() - 30_000).toISOString(),
        },
      );
      const ownMenu = await openMenu(own.thread.messages[0], true);
      expect(ownMenu.props.canRecall).toBe(true);
      expect(ownMenu.props.onModerateRecall).toBeUndefined();
      const expired = await renderGroup(
        {},
        {},
        {
          ...recent,
          createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
        },
      );
      expect(
        (await openMenu(expired.thread.messages[0])).props.onModerateRecall,
      ).toBeUndefined();
    });

    it('rejects a stale confirmation and keeps a refused message available to read', async () => {
      const rejected = jest.fn(async () => {
        throw new MiaoxunApiError('Forbidden', {
          code: 'GROUP_MODERATED_RECALL_PERMISSION_REQUIRED',
          status: 403,
        });
      });
      const report = jest.fn();
      const mounted = await renderGroup({
        onRecallMessage: rejected,
        onActionError: report,
      });
      const target = mounted.thread.messages[0];
      const openConfirm = async () => {
        const menu = await openMenu(target);
        await ReactTestRenderer.act(() =>
          menu
            .findAllByType(MessageInlineAction)
            .find(node => node.props.title === '其他')!
            .props.onPress(),
        );
        await ReactTestRenderer.act(() =>
          menu
            .findAllByType(MessageInlineAction)
            .find(node => node.props.title === '管理撤回')!
            .props.onPress(),
        );
        return jest.mocked(Alert.alert).mock.lastCall?.[2]?.[1].onPress;
      };
      const firstConfirm = await openConfirm();
      await renderGroup(
        { onRecallMessage: rejected, onActionError: report },
        { groupRole: 'member', groupManagementRevision: 4 },
        target,
      );
      await ReactTestRenderer.act(async () => firstConfirm?.());
      expect(rejected).not.toHaveBeenCalled();
      expect(report).toHaveBeenLastCalledWith(
        '群权限或消息状态已变化，请重新打开消息菜单。',
      );

      await renderGroup(
        { onRecallMessage: rejected, onActionError: report },
        {},
        target,
      );
      const secondConfirm = await openConfirm();
      await ReactTestRenderer.act(async () => secondConfirm?.());
      expect(rejected).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenLastCalledWith(
        '群权限已变化，无法管理撤回这条消息。',
      );
      expect(
        renderer.root.findByType(ChatMessageItem).props.item.recalledAt,
      ).toBeUndefined();
    });

    it('replaces the content when a moderation update arrives and clears its quote draft', async () => {
      const mounted = await renderGroup({ initialDraft: '还未发送的草稿' });
      const original = mounted.thread.messages[0];
      const menu = await openMenu(original);
      await ReactTestRenderer.act(() => menu.props.onReply(original));
      expect(renderer.root.findByType(ChatComposer).props.replyTarget?.id).toBe(
        original.id,
      );
      await renderGroup(
        {},
        {},
        {
          ...original,
          content: '',
          metadata: { ...original.metadata, groupModeratedRecall: true },
          recalledAt: new Date().toISOString(),
        },
      );
      expect(
        renderer.root.findByType(ChatComposer).props.replyTarget,
      ).toBeNull();
      expect(renderer.root.findByType(ChatComposer).props.draft).toBe(
        '还未发送的草稿',
      );
      expect(
        renderer.root
          .findAllByType(Text)
          .some(node => node.props.children === '管理员撤回了一条消息'),
      ).toBe(true);
      expect(renderer.root.findAllByType(AIAssistGestureSurface)).toHaveLength(
        0,
      );
    });
    it('preserves the reply and clears the old keyboard focus request after mute and unmute', async () => {
      const mounted = await renderGroup({ initialDraft: '还未发送的草稿' });
      const original = mounted.thread.messages[0];
      const menu = await openMenu(original);
      await ReactTestRenderer.act(() => menu.props.onReply(original));
      const composer = () => renderer.root.findByType(ChatComposer);
      expect(composer().props.inputFocusRequest).toBe(1);
      expect(composer().props.replyTarget?.id).toBe(original.id);

      await renderGroup(
        {},
        { groupMutedUntil: new Date(Date.now() + 600_000).toISOString() },
        original,
      );
      expect(renderer.root.findAllByType(ChatComposer)).toHaveLength(0);

      await renderGroup({}, { groupMutedUntil: null }, original);
      expect(composer().props.inputFocusRequest).toBe(0);
      expect(composer().props.replyTarget?.id).toBe(original.id);
      expect(composer().props.draft).toBe('还未发送的草稿');
    });
  });

  it('does not expose message content actions after recall', async () => {
    await renderMessage({
      item: { ...message, recalledAt: '2026-09-16T08:00:30Z' },
    });
    expect(renderer.root.findAllByType(AIAssistGestureSurface)).toHaveLength(0);
  });

  it.each([
    ['same sender in a direct chat', 'direct', 'user-1', 1, false, false],
    ['same sender in a group', 'group', 'user-1', 1, false, false],
    [
      'different group sender with the same name',
      'group',
      'user-2',
      1,
      false,
      true,
    ],
    ['same sender after a time separator', 'direct', 'user-1', 5, false, true],
    [
      'same sender following a recalled message',
      'direct',
      'user-1',
      1,
      true,
      true,
    ],
    ['same sender in an Agent chat', 'agent', 'user-1', 1, false, true],
  ] as const)(
    'shows the sender heading only at a conversation boundary for %s',
    async (
      _scenario,
      kind,
      senderUserId,
      elapsedMinutes,
      recalled,
      visible,
    ) => {
      const renderUserAvatar = jest.fn(() => <View />);
      await renderMessage({
        thread: { ...thread, kind },
        previousMessage: {
          ...message,
          id: 'previous',
          createdAt: new Date(
            Date.parse(message.createdAt!) - elapsedMinutes * 60_000,
          ).toISOString(),
          metadata: { senderUserId },
          ...(recalled ? { recalledAt: message.createdAt } : {}),
        },
        renderUserAvatar,
      });
      expect(renderUserAvatar).toHaveBeenCalledTimes(visible ? 1 : 0);
    },
  );

  it.each(['sending', 'failed'] as const)(
    'labels a %s attachment-only message before its thumbnail is available',
    async localStatus => {
      const item: ChatMessage = {
        ...message,
        content: '',
        localStatus,
        metadata: { attachmentIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'] },
      };
      const props = await renderMessage({ item });
      const body = renderer.root.findByProps({
        testID: `chat-message-content-${item.id}`,
      });
      expect(body.props.children).toBe('附件消息');
      const surface = renderer.root.findByType(AIAssistGestureSurface);
      expect(surface.props.accessibilityLabel).toBe('附件消息');
      if (localStatus === 'failed') {
        ReactTestRenderer.act(() => surface.props.onPress());
        expect(props.onRetrySend).toHaveBeenCalledWith(item);
      } else expect(surface.props.onPress).toBeUndefined();
    },
  );

  it('keeps long text, reply context and failed-send retry in the compact chat layout', async () => {
    const content = `${'很长的消息内容'.repeat(
      80,
    )}\n${'https://example.com/'.repeat(15)}`;
    const item: ChatMessage = {
      ...message,
      content,
      localStatus: 'failed',
      metadata: {
        ...message.metadata,
        replyTo: { senderName: '朋友', content: '原始引用内容' },
      },
    };
    const renderUserAvatar = jest.fn(() => <View testID="real-user-avatar" />);
    const props = await renderMessage({
      item,
      currentUserAvatarConfig: emptyProfile.avatarConfig,
      renderUserAvatar,
    });
    expect(renderUserAvatar).toHaveBeenCalledWith(
      expect.objectContaining({
        config: emptyProfile.avatarConfig,
        size: 36,
      }),
    );
    const body = renderer.root.findByProps({
      testID: `chat-message-content-${item.id}`,
    });
    expect(body.props.children).toBe(content);
    expect(body.props.numberOfLines).toBeUndefined();
    expect(StyleSheet.flatten(body.props.style).height).toBeUndefined();
    const surface = renderer.root.findByType(AIAssistGestureSurface);
    // Asserted against the token rather than a literal, so a palette pass
    // cannot leave this test asserting a colour the app no longer uses.
    expect(StyleSheet.flatten(surface.props.style)).toMatchObject({
      width: 'auto',
      maxWidth: '86%',
      borderRadius: 10,
      borderTopLeftRadius: 10,
      borderTopRightRadius: 10,
      backgroundColor: productColors.border,
    });
    const texts = renderer.root
      .findAllByType(Text)
      .map(node => node.props.children);
    expect(texts).toContain('原始引用内容');
    expect(texts).toContain('发送失败，点击重试');
    expect(texts).not.toContain('我');
    await ReactTestRenderer.act(() => surface.props.onPress());
    expect(props.onRetrySend).toHaveBeenCalledWith(item);
  });

  it('keeps the chat composer focused on voice mode, native editing and sending', async () => {
    const onSend = jest.fn();
    const onChangeDraft = jest.fn();
    const onFocusInput = jest.fn();
    const onStartLongSpeech = jest.fn();
    const onFinishLongSpeech = jest.fn();
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      threadTitle: thread.title,
      draft: '待编辑的内容',
      isSending: false,
      isRecognizingSpeech: false,
      replyTarget: null,
      onChangeDraft,
      onClearReplyTarget: jest.fn(),
      onFocusInput,
      onStartLongSpeech,
      onFinishLongSpeech,
      onSend,
    };
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<ChatComposer {...props} />);
    });
    const input = renderer.root.findByType(TextInput);
    expect(input.props.onLongPress).toBeUndefined();
    expect(input.props.contextMenuHidden).not.toBe(true);
    await ReactTestRenderer.act(() => input.props.onChangeText('新的内容'));
    expect(onChangeDraft).toHaveBeenCalledWith('新的内容');
    await ReactTestRenderer.act(() => input.props.onFocus());
    expect(onFocusInput).toHaveBeenCalledTimes(1);
    expect(input.props.returnKeyType).toBe('send');
    expect(input.props.submitBehavior).toBe('submit');
    expect(
      renderer.root.findByProps({ accessibilityLabel: '更多功能' }).props
        .accessibilityState.disabled,
    ).toBe(false);
    const speechToggle = renderer.root
      .findAllByProps({ accessibilityLabel: '切换语音输入' })
      .find(node => typeof node.props.onPress === 'function');
    expect(speechToggle).toBeTruthy();
    await ReactTestRenderer.act(() => speechToggle!.props.onPress());
    const holdToTalk = renderer.root.findByProps({
      accessibilityLabel: '按住转文字',
    });
    await ReactTestRenderer.act(() => holdToTalk.props.onLongPress());
    await ReactTestRenderer.act(() => holdToTalk.props.onPressOut());
    expect(onStartLongSpeech).toHaveBeenCalledTimes(1);
    expect(onFinishLongSpeech).toHaveBeenCalledTimes(1);
    expect(
      renderer.root.findAllByProps({ testID: 'chat-draft-assist' }),
    ).toHaveLength(0);
    expect(
      renderer.root
        .findAllByType(Text)
        .map(node => node.props.children)
        .flat(),
    ).not.toContain('妙管家');
    expect(onSend).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '发送消息' })
        .props.onPress(),
    );
    expect(onSend).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(() => {
      renderer.update(<ChatComposer {...props} draft="   " />);
    });
    expect(
      renderer.root.findAllByProps({ testID: 'chat-draft-assist' }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: '发送消息' }),
    ).toHaveLength(0);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('renders Butler quick-command capsules without sending on tap', async () => {
    const onChangeDraft = jest.fn();
    const onQuickCommand = jest.fn();
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ChatComposer
          palette={palettes.light}
          language="zh"
          threadTitle="妙讯管家"
          draft=""
          isSending={false}
          isRecognizingSpeech={false}
          replyTarget={null}
          quickCommands={['生成今日待办', '今晚只提醒紧急事项']}
          onQuickCommand={onQuickCommand}
          onChangeDraft={onChangeDraft}
          onClearReplyTarget={jest.fn()}
          onFocusInput={jest.fn()}
          onSend={jest.fn()}
        />,
      );
    });
    const command = renderer.root.findByProps({
      accessibilityLabel: '使用快捷指令：生成今日待办',
    });
    expect(
      renderer.root.findByProps({ testID: 'chat-quick-commands' }),
    ).toBeDefined();
    const quickCommandScroller = renderer.root.findByProps({
      testID: 'chat-quick-commands',
    });
    expect(StyleSheet.flatten(quickCommandScroller.props.style)).toEqual(
      expect.objectContaining({ overflow: 'hidden', flexShrink: 1 }),
    );
    expect(quickCommandScroller.props.onMoveShouldSetResponderCapture).toEqual(
      expect.any(Function),
    );
    await ReactTestRenderer.act(() => command.props.onPress());
    expect(onQuickCommand).toHaveBeenCalledWith('生成今日待办');
    expect(onChangeDraft).not.toHaveBeenCalled();
  });

  it('keeps attachment tools separate from quick-command draft insertion', async () => {
    const onQuickCommand = jest.fn();
    const onComposerTool = jest.fn();
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ChatComposer
          palette={palettes.light}
          language="zh"
          threadTitle="妙讯管家"
          draft=""
          isSending={false}
          isRecognizingSpeech={false}
          replyTarget={null}
          onQuickCommand={onQuickCommand}
          onComposerTool={onComposerTool}
          onChangeDraft={jest.fn()}
          onClearReplyTarget={jest.fn()}
          onFocusInput={jest.fn()}
          onSend={jest.fn()}
        />,
      );
    });
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    expect(
      renderer.root.findByProps({ accessibilityLabel: '聊天扩展功能' }),
    ).toBeDefined();
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '添加相册' })
        .props.onPress(),
    );
    expect(onComposerTool).toHaveBeenCalledWith('相册');
    expect(onQuickCommand).not.toHaveBeenCalled();
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: '聊天扩展功能' }),
    ).toHaveLength(0);
  });

  it('closes attachment tools when the message input receives focus', async () => {
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ChatComposer
          palette={palettes.light}
          language="zh"
          threadTitle="妙讯管家"
          draft=""
          isSending={false}
          isRecognizingSpeech={false}
          replyTarget={null}
          onChangeDraft={jest.fn()}
          onClearReplyTarget={jest.fn()}
          onFocusInput={jest.fn()}
          onSend={jest.fn()}
        />,
      );
    });
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      renderer.root.findByType(TextInput).props.onFocus(),
    );
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: '聊天扩展功能' }),
    ).toHaveLength(0);
  });

  it('handles Android Back in the composer panel before leaving the chat', async () => {
    const platform = Platform.OS;
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    let onSystemBack: (() => boolean | null | undefined) | undefined;
    const listener = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((event, callback) => {
        onSystemBack = () => callback({ type: event, timeStamp: Date.now() });
        return { remove: jest.fn() };
      });
    const onBack = jest.fn();
    const button = (label: string) =>
      renderer.root.findByProps({ accessibilityLabel: label });
    try {
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(
          <ChatScreen
            palette={palettes.light}
            language="zh"
            currentUserId="user-1"
            currentUserName="Gary"
            thread={thread}
            agents={[]}
            renderUserAvatar={() => <View />}
            onBack={onBack}
            onSend={jest.fn()}
            onDeleteMessage={jest.fn()}
            onRecallMessage={jest.fn()}
            onSetMuted={jest.fn(async () => undefined)}
            onActionError={jest.fn()}
          />,
        );
      });
      const editor = renderer.root.findByType(TextInput);
      ReactTestRenderer.act(() => editor.props.onChangeText('保留文字'));
      ReactTestRenderer.act(() => button('更多功能').props.onPress());
      expect(button('聊天扩展功能')).toBeDefined();
      ReactTestRenderer.act(() => expect(onSystemBack?.()).toBe(true));
      expect(
        renderer.root.findAllByProps({ accessibilityLabel: '聊天扩展功能' }),
      ).toHaveLength(0);
      expect(renderer.root.findByType(TextInput).props.value).toBe('保留文字');
      expect(onBack).not.toHaveBeenCalled();
      ReactTestRenderer.act(() => expect(onSystemBack?.()).toBe(true));
      expect(onBack).toHaveBeenCalledTimes(1);
    } finally {
      listener.mockRestore();
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: platform,
      });
    }
  });

  it('keeps the shortcut row horizontally scrollable and leaves multiline sizing to native layout', async () => {
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ChatComposer
          palette={palettes.light}
          language="zh"
          threadTitle="妙讯管家"
          draft={'今晚只提醒紧急事项\n请保留第二行'}
          isSending={false}
          isRecognizingSpeech={false}
          replyTarget={null}
          quickCommands={['一', '二', '三']}
          onChangeDraft={jest.fn()}
          onClearReplyTarget={jest.fn()}
          onFocusInput={jest.fn()}
          onSend={jest.fn()}
        />,
      );
    });
    const quickCommands = renderer.root.findByProps({
      testID: 'chat-quick-commands',
    });
    expect(quickCommands.props.onResponderMove).toEqual(expect.any(Function));
    expect(StyleSheet.flatten(quickCommands.props.style)).toEqual(
      expect.objectContaining({ width: '100%', flexShrink: 1 }),
    );
    const input = renderer.root.findByType(TextInput);
    expect(StyleSheet.flatten(input.props.style)).toEqual(
      expect.objectContaining({ textAlignVertical: 'top' }),
    );
    expect(StyleSheet.flatten(input.props.style).height).toBeUndefined();
    expect(StyleSheet.flatten(input.props.style)).toEqual(
      expect.objectContaining({ minHeight: 24, maxHeight: 112, padding: 0 }),
    );
    await ReactTestRenderer.act(() =>
      input.props.onChangeText('第一行\n第二行\n第三行'),
    );
    expect(StyleSheet.flatten(input.props.style).height).toBeUndefined();
  });

  it('does not turn a horizontal shortcut swipe into a draft insertion', async () => {
    const onQuickCommand = jest.fn();
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ChatComposer
          palette={palettes.light}
          language="zh"
          threadTitle="妙讯管家"
          draft=""
          isSending={false}
          isRecognizingSpeech={false}
          replyTarget={null}
          quickCommands={['生成今日待办', '今晚只提醒紧急事项']}
          onQuickCommand={onQuickCommand}
          onChangeDraft={jest.fn()}
          onClearReplyTarget={jest.fn()}
          onFocusInput={jest.fn()}
          onSend={jest.fn()}
        />,
      );
    });
    const scroller = renderer.root.findByProps({
      testID: 'chat-quick-commands',
    });
    const command = renderer.root.findByProps({
      accessibilityLabel: '使用快捷指令：今晚只提醒紧急事项',
    });
    const touchStart = { nativeEvent: { pageX: 760, pageY: 1680 } };
    const touchMove = { nativeEvent: { pageX: 280, pageY: 1680 } };
    await ReactTestRenderer.act(() =>
      scroller.props.onStartShouldSetResponderCapture(touchStart),
    );
    expect(scroller.props.onMoveShouldSetResponderCapture(touchMove)).toBe(
      true,
    );
    await ReactTestRenderer.act(() => scroller.props.onResponderGrant());
    await ReactTestRenderer.act(() =>
      scroller.props.onResponderMove(touchMove),
    );
    await ReactTestRenderer.act(() =>
      scroller.props.onResponderRelease(touchMove),
    );
    await ReactTestRenderer.act(() =>
      command.props.onPressIn({ nativeEvent: { pageX: 760, pageY: 1680 } }),
    );
    await ReactTestRenderer.act(() =>
      command.props.onPressMove({ nativeEvent: { pageX: 280, pageY: 1680 } }),
    );
    await ReactTestRenderer.act(() => command.props.onPress());
    expect(onQuickCommand).not.toHaveBeenCalled();
  });

  it('does not submit a shortcut after a sustained touch', async () => {
    jest.useFakeTimers();
    const onQuickCommand = jest.fn();
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ChatComposer
          palette={palettes.light}
          language="zh"
          threadTitle="妙讯管家"
          draft=""
          isSending={false}
          isRecognizingSpeech={false}
          replyTarget={null}
          quickCommands={['生成今日待办']}
          onQuickCommand={onQuickCommand}
          onChangeDraft={jest.fn()}
          onClearReplyTarget={jest.fn()}
          onFocusInput={jest.fn()}
          onSend={jest.fn()}
        />,
      );
    });
    const command = renderer.root.findByProps({
      accessibilityLabel: '使用快捷指令：生成今日待办',
    });
    await ReactTestRenderer.act(() =>
      command.props.onPressIn({ nativeEvent: { pageX: 100, pageY: 100 } }),
    );
    await ReactTestRenderer.act(() => jest.advanceTimersByTime(450));
    await ReactTestRenderer.act(() => command.props.onPress());
    expect(onQuickCommand).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('delegates delete confirmation to the chat and keeps Recall permission gated', async () => {
    const onDeleteMessage = jest.fn();
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ChatMessageMenu
          palette={palettes.light}
          language="zh"
          selectedMessage={message}
          position={{ x: 12, y: 120, isMine: true, arrowPlacement: 'bottom' }}
          arrowLeft={34}
          canRecall={false}
          onClose={jest.fn()}
          onReply={jest.fn()}
          onDeleteMessage={onDeleteMessage}
          onRecallMessage={jest.fn()}
          onActionMessage={jest.fn()}
        />,
      );
    });
    const actions = renderer.root.findAllByType(MessageInlineAction);
    expect(actions.some(action => action.props.title === '复制')).toBe(true);
    expect(actions.some(action => action.props.title === '撤回')).toBe(false);
    await ReactTestRenderer.act(() =>
      actions.find(action => action.props.title === '复制')!.props.onPress(),
    );
    expect(Clipboard.setString).toHaveBeenCalledWith(message.content);
    await ReactTestRenderer.act(() =>
      actions.find(action => action.props.title === '删除')!.props.onPress(),
    );
    expect(onDeleteMessage).toHaveBeenCalledWith(message.id);
  });

  it('wraps additional toolbar actions at large font sizes across layout changes', async () => {
    const onForward = jest.fn();
    const onClose = jest.fn();
    const menu = (menuWidth: number, y: number) => (
      <ChatMessageMenu
        palette={palettes.light}
        language="en"
        selectedMessage={message}
        position={{
          x: 12,
          y,
          isMine: false,
          arrowPlacement: 'top',
          fontScale: 2,
          menuWidth,
        }}
        arrowLeft={30}
        canRecall={false}
        onClose={onClose}
        onReply={jest.fn()}
        onDeleteMessage={jest.fn()}
        onRecallMessage={jest.fn()}
        onActionMessage={jest.fn()}
        onForward={onForward}
        onSelectMessages={jest.fn()}
        onModerateRecall={jest.fn()}
      />
    );
    const actions = () => renderer.root.findAllByType(MessageInlineAction);
    const titles = () => actions().map(action => action.props.title);
    const press = async (title: string) =>
      ReactTestRenderer.act(async () =>
        actions()
          .find(action => action.props.title === title)!
          .props.onPress(),
      );

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(menu(296, 80));
    });
    expect(titles()).toEqual(['Reply', 'Copy', 'Other']);
    expect(actions()[2].props.style.width).toBeGreaterThanOrEqual(44);
    await press('Other');
    const toolbar = () => renderer.root.findByType(ScrollView);
    expect(toolbar().props.horizontal).toBe(false);
    expect(
      StyleSheet.flatten(toolbar().props.contentContainerStyle).flexWrap,
    ).toBe('wrap');
    expect(titles()).toEqual([
      'Forward',
      'Select',
      'Delete',
      'Moderator recall',
      'Back',
    ]);
    expect(actions()[3].props.style.width).toBeGreaterThanOrEqual(44);
    expect(actions()[3].props.style.minHeight).toBeGreaterThanOrEqual(44);
    await ReactTestRenderer.act(async () => renderer.update(menu(304, 44)));
    expect(titles()).toContain('Back');
    expect(onClose).not.toHaveBeenCalled();
    await press('Forward');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onForward).toHaveBeenCalledWith(message);
  });

  it('offers reporting in the overflow only for eligible received messages', async () => {
    const onReport = jest.fn();
    const onClose = jest.fn();
    const renderMenu = (isMine: boolean, selectedMessage = message) => (
      <ChatMessageMenu
        palette={palettes.light}
        language="en"
        selectedMessage={selectedMessage}
        position={{ x: 12, y: 80, isMine, arrowPlacement: 'top' }}
        arrowLeft={30}
        canRecall={false}
        onClose={onClose}
        onReply={jest.fn()}
        onDeleteMessage={jest.fn()}
        onRecallMessage={jest.fn()}
        onActionMessage={jest.fn()}
        onReport={onReport}
      />
    );
    const action = (title: string) =>
      renderer.root
        .findAllByType(MessageInlineAction)
        .find(node => node.props.title === title);
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(renderMenu(false));
    });
    await ReactTestRenderer.act(async () => action('Other')!.props.onPress());
    await ReactTestRenderer.act(async () => action('Report')!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onReport).toHaveBeenCalledWith(message);
    await ReactTestRenderer.act(async () => renderer.update(renderMenu(true)));
    expect(action('Report')).toBeUndefined();
    await ReactTestRenderer.act(async () =>
      renderer.update(
        renderMenu(false, { ...message, localStatus: 'sending' }),
      ),
    );
    expect(action('Report')).toBeUndefined();
  });

  it('uses a compact single row for additional actions when the keyboard leaves little space', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatMessageMenu
          palette={palettes.light}
          language="en"
          selectedMessage={message}
          position={{
            x: 12,
            y: 1,
            isMine: false,
            arrowPlacement: 'top',
            height: 46,
            viewportHeight: 48,
            anchored: false,
            fontScale: 2,
          }}
          arrowLeft={30}
          canRecall={false}
          onClose={jest.fn()}
          onReply={jest.fn()}
          onDeleteMessage={jest.fn()}
          onRecallMessage={jest.fn()}
          onActionMessage={jest.fn()}
          onShare={jest.fn()}
        />,
      );
    });
    await ReactTestRenderer.act(async () =>
      renderer.root
        .findAllByType(MessageInlineAction)
        .find(action => action.props.title === 'Other')!
        .props.onPress(),
    );
    expect(renderer.root.findByType(ScrollView).props.horizontal).toBe(true);
    const compactActions = renderer.root.findAllByType(MessageInlineAction);
    expect(compactActions.map(action => action.props.title)).toContain('Share');
    for (const action of compactActions) {
      expect(action.props.icon).toBeUndefined();
      expect(action.props.labelLines).toBe(1);
    }
  });

  it('uses a scrollable row when the anchor side cannot show the entire grid', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatMessageMenu
          palette={palettes.light}
          language="en"
          selectedMessage={message}
          position={{
            x: 12,
            y: 200,
            isMine: false,
            arrowPlacement: 'bottom',
            height: 72,
            viewportHeight: 550,
            anchorSpace: 120,
          }}
          arrowLeft={30}
          canRecall
          onClose={jest.fn()}
          onReply={jest.fn()}
          onDeleteMessage={jest.fn()}
          onRecallMessage={jest.fn()}
          onActionMessage={jest.fn()}
          onModerateRecall={jest.fn()}
          onShare={jest.fn()}
          onTranscribe={jest.fn()}
          onTranslate={jest.fn()}
        />,
      );
    });
    await ReactTestRenderer.act(async () =>
      renderer.root
        .findAllByType(MessageInlineAction)
        .find(action => action.props.title === 'Other')!
        .props.onPress(),
    );
    const panel = StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'chat-message-action-menu' }).props
        .style,
    );
    const toolbar = renderer.root.findByType(ScrollView);
    expect(toolbar.props.horizontal).toBe(true);
    expect(toolbar.props.showsHorizontalScrollIndicator).toBe(true);
    expect(panel.height).toBe(72);
    expect(panel.top + panel.height).toBe(272);
  });

  it('selects in the original timeline and shares delete confirmation with single-message actions', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.mocked(useReduceMotion).mockReturnValue(true);
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => undefined);
    jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(callback => callback(0, 80, 390, 600));
    const second = { ...message, id: 'message-2', content: '第二条' };
    const onDeleteMessage = jest.fn(async () => undefined);
    const onBatchDeleteMessages = jest.fn(async (ids: string[]) =>
      ids.map(messageId => ({ messageId, status: 'deleted' as const })),
    );
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        chatWithOverlays({
          ...comicChatProps(),
          thread: { ...thread, messages: [message, second] },
          onDeleteMessage,
          onBatchDeleteMessages,
        }),
      );
    });
    const press = (id: string) =>
      renderer.root
        .findAllByProps({ testID: id })
        .find(node => typeof node.props.onPress === 'function')!;
    const action = (title: string) =>
      renderer.root
        .findAllByType(MessageInlineAction)
        .find(node => node.props.title === title)!;
    const openMenu = () =>
      ReactTestRenderer.act(async () => {
        renderer.root
          .findAllByType(ChatMessageItem)[0]
          .props.onOpenMessageMenu(
            message,
            true,
            { x: 100, y: 100 },
            { x: 50, y: 50, width: 200, height: 120 },
          );
      });
    const timeline = renderer.root.findByType(FlatList).instance;
    await openMenu();
    await ReactTestRenderer.act(async () => action('多选').props.onPress());
    expect(renderer.root.findByType(FlatList).instance).toBe(timeline);
    expect(renderer.root.findByType(FlatList).props.scrollEnabled).toBe(true);
    expect(renderer.root.findAllByType(ChatComposer)).toHaveLength(0);
    expect(
      press('chat-select-message-message-1').props.accessibilityState.checked,
    ).toBe(true);

    await ReactTestRenderer.act(async () =>
      press('chat-select-message-message-2').props.onPress(),
    );
    await ReactTestRenderer.act(async () =>
      press('chat-selection-delete').props.onPress(),
    );
    await ReactTestRenderer.act(async () =>
      press('chat-delete-cancel').props.onPress(),
    );
    await ReactTestRenderer.act(async () => {
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
    });
    expect(focus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        props: expect.objectContaining({ testID: 'chat-selection-delete' }),
      }),
      'focus',
    );
    expect(onBatchDeleteMessages).not.toHaveBeenCalled();
    expect(
      press('chat-select-message-message-2').props.accessibilityState.checked,
    ).toBe(true);
    await ReactTestRenderer.act(async () =>
      press('chat-selection-delete').props.onPress(),
    );
    await ReactTestRenderer.act(async () =>
      press('chat-delete-confirm').props.onPress(),
    );
    expect(onBatchDeleteMessages).toHaveBeenCalledWith([
      'message-1',
      'message-2',
    ]);
    expect(renderer.root.findByType(FlatList).instance).toBe(timeline);
    expect(renderer.root.findByType(ChatComposer)).toBeDefined();

    await openMenu();
    await ReactTestRenderer.act(async () => action('其他').props.onPress());
    await ReactTestRenderer.act(async () => action('删除').props.onPress());
    expect(onDeleteMessage).not.toHaveBeenCalled();
    expect(
      renderer.root.findByProps({ testID: 'chat-delete-preview' }).props
        .children,
    ).toBe(message.content);
    await ReactTestRenderer.act(async () =>
      press('chat-delete-confirm').props.onPress(),
    );
    expect(onDeleteMessage).toHaveBeenCalledWith('message-1');
  });

  it('keeps the original chat and only unconfirmed selections after partial forwarding', async () => {
    jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(callback => callback(0, 80, 390, 600));
    const second = { ...message, id: 'message-2', content: '第二条' };
    const destination = { ...thread, id: 'target', messages: [] };
    const forward = jest
      .spyOn(messageApi, 'forwardMessage')
      .mockResolvedValue({ messages: [] })
      .mockRejectedValueOnce(new Error('Network error'));
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatForwardHarness>
          <ChatScreen
            token="owner"
            thread={{ ...thread, messages: [message, second] }}
            forwardTargets={[destination]}
            palette={palettes.light}
            language="zh"
            currentUserId="user-1"
            currentUserName="Gary"
            agents={[]}
            renderUserAvatar={() => <View />}
            onBack={jest.fn()}
            onSend={jest.fn()}
            onSetMuted={jest.fn(async () => undefined)}
            onDeleteMessage={jest.fn()}
            onRecallMessage={jest.fn()}
            onForwardComplete={jest.fn()}
            onActionError={jest.fn()}
          />
        </ChatForwardHarness>,
      );
    });
    const press = (id: string) =>
      ReactTestRenderer.act(async () =>
        renderer.root
          .findAllByProps({ testID: id })
          .find(node => typeof node.props.onPress === 'function')!
          .props.onPress(),
      );
    const timeline = renderer.root.findByType(FlatList).instance;
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findAllByType(ChatMessageItem)[0]
        .props.onOpenMessageMenu(
          message,
          true,
          { x: 100, y: 100 },
          { x: 50, y: 50, width: 200, height: 120 },
        );
    });
    const menuAction = (title: string) =>
      renderer.root
        .findAllByType(MessageInlineAction)
        .find(node => node.props.title === title);
    if (!menuAction('多选'))
      await ReactTestRenderer.act(async () =>
        menuAction('其他')!.props.onPress(),
      );
    await ReactTestRenderer.act(async () =>
      menuAction('多选')!.props.onPress(),
    );
    await press('chat-select-message-message-2');
    await press('chat-selection-forward');
    expect(
      renderer.root.findByProps({ testID: 'stack-screen-ChatForward' }),
    ).toBeDefined();
    await press('chat-forward-choice-target');
    await press('chat-forward-confirm');
    await press('chat-forward-cancel');
    expect(
      renderer.root.findAllByProps({ testID: 'stack-screen-ChatForward' }),
    ).toHaveLength(0);
    expect(renderer.root.findByType(FlatList).instance).toBe(timeline);
    const checked = (id: string) =>
      renderer.root.findByProps({ testID: `chat-select-message-${id}` }).props
        .accessibilityState.checked;
    expect(checked(message.id)).toBe(true);
    expect(checked(second.id)).toBe(false);
    await press('chat-selection-forward');
    await press('chat-forward-choice-target');
    await press('chat-forward-confirm');
    expect(forward.mock.calls.map(args => args[1])).toEqual([
      message.id,
      second.id,
      message.id,
    ]);
    expect(forward.mock.calls[2]).toEqual(forward.mock.calls[0]);
    expect(renderer.root.findByType(ChatComposer)).toBeDefined();
  });

  it('restores focus after canceling or confirming unpin from the group banner', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.mocked(useReduceMotion).mockReturnValue(true);
    jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
    const current = {
      revision: 2,
      serverTime: '2026-12-04T00:00:00Z',
      pin: {
        messageId: message.id,
        senderName: '群主',
        preview: message.content,
        pinnedAt: '2026-12-03T00:00:00Z',
        expiresAt: null,
      },
    };
    const cleared = { ...current, revision: 3, pin: null };
    jest
      .spyOn(groupMessagePinApi, 'get')
      .mockResolvedValueOnce(current)
      .mockResolvedValue(cleared);
    const clear = jest
      .spyOn(groupMessagePinApi, 'clear')
      .mockResolvedValue(cleared);
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => undefined);
    const props = {
      ...comicChatProps(),
      thread: {
        ...thread,
        kind: 'group' as const,
        groupId: 'pin-group',
        groupRole: 'owner' as const,
      },
      groupMessagePinEnabled: true,
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(chatWithOverlays(props));
    });
    const press = (testID: string) =>
      ReactTestRenderer.act(async () => {
        renderer.root
          .findAllByProps({ testID })
          .find(node => typeof node.props.onPress === 'function')!
          .props.onPress();
      });
    const waitForFocus = () =>
      ReactTestRenderer.act(async () => {
        await new Promise<void>(resolve =>
          requestAnimationFrame(() => resolve()),
        );
      });
    await press('chat-group-pin-clear');
    expect(focus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        props: expect.objectContaining({ children: '取消置顶' }),
      }),
      'focus',
    );
    await press('chat-group-pin-cancel');
    await waitForFocus();
    expect(clear).not.toHaveBeenCalled();
    expect(focus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        props: expect.objectContaining({ testID: 'chat-group-pin-clear' }),
      }),
      'focus',
    );
    await press('chat-group-pin-clear');
    await press('chat-group-pin-confirm');
    await waitForFocus();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledWith(
      thread.id,
      { baseRevision: 2 },
      props.token,
    );
    expect(renderer.root.findAllByType(ChatGroupPinSheet)).toHaveLength(0);
    expect(focus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        props: expect.objectContaining({ accessibilityLabel: '返回' }),
      }),
      'focus',
    );
    expect(props.onBack).not.toHaveBeenCalled();
  });

  it('only retries deletions the server did not confirm', async () => {
    const second = { ...message, id: 'message-2', content: '第二条' };
    const onDelete = jest
      .fn()
      .mockResolvedValueOnce([{ messageId: message.id, status: 'deleted' }])
      .mockResolvedValueOnce([
        { messageId: second.id, status: 'already_deleted' },
      ]);
    const onClose = jest.fn();
    const onComplete = jest.fn();
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <OverlayProvider>
          <ChatDeleteSheet
            scope="test"
            messages={[message, second]}
            language="zh"
            palette={palettes.light}
            reduceMotion
            onDelete={onDelete}
            onClose={onClose}
            onComplete={onComplete}
          />
          <OverlayHost />
        </OverlayProvider>,
      );
    });
    const submit = () =>
      renderer.root
        .findAllByProps({ testID: 'chat-delete-confirm' })
        .find(node => typeof node.props.onPress === 'function')!
        .props.onPress();
    await ReactTestRenderer.act(async () => submit());
    expect(onComplete).toHaveBeenNthCalledWith(1, [message.id]);
    expect(onClose).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => submit());
    expect(onDelete).toHaveBeenNthCalledWith(2, [second.id]);
    expect(onComplete).toHaveBeenNthCalledWith(2, [second.id]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps Android Back and Escape in a busy delete sheet, then drops its response on blur', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(useReduceMotion).mockReturnValue(true);
    jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(callback => callback(0, 80, 390, 600));
    const listeners = new Set<
      Parameters<typeof BackHandler.addEventListener>[1]
    >();
    jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, handle) => {
        listeners.add(handle);
        return { remove: () => listeners.delete(handle) };
      });
    const onBack = jest.fn();
    let complete!: () => void;
    const onDeleteMessage = jest.fn(
      () =>
        new Promise<void>(resolve => {
          complete = resolve;
        }),
    );
    const props = {
      ...comicChatProps(),
      thread,
      onBack,
      onDeleteMessage,
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(chatWithOverlays(props));
    });
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByType(ChatMessageItem)
        .props.onOpenMessageMenu(
          message,
          true,
          { x: 100, y: 100 },
          { x: 50, y: 50, width: 200, height: 120 },
        );
    });
    const action = (title: string) =>
      renderer.root
        .findAllByType(MessageInlineAction)
        .find(node => node.props.title === title);
    if (!action('删除'))
      await ReactTestRenderer.act(async () => action('其他')!.props.onPress());
    await ReactTestRenderer.act(async () => action('删除')!.props.onPress());
    const confirm = renderer.root
      .findAllByProps({ testID: 'chat-delete-confirm' })
      .find(node => typeof node.props.onPress === 'function')!;
    const setEscapeOwner = jest.mocked(
      NativeModules.MiaoxunOverlayKeys.setEscapeOwner as (
        owner: string | null,
      ) => void,
    );
    const escapeOwner = setEscapeOwner.mock.lastCall?.[0];
    expect(typeof escapeOwner).toBe('string');
    await ReactTestRenderer.act(async () => {
      confirm.props.onPress();
      confirm.props.onPress();
      expect(
        [...listeners]
          .reverse()
          .some(handle => handle({ type: 'hardwareBackPress', timeStamp: 0 })),
      ).toBe(true);
      DeviceEventEmitter.emit('miaoxunOverlayEscape', escapeOwner);
    });
    expect(onDeleteMessage).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();
    expect(confirm.props.disabled).toBe(true);
    await ReactTestRenderer.act(async () => {
      renderer.update(chatWithOverlays({ ...props, routeFocused: false }));
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(chatWithOverlays(props));
      complete();
    });
    expect(renderer.root.findAllByType(ChatDeleteSheet)).toHaveLength(0);
    expect(onBack).not.toHaveBeenCalled();
    expect(props.onActionError).not.toHaveBeenCalled();
  });

  it('orders context actions and keeps media tools scoped to the selected attachment', async () => {
    const translate = jest.fn();
    const transcribe = jest.fn();
    const save = jest.fn();
    const view = jest.fn();
    const close = jest.fn();
    const image = (id: string) => ({
      id,
      kind: 'image' as const,
      filename: `${id}.jpg`,
      title: id,
      mimeType: 'image/jpeg',
      byteSize: 20,
      durationMs: null,
      downloadPath: `/api/chat-attachments/${id}/content`,
      data: {},
    });
    const audio = {
      ...image('voice'),
      kind: 'audio' as const,
      filename: 'voice.m4a',
      mimeType: 'audio/mp4',
      durationMs: 5000,
    };
    const mediaMessage: ChatMessage = {
      ...message,
      metadata: { attachments: [image('first'), image('second'), audio] },
    };
    const menu = (attachmentId?: string) => (
      <ChatMessageMenu
        palette={palettes.light}
        language="zh"
        selectedMessage={mediaMessage}
        attachmentId={attachmentId}
        position={{
          x: 12,
          y: 80,
          isMine: false,
          arrowPlacement: 'top',
        }}
        arrowLeft={30}
        canRecall={false}
        onClose={close}
        onReply={jest.fn()}
        onDeleteMessage={jest.fn()}
        onRecallMessage={jest.fn()}
        onActionMessage={jest.fn()}
        onShare={jest.fn()}
        onTranslate={translate}
        onTranscribe={transcribe}
        translationVisible
        transcriptionVisible
        onSaveAttachment={save}
        onViewAttachments={view}
      />
    );
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(menu('second'));
    });
    const toolbar = renderer.root
      .findAllByType(ScrollView)
      .find(node => node.props.testID === 'chat-message-toolbar');
    expect(toolbar?.props.horizontal).toBe(true);
    const actions = () => renderer.root.findAllByType(MessageInlineAction);
    const press = (title: string) =>
      actions()
        .find(action => action.props.title === title)!
        .props.onPress();
    expect(actions().map(action => action.props.title)).toEqual([
      '回复',
      '复制',
      '删除',
      '其他',
    ]);
    await ReactTestRenderer.act(async () => press('其他'));
    expect(actions().map(action => action.props.title)).toEqual([
      '查看图片',
      '保存图片',
      '收起译文',
      '分享',
      '返回',
    ]);
    await ReactTestRenderer.act(async () => press('返回'));
    expect(actions().some(action => action.props.title === '查看图片')).toBe(
      false,
    );
    await ReactTestRenderer.act(async () => press('其他'));
    await ReactTestRenderer.act(async () => {
      press('查看图片');
      press('保存图片');
      press('收起译文');
    });
    expect(view).toHaveBeenCalledWith(mediaMessage, 'second');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'second' }),
    );
    expect(translate).toHaveBeenCalledWith(mediaMessage);
    expect(close).toHaveBeenCalledTimes(3);

    await ReactTestRenderer.act(async () => renderer.update(menu('voice')));
    expect(actions().map(action => action.props.title)).toEqual([
      '回复',
      '复制',
      '删除',
      '其他',
    ]);
    await ReactTestRenderer.act(async () => press('其他'));
    expect(actions().map(action => action.props.title)).toEqual([
      '收起译文',
      '收起转写',
      '分享',
      '返回',
    ]);
    await ReactTestRenderer.act(async () => press('收起转写'));
    expect(transcribe).toHaveBeenCalledWith(mediaMessage);
  });

  it('opens read-only comic history and preserves the current editable draft on return', async () => {
    const props = { ...comicChatProps(), agentGrantedScopes: [] };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(chatWithOverlays(props));
    });
    const prompt = '海边的一天，想做成四格漫画';
    await ReactTestRenderer.act(async () =>
      renderer.root.findByType(ChatComposer).props.onChangeDraft(prompt),
    );
    await ReactTestRenderer.act(async () =>
      renderer.root
        .findByProps({ accessibilityLabel: '我的漫画' })
        .props.onPress(),
    );
    expect(renderer.root.findByType(MyComicsScreen)).toBeDefined();
    await ReactTestRenderer.act(async () => {
      renderer.root.findByType(MyComicsScreen).props.onBack();
    });
    expect(props.onSend).not.toHaveBeenCalled();
    expect(renderer.root.findByType(ChatComposer).props.draft).toBe(prompt);
    await ReactTestRenderer.act(async () =>
      renderer.update(chatWithOverlays({ ...props, thread })),
    );
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: '我的漫画' }),
    ).toHaveLength(0);
    await ReactTestRenderer.act(async () =>
      renderer.update(
        chatWithOverlays({
          ...props,
          thread: { ...props.thread, kind: 'group' },
        }),
      ),
    );
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: '我的漫画' }),
    ).toHaveLength(0);
  });

  it.each(['Back', 'Escape'] as const)(
    'Android %s unwinds comic detail to history, then returns to the same chat draft',
    async key => {
      jest.replaceProperty(Platform, 'OS', 'android');
      const focus = jest
        .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
        .mockImplementation(() => undefined);
      const expectFocus = async (label: string, role: 'header' | 'button') => {
        await ReactTestRenderer.act(async () => {
          await new Promise<void>(resolve =>
            requestAnimationFrame(() => resolve()),
          );
        });
        const [target, event] = focus.mock.lastCall ?? [];
        const props = (
          target as unknown as
            | {
                props: {
                  accessibilityLabel?: string;
                  accessibilityRole?: string;
                  children?: unknown;
                };
              }
            | undefined
        )?.props;
        expect(event).toBe('focus');
        expect(props?.accessibilityRole).toBe(role);
        expect(props?.accessibilityLabel ?? props?.children).toBe(label);
      };
      const subscribers = new Set<
        Parameters<typeof BackHandler.addEventListener>[1]
      >();
      jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation((_event, callback) => {
          subscribers.add(callback);
          return { remove: () => subscribers.delete(callback) };
        });
      const setEscapeOwner = jest.mocked(
        NativeModules.MiaoxunOverlayKeys.setEscapeOwner as (
          owner: string | null,
        ) => void,
      );
      const escape = (owner: string | null | undefined) =>
        ReactTestRenderer.act(async () => {
          DeviceEventEmitter.emit('miaoxunOverlayEscape', owner);
        });
      const back = () =>
        ReactTestRenderer.act(async () => {
          expect(
            [...subscribers]
              .reverse()
              .some(listener =>
                listener({ type: 'hardwareBackPress', timeStamp: 0 }),
              ),
          ).toBe(true);
        });
      const press = (label: string) =>
        ReactTestRenderer.act(async () => {
          renderer.root
            .findAllByProps({ accessibilityLabel: label })
            .find(node => typeof node.props.onPress === 'function')!
            .props.onPress();
        });
      const comic = {
        id: 'comic-history-id',
        title: '海边的一天',
        prompt: '海边',
        summary: '纸船',
        style: 'manga',
        frames: [{ title: '纸船' }],
      };
      jest
        .mocked(chatContentApi.comics)
        .mockResolvedValueOnce([comic])
        .mockResolvedValueOnce([comic]);
      jest.mocked(chatContentApi.comic).mockResolvedValueOnce({
        comicDiary: comic,
        tasks: [],
      });
      const reference = {
        kind: 'station-diary' as const,
        id: 'diary',
        title: '旧日记',
      };
      const props = { ...comicChatProps(), initialContextRefs: [reference] };
      const draft = '海边待编辑的草稿';
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(chatWithOverlays(props));
      });
      const composer = () => renderer.root.findByType(ChatComposer);
      await ReactTestRenderer.act(async () =>
        composer().props.onChangeDraft(draft),
      );
      await press('我的漫画');
      await expectFocus('我的漫画', 'header');
      const firstOwner = setEscapeOwner.mock.lastCall?.[0];
      expect(typeof firstOwner).toBe('string');
      await press(`查看作品：${comic.title}`);
      expect(renderer.root.findByType(ComicDetailScreen).props.comicId).toBe(
        comic.id,
      );
      expect(renderer.root.findAllByType(MyComicsScreen)).toHaveLength(0);
      await expectFocus('漫画详情', 'header');

      const dismiss = key === 'Back' ? back : () => escape(firstOwner);
      await dismiss();
      expect(renderer.root.findAllByType(ComicDetailScreen)).toHaveLength(0);
      expect(renderer.root.findByType(MyComicsScreen)).toBeDefined();
      await expectFocus('我的漫画', 'header');
      expect(props.onBack).not.toHaveBeenCalled();
      await dismiss();
      expect(renderer.root.findAllByType(MyComicsScreen)).toHaveLength(0);
      expect(setEscapeOwner).toHaveBeenLastCalledWith(null);
      await expectFocus('我的漫画', 'button');
      expect(composer().props.draft).toBe(draft);
      expect(composer().props.contextRefs).toEqual([reference]);
      expect(props.onSend).not.toHaveBeenCalled();
      expect(props.onBack).not.toHaveBeenCalled();

      if (key === 'Escape') {
        await press('我的漫画');
        const currentOwner = setEscapeOwner.mock.lastCall?.[0];
        expect(typeof currentOwner).toBe('string');
        expect(currentOwner).not.toBe(firstOwner);
        await escape(firstOwner);
        expect(renderer.root.findByType(MyComicsScreen)).toBeDefined();
        await escape(currentOwner);
        expect(renderer.root.findAllByType(MyComicsScreen)).toHaveLength(0);
        expect(props.onBack).not.toHaveBeenCalled();
      }
      await back();
      expect(props.onBack).toHaveBeenCalledTimes(1);
    },
  );

  it('backs out of detail opened from a message directly to the chat', async () => {
    const previewId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const threadId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const outputId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const preview = parseContentPreview({
      id: previewId,
      version: 1,
      revision: 1,
      snapshotHash: 'a'.repeat(64),
      kind: 'diary',
      status: 'pending',
      threadId,
      inputMessageId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      outputMessageId: outputId,
      snapshot: { title: '海边日记', body: '放纸船', mood: '' },
      sources: [],
      allowedActions: ['confirm', 'reject'],
      expiresAt: '2099-01-01T00:00:00Z',
      result: null,
    });
    setAIContractSession('owner', { chatContent: 1 });
    jest.mocked(chatContentApi.get).mockResolvedValueOnce(preview);
    const defaults = comicChatProps();
    const props = {
      ...defaults,
      thread: {
        ...defaults.thread,
        id: threadId,
        messages: [
          {
            id: outputId,
            threadId,
            senderType: 'agent',
            senderName: '漫画',
            content: '草稿已整理',
            metadata: {
              contentPreview: { version: 1 as const, id: previewId },
            },
          },
        ] satisfies ChatMessage[],
      },
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(chatWithOverlays(props));
    });
    const draft = '保留聊天中的草稿';
    const composer = () => renderer.root.findByType(ChatComposer);
    await ReactTestRenderer.act(async () =>
      composer().props.onChangeDraft(draft),
    );
    const list = renderer.root.findByType(FlatList);
    const messageRow = list.props.renderItem({
      item: list.props.data[0],
      index: 0,
    });
    await ReactTestRenderer.act(async () =>
      messageRow.props.contentPreviewCard.props.onOpen(),
    );
    const detail = renderer.root.findByType(ComicDetailScreen);
    expect(detail.props.preview).toBe(preview);
    await ReactTestRenderer.act(async () => detail.props.onBack());
    expect(renderer.root.findAllByType(ComicDetailScreen)).toHaveLength(0);
    expect(renderer.root.findAllByType(MyComicsScreen)).toHaveLength(0);
    expect(composer().props.draft).toBe(draft);
    expect(props.onBack).not.toHaveBeenCalled();
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('returns iOS accessibility focus to the opened reference and keeps the draft', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const reference = {
      kind: 'station-photo' as const,
      id: 'photo',
      title: '纸船照片',
    };
    const asset = {
      id: reference.id,
      kind: 'image' as const,
      status: 'uploaded' as const,
    };
    const load = jest
      .spyOn(stationContentApi, 'stationMediaAsset')
      .mockResolvedValue(asset);
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => undefined);
    const props = {
      ...comicChatProps(),
      initialContextRefs: [reference],
      initialDraft: '草稿保留',
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(chatWithOverlays(props));
    });
    const thumbnail = renderer.root
      .findAllByProps({ accessibilityLabel: reference.title })
      .find(node => typeof node.props.onPress === 'function')!;
    await ReactTestRenderer.act(async () => {
      thumbnail.props.onPress();
      thumbnail.props.onPress();
    });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(props.token, reference.id);
    expect(
      renderer.root.findByType(StationMediaPreviewScreen).props.asset,
    ).toEqual(asset);
    expect(focus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        props: expect.objectContaining({ children: '素材预览' }),
      }),
      'focus',
    );
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findAllByProps({ testID: 'overlay-top-sheet' })
        .find(node => typeof node.props.onAccessibilityEscape === 'function')!
        .props.onAccessibilityEscape();
    });
    await ReactTestRenderer.act(async () => {
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
    });
    expect(renderer.root.findAllByType(StationMediaPreviewScreen)).toHaveLength(
      0,
    );
    expect(focus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        props: expect.objectContaining({ accessibilityLabel: reference.title }),
      }),
      'focus',
    );
    const composer = renderer.root.findByType(ChatComposer);
    expect(composer.props.draft).toBe(props.initialDraft);
    expect(composer.props.contextRefs).toEqual([reference]);
    expect(props.onBack).not.toHaveBeenCalled();
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('discards a late reference lookup after blur and ignores handlers from a closed preview', async () => {
    const reference = {
      kind: 'station-photo' as const,
      id: 'photo',
      title: '纸船照片',
    };
    const asset = {
      id: reference.id,
      kind: 'image' as const,
      status: 'uploaded' as const,
    };
    let completeOld!: (result: typeof asset) => void;
    const load = jest
      .spyOn(stationContentApi, 'stationMediaAsset')
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            completeOld = resolve;
          }),
      )
      .mockResolvedValue(asset);
    const props = { ...comicChatProps(), initialContextRefs: [reference] };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(chatWithOverlays(props));
    });
    const openReference = () =>
      renderer.root.findByType(ChatComposer).props.onOpenContextReference;
    const oldOpen = openReference();
    await ReactTestRenderer.act(async () => {
      oldOpen(reference);
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(chatWithOverlays({ ...props, routeFocused: false }));
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(chatWithOverlays(props));
      completeOld(asset);
    });
    await ReactTestRenderer.act(async () => oldOpen(reference));
    expect(load).toHaveBeenCalledTimes(1);
    expect(renderer.root.findAllByType(StationMediaPreviewScreen)).toHaveLength(
      0,
    );
    await ReactTestRenderer.act(async () => openReference()(reference));
    const oldPreview = renderer.root.findByType(
      StationMediaPreviewScreen,
    ).props;
    await ReactTestRenderer.act(async () => oldPreview.onBack());
    await ReactTestRenderer.act(async () => openReference()(reference));
    await ReactTestRenderer.act(async () => {
      oldPreview.onUnavailable(reference.id);
      oldPreview.onActionMessage('旧提示');
    });
    expect(
      renderer.root.findByType(StationMediaPreviewScreen).props.asset,
    ).toEqual(asset);
    expect(props.onActionError).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByType(StationMediaPreviewScreen)
        .props.onUnavailable(reference.id);
    });
    expect(renderer.root.findAllByType(StationMediaPreviewScreen)).toHaveLength(
      0,
    );
    expect(props.onActionError).toHaveBeenCalledWith(
      '这张素材已不可用，请重新选择。',
    );
  });

  it.each([
    {
      name: 'uses the complete native text instead of an older rendered draft',
      renderedDraft: '输入中的旧内容',
      nativeText: '输入完成后的完整内容。',
      sent: true,
    },
    {
      name: 'can send native text before an empty rendered draft updates',
      renderedDraft: '',
      nativeText: '刚输入的完整内容。',
      sent: true,
    },
    {
      name: 'does not send an older nonempty draft when the native text is empty',
      renderedDraft: '输入中的旧内容',
      nativeText: '',
      sent: false,
    },
  ])(
    'native keyboard Send $name',
    async ({ renderedDraft, nativeText, sent }) => {
      const onSend = jest.fn<
        Promise<boolean>,
        Parameters<React.ComponentProps<typeof ChatScreen>['onSend']>
      >(() => new Promise<boolean>(() => {}));
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(
          <ChatScreen
            token="owner"
            palette={palettes.light}
            language="zh"
            currentUserId="user-1"
            currentUserName="Gary"
            thread={{ ...thread, kind: 'agent', agentId: 'comic-diary' }}
            agents={[]}
            renderUserAvatar={() => <View />}
            onBack={jest.fn()}
            onSend={onSend}
            onDeleteMessage={jest.fn()}
            onRecallMessage={jest.fn()}
            onSetMuted={jest.fn(async () => undefined)}
            onActionError={jest.fn()}
            initialDraft={renderedDraft}
          />,
        );
      });
      const editor = renderer.root.findByType(TextInput);
      expect(editor.props.value).toBe(renderedDraft);
      // The native submit snapshot can arrive before the preceding text change
      // has produced a React render. Do not call onChangeText in this scenario.
      await ReactTestRenderer.act(() =>
        editor.props.onSubmitEditing({ nativeEvent: { text: nativeText } }),
      );
      if (sent) {
        expect(onSend).toHaveBeenCalledTimes(1);
        expect(onSend.mock.calls[0][0]).toBe(nativeText);
      } else {
        expect(onSend).not.toHaveBeenCalled();
      }
    },
  );

  describe('deleted reply targets', () => {
    const draft = '我正在编辑的回复';
    const makeProps = () => ({
      token: 'owner',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(async () => true),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    });
    const composer = () => renderer.root.findByType(ChatComposer);

    beforeEach(() => {
      jest.spyOn(customStickerApi, 'list').mockResolvedValue([]);
    });

    it('keeps an unloaded quote until its deletion is confirmed and keeps the edited text after clearing it', async () => {
      const props = makeProps();
      const onPreserveDraftForAccess = jest.fn();
      let deletedIds = new Set<string>();
      const getDeletedMessageIds = jest.fn(() => deletedIds);
      const screen = (initial = false) => (
        <ChatScreen
          {...props}
          thread={initial ? thread : { ...thread, messages: [] }}
          initialReplyToMessageId={initial ? message.id : undefined}
          getDeletedMessageIds={getDeletedMessageIds}
          onPreserveDraftForAccess={onPreserveDraftForAccess}
        />
      );
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(screen(true));
      });
      await ReactTestRenderer.act(() => composer().props.onChangeDraft(draft));
      await ReactTestRenderer.act(() => renderer.update(screen()));
      expect(composer().props.replyTarget?.id).toBe(message.id);
      expect(composer().props.draft).toBe(draft);

      deletedIds = new Set([message.id]);
      await ReactTestRenderer.act(() => renderer.update(screen()));
      expect(composer().props.replyTarget).toBeNull();
      expect(composer().props.draft).toBe(draft);
      expect(props.onSend).not.toHaveBeenCalled();

      const back = renderer.root
        .findAllByProps({ accessibilityLabel: '返回' })
        .find(node => typeof node.props.onPress === 'function');
      await ReactTestRenderer.act(() => back!.props.onPress());
      expect(onPreserveDraftForAccess).toHaveBeenCalledWith({
        text: draft,
        references: [],
      });
    });

    it.each([false, true])(
      'restores draft text and keeps its unloaded quote only without a confirmed deletion (%s)',
      async deleted => {
        const props = makeProps();
        const getDeletedMessageIds = jest.fn(() =>
          deleted ? new Set([message.id]) : undefined,
        );
        await ReactTestRenderer.act(async () => {
          renderer = ReactTestRenderer.create(
            <ChatScreen
              {...props}
              thread={{ ...thread, messages: [] }}
              initialDraft={draft}
              initialReplyTarget={message}
              getDeletedMessageIds={getDeletedMessageIds}
            />,
          );
        });
        expect(composer().props.replyTarget?.id ?? null).toBe(
          deleted ? null : message.id,
        );
        expect(composer().props.draft).toBe(draft);
        const editor = renderer.root.findByType(TextInput);
        await ReactTestRenderer.act(async () => {
          editor.props.onSubmitEditing({ nativeEvent: { text: draft } });
        });
        expect(props.onSend.mock.calls[0]?.slice(0, 3)).toEqual([
          draft,
          undefined,
          deleted ? null : message.id,
        ]);
      },
    );

    it('keeps the latest native text when deletion is confirmed before the input rerenders', async () => {
      const props = makeProps();
      let deletedIds: ReadonlySet<string> | undefined;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(
          <ChatScreen
            {...props}
            initialReplyToMessageId={message.id}
            getDeletedMessageIds={() => deletedIds}
          />,
        );
      });
      expect(composer().props.replyTarget?.id).toBe(message.id);
      const submit = renderer.root.findByType(TextInput).props.onSubmitEditing;
      deletedIds = new Set([message.id]);
      await ReactTestRenderer.act(() =>
        submit({ nativeEvent: { text: draft } }),
      );
      expect(props.onSend).not.toHaveBeenCalled();
      expect(props.onActionError).toHaveBeenCalledWith(
        '引用的消息已删除，已保留输入内容。',
      );
      expect(composer().props.replyTarget).toBeNull();
      expect(composer().props.draft).toBe(draft);

      await ReactTestRenderer.act(async () => {
        renderer.root
          .findByType(TextInput)
          .props.onSubmitEditing({ nativeEvent: { text: draft } });
      });
      expect(props.onSend.mock.calls[0]?.slice(0, 3)).toEqual([
        draft,
        undefined,
        null,
      ]);
    });
  });

  it('keeps comic references optional inside the album tool, and dismisses the keyboard before sending', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    const prepare = jest.fn(async () => null);
    const onSend = jest.fn<
      Promise<boolean>,
      Parameters<React.ComponentProps<typeof ChatScreen>['onSend']>
    >(() => new Promise<boolean>(() => {}));
    const props = {
      token: 'owner',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, kind: 'agent' as const, agentId: 'comic-diary' },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend,
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
      onPrepareComposerTool: prepare,
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(chatWithOverlays(props));
    });
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: '选参考图' }),
    ).toHaveLength(0);
    const composer = () => renderer.root.findByType(ChatComposer);
    const comicDraft = '小猫和小狗放纸船，\n画成四格漫画';
    await ReactTestRenderer.act(() =>
      composer().props.onChangeDraft(comicDraft),
    );
    await ReactTestRenderer.act(() => composer().props.onComposerTool('相册'));
    expect(prepare).toHaveBeenCalledWith('相册', {
      threadId: 'thread-1',
      kind: 'agent',
      agentId: 'comic-diary',
    });
    await ReactTestRenderer.act(() =>
      composer().props.onSelectStationSources(),
    );
    const picker = renderer.root.findByType(ComicSourcePickerSheet);
    await ReactTestRenderer.act(() => picker.props.onClose());
    expect(composer().props.draft).toContain('纸船');
    dismiss.mockClear();
    await ReactTestRenderer.act(() =>
      renderer.root.findByType(TextInput).props.onSubmitEditing({
        nativeEvent: { text: renderer.root.findByType(TextInput).props.value },
      }),
    );
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0][0]).toBe(comicDraft);
    expect(onSend.mock.calls[0][3]).toEqual([]);
    expect(composer().props.draft).toBe('');
    expect(composer().props.isSending).toBe(true);
    expect(
      renderer.root.findByProps({ accessibilityLabel: '更多功能' }).props
        .accessibilityState.disabled,
    ).toBe(true);
    await ReactTestRenderer.act(() =>
      renderer.root.findByType(TextInput).props.onSubmitEditing({
        nativeEvent: { text: renderer.root.findByType(TextInput).props.value },
      }),
    );
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('cancel preserves comic references and the next picker ignores stale selection and close callbacks', async () => {
    const diary = {
      kind: 'station-diary' as const,
      id: 'diary',
      title: '旧日记',
    };
    const photo = {
      id: 'comic-photo',
      userId: 'user-1',
      kind: 'image' as const,
      status: 'uploaded' as const,
      storageProvider: 'local',
      storageKey: 'image.png',
      originalFilename: 'image.png',
      mimeType: 'image/png',
      caption: '纸船',
    };
    const props = {
      ...comicChatProps(),
      initialContextRefs: [diary],
      mediaAssets: [photo],
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(chatWithOverlays(props));
    });
    const composer = () => renderer.root.findByType(ChatComposer);
    const draft = '纸船草稿';
    await ReactTestRenderer.act(async () =>
      composer().props.onChangeDraft(draft),
    );
    const openPicker = () =>
      ReactTestRenderer.act(async () =>
        composer().props.onSelectStationSources(),
      );
    const pickerPress = (label: string) =>
      ReactTestRenderer.act(async () => {
        renderer.root
          .findByType(ComicSourcePickerSheet)
          .findAllByProps({ accessibilityLabel: label })
          .find(node => typeof node.props.onPress === 'function')!
          .props.onPress();
      });

    await openPicker();
    const { onSelect, onClose } = renderer.root.findByType(
      ComicSourcePickerSheet,
    ).props;
    await pickerPress('选择 纸船');
    await pickerPress('取消选择');
    expect(renderer.root.findAllByType(ComicSourcePickerSheet)).toHaveLength(0);
    expect(composer().props.contextRefs).toEqual([diary]);

    await openPicker();
    const current = renderer.root.findByType(ComicSourcePickerSheet);
    await ReactTestRenderer.act(async () => {
      onSelect([{ kind: 'station-photo', id: 'old-photo', title: '旧照片' }]);
      onClose();
    });
    expect(renderer.root.findByType(ComicSourcePickerSheet)).toBe(current);
    expect(composer().props.contextRefs).toEqual([diary]);
    await pickerPress('选择 纸船');
    await pickerPress('使用所选');
    expect(renderer.root.findAllByType(ComicSourcePickerSheet)).toHaveLength(0);
    expect(composer().props.contextRefs).toEqual([
      diary,
      { kind: 'station-photo', id: photo.id, title: photo.caption },
    ]);
    await openPicker();
    await ReactTestRenderer.act(async () =>
      renderer.update(chatWithOverlays({ ...props, routeFocused: false })),
    );
    expect(renderer.root.findAllByType(ComicSourcePickerSheet)).toHaveLength(0);
    await ReactTestRenderer.act(async () =>
      renderer.update(chatWithOverlays(props)),
    );
    expect(renderer.root.findAllByType(ComicSourcePickerSheet)).toHaveLength(0);
    expect(composer().props.draft).toBe(draft);
    expect(composer().props.contextRefs).toEqual([
      diary,
      { kind: 'station-photo', id: photo.id, title: photo.caption },
    ]);
    expect(props.onSend).not.toHaveBeenCalled();
    expect(props.onBack).not.toHaveBeenCalled();
  });

  it('moves the chat with keyboard-controller frames and retains browsing position', async () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const frames: Array<Parameters<typeof requestAnimationFrame>[0]> = [];
    jest.spyOn(global, 'requestAnimationFrame').mockImplementation(callback => {
      frames.push(callback);
      return frames.length;
    });
    const add = jest.spyOn(Keyboard, 'addListener');
    const animate = jest.spyOn(Keyboard, 'scheduleLayoutAnimation');
    const timing = jest.spyOn(Animated, 'timing');
    try {
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(
          <ChatScreen
            palette={palettes.light}
            language="zh"
            currentUserId="user-1"
            currentUserName="Gary"
            thread={thread}
            agents={[]}
            renderUserAvatar={() => <View />}
            onBack={jest.fn()}
            onSend={jest.fn()}
            onDeleteMessage={jest.fn()}
            onRecallMessage={jest.fn()}
            onSetMuted={jest.fn(async () => undefined)}
            onActionError={jest.fn()}
          />,
        );
      });
      // Reanimated starts the surface's style mapper on the next frame.
      await ReactTestRenderer.act(() =>
        frames.splice(0).forEach(frame => frame(0)),
      );
      await moveKeyboard(300);
      expect(animate).not.toHaveBeenCalled();
      expect(timing).not.toHaveBeenCalled();
      expect(chatKeyboardMargin(renderer)).toBe(300);
      // Keyboard frames come only from keyboard-controller now.
      expect(
        add.mock.calls.some(([name]) =>
          [
            'keyboardWillChangeFrame',
            'keyboardDidChangeFrame',
            'keyboardDidShow',
          ].includes(name),
        ),
      ).toBe(false);
      const list = renderer.root.findByType(FlatList);
      const toEnd = jest
        .spyOn(list.instance, 'scrollToOffset')
        .mockImplementation(() => {});
      frames.splice(0);
      await ReactTestRenderer.act(() => {
        list.props.onContentSizeChange(390, 1000);
        list.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
      });
      await ReactTestRenderer.act(() =>
        frames.splice(0).forEach(frame => frame(0)),
      );
      expect(toEnd).toHaveBeenCalled();
      toEnd.mockClear();
      await ReactTestRenderer.act(() =>
        list.props.onScroll({
          nativeEvent: {
            contentOffset: { y: 0 },
            contentSize: { height: 1000 },
            layoutMeasurement: { height: 400 },
          },
        }),
      );
      await ReactTestRenderer.act(() =>
        list.props.onLayout({ nativeEvent: { layout: { height: 400 } } }),
      );
      expect(toEnd).not.toHaveBeenCalled();
      await moveKeyboard(0);
      expect(chatKeyboardMargin(renderer)).toBe(0);
      await ReactTestRenderer.act(() => renderer.unmount());
    } finally {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: originalOS,
      });
    }
  });

  describe('keyboard viewport following', () => {
    let originalOS: typeof Platform.OS;
    let frames: Array<Parameters<typeof requestAnimationFrame>[0]>;
    let toEnd: jest.SpyInstance;
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    const scroll = (y: number, viewport = 400) => ({
      nativeEvent: {
        contentOffset: { y },
        contentSize: { height: 1000 },
        layoutMeasurement: { height: viewport },
      },
    });
    const list = () => renderer.root.findByType(FlatList);
    // The keyboard announces its destination before the timeline relayouts.
    const keyboardFrame = (height: number, duration = 250) =>
      moveKeyboard(height, duration);
    const flushFrames = () => frames.splice(0).forEach(frame => frame(0));
    const layout = (height: number) =>
      list().props.onLayout({ nativeEvent: { layout: { height } } });

    beforeEach(async () => {
      jest.useFakeTimers();
      originalOS = Platform.OS;
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: 'ios',
      });
      frames = [];
      jest
        .spyOn(global, 'requestAnimationFrame')
        .mockImplementation(callback => {
          frames.push(callback);
          return frames.length;
        });
      jest
        .spyOn(Keyboard, 'scheduleLayoutAnimation')
        .mockImplementation(() => {});
      toEnd = jest
        .spyOn(FlatList.prototype, 'scrollToOffset')
        .mockImplementation(() => {});
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
      });
      await ReactTestRenderer.act(() => {
        jest.runAllTimers();
        flushFrames();
        list().props.onContentSizeChange(390, 1000);
        layout(400);
        measureLatestCell(list(), 930);
        list().props.onScroll(scroll(600));
        flushFrames();
      });
      toEnd.mockClear();
    });

    afterEach(() => {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: originalOS,
      });
      jest.useRealTimers();
    });

    it('follows a new tail but does not treat a history prepend as a new message', async () => {
      const onLoadHistory = jest.fn();
      const paginated = {
        ...thread,
        historyPage: { historyRevision: 0, nextCursor: 'earlier' },
      };
      const update = (current: ChatThread) =>
        ReactTestRenderer.act(async () =>
          renderer.update(
            <ChatScreen
              {...props}
              thread={current}
              onLoadHistory={onLoadHistory}
            />,
          ),
        );
      const afterPaint = () =>
        ReactTestRenderer.act(() => {
          jest.runAllTimers();
          flushFrames();
        });
      await update(paginated);
      await ReactTestRenderer.act(() => {
        list().props.onContentSizeChange(390, 1000);
        layout(400);
        list().props.onScroll(scroll(600));
      });
      await afterPaint();
      toEnd.mockClear();

      const older = {
        ...message,
        id: 'older',
        createdAt: '2026-09-16T07:00:00Z',
      };
      await update({ ...paginated, messages: [older, message] });
      await afterPaint();
      expect(toEnd).not.toHaveBeenCalled();

      const newer = {
        ...message,
        id: 'newer',
        createdAt: '2026-09-16T09:00:00Z',
      };
      await update({ ...paginated, messages: [older, message, newer] });
      await afterPaint();
      expect(toEnd).toHaveBeenCalledWith({ offset: 600, animated: false });
    });

    it('tracks keyboard frames and interactive drags on the chat surface', async () => {
      const margin = () => chatKeyboardMargin(renderer);
      await ReactTestRenderer.act(async () => flushFrames());
      await startKeyboard(300);
      expect(margin()).toBe(0);
      await ReactTestRenderer.act(async () =>
        withImmediateFrames(() =>
          latestKeyboardHandler().onMove?.(keyboardEvent(120)),
        ),
      );
      expect(margin()).toBe(120);
      await ReactTestRenderer.act(async () =>
        withImmediateFrames(() =>
          latestKeyboardHandler().onEnd?.(keyboardEvent(300)),
        ),
      );
      expect(margin()).toBe(300);
      // Dragging the timeline down pulls the keyboard and composer together.
      await ReactTestRenderer.act(async () =>
        withImmediateFrames(() =>
          latestKeyboardHandler().onInteractive?.(keyboardEvent(180)),
        ),
      );
      expect(margin()).toBe(180);
      await moveKeyboard(0);
      expect(margin()).toBe(0);
    });

    it('settles at the keyboard destination when reduced motion is enabled', async () => {
      jest.mocked(useReduceMotion).mockReturnValue(true);
      await ReactTestRenderer.act(() =>
        renderer.update(<ChatScreen {...props} />),
      );
      await ReactTestRenderer.act(async () => flushFrames());
      const margin = () => chatKeyboardMargin(renderer);
      await startKeyboard(300);
      expect(margin()).toBe(300);
      await ReactTestRenderer.act(async () =>
        withImmediateFrames(() =>
          latestKeyboardHandler().onMove?.(keyboardEvent(120)),
        ),
      );
      expect(margin()).toBe(300);
      await moveKeyboard(200);
      expect(margin()).toBe(200);
      jest.mocked(useReduceMotion).mockReturnValue(false);
    });

    it('keeps the latest reply visible when a resized native scroll arrives before layout', async () => {
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => {
        // iOS reports the shorter viewport before compensating its offset.
        list().props.onScroll(scroll(600, 100));
        layout(100);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).toHaveBeenCalledWith({ animated: false, offset: 900 });
    });

    it('scrolls a previously fitting conversation to its measured bottom despite a stale native viewport', async () => {
      const toOffset = jest
        .spyOn(FlatList.prototype, 'scrollToOffset')
        .mockImplementation(() => {});
      const staleScroll = {
        nativeEvent: {
          contentOffset: { y: 0 },
          contentSize: { height: 458.667 },
          layoutMeasurement: { height: 553 },
        },
      };
      await ReactTestRenderer.act(() => {
        list().props.onContentSizeChange(390, 458.667);
        layout(569);
        list().props.onScroll(staleScroll);
      });
      await ReactTestRenderer.act(flushFrames);
      toOffset.mockClear();
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => {
        layout(268);
        list().props.onScroll(staleScroll);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toOffset).toHaveBeenCalledWith({
        offset: expect.closeTo(190.667, 3),
        animated: false,
      });
    });

    it('retains follow intent when the first native scroll has an old viewport before the frame', async () => {
      await ReactTestRenderer.act(async () => {
        renderer.unmount();
        renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
      });
      await ReactTestRenderer.act(() => {
        list().props.onContentSizeChange(390, 458.667);
        layout(569);
        jest.runAllTimers();
        flushFrames();
      });
      toEnd.mockClear();
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => {
        layout(268);
        list().props.onScroll({
          nativeEvent: {
            contentOffset: { y: 0 },
            contentSize: { height: 458.667 },
            layoutMeasurement: { height: 553 },
          },
        });
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).toHaveBeenCalledWith({
        animated: false,
        offset: expect.closeTo(190.667, 3),
      });
    });

    it('retains the mounted viewport across a conversation change without reusing its content size', async () => {
      await ReactTestRenderer.act(async () => {
        renderer.update(
          <ChatScreen {...props} thread={{ ...thread, id: 'thread-reused' }} />,
        );
      });
      await ReactTestRenderer.act(() => {
        jest.runAllTimers();
        flushFrames();
      });
      expect(toEnd).not.toHaveBeenCalled();
      await ReactTestRenderer.act(() =>
        list().props.onContentSizeChange(390, 800),
      );
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).toHaveBeenCalledWith({ animated: false, offset: 400 });
    });

    it('waits for a real content measurement and follows when it arrives', async () => {
      const toOffset = jest
        .spyOn(FlatList.prototype, 'scrollToOffset')
        .mockImplementation(() => {});
      await ReactTestRenderer.act(async () => {
        renderer.update(
          <ChatScreen
            {...props}
            thread={{ ...thread, id: 'thread-unmeasured' }}
          />,
        );
      });
      await ReactTestRenderer.act(() => {
        layout(268);
        jest.runAllTimers();
        flushFrames();
      });
      expect(toOffset).not.toHaveBeenCalled();
      await ReactTestRenderer.act(() =>
        list().props.onContentSizeChange(390, 458.667),
      );
      await ReactTestRenderer.act(flushFrames);
      expect(toOffset).toHaveBeenCalledWith({
        offset: expect.closeTo(190.667, 3),
        animated: false,
      });
    });

    it('keeps the latest reply visible when the composer panel changes before a keyboard event', async () => {
      await ReactTestRenderer.act(() => {
        list().props.onScroll(scroll(600, 280));
        layout(280);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).toHaveBeenCalledWith({ animated: false, offset: 720 });
    });

    it('ignores late resized scrolls after layout without retaining a follow snapshot', async () => {
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => layout(100));
      await ReactTestRenderer.act(() => {
        list().props.onScroll(scroll(600, 100));
        list().props.onScroll(scroll(600, 100));
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).toHaveBeenCalledWith({ animated: false, offset: 900 });
      toEnd.mockClear();
      await ReactTestRenderer.act(() => {
        list().props.onScroll(scroll(900, 100));
        list().props.onScroll(scroll(100, 100));
        layout(100);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).not.toHaveBeenCalled();
    });

    it('retains the original follow position across consecutive keyboard frames before layout', async () => {
      await keyboardFrame(200);
      await ReactTestRenderer.act(() =>
        list().props.onScroll(scroll(600, 200)),
      );
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => {
        list().props.onScroll(scroll(600, 100));
        layout(100);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).toHaveBeenCalledWith({ animated: false, offset: 900 });
    });

    it('preserves a history position through a keyboard resize', async () => {
      await ReactTestRenderer.act(() => list().props.onScroll(scroll(100)));
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => {
        list().props.onScroll(scroll(100, 100));
        layout(100);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).not.toHaveBeenCalled();
    });

    it('cancels pending keyboard following when the user starts dragging', async () => {
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => {
        list().props.onScroll(scroll(600, 100));
        list().props.onScrollBeginDrag?.(scroll(600, 100));
        layout(100);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).not.toHaveBeenCalled();
    });

    it('cancels an already scheduled layout scroll when dragging starts before its frame', async () => {
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => layout(100));
      await ReactTestRenderer.act(() => {
        list().props.onScrollBeginDrag?.(scroll(600, 100));
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).not.toHaveBeenCalled();
    });

    it('consumes the keyboard snapshot before later layouts while browsing history', async () => {
      await keyboardFrame(300);
      await ReactTestRenderer.act(() => {
        list().props.onScroll(scroll(600, 100));
        layout(100);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).toHaveBeenCalled();
      toEnd.mockClear();
      await ReactTestRenderer.act(() => {
        list().props.onScroll(scroll(100, 100));
        layout(100);
      });
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).not.toHaveBeenCalled();
    });

    it('does not carry a pending keyboard snapshot into another conversation', async () => {
      await keyboardFrame(300);
      await ReactTestRenderer.act(async () => {
        renderer.update(
          <ChatScreen {...props} thread={{ ...thread, id: 'thread-2' }} />,
        );
      });
      await ReactTestRenderer.act(() => {
        jest.runAllTimers();
        flushFrames();
        list().props.onScroll(scroll(100, 100));
      });
      toEnd.mockClear();
      await ReactTestRenderer.act(() => list().props.onLayout());
      await ReactTestRenderer.act(flushFrames);
      expect(toEnd).not.toHaveBeenCalled();
    });
  });

  it.each(['AI_AGENT_VERSION_CHANGED', 'CHAT_CONTENT_AUTHORITY_CHANGED'])(
    'a %s failure offers deliberate editing without retrying or inheriting selected sources',
    async code => {
      const edit = jest.fn();
      const failed = {
        ...message,
        localStatus: 'failed' as const,
        localFailure: {
          code,
          message: '旧请求不能重试',
        },
      };
      const props = await renderMessage({
        item: failed,
        onEditAgentMessage: edit,
      });
      const surface = renderer.root.findByType(AIAssistGestureSurface);
      expect(surface.props.onPress).toBeUndefined();
      expect(
        renderer.root
          .findAllByType(Text)
          .map(node => node.props.children)
          .flat(),
      ).not.toContain('确认后点击消息重试');
      await ReactTestRenderer.act(() =>
        renderer.root
          .findByProps({ accessibilityLabel: '编辑为新消息' })
          .props.onPress(),
      );
      expect(edit).toHaveBeenCalledWith(failed);
      expect(props.onRetrySend).not.toHaveBeenCalled();
    },
  );

  it('explains a specialist context limit without offering an automatic retry', async () => {
    const edit = jest.fn();
    const failed = {
      ...message,
      localStatus: 'failed' as const,
      localFailure: {
        code: 'SPECIALIST_CONTEXT_LIMIT',
        message: '上下文过长',
      },
    };
    await renderMessage({ item: failed, onEditAgentMessage: edit });
    const textValues = renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat();
    expect(textValues).toContain(
      '当前会话上下文已达到上限。本条消息未重试；请从成果卡引用摘要后继续，或移除引用开始新创作。',
    );
    expect(textValues).not.toContain('确认后点击消息重试');
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '整理为新消息' })
        .props.onPress(),
    );
    expect(edit).toHaveBeenCalledWith(failed);
  });

  it('editing an obsolete request preserves an existing draft and sends only the explicitly edited text as a new request', async () => {
    const onSend = jest.fn<
      Promise<boolean>,
      Parameters<React.ComponentProps<typeof ChatScreen>['onSend']>
    >(async () => true);
    const onActionError = jest.fn();
    const failed: ChatMessage = {
      ...message,
      localStatus: 'failed',
      localFailure: { code: 'AI_AGENT_VERSION_CHANGED', message: '旧请求' },
      metadata: {
        replyTo: { messageId: 'old-reply' },
        contentPreviewContext: {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          revision: 1,
        },
        contextRefs: [
          { kind: 'station-photo', id: 'old-photo', title: '旧素材' },
        ],
      },
    };
    const comicThread = {
      ...thread,
      agentId: 'comic-diary',
      messages: [failed],
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreen
          palette={palettes.light}
          language="zh"
          currentUserId="user-1"
          currentUserName="Gary"
          thread={comicThread}
          agents={[]}
          renderUserAvatar={() => <View />}
          onBack={jest.fn()}
          onSend={onSend}
          onDeleteMessage={jest.fn()}
          onRecallMessage={jest.fn()}
          onSetMuted={jest.fn(async () => undefined)}
          onActionError={onActionError}
        />,
      );
    });
    const composer = () => renderer.root.findByType(ChatComposer);
    const editOriginal = () => {
      const list = renderer.root.findByType(FlatList);
      list.props
        .renderItem({ item: list.props.data[0], index: 0 })
        .props.onEditAgentMessage(failed);
    };
    await ReactTestRenderer.act(() =>
      composer().props.onChangeDraft('保留当前输入'),
    );
    await ReactTestRenderer.act(editOriginal);
    expect(composer().props.draft).toBe('保留当前输入');
    expect(onActionError).toHaveBeenCalled();
    await ReactTestRenderer.act(() => composer().props.onChangeDraft(''));
    await ReactTestRenderer.act(editOriginal);
    expect(composer().props.draft).toBe(failed.content);
    expect(composer().props.contextRefs).toEqual([]);
    expect(onSend).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => composer().props.onSend());
    expect(onSend.mock.calls[0][1]).toBeUndefined();
    expect(onSend.mock.calls[0][2]).toBeNull();
    expect(onSend.mock.calls[0][3]).toEqual([]);
    expect(onSend.mock.calls[0][4]).toBeUndefined();
    expect(onSend.mock.calls[0][8]).toBeUndefined();
    expect(onSend.mock.calls[0][7]).toBe(true);
    expect(comicThread.messages).toEqual([failed]);
  });

  it('disables list scrolling while global content actions are open', async () => {
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    expect(renderer.root.findByType(FlatList).props.scrollEnabled).toBe(true);
    mockAssist.isActive = true;
    await ReactTestRenderer.act(() =>
      renderer.update(<ChatScreen {...props} />),
    );
    expect(renderer.root.findByType(FlatList).props.scrollEnabled).toBe(false);
    mockAssist.isActive = false;
    await ReactTestRenderer.act(() =>
      renderer.update(<ChatScreen {...props} />),
    );
    expect(renderer.root.findByType(FlatList).props.scrollEnabled).toBe(true);
  });

  it('follows the message when native scrolling changes the open toolbar anchor', async () => {
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation(callback => callback(0, 80, 390, 600));
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreen
          thread={thread}
          palette={palettes.light}
          language="zh"
          currentUserId="user-1"
          currentUserName="Gary"
          agents={[]}
          renderUserAvatar={() => <View />}
          onBack={jest.fn()}
          onSend={jest.fn()}
          onSetMuted={jest.fn(async () => undefined)}
          onDeleteMessage={jest.fn()}
          onRecallMessage={jest.fn()}
          onActionError={jest.fn()}
        />,
      );
    });
    const frame = { x: 50, y: 250, width: 200, height: 44 };
    const measure = (report: (value: typeof frame) => void) => report(frame);
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByType(ChatMessageItem)
        .props.onOpenMessageMenu(
          message,
          true,
          { x: 100, y: 265 },
          frame,
          undefined,
          measure,
        );
    });
    const position = () =>
      renderer.root.findByType(ChatMessageMenu).props.position;
    const initialY = position().y;

    frame.y += 35;
    const list = renderer.root.findByType(FlatList);
    await ReactTestRenderer.act(async () => {
      list.props.onScroll({
        nativeEvent: {
          contentOffset: { x: 0, y: 315 },
          contentSize: { width: 390, height: 1020 },
          layoutMeasurement: { width: 390, height: 600 },
        },
      });
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
    });
    expect(position().y).toBe(initialY + 35);

    frame.y = 900;
    await ReactTestRenderer.act(async () => {
      list.props.onScroll({
        nativeEvent: {
          contentOffset: { x: 0, y: 600 },
          contentSize: { width: 390, height: 1250 },
          layoutMeasurement: { width: 390, height: 600 },
        },
      });
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
    });
    expect(renderer.root.findAllByType(ChatMessageMenu)).toHaveLength(0);
    expect(list.props.scrollEnabled).toBe(true);
  });

  it('keeps a small footer because the composer participates in normal layout', async () => {
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, agentId: 'miaoxun-butler' },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    const list = renderer.root.findByType(FlatList);
    const footer = () => {
      const element = list.props.ListFooterComponent as React.ReactElement<{
        children?: React.ReactNode;
      }>;
      const children = React.Children.toArray(element.props.children);
      return children[children.length - 1] as React.ReactElement<{
        style?: unknown;
      }>;
    };
    expect(StyleSheet.flatten(footer().props.style)).toMatchObject({
      height: 12,
    });
  });

  it('keeps the Butler loading indicator visible until the merged timeline is positioned', async () => {
    const props = comicChatProps();
    const butler = {
      ...props.thread,
      agentId: 'miaoxun-butler',
      messages: [
        {
          id: 'butler-message',
          threadId: thread.id,
          senderName: '妙讯管家',
          senderType: 'agent' as const,
          content: '已有聊天消息',
          createdAt: '2026-09-16T08:00:00.000Z',
        },
      ],
    };
    const getContributions = jest.mocked(useWorkspaceContributions);
    const empty = getContributions('owner', 'miaoxun-butler');
    getContributions.mockReturnValue({ ...empty, initialLoading: true });
    const render = () => <ChatScreen {...props} thread={butler} />;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(render());
    });
    const list = renderer.root.findByType(FlatList);
    const loadingIndicator = () =>
      renderer.root.findAllByProps({ testID: 'butler-timeline-loading' });
    expect(list.props.data).toEqual([]);
    const [initialIndicator] = loadingIndicator();
    expect(initialIndicator).toBeDefined();

    const workspace = agentWorkspace({
      steps: [workspaceStep({ createdAt: '2026-09-16T07:00:00.000Z' })],
    });
    getContributions.mockReturnValue({
      ...empty,
      contributions: [{ workspace, step: workspace.steps[0] }],
    });
    await ReactTestRenderer.act(() => renderer.update(render()));
    expect(list.props.data.map((item: { kind: string }) => item.kind)).toEqual([
      'contribution',
      'message',
    ]);
    expect(list.props.accessibilityElementsHidden).toBe(true);
    expect(loadingIndicator()[0]).toBe(initialIndicator);

    await ReactTestRenderer.act(async () => {
      list.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
      list.props.onContentSizeChange(390, 180);
      measureLatestCell(list, 110);
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
    });
    expect(list.props.accessibilityElementsHidden).toBe(false);
    expect(loadingIndicator()).toHaveLength(0);
  });

  it.each(['', '协作贡献校验超时，请重试。'])(
    'removes the loading indicator when a Butler conversation has no items and the request settles (%s)',
    async error => {
      const props = comicChatProps();
      const threadWithoutMessages = {
        ...props.thread,
        agentId: 'miaoxun-butler',
        messages: [],
      };
      const getContributions = jest.mocked(useWorkspaceContributions);
      const empty = getContributions('owner', 'miaoxun-butler');
      getContributions.mockReturnValue({ ...empty, initialLoading: true });
      const render = () => (
        <ChatScreen {...props} thread={threadWithoutMessages} />
      );
      await ReactTestRenderer.act(() => {
        renderer = ReactTestRenderer.create(render());
      });
      const loadingIndicator = () =>
        renderer.root.findAllByProps({ testID: 'butler-timeline-loading' });
      expect(loadingIndicator().length).toBeGreaterThan(0);

      getContributions.mockReturnValue({ ...empty, error });
      await ReactTestRenderer.act(() => renderer.update(render()));
      expect(loadingIndicator()).toHaveLength(0);
      const list = renderer.root.findByType(FlatList);
      expect(list.props.data).toEqual([]);
      expect(list.props.accessibilityElementsHidden).toBe(false);
      if (error)
        expect(
          renderer.root
            .findAllByProps({ accessibilityRole: 'alert' })
            .some(node => node.props.children === error),
        ).toBe(true);
    },
  );

  it.each(['direct', 'group'] as const)(
    'exposes the first %s viewport only at the latest offset and reports its visible messages',
    async kind => {
      const previousAppState = AppState.currentState;
      AppState.currentState = 'active';
      try {
        const onReadVisibleMessages = jest.fn();
        const reportGroupViewport = jest.fn();
        const recordInteraction = jest.spyOn(
          FlatList.prototype,
          'recordInteraction',
        );
        const useGroupMessageReceipts =
          groupMessageReceipts.useGroupMessageReceipts;
        if (kind === 'group') {
          jest
            .spyOn(groupMessageReceipts, 'useGroupMessageReceipts')
            .mockImplementation(options => ({
              ...useGroupMessageReceipts(options),
              supported: true,
              reportVisible: reportGroupViewport,
            }));
        }
        const latest = { ...message, id: 'message-2', unreadSequence: 2 };
        const layoutEvent = { nativeEvent: { layout: { height: 400 } } };
        const scrollEvent = (y: number) => ({
          nativeEvent: {
            contentOffset: { y },
            contentSize: { height: 1000 },
            layoutMeasurement: { height: 400 },
          },
        });
        const scroll = jest
          .spyOn(FlatList.prototype, 'scrollToOffset')
          .mockImplementation(() => {});
        await ReactTestRenderer.act(() => {
          renderer = ReactTestRenderer.create(
            <ChatScreen
              {...comicChatProps()}
              thread={{
                ...thread,
                kind,
                groupId: kind === 'group' ? 'test-group' : undefined,
                messages: [{ ...message, unreadSequence: 1 }, latest],
              }}
              onReadVisibleMessages={onReadVisibleMessages}
            />,
          );
        });
        const list = renderer.root.findByType(FlatList);
        const viewableItems = (id: string) => ({
          viewableItems: [
            list.props.data.find(
              ({ message: item }: { message: ChatMessage }) => item?.id === id,
            ),
          ].map(item => ({ item })),
        });
        const reportViewport = (id: string) => {
          const info = viewableItems(id);
          if (kind === 'group') {
            for (const observer of list.props.viewabilityConfigCallbackPairs)
              observer.onViewableItemsChanged(info);
          } else {
            list.props.onViewableItemsChanged(info);
          }
        };
        expect(list.props.accessibilityElementsHidden).toBe(true);
        expect(StyleSheet.flatten(list.props.style).opacity).toBe(0);
        expect(recordInteraction).not.toHaveBeenCalled();

        await ReactTestRenderer.act(async () => {
          list.props.onLayout(layoutEvent);
          list.props.onContentSizeChange(390, 1000);
          list.props.onScroll(scrollEvent(0));
          reportViewport(message.id);
          await new Promise<void>(resolve =>
            requestAnimationFrame(() => resolve()),
          );
        });
        expect(scroll).toHaveBeenCalledWith({ animated: false, offset: 600 });
        expect(list.props.accessibilityElementsHidden).toBe(true);
        expect(onReadVisibleMessages).not.toHaveBeenCalled();
        expect(reportGroupViewport).not.toHaveBeenCalled();

        await ReactTestRenderer.act(() =>
          list.props.onScroll(scrollEvent(600)),
        );
        expect(list.props.accessibilityElementsHidden).toBe(true);
        await ReactTestRenderer.act(() => {
          measureLatestCell(list, 930);
          list.props.onScroll(scrollEvent(600));
        });
        expect(list.props.accessibilityElementsHidden).toBe(false);
        expect(StyleSheet.flatten(list.props.style).opacity).toBeUndefined();
        expect(recordInteraction).toHaveBeenCalledTimes(1);
        expect(onReadVisibleMessages).not.toHaveBeenCalled();
        await ReactTestRenderer.act(() => reportViewport(latest.id));
        expect(onReadVisibleMessages).toHaveBeenCalledWith(2);
        if (kind === 'group')
          expect(reportGroupViewport).toHaveBeenCalledWith(
            [latest.id],
            expect.any(Object),
          );
      } finally {
        AppState.currentState = previousAppState;
      }
    },
  );

  it('keeps a header-only history visible and reveals a short first page at offset zero', async () => {
    const render = (messages: ChatMessage[]) => (
      <ChatScreen
        {...comicChatProps()}
        thread={{
          ...thread,
          messages,
          historyPage: { nextCursor: null, historyRevision: 0 },
        }}
        onLoadHistory={jest.fn()}
      />
    );
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(render([]));
    });
    const list = renderer.root.findByType(FlatList);
    await ReactTestRenderer.act(async () => {
      list.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
      list.props.onContentSizeChange(390, 100);
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
    });
    expect(list.props.accessibilityElementsHidden).toBe(false);
    await ReactTestRenderer.act(() => renderer.update(render([message])));
    expect(list.props.accessibilityElementsHidden).toBe(true);
    await ReactTestRenderer.act(async () => {
      list.props.onContentSizeChange(390, 180);
      measureLatestCell(list, 110);
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
    });
    expect(list.props.accessibilityElementsHidden).toBe(false);
  });

  it('ignores the previous conversation viewport after switching before it settles', async () => {
    const render = (id: string) => (
      <ChatScreen
        {...comicChatProps()}
        thread={{ ...thread, id, messages: [{ ...message, threadId: id }] }}
      />
    );
    const frame = () =>
      new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const layout = { nativeEvent: { layout: { height: 400 } } };
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(render('first-thread'));
    });
    const list = renderer.root.findByType(FlatList);
    const firstScroll = list.props.onScroll;
    await ReactTestRenderer.act(async () => {
      list.props.onLayout(layout);
      list.props.onContentSizeChange(390, 1000);
      await frame();
    });
    await ReactTestRenderer.act(() => renderer.update(render('second-thread')));
    await ReactTestRenderer.act(async () => {
      firstScroll({
        nativeEvent: {
          contentOffset: { y: 600 },
          contentSize: { height: 1000 },
          layoutMeasurement: { height: 400 },
        },
      });
      await frame();
      await frame();
    });
    expect(list.props.accessibilityElementsHidden).toBe(true);
    await ReactTestRenderer.act(async () => {
      list.props.onLayout(layout);
      list.props.onContentSizeChange(390, 180);
      measureLatestCell(list, 110);
      await frame();
    });
    expect(list.props.accessibilityElementsHidden).toBe(false);
  });

  it('scrolls to the latest Butler message after the initial load and native layout', async () => {
    const props = comicChatProps();
    const render = () => (
      <ChatScreen
        {...props}
        thread={{ ...props.thread, agentId: 'miaoxun-butler' }}
      />
    );
    const contributions = jest.mocked(useWorkspaceContributions);
    const loaded = contributions('owner', 'miaoxun-butler');
    contributions.mockReturnValue({ ...loaded, initialLoading: true });
    const scrollToOffset = jest
      .spyOn(FlatList.prototype, 'scrollToOffset')
      .mockImplementation(() => {});
    const waitForFrame = () =>
      new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const scrollEvent = (y: number) => ({
      nativeEvent: {
        contentOffset: { y },
        contentSize: { height: 1000 },
        layoutMeasurement: { height: 400 },
      },
    });

    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(render());
    });
    const list = renderer.root.findByType(FlatList);
    expect(list.props.accessibilityElementsHidden).toBe(false);
    await ReactTestRenderer.act(async () => {
      list.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
      list.props.onContentSizeChange(390, 100);
      await waitForFrame();
    });

    contributions.mockReturnValue(loaded);
    await ReactTestRenderer.act(() => renderer.update(render()));
    expect(list.props.accessibilityElementsHidden).toBe(true);
    await ReactTestRenderer.act(async () => {
      // Native can report the top offset of the newly populated list before
      // the first automatic scroll has a measured content height.
      list.props.onScroll(scrollEvent(0));
      list.props.onContentSizeChange(390, 1000);
      await waitForFrame();
    });
    expect(scrollToOffset).toHaveBeenCalledTimes(1);
    expect(scrollToOffset).toHaveBeenCalledWith({
      animated: false,
      offset: 600,
    });

    expect(list.props.accessibilityElementsHidden).toBe(true);
    await ReactTestRenderer.act(() => {
      measureLatestCell(list, 930);
      list.props.onScroll(scrollEvent(600));
    });
    expect(list.props.accessibilityElementsHidden).toBe(false);

    scrollToOffset.mockClear();
    await ReactTestRenderer.act(() => {
      list.props.onScrollBeginDrag(scrollEvent(130));
      list.props.onScrollEndDrag();
    });
    contributions.mockReturnValue({ ...loaded, initialLoading: true });
    await ReactTestRenderer.act(() => renderer.update(render()));
    contributions.mockReturnValue(loaded);
    await ReactTestRenderer.act(() => renderer.update(render()));
    await ReactTestRenderer.act(async () => {
      list.props.onContentSizeChange(390, 1000);
      await waitForFrame();
    });
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it('opens voice and video choices from the private chat plus menu', async () => {
    const startCall = jest.fn();
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        chatWithOverlays({
          ...comicChatProps(),
          thread,
          showVoiceCallEntry: true,
          onStartVoiceCall: startCall,
        }),
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: 'chat-start-voice-call' }),
    ).toHaveLength(0);
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ testID: 'chat-open-call-options' })
        .props.onPress(),
    );
    expect(
      renderer.root.findByProps({ testID: 'chat-call-options' }),
    ).toBeDefined();
    expect(
      renderer.root.findByProps({ testID: 'chat-video-call-unavailable' }).props
        .disabled,
    ).toBe(true);
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ testID: 'chat-call-options-cancel' })
        .props.onPress(),
    );
    expect(
      renderer.root.findAllByProps({ testID: 'chat-call-options' }),
    ).toHaveLength(0);
    expect(startCall).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ testID: 'chat-open-call-options' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ testID: 'chat-start-voice-call' })
        .props.onPress(),
    );
    expect(startCall).toHaveBeenCalledTimes(1);
  });

  it('keeps the reason visible when voice calls are unavailable', async () => {
    const reason = '当前服务尚未开放语音通话。';
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        chatWithOverlays({
          ...comicChatProps(),
          thread,
          showVoiceCallEntry: true,
          voiceCallUnavailableReason: reason,
        }),
      );
    });
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ testID: 'chat-open-call-options' })
        .props.onPress(),
    );
    const option = renderer.root.findByProps({
      testID: 'chat-voice-call-unavailable',
    });
    expect(option.props.disabled).toBe(true);
    expect(option.props.accessibilityHint).toBe(reason);
  });

  it('keeps calls out of the group chat plus menu', async () => {
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        chatWithOverlays({
          ...comicChatProps(),
          thread: { ...thread, kind: 'group', groupId: 'group-1' },
          showVoiceCallEntry: true,
        }),
      );
    });
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    expect(
      renderer.root.findAllByProps({ testID: 'chat-open-call-options' }),
    ).toHaveLength(0);
  });

  it('merges a real contribution into the ordinary chronological chat timeline', async () => {
    const workspace = agentWorkspace({
      steps: [
        workspaceStep({
          agentId: 'album-manager',
          goal: '筛选旅行照片',
          summary: '已筛出 8 张候选照片。',
          status: 'succeeded',
          createdAt: '2026-09-16T07:00:00.000Z',
        }),
      ],
    });
    jest.mocked(useWorkspaceContributions).mockReturnValue({
      contributions: [{ workspace, step: workspace.steps[0] }],
      unavailable: 0,
      unavailableReasons: {
        authorization: 0,
        source: 0,
        version: 0,
        unavailable: 0,
      },
      hasMore: false,
      error: '',
      loading: false,
      historyLoaded: false,
      initialLoading: false,
      loadMore: async () => {},
      retry: async () => {},
    });
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, agentId: 'album-manager' },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
      token: 'owner-token',
      workspaceContribution: { workspace, step: workspace.steps[0] },
    };
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    const list = renderer.root.findByType(FlatList);
    const footer = list.props.ListFooterComponent as React.ReactElement<{
      children?: React.ReactNode;
    }>;
    expect(footer).toBeTruthy();
    const children = React.Children.toArray(footer.props.children);
    expect(
      children.some(
        child =>
          React.isValidElement(child) &&
          child.type === WorkspaceContributionCard,
      ),
    ).toBe(false);
    expect(list.props.data.map((item: { kind: string }) => item.kind)).toEqual([
      'contribution',
      'message',
    ]);
    expect(list.props.keyExtractor(list.props.data[0])).toBe(
      'contribution:node-1',
    );
    expect(
      list.props.renderItem({ item: list.props.data[0], index: 0 }).type,
    ).toBe(WorkspaceContributionCard);
  });

  it('follows new messages only near the bottom after history is loaded', async () => {
    jest.useFakeTimers();
    jest.mocked(useWorkspaceContributions).mockReturnValue({
      contributions: [],
      unavailable: 0,
      unavailableReasons: {
        authorization: 0,
        source: 0,
        version: 0,
        unavailable: 0,
      },
      hasMore: false,
      error: '',
      loading: false,
      historyLoaded: true,
      initialLoading: false,
      loadMore: async () => {},
      retry: async () => {},
    });
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
      token: 'owner-token',
    };
    const spy = jest
      .spyOn(FlatList.prototype, 'scrollToOffset')
      .mockImplementation(() => {});
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    await ReactTestRenderer.act(async () => {
      jest.runAllTimers();
    });
    spy.mockClear();
    const list = renderer.root.findByType(FlatList);
    await ReactTestRenderer.act(() => {
      list.props.onContentSizeChange(390, 1000);
      list.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
      measureLatestCell(list, 930);
      jest.runAllTimers();
    });
    spy.mockClear();
    const event = (y: number) => ({
      nativeEvent: {
        contentOffset: { y },
        contentSize: { height: 1000 },
        layoutMeasurement: { height: 400 },
      },
    });
    await ReactTestRenderer.act(async () => {
      list.props.onScroll(event(100));
    });
    jest.mocked(useWorkspaceContributions).mockReturnValue({
      contributions: [],
      unavailable: 0,
      unavailableReasons: {
        authorization: 0,
        source: 0,
        version: 0,
        unavailable: 0,
      },
      hasMore: false,
      error: '',
      loading: false,
      historyLoaded: false,
      initialLoading: false,
      loadMore: async () => {},
      retry: async () => {},
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(<ChatScreen {...props} />);
    });
    await ReactTestRenderer.act(async () => {
      list.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
      jest.runAllTimers();
    });
    expect(spy).not.toHaveBeenCalled();
    jest.mocked(useWorkspaceContributions).mockReturnValue({
      contributions: [],
      unavailable: 0,
      unavailableReasons: {
        authorization: 0,
        source: 0,
        version: 0,
        unavailable: 0,
      },
      hasMore: false,
      error: '',
      loading: false,
      historyLoaded: true,
      initialLoading: false,
      loadMore: async () => {},
      retry: async () => {},
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(
        <ChatScreen
          {...props}
          thread={{ ...thread, messages: [message, { ...message, id: '2' }] }}
        />,
      );
    });
    await ReactTestRenderer.act(async () => {
      jest.runAllTimers();
    });
    expect(spy).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => {
      list.props.onScroll(event(600));
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(
        <ChatScreen
          {...props}
          thread={{
            ...thread,
            messages: [
              message,
              { ...message, id: '2' },
              { ...message, id: '3' },
            ],
          }}
        />,
      );
    });
    await ReactTestRenderer.act(async () => {
      jest.runAllTimers();
    });
    expect(spy).toHaveBeenCalled();
    spy.mockClear();
    const contribution = (id: string, createdAt: string) => {
      const workspace = agentWorkspace({
        steps: [workspaceStep({ id, createdAt })],
      });
      return { workspace, step: workspace.steps[0] };
    };
    const recent = contribution('recent', '2026-09-16T09:00:00.000Z');
    jest.mocked(useWorkspaceContributions).mockReturnValue({
      contributions: [recent],
      unavailable: 0,
      unavailableReasons: {
        authorization: 0,
        source: 0,
        version: 0,
        unavailable: 0,
      },
      hasMore: true,
      error: '',
      loading: false,
      historyLoaded: false,
      initialLoading: false,
      loadMore: async () => {},
      retry: async () => {},
    });
    const latestThread = {
      ...thread,
      messages: [message, { ...message, id: '2' }, { ...message, id: '3' }],
    };
    await ReactTestRenderer.act(async () => {
      renderer.update(<ChatScreen {...props} thread={latestThread} />);
    });
    await ReactTestRenderer.act(async () => {
      jest.runAllTimers();
    });
    expect(spy).toHaveBeenCalled();
    spy.mockClear();
    const earlier = contribution('earlier', '2026-09-16T07:00:00.000Z');
    jest.mocked(useWorkspaceContributions).mockReturnValue({
      contributions: [recent, earlier],
      unavailable: 0,
      unavailableReasons: {
        authorization: 0,
        source: 0,
        version: 0,
        unavailable: 0,
      },
      hasMore: false,
      error: '',
      loading: false,
      historyLoaded: true,
      initialLoading: false,
      loadMore: async () => {},
      retry: async () => {},
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(<ChatScreen {...props} thread={latestThread} />);
    });
    await ReactTestRenderer.act(async () => {
      jest.runAllTimers();
    });
    expect(spy).not.toHaveBeenCalled();
    spy.mockClear();
    await ReactTestRenderer.act(async () => {
      list.props.onScroll(event(100));
      renderer.root.findByType(ChatComposer).props.onChangeDraft('继续');
    });
    await ReactTestRenderer.act(async () => {
      renderer.root.findByType(ChatComposer).props.onSend();
    });
    await ReactTestRenderer.act(async () => {
      jest.runAllTimers();
    });
    expect(props.onSend).toHaveBeenCalled();
    expect(spy).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it.each(['ui-agent', 'group'] as const)(
    'does not poll workspace contributions for a %s conversation',
    async kind => {
      const props = {
        palette: palettes.light,
        language: 'zh' as const,
        currentUserId: 'user-1',
        currentUserName: 'Gary',
        thread: {
          ...thread,
          agentId: kind === 'ui-agent' ? 'ui-agent' : 'comic-diary',
          kind: kind === 'group' ? ('group' as const) : ('agent' as const),
        },
        agents: [],
        renderUserAvatar: () => <View />,
        token: 'owner',
        onBack: jest.fn(),
        onSend: jest.fn(),
        onDeleteMessage: jest.fn(),
        onRecallMessage: jest.fn(),
        onSetMuted: jest.fn(async () => undefined),
        onActionError: jest.fn(),
      };
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
      });
      expect(
        jest.mocked(useWorkspaceContributions).mock.calls.at(-1)?.[1],
      ).toBeUndefined();
    },
  );

  it('selects one contribution explicitly, sends its node context, and removes it before an ordinary new request', async () => {
    const workspace = agentWorkspace({
      id: '45267cd7-549c-4f8f-8576-49d061cc335a',
    });
    const context = {
      id: workspace.id,
      revision: 3,
      currentRound: 1,
      nodeId: '12a41286-e950-42a7-b482-1d1c56414e89',
      goal: workspace.goal,
    };
    jest.mocked(useWorkspaceContributions).mockReturnValue({
      contributions: [{ workspace, step: workspace.steps[0] }],
      unavailable: 0,
      unavailableReasons: {
        authorization: 0,
        source: 0,
        version: 0,
        unavailable: 0,
      },
      hasMore: false,
      error: '',
      loading: false,
      historyLoaded: false,
      initialLoading: false,
      loadMore: async () => {},
      retry: async () => {},
    });
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, kind: 'agent' as const, agentId: 'comic-diary' },
      agents: [],
      renderUserAvatar: () => <View />,
      token: 'owner',
      onBack: jest.fn(),
      onSend: jest.fn<
        Promise<boolean>,
        Parameters<React.ComponentProps<typeof ChatScreen>['onSend']>
      >(async () => true),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
      onOpenWorkspace: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    const list = renderer.root.findByType(FlatList);
    const contribution = list.props.data.find(
      (item: { kind: string }) => item.kind === 'contribution',
    );
    const card = list.props.renderItem({ item: contribution, index: 0 });
    const composer = () => renderer.root.findByType(ChatComposer);
    expect(composer().props.workspaceActions).toBeUndefined();
    await ReactTestRenderer.act(async () => {
      card.props.onDiscuss(context);
    });
    expect(
      renderer.root.findByType(WorkspaceContextCard).props.context,
    ).toEqual(context);
    await ReactTestRenderer.act(async () => {
      composer().props.onChangeDraft('请解释这一步');
    });
    await ReactTestRenderer.act(async () => {
      composer().props.onSend();
    });
    expect(props.onSend.mock.calls[0][6]).toEqual(context);
    await ReactTestRenderer.act(async () => {
      renderer.root.findByType(WorkspaceContextCard).props.onRemove();
    });
    await ReactTestRenderer.act(async () => {
      composer().props.onChangeDraft('一个新需求');
    });
    await ReactTestRenderer.act(async () => {
      composer().props.onSend();
    });
    expect(props.onSend.mock.calls[1][6]).toBeUndefined();
    expect(props.onSend.mock.calls[1][7]).toBe(true);
    await ReactTestRenderer.act(async () => {
      card.props.onDiscuss(context);
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(
        <ChatScreen {...props} token="new-owner" currentUserId="other-user" />,
      );
    });
    expect(renderer.root.findAllByType(WorkspaceContextCard)).toHaveLength(0);
  });

  it('does not append the same Butler quick command twice', async () => {
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, agentId: 'miaoxun-butler' },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    const composer = () => renderer.root.findByType(ChatComposer);
    await ReactTestRenderer.act(() =>
      composer().props.onQuickCommand('生成今日待办'),
    );
    await ReactTestRenderer.act(() =>
      composer().props.onQuickCommand('生成今日待办'),
    );
    expect(composer().props.draft).toBe('生成今日待办');
  });

  it('speech text stays in the editable draft and sends only after an explicit confirmation', async () => {
    let recognized!: (text: string) => void;
    const result = new Promise<string>(resolve => {
      recognized = resolve;
    });
    jest
      .mocked(prepareSpeechRecognition)
      .mockReturnValue({ result: Promise.resolve(), cancel: jest.fn() });
    jest
      .mocked(startSpeechRecognition)
      .mockReturnValue({ result, cancel: jest.fn(), finish: jest.fn() });
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    await ReactTestRenderer.act(async () =>
      renderer.root
        .findByProps({ accessibilityLabel: '切换语音输入' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(async () =>
      renderer.root
        .findByProps({ accessibilityLabel: '按住转文字' })
        .props.onLongPress(),
    );
    await ReactTestRenderer.act(async () => recognized('帮我规划明天的安排'));
    const composer = () => renderer.root.findByType(ChatComposer);
    expect(composer().props.draft).toBe('帮我规划明天的安排');
    expect(props.onSend).not.toHaveBeenCalled();
    const review = renderer.root.findByProps({ testID: 'chat-speech-review' });
    await ReactTestRenderer.act(async () =>
      review.findByProps({ accessibilityLabel: '发送消息' }).props.onPress(),
    );
    expect(props.onSend).toHaveBeenCalledTimes(1);
    expect(props.onSend.mock.calls[0][0]).toBe('帮我规划明天的安排');
  });

  it('leaving ChatScreen cancels a pending hold permission request instead of opening a late microphone', async () => {
    let allow!: () => void;
    const result = new Promise<void>(resolve => {
      allow = resolve;
    });
    const cancel = jest.fn();
    jest.mocked(prepareSpeechRecognition).mockReturnValue({ result, cancel });
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    await ReactTestRenderer.act(async () =>
      renderer.root
        .findByProps({ accessibilityLabel: '切换语音输入' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(async () =>
      renderer.root
        .findByProps({ accessibilityLabel: '按住转文字' })
        .props.onLongPress(),
    );
    await ReactTestRenderer.act(async () => renderer.unmount());
    expect(cancel).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => allow());
    expect(startSpeechRecognition).not.toHaveBeenCalled();
    expect(props.onSend).not.toHaveBeenCalled();
    expect(props.onActionError).not.toHaveBeenCalled();
  });

  it('opens 妙猜猜 with a local conversation snapshot instead of a thread id reference', async () => {
    const onActionError = jest.fn();
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError,
    };
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '妙猜猜' })
        .props.onPress(),
    );
    expect(mockAssist.askButler).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'chat-draft',
        id: null,
        metadata: expect.objectContaining({ threadId: thread.id }),
      }),
    );
    expect(onActionError).not.toHaveBeenCalled();
  });

  it('reports unavailable attachment actions instead of inserting their labels', async () => {
    const onActionError = jest.fn();
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, kind: 'agent' as const, agentId: 'comic-diary' },
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend: jest.fn(),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError,
    };
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '更多功能' })
        .props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      renderer.root
        .findByProps({ accessibilityLabel: '添加相册' })
        .props.onPress(),
    );
    expect(onActionError).toHaveBeenCalledWith(expect.stringContaining('相册'));
    expect(renderer.root.findByType(ChatComposer).props.draft).toBe('');
  });
  it('ignores native attachment results after a token, account or thread change and requires story text before sending images', async () => {
    let finish!: (result: {
      kind: 'station-photo';
      id: string;
      title: string;
    }) => void;
    const prepare = jest.fn(
      () =>
        new Promise<{ kind: 'station-photo'; id: string; title: string }>(
          resolve => {
            finish = resolve;
          },
        ),
    );
    const props = {
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: { ...thread, kind: 'agent' as const, agentId: 'comic-diary' },
      agents: [],
      renderUserAvatar: () => <View />,
      token: 'owner',
      onBack: jest.fn(),
      onSend: jest.fn<
        Promise<boolean>,
        Parameters<React.ComponentProps<typeof ChatScreen>['onSend']>
      >(async () => true),
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
      onPrepareComposerTool: prepare,
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    const composer = () => renderer.root.findByType(ChatComposer);
    ReactTestRenderer.act(() => composer().props.onComposerTool('相册'));
    await ReactTestRenderer.act(async () => {
      renderer.update(
        <ChatScreen
          {...props}
          token="other"
          currentUserId="user-2"
          thread={{ ...props.thread, id: 'other-thread' }}
        />,
      );
    });
    await ReactTestRenderer.act(async () =>
      finish({ kind: 'station-photo', id: 'late', title: '迟回照片' }),
    );
    expect(
      renderer.root
        .findAllByType(Text)
        .map(node => node.props.children)
        .flat(Infinity),
    ).not.toContain('迟回照片');
    expect(props.onActionError).not.toHaveBeenCalled();
    ReactTestRenderer.act(() => composer().props.onComposerTool('相册'));
    await ReactTestRenderer.act(async () =>
      finish({ kind: 'station-photo', id: 'selected', title: '明确所选' }),
    );
    await ReactTestRenderer.act(async () => composer().props.onSend());
    expect(props.onSend).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () =>
      composer().props.onChangeDraft('把这张照片作为桥边散步的画面参考'),
    );
    await ReactTestRenderer.act(async () => composer().props.onSend());
    expect(props.onSend.mock.calls[0][0]).toContain('桥边散步');
    expect(props.onSend.mock.calls[0][3]).toEqual([
      { kind: 'station-photo', id: 'selected', title: '明确所选' },
    ]);
  });
  it('revise preloads all supported sources and removing a photo sends the complete remaining source selection', async () => {
    const previewId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const photoId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const diaryId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const outputId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const threadId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const preview = parseContentPreview({
      id: previewId,
      version: 1,
      revision: 3,
      snapshotHash: 'a'.repeat(64),
      kind: 'diary',
      status: 'pending',
      threadId,
      inputMessageId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      outputMessageId: outputId,
      snapshot: { title: '散步', body: '经过桥边', mood: '' },
      sources: [
        {
          type: 'station-photo',
          id: photoId,
          mediaAssetId: photoId,
          title: '旧参考图',
        },
        { type: 'station-diary', id: diaryId, title: '旧日记' },
      ],
      allowedActions: ['confirm', 'reject'],
      expiresAt: '2099-01-01T00:00:00Z',
      result: null,
    });
    jest.mocked(chatContentApi.get).mockResolvedValue(preview);
    setAIContractSession('owner', { chatContent: 1 });
    const onSend = jest.fn<
      Promise<boolean>,
      Parameters<React.ComponentProps<typeof ChatScreen>['onSend']>
    >(async () => true);
    const comicThread = {
      ...thread,
      id: threadId,
      kind: 'agent',
      agentId: 'comic-diary',
      messages: [
        {
          id: outputId,
          threadId,
          senderType: 'agent',
          senderName: '漫画',
          content: '草稿已整理',
          metadata: { contentPreview: { version: 1 as const, id: previewId } },
        },
      ],
    };
    const props = {
      token: 'owner',
      palette: palettes.light,
      language: 'zh' as const,
      currentUserId: 'user-1',
      currentUserName: 'Gary',
      thread: comicThread,
      agents: [],
      renderUserAvatar: () => <View />,
      onBack: jest.fn(),
      onSend,
      onDeleteMessage: jest.fn(),
      onRecallMessage: jest.fn(),
      onSetMuted: jest.fn(async () => undefined),
      onActionError: jest.fn(),
    };
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
    });
    const list = renderer.root.findByType(FlatList);
    const rendered = list.props.renderItem({
      item: list.props.data[0],
      index: 0,
    });
    await ReactTestRenderer.act(async () => {
      rendered.props.contentPreviewCard.props.onSelectContext();
    });
    const composer = () => renderer.root.findByType(ChatComposer);
    expect(composer().props.contextRefs).toEqual([
      { kind: 'station-photo', id: photoId, title: '旧参考图' },
      { kind: 'station-diary', id: diaryId, title: '旧日记' },
    ]);
    await ReactTestRenderer.act(async () => {
      composer().props.onRemoveContextReference(0);
    });
    await ReactTestRenderer.act(async () => {
      composer().props.onChangeDraft('不要这张照片，只根据日记重新整理');
    });
    await ReactTestRenderer.act(async () => {
      composer().props.onSend();
    });
    expect(onSend.mock.calls[0][3]).toEqual([
      { kind: 'station-diary', id: diaryId, title: '旧日记' },
    ]);
    expect(onSend.mock.calls[0][8]).toEqual({ id: previewId, revision: 3 });
    expect(composer().props.workspaceActions).toBeUndefined();
  });
  it.each([true, false])(
    'a plain comic reply refreshes the old proposal only after an accepted send: %p',
    async accepted => {
      const previewId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const threadId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const outputId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
      const proposal = parseContentPreview({
        id: previewId,
        version: 1,
        revision: 1,
        snapshotHash: 'a'.repeat(64),
        kind: 'diary',
        status: 'pending',
        threadId,
        inputMessageId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        outputMessageId: outputId,
        snapshot: { title: '旧提案', body: '桥边', mood: '' },
        sources: [],
        allowedActions: ['confirm', 'reject'],
        expiresAt: '2099-01-01T00:00:00Z',
        result: null,
      });
      jest
        .mocked(chatContentApi.get)
        .mockReset()
        .mockResolvedValueOnce(proposal)
        .mockResolvedValue({
          ...proposal,
          status: 'superseded',
          revision: 2,
          allowedActions: [],
        });
      setAIContractSession('owner', { chatContent: 1 });
      let finish!: (value: boolean) => void;
      const onSend = jest.fn(
        () =>
          new Promise<boolean>(resolve => {
            finish = resolve;
          }),
      );
      const props = {
        token: 'owner',
        palette: palettes.light,
        language: 'zh' as const,
        currentUserId: 'user-1',
        currentUserName: 'Gary',
        thread: {
          ...thread,
          id: threadId,
          agentId: 'comic-diary',
          messages: [
            {
              id: outputId,
              threadId,
              senderType: 'agent',
              senderName: '漫画',
              content: '请确认',
              metadata: {
                contentPreview: { version: 1 as const, id: previewId },
              },
            },
          ],
        },
        agents: [],
        renderUserAvatar: () => <View />,
        onBack: jest.fn(),
        onSend,
        onDeleteMessage: jest.fn(),
        onRecallMessage: jest.fn(),
        onSetMuted: jest.fn(async () => undefined),
        onActionError: jest.fn(),
      };
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<ChatScreen {...props} />);
      });
      const card = () => {
        const list = renderer.root.findByType(FlatList);
        return list.props.renderItem({ item: list.props.data[0], index: 0 })
          .props.contentPreviewCard;
      };
      expect(card().props.preview.status).toBe('pending');
      await ReactTestRenderer.act(async () => {
        renderer.root
          .findByType(ChatComposer)
          .props.onChangeDraft('改成夜晚，请先讨论');
      });
      ReactTestRenderer.act(() => {
        renderer.root.findByType(ChatComposer).props.onSend();
      });
      expect(card().props.busy).toBe(true);
      await ReactTestRenderer.act(async () => {
        finish(accepted);
      });
      expect(card().props.busy).toBe(false);
      expect(card().props.preview.status).toBe(
        accepted ? 'superseded' : 'pending',
      );
      expect(chatContentApi.get).toHaveBeenCalledTimes(accepted ? 2 : 1);
    },
  );
});
