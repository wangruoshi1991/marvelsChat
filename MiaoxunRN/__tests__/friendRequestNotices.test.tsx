import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { NoticeList } from '../src/features/messages/NoticeList';
import { palettes } from '../src/shared/theme';

test('shows outgoing and resolved friend request status without approval buttons', () => {
  const rows = [
    ['friend.request.sent', 'pending'],
    ['friend.request', 'accepted'],
    ['friend.rejected', 'rejected'],
    ['friend.request', 'cancelled'],
  ];
  let view!: TestRenderer.ReactTestRenderer;
  act(() => {
    view = TestRenderer.create(
      <NoticeList
        palette={palettes.light}
        language="zh"
        notices={rows.map(([kind, status], index) => ({
          id: `not-${index}`,
          kind,
          title: '好友申请',
          body: '通知',
          targetId: `request-${index}`,
          readAt: '2026-12-11T00:00:00.000Z',
          payload: { friendRequestStatus: status },
        }))}
        onAcceptFriendRequest={jest.fn()}
        onRejectFriendRequest={jest.fn()}
        onMarkNotificationRead={jest.fn()}
      />,
    );
  });
  try {
    const labels = view.root
      .findAllByType(Text)
      .map(node => node.props.children);
    expect(labels).toEqual(
      expect.arrayContaining(['待处理', '已接受', '已拒绝', '已取消']),
    );
    expect(labels).not.toContain('通过');
    expect(labels).not.toContain('拒绝');
  } finally {
    act(() => view.unmount());
  }
});
