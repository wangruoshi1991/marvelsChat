import React from 'react';
import { View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import Renderer, { act } from 'react-test-renderer';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import type { ChatThread, ThreadListSource } from '../src/features/session';
import { useSessionQueries } from '../src/features/session/useSessionQueries';
import type { AgentDTO } from '../src/models/api';
import { palettes } from '../src/shared/theme';

jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => ({ isActive: false }),
}));

const agents: AgentDTO[] = [];
const initial: ChatThread = {
  id: 'one',
  title: '会话一',
  kind: 'direct',
  avatarText: '一',
  pinned: false,
  lastContent: '你好',
  unreadCount: 0,
  messages: [],
};
const renderAvatar = jest.fn(() => <View />);
const open = jest.fn();
let queries: ReturnType<typeof useSessionQueries>;
const Inbox = React.memo(function SubscribedInbox({
  source,
}: {
  source: ThreadListSource;
}) {
  return (
    <ThreadListScreen
      threadList={source}
      palette={palettes.light}
      language="zh"
      agents={agents}
      notices={[]}
      unreadNoticeCount={0}
      selectedMessageTab="chat"
      renderUserAvatar={renderAvatar}
      onOpenThread={open}
      onOpenMessageActions={jest.fn()}
      onOpenSearch={jest.fn()}
      onSelectMessageTab={jest.fn()}
      onMarkNotificationRead={jest.fn()}
      onAcceptFriendRequest={jest.fn()}
      onRejectFriendRequest={jest.fn()}
    />
  );
});
function Harness() {
  queries = useSessionQueries();
  return <Inbox source={queries.threadList} />;
}

test('list subscribes to displayed fields, reads the latest thread on press and retires account snapshots', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Harness />);
  });
  try {
    await act(async () => queries.setThreadsState([initial]));
    const original = queries.threadList;
    const list = () => tree.root.findByType(FlashList).props;
    const before = list().data;
    const revision = list().extraData;
    expect(before[0].stableId).toBe(initial.id);
    expect(before[0]).not.toHaveProperty('messages');
    expect(renderAvatar).toHaveBeenCalled();
    renderAvatar.mockClear();

    await act(async () => queries.setUnreadNoticeCount(3));
    const corrected = { ...initial, historyRevision: 8 };
    await act(async () => queries.setThreadsState([corrected]));
    expect(queries.threadList).toBe(original);
    expect(list().data).toBe(before);
    expect(list().extraData).toBe(revision);
    expect(renderAvatar).not.toHaveBeenCalled();
    await act(async () => {
      tree.root.findByProps({ testID: 'conversation-row-one' }).props.onPress();
    });
    expect(open).toHaveBeenCalledWith(corrected);

    await act(async () =>
      queries.setThreadsState([{ ...corrected, unreadCount: 3 }]),
    );
    expect(list().extraData).toBe(revision + 1);
    expect(list().data[0].unread).toBe(3);
    expect(renderAvatar).toHaveBeenCalledTimes(1);
    await act(async () => {
      queries.replaceQueryScope();
      queries.setThreadsState([{ ...initial, title: '新账号' }]);
    });
    expect(queries.threadList).not.toBe(original);
    expect(original.getSnapshot()).toEqual([]);
    expect(list().data[0].title).toBe('新账号');
  } finally {
    await act(async () => tree.unmount());
  }
});
