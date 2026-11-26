import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { ChatGroupAnnouncementPanel } from '../src/features/messages/ChatGroupAnnouncementSheet';
import {
  groupAnnouncementApi,
  type GroupAnnouncementState,
} from '../src/services/api/groupAnnouncementApi';
import { MiaoxunApiError } from '../src/services/api/http';
import { palettes } from '../src/shared/theme';

jest.mock('../src/services/api/groupAnnouncementApi', () => ({
  groupAnnouncementApi: { get: jest.fn(), confirmRead: jest.fn() },
}));

const api = jest.mocked(groupAnnouncementApi);
const announcement: GroupAnnouncementState = {
  version: 1,
  content: '周六在群里集合',
  updatedAt: '2026-11-25T03:00:00.000Z',
  needsConfirmation: true,
  confirmed: false,
};
const onChanged = jest.fn();
const onClose = jest.fn();
type Props = React.ComponentProps<typeof ChatGroupAnnouncementPanel>;
const standard = {
  scope: 'account:thread',
  groupId: 'group',
  token: 'session',
  palette: palettes.light,
  language: 'zh' as const,
  onClose,
  onChanged,
};
let tree: Renderer.ReactTestRenderer;
const at = (id: string) => tree.root.findAllByProps({ testID: id });
const shows = (id: string, value: string) =>
  at(id).some(instance => instance.props.children === value);
const button = (id: string) =>
  at(id).find(instance => typeof instance.props.onPress === 'function');
const press = (id: string) => act(async () => button(id)!.props.onPress());

const mount = async (props?: Partial<Props>) => {
  await act(async () => {
    tree = Renderer.create(
      <ChatGroupAnnouncementPanel {...standard} {...props} />,
    );
  });
};
const update = (props: Partial<Props>) =>
  act(async () =>
    tree.update(<ChatGroupAnnouncementPanel {...standard} {...props} />),
  );

beforeEach(() => jest.resetAllMocks());
afterEach(async () => {
  await act(async () => tree.unmount());
});

test('opening and closing only reads the detail; a confirmation clears its own version', async () => {
  api.get.mockResolvedValue(announcement);
  await mount();
  expect(shows('group-announcement-content', announcement.content)).toBe(true);
  expect(at('group-announcement-confirmation-count')).toHaveLength(0);
  expect(api.confirmRead).not.toHaveBeenCalled();
  const back = tree.root.findAllByProps({ accessibilityLabel: '返回' })[0];
  await act(async () => back.props.onPress());
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(api.confirmRead).not.toHaveBeenCalled();
  await update({ scope: 'reopened' });

  const confirmed = {
    ...announcement,
    confirmed: true,
    needsConfirmation: false,
  };
  api.confirmRead.mockResolvedValue(confirmed);
  await press('group-announcement-confirm');
  expect(api.confirmRead).toHaveBeenCalledWith(
    'group',
    { version: 1 },
    'session',
  );
  expect(onChanged).toHaveBeenCalledWith(confirmed);
  expect(at('group-announcement-confirm')).toHaveLength(0);
  expect(at('group-announcement-confirmed').length).toBeGreaterThan(0);
});

test('announcement date uses the selected App language and local clock', async () => {
  api.get.mockResolvedValue({
    ...announcement,
    updatedAt: new Date(2026, 10, 25, 15, 7, 52).toISOString(),
  });
  await mount({ language: 'zh' });
  expect(shows('group-announcement-updated-at', '2026年11月25日 15:07')).toBe(
    true,
  );
  await update({ language: 'en' });
  expect(shows('group-announcement-updated-at', '11/25/2026 15:07')).toBe(true);
});

test('closing before an acknowledgement returns fences the callback before unmount', async () => {
  let completed!: (result: GroupAnnouncementState) => void;
  api.get.mockResolvedValueOnce(announcement);
  api.confirmRead.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        completed = resolve;
      }),
  );
  await mount();
  onChanged.mockClear();
  await act(async () => {
    button('group-announcement-confirm')!.props.onPress();
  });
  const back = tree.root.findAllByProps({ accessibilityLabel: '返回' })[0];
  await act(async () => back.props.onPress());
  await act(async () => completed({ ...announcement, confirmed: true }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onChanged).not.toHaveBeenCalled();
  expect(at('group-announcement-confirmed')).toHaveLength(0);
});

test('a conflict reloads current text and requires explicit confirmation of the replacement', async () => {
  const replacement = { ...announcement, version: 2, content: '改到星期天' };
  api.get.mockResolvedValueOnce(announcement).mockResolvedValue(replacement);
  api.confirmRead.mockRejectedValueOnce(
    new MiaoxunApiError('stale', {
      status: 409,
      code: 'GROUP_ANNOUNCEMENT_CHANGED',
    }),
  );
  await mount();
  onChanged.mockClear();
  await press('group-announcement-confirm');
  expect(api.confirmRead).toHaveBeenCalledTimes(1);
  expect(shows('group-announcement-content', replacement.content)).toBe(true);
  expect(shows('group-announcement-error', '群公告已更新，请重新查看。')).toBe(
    true,
  );
  expect(onChanged).toHaveBeenCalledWith(replacement);

  api.confirmRead.mockResolvedValueOnce({ ...replacement, confirmed: true });
  await press('group-announcement-confirm');
  expect(api.confirmRead).toHaveBeenLastCalledWith(
    'group',
    { version: 2 },
    'session',
  );
  expect(onChanged).toHaveBeenCalledTimes(2);
});

