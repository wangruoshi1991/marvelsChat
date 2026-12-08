import React from 'react';
import { Modal } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { ChatPageSurface } from '../src/features/messages/ChatPageSurface';
import { ThreadSettingsSheet } from '../src/features/messages/ThreadSettingsSheet';
import { groupChatApi } from '../src/services/api/groupChatApi';
import { messageApi } from '../src/services/api/messageApi';
import { palettes } from '../src/shared/theme';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});

jest.mock('../src/services/api/groupChatApi', () => ({
  groupChatApi: { members: jest.fn(), leave: jest.fn() },
}));

const api = jest.mocked(groupChatApi);
const press = (tree: TestRenderer.ReactTestRenderer, id: string) =>
  tree.root
    .findAllByProps({ testID: id })
    .find(node => typeof node.props.onPress === 'function')!;
const props = {
  visible: false,
  muted: false,
  threadId: 'group-thread',
  palette: palettes.light,
  language: 'zh' as const,
  onClose: jest.fn(),
  onSetMuted: jest.fn(async () => undefined),
  token: 'token',
  groupId: 'group-id',
  hasLeftGroup: false,
  onGroupLeft: jest.fn(),
  onActionError: jest.fn(),
};

describe('group chat thread settings', () => {
  beforeEach(() => api.members.mockReset());
  afterEach(() => jest.restoreAllMocks());

  test('does not read members until the settings sheet is visible', async () => {
    await act(async () => {
      TestRenderer.create(<ThreadSettingsSheet {...props} />);
    });
    expect(api.members).not.toHaveBeenCalled();
  });

  test('system back closes the search filter, then the search and settings', async () => {
    const onClose = jest.fn();
    let requestBack: (() => void) | undefined;
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThreadSettingsSheet
          {...props}
          visible
          hasLeftGroup
          searchFiltersEnabled
          onClose={onClose}
          onBackActionChange={action => {
            requestBack = action;
          }}
          onOpenMessage={jest.fn()}
        />,
      );
    });
    expect(tree.root.findAllByType(Modal)).toHaveLength(0);
    const openSearch = () =>
      tree.root
        .findAllByProps({ accessibilityLabel: '查找聊天记录' })
        .find(node => typeof node.props.onPress === 'function')!
        .props.onPress();
    const back = () => {
      expect(requestBack).toBeDefined();
      requestBack!();
    };
    await act(async () => openSearch());
    expect(
      tree.root.findAllByProps({ testID: 'chat-search-submit' }).length,
    ).toBeGreaterThan(0);
    const dateFilter = tree.root
      .findAllByProps({ testID: 'chat-search-filter-date' })
      .find(node => typeof node.props.onPress === 'function');
    expect(dateFilter).toBeDefined();
    await act(async () => dateFilter?.props.onPress());
    expect(
      tree.root.findAllByProps({ testID: 'chat-search-submit' }),
    ).toHaveLength(0);

    await act(async () => back());
    expect(
      tree.root.findAllByProps({ testID: 'chat-search-submit' }).length,
    ).toBeGreaterThan(0);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => back());
    expect(
      tree.root.findAllByProps({ testID: 'chat-search-submit' }),
    ).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => back());
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  test('uses persisted exit status without requesting inaccessible members', async () => {
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThreadSettingsSheet {...props} visible hasLeftGroup />,
      );
    });
    expect(api.members).not.toHaveBeenCalled();
    expect(
      tree.root.findAllByProps({ testID: 'group-history-retained' }).length,
    ).toBeGreaterThan(0);
    await act(async () => tree.unmount());
  });

  test('shared photos and files start the matching search for retained group history', async () => {
    const onClose = jest.fn();
    const onOpenMessage = jest.fn();
    const item = {
      id: 'original',
      threadId: props.threadId,
      senderType: 'user' as const,
      senderName: '曾经的群成员',
      content: '',
    };
    let finishPhotoSearch!: (value: {
      items: (typeof item)[];
      nextCursor: null;
    }) => void;
    const search = jest
      .spyOn(messageApi, 'searchHistory')
      .mockReturnValueOnce(
        new Promise(resolve => {
          finishPhotoSearch = resolve;
        }),
      )
      .mockResolvedValueOnce({ items: [item], nextCursor: null });
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThreadSettingsSheet
          {...props}
          visible
          groupMembershipStatus="removed"
          groupManagementEnabled
          searchFiltersEnabled
          onOpenMessage={onOpenMessage}
          onClose={onClose}
        />,
      );
    });
    expect(api.members).not.toHaveBeenCalled();
    expect(
      tree.root.findAllByProps({ accessibilityLabel: '群聊资料' }),
    ).toHaveLength(0);
    await act(async () =>
      press(tree, 'chat-settings-shared-photos').props.onPress(),
    );
    expect(search).toHaveBeenLastCalledWith(
      props.threadId,
      props.token,
      { attachmentKind: 'image' },
      undefined,
    );
    await act(async () => tree.root.findByType(ChatPageSurface).props.onBack());
    await act(async () =>
      press(tree, 'chat-settings-shared-files').props.onPress(),
    );
    expect(search).toHaveBeenLastCalledWith(
      props.threadId,
      props.token,
      { attachmentKind: 'file' },
      undefined,
    );
    await act(async () =>
      finishPhotoSearch({
        items: [{ ...item, id: 'late-photo' }],
        nextCursor: null,
      }),
    );
    expect(
      tree.root.findAllByProps({ testID: 'chat-history-result-late-photo' }),
    ).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () =>
      press(tree, 'chat-history-result-original').props.onPress(),
    );
    expect(onOpenMessage).toHaveBeenCalledWith(item);
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  test('clear history confirms, preserves a failure for retry and blocks duplicate writes', async () => {
    const onClose = jest.fn();
    let finish!: () => void;
    const onClearHistory = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error('服务器未确认，请核对后重试。'))
      .mockReturnValueOnce(
        new Promise(resolve => {
          finish = resolve;
        }),
      );
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThreadSettingsSheet
          {...props}
          visible
          groupMembershipStatus="left"
          onClearHistory={onClearHistory}
          onClose={onClose}
        />,
      );
    });
    const open = () =>
      press(tree, 'chat-settings-clear-history').props.onPress();
    const confirm = () =>
      press(tree, 'conversation-confirm-submit').props.onPress;
    const back = () => tree.root.findByType(ChatPageSurface).props.onBack();
    await act(async () => open());
    await act(async () =>
      press(tree, 'conversation-confirm-cancel').props.onPress(),
    );
    expect(onClearHistory).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => open());
    await act(async () => confirm()());
    expect(
      tree.root.findAllByProps({ accessibilityRole: 'alert' })[0].props
        .children,
    ).toBe('服务器未确认，请核对后重试。');
    const submit = confirm();
    await act(async () => {
      submit();
      submit();
      back();
    });
    expect(onClearHistory).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
    expect(press(tree, 'conversation-confirm-submit').props.disabled).toBe(
      true,
    );
    await act(async () => finish());
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });
});
