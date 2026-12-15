import type { ChatThread } from '../src/features/session';
import type { AgentIdentityDTO } from '../src/models/api';
import {
  sameThreadRow,
  toThreadRowModel,
} from '../src/features/messages/thread-list/threadRowModel';

const capabilities = { manage: true, mention: true, announcement: true };
const thread: ChatThread = {
  id: 'direct-1',
  kind: 'direct',
  peerUserId: 'peer',
  title: '小鱼',
  avatarText: '鱼',
  lastContent: '',
  messages: [],
  pinned: false,
  unreadCount: 0,
};

function row(changes: Partial<ChatThread> = {}) {
  return toThreadRowModel({ ...thread, ...changes }, 'zh', null, capabilities);
}

test('projects an empty conversation into a localized summary without history or callbacks', () => {
  const summary = row();
  expect(summary).toMatchObject({
    stableId: thread.id,
    title: thread.title,
    preview: '暂无消息',
    timestamp: null,
    allowedActions: ['open', 'pin', 'unread', 'more'],
  });
  expect(summary).not.toHaveProperty('messages');
  expect(
    Object.values(summary).some(value => typeof value === 'function'),
  ).toBe(false);
  expect(toThreadRowModel(thread, 'en', null, capabilities).preview).toBe(
    'No messages yet',
  );
});

test('keeps the full accessible title and truncates long titles without splitting surrogate pairs', () => {
  const title = '🐟'.repeat(81);
  expect(row({ title })).toMatchObject({
    title: '🐟'.repeat(79) + '…',
    accessibilityTitle: title,
  });
  const exact = '🐟'.repeat(80);
  expect(row({ title: exact }).title).toBe(exact);
});

test('caps the visible badge while retaining the count for accessibility and manual unread separately', () => {
  expect(row({ unreadCount: -1 })).toMatchObject({ unread: 0, unreadLabel: 0 });
  expect(row({ unreadCount: 99 }).unreadLabel).toBe(99);
  expect(row({ unreadCount: 100 })).toMatchObject({
    unread: 100,
    unreadLabel: '99+',
  });
  expect(row({ manualUnread: true })).toMatchObject({
    unread: 0,
    manualUnread: true,
  });
  expect(
    sameThreadRow(row({ unreadCount: 100 }), row({ unreadCount: 101 })),
  ).toBe(false);
});

test('formats only a matching, current Agent reply', () => {
  const reply = {
    id: 'reply',
    threadId: thread.id,
    senderType: 'agent',
    senderName: '助手',
    content: '**计划**',
  };
  const agent = {
    kind: 'agent',
    agentId: 'helper',
    lastContent: reply.content,
  };
  expect(row({ ...agent, messages: [reply] }).preview).toBe('计划');
  expect(
    row({ ...agent, messages: [{ ...reply, recalledAt: 'now' }] }).preview,
  ).toBe(reply.content);
  expect(
    row({ ...agent, messages: [{ ...reply, deletedAt: 'now' }] }).preview,
  ).toBe(reply.content);
  expect(
    row({ ...agent, messages: [reply], lastContent: '**更新**' }).preview,
  ).toBe('**更新**');
  expect(
    row({ ...agent, messages: [{ ...reply, senderType: 'user' }] }).preview,
  ).toBe(reply.content);
});

test('distinguishes group indicators from permitted actions and omits management for Agents', () => {
  const group: ChatThread = {
    ...thread,
    kind: 'group',
    groupId: 'group',
    groupMembershipStatus: 'active',
    unreadMentionCount: 2,
    groupAnnouncementUnread: true,
  };
  const enabled = row(group);
  expect(enabled.allowedActions).toEqual([
    'open',
    'mention',
    'announcement',
    'pin',
    'unread',
    'more',
  ]);
  const disabled = toThreadRowModel(group, 'zh', null, {
    manage: false,
    announcement: false,
    mention: false,
  });
  expect(disabled).toMatchObject({
    mention: true,
    announcement: true,
    allowedActions: ['open'],
  });
  expect(sameThreadRow(enabled, disabled)).toBe(false);
  expect(row({ ...group, groupMembershipStatus: 'left' }).announcement).toBe(
    false,
  );
  expect(row({ agentId: 'helper' }).allowedActions).toEqual(['open']);
  expect(row({ peerUserId: null }).allowedActions).toEqual(['open']);
});

test('row equality tracks displayed avatar changes and ignores unrelated history revisions', () => {
  const before = row({ avatarConfig: { seed: 'same' } });
  const after = row({ avatarConfig: { seed: 'same' }, historyRevision: 3 });
  expect(sameThreadRow(before, after)).toBe(true);
  expect(sameThreadRow(before, row({ avatarConfig: { seed: 'new' } }))).toBe(
    false,
  );
  const identity: AgentIdentityDTO = {
    avatarKind: 'agent-mark',
    mark: 'A',
    shape: 'circle',
    colors: { background: '#123456', foreground: '#abcdef', accent: '#ffffff' },
  };
  const agent = { ...thread, kind: 'agent', agentId: 'assistant' };
  const initial = toThreadRowModel(agent, 'zh', identity, capabilities);
  const renamed = toThreadRowModel(
    agent,
    'zh',
    { ...identity, mark: 'B' },
    capabilities,
  );
  expect(sameThreadRow(initial, renamed)).toBe(false);
});