test('timeout reconciliation shows a confirmed receipt only when the same version is confirmed', async () => {
  const confirmed = {
    ...announcement,
    confirmed: true,
    confirmation: { confirmedCount: 2, memberCount: 3 },
  };
  api.get.mockResolvedValueOnce(announcement).mockResolvedValue(confirmed);
  api.confirmRead.mockRejectedValueOnce(
    new MiaoxunApiError('timeout', { isTimeout: true }),
  );
  await mount();
  onChanged.mockClear();
  await press('group-announcement-confirm');
  expect(api.confirmRead).toHaveBeenCalledTimes(1);
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(onChanged).toHaveBeenCalledWith(confirmed);
  expect(
    shows('group-announcement-confirmation-count', '2/3 位成员已确认'),
  ).toBe(true);
});

test('an unconfirmed result stays visibly retryable without optimistic success', async () => {
  api.get.mockResolvedValue(announcement);
  api.confirmRead.mockRejectedValue(
    new MiaoxunApiError('timeout', { isTimeout: true }),
  );
  await mount();
  onChanged.mockClear();
  await press('group-announcement-confirm');
  expect(shows('group-announcement-error', '已读未获确认，请重试。')).toBe(
    true,
  );
  expect(button('group-announcement-confirm')?.props.disabled).toBe(false);
  expect(onChanged).toHaveBeenCalledWith(announcement);
  expect(onChanged).not.toHaveBeenCalledWith(
    expect.objectContaining({ confirmed: true }),
  );
});

test('a fresh detail GET reconciles confirmation on another device or a newer cleared announcement', async () => {
  const confirmed = {
    ...announcement,
    needsConfirmation: false,
    confirmed: true,
  };
  const cleared = {
    ...announcement,
    version: 2,
    content: '',
    needsConfirmation: false,
  };
  api.get
    .mockResolvedValueOnce(announcement)
    .mockResolvedValueOnce(confirmed)
    .mockResolvedValueOnce(cleared);
  await mount();
  expect(onChanged).toHaveBeenLastCalledWith(announcement);
  expect(button('group-announcement-confirm')).toBeDefined();
  await update({ syncVersion: 1 });
  expect(onChanged).toHaveBeenLastCalledWith(confirmed);
  expect(at('group-announcement-confirmed').length).toBeGreaterThan(0);
  await update({ syncVersion: 2 });
  expect(onChanged).toHaveBeenLastCalledWith(cleared);
  expect(shows('group-announcement-content', '暂无公告')).toBe(true);
  expect(api.confirmRead).not.toHaveBeenCalled();
});

test('a known version bump hides old content while it revalidates and access failure clears it', async () => {
  let deny!: (error: unknown) => void;
  api.get.mockResolvedValueOnce(announcement).mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        deny = reject;
      }),
  );
  await mount();
  onChanged.mockClear();
  await update({ minimumVersion: 2 });
  expect(at('group-announcement-content')).toHaveLength(0);
  expect(at('group-announcement-confirm')).toHaveLength(0);
  await act(async () => deny(new MiaoxunApiError('gone', { status: 404 })));
  expect(shows('group-announcement-error', '群公告不可查看。')).toBe(true);
  expect(at('group-announcement-content')).toHaveLength(0);
});

test('a 404 while confirming after removal clears stale details and prevents retrying an old snapshot', async () => {
  api.get.mockResolvedValueOnce(announcement);
  api.confirmRead.mockRejectedValueOnce(
    new MiaoxunApiError('gone', { status: 404 }),
  );
  await mount();
  onChanged.mockClear();
  await press('group-announcement-confirm');
  expect(shows('group-announcement-error', '群公告不可查看。')).toBe(true);
  expect(at('group-announcement-content')).toHaveLength(0);
  expect(at('group-announcement-confirm')).toHaveLength(0);
  expect(api.get).toHaveBeenCalledTimes(1);
  expect(onChanged).not.toHaveBeenCalled();
});

test('a receipt from a previous group cannot change the active sheet projection', async () => {
  const next = {
    ...announcement,
    version: 0,
    content: '',
    needsConfirmation: false,
  };
  let completed!: (result: GroupAnnouncementState) => void;
  api.get.mockResolvedValueOnce(announcement).mockResolvedValueOnce(next);
  api.confirmRead.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        completed = resolve;
      }),
  );
  await mount();
  await act(async () => {
    button('group-announcement-confirm')!.props.onPress();
  });
  await update({ groupId: 'new-group', scope: 'new-thread' });
  onChanged.mockClear();
  await act(async () => completed({ ...announcement, confirmed: true }));
  expect(onChanged).not.toHaveBeenCalled();
  expect(shows('group-announcement-content', '暂无公告')).toBe(true);
  expect(at('group-announcement-confirm')).toHaveLength(0);
});
