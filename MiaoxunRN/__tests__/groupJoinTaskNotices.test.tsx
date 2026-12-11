import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import {
  GroupJoinTaskNotices,
  type GroupJoinTasks,
} from '../src/features/messages/GroupJoinTaskNotices';
import type { NoticeDTO } from '../src/models/api';
import type { GroupJoinTaskApprovalDTO } from '../src/services/api/groupChatJoinApi';
import { palettes } from '../src/shared/theme';
import { xunV3Palette } from '../src/shared/xunPalette';

const request: GroupJoinTaskApprovalDTO = {
  id: 'request-1',
  groupId: 'group-1',
  groupTitle: '周末徒步群',
  threadId: null,
  createdAt: '2026-12-10T08:00:00Z',
  updatedAt: '2026-12-10T08:00:00Z',
  status: 'pending',
  applicant: { id: 'applicant-1', displayName: '雨岚' },
};
const result: NoticeDTO = {
  id: 'notice-1',
  title: '入群申请已通过',
  kind: 'group.join.approved',
  body: '',
  readAt: '2026-12-10T08:00:00Z',
  payload: { groupTitle: '邻里读书群' },
};
const onDecide = jest.fn();
const onRetry = jest.fn();
const onOpen = jest.fn();
const approvals = {
  requests: [request],
  busyIds: new Set<string>(),
  listError: false,
  onRetry,
  onDecide,
};
let renderer: TestRenderer.ReactTestRenderer | undefined;

async function render(tasks: GroupJoinTasks) {
  const content = (
    <GroupJoinTaskNotices
      palette={xunV3Palette(palettes.light)}
      language="zh"
      fontSize={14}
      tasks={tasks}
    />
  );
  await act(async () => {
    if (renderer) renderer.update(content);
    else renderer = TestRenderer.create(content);
  });
}

const button = (accessibilityLabel: string) =>
  renderer!.root
    .findAllByProps({ accessibilityRole: 'button', accessibilityLabel })
    .find(node => typeof node.props.onPress === 'function');
const visibleTexts = () =>
  renderer!.root.findAllByType(Text).map(node => node.props.children);

afterEach(() => {
  if (renderer) act(() => renderer?.unmount());
  renderer = undefined;
  jest.clearAllMocks();
});

test('shows no generic group join entry when the account has no request or result', async () => {
  await render({ notices: [], onOpen });
  expect(renderer!.toJSON()).toBeNull();

  await render({ notices: [result], onOpen, hasMyPendingRequests: true });
  expect(visibleTexts()).toContain('邻里读书群');
  act(() => button('入群申请已通过')!.props.onPress());
  expect(onOpen).toHaveBeenNthCalledWith(1, result);
  act(() => button('查看待审批申请')!.props.onPress());
  expect(onOpen).toHaveBeenNthCalledWith(2);
});

test('presents manager actions on the card and disables both while a response is pending', async () => {
  await render({ notices: [], onOpen, approvals });
  expect(visibleTexts()).toContain('雨岚');
  expect(visibleTexts()).toContain('申请加入「周末徒步群」');
  const allow = '同意雨岚加入周末徒步群';
  const reject = '拒绝雨岚加入周末徒步群';
  act(() => button(allow)!.props.onPress());
  act(() => button(reject)!.props.onPress());
  expect(onDecide.mock.calls).toEqual([
    [request, 'approve'],
    [request, 'reject'],
  ]);

  await render({
    notices: [],
    onOpen,
    approvals: { ...approvals, busyIds: new Set([request.id]) },
  });
  expect(button(allow)?.props.accessibilityState.disabled).toBe(true);
  expect(button(reject)?.props.accessibilityState.disabled).toBe(true);
  act(() => button(allow)!.props.onPress());
  expect(onDecide).toHaveBeenCalledTimes(2);
});

test.each([
  ['approved', '已通过'],
  ['rejected', '已拒绝'],
] as const)(
  'keeps a %s manager request in its existing card and hides approval controls',
  async (status, label) => {
    const nextRequest = { ...request, id: 'request-2' };
    const displayed = {
      ...approvals,
      requests: [request, nextRequest],
    };
    await render({ notices: [], onOpen, approvals: displayed });
    const renderedCard = renderer!.root.findByProps({
      testID: 'group-join-task-approval-request-1',
    });

    await render({
      notices: [],
      onOpen,
      approvals: {
        ...displayed,
        requests: [{ ...request, status }, nextRequest],
      },
    });
    expect(
      renderer!.root.findByProps({
        testID: 'group-join-task-approval-request-1',
      }),
    ).toBe(renderedCard);
    expect(
      renderedCard.findByProps({ testID: 'group-join-task-status-request-1' })
        .props.children,
    ).toBe(label);
    expect(
      renderedCard.findAllByProps({
        testID: 'group-join-task-approve-request-1',
      }),
    ).toHaveLength(0);
    expect(
      renderedCard.findAllByProps({
        testID: 'group-join-task-reject-request-1',
      }),
    ).toHaveLength(0);
    expect(visibleTexts()).toContain('雨岚');
    expect(visibleTexts()).toContain('申请加入「周末徒步群」');
    expect(
      renderer!.root.findAllByProps({
        testID: 'group-join-task-approve-request-2',
      }).length,
    ).toBeGreaterThan(0);
  },
);

test('shows an explicit service state when task approval results are unavailable', async () => {
  await render({
    notices: [],
    onOpen,
    approvals: {
      ...approvals,
      requests: [],
      resultsUnavailable: true,
    },
  });
  expect(renderer!.toJSON()).not.toBeNull();
  expect(visibleTexts()).toContain(
    '当前服务暂未支持审批结果记录，待服务更新后可处理申请。',
  );
  expect(button('重试读取入群申请')).toBeUndefined();
  expect(button('同意雨岚加入周末徒步群')).toBeUndefined();
});

test('offers retry when real join requests fail to load and surfaces per-request errors', async () => {
  const onRefresh = jest.fn(async () => undefined);
  await render({
    notices: [],
    onOpen,
    onRefresh,
    myRequestsError: true,
    approvals: {
      ...approvals,
      actionError: { id: request.id, message: '群已满，申请仍待处理。' },
    },
  });
  expect(visibleTexts()).toContain('暂时无法读取入群申请。');
  expect(visibleTexts()).toContain('群已满，申请仍待处理。');
  await act(async () => button('重试读取入群申请')!.props.onPress());
  expect(onRefresh).toHaveBeenCalledTimes(1);
});
