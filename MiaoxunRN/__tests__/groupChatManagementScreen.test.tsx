import React from 'react';
import { TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { GroupChatManagementScreen } from '../src/features/messages/GroupChatManagementScreen';
import {
  groupChatApi,
  type GroupChatDetailsDTO,
} from '../src/services/api/groupChatApi';
import { MiaoxunApiError } from '../src/services/api/http';
import { groupAnnouncementApi } from '../src/services/api/groupAnnouncementApi';
import { palettes } from '../src/shared/theme';
import { ChatHeader } from '../src/shared/ui';

jest.mock('../src/services/api/groupChatApi', () => ({
  groupChatApi: {
    details: jest.fn(),
    updateDetails: jest.fn(),
    updateNickname: jest.fn(),
    invite: jest.fn(),
    removeMember: jest.fn(),
    setMemberRole: jest.fn(),
    setMemberMute: jest.fn(),
    transferOwnership: jest.fn(),
    leave: jest.fn(),
  },
}));
jest.mock('../src/services/api/groupAnnouncementApi', () => ({
  groupAnnouncementApi: { get: jest.fn(), confirmRead: jest.fn() },
}));

const api = jest.mocked(groupChatApi);
const onGroupChanged = jest.fn();
const group: GroupChatDetailsDTO = {
  id: 'group',
  title: '原群名称',
  announcement: '',
  revision: 1,
  maxMembers: 50,
  role: 'owner',
  members: [
    { id: 'self', name: '我', avatarText: '我', role: 'owner' },
    { id: 'admin', name: '小李', avatarText: '李', role: 'admin' },
    { id: 'member', name: '小乔', avatarText: '乔', role: 'member' },
  ],
};
let tree: Renderer.ReactTestRenderer;
const search = (id: string) => tree.root.findAllByProps({ testID: id });
const button = (id: string) =>
  search(id).find(node => typeof node.props.onPress === 'function');
const press = (id: string) => act(async () => button(id)!.props.onPress());

async function mount(
  details: GroupChatDetailsDTO,
  groupMentionsEnabled = false,
  groupAnnouncementReadEnabled = false,
  groupMemberMuteEnabled = false,
) {
  api.details.mockResolvedValueOnce(details);
  await act(async () => {
    tree = Renderer.create(
      <GroupChatManagementScreen
        token="account"
        groupId={group.id}
        currentUserId="self"
        groupRevision={1}
        groupMentionsEnabled={groupMentionsEnabled}
        groupAnnouncementReadEnabled={groupAnnouncementReadEnabled}
        groupMemberMuteEnabled={groupMemberMuteEnabled}
        palette={palettes.light}
        language="zh"
        onBack={jest.fn()}
        onNestedBackChange={jest.fn()}
        onGroupChanged={onGroupChanged}
        onGroupLeft={jest.fn()}
      />,
    );
  });
}

beforeEach(() => jest.resetAllMocks());
afterEach(async () => {
  await act(async () => tree.unmount());
});

test('keeps the overview compact and preserves return to all members after member actions', async () => {
  await mount(
    {
      ...group,
      members: [
        ...group.members,
        { id: 'fourth', name: '四', avatarText: '四', role: 'member' },
        { id: 'fifth', name: '五', avatarText: '五', role: 'member' },
        { id: 'sixth', name: '六', avatarText: '六', role: 'member' },
      ],
    },
    false,
    false,
    true,
  );
  expect(button('group-management-member-member')).toBeDefined();
  expect(button('group-management-member-sixth')).toBeUndefined();
  await press('group-management-members');
  await press('group-management-member-sixth');
  await press('group-management-mute-member');
  await press('group-management-mute-cancel');
  expect(button('group-management-mute-member')).toBeDefined();
  const back = () =>
    act(async () => tree.root.findByType(ChatHeader).props.onBack());
  await back();
  expect(button('group-management-member-sixth')).toBeDefined();
  await back();
  expect(button('group-management-members')).toBeDefined();
  expect(api.setMemberMute).not.toHaveBeenCalled();
});

test('opens the full announcement from its overview row before read acknowledgements are enabled', async () => {
  const announcement = '请提前查看群里的活动安排。'.repeat(14);
  await mount({ ...group, announcement });
  await press('group-management-open-announcement');
  expect(
    tree.root.findAll(
      node =>
        node.props.children === announcement &&
        node.props.numberOfLines === undefined,
    ),
  ).not.toHaveLength(0);
  expect(groupAnnouncementApi.get).not.toHaveBeenCalled();
});

test('announcement publication has a cancellable preview, preserves the draft on failure, and sends only the change', async () => {
  await mount(group, false, true);
  await press('group-management-edit');
  const input = () =>
    tree.root
      .findAllByType(TextInput)
      .find(node => node.props.testID === 'group-management-announcement');
  await act(async () => input()!.props.onChangeText('全群周六集合'));
  await press('group-management-save');
  expect(
    search('group-management-announcement-preview').some(
      node => node.props.children === '全群周六集合',
    ),
  ).toBe(true);
  await press('group-management-announcement-cancel');
  expect(api.updateDetails).not.toHaveBeenCalled();
  expect(input()?.props.value).toBe('全群周六集合');
  await press('group-management-save');
  api.updateDetails.mockRejectedValueOnce(new Error('network'));
  await press('group-management-announcement-publish');
  expect(button('group-management-announcement-publish')).toBeDefined();
  expect(onGroupChanged).not.toHaveBeenCalled();
  await press('group-management-announcement-cancel');
  expect(input()?.props.value).toBe('全群周六集合');
  await press('group-management-save');
  const updated = { ...group, announcement: '全群周六集合', revision: 2 };
  api.updateDetails.mockResolvedValueOnce(updated);
  await press('group-management-announcement-publish');
  expect(api.updateDetails).toHaveBeenLastCalledWith(
    group.id,
    { baseRevision: 1, announcement: '全群周六集合' },
    'account',
  );
  expect(onGroupChanged).toHaveBeenCalledWith(updated);
});

test('ordinary members can view the announcement inline without marking it read', async () => {
  jest.mocked(groupAnnouncementApi.get).mockResolvedValueOnce({
    version: 1,
    content: '仅群内成员可见',
    updatedAt: null,
    needsConfirmation: true,
    confirmed: false,
  });
  await mount({ ...group, role: 'member' }, false, true);
  expect(button('group-management-edit')).toBeUndefined();
  await press('group-management-open-announcement');
  expect(search('group-announcement-content').length).toBeGreaterThan(0);
  expect(jest.mocked(groupAnnouncementApi.get)).toHaveBeenCalledWith(
    group.id,
    'account',
  );
  expect(jest.mocked(groupAnnouncementApi.confirmRead)).not.toHaveBeenCalled();
});

test('a stale announcement preview returns to the preserved draft and rebases only changed fields', async () => {
  const original = { ...group, announcement: '原公告' };
  await mount(original, false, true);
  await press('group-management-edit');
  const field = (id: 'title' | 'announcement') =>
    tree.root
      .findAllByType(TextInput)
      .find(node => node.props.testID === `group-management-${id}`);
  const draft = '长公告：' + '远山和水\n'.repeat(82) + '末尾';
  await act(async () => field('announcement')!.props.onChangeText(draft));
  await press('group-management-save');
  expect(
    search('group-management-announcement-preview').some(
      node =>
        node.props.children === draft && node.props.numberOfLines === undefined,
    ),
  ).toBe(true);
  api.updateDetails.mockRejectedValueOnce(
    new MiaoxunApiError('stale', { status: 409, code: 'GROUP_STATE_CHANGED' }),
  );
  api.details.mockResolvedValueOnce({
    ...original,
    title: '他人新群名',
    announcement: '他人新公告',
    revision: 2,
  });
  await press('group-management-announcement-publish');
  expect(button('group-management-announcement-publish')?.props.disabled).toBe(
    true,
  );
  await press('group-management-announcement-cancel');
  expect(button('group-management-save')?.props.disabled).toBe(true);
  expect(
    search('group-management-announcement-current').some(
      node => node.props.children === '他人新公告',
    ),
  ).toBe(true);
  await press('group-management-edit-review');
  expect(field('title')?.props.value).toBe('他人新群名');
  expect(field('announcement')?.props.value).toBe(draft);
  await press('group-management-save');
  api.updateDetails.mockResolvedValueOnce({
    ...original,
    title: '他人新群名',
    announcement: draft,
    revision: 3,
  });
  await press('group-management-announcement-publish');
  expect(api.updateDetails).toHaveBeenLastCalledWith(
    group.id,
    { baseRevision: 2, announcement: draft },
    'account',
  );
});

test('administrator can act on a regular member with confirmation and cannot remove other admins', async () => {
  await mount({ ...group, role: 'admin' });
  expect(button('group-management-member-admin')).toBeUndefined();
  expect(button('group-management-edit')).toBeDefined();
  await press('group-management-member-member');
  expect(button('group-management-transfer')).toBeUndefined();
  expect(button('group-management-change-role')).toBeUndefined();
  await press('group-management-remove');
  await press('group-management-cancel');
  expect(api.removeMember).not.toHaveBeenCalled();

  const changed = {
    ...group,
    role: 'admin' as const,
    revision: 2,
    members: group.members.slice(0, 2),
  };
  api.removeMember.mockResolvedValueOnce(changed);
  await press('group-management-remove');
  await press('group-management-confirm');
  expect(api.removeMember).toHaveBeenCalledWith(
    group.id,
    'member',
    { baseRevision: 1 },
    'account',
  );
  expect(onGroupChanged).toHaveBeenCalledWith(changed);
  expect(button('group-management-member-member')).toBeUndefined();
});

test('member mute needs confirmation and the member page reflects the saved expiry', async () => {
  await mount(group, false, false, true);
  await press('group-management-member-member');
  await press('group-management-mute-member');
  await press('group-management-mute-duration-1h');
  await press('group-management-mute-cancel');
  expect(api.setMemberMute).not.toHaveBeenCalled();

  const muted = {
    ...group,
    revision: 2,
    members: group.members.map(member =>
      member.id === 'member'
        ? {
            ...member,
            mutedUntil: new Date(Date.now() + 3_600_000).toISOString(),
          }
        : member,
    ),
  };
  api.setMemberMute.mockResolvedValueOnce(muted);
  await press('group-management-mute-member');
  await press('group-management-mute-duration-1h');
  await press('group-management-mute-confirm');
  expect(api.setMemberMute).toHaveBeenLastCalledWith(
    group.id,
    'member',
    { baseRevision: 1, duration: '1h' },
    'account',
  );
  expect(onGroupChanged).toHaveBeenCalledWith(muted);
  expect(search('group-management-member-muted-until').length).toBeGreaterThan(
    0,
  );
  await press('group-management-unmute-member');
  await press('group-management-mute-cancel');
  expect(api.setMemberMute).toHaveBeenCalledTimes(1);
});

test('member mute actions respect the capability and existing manager role boundary', async () => {
  await mount({ ...group, role: 'admin' }, false, false, true);
  expect(button('group-management-member-admin')).toBeUndefined();
  expect(button('group-management-member-self')).toBeUndefined();
  await press('group-management-member-member');
  expect(button('group-management-mute-member')).toBeDefined();
});

test('a stale group revision preserves the form and requires a deliberate reconfirmation', async () => {
  await mount(group);
  await press('group-management-edit');
  const input = tree.root
    .findAllByType(TextInput)
    .find(node => node.props.testID === 'group-management-title');
  await act(async () => input!.props.onChangeText('新群名称'));
  api.updateDetails.mockRejectedValueOnce(
    new MiaoxunApiError('changed', {
      status: 409,
      code: 'GROUP_STATE_CHANGED',
    }),
  );
  api.details.mockResolvedValueOnce({
    ...group,
    revision: 2,
    title: '另一端改过的名称',
  });
  await press('group-management-save');
  expect(api.updateDetails).toHaveBeenCalledTimes(1);
  expect(button('group-management-save')!.props.disabled).toBe(true);
  expect(input!.props.value).toBe('新群名称');
  expect(onGroupChanged).not.toHaveBeenCalled();
});

test('a regular member can cancel editing or clear their own nickname', async () => {
  const members: GroupChatDetailsDTO['members'] = [
    {
      id: 'self',
      name: '小乔',
      nickname: '小乔',
      profileName: '乔',
      avatarText: '乔',
      role: 'member',
    },
    { id: 'admin', name: '小李', avatarText: '李', role: 'owner' },
  ];
  const regularGroup = { ...group, role: 'member' as const, members };
  await mount(regularGroup, true);
  expect(button('group-management-edit')).toBeUndefined();
  expect(
    search('group-management-current-nickname').some(
      node => node.props.children === '小乔',
    ),
  ).toBe(true);
  await press('group-management-nickname-edit');
  const nicknameInput = () =>
    tree.root
      .findAllByType(TextInput)
      .find(node => node.props.testID === 'group-management-nickname-input');
  expect(nicknameInput()?.props.value).toBe('小乔');
  await act(async () => nicknameInput()!.props.onChangeText('不保存'));
  await press('group-management-nickname-cancel');
  expect(api.updateNickname).not.toHaveBeenCalled();

  await press('group-management-nickname-edit');
  await act(async () => nicknameInput()!.props.onChangeText('乔‮'));
  expect(button('group-management-nickname-save')?.props.disabled).toBe(true);
  await act(async () => nicknameInput()!.props.onChangeText('  '));
  const cleared = {
    ...regularGroup,
    revision: 2,
    members: [{ ...members[0], name: '乔', nickname: null }, members[1]],
  };
  api.updateNickname.mockResolvedValueOnce(cleared);
  await press('group-management-nickname-save');
  expect(api.updateNickname).toHaveBeenCalledWith(
    group.id,
    { nickname: '', baseRevision: 1 },
    'account',
  );
  expect(onGroupChanged).toHaveBeenCalledWith(cleared);
  expect(
    search('group-management-current-nickname').some(
      node => node.props.children === '乔',
    ),
  ).toBe(true);
});
