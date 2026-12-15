import React from 'react';
import { StyleSheet, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { mockThreadList } from '../__fixtures__/threadList';
import { ThreadListScreen } from '../src/features/messages/ThreadListScreen';
import { ChatMessage, ChatThread } from '../src/features/session/sessionTypes';
import { palettes } from '../src/shared/theme';
import { xunV3Palette } from '../src/shared/xunPalette';

jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => ({ isActive: false }),
}));

const content = JSON.stringify({
  title: '周末',
  summary: '一起出发',
  frames: [
    {
      title: '车站',
      scene: '晨光',
      caption: '天亮了',
      dialogue: '走吧',
      mood: 'hopeful',
      camera: 'wide',
      mediaAssetIds: ['private-media-id'],
    },
  ],
});
const reply: ChatMessage = {
  id: 'reply',
  threadId: 'comic-thread',
  senderType: 'agent',
  senderName: '漫画助手',
  content,
  metadata: { provider: 'new-api' },
};

test.each([
  ['recognized model draft', reply, content, true],
  ['user JSON', { ...reply, senderType: 'user' }, content, false],
  ['unmarked reply', { ...reply, metadata: {} }, content, true],
  [
    'new dispatch reply',
    { ...reply, metadata: { agentDispatch: { version: 1, kind: 'reply' } } },
    content,
    false,
  ],
  [
    'new dispatch clarification',
    { ...reply, metadata: { agentDispatch: { version: 1, kind: 'clarify' } } },
    content,
    false,
  ],
  [
    'unknown schema',
    { ...reply, content: '{"frames":[]}' },
    '{"frames":[]}',
    false,
  ],
  ['newer unmatched preview', reply, '新的消息', false],
  [
    'agent prose',
    { ...reply, content: '**三步路线图**\n\n1. 准备素材\n2. 确认页面' },
    '**三步路线图**\n\n1. 准备素材\n2. 确认页面',
    false,
    '三步路线图 1. 准备素材 2. 确认页面',
  ],
  [
    'user prose',
    { ...reply, senderType: 'user', content: '**我的原文**' },
    '**我的原文**',
    false,
    '**我的原文**',
  ],
  [
    'unknown JSON containing markup',
    { ...reply, content: '{"unknown":"**保留原文**"}' },
    '{"unknown":"**保留原文**"}',
    false,
    '{"unknown":"**保留原文**"}',
  ],
  [
    'newer unmatched markup',
    reply,
    '**尚未同步来源的内容**',
    false,
    '**尚未同步来源的内容**',
  ],
])(
  'thread preview presents %s without changing stored messages',
  (_name, message, lastContent, formatted, expectedPreview = lastContent) => {
    const thread: ChatThread = {
      id: 'comic-thread',
      title: '漫画日记',
      avatarText: '漫',
      agentId: 'comic-diary',
      kind: 'agent',
      pinned: false,
      unreadCount: 0,
      lastContent: lastContent as string,
      messages: [message as ChatMessage],
    };
    const before = JSON.stringify(thread);
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <ThreadListScreen
          palette={palettes.light}
          language="zh"
          threadList={mockThreadList([thread])}
          agents={[]}
          notices={[]}
          unreadNoticeCount={0}
          selectedMessageTab="chat"
          renderUserAvatar={() => null}
          onOpenThread={jest.fn()}
          onOpenMessageActions={jest.fn()}
          onOpenSearch={jest.fn()}
          onSelectMessageTab={jest.fn()}
          onMarkNotificationRead={jest.fn(async () => undefined)}
          onAcceptFriendRequest={jest.fn(async () => undefined)}
          onRejectFriendRequest={jest.fn(async () => undefined)}
        />,
      );
    });
    const displayed = renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat(Infinity)
      .join(' ');
    if (formatted) {
      expect(displayed).toContain('分镜草稿');
      expect(displayed).toContain('一起出发');
      expect(displayed).not.toMatch(/mediaAssetIds|private-media-id|"frames"/);
    } else {
      expect(displayed).toContain(expectedPreview);
    }
    expect(JSON.stringify(thread)).toBe(before);
    act(() => renderer.unmount());
  },
);

test('Xun highlights any pinned conversation and clears the highlight when unpinned', () => {
  const threads: ChatThread[] = [
    {
      id: 'butler',
      title: '妙讯管家',
      avatarText: '妙',
      agentId: 'miaoxun-butler',
      kind: 'agent',
      pinned: false,
      unreadCount: 0,
      lastContent: '',
      messages: [],
    },
    {
      id: 'group',
      title: '置顶群聊',
      avatarText: '群',
      kind: 'group',
      pinned: true,
      unreadCount: 0,
      lastContent: '',
      messages: [],
    },
  ];
  const renderList = (items: ChatThread[]) => (
    <ThreadListScreen
      palette={xunV3Palette(palettes.light)}
      language="zh"
      threadList={mockThreadList(items)}
      agents={[]}
      notices={[]}
      unreadNoticeCount={0}
      selectedMessageTab="chat"
      renderUserAvatar={() => null}
      onOpenThread={jest.fn()}
      onOpenMessageActions={jest.fn()}
      onOpenSearch={jest.fn()}
      onSelectMessageTab={jest.fn()}
      onMarkNotificationRead={jest.fn(async () => undefined)}
      onAcceptFriendRequest={jest.fn(async () => undefined)}
      onRejectFriendRequest={jest.fn(async () => undefined)}
    />
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(renderList(threads));
  });
  const rowColor = (title: string) => {
    const row = renderer.root.findAll(
      node =>
        node.props.accessibilityLabel === title &&
        node.props.style !== undefined,
    )[0];
    const style = row.props.style;
    return StyleSheet.flatten(
      typeof style === 'function' ? style({ pressed: false }) : style,
    ).backgroundColor;
  };
  expect(rowColor('妙讯管家')).toBe('transparent');
  expect(rowColor('置顶群聊')).toBe('#e7ebf2');
  act(() => {
    renderer.update(
      renderList(
        threads.map(thread => ({ ...thread, pinned: !thread.pinned })),
      ),
    );
  });
  expect(rowColor('妙讯管家')).toBe('#e7ebf2');
  expect(rowColor('置顶群聊')).toBe('transparent');
  act(() => renderer.unmount());
});
